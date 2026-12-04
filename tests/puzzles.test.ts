import { describe, expect, it } from "vitest";
import { DIFFICULTIES, dailyDifficulty, dailySeed, dateKey, ladderSeed, stars } from "../src/puzzles/core";
import * as carve from "../src/puzzles/carve/engine";
import * as choke from "../src/puzzles/chokepoint/engine";
import * as crib from "../src/puzzles/crib/engine";
import * as octal from "../src/puzzles/octal/engine";
import * as peel from "../src/puzzles/peel/engine";
import * as trust from "../src/puzzles/trustline/engine";

// Every puzzle is generated from a seed, so the tests walk many seeds per level and prove
// each one can be solved, and (where the puzzle promises it) solved in only one way.
const SEEDS = Array.from({ length: 20 }, (_, index) => `seed-${index}`);
const each = (run: (difficulty: (typeof DIFFICULTIES)[number], seed: string) => void, seeds: readonly string[] = SEEDS) => {
  for (const difficulty of DIFFICULTIES) for (const seed of seeds) run(difficulty, seed);
};
// Chokepoint proves each puzzle has one answer by trying every set of blocks, so it gets fewer seeds.
const FEWER = SEEDS.slice(0, 8);

describe("shared rules", () => {
  it("gives three stars only for a clean solve", () => {
    expect(stars({ moves: 3, misses: 0, hints: 0 }, 3)).toBe(3);
    expect(stars({ moves: 5, misses: 0, hints: 0 }, 3, 2)).toBe(3);
    expect(stars({ moves: 6, misses: 0, hints: 0 }, 3, 2)).toBe(2);
    expect(stars({ moves: 3, misses: 1, hints: 0 }, 3)).toBe(2);
    expect(stars({ moves: 3, misses: 0, hints: 1 }, 3)).toBe(2);
    expect(stars({ moves: 3, misses: 3, hints: 0 }, 3)).toBe(1);
    expect(stars({ moves: 3, misses: 0, hints: 2 }, 3)).toBe(1);
  });

  it("gives the same daily puzzle to everyone on the same day, and a new one the next", () => {
    const monday = dateKey(new Date(2026, 11, 7));
    const tuesday = dateKey(new Date(2026, 11, 8));
    expect(monday).toBe("2026-12-07");
    expect(dailySeed("peel", monday)).not.toBe(dailySeed("peel", tuesday));
    expect(peel.generate(dailyDifficulty(monday), dailySeed("peel", monday))).toEqual(peel.generate(dailyDifficulty(monday), dailySeed("peel", monday)));
    for (let day = 1; day <= 28; day += 1) expect(dailyDifficulty(dateKey(new Date(2026, 1, day)))).toBeGreaterThanOrEqual(3);
    expect(ladderSeed("peel", 2)).toBe("peel/ladder/2");
  });
});

describe("Peel (encodings)", () => {
  it("round-trips every encoding", () => {
    const text = "GET /a?b=1&c=two words HTTP/1.1";
    for (const id of peel.OP_ORDER) {
      const decoded = peel.OPS[id].decode(peel.OPS[id].encode(text));
      expect(decoded.ok && decoded.out).toBe(text);
      expect(peel.OPS[id].encode("admin/1")).toBe(peel.OPS[id].sample);
    }
  });

  it("refuses input that is not the encoding, and says why", () => {
    const why = (id: peel.OpId, text: string) => {
      const result = peel.OPS[id].decode(text);
      return result.ok ? "" : result.why;
    };
    expect(why("hex", "4r6s")).toContain("“r”");
    expect(why("hex", "abc")).toContain("pairs");
    expect(why("b64", "abc")).toContain("groups of four");
    expect(why("b64", "==QbhR2b")).toContain("back to front");
    expect(why("b64", "a%20b")).toContain("“%”");
    expect(why("url", "plain")).toContain("no %");
    expect(why("rot13", "1234")).toContain("only moves letters");
  });

  it("builds puzzles that need every layer and unwrap to readable text", () => {
    each((difficulty, seed) => {
      const level = peel.generate(difficulty, seed);
      const expected = [1, 2, 3, 3, 4][difficulty - 1];
      expect(level.layers).toHaveLength(expected);
      expect(level.par).toBe(expected);
      expect(level.cipher.length).toBeLessThanOrEqual(170);
      // Peeling in reverse order solves it.
      const state = peel.run(level.cipher, [...level.layers].reverse());
      expect(state.failedAt).toBeNull();
      expect(state.out).toBe(level.plain);
      expect(peel.isReadable(level.plain)).toBe(true);
      // No shorter recipe exists.
      expect(peel.shortest(level.cipher, level.plain, expected - 1)).toBeNull();
      if (difficulty === 3) expect(level.layers).toContain("rev");
      if (difficulty >= 4) expect(level.layers).toContain("rot13");
    });
  });

  it("hints the next step, and backs up when the recipe has gone wrong", () => {
    each((difficulty, seed) => {
      const level = peel.generate(difficulty, seed);
      const recipe: peel.OpId[] = [];
      for (let step = 0; step < level.par; step += 1) {
        const next = peel.hint(level, recipe);
        expect(next.kind).toBe("next");
        if (next.kind === "next") recipe.push(next.op);
      }
      expect(peel.run(level.cipher, recipe).out).toBe(level.plain);
    });
    const level = peel.generate(4, "seed-1");
    // A step the right recipe does not start with: the hint sends you back to the start.
    const wrong = peel.OP_ORDER.find((id) => id !== [...level.layers].reverse()[0] && peel.OPS[id].decode(level.cipher).ok);
    if (wrong) expect(peel.hint(level, [wrong])).toEqual({ kind: "undo", keep: 0 });
  });
});

describe("Carve (subnets)", () => {
  it("sizes a subnet to the smallest that fits", () => {
    expect([2, 3, 6, 7, 14, 15, 30, 31, 62, 63, 126].map(carve.needSize)).toEqual([4, 8, 8, 16, 16, 32, 32, 64, 64, 128, 128]);
    expect(carve.prefixOf(64)).toBe(26);
    expect(carve.maskOf(32)).toBe("255.255.255.224");
    expect(carve.describe("10.1.2", { start: 64, size: 32 })).toEqual({ network: "10.1.2.64/27", first: "10.1.2.65", last: "10.1.2.94", broadcast: "10.1.2.95", mask: "255.255.255.224" });
  });

  it("explains a wrong size either way", () => {
    const team = { id: "t", name: "Office", hosts: 25 };
    expect(carve.checkSize(team, 32).ok).toBe(true);
    const small = carve.checkSize(team, 16);
    const big = carve.checkSize(team, 64);
    expect(!small.ok && small.why).toContain("only 14 usable");
    expect(!big.ok && big.why).toContain("37 addresses spare");
  });

  it("refuses overlaps and off-boundary starts", () => {
    const level: carve.Level = { base: "10.0.0", teams: [{ id: "a", name: "A", hosts: 50 }, { id: "b", name: "B", hosts: 20 }], used: [{ start: 0, size: 32, label: "old lab" }], reserve: 0 };
    expect(carve.canPlace(level, {}, "a", { start: 0, size: 64 }).ok).toBe(false);
    expect(carve.canPlace(level, {}, "a", { start: 32, size: 64 }).ok).toBe(false);
    expect(carve.canPlace(level, {}, "a", { start: 64, size: 64 }).ok).toBe(true);
    expect(carve.canPlace(level, { a: { start: 64, size: 64 } }, "b", { start: 96, size: 32 }).ok).toBe(false);
    expect(carve.slots(level, {}, 64).map((slot) => slot.free)).toEqual([false, true, true, true]);
  });

  it("builds levels that can be solved, with the growth block left free", () => {
    each((difficulty, seed) => {
      const level = carve.generate(difficulty, seed);
      const answer = carve.solve(level);
      expect(answer).not.toBeNull();
      const result = carve.status(level, answer!);
      expect(result.solved).toBe(true);
      expect(level.reserve > 0).toBe(difficulty >= 3);
      if (level.reserve) expect(result.largestFree).toBeGreaterThanOrEqual(level.reserve);
      // Nothing is solved before the last team is down.
      expect(carve.status(level, {}).solved).toBe(false);
      for (const team of level.teams) expect(carve.usable(carve.needSize(team.hosts))).toBeGreaterThanOrEqual(team.hosts);
    });
  });

  it("any order of placing still finishes if you go largest first from there", () => {
    each((difficulty, seed) => {
      const level = carve.generate(difficulty, seed);
      // Put the largest team on its last free boundary instead of the first: still solvable.
      const largest = [...level.teams].sort((a, b) => b.hosts - a.hosts)[0];
      const size = carve.needSize(largest.hosts);
      const free = carve.slots(level, {}, size).filter((slot) => slot.free);
      const viable = free.filter((slot) => carve.solve(level, { [largest.id]: { start: slot.start, size } }));
      expect(viable.length).toBeGreaterThan(0);
    });
  });

  it("can be painted into a corner: a bad start leaves no answer", () => {
    // Two /26 teams and a /25 reserve: putting the /26s in different halves kills the reserve.
    const level: carve.Level = { base: "10.0.0", teams: [{ id: "a", name: "A", hosts: 50 }, { id: "b", name: "B", hosts: 40 }], used: [], reserve: 128 };
    expect(carve.solve(level, { a: { start: 0, size: 64 } })).not.toBeNull();
    const bad = { a: { start: 0, size: 64 }, b: { start: 128, size: 64 } };
    expect(carve.status(level, bad).solved).toBe(false);
    expect(carve.solve(level, bad)).toBeNull();
  });
});

describe("Octal (permissions)", () => {
  it("reads modes the way ls and chmod write them", () => {
    expect(octal.symbolic(0o640)).toBe("-rw-r-----");
    expect(octal.symbolic(0o751, "dir")).toBe("drwxr-x--x");
    expect(octal.octal(0o40)).toBe("040");
    expect(octal.bit("u", "r")).toBe(0o400);
    expect(octal.bit("o", "x")).toBe(0o001);
  });

  it("has one least-privilege answer per file, and it satisfies every line of the brief", () => {
    const expected: Record<string, number> = { notes: 0o640, handbook: 0o644, payroll: 0o660, backup: 0o750, key: 0o600, scanner: 0o710, reports: 0o750, dropbox: 0o753, www: 0o751, release: 0o460, answers: 0o604, kiosk: 0o570, logs: 0o750 };
    expect(octal.FILES.map((file) => file.id).sort()).toEqual(Object.keys(expected).sort());
    for (const file of octal.FILES) {
      expect(octal.target(file), file.id).toBe(expected[file.id]);
      expect(octal.audit(file, octal.target(file)), file.id).toEqual([]);
      // Every name in the brief is a listed person.
      for (const need of file.needs) expect(file.people.some((person) => person.name === need.who), `${file.id}: ${need.who}`).toBe(true);
      // Any other mode is flagged.
      for (let mode = 0; mode < 512; mode += 1) if (mode !== octal.target(file)) expect(octal.audit(file, mode).length, `${file.id} ${mode.toString(8)}`).toBeGreaterThan(0);
    }
  });

  it("checks one class only: the owner never falls through to the group", () => {
    const release = octal.FILES.find((file) => file.id === "release")!;
    const sam = release.people.find((person) => person.name === "sam")!;
    expect(octal.classOf(release, sam)).toBe("u");
    // Group-writable and owner read-only: Sam, though in the group, cannot write.
    expect(octal.audit(release, 0o460)).toEqual([]);
    expect(octal.audit(release, 0o660).some((finding) => finding.kind === "forbidden" && finding.text.includes("sam can change"))).toBe(true);
    const answers = octal.FILES.find((file) => file.id === "answers")!;
    expect(octal.audit(answers, 0o644).some((finding) => finding.text.includes("ravi can read"))).toBe(true);
  });

  it("builds levels of two to four files and hints one digit at a time", () => {
    each((difficulty, seed) => {
      const level = octal.generate(difficulty, seed);
      expect(level.files.length).toBeGreaterThanOrEqual(2);
      expect(new Set(level.files.map((file) => file.id)).size).toBe(level.files.length);
      const modes: Record<string, number> = Object.fromEntries(level.files.map((file) => [file.id, 0]));
      expect(octal.solved(level, modes)).toBe(false);
      for (let guard = 0; guard < 20; guard += 1) {
        const next = octal.hint(level, modes);
        if (!next) break;
        const shift = (2 - octal.CLASSES.indexOf(next.cls)) * 3;
        modes[next.file.id] = (modes[next.file.id] & ~(7 << shift)) | (next.digit << shift);
      }
      expect(octal.solved(level, modes)).toBe(true);
    });
  });
});

describe("Chokepoint (segmentation)", () => {
  it("has networks where every line and business route names real sites", () => {
    for (const topology of choke.TOPOLOGIES) {
      const ids = new Set(topology.sites.map((site) => site.id));
      expect(ids.size).toBe(topology.sites.length);
      for (const [a, b] of topology.links) expect(ids.has(a) && ids.has(b), `${topology.id}: ${a}-${b}`).toBe(true);
      for (const flow of topology.flows) expect(choke.reach(topology, new Set(), [flow.a]).has(flow.b), `${topology.id}: ${flow.label}`).toBe(true);
      expect(topology.links.length).toBeLessThanOrEqual(16);
    }
  });

  it("draws no line underneath a site it does not connect", () => {
    for (const topology of choke.TOPOLOGIES) {
      const at = (id: string) => topology.sites.find((site) => site.id === id)!;
      for (const [a, b] of topology.links) {
        for (const other of topology.sites) {
          if (other.id === a || other.id === b) continue;
          const dx = at(b).x - at(a).x;
          const dy = at(b).y - at(a).y;
          const along = Math.max(0, Math.min(1, ((other.x - at(a).x) * dx + (other.y - at(a).y) * dy) / (dx * dx + dy * dy)));
          const gap = Math.hypot(at(a).x + along * dx - other.x, at(a).y + along * dy - other.y);
          expect(gap, `${topology.id}: ${other.id} sits on ${a}-${b}`).toBeGreaterThan(5);
        }
      }
    }
  });

  it("builds puzzles with exactly one smallest answer", () => {
    each((difficulty, seed) => {
      const level = choke.generate(difficulty, seed);
      const best = choke.fewest(level, 4)!;
      expect(best.budget).toBe(level.budget);
      expect(best.sets).toEqual([[...level.answer]]);
      expect(choke.evaluate(level, new Set(level.answer)).solved).toBe(true);
      // Doing nothing leaves a jewel exposed, with a route to show for it.
      const open = choke.evaluate(level, new Set());
      expect(open.exposed.length).toBeGreaterThan(0);
      expect(open.route![0]).toBe(level.entries.find((id) => id === open.route![0]));
      expect(level.jewels).toContain(open.route![open.route!.length - 1]);
      // No entry is also a jewel or an end of a required route that must reach a jewel.
      expect(level.entries.some((id) => level.jewels.includes(id))).toBe(false);
    }, FEWER);
  }, 30_000);

  it("does not accept blocking everything", () => {
    const level = choke.generate(3, "seed-3");
    const all = new Set(level.topology.links.map((_, index) => index));
    const verdict = choke.evaluate(level, all);
    expect(verdict.exposed).toEqual([]);
    expect(verdict.broken.length).toBe(level.flows.length);
    expect(verdict.solved).toBe(false);
  });

  it("hints toward the answer and away from blocks that are not in it", () => {
    each((difficulty, seed) => {
      const level = choke.generate(difficulty, seed);
      const wrong = level.topology.links.findIndex((_, index) => !level.answer.includes(index));
      const cut = new Set<number>([wrong]);
      expect(choke.hint(level, cut)).toEqual({ kind: "lift", link: wrong });
      cut.clear();
      for (let step = choke.hint(level, cut); step; step = choke.hint(level, cut)) cut.add(step.link);
      expect(choke.evaluate(level, cut).solved).toBe(true);
    }, FEWER);
  }, 30_000);
});

describe("Trustline (certificates)", () => {
  it("matches host names the way a browser does", () => {
    expect(trust.nameMatches("pay.shop.test", "pay.shop.test")).toBe(true);
    expect(trust.nameMatches("pay.shop.test", "*.shop.test")).toBe(true);
    expect(trust.nameMatches("pay.eu.shop.test", "*.shop.test")).toBe(false);
    expect(trust.nameMatches("shop.test", "*.shop.test")).toBe(false);
    expect(trust.nameMatches("pay.shop.test", "mail.shop.test")).toBe(false);
    expect(trust.formatDay(0)).toBe("1 Jan 2026");
    expect(trust.formatDay(365)).toBe("1 Jan 2027");
  });

  it("builds piles with exactly one chain a browser would accept", () => {
    each((difficulty, seed) => {
      const level = trust.generate(difficulty, seed);
      expect(level.length).toBe(difficulty >= 4 ? 4 : 3);
      expect(new Set(level.cards.map((card) => card.id)).size).toBe(level.cards.length);
      expect(trust.validChains(level)).toEqual([[...level.answer]]);
      // Every card outside the chain has a stated reason, and every card in it has none.
      for (const card of level.cards) expect(card.id in level.traps).toBe(!level.answer.includes(card.id));
    });
  });

  it("names the failed check for each kind of bad certificate", () => {
    const seen = new Set<string>();
    each((difficulty, seed) => {
      const level = trust.generate(difficulty, seed);
      const byId = new Map(level.cards.map((card) => [card.id, card]));
      const good = level.answer.map((id) => byId.get(id)!);
      for (const card of level.cards) {
        if (level.answer.includes(card.id)) continue;
        // Put the trap where it would go: by its role in the chain.
        const slot = card.names.length ? 0 : card.issuer === card.subject && card.signedBy === card.keyId ? level.length - 1 : good.findIndex((cert) => cert.subject === card.subject);
        const chain = good.map((cert, index) => (index === slot ? card : cert));
        const failed = trust.validate(level, chain).filter((check) => !check.ok);
        expect(failed.length, `${level.traps[card.id]}`).toBeGreaterThan(0);
        seen.add(level.traps[card.id]);
      }
    });
    expect(seen.size).toBe(Object.keys(trust.TRAP_TEXT).length);
  });

  it("hints the right card for the first wrong slot", () => {
    const level = trust.generate(4, "seed-2");
    const chain: (trust.Cert | null)[] = Array(level.length).fill(null);
    for (let step = trust.hint(level, chain); step; step = trust.hint(level, chain)) chain[step.slot] = step.card;
    expect(trust.isValid(level, chain)).toBe(true);
  });
});

describe("Crib (XOR)", () => {
  it("XOR undoes itself, and cipher XOR plain is the key", () => {
    const plain = crib.bytesOf("GET /");
    const cipher = crib.xor(plain, [0x5a, 0x13]);
    expect(crib.xor(cipher, [0x5a, 0x13])).toEqual(plain);
    expect(crib.impliedKey(cipher[0], "G")).toBe(0x5a);
    expect(crib.impliedKey(cipher[1], "E")).toBe(0x13);
    expect(crib.toHex(10)).toBe("0A");
    expect(crib.bitsOf(0x5a)).toEqual([0, 1, 0, 1, 1, 0, 1, 0]);
    expect(crib.textOf([0x41, 0x07, 0x7f])).toBe("A··");
  });

  it("uses sentences where the space really is the commonest byte", () => {
    for (const sentence of crib.SENTENCES) {
      const [first, second] = crib.frequencies(crib.bytesOf(sentence));
      expect(first.byte, sentence).toBe(0x20);
      expect(first.count, sentence).toBeGreaterThan(second.count);
    }
  });

  it("builds levels whose known text is enough to recover the whole key", () => {
    each((difficulty, seed) => {
      const level = crib.generate(difficulty, seed);
      expect(level.key).toHaveLength([1, 1, 2, 3, 4][difficulty - 1]);
      expect(crib.isSolved(level, level.key)).toBe(true);
      expect(crib.isSolved(level, level.key.map(() => 0))).toBe(false);
      expect(level.cipher.every((byte) => byte < 128)).toBe(true);
      const recovered: (number | null)[] = level.key.map(() => null);
      if (level.crib) {
        expect(level.plain.slice(level.crib.pos, level.crib.pos + level.crib.text.length)).toBe(level.crib.text);
        expect(level.crib.pos === 0).toBe(difficulty <= 3);
        [...level.crib.text].forEach((ch, offset) => {
          const at = level.crib!.pos + offset;
          recovered[at % level.keyLength] = crib.impliedKey(level.cipher[at], ch);
        });
      } else {
        // No known text: assume the commonest cipher byte is a space.
        recovered[0] = crib.impliedKey(crib.frequencies(level.cipher)[0].byte, " ");
      }
      expect(recovered).toEqual([...level.key]);
      expect(level.par).toBe(level.key.reduce((sum, byte) => sum + crib.popcount(byte), 0));
    });
  });

  it("hints one key byte at a time", () => {
    const level = crib.generate(5, "seed-5");
    const key = level.key.map(() => 0);
    for (let step = crib.hint(level, key); step; step = crib.hint(level, key)) key[step.index] = step.byte;
    expect(crib.isSolved(level, key)).toBe(true);
  });
});
