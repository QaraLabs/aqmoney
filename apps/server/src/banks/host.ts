// The plugin host: a program of its own that runs one ZenPlugins job and talks to the server
// (PluginHost.ts) in JSON lines over stdin and stdout. It gives a plugin the global `ZenMoney`
// its code expects from ZenMoney's app.
//
// The server starts it under Node's permission model with read access to this file alone, so a
// plugin reaches the network and nothing else: no file, no child process, no worker, and none of
// the server's environment. That is why this file imports nothing but Node's own modules, and
// why the plugin arrives as text: the server bundles it (esbuild) and sends it in the first line.
//
// In, first line:
//   {mode: "scrape", bundle, preferences, data, fromDate, isFirstRun, deviceId, locale}
//   {mode: "check", bundle}                     load the plugin, run nothing
//   {mode: "receipt", bundle, fetchers, code}   ask the receipt fetchers that take the code
// In, later: {type: "input", id, value}         the answer to a readLine
// Out:
//   {type: "readLine", id, message, inputType, image}
//   {type: "alert", message}
//   {type: "data", data}                        the plugin saved its data (ZenMoney.saveData)
//   {type: "result", accounts, transactions, data}        last line of a scrape
//   {type: "loaded"}                                      last line of a check
//   {type: "receipt", status, fetcher, receipt}           last line of a receipt
//   {type: "error", error: {name, message, fatal}, data}  last line of a failure
//
// A bundle is CommonJS whose exports are functions by name, each loading one module: `plugin`,
// `errors` (ZenPlugins' src/errors.js), `tough` and `fetchCookie` (the cookie jar, when the
// checkout has them), and for receipts `manifest:<name>` and `fetcher:<name>`.
import { EventEmitter } from "node:events";
import { X509Certificate } from "node:crypto";
import { createInterface } from "node:readline";
import tls from "node:tls";
import vm from "node:vm";

type Dict = { [key: string]: unknown };

const isDict = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A property of an object or function; undefined of anything else. */
const prop = (value: unknown, key: string): unknown =>
  (typeof value === "object" || typeof value === "function") && value !== null
    ? Reflect.get(value, key)
    : undefined;

/** What a plugin passed, as text: an object as its JSON, null and undefined as "". */
const text = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  return JSON.stringify(value) ?? "";
};

const send = (message: Dict): boolean => process.stdout.write(`${JSON.stringify(message)}\n`);

// A plugin logs its requests and responses, account data included: none of it leaves.
const quiet = (): void => {};
for (const method of ["log", "info", "warn", "error", "debug", "trace", "dir"] as const) {
  console[method] = quiet;
}
// ZenPlugins' code expects a failed assertion to throw.
console.assert = (condition?: unknown, ...details: Array<unknown>): void => {
  if (condition) {
    return;
  }
  const words = details.filter((detail) => typeof detail === "string").join(" ");
  throw new Error(`Assertion failed: ${words}`);
};
Reflect.set(globalThis, "assert", console.assert);

const errorName = (error: unknown): string => {
  const name = prop(prop(error, "constructor"), "name");
  return typeof name === "string" && name !== "" ? name : "Error";
};

const errorMessage = (error: unknown): string => {
  const message = prop(error, "message") ?? error;
  return (message instanceof Error ? message.message : text(message)).slice(0, 500);
};

// ---- stdin: the first line starts the job, later lines answer readLine ----

const waiting = new Map<number, (value: string | null) => void>();
let started = false;
const input = createInterface({ input: process.stdin });
input.on("line", (line) => {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (!started) {
    started = true;
    void main(message);
    return;
  }
  const id = prop(message, "id");
  const answer = typeof id === "number" ? waiting.get(id) : undefined;
  if (prop(message, "type") !== "input" || typeof id !== "number" || answer === undefined) {
    return;
  }
  waiting.delete(id);
  const value = prop(message, "value");
  answer(typeof value === "string" ? value : null);
});
// The server went away: an unanswered prompt reads as no input, as ZenMoney's does on timeout.
input.on("close", () => {
  for (const answer of waiting.values()) {
    answer(null);
  }
  waiting.clear();
});

let nextPrompt = 1;
const readLine = (message: unknown, options: unknown): Promise<string | null> => {
  const id = nextPrompt++;
  const image = prop(options, "image");
  const bytes =
    typeof image === "string"
      ? Buffer.from(image)
      : image instanceof Uint8Array
        ? Buffer.from(image)
        : image instanceof ArrayBuffer
          ? Buffer.from(image)
          : undefined;
  const inputType = prop(options, "inputType");
  send({
    type: "readLine",
    id,
    message: text(message),
    inputType: typeof inputType === "string" ? inputType : "text",
    image: bytes?.toString("base64"),
  });
  return new Promise((resolve) => {
    waiting.set(id, resolve);
  });
};

// ---- the bundle ----

type Load = (name: string) => unknown;

const builtin = (name: string): unknown => {
  const found = process.getBuiltinModule(name);
  if (found === undefined) {
    throw new Error(`Cannot find module '${name}'`);
  }
  return found;
};

/** Evaluates the bundle. Its `require` knows Node's own modules only. */
const loader = (bundle: string): Load => {
  const module: { exports: unknown } = { exports: {} };
  vm.compileFunction(bundle, ["require", "module", "exports", "__filename", "__dirname"], {
    filename: "plugin.js",
  })(builtin, module, module.exports, "/plugin.js", "/");
  return (name) => {
    const load = prop(module.exports, name);
    return typeof load === "function" ? Reflect.apply(load, undefined, []) : undefined;
  };
};

// ---- the network ----

const hostOf = (target: unknown): string => {
  try {
    return new URL(target instanceof Request ? target.url : String(target)).hostname;
  } catch {
    return "";
  }
};

/**
 * Completes a certificate chain the server sent without its intermediate, as browsers do: the
 * missing issuer is fetched from the leaf's Authority Information Access URL, trusted for the
 * rest of this process, and the request tried once more. Seen on consumer.oofd.kz, whose
 * intermediate ZenPlugins does not ship.
 */
const completingChains = (fetchFn: typeof fetch): typeof fetch => {
  const tried = new Set<string>();
  return async (target, init) => {
    try {
      return await fetchFn(target, init);
    } catch (error) {
      const host = hostOf(target);
      const incomplete = prop(prop(error, "cause"), "code") === "UNABLE_TO_VERIFY_LEAF_SIGNATURE";
      if (!incomplete || host === "" || tried.has(host)) {
        throw error;
      }
      tried.add(host);
      const leaf = await new Promise<tls.PeerCertificate>((resolve, reject) => {
        const socket = tls.connect(
          { host, port: 443, servername: host, rejectUnauthorized: false },
          () => {
            resolve(socket.getPeerCertificate());
            socket.end();
          },
        );
        socket.on("error", reject);
      });
      const issuer = leaf.infoAccess?.["CA Issuers - URI"]?.[0];
      if (issuer === undefined || !/^https?:\/\//.test(issuer)) {
        throw error;
      }
      const der = Buffer.from(await (await fetchFn(issuer)).arrayBuffer());
      tls.setDefaultCACertificates([
        ...tls.getCACertificates("default"),
        new X509Certificate(der).toString(),
      ]);
      return fetchFn(target, init);
    }
  };
};

// ---- the ZenMoney global ----

// What the host uses of tough-cookie and fetch-cookie, in the versions ZenPlugins pins.
interface CookieJar {
  setCookie(cookie: string, url: string): Promise<unknown>;
  serialize(): Promise<{ cookies: Array<Dict> }>;
}
interface CookieJarClass {
  new (): CookieJar;
  deserialize(serialized: unknown): Promise<CookieJar>;
}
type FetchCookie = (fetchFn: typeof fetch, jar: CookieJar) => typeof fetch;

// Checked as far as a module can be: that there is a function to call.
const isJarClass = (value: unknown): value is CookieJarClass => typeof value === "function";
const isFetchCookie = (value: unknown): value is FetchCookie => typeof value === "function";

/** The plugin's data as it stands, once there is a ZenMoney global: a failure reports it too. */
let pluginData: (() => Dict) | undefined;

// Our key inside the plugin's data: the cookies it asked to keep.
const cookieKey = "aq:cookies";

const makeZenMoney = (start: Dict, load: Load) => {
  let data: Dict = isDict(start["data"]) ? start["data"] : {};
  const jarClass = prop(load("tough"), "CookieJar");
  const Jar = isJarClass(jarClass) ? jarClass : undefined;
  const fetchCookieModule = load("fetchCookie");
  const fetchCookie = prop(fetchCookieModule, "default") ?? fetchCookieModule;
  let jar = Jar === undefined ? undefined : new Jar();
  const needJar = (): CookieJar => {
    if (jar === undefined) {
      throw new Error("Cookies need the dependencies of ZenPlugins");
    }
    return jar;
  };
  const network = completingChains(globalThis.fetch);
  globalThis.fetch = network;
  if (jar !== undefined && isFetchCookie(fetchCookie)) {
    const withJar: typeof fetch = (target, init) => fetchCookie(network, needJar())(target, init);
    Object.defineProperty(withJar, "cookieJar", { get: () => jar });
    globalThis.fetch = withJar;
  }
  const restoreCookies = async (): Promise<void> => {
    needJar();
    const saved = data[cookieKey];
    if (saved !== undefined && saved !== null && Jar !== undefined) {
      jar = await Jar.deserialize(saved);
    }
  };
  const locale = start["locale"];
  const zenMoney = Object.assign(new EventEmitter(), {
    locale: typeof locale === "string" && locale !== "" ? locale : "ru",
    features: { binaryResponseBody: true },
    applicationState: "started",
    application: { platform: "android", version: "aqmoney", build: "1", theme: "light" },
    device: {
      id: text(start["deviceId"]),
      manufacturer: "Zenmoney",
      model: "Sync",
      brand: "zenmoney",
      os: { name: "android", version: "9" },
    },
    /** For a receipt: the manifest of the fetcher being run. */
    manifest: undefined,
    getData: (name: string, fallback?: unknown): unknown =>
      data[name] !== undefined ? data[name] : fallback,
    setData: (name: string, value: unknown): void => {
      data = { ...data, [name]: value };
    },
    clearData: (): void => {
      data = {};
    },
    saveData: (): void => void send({ type: "data", data }),
    isAccountSkipped: (): boolean => false,
    readLine,
    alert: async (message?: unknown): Promise<void> => {
      send({ type: "alert", message: text(message) });
    },
    // A bank statement: asked as a question of input type "files", answered with a JSON list of
    // the files in base64.
    pickDocuments: async (mimeTypes?: unknown): Promise<Array<Blob>> => {
      const answer = await readLine("PDF", { inputType: "files" });
      const files: unknown = JSON.parse(answer ?? "[]");
      const type = Array.isArray(mimeTypes) ? text(mimeTypes[0]) : "application/pdf";
      return Array.isArray(files)
        ? files.map((file) => new Blob([Buffer.from(text(file), "base64")], { type }))
        : [];
    },
    takePicture: async (): Promise<never> => {
      throw new Error("Taking pictures is not supported");
    },
    // Roots a plugin brings (Kazakhstan's national CA for oofd.kz) are trusted for the rest of
    // this process, which runs one job of one user.
    trustCertificates: (certificates?: unknown): void => {
      const list: Array<unknown> = Array.isArray(certificates)
        ? certificates
        : certificates === undefined || certificates === null
          ? []
          : [certificates];
      tls.setDefaultCACertificates([...tls.getCACertificates("default"), ...list.map(text)]);
    },
    logEvent: quiet,
    trace: quiet,
    async setCookie(domain: unknown, name: unknown, value: unknown, params?: unknown) {
      const path = prop(params, "path") ? text(prop(params, "path")) : "/";
      const attributes = [`Domain=${text(domain)}`, `Path=${path}`];
      if (prop(params, "secure")) {
        attributes.push("Secure");
      }
      if (value === null) {
        attributes.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
      } else if (prop(params, "expires")) {
        attributes.push(`Expires=${text(prop(params, "expires"))}`);
      }
      await needJar().setCookie(
        `${text(name)}=${text(value)}; ${attributes.join("; ")}`,
        `https://${text(domain).replace(/^\./, "")}${path}`,
      );
    },
    async getCookies() {
      const { cookies } = await needJar().serialize();
      return cookies.map((cookie) => ({
        name: cookie["key"],
        value: cookie["value"],
        domain: cookie["domain"],
        path: cookie["path"] ?? "/",
        persistent: Boolean(cookie["expires"] && cookie["expires"] !== "Infinity"),
        secure: cookie["secure"] ? "true" : null,
        expires: cookie["expires"] ?? null,
      }));
    },
    async saveCookies(): Promise<void> {
      data = { ...data, [cookieKey]: await needJar().serialize() };
    },
    restoreCookies,
    async clearCookies(): Promise<void> {
      needJar();
      if (Jar !== undefined) {
        jar = new Jar();
      }
    },
  });
  Reflect.set(globalThis, "ZenMoney", zenMoney);
  pluginData = () => data;
  return { zenMoney, data: () => data, restoreCookies, hasJar: jar !== undefined };
};

/** ZenPlugins' code throws these two by their global names. */
const defineErrors = (load: Load): void => {
  const errors = load("errors");
  for (const name of ["TemporaryError", "InvalidPreferencesError"]) {
    Reflect.set(globalThis, name, prop(errors, name) ?? class extends Error {});
  }
};

// ---- scrape ----

const scrape = async (start: Dict, load: Load): Promise<void> => {
  const made = makeZenMoney(start, load);
  defineErrors(load);
  const plugin = load("plugin");
  const run = prop(plugin, "scrape");
  if (typeof run !== "function") {
    // ZenPlugins' oldest plugins export main() and drive the app themselves.
    throw new Error("The plugin does not export scrape()");
  }
  if (start["mode"] === "check") {
    send({ type: "loaded" });
    return;
  }
  // Ours: the cookies the last run saved are the jar this one starts with. On a device the
  // app's cookie store outlives a run.
  if (made.hasJar && made.data()[cookieKey]) {
    await made.restoreCookies();
  }
  const fromDate = start["fromDate"];
  const answer: unknown = await Reflect.apply(run, plugin, [
    {
      preferences: isDict(start["preferences"]) ? start["preferences"] : {},
      fromDate: new Date(typeof fromDate === "string" ? fromDate : Number.NaN),
      toDate: undefined,
      isFirstRun: start["isFirstRun"] === true,
      isInBackground: false,
    },
  ]);
  const accounts = prop(answer, "accounts");
  const transactions = prop(answer, "transactions");
  if (!Array.isArray(accounts) || accounts.length === 0 || !Array.isArray(transactions)) {
    throw new Error("scrape() must return {accounts: [at least one], transactions: []}");
  }
  send({ type: "result", accounts, transactions, data: made.data() });
};

// ---- receipts ----

/**
 * ZenPlugins' matcher (docs/plugins/receipt-fetchers/manifest.md): absent matches every code, a
 * string is a substring, a RegExp is searched, and all, any and not combine.
 */
const matches = (matcher: unknown, code: string): boolean => {
  if (matcher === null || matcher === undefined) {
    return true;
  }
  if (typeof matcher === "string") {
    return code.includes(matcher);
  }
  if (matcher instanceof RegExp) {
    return new RegExp(matcher.source, matcher.flags.replaceAll(/[gy]/g, "")).test(code);
  }
  const all = prop(matcher, "all");
  if (Array.isArray(all)) {
    return all.every((child) => matches(child, code));
  }
  const any = prop(matcher, "any");
  if (Array.isArray(any)) {
    return any.some((child) => matches(child, code));
  }
  const not = prop(matcher, "not");
  return not !== undefined && !matches(not, code);
};

/** Asks, in turn, every fetcher whose manifest takes the code. */
const askFetchers = async (
  code: string,
  fetchers: ReadonlyArray<string>,
  load: Load,
  zenMoney: { manifest: unknown },
): Promise<Dict> => {
  let failure: Dict | undefined;
  let status = "notApplicable";
  for (const name of fetchers) {
    let manifest: unknown;
    try {
      manifest = prop(load(`manifest:${name}`), "manifest");
    } catch {
      continue;
    }
    const capability = prop(prop(manifest, "capabilities"), "fetchReceipt");
    if (!isDict(capability) || !matches(capability["matcher"], code)) {
      continue;
    }
    zenMoney.manifest = manifest;
    try {
      const fetcher = load(`fetcher:${name}`);
      const fetchReceipt = prop(fetcher, "fetchReceipt");
      if (typeof fetchReceipt !== "function") {
        throw new Error("No fetchReceipt()");
      }
      const answer: unknown = await Reflect.apply(fetchReceipt, fetcher, [
        { code: { format: "qr", value: code }, isInBackground: true },
      ]);
      const answered = prop(answer, "status");
      if (answered === "found") {
        return {
          type: "receipt",
          status: "found",
          fetcher: name,
          receipt: prop(answer, "receipt"),
        };
      }
      if (answered === "pending" || (answered === "notFound" && status !== "pending")) {
        status = answered;
      }
    } catch (error) {
      failure = { name: errorName(error), message: errorMessage(error), fatal: false };
    }
  }
  return failure !== undefined && status === "notApplicable"
    ? { type: "error", error: failure }
    : { type: "receipt", status };
};

const receipt = async (start: Dict, load: Load): Promise<void> => {
  const { zenMoney } = makeZenMoney(start, load);
  // A fetcher runs in the background: nobody is there to answer.
  zenMoney.readLine = async () => {
    throw new Error("A receipt fetcher runs without the user");
  };
  defineErrors(load);
  const code = text(start["code"]);
  const fetchers = Array.isArray(start["fetchers"])
    ? start["fetchers"].filter((name) => typeof name === "string")
    : [];
  let answer = await askFetchers(code, fetchers, load, zenMoney);
  // Ours: tills also print http links, and a fetcher may take the https form only (wofd-kz).
  if (code.startsWith("http://") && answer["status"] === "notApplicable") {
    answer = await askFetchers(`https://${code.slice(7)}`, fetchers, load, zenMoney);
  }
  send(answer);
};

// ---- main ----

async function main(start: unknown): Promise<void> {
  let failed = false;
  try {
    if (!isDict(start) || typeof start["bundle"] !== "string") {
      throw new Error("An invalid start line");
    }
    const load = loader(start["bundle"]);
    await (start["mode"] === "receipt" ? receipt(start, load) : scrape(start, load));
  } catch (error) {
    failed = true;
    send({
      type: "error",
      error: {
        name: errorName(error),
        message: errorMessage(error),
        // ZenPlugins marks the errors that send the user back to the settings as fatal.
        fatal: Boolean(prop(error, "fatal")),
      },
      // Kept on a failure too: a session the plugin got before it failed is still good.
      data: pluginData?.(),
    });
  }
  // Once stdout is flushed; an open socket must not keep the process alive.
  process.stdout.write("", () => process.exit(failed ? 1 : 0));
}
