// End-to-end tests of `bin.ts` over stdio against a small fake AqMoney server storing sealed
// entries: verifies protocol, multi-device sync, zero plaintext sent to the server, rate caching,
// network errors, and CLI flags / key validation.
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { newAccountKey, showAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api } from "@aqmoney/engine/vault/api.ts";
import { fromFrames, toFrames } from "@aqmoney/engine/vault/frames.ts";
import { fromBase64 } from "@aqmoney/engine/vault/primitives.ts";
import type { Entry } from "@aqmoney/engine/vault/Vault.ts";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { parseServerUrl } from "./config.ts";
import { data, list, members, request1, request2, results, text } from "./testing.ts";

interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string | ReadonlyArray<string> | undefined>>;
  readonly body: Buffer;
}

interface StoredAccount {
  readonly vault: string;
  readonly member: number;
  readonly secret: Buffer;
  readonly keyring: string;
  readonly entries: Array<Entry>;
}

const dictionaryBody = JSON.stringify({
  instrument: [
    { id: 643, title: "Russian Ruble", shortTitle: "RUB", symbol: "₽", rate: 1, changed: 1 },
    { id: 398, title: "Kazakhstani Tenge", shortTitle: "KZT", symbol: "₸", rate: 0.2, changed: 1 },
    { id: 840, title: "US Dollar", shortTitle: "USD", symbol: "$", rate: 90, changed: 1 },
  ],
  country: [{ id: 398, title: "Kazakhstan", currency: 398, domain: "kz" }],
  company: [],
});

const readBody = (req: http.IncomingMessage): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

/** A small fake of the AqMoney server routes used by `OpenAccount` and `@aqmoney/mcp`. */
async function startFakeServer() {
  const accounts = new Map<string, StoredAccount>();
  const recorded: Array<RecordedRequest> = [];
  const rateCalls = new Map<number, number>();
  const rateHistory = new Map<number, ReadonlyArray<readonly [string, number]>>([
    [
      840,
      [
        ["2026-01-01", 90],
        ["2026-03-01", 100],
      ],
    ],
    [398, [["2026-01-01", 0.2]]],
  ]);
  let offline = false;

  const authenticate = (req: http.IncomingMessage): StoredAccount | undefined => {
    const header = req.headers.authorization ?? "";
    const match = /^Bearer ([\w-]+)\.([\w-]+)$/.exec(header);
    if (!match) {
      return undefined;
    }
    const [, id = "", secret = ""] = match;
    const stored = accounts.get(id);
    if (!stored) {
      return undefined;
    }
    const digest = createHash("sha256").update(secret).digest();
    return digest.length === stored.secret.length && timingSafeEqual(digest, stored.secret)
      ? stored
      : undefined;
  };

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const body = await readBody(req);
    const url = req.url ?? "/";
    const method = req.method ?? "GET";
    recorded.push({ method, url, headers: { ...req.headers }, body });

    if (offline) {
      res.destroy();
      return;
    }

    const parsed = new URL(url, "http://127.0.0.1");
    if (method === "POST" && parsed.pathname === "/v1/accounts") {
      const payload = members(JSON.parse(body.toString("utf8")));
      const login = members(payload["login"]);
      const id = String(login["id"] ?? "");
      const secret = Buffer.from(fromBase64(String(login["secret"] ?? "")));
      accounts.set(id, {
        vault: String(payload["vault"] ?? ""),
        member: Number(payload["member"] ?? 1),
        secret,
        keyring: String(payload["keyring"] ?? ""),
        entries: [],
      });
      res.writeHead(201).end();
      return;
    }

    if (method === "GET" && parsed.pathname === "/v1/dictionary") {
      const etag = '"fake-dict-1"';
      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag }).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json", ETag: etag }).end(dictionaryBody);
      return;
    }

    const ratesMatch = /^\/v1\/rates\/(\d+)$/.exec(parsed.pathname);
    if (method === "GET" && ratesMatch) {
      const id = Number(ratesMatch[1]);
      rateCalls.set(id, (rateCalls.get(id) ?? 0) + 1);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ rates: rateHistory.get(id) ?? [] }));
      return;
    }

    const account = authenticate(req);
    if (!account) {
      res
        .writeHead(401, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    if (method === "GET" && parsed.pathname === "/v1/account") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          member: account.member,
          owner: true,
          epoch: 1,
          members: [account.member],
          keyring: account.keyring,
          handover: null,
        }),
      );
      return;
    }

    if (method === "GET" && parsed.pathname === "/v1/vault") {
      const after = Number(parsed.searchParams.get("after") ?? "0");
      const entries = account.entries.filter((entry) => entry.seq > after);
      const head = account.entries.at(-1)?.seq ?? 0;
      const frames = toFrames([
        { header: { head, epoch: 1, now: Date.now() }, data: new Uint8Array(0) },
        ...entries.map(({ copy, data: bytes, epoch, prev, seq }) => ({
          header: { seq, epoch, copy, prev },
          data: bytes,
        })),
      ]);
      res.writeHead(200, { "Content-Type": "application/octet-stream" }).end(Buffer.from(frames));
      return;
    }

    if (method === "POST" && parsed.pathname === "/v1/vault") {
      const frames = fromFrames(new Uint8Array(body));
      const [frame] = frames ?? [];
      if (!frame) {
        res
          .writeHead(400, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error: "invalid_request" }));
        return;
      }
      const header = members(frame.header);
      const seq = Number(header["seq"]);
      if (seq !== account.entries.length + 1) {
        res
          .writeHead(409, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error: "behind" }));
        return;
      }
      account.entries.push({
        seq,
        epoch: Number(header["epoch"]),
        copy: Boolean(header["copy"]),
        prev: String(header["prev"] ?? ""),
        data: frame.data,
      });
      res.writeHead(204).end();
      return;
    }

    res
      .writeHead(404, { "Content-Type": "application/json" })
      .end(JSON.stringify({ error: "not_found" }));
  };

  const server = http.createServer((req, res) => {
    void handle(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not bind fake server");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    accounts,
    recorded,
    rateCalls,
    setOffline: (value: boolean) => {
      offline = value;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

const binPath = path.resolve(import.meta.dirname, "bin.ts");

function runCli(args: ReadonlyArray<string>, env: NodeJS.ProcessEnv = {}) {
  return new Promise<{
    readonly code: number | null;
    readonly stdout: string;
    readonly stderr: string;
  }>((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], {
      env: { PATH: process.env["PATH"], ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end();
  });
}

class StdioClient {
  private readonly child;
  private readonly lines: Array<string> = [];
  private readonly waiters: Array<(line: string) => void> = [];
  private buffer = "";
  stderr = "";
  private nextId = 1;

  constructor(env: NodeJS.ProcessEnv) {
    this.child = spawn(process.execPath, [binPath], {
      env: { PATH: process.env["PATH"], ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      for (;;) {
        const newline = this.buffer.indexOf("\n");
        if (newline === -1) {
          break;
        }
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        const waiter = this.waiters.shift();
        if (waiter) {
          waiter(line);
        } else {
          this.lines.push(line);
        }
      }
    });
    this.child.stderr.on("data", (chunk: string) => {
      this.stderr += chunk;
    });
  }

  private readLine(): Promise<string> {
    const existing = this.lines.shift();
    if (existing !== undefined) {
      return Promise.resolve(existing);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for MCP output")), 15_000);
      const onClose = (code: number | null) => {
        clearTimeout(timer);
        reject(new Error(`MCP exited early (${code}): ${this.stderr}`));
      };
      this.child.once("close", onClose);
      this.waiters.push((line) => {
        clearTimeout(timer);
        this.child.off("close", onClose);
        resolve(line);
      });
    });
  }

  async request(method: string, params?: unknown) {
    const id = this.nextId++;
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params !== undefined && { params }) })}\n`,
    );
    const line = await this.readLine();
    return members(JSON.parse(line));
  }

  notify(method: string, params?: unknown) {
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method, ...(params !== undefined && { params }) })}\n`,
    );
  }

  async callTool(name: string, args: unknown) {
    const response = await this.request("tools/call", { name, arguments: args });
    assert.isUndefined(response["error"], `${name}: protocol error`);
    const result = members(response["result"]);
    const content = text(members(list(result["content"])[0])["text"]);
    if (result["isError"] === true) {
      return { result: undefined, error: content };
    }
    return { result: members(JSON.parse(content)), error: "" };
  }

  close(): Promise<number | null> {
    return new Promise((resolve) => {
      if (this.child.exitCode !== null) {
        resolve(this.child.exitCode);
        return;
      }
      this.child.once("close", (code) => resolve(code));
      this.child.stdin.end();
    });
  }
}

describe("aqmoney-mcp stdio binary", () => {
  it.effect(
    "syncs sealed tool writes with a second OpenAccount and never sends plaintext",
    () =>
      Effect.promise(async () => {
        const fake = await startFakeServer();
        const key = newAccountKey();
        const keyText = showAccountKey(key);
        const owner = await OpenAccount.create(new Api(fake.url, key));
        await owner.start({ currency: 398, language: "en" });

        const mcp = new StdioClient({ AQMONEY_KEY: keyText, AQMONEY_SERVER: fake.url });
        try {
          const init = await mcp.request("initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          });
          const initResult = members(init["result"]);
          assert.strictEqual(members(initResult["serverInfo"])["name"], "aqmoney");
          assert.include(text(initResult["instructions"]), "list_financial_context_items");
          mcp.notify("notifications/initialized");

          const listed = await mcp.request("tools/list");
          assert.lengthOf(list(members(listed["result"])["tools"]), 22);

          // Write a distinctive account and transaction through the MCP tools.
          const secretAccount = "SecretVaultCard-4321";
          const secretPayee = "SuperSecretBakery-987654";
          const madeAccount = await mcp.callTool("upsert_accounts", {
            requestId: request1,
            accounts: [
              { name: secretAccount, type: "card", instrument: "KZT", openingAmount: 5000 },
            ],
          });
          assert.strictEqual(madeAccount.error, "");
          const cardId = text(results(madeAccount.result ?? {})[0]?.["id"]);

          const madeTx = await mcp.callTool("upsert_transactions", {
            requestId: request2,
            transactions: [
              {
                date: "2026-03-15",
                expense: { amount: 750, accountId: cardId },
                payee: secretPayee,
                comment: "SecretPastry-555",
              },
            ],
          });
          assert.strictEqual(madeTx.error, "");

          // A second OpenAccount sees what the MCP tool wrote.
          const second = await OpenAccount.signIn(new Api(fake.url, key));
          try {
            const diff = await second.diff({
              currentClientTimestamp: Math.floor(Date.now() / 1000),
              serverTimestamp: 0,
            });
            const card = (diff.account ?? []).find((row) => row["id"] === cardId);
            assert.isDefined(card);
            assert.strictEqual(card?.["title"], secretAccount);
            assert.strictEqual(card?.["balance"], 4250);
            const tx = (diff.transaction ?? []).find((row) => row["payee"] === secretPayee);
            assert.isDefined(tx);
            assert.strictEqual(tx?.["outcome"], 750);

            // A write from the second device is picked up by the MCP server on the next tool call.
            const now = Math.floor(Date.now() / 1000);
            await second.diff({
              currentClientTimestamp: now,
              serverTimestamp: diff.serverTimestamp,
              transaction: [
                {
                  id: "00000000-0000-4000-8000-000000000099",
                  user: 1,
                  changed: now,
                  created: now,
                  deleted: false,
                  incomeInstrument: 398,
                  incomeAccount: cardId,
                  income: 100,
                  outcomeInstrument: 398,
                  outcomeAccount: cardId,
                  outcome: 0,
                  tag: null,
                  merchant: null,
                  payee: "SecondDeviceRefund",
                  originalPayee: null,
                  comment: null,
                  date: "2026-03-15",
                  mcc: null,
                  reminderMarker: null,
                  opIncome: null,
                  opOutcome: null,
                  opIncomeInstrument: null,
                  opOutcomeInstrument: null,
                  latitude: null,
                  longitude: null,
                  qrCode: null,
                  source: null,
                  viewed: false,
                  incomeBankID: null,
                  outcomeBankID: null,
                },
              ],
            });
          } finally {
            await second.close();
          }

          const txs = await mcp.callTool("list_transactions", {});
          assert.strictEqual(txs.error, "");
          const payees = data(txs.result ?? {}).map((row) => members(row)["payee"]);
          assert.include(payees, "SecondDeviceRefund");
          assert.include(payees, secretPayee);

          // Rates are fetched on demand and cached once per currency for the run.
          assert.strictEqual(fake.rateCalls.get(840) ?? 0, 0);
          const rates1 = await mcp.callTool("get_instrument_rates", {
            dates: ["2026-02-01", "2026-03-15"],
            instruments: ["USD"],
          });
          assert.strictEqual(rates1.error, "");
          assert.deepStrictEqual(
            data(rates1.result ?? {}).map((row) => members(row)["rate"]),
            [90, 100],
          );
          await mcp.callTool("get_instrument_rates", {
            dates: ["2026-03-15"],
            instruments: ["USD"],
          });
          assert.strictEqual(fake.rateCalls.get(840), 1);

          // None of the account's text or key ever appeared in anything sent to the fake server.
          const secrets = [
            secretAccount,
            secretPayee,
            "SecretPastry-555",
            "SecondDeviceRefund",
            keyText,
          ];
          for (const req of fake.recorded) {
            const wire = [
              req.url,
              JSON.stringify(req.headers),
              req.body.toString("utf8"),
              req.body.toString("latin1"),
            ].join("\n");
            for (const secret of secrets) {
              assert.notInclude(wire, secret, `${req.method} ${req.url} leaked ${secret}`);
            }
          }

          // When the network goes down, tool calls answer with a clear error and nothing leaks to stderr.
          fake.setOffline(true);
          const offlineCall = await mcp.callTool("list_accounts", {});
          assert.match(offlineCall.error, /network|reached|unavailable/i);
          assert.strictEqual(mcp.stderr, "");
        } finally {
          const exitCode = await mcp.close();
          assert.strictEqual(exitCode, 0);
          assert.strictEqual(mcp.stderr, "");
          await owner.close();
          await fake.close();
        }
      }),
    { timeout: 30_000 },
  );

  it.effect(
    "handles --help, --version, key file permissions, bad keys and unreachable servers",
    () =>
      Effect.promise(async () => {
        const help = await runCli(["--help"]);
        assert.strictEqual(help.code, 0);
        assert.include(help.stdout, "AQMONEY_KEY");
        assert.strictEqual(help.stderr, "");

        const version = await runCli(["--version"]);
        assert.strictEqual(version.code, 0);
        assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+/);
        assert.strictEqual(version.stderr, "");

        const missingKey = await runCli([]);
        assert.notStrictEqual(missingKey.code, 0);
        assert.strictEqual(missingKey.stdout, "");
        assert.lengthOf(missingKey.stderr.trim().split("\n"), 1);

        const badKey = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-ZZZZ";
        const mistyped = await runCli([], { AQMONEY_KEY: badKey });
        assert.notStrictEqual(mistyped.code, 0);
        assert.strictEqual(mistyped.stdout, "");
        assert.lengthOf(mistyped.stderr.trim().split("\n"), 1);
        assert.notInclude(mistyped.stderr, badKey);

        const dir = await mkdtemp(path.join(tmpdir(), "aqmoney-mcp-test-"));
        const fake = await startFakeServer();
        try {
          const key = newAccountKey();
          const keyText = showAccountKey(key);
          const keyFile = path.join(dir, "key");
          await writeFile(keyFile, `${keyText}\n`, { mode: 0o644 });
          await chmod(keyFile, 0o644);

          // Group/world-readable key file is refused.
          const openPerm = await runCli([], {
            AQMONEY_KEY_FILE: keyFile,
            AQMONEY_SERVER: fake.url,
          });
          assert.notStrictEqual(openPerm.code, 0);
          assert.strictEqual(openPerm.stdout, "");
          assert.lengthOf(openPerm.stderr.trim().split("\n"), 1);
          assert.include(openPerm.stderr, "chmod 600");

          // Unknown account key at a reachable server gives one line on stderr.
          await chmod(keyFile, 0o600);
          const unknown = await runCli([], {
            AQMONEY_KEY_FILE: keyFile,
            AQMONEY_SERVER: fake.url,
          });
          assert.notStrictEqual(unknown.code, 0);
          assert.strictEqual(unknown.stdout, "");
          assert.lengthOf(unknown.stderr.trim().split("\n"), 1);
          assert.notInclude(unknown.stderr, keyText);

          // Symlink key file is refused (O_NOFOLLOW).
          const linkPath = path.join(dir, "key-link");
          await symlink(keyFile, linkPath);
          const symlinkResult = await runCli([], {
            AQMONEY_KEY_FILE: linkPath,
            AQMONEY_SERVER: fake.url,
          });
          assert.notStrictEqual(symlinkResult.code, 0);
          assert.strictEqual(symlinkResult.stdout, "");
          assert.lengthOf(symlinkResult.stderr.trim().split("\n"), 1);
          assert.include(symlinkResult.stderr, "symlink");

          // Named pipe (FIFO) is refused immediately without hanging (O_NONBLOCK + fstat).
          const fifoPath = path.join(dir, "key-fifo");
          execFileSync("mkfifo", ["-m", "600", fifoPath]);
          const fifoResult = await runCli([], {
            AQMONEY_KEY_FILE: fifoPath,
            AQMONEY_SERVER: fake.url,
          });
          assert.notStrictEqual(fifoResult.code, 0);
          assert.strictEqual(fifoResult.stdout, "");
          assert.lengthOf(fifoResult.stderr.trim().split("\n"), 1);
          assert.include(fifoResult.stderr, "regular file");

          // Non-HTTPS non-loopback server URLs, credentials, query strings and fragments are rejected.
          assert.strictEqual(parseServerUrl("https://api.aqmoney.app/"), "https://api.aqmoney.app");
          assert.strictEqual(
            parseServerUrl("https://api.aqmoney.app/sub/"),
            "https://api.aqmoney.app/sub",
          );
          assert.strictEqual(parseServerUrl("http://localhost:8080/"), "http://localhost:8080");
          assert.strictEqual(parseServerUrl("http://127.0.0.1:8080"), "http://127.0.0.1:8080");
          assert.strictEqual(parseServerUrl("http://[::1]:8080"), "http://[::1]:8080");
          for (const badServer of [
            "http://example.com",
            "https://user:pass@api.aqmoney.app",
            "https://api.aqmoney.app?token=1",
            "https://api.aqmoney.app#frag",
            "ftp://api.aqmoney.app",
            "",
          ]) {
            assert.isUndefined(parseServerUrl(badServer), badServer);
          }
          const insecureServer = await runCli([], {
            AQMONEY_KEY_FILE: keyFile,
            AQMONEY_SERVER: "http://example.com",
          });
          assert.notStrictEqual(insecureServer.code, 0);
          assert.strictEqual(insecureServer.stdout, "");
          assert.lengthOf(insecureServer.stderr.trim().split("\n"), 1);
          assert.include(insecureServer.stderr, "https");

          // Server out of reach gives one line on stderr.
          const unreachable = await runCli([], {
            AQMONEY_KEY_FILE: keyFile,
            AQMONEY_SERVER: "http://127.0.0.1:1",
          });
          assert.notStrictEqual(unreachable.code, 0);
          assert.strictEqual(unreachable.stdout, "");
          assert.lengthOf(unreachable.stderr.trim().split("\n"), 1);

          // Creating the account makes AQMONEY_KEY_FILE with mode 0600 work over stdio.
          const owner = await OpenAccount.create(new Api(fake.url, key));
          await owner.start({ currency: 398, language: "en" });
          const mcp = new StdioClient({ AQMONEY_KEY_FILE: keyFile, AQMONEY_SERVER: fake.url });
          try {
            const init = await mcp.request("initialize", {
              protocolVersion: "2025-11-25",
              capabilities: {},
              clientInfo: { name: "test", version: "1" },
            });
            assert.strictEqual(members(init["result"])["protocolVersion"], "2025-11-25");
          } finally {
            assert.strictEqual(await mcp.close(), 0);
            assert.strictEqual(mcp.stderr, "");
            await owner.close();
          }
        } finally {
          await fake.close();
          await rm(dir, { recursive: true, force: true });
        }
      }),
    { timeout: 30_000 },
  );

  it.effect(
    "compacts the vault after repeated writes exceed the compaction threshold",
    () =>
      Effect.promise(async () => {
        const fake = await startFakeServer();
        const key = newAccountKey();
        const keyText = showAccountKey(key);
        const owner = await OpenAccount.create(new Api(fake.url, key));
        await owner.start({ currency: 398, language: "en" });

        const mcp = new StdioClient({ AQMONEY_KEY: keyText, AQMONEY_SERVER: fake.url });
        try {
          await mcp.request("initialize", {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          });
          mcp.notify("notifications/initialized");

          const madeAccount = await mcp.callTool("upsert_accounts", {
            requestId: request1,
            accounts: [{ name: "Main", type: "card", instrument: "KZT", openingAmount: 100_000 }],
          });
          assert.strictEqual(madeAccount.error, "");
          const cardId = text(results(madeAccount.result ?? {})[0]?.["id"]);

          // Write incompressible comments across repeated calls until sealed entries exceed 256 KiB.
          for (let i = 0; i < 18; i++) {
            const written = await mcp.callTool("upsert_transactions", {
              requestId: randomUUID(),
              transactions: [
                {
                  date: "2026-03-15",
                  expense: { amount: 10, accountId: cardId },
                  comment: randomBytes(18_000).toString("base64"),
                },
              ],
            });
            assert.strictEqual(written.error, "");
          }

          const stored = [...fake.accounts.values()][0];
          assert.isDefined(stored);
          assert.isTrue(
            (stored?.entries ?? []).some((entry) => entry.copy),
            "expected account.compact() to append a full copy entry",
          );

          // A second OpenAccount reads the compacted vault and sees every transaction.
          const second = await OpenAccount.signIn(new Api(fake.url, key));
          try {
            const diff = await second.diff({
              currentClientTimestamp: Math.floor(Date.now() / 1000),
              serverTimestamp: 0,
            });
            assert.lengthOf(diff.transaction ?? [], 18);
          } finally {
            await second.close();
          }
        } finally {
          assert.strictEqual(await mcp.close(), 0);
          assert.strictEqual(mcp.stderr, "");
          await owner.close();
          await fake.close();
        }
      }),
    { timeout: 30_000 },
  );
});
