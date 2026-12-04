import { createRng, nextInt, pick, sample, type Difficulty, type Rng } from "../core";

// Chokepoint: a flat network where everything on a line can talk to its neighbour. An attacker
// starts at the entry points and moves along the lines. Block the fewest lines so no route
// reaches a crown jewel, without cutting a route the business needs.

export type Role = "entry" | "jewel" | "plain";
export type Site = Readonly<{ id: string; label: string; x: number; y: number; can: Role }>;
export type Flow = Readonly<{ a: string; b: string; label: string }>;

export type Topology = Readonly<{
  id: string;
  name: string;
  sites: readonly Site[];
  links: readonly (readonly [string, string])[];
  flows: readonly Flow[]; // business routes a puzzle may require
}>;

export type Level = Readonly<{
  topology: Topology;
  entries: readonly string[];
  jewels: readonly string[];
  flows: readonly Flow[];
  budget: number; // the fewest blocks that work
  answer: readonly number[]; // link indexes: the only set of that size that works
}>;

export function reach(topology: Topology, cut: ReadonlySet<number>, from: readonly string[]): Map<string, string | null> {
  // Breadth-first: each reached site remembers the site it was reached from.
  const seen = new Map<string, string | null>(from.map((id) => [id, null]));
  const queue = [...from];
  while (queue.length) {
    const here = queue.shift()!;
    topology.links.forEach(([a, b], index) => {
      if (cut.has(index)) return;
      const there = a === here ? b : b === here ? a : null;
      if (there && !seen.has(there)) {
        seen.set(there, here);
        queue.push(there);
      }
    });
  }
  return seen;
}

function trail(seen: Map<string, string | null>, to: string): string[] {
  const path: string[] = [];
  for (let at: string | null = to; at; at = seen.get(at) ?? null) path.unshift(at);
  return path;
}

export type Verdict = Readonly<{
  reached: ReadonlySet<string>; // everywhere the attacker can get to
  exposed: readonly string[]; // jewels the attacker reaches
  route: readonly string[] | null; // one attack route, entry to jewel
  broken: readonly number[]; // indexes of required flows that no longer connect
  solved: boolean;
}>;

export function evaluate(level: Level, cut: ReadonlySet<number>): Verdict {
  const seen = reach(level.topology, cut, level.entries);
  const exposed = level.jewels.filter((id) => seen.has(id));
  const broken = level.flows.map((flow, index) => (reach(level.topology, cut, [flow.a]).has(flow.b) ? -1 : index)).filter((index) => index >= 0);
  return {
    reached: new Set(seen.keys()),
    exposed,
    route: exposed.length ? trail(seen, exposed[0]) : null,
    broken,
    solved: exposed.length === 0 && broken.length === 0 && cut.size <= level.budget,
  };
}

function* subsets(count: number, size: number, from = 0, chosen: number[] = []): Generator<number[]> {
  if (chosen.length === size) {
    yield [...chosen];
    return;
  }
  for (let index = from; index <= count - (size - chosen.length); index += 1) {
    chosen.push(index);
    yield* subsets(count, size, index + 1, chosen);
    chosen.pop();
  }
}

type Case = Pick<Level, "topology" | "entries" | "jewels" | "flows">;

// The same question as evaluate(), asked thousands of times while a puzzle is being built, so
// it works on bit masks: one bit per site, one bit per line.
type Compiled = Readonly<{ ends: readonly (readonly [number, number])[]; entries: number; jewels: number; flows: readonly (readonly [number, number])[] }>;

function compile(level: Case): Compiled {
  const at = (id: string) => level.topology.sites.findIndex((entry) => entry.id === id);
  const mask = (ids: readonly string[]) => ids.reduce((bits, id) => bits | (1 << at(id)), 0);
  return {
    ends: level.topology.links.map(([a, b]) => [at(a), at(b)] as const),
    entries: mask(level.entries),
    jewels: mask(level.jewels),
    flows: level.flows.map((flow) => [at(flow.a), at(flow.b)] as const),
  };
}

function spread(compiled: Compiled, cut: number, from: number): number {
  let seen = from;
  for (let grew = true; grew; ) {
    grew = false;
    for (let index = 0; index < compiled.ends.length; index += 1) {
      if (cut & (1 << index)) continue;
      const a = 1 << compiled.ends[index][0];
      const b = 1 << compiled.ends[index][1];
      if (seen & a && !(seen & b)) { seen |= b; grew = true; }
      else if (seen & b && !(seen & a)) { seen |= a; grew = true; }
    }
  }
  return seen;
}

const works = (compiled: Compiled, cut: number): boolean =>
  (spread(compiled, cut, compiled.entries) & compiled.jewels) === 0 && compiled.flows.every(([a, b]) => (spread(compiled, cut, 1 << a) & (1 << b)) !== 0);

// Every set of exactly `size` blocks that solves the case.
export function answers(level: Case, size: number): number[][] {
  const compiled = compile(level);
  const found: number[][] = [];
  for (const cut of subsets(level.topology.links.length, size)) if (works(compiled, cut.reduce((bits, index) => bits | (1 << index), 0))) found.push(cut);
  return found;
}

// The fewest blocks that work, and every way to do it with that many. Null if it cannot be done.
export function fewest(level: Case, limit = 4): { budget: number; sets: number[][] } | null {
  for (let size = 0; size <= limit; size += 1) {
    const sets = answers(level, size);
    if (sets.length) return { budget: size, sets };
  }
  return null;
}

// ---------- the networks ----------
const site = (id: string, label: string, x: number, y: number, can: Role = "plain"): Site => ({ id, label, x, y, can });

export const TOPOLOGIES: readonly Topology[] = [
  {
    id: "office",
    name: "Head office",
    sites: [
      site("inet", "Internet", 8, 14, "entry"),
      site("guest", "Guest Wi-Fi", 8, 50, "entry"),
      site("web", "Web server", 32, 10),
      site("staff", "Staff laptops", 34, 38),
      site("print", "Printer", 54, 56, "entry"),
      site("app", "App server", 58, 10),
      site("files", "File server", 62, 34),
      site("db", "Customer DB", 90, 12, "jewel"),
      site("pay", "Payroll", 90, 46, "jewel"),
    ],
    links: [["inet", "web"], ["inet", "guest"], ["inet", "staff"], ["web", "app"], ["app", "db"], ["staff", "app"], ["staff", "files"], ["staff", "print"], ["guest", "print"], ["guest", "staff"], ["print", "files"], ["files", "pay"], ["app", "files"], ["files", "db"]],
    flows: [
      { a: "guest", b: "inet", label: "Guests browse the internet" },
      { a: "inet", b: "web", label: "Customers reach the website" },
      { a: "staff", b: "files", label: "Staff open shared files" },
      { a: "staff", b: "print", label: "Staff print" },
      { a: "app", b: "db", label: "The app reads customer records" },
      { a: "files", b: "pay", label: "Payroll saves to the file server" },
      { a: "staff", b: "app", label: "Staff use the app" },
      { a: "web", b: "app", label: "The website calls the app" },
    ],
  },
  {
    id: "plant",
    name: "Bottling plant",
    sites: [
      site("inet", "Internet", 8, 10, "entry"),
      site("vendor", "Vendor laptop", 8, 52, "entry"),
      site("office", "Office PCs", 30, 12),
      site("jump", "Jump host", 40, 32),
      site("cam", "CCTV", 24, 58, "entry"),
      site("hist", "Historian", 54, 10),
      site("eng", "Engineering PC", 56, 40),
      site("hmi", "Operator panel", 78, 34),
      site("plc", "Line controller", 92, 10, "jewel"),
      site("safety", "Safety system", 92, 48, "jewel"),
    ],
    links: [["inet", "office"], ["office", "hist"], ["office", "jump"], ["jump", "eng"], ["vendor", "jump"], ["vendor", "eng"], ["cam", "eng"], ["cam", "office"], ["hist", "hmi"], ["eng", "hmi"], ["hmi", "plc"], ["hmi", "safety"], ["eng", "safety"], ["hist", "eng"], ["vendor", "cam"], ["eng", "plc"]],
    flows: [
      { a: "office", b: "hist", label: "The office reads production reports" },
      { a: "eng", b: "plc", label: "Engineers program the line" },
      { a: "hmi", b: "plc", label: "Operators run the line" },
      { a: "vendor", b: "jump", label: "The vendor signs in to the jump host" },
      { a: "inet", b: "office", label: "The office browses the internet" },
      { a: "hmi", b: "safety", label: "The panel shows safety status" },
      { a: "jump", b: "eng", label: "The jump host reaches engineering" },
      { a: "hist", b: "hmi", label: "The historian collects from the panel" },
    ],
  },
  {
    id: "shop",
    name: "High-street shop",
    sites: [
      site("inet", "Internet", 8, 30, "entry"),
      site("kiosk", "Order kiosk", 30, 8, "entry"),
      site("wifi", "Guest Wi-Fi", 28, 54, "entry"),
      site("pos", "Tills", 54, 10),
      site("back", "Back-office PC", 52, 34),
      site("cam", "Cameras", 56, 56, "entry"),
      site("stock", "Stock system", 76, 24),
      site("card", "Card payments", 92, 8, "jewel"),
      site("safe", "Cash-office server", 92, 48, "jewel"),
    ],
    links: [["inet", "wifi"], ["inet", "kiosk"], ["inet", "back"], ["kiosk", "pos"], ["pos", "card"], ["pos", "stock"], ["back", "stock"], ["back", "pos"], ["wifi", "back"], ["wifi", "cam"], ["cam", "back"], ["stock", "safe"], ["back", "safe"], ["cam", "safe"], ["kiosk", "back"]],
    flows: [
      { a: "wifi", b: "inet", label: "Guests browse the internet" },
      { a: "pos", b: "card", label: "The tills take card payments" },
      { a: "back", b: "stock", label: "The manager checks stock" },
      { a: "pos", b: "stock", label: "The tills look up stock" },
      { a: "back", b: "safe", label: "The manager cashes up" },
      { a: "kiosk", b: "inet", label: "The kiosk fetches the menu" },
      { a: "inet", b: "back", label: "The back office gets email" },
      { a: "back", b: "pos", label: "The manager updates the tills" },
    ],
  },
  {
    id: "cloud",
    name: "Online store",
    sites: [
      site("inet", "Internet", 8, 28, "entry"),
      site("dev", "Developer laptop", 8, 54, "entry"),
      site("lb", "Load balancer", 28, 10),
      site("bastion", "Bastion", 30, 36),
      site("ci", "Build server", 32, 56, "entry"),
      site("web", "Web tier", 50, 10),
      site("api", "API tier", 66, 26),
      site("cache", "Cache", 64, 57),
      site("db", "Orders DB", 92, 8, "jewel"),
      site("vault", "Secrets vault", 92, 30, "jewel"),
      site("admin", "Admin console", 90, 54, "jewel"),
    ],
    links: [["inet", "lb"], ["lb", "web"], ["web", "api"], ["api", "db"], ["api", "vault"], ["api", "cache"], ["inet", "bastion"], ["bastion", "web"], ["bastion", "admin"], ["dev", "ci"], ["dev", "bastion"], ["ci", "web"], ["ci", "api"], ["ci", "vault"], ["cache", "admin"], ["bastion", "cache"]],
    flows: [
      { a: "inet", b: "lb", label: "Customers reach the load balancer" },
      { a: "lb", b: "web", label: "The load balancer feeds the web tier" },
      { a: "api", b: "db", label: "The API reads orders" },
      { a: "api", b: "vault", label: "The API fetches its secrets" },
      { a: "dev", b: "ci", label: "Developers push to the build server" },
      { a: "bastion", b: "admin", label: "Admins work through the bastion" },
      { a: "web", b: "api", label: "The web tier calls the API" },
      { a: "api", b: "cache", label: "The API uses the cache" },
    ],
  },
];

type Plan = Readonly<{ topologies: readonly string[]; entries: number; jewels: number; flows: number; budget: readonly number[] }>;

const PLANS: Readonly<Record<Difficulty, Plan>> = {
  1: { topologies: ["shop", "office"], entries: 1, jewels: 1, flows: 1, budget: [2] },
  2: { topologies: ["office", "shop"], entries: 1, jewels: 1, flows: 2, budget: [2, 3] },
  3: { topologies: ["plant", "shop", "office", "cloud"], entries: 1, jewels: 2, flows: 2, budget: [3] },
  4: { topologies: ["cloud", "office", "plant", "shop"], entries: 2, jewels: 2, flows: 3, budget: [3, 4] },
  5: { topologies: ["plant", "cloud"], entries: 2, jewels: 2, flows: 3, budget: [4] },
};

const degree = (topology: Topology, id: string): number[] => topology.links.map(([a, b], index) => (a === id || b === id ? index : -1)).filter((index) => index >= 0);

// "Unplug the thing" is not a puzzle: skip cases where the answer is simply every line out of
// the entry points, every line into the jewels, or every line of one of those sites.
function isolatesOneSite(level: Case, answer: readonly number[]): boolean {
  const same = (lines: readonly number[]) => lines.length === answer.length && lines.every((index) => answer.includes(index));
  const boundary = (ids: readonly string[]) => level.topology.links.map(([a, b], index) => (ids.includes(a) !== ids.includes(b) ? index : -1)).filter((index) => index >= 0);
  return same(boundary(level.entries)) || same(boundary(level.jewels)) || [...level.entries, ...level.jewels].some((id) => same(degree(level.topology, id)));
}

function candidate(rng: Rng, plan: Plan): Case {
  const chosen = pick(rng, plan.topologies);
  const topology = TOPOLOGIES.find((entry) => entry.id === chosen)!;
  const ids = (role: Role) => topology.sites.filter((entry) => entry.can === role).map((entry) => entry.id);
  return {
    topology,
    entries: sample(rng, ids("entry"), plan.entries),
    jewels: sample(rng, ids("jewel"), plan.jewels),
    flows: sample(rng, topology.flows, plan.flows),
  };
}

export function generate(difficulty: Difficulty, seed: string): Level {
  const rng = createRng(`chokepoint/${seed}`);
  const plan = PLANS[difficulty];
  for (let attempt = 0; attempt < 3000; attempt += 1) {
    const draft = candidate(rng, plan);
    const best = fewest(draft, Math.max(...plan.budget));
    // One answer only, of the size this level asks for.
    if (!best || best.sets.length !== 1 || !plan.budget.includes(best.budget)) continue;
    if (difficulty > 1 && isolatesOneSite(draft, best.sets[0])) continue;
    return { ...draft, budget: best.budget, answer: best.sets[0] };
  }
  throw new Error(`chokepoint: no level for difficulty ${difficulty}, seed ${seed} (${nextInt(rng, 0, 9)})`);
}

// A line to block next, or a block to lift because it is not part of the answer.
export function hint(level: Level, cut: ReadonlySet<number>): { kind: "block" | "lift"; link: number } | null {
  const wrong = [...cut].find((index) => !level.answer.includes(index));
  if (wrong !== undefined) return { kind: "lift", link: wrong };
  const next = level.answer.find((index) => !cut.has(index));
  return next === undefined ? null : { kind: "block", link: next };
}

export const labelOf = (topology: Topology, id: string): string => topology.sites.find((entry) => entry.id === id)?.label ?? id;
