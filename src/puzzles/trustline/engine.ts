import { createRng, nextInt, pick, shuffle, type Difficulty, type Rng } from "../core";

// Trustline: a browser is connecting to a site. From a pile of certificates, build the chain it
// would accept: the server's certificate, each certificate that signed the one before it, and a
// root the device already trusts. Dates are whole days, counted from 1 January 2026.

export type Cert = Readonly<{
  id: string;
  subject: string; // who the certificate is for
  names: readonly string[]; // host names it covers (server certificates only)
  issuer: string; // who signed it
  from: number; // first day valid
  to: number; // last day valid (inclusive)
  ca: boolean; // may sign other certificates
  keyId: string; // this certificate's own key
  signedBy: string; // the key that signed it
  trusted: boolean; // already in the device's trust store
}>;

export type Level = Readonly<{
  host: string;
  today: number;
  length: number; // certificates in the chain (3 or 4)
  cards: readonly Cert[];
  answer: readonly string[]; // card ids, server certificate first
  traps: Readonly<Record<string, string>>; // card id -> the one thing wrong with it
}>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDay(day: number): string {
  const date = new Date(Date.UTC(2026, 0, 1 + day));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

// A wildcard covers exactly one label: *.shop.test matches a.shop.test, not a.b.shop.test or shop.test.
export function nameMatches(host: string, pattern: string): boolean {
  if (!pattern.startsWith("*.")) return pattern === host;
  const rest = pattern.slice(1);
  return host.endsWith(rest) && !host.slice(0, host.length - rest.length).includes(".") && host.length > rest.length;
}

export type Check = Readonly<{ slot: number; ok: boolean; text: string }>;

export const slotName = (level: Level, slot: number): string => (slot === 0 ? "Server certificate" : slot === level.length - 1 ? "Root" : level.length === 4 ? `Intermediate ${slot}` : "Intermediate");

// The checks a browser makes, in order, for the chain as laid out. A slot left empty fails.
export function validate(level: Level, chain: readonly (Cert | null)[]): Check[] {
  const checks: Check[] = [];
  const add = (slot: number, ok: boolean, text: string) => checks.push({ slot, ok, text });
  for (let slot = 0; slot < level.length; slot += 1) {
    const cert = chain[slot];
    if (!cert) {
      add(slot, false, `${slotName(level, slot)}: nothing here yet.`);
      continue;
    }
    if (slot === 0) {
      const covered = cert.names.some((name) => nameMatches(level.host, name));
      add(slot, covered, covered ? `Covers ${level.host}.` : cert.names.length ? `Is for ${cert.names.join(", ")}, which does not cover ${level.host}.${cert.names.some((name) => name.startsWith("*.")) ? " A * stands for one label only." : ""}` : `Names no host at all: it is not a server certificate.`);
    }
    if (level.today < cert.from) add(slot, false, `Not valid until ${formatDay(cert.from)}. Today is ${formatDay(level.today)}.`);
    else if (level.today > cert.to) add(slot, false, `Expired on ${formatDay(cert.to)}. Today is ${formatDay(level.today)}.`);
    else add(slot, true, `In date (to ${formatDay(cert.to)}).`);
    const next = chain[slot + 1];
    if (slot < level.length - 1 && next) {
      if (cert.issuer !== next.subject) add(slot, false, `Was issued by “${cert.issuer}”, but the next certificate is “${next.subject}”.`);
      else if (cert.signedBy !== next.keyId) add(slot, false, `Names the right issuer, but was signed by key ${cert.signedBy} and the next certificate holds key ${next.keyId}. Same name, different key: the signature would not verify.`);
      else if (!next.ca) add(slot, false, `“${next.subject}” is not allowed to sign certificates (CA: no), so its signature counts for nothing.`);
      else add(slot, true, `Signed by the next certificate (key ${next.keyId}).`);
    }
    if (slot === level.length - 1) {
      const selfSigned = cert.issuer === cert.subject && cert.signedBy === cert.keyId;
      if (!selfSigned) add(slot, false, `Is signed by someone else (“${cert.issuer}”), so it is not a root: the chain does not end here.`);
      else if (!cert.trusted) add(slot, false, `Signs itself, and is not in this device's trust store. Anyone can make a root; only the ones already on the device count.`);
      else add(slot, true, "A root this device already trusts.");
    }
  }
  return checks;
}

export function isValid(level: Level, chain: readonly (Cert | null)[]): boolean {
  return validate(level, chain).every((check) => check.ok);
}

// Every ordered pick of `length` cards that passes: a well-made level has exactly one.
export function validChains(level: Level): string[][] {
  const found: string[][] = [];
  const walk = (chain: Cert[]) => {
    if (chain.length === level.length) {
      if (isValid(level, chain)) found.push(chain.map((cert) => cert.id));
      return;
    }
    for (const card of level.cards) if (!chain.includes(card)) walk([...chain, card]);
  };
  walk([]);
  return found;
}

// ---------- generation ----------
const ORGS: readonly Readonly<{ org: string; domain: string }>[] = [
  { org: "Harborline", domain: "harborline.test" },
  { org: "Tidewater Clinic", domain: "tidewaterclinic.test" },
  { org: "Northgate Bank", domain: "northgate.test" },
  { org: "Kestrel Freight", domain: "kestrelfreight.test" },
  { org: "Pinecrest College", domain: "pinecrest.test" },
  { org: "Lumen Grocers", domain: "lumengrocers.test" },
];
const HOSTS: readonly string[] = ["portal", "mail", "pay", "vpn", "login", "app"];
const REGIONS: readonly string[] = ["eu", "us", "apac"];
// Fictional certificate authorities.
const FAMILIES: readonly Readonly<{ root: string; mid: string; issuing: string }>[] = [
  { root: "Meridian Root CA", mid: "Meridian Policy CA 2", issuing: "Meridian TLS CA 3" },
  { root: "Aldgate Global Root", mid: "Aldgate Regional CA G2", issuing: "Aldgate Issuing CA 7" },
  { root: "Cobalt Trust Root R2", mid: "Cobalt Services CA", issuing: "Cobalt Server CA 4" },
  { root: "Sable Root Authority", mid: "Sable Secure CA B", issuing: "Sable Web CA 11" },
];
const STRANGERS: readonly string[] = ["QuickCert Free Root", "Office Proxy Root", "localhost Dev Root", "Unity Inspect CA"];

type Trap = "other-host" | "expired-server" | "early-server" | "wildcard-depth" | "expired-ca" | "wrong-key" | "not-a-ca" | "untrusted-root" | "expired-root" | "lookalike-root";

const TRAPS: Readonly<Record<Difficulty, readonly Trap[]>> = {
  1: ["other-host", "untrusted-root"],
  2: ["other-host", "expired-server", "expired-ca", "untrusted-root"],
  3: ["expired-server", "wrong-key", "not-a-ca", "lookalike-root"],
  4: ["wildcard-depth", "expired-ca", "wrong-key", "untrusted-root", "early-server"],
  5: ["wildcard-depth", "early-server", "wrong-key", "not-a-ca", "expired-root", "lookalike-root"],
};

export const TRAP_TEXT: Readonly<Record<Trap, string>> = {
  "other-host": "It is for a different host.",
  "expired-server": "It has expired.",
  "early-server": "It is not valid yet.",
  "wildcard-depth": "Its wildcard covers one label, and this host has two.",
  "expired-ca": "It has expired, although the name and key are right.",
  "wrong-key": "Same name as the real issuer, different key.",
  "not-a-ca": "It is not allowed to sign certificates.",
  "untrusted-root": "It signs itself, but it is not in the trust store.",
  "expired-root": "It is in the trust store, but it has expired.",
  "lookalike-root": "Same name as the trusted root, different key, and not in the trust store.",
};

function keyId(rng: Rng, taken: Set<string>): string {
  for (;;) {
    const hex = () => nextInt(rng, 16, 256).toString(16).toUpperCase();
    const id = `${hex()}:${hex()}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

export function generate(difficulty: Difficulty, seed: string): Level {
  const rng = createRng(`trustline/${seed}`);
  const keys = new Set<string>();
  const { domain } = pick(rng, ORGS);
  const family = pick(rng, FAMILIES);
  const length = difficulty >= 4 ? 4 : 3;
  const deep = difficulty >= 4; // the host has two labels under the domain, so wildcards matter
  const sub = pick(rng, HOSTS);
  const host = deep ? `${sub}.${pick(rng, REGIONS)}.${domain}` : `${sub}.${domain}`;
  const today = nextInt(rng, 200, 420);
  let serial = 0;
  // A copy of another certificate (`{ ...server, ... }`) still gets its own id.
  const make = (fields: Omit<Cert, "id"> & { id?: string }): Cert => ({ ...fields, id: `c${(serial += 1)}` });

  // The real chain.
  const rootKey = keyId(rng, keys);
  const root = make({ subject: family.root, names: [], issuer: family.root, from: today - 3200, to: today + 2900, ca: true, keyId: rootKey, signedBy: rootKey, trusted: true });
  const midKey = keyId(rng, keys);
  const mid = length === 4 ? make({ subject: family.mid, names: [], issuer: family.root, from: today - 1500, to: today + 1400, ca: true, keyId: midKey, signedBy: rootKey, trusted: false }) : null;
  const issuingKey = keyId(rng, keys);
  const issuing = make({ subject: family.issuing, names: [], issuer: mid ? family.mid : family.root, from: today - 700, to: today + 600, ca: true, keyId: issuingKey, signedBy: mid ? midKey : rootKey, trusted: false });
  // At level 5 the real server certificate runs out today: the last day still counts.
  const serverTo = difficulty === 5 ? today : today + nextInt(rng, 20, 70);
  const serverNames = deep ? [`*.${host.split(".").slice(1).join(".")}`] : [host];
  const server = make({ subject: host, names: serverNames, issuer: family.issuing, from: serverTo - 90, to: serverTo, ca: false, keyId: keyId(rng, keys), signedBy: issuingKey, trusted: false });
  const answer = [server, issuing, ...(mid ? [mid] : []), root].map((cert) => cert.id);

  const traps: Record<string, string> = {};
  const cards: Cert[] = [server, issuing, ...(mid ? [mid] : []), root];
  const trap = (kind: Trap, cert: Cert) => {
    traps[cert.id] = TRAP_TEXT[kind];
    cards.push(cert);
  };
  for (const kind of TRAPS[difficulty]) {
    if (kind === "other-host") {
      const other = pick(rng, HOSTS.filter((name) => name !== sub));
      const name = deep ? `${other}.${host.split(".").slice(1).join(".")}` : `${other}.${domain}`;
      trap(kind, make({ ...server, subject: name, names: [name], keyId: keyId(rng, keys) }));
    } else if (kind === "expired-server") {
      trap(kind, make({ ...server, from: today - 95, to: today - nextInt(rng, 1, 6), keyId: keyId(rng, keys) }));
    } else if (kind === "early-server") {
      trap(kind, make({ ...server, from: today + 1, to: today + 91, keyId: keyId(rng, keys) }));
    } else if (kind === "wildcard-depth") {
      trap(kind, make({ ...server, subject: `*.${domain}`, names: [`*.${domain}`], keyId: keyId(rng, keys) }));
    } else if (kind === "expired-ca") {
      // The same CA and key as the real issuer, on a certificate that has run out.
      trap(kind, make({ ...issuing, from: today - 1500, to: today - nextInt(rng, 2, 40) }));
    } else if (kind === "wrong-key") {
      const target = mid && nextInt(rng, 0, 2) === 0 ? mid : issuing;
      trap(kind, make({ ...target, keyId: keyId(rng, keys) }));
    } else if (kind === "not-a-ca") {
      // Holds the real issuer's name and key, but is flagged as an end certificate.
      trap(kind, make({ ...issuing, ca: false, from: today - 300, to: today + 300 }));
    } else if (kind === "untrusted-root") {
      const name = pick(rng, STRANGERS);
      const key = keyId(rng, keys);
      trap(kind, make({ subject: name, names: [], issuer: name, from: today - 400, to: today + 3000, ca: true, keyId: key, signedBy: key, trusted: false }));
    } else if (kind === "expired-root") {
      trap(kind, make({ ...root, from: today - 7000, to: today - nextInt(rng, 3, 90) }));
    } else if (kind === "lookalike-root") {
      const key = keyId(rng, keys);
      trap(kind, make({ ...root, keyId: key, signedBy: key, trusted: false }));
    }
  }
  return { host, today, length, cards: shuffle(rng, cards), answer, traps };
}

// The first slot that does not hold the right card, and the card that belongs there.
export function hint(level: Level, chain: readonly (Cert | null)[]): { slot: number; card: Cert } | null {
  for (let slot = 0; slot < level.length; slot += 1) {
    if (chain[slot]?.id !== level.answer[slot]) return { slot, card: level.cards.find((card) => card.id === level.answer[slot])! };
  }
  return null;
}
