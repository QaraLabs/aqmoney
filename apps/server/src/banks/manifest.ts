// A ZenPlugins bank plugin as its two descriptors say: ZenmoneyManifest.xml (id, bank,
// description) and preferences.xml (the settings form: the fields a connection is made with).

/** One field of a plugin's settings form. */
export interface Preference {
  readonly key: string;
  readonly kind: "text" | "list" | "checkbox";
  readonly title: string;
  readonly message: string;
  readonly required: boolean;
  /** Android's input type: textPassword, number, date. "" when the form names none. */
  readonly inputType: string;
  /** "" for none; a checkbox's is "true" or "false". */
  readonly default: string;
  /** The choices of a list. */
  readonly options: ReadonlyArray<{ readonly label: string; readonly value: string }>;
}

export interface Manifest {
  readonly id: string;
  readonly description: string;
  /** ZenMoney's id of the bank; null when the manifest names none. */
  readonly company: number | null;
  /** Every run asks the user for a code. */
  readonly codeRequired: boolean;
}

type Token =
  | {
      readonly kind: "start";
      readonly name: string;
      readonly attributes: { readonly [name: string]: string };
      readonly selfClosing: boolean;
    }
  | { readonly kind: "end"; readonly name: string }
  | { readonly kind: "text"; readonly text: string };

const entities = new Map(
  Object.entries({
    lt: "<",
    gt: ">",
    amp: "&",
    quot: '"',
    apos: "'",
  }),
);

const unescape = (text: string): string =>
  text.replaceAll(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (_, reference: string) => {
    if (reference.startsWith("#x")) {
      return String.fromCodePoint(Number.parseInt(reference.slice(2), 16));
    }
    if (reference.startsWith("#")) {
      return String.fromCodePoint(Number(reference.slice(1)));
    }
    const character = entities.get(reference);
    if (character === undefined) {
      throw new Error("An unknown XML entity");
    }
    return character;
  });

const startTag = /<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;

/** A name without its namespace prefix. */
const local = (name: string): string => name.slice(name.indexOf(":") + 1);

/**
 * What the two descriptors need of XML: elements, attributes, text, CDATA, comments, processing
 * instructions, and the predefined and numeric entities. Throws on a malformed document.
 */
function* tokens(xml: string): Generator<Token> {
  const open: Array<string> = [];
  let at = 0;
  const closing = (mark: string, from: number): number => {
    const end = xml.indexOf(mark, from);
    if (end < 0) {
      throw new Error("An unterminated XML construct");
    }
    return end;
  };
  while (at < xml.length) {
    const next = xml.indexOf("<", at);
    const end = next < 0 ? xml.length : next;
    if (end > at) {
      yield { kind: "text", text: unescape(xml.slice(at, end)) };
    }
    if (next < 0) {
      break;
    }
    at = next;
    if (xml.startsWith("<!--", at)) {
      at = closing("-->", at + 4) + 3;
    } else if (xml.startsWith("<![CDATA[", at)) {
      const close = closing("]]>", at + 9);
      yield { kind: "text", text: xml.slice(at + 9, close) };
      at = close + 3;
    } else if (xml.startsWith("<?", at)) {
      at = closing("?>", at + 2) + 2;
    } else if (xml.startsWith("<!", at)) {
      at = closing(">", at + 2) + 1;
    } else if (xml.startsWith("</", at)) {
      const close = closing(">", at + 2);
      const name = local(xml.slice(at + 2, close).trim());
      if (open.pop() !== name) {
        throw new Error("A mismatched XML end tag");
      }
      yield { kind: "end", name };
      at = close + 1;
    } else {
      startTag.lastIndex = at;
      const match = startTag.exec(xml);
      if (match === null) {
        throw new Error("A malformed XML start tag");
      }
      const name = local(match[1] ?? "");
      const attributes: { [name: string]: string } = {};
      for (const [, key = "", double, single] of (match[2] ?? "").matchAll(
        /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
      )) {
        attributes[local(key)] = unescape(double ?? single ?? "");
      }
      const selfClosing = match[3] === "/";
      if (!selfClosing) {
        open.push(name);
      }
      yield { kind: "start", name, attributes, selfClosing };
      at += match[0].length;
    }
  }
  if (open.length > 0) {
    throw new Error("An unclosed XML element");
  }
}

/** The text of the root's child elements by name; of a repeated element, the last. */
const childText = (xml: string): ReadonlyMap<string, string> => {
  const children = new Map<string, string>();
  let depth = 0;
  let current: string | undefined;
  let text = "";
  for (const token of tokens(xml)) {
    if (token.kind === "start") {
      depth++;
      if (depth === 2) {
        [current, text] = [token.name, ""];
      }
      if (token.selfClosing) {
        if (depth === 2) {
          children.set(token.name, "");
        }
        depth--;
      }
    } else if (token.kind === "end") {
      if (depth === 2 && current !== undefined) {
        children.set(current, text);
      }
      if (depth === 2) {
        current = undefined;
      }
      depth--;
    } else if (depth === 2) {
      text += token.text;
    }
  }
  return children;
};

/** Reads a ZenmoneyManifest.xml; undefined for a document that is not one. */
export const readManifest = (xml: string): Manifest | undefined => {
  try {
    const children = childText(xml);
    const id = (children.get("id") ?? "").trim();
    if (id === "") {
      return undefined;
    }
    const company = (children.get("company") ?? "").trim();
    return {
      id,
      description: (children.get("description") ?? "").trim(),
      company: /^\+?\d+$/.test(company) && Number(company) > 0 ? Number(company) : null,
      // ZenPlugins' own loader reads only "true".
      codeRequired: (children.get("codeRequired") ?? "").trim() === "true",
    };
  } catch {
    return undefined;
  }
};

const kinds = new Map<string, Preference["kind"]>(
  Object.entries({
    EditTextPreference: "text",
    ListPreference: "list",
    CheckBoxPreference: "checkbox",
  }),
);

/** The fields of a preferences.xml, at any depth; undefined for a document that cannot be read. */
export const readPreferences = (xml: string): ReadonlyArray<Preference> | undefined => {
  try {
    const preferences: Array<Preference> = [];
    for (const token of tokens(xml)) {
      if (token.kind !== "start") {
        continue;
      }
      const kind = kinds.get(token.name);
      const { attributes } = token;
      const key = attributes["key"] ?? "";
      if (kind === undefined || key === "") {
        continue;
      }
      const labels = (attributes["entries"] ?? "").split("|");
      preferences.push({
        key,
        kind,
        title: attributes["title"] ?? "",
        message: attributes["dialogMessage"] ?? "",
        required: attributes["obligatory"] === "true",
        inputType: attributes["inputType"] ?? "",
        default:
          kind === "checkbox"
            ? String(attributes["checked"] === "true")
            : (attributes["defaultValue"] ?? ""),
        options:
          kind === "list"
            ? (attributes["entryValues"] ?? "")
                .split("|")
                .flatMap((value, i) =>
                  labels[i] === undefined ? [] : [{ label: labels[i], value }],
                )
            : [],
      });
    }
    return preferences;
  } catch {
    return undefined;
  }
};

/** Whether the field holds a password: the terminal does not echo it. */
export const isSecret = (preference: Preference): boolean =>
  preference.inputType.toLowerCase().includes("password");
