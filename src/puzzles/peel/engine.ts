import { createRng, nextInt, pick, shuffle, type Difficulty, type Rng } from "../core";

// Peel: a string has been wrapped in several encodings. Build the recipe that unwraps it.
// Strings are byte strings (every character is one byte, 0–255), as a decoder tool shows them.

export type OpId = "b64" | "hex" | "url" | "rot13" | "rev";

export type Decoded = Readonly<{ ok: true; out: string }> | Readonly<{ ok: false; why: string }>;

export type Op = Readonly<{
  id: OpId;
  label: string; // the button: what the learner does
  name: string; // the encoding: what the learner recognises
  tell: string; // how to recognise it
  sample: string; // what "admin/1" looks like after this encoding
  encode: (text: string) => string;
  decode: (text: string) => Decoded;
}>;

const fail = (why: string): Decoded => ({ ok: false, why });
const done = (out: string): Decoded => ({ ok: true, out });

function rot13(text: string): string {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const HEX = "0123456789abcdef";

export const OPS: Readonly<Record<OpId, Op>> = {
  b64: {
    id: "b64",
    label: "From Base64",
    name: "Base64",
    tell: "Letters in both cases, digits, + and /. Length is a multiple of four, often padded with = at the end.",
    sample: "YWRtaW4vMQ==",
    encode: (text) => btoa(text),
    decode: (text) => {
      const bad = text.match(/[^A-Za-z0-9+/=]/);
      if (bad) return fail(`Base64 only uses A–Z, a–z, 0–9, + and /. This has “${bad[0]}” in it.`);
      if (text.length === 0 || text.length % 4 !== 0) return fail(`Base64 comes in groups of four characters. This is ${text.length} long.`);
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return fail("The = padding belongs at the very end. Here it is somewhere else: is the text back to front?");
      return done(atob(text));
    },
  },
  hex: {
    id: "hex",
    label: "From Hex",
    name: "Hex",
    tell: "Only 0–9 and a–f, in pairs. Text in hex is mostly pairs starting with 2 to 7.",
    sample: "61646d696e2f31",
    encode: (text) => [...text].map((ch) => HEX[ch.charCodeAt(0) >> 4] + HEX[ch.charCodeAt(0) & 15]).join(""),
    decode: (text) => {
      const bad = text.match(/[^0-9a-fA-F]/);
      if (bad) return fail(`Hex only uses 0–9 and a–f. This has “${bad[0]}” in it.`);
      if (text.length === 0 || text.length % 2 !== 0) return fail(`Hex comes in pairs. This has ${text.length} characters, an odd number.`);
      let out = "";
      for (let i = 0; i < text.length; i += 2) out += String.fromCharCode(parseInt(text.slice(i, i + 2), 16));
      return done(out);
    },
  },
  url: {
    id: "url",
    label: "URL decode",
    name: "URL encoding",
    tell: "A % followed by two hex digits stands for one character: %20 is a space, %2F is a slash.",
    sample: "admin%2F1",
    encode: (text) => [...text].map((ch) => (/[A-Za-z0-9]/.test(ch) ? ch : `%${HEX[ch.charCodeAt(0) >> 4]}${HEX[ch.charCodeAt(0) & 15]}`.toUpperCase())).join(""),
    decode: (text) => {
      if (!text.includes("%")) return fail("There is no % in this, so there is nothing to URL-decode.");
      if (/%(?![0-9a-fA-F]{2})/.test(text)) return fail("Every % must be followed by two hex digits. One here is not.");
      return done(text.replace(/%([0-9a-fA-F]{2})/g, (_, pair: string) => String.fromCharCode(parseInt(pair, 16))));
    },
  },
  rot13: {
    id: "rot13",
    label: "ROT13",
    name: "ROT13",
    tell: "Every letter moved 13 places, so words keep their shape but read as nonsense. Digits and symbols are untouched.",
    sample: "nqzva/1",
    encode: rot13,
    decode: (text) => (/[a-zA-Z]/.test(text) ? done(rot13(text)) : fail("ROT13 only moves letters, and there are none here.")),
  },
  rev: {
    id: "rev",
    label: "Reverse",
    name: "Reversed",
    tell: "The whole string is back to front. Padding (=) at the start, or an ending that looks like a beginning, gives it away.",
    sample: "1/nimda",
    encode: (text) => [...text].reverse().join(""),
    decode: (text) => (text.length > 1 ? done([...text].reverse().join("")) : fail("Nothing to reverse.")),
  },
};

export const OP_ORDER: readonly OpId[] = ["b64", "hex", "url", "rot13", "rev"];

export function isReadable(text: string): boolean {
  return /^[\x20-\x7e]*$/.test(text);
}

// What a decoder tool prints for bytes that are not text.
export function display(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "·");
}

export type Level = Readonly<{
  cipher: string;
  plain: string;
  layers: readonly OpId[]; // the order they were applied in; peeling goes the other way
  par: number;
  about: string; // where the string was found
}>;

export type Step = Readonly<{ op: OpId; result: Decoded }>;

// Runs a recipe from the top. A step that fails stops the recipe there.
export function run(cipher: string, recipe: readonly OpId[]): { steps: Step[]; out: string; failedAt: number | null } {
  const steps: Step[] = [];
  let out = cipher;
  for (let index = 0; index < recipe.length; index += 1) {
    const result = OPS[recipe[index]].decode(out);
    steps.push({ op: recipe[index], result });
    if (!result.ok) return { steps, out, failedAt: index };
    out = result.out;
  }
  return { steps, out, failedAt: null };
}

// Shortest recipe from `text` to `plain`, or null if there is none within `depth` steps.
export function shortest(text: string, plain: string, depth = 5): OpId[] | null {
  if (text === plain) return [];
  let frontier: { text: string; path: OpId[] }[] = [{ text, path: [] }];
  const seen = new Set<string>([text]);
  for (let level = 0; level < depth; level += 1) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      for (const id of OP_ORDER) {
        const result = OPS[id].decode(node.text);
        if (!result.ok || seen.has(result.out)) continue;
        const path = [...node.path, id];
        if (result.out === plain) return path;
        seen.add(result.out);
        next.push({ text: result.out, path });
      }
    }
    frontier = next;
  }
  return null;
}

// Fictional strings of the kind an analyst pulls out of a log, a script or a mail header.
export const FINDS: readonly Readonly<{ plain: string; about: string }>[] = [
  { plain: "GET /admin/backup.zip HTTP/1.1", about: "A parameter in a web server log" },
  { plain: "user=svc_backup&role=admin", about: "A cookie set after a strange sign-in" },
  { plain: "cmd /c net user guest /active:yes", about: "An argument passed to a scheduled task" },
  { plain: "wget http://updates.dockside.test/a.sh", about: "A string inside a shell script in /tmp" },
  { plain: "SELECT name, card FROM customers", about: "A search-box value in the application log" },
  { plain: "The drop is at pier nine, 02:30", about: "A note field on a new mailbox rule" },
  { plain: "ssh root@10.20.30.44 -p 2222", about: "A line in a user's shell history" },
  { plain: "schtasks /create /tn updater", about: "A registry value under a Run key" },
  { plain: "Set-Cookie: admin=true; path=/", about: "A header injected into a response" },
  { plain: "copy C:\\payroll\\*.xlsx \\\\10.9.8.7\\out", about: "A macro string in a spreadsheet" },
  { plain: "forward all mail to k.voss@tidemail.test", about: "A rule on the finance director's mailbox" },
  { plain: "token=9f2c71&next=/transfer?to=4471", about: "The query string of a link in a text message" },
];

type Plan = Readonly<{ count: number; pool: readonly OpId[]; must?: OpId }>;

// Levels 1–2 are plain nesting. From level 3 a disguise sits over an encoding: reversed text
// first, then ROT13, which still looks like Base64, decodes without complaint and gives rubbish
// until the disguise comes off.
const PLANS: Readonly<Record<Difficulty, Plan>> = {
  1: { count: 1, pool: ["b64", "hex"] },
  2: { count: 2, pool: ["b64", "hex", "url"] },
  3: { count: 3, pool: ["b64", "hex", "url", "rev"], must: "rev" },
  4: { count: 3, pool: ["b64", "hex", "url", "rev", "rot13"], must: "rot13" },
  5: { count: 4, pool: ["b64", "hex", "url", "rev", "rot13"], must: "rot13" },
};

const MAX_LENGTH = 170;

function layersFor(rng: Rng, plan: Plan, plain: string): { layers: OpId[]; cipher: string } | null {
  const layers: OpId[] = [];
  let text = plain;
  for (let index = 0; index < plan.count; index += 1) {
    const options = shuffle(rng, [...plan.pool]).filter((id) => {
      if (id === layers[layers.length - 1]) return false;
      const encoded = OPS[id].encode(text);
      if (encoded === text || encoded.length > MAX_LENGTH) return false;
      // URL encoding only earns its place where it hides something.
      if (id === "url" && !/[^A-Za-z0-9]/.test(text)) return false;
      // Rotating or reversing plain words is a different puzzle; here they disguise an encoding.
      if ((id === "rot13" || id === "rev") && index === 0) return false;
      if (id === "rot13" && !/[a-zA-Z]/.test(text)) return false;
      return true;
    });
    if (options.length === 0) return null;
    layers.push(options[0]);
    text = OPS[options[0]].encode(text);
  }
  if (!layers.some((id) => id === "b64" || id === "hex")) return null;
  if (plan.must && !layers.includes(plan.must)) return null;
  return { layers, cipher: text };
}

export function generate(difficulty: Difficulty, seed: string): Level {
  const rng = createRng(`peel/${seed}`);
  const plan = PLANS[difficulty];
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const find = pick(rng, FINDS);
    const built = layersFor(rng, plan, find.plain);
    if (!built) continue;
    const route = shortest(built.cipher, find.plain, plan.count);
    // Keep only puzzles that really need every layer.
    if (!route || route.length !== plan.count) continue;
    return { cipher: built.cipher, plain: find.plain, layers: built.layers, par: route.length, about: find.about };
  }
  // Unreachable in practice (tested over many seeds); a plain two-layer puzzle as a floor.
  const find = FINDS[nextInt(rng, 0, FINDS.length)];
  return { cipher: OPS.hex.encode(OPS.b64.encode(find.plain)), plain: find.plain, layers: ["b64", "hex"], par: 2, about: find.about };
}

// The next step from where the recipe stands, or how far to back up if it has gone wrong.
export function hint(level: Level, recipe: readonly OpId[]): { kind: "next"; op: OpId } | { kind: "undo"; keep: number } {
  for (let keep = recipe.length; keep >= 0; keep -= 1) {
    const state = run(level.cipher, recipe.slice(0, keep));
    if (state.failedAt !== null) continue;
    const route = shortest(state.out, level.plain, level.par);
    if (route && route.length > 0 && keep + route.length <= level.par) {
      return keep === recipe.length ? { kind: "next", op: route[0] } : { kind: "undo", keep };
    }
  }
  return { kind: "undo", keep: 0 };
}
