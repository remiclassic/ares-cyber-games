import { createRng, nextInt, pick, type Difficulty, type Rng } from "../core";

// Crib: a message was XORed with a short repeating key. A little of the plain text is already
// known (a "crib"), and that is enough: cipher XOR plain gives the key. Bytes are 0–255.

export type Crib = Readonly<{ pos: number; text: string; why: string }>;

export type Level = Readonly<{
  cipher: readonly number[];
  keyLength: number;
  key: readonly number[];
  plain: string;
  crib: Crib | null; // null: no known text, only the habit that spaces are the commonest byte
  par: number; // bit flips needed from an all-zero key
}>;

export const toHex = (byte: number): string => byte.toString(16).toUpperCase().padStart(2, "0");
export const bitsOf = (byte: number): number[] => [7, 6, 5, 4, 3, 2, 1, 0].map((bit) => (byte >> bit) & 1);
export const popcount = (byte: number): number => bitsOf(byte).reduce((sum, bit) => sum + bit, 0);
export const printable = (byte: number): boolean => byte >= 0x20 && byte <= 0x7e;

export function xor(bytes: readonly number[], key: readonly number[]): number[] {
  return bytes.map((byte, index) => byte ^ key[index % key.length]);
}

export const bytesOf = (text: string): number[] => [...text].map((ch) => ch.charCodeAt(0));
export const textOf = (bytes: readonly number[]): string => bytes.map((byte) => (printable(byte) ? String.fromCharCode(byte) : "·")).join("");

export function isSolved(level: Level, key: readonly number[]): boolean {
  return xor(level.cipher, key).every((byte, index) => byte === level.plain.charCodeAt(index));
}

// The key byte a column implies if its plain text is `expected`: the whole trick in one line.
export function impliedKey(cipherByte: number, expected: string): number {
  return cipherByte ^ expected.charCodeAt(0);
}

// Cipher bytes by how often they appear, commonest first.
export function frequencies(cipher: readonly number[]): { byte: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const byte of cipher) counts.set(byte, (counts.get(byte) ?? 0) + 1);
  return [...counts.entries()].map(([byte, count]) => ({ byte, count })).sort((a, b) => b.count - a.count || a.byte - b.byte);
}

// ---------- content (fictional) ----------
type Source = Readonly<{ plain: string; cribs: readonly (readonly [string, string])[] }>;

export const MESSAGES: readonly Source[] = [
  { plain: "GET /staff/payroll.csv", cribs: [["GET /", "It is a web request, so it starts with GET /"], [".csv", "The file it asks for is a spreadsheet export, so it ends with .csv"]] },
  { plain: "ssh admin@10.4.7.21 -p 22", cribs: [["ssh ", "It is a command from shell history, and it starts with ssh and a space"], ["@10.", "It connects to an address in 10.x, so it contains @10."]] },
  { plain: "password=Tuesday-Harbor9", cribs: [["password=", "It is a config line, and it starts with password="]] },
  { plain: "From: ceo@northgate.test", cribs: [["From: ", "It is a mail header, so it starts with From: and a space"], [".test", "The sender's domain ends in .test"]] },
  { plain: "backup_2026-11-30.tar.gz", cribs: [["backup_", "Backup files here are all named backup_ and a date"], [".tar.gz", "It is an archive, so it ends with .tar.gz"]] },
  { plain: "https://files.kestrel.test/q3", cribs: [["https://", "It is a link, so it starts with https://"]] },
  { plain: "user: j.okafor role: admin", cribs: [["user: ", "Records in this file start with user: and a space"], ["role: ", "Every record has a role: field"]] },
  { plain: "wire 48,200 to acct 7781", cribs: [["wire ", "Payment notes here start with the word wire and a space"], [" to acct ", "Every payment note contains the words “to acct” with a space on each side"]] },
  { plain: "Subject: invoice overdue", cribs: [["Subject: ", "It is a mail header, so it starts with Subject: and a space"]] },
  { plain: "C:\\Users\\Public\\run.bat", cribs: [["C:\\Users\\", "It is a Windows path under C:\\Users\\"], [".bat", "It is a batch file, so it ends with .bat"]] },
];

// Plain sentences where the space really is the commonest byte (checked by the tests).
export const SENTENCES: readonly string[] = [
  "meet at the old pier at ten",
  "do not use the lift on six",
  "the key is in the red tin on top",
  "we go in by the side door at two",
  "tell no one it is in bay four",
  "pay him in cash on the day",
];

type Plan = Readonly<{ keyLength: number; mode: "start" | "space" | "inside" }>;

const PLANS: Readonly<Record<Difficulty, Plan>> = {
  1: { keyLength: 1, mode: "start" },
  2: { keyLength: 1, mode: "space" },
  3: { keyLength: 2, mode: "start" },
  4: { keyLength: 3, mode: "inside" },
  5: { keyLength: 4, mode: "inside" },
};

// Key bytes with a few bits set and the top bit clear (text XOR such a key stays below 128),
// and never 0x20, which would only swap upper and lower case.
function keyByte(rng: Rng, taken: readonly number[]): number {
  for (;;) {
    const byte = nextInt(rng, 1, 128);
    const ones = popcount(byte);
    if (ones >= 2 && ones <= 4 && byte !== 0x20 && !taken.includes(byte)) return byte;
  }
}

export function generate(difficulty: Difficulty, seed: string): Level {
  const rng = createRng(`crib/${seed}`);
  const plan = PLANS[difficulty];
  const key: number[] = [];
  while (key.length < plan.keyLength) key.push(keyByte(rng, key));
  const par = key.reduce((sum, byte) => sum + popcount(byte), 0);
  if (plan.mode === "space") {
    const plain = pick(rng, SENTENCES);
    return { cipher: xor(bytesOf(plain), key), keyLength: 1, key, plain, crib: null, par };
  }
  for (;;) {
    const source = pick(rng, MESSAGES);
    const options = source.cribs
      .map(([text, why]) => ({ text, why, pos: source.plain.indexOf(text) }))
      // The known text has to cover every key byte, and "inside" means not at the very start.
      .filter((crib) => crib.text.length >= plan.keyLength && (plan.mode === "start" ? crib.pos === 0 : crib.pos > 0));
    if (options.length === 0) continue;
    return { cipher: xor(bytesOf(source.plain), key), keyLength: plan.keyLength, key, plain: source.plain, crib: pick(rng, options), par };
  }
}

// One whole key byte: the first that is not right yet.
export function hint(level: Level, key: readonly number[]): { index: number; byte: number } | null {
  const index = level.key.findIndex((byte, at) => key[at] !== byte);
  return index < 0 ? null : { index, byte: level.key[index] };
}
