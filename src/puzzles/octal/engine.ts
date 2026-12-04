import { createRng, sample, shuffle, type Difficulty } from "../core";

// Octal: set the nine Unix permission bits on each file so everyone can do their job and
// nobody can do more. The mode is the usual number: 0o640 is rw-r-----.

export type Right = "r" | "w" | "x";
export type Cls = "u" | "g" | "o";

export const CLASSES: readonly Cls[] = ["u", "g", "o"];
export const RIGHTS: readonly Right[] = ["r", "w", "x"];
export const CLASS_NAME: Readonly<Record<Cls, string>> = { u: "owner", g: "group", o: "others" };

export type Person = Readonly<{ name: string; groups: readonly string[]; everyoneElse?: boolean }>;

// One line of the brief. `rights` are what the task needs (can: true) or what must stay
// out of reach (can: false: holding any one of them breaks the rule).
export type Need = Readonly<{ who: string; task: string; can: boolean; rights: readonly Right[] }>;

export type FileSpec = Readonly<{
  id: string;
  name: string;
  kind: "file" | "dir";
  owner: string;
  group: string;
  about: string;
  people: readonly Person[];
  needs: readonly Need[];
  lesson: string; // what this file teaches, shown once it is right
  tier: 1 | 2 | 3 | 4; // how much of the model it needs
}>;

export type Level = Readonly<{ files: readonly FileSpec[] }>;

export function bit(cls: Cls, right: Right): number {
  return 1 << ((2 - CLASSES.indexOf(cls)) * 3 + (2 - RIGHTS.indexOf(right)));
}

// The kernel checks one class only, in this order: owner, then group, then others. The owner
// never falls through to the group bits, and a group member never falls through to others.
export function classOf(file: FileSpec, person: Person): Cls {
  if (person.everyoneElse) return "o";
  if (person.name === file.owner) return "u";
  if (person.groups.includes(file.group)) return "g";
  return "o";
}

export function has(mode: number, cls: Cls, right: Right): boolean {
  return (mode & bit(cls, right)) !== 0;
}

export function symbolic(mode: number, kind: FileSpec["kind"] = "file"): string {
  return (kind === "dir" ? "d" : "-") + CLASSES.map((cls) => RIGHTS.map((right) => (has(mode, cls, right) ? right : "-")).join("")).join("");
}

export function octal(mode: number): string {
  return mode.toString(8).padStart(3, "0");
}

const person = (file: FileSpec, name: string): Person => {
  const found = file.people.find((entry) => entry.name === name);
  if (!found) throw new Error(`octal: ${name} is not listed for ${file.name}`);
  return found;
};

// Least privilege has one answer: exactly the bits the tasks need, in the class each person falls in.
export function target(file: FileSpec): number {
  let mode = 0;
  for (const need of file.needs) {
    if (!need.can) continue;
    const cls = classOf(file, person(file, need.who));
    for (const right of need.rights) mode |= bit(cls, right);
  }
  return mode;
}

export type Finding = Readonly<{ kind: "missing" | "forbidden" | "extra"; text: string }>;

const RIGHT_NAME: Readonly<Record<Right, string>> = { r: "read (r)", w: "write (w)", x: "execute (x)" };

function why(file: FileSpec, who: Person, cls: Cls): string {
  if (who.everyoneElse) return "Everyone else gets the others bits.";
  if (cls === "u") return `${who.name} owns it, so only the owner bits count${who.groups.includes(file.group) ? `, even though ${who.name} is also in ${file.group}` : ""}.`;
  if (cls === "g") return `${who.name} is in ${file.group}, so only the group bits count.`;
  return `${who.name} is not the owner and not in ${file.group}, so the others bits count.`;
}

export function audit(file: FileSpec, mode: number): Finding[] {
  const findings: Finding[] = [];
  const goal = target(file);
  for (const need of file.needs) {
    const who = person(file, need.who);
    const cls = classOf(file, who);
    if (need.can) {
      const lacking = need.rights.filter((right) => !has(mode, cls, right));
      if (lacking.length) findings.push({ kind: "missing", text: `${who.name} cannot ${need.task}: ${CLASS_NAME[cls]} lacks ${lacking.map((right) => RIGHT_NAME[right]).join(" and ")}. ${why(file, who, cls)}` });
    } else {
      const held = need.rights.filter((right) => has(mode, cls, right));
      if (held.length) findings.push({ kind: "forbidden", text: `${who.name} can ${need.task}: ${CLASS_NAME[cls]} has ${held.map((right) => RIGHT_NAME[right]).join(" and ")}. ${why(file, who, cls)}` });
    }
  }
  // Bits nobody asked for and no rule named: still more than the work needs.
  for (const cls of CLASSES) {
    const spare = RIGHTS.filter((right) => has(mode, cls, right) && !has(goal, cls, right));
    const named = findings.some((finding) => finding.kind === "forbidden" && finding.text.includes(`${CLASS_NAME[cls]} has`));
    if (spare.length && !named) findings.push({ kind: "extra", text: `${CLASS_NAME[cls][0].toUpperCase()}${CLASS_NAME[cls].slice(1)} has ${spare.map((right) => RIGHT_NAME[right]).join(" and ")} that no task here needs.` });
  }
  return findings;
}

export function solved(level: Level, modes: Readonly<Record<string, number>>): boolean {
  return level.files.every((file) => modes[file.id] === target(file));
}

// ---------- the files ----------
const everyone: Person = { name: "Everyone else", groups: [], everyoneElse: true };

export const FILES: readonly FileSpec[] = [
  {
    id: "notes", tier: 1, name: "shift-notes.txt", kind: "file", owner: "mira", group: "staff",
    about: "Handover notes for the night shift.",
    people: [{ name: "mira", groups: ["staff"] }, { name: "jo", groups: ["staff"] }, everyone],
    needs: [
      { who: "mira", task: "read and edit the notes", can: true, rights: ["r", "w"] },
      { who: "jo", task: "read the notes", can: true, rights: ["r"] },
      { who: "jo", task: "change the notes", can: false, rights: ["w"] },
      { who: "Everyone else", task: "read the notes", can: false, rights: ["r"] },
    ],
    lesson: "640: the owner edits, the group reads, everyone else gets nothing. The most common mode for shared-but-private files.",
  },
  {
    id: "handbook", tier: 1, name: "handbook.pdf", kind: "file", owner: "pat", group: "hr",
    about: "The staff handbook. Everyone at the company should be able to read it.",
    people: [{ name: "pat", groups: ["hr"] }, { name: "lena", groups: ["hr"] }, everyone],
    needs: [
      { who: "pat", task: "read and replace the handbook", can: true, rights: ["r", "w"] },
      { who: "lena", task: "read the handbook", can: true, rights: ["r"] },
      { who: "Everyone else", task: "read the handbook", can: true, rights: ["r"] },
      { who: "Everyone else", task: "change the handbook", can: false, rights: ["w"] },
    ],
    lesson: "644: world-readable is fine for something public. World-writable almost never is.",
  },
  {
    id: "payroll", tier: 1, name: "payroll.csv", kind: "file", owner: "dana", group: "finance",
    about: "This month's pay run. The whole finance team works on it.",
    people: [{ name: "dana", groups: ["finance"] }, { name: "eli", groups: ["finance"] }, everyone],
    needs: [
      { who: "dana", task: "read and edit the pay run", can: true, rights: ["r", "w"] },
      { who: "eli", task: "read and edit the pay run", can: true, rights: ["r", "w"] },
      { who: "Everyone else", task: "read the pay run", can: false, rights: ["r"] },
    ],
    lesson: "660: a team file. The group does the sharing, so nobody is tempted to open it to everyone.",
  },
  {
    id: "backup", tier: 2, name: "backup.sh", kind: "file", owner: "omar", group: "ops",
    about: "A shell script. The shell has to read a script before it can run it.",
    people: [{ name: "omar", groups: ["ops"] }, { name: "kai", groups: ["ops"] }, everyone],
    needs: [
      { who: "omar", task: "edit and run the script", can: true, rights: ["r", "w", "x"] },
      { who: "kai", task: "run the script", can: true, rights: ["r", "x"] },
      { who: "kai", task: "change what the script does", can: false, rights: ["w"] },
      { who: "Everyone else", task: "read or run the script", can: false, rights: ["r", "x"] },
    ],
    lesson: "750: a script needs r and x to run, because the interpreter reads it. If ops could write it, anyone in ops could change what runs as the backup job.",
  },
  {
    id: "key", tier: 2, name: "id_ed25519", kind: "file", owner: "sam", group: "sam",
    about: "Sam's private SSH key. SSH refuses to use a key that anyone else can read.",
    people: [{ name: "sam", groups: ["sam"] }, everyone],
    needs: [
      { who: "sam", task: "read the key, and replace it when it is rotated", can: true, rights: ["r", "w"] },
      { who: "Everyone else", task: "read the key", can: false, rights: ["r"] },
    ],
    lesson: "600: a secret has one reader. The group digit is 0 too: a group of one today is a group of five after the next reorg.",
  },
  {
    id: "scanner", tier: 2, name: "scan-agent", kind: "file", owner: "ola", group: "soc",
    about: "A compiled program. The system loads a compiled program itself, so running it does not need read.",
    people: [{ name: "ola", groups: ["soc"] }, { name: "vic", groups: ["soc"] }, everyone],
    needs: [
      { who: "ola", task: "replace and run the program", can: true, rights: ["r", "w", "x"] },
      { who: "vic", task: "run the program", can: true, rights: ["x"] },
      { who: "vic", task: "copy the program to study it", can: false, rights: ["r"] },
      { who: "Everyone else", task: "run the program", can: false, rights: ["x"] },
    ],
    lesson: "710: a compiled program runs with x alone. Read would let the group copy it, detection rules and all.",
  },
  {
    id: "reports", tier: 3, name: "reports/", kind: "dir", owner: "ana", group: "analysts",
    about: "A folder. On a folder, r lists the names, x lets you enter and open what is inside, and w (with x) creates and deletes.",
    people: [{ name: "ana", groups: ["analysts"] }, { name: "ben", groups: ["analysts"] }, everyone],
    needs: [
      { who: "ana", task: "list the folder, and add and delete reports", can: true, rights: ["r", "w", "x"] },
      { who: "ben", task: "list the folder and open reports", can: true, rights: ["r", "x"] },
      { who: "ben", task: "delete a report", can: false, rights: ["w"] },
      { who: "Everyone else", task: "list the folder or open anything in it", can: false, rights: ["r", "x"] },
    ],
    lesson: "750 on a folder: deleting a file is a write to the folder, not to the file. Ben cannot delete reports even if a report itself is writable.",
  },
  {
    id: "dropbox", tier: 3, name: "submissions/", kind: "dir", owner: "raj", group: "teachers",
    about: "A hand-in folder. Students put work in, and must not see what anyone else handed in.",
    people: [{ name: "raj", groups: ["teachers"] }, { name: "lin", groups: ["teachers"] }, everyone],
    needs: [
      { who: "raj", task: "list, add and remove files", can: true, rights: ["r", "w", "x"] },
      { who: "lin", task: "list the folder and open the work", can: true, rights: ["r", "x"] },
      { who: "lin", task: "remove a submission", can: false, rights: ["w"] },
      { who: "Everyone else", task: "put a file into the folder", can: true, rights: ["w", "x"] },
      { who: "Everyone else", task: "list what is in the folder", can: false, rights: ["r"] },
    ],
    lesson: "753: w and x without r makes a drop box. You can put something in, and you cannot see what is already there.",
  },
  {
    id: "www", tier: 3, name: "public_html/", kind: "dir", owner: "kim", group: "web",
    about: "Kim's web folder. Visitors fetch pages by name. They must not be able to browse the folder.",
    people: [{ name: "kim", groups: ["web"] }, { name: "www-data", groups: ["web"] }, everyone],
    needs: [
      { who: "kim", task: "list, add and remove pages", can: true, rights: ["r", "w", "x"] },
      { who: "www-data", task: "list the folder and read pages", can: true, rights: ["r", "x"] },
      { who: "www-data", task: "add or remove pages", can: false, rights: ["w"] },
      { who: "Everyone else", task: "open a page whose name they already know", can: true, rights: ["x"] },
      { who: "Everyone else", task: "list the pages", can: false, rights: ["r"] },
    ],
    lesson: "751: x alone on a folder lets you pass through to a name you know, without being able to see the names. A web server that could write here could be made to plant pages.",
  },
  {
    id: "release", tier: 4, name: "release.cfg", kind: "file", owner: "sam", group: "release",
    about: "Sam signed this release off and must not change it by accident. The rest of the release group still edits it.",
    people: [{ name: "sam", groups: ["release"] }, { name: "tess", groups: ["release"] }, everyone],
    needs: [
      { who: "sam", task: "read the config", can: true, rights: ["r"] },
      { who: "sam", task: "change the config", can: false, rights: ["w"] },
      { who: "tess", task: "read and edit the config", can: true, rights: ["r", "w"] },
      { who: "Everyone else", task: "read the config", can: false, rights: ["r"] },
    ],
    lesson: "460: the owner is checked first and never falls through. Sam is in release, and the group can write, but the owner bits say read-only, so Sam is read-only. It guards against slips: an owner can always change the mode back.",
  },
  {
    id: "answers", tier: 4, name: "answer-key.txt", kind: "file", owner: "lin", group: "students",
    about: "The answer key lives on a shared server. Staff outside the students group read it. Students must not.",
    people: [{ name: "lin", groups: ["teachers"] }, { name: "ravi", groups: ["students"] }, everyone],
    needs: [
      { who: "lin", task: "read and edit the key", can: true, rights: ["r", "w"] },
      { who: "ravi", task: "read the key", can: false, rights: ["r"] },
      { who: "Everyone else", task: "read the key", can: true, rights: ["r"] },
      { who: "Everyone else", task: "change the key", can: false, rights: ["w"] },
    ],
    lesson: "604: a group member gets the group bits and nothing else. With the group digit at 0, students are shut out even though everyone else can read. A deny by group.",
  },
  {
    id: "kiosk", tier: 4, name: "kiosk-home/", kind: "dir", owner: "kiosk", group: "support",
    about: "The lobby kiosk signs in as the kiosk account, which owns this folder. Support staff maintain what is in it.",
    people: [{ name: "kiosk", groups: ["kiosk", "support"] }, { name: "ines", groups: ["support"] }, everyone],
    needs: [
      { who: "kiosk", task: "list the folder and open what is in it", can: true, rights: ["r", "x"] },
      { who: "kiosk", task: "add or delete files", can: false, rights: ["w"] },
      { who: "ines", task: "list the folder, and add and delete files", can: true, rights: ["r", "w", "x"] },
      { who: "Everyone else", task: "list the folder or open anything in it", can: false, rights: ["r", "x"] },
    ],
    lesson: "570: the kiosk account is in support, and support can write, but the owner bits are checked first. This guards against slips rather than intent: an owner can always change the mode back.",
  },
  {
    id: "logs", tier: 3, name: "audit/", kind: "dir", owner: "svc-audit", group: "auditors",
    about: "The audit service writes a new log file here every hour. Auditors read them.",
    people: [{ name: "svc-audit", groups: ["svc-audit"] }, { name: "noor", groups: ["auditors"] }, everyone],
    needs: [
      { who: "svc-audit", task: "list the folder and create log files", can: true, rights: ["r", "w", "x"] },
      { who: "noor", task: "list the folder and open the logs", can: true, rights: ["r", "x"] },
      { who: "noor", task: "delete a log", can: false, rights: ["w"] },
      { who: "Everyone else", task: "list the folder or open a log", can: false, rights: ["r", "x"] },
    ],
    lesson: "750 on a log folder: the people who are audited should not be able to remove the evidence.",
  },
];

const byTier = (...tiers: number[]): FileSpec[] => FILES.filter((file) => tiers.includes(file.tier));

export function generate(difficulty: Difficulty, seed: string): Level {
  const rng = createRng(`octal/${seed}`);
  const take = (pool: FileSpec[], count: number) => sample(rng, pool, count);
  const sets: Readonly<Record<Difficulty, () => FileSpec[]>> = {
    1: () => take(byTier(1), 2),
    2: () => [...take(byTier(1), 1), ...take(byTier(2), 2)],
    3: () => [...take(byTier(2), 1), ...take(byTier(3), 2)],
    4: () => [...take(byTier(3), 1), ...take(byTier(4), 2)],
    5: () => shuffle(rng, [...take(byTier(2), 1), ...take(byTier(3), 1), ...take(byTier(4), 2)]),
  };
  return { files: sets[difficulty]() };
}

// One correct digit: the first class whose three bits are not right yet.
export function hint(level: Level, modes: Readonly<Record<string, number>>): { file: FileSpec; cls: Cls; digit: number } | null {
  for (const file of level.files) {
    const goal = target(file);
    for (const cls of CLASSES) {
      const shift = (2 - CLASSES.indexOf(cls)) * 3;
      if (((modes[file.id] ?? 0) >> shift) % 8 !== (goal >> shift) % 8) return { file, cls, digit: (goal >> shift) % 8 };
    }
  }
  return null;
}
