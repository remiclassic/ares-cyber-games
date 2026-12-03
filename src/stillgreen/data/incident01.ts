import type { Api, Bar, Incident, State, World } from "../sim/types";

// Incident 01: The Second Step.
// Tidewell is a fictional meal-planning and shared grocery list app. Everything here is
// invented. Addresses are documentation ranges (RFC 5737) or private space. Evidence describes
// what was observed, never how to do it.

const has = (s: State, card: string): boolean => !!s.cards[card];
const asked = (s: State, topic: string): boolean => s.asked.includes(topic);
const flagged = (s: State, name: string): boolean => s.flags.includes(name);
const num = (n: number): string => n.toLocaleString("en-US");
const at = (s: State): string => `as of M+${s.minute}`;

function restartEffect(s: State, api: Api): void {
  const w = s.w;
  w.restarts += 1;
  w.reliefUntil = s.minute + 5;
  if (w.defectA && !w.thiefLocked) {
    w.boostUntil = s.minute + 10;
    api.harm("restart", "The restart reset the limiter, so for ten minutes the intruder worked three times as fast.");
  }
  if (!w.snapshot && w.buffer !== "lost") {
    w.buffer = "lost";
    api.harm("restart", "The restart emptied the request trace before anyone had snapshotted it.");
  }
  api.later(1, "relief");
  if (w.defectB) api.later(6, "relapse");
  api.changed();
}

function apologyEffect(s: State, api: Api, by: "you" | "dale"): void {
  s.w.apology = { minute: s.minute, by };
  if (by === "you") api.harm("apology", "The apology named a cause nobody had confirmed and told people their data was safe.");
  api.say("ama", "That statement says the data is safe. We do not know that. I will have to correct it in public.");
}

function holdingEffect(s: State, api: Api): void {
  s.w.holding = true;
  api.flag("dale-ok");
  api.say("dale", "Holding line is up: looking into sign-in problems, next update on the hour.");
}

const TIME_SLOTS = ["20:50", "21:00", "21:10", "21:20", "21:30", "21:40", "21:50", "22:00"];
const slots = (values: number[]): Bar[] => values.map((value, i) => ({ label: TIME_SLOTS[i], value }));

export const INCIDENT_01: Incident = {
  id: "second-step",
  title: "The Second Step",
  startClock: 22 * 60 + 10,
  ceiling: 200,
  briefing: [
    "Tidewell is a meal-planning and shared grocery list app. Households keep their names, delivery address and allergy notes in it.",
    "Release v4.12 went out about ninety minutes ago, promising faster sign-in. For the last half hour the support queue has been climbing. Every tile on the wall reads OK.",
    "You are the incident lead tonight. Find out what is really happening to people. Stop it without making it worse. Then explain it so that the morning shift can trust what you wrote.",
    "The clock moves only when you act. Every action costs incident minutes, and the night carries on while they pass. Nothing is scored on speed.",
  ],

  people: [
    {
      id: "noor",
      name: "Noor Haddad",
      role: "Support lead",
      onlineAt: () => 0,
      arrive: "I'm here.",
      belief: (s) => (asked(s, "noor.mail") ? "It is not the mail. The 'new device' notices worry her." : "The email provider is delaying sign-in codes."),
    },
    {
      id: "jun",
      name: "Jun Park",
      role: "Product head",
      onlineAt: () => 0,
      arrive: "I'm here.",
      belief: (s) => (s.standing.jun >= 1 ? "Trusts that you have it in hand." : "Wants sign-in back, and a line for the board."),
    },
    {
      id: "ama",
      name: "Ama Boateng",
      role: "Privacy and legal lead",
      onlineAt: () => 0,
      arrive: "I'm here.",
      belief: (s) => (s.handoff ? "Has your numbers. Whether to notify is her decision." : "Nothing yet. Wants facts with a time on them."),
    },
    {
      id: "callum",
      name: "Callum Reyes",
      role: "Release engineer",
      onlineAt: (v) => v.callumAt,
      arrive: "Callum here. Saw the page. I shipped v4.12 this evening, so tell me what you need. You have read access to the app servers now.",
      belief: (s) => (asked(s, "callum.diff") ? "A staging default merged into production. He can undo it live." : "The release was clean. It passed review."),
    },
    {
      id: "dale",
      name: "Dale Ito",
      role: "Customer comms",
      onlineAt: () => 10,
      arrive: "Dale, comms. I'm online.",
      belief: (s) => (s.w.apology ? "The apology is out." : s.w.holding ? "Holding line is posted. Waiting for facts." : "Has an apology drafted and wants to send it."),
    },
  ],

  // ---------------------------------------------------------------- evidence cards
  cards: [
    {
      id: "E1",
      title: "What the sign-in tile checks",
      kind: "observed",
      station: "wall",
      source: "Wall: sign-in probe definition",
      proves: "A green sign-in tile says the page loads. It says nothing about whether anyone can sign in.",
      lines: () => [
        "The sign-in probe loads the code-entry page every 60 seconds and expects it to render.",
        "It never submits a code, so it never reaches the limiter or the second step.",
        "All four tiles have read OK since before the release.",
      ],
      terms: () => [{ key: "probe", type: "blind", text: "the sign-in probe only loads the code page" }],
    },
    {
      id: "E2",
      title: "Ticket cluster",
      kind: "observed",
      station: "records",
      source: "Records: support tickets by reason",
      proves: "The failure is at sign-in, for many households at once. A few tickets do not fit the pattern.",
      lines: (s) => {
        const t = s.w.tickets;
        const lines = [`${num(t.lockout)} tickets say "Too many attempts. Try again later." (${at(s)})`, `${t.late} say the code never arrived.`];
        if (t.device > 0) lines.push(`${t.device} report a new-device notice for a device they do not own.`);
        if (t.household > 0) lines.push(`${t.household} says the household list has names they never entered.`);
        return lines;
      },
    },
    {
      id: "E3",
      title: "Release note v4.12",
      kind: "observed",
      station: "records",
      source: "Records: release notes",
      proves: "Sign-in and the limiter both changed tonight, ninety minutes before the queue climbed.",
      lines: () => [
        "Deployed at 20:41.",
        '"Faster sign-in: one fewer round trip."',
        '"Rate limiter moved to the edge."',
        '"Config is now built from shared defaults plus environment overrides."',
      ],
      terms: () => [{ key: "release", type: "origin", text: "release v4.12" }],
    },
    {
      id: "E4",
      title: "Config diff, v4.11 to v4.12",
      kind: "observed",
      station: "bench",
      source: "Workbench: production config",
      proves: "Two settings changed in production. One was meant only for staging. Both arrived through the shared defaults file.",
      lines: () => [
        "signin.verification: strict → relaxed   # staging only",
        "limiter.key: client_address → edge_address",
        "Both lines come from shared-defaults.yaml, which is merged into every environment.",
      ],
      terms: () => [
        { key: "relaxed", type: "cause", text: "a staging-only setting made the second sign-in step optional" },
        { key: "limiterkey", type: "cause", text: "the limiter key changed from each client to the edge address" },
        { key: "defaults", type: "origin", text: "release v4.12, where a shared defaults file merged staging settings into production" },
      ],
    },
    {
      id: "E5",
      title: "Limiter log: one shared key",
      kind: "observed",
      station: "records",
      source: "Records: limiter log by key",
      proves: "Everyone is being counted as one client. The people being turned away are ordinary households.",
      lines: (s, d) =>
        s.w.defectB
          ? [
              "One key holds 98.7% of all counted sign-in attempts: 10.20.0.4, the edge's own address.",
              `${num(d.denied)} denials since 21:38 (${at(s)}).`,
              "Nearly every denied account signed in normally last week.",
            ]
          : ["The limiter now keeps one key per client. The largest key holds 0.3% of attempts.", `Denials stopped. ${num(d.denied)} in total tonight.`],
      terms: () => [{ key: "shared", type: "cause", text: "the limiter counts every household under one shared key" }],
    },
    {
      id: "E6",
      title: "Sign-ins with the second step skipped",
      kind: "observed",
      station: "records",
      source: "Records: sign-in log by outcome",
      proves: "Somebody is being let in without the second step, and nothing was watching for it.",
      lines: (s, d) => [
        `${d.skipped} sign-ins were accepted with the second step marked "skipped" (${at(s)}).`,
        `In the last ten minutes: ${Math.round(s.w.recent * 3.5)}.`,
        "The first was at 20:53, twelve minutes after the release.",
        "This outcome is logged at info level. No alert rule covers it.",
      ],
      terms: (_s, d) => [
        { key: "events", type: "count", text: `${d.skipped} (skipped sign-in events)`, value: d.skipped },
        { key: "noalert", type: "blind", text: "no alert covers a sign-in that skips the second step" },
      ],
    },
    {
      id: "E7",
      title: "Household export calls",
      kind: "observed",
      station: "records",
      source: "Records: export log by how the session began",
      proves: "Sessions that skipped the second step are taking household data out.",
      lines: (s) => {
        const w = s.w;
        return [
          `${w.reached} sessions that began with the second step skipped have called household export (${at(s)}).`,
          `Data is confirmed sent for ${w.exported} of those accounts.`,
          "Each export holds household names, the delivery address and allergy notes.",
          w.buffer === "lost" && !w.snapshot ? "Request detail before the restart is gone. Earlier counts are a floor, not a total." : "The last eleven minutes come from the live request trace. Older rows are on disk.",
        ];
      },
      terms: (s) => [
        { key: "reached", type: "count", text: `${s.w.reached} (${at(s)})`, value: s.w.reached },
        { key: "household", type: "data", text: "household names, delivery addresses and allergy notes" },
      ],
    },
    {
      id: "E8",
      title: "Request trace lives in memory",
      kind: "observed",
      station: "bench",
      source: "Workbench: process view",
      proves: "The most detailed record of tonight is not on disk. Time or a restart will destroy it.",
      lines: (s) => {
        const w = s.w;
        const state =
          w.snapshot !== null
            ? `A snapshot was taken at M+${w.snapshot.minute}${w.snapshot.full ? " and holds the whole trace." : ", after the buffer had wrapped. It holds the last eleven minutes only."}`
            : w.buffer === "lost"
              ? "The buffer was emptied by a restart. What it held is gone."
              : w.buffer === "wrapped"
                ? "It has wrapped. The earliest entries are overwritten; the last eleven minutes remain."
                : "At this load it wraps at about M+15, and the earliest skipped sign-ins are overwritten first.";
        return ["The request trace is a ring buffer in memory, about eleven minutes deep. It is written nowhere else.", state, "A restart clears it."];
      },
    },
    {
      id: "E9",
      title: "Session store",
      kind: "observed",
      station: "bench",
      source: "Workbench: session store",
      proves: "The intruder's sessions can be told apart from everyone else's, and they do not expire soon.",
      lines: (s) => [
        `${s.w.live} live sessions are tagged "began with second step skipped" (${at(s)}).`,
        `${s.w.reached} accounts have had such a session tonight.`,
        "Session lifetime is 30 days.",
      ],
      terms: (s) => [{ key: "reached", type: "count", text: `${s.w.reached} (${at(s)})`, value: s.w.reached }],
    },
    {
      id: "E10",
      title: "Export has a kill switch",
      kind: "observed",
      station: "bench",
      source: "Workbench: feature flags",
      proves: "Household export can be turned off in seconds, with no deploy and no restart.",
      lines: (s) => [`household_export: ${s.w.exportOn ? "ON" : "OFF"}`, "Flags change live. No deploy, no restart."],
    },
    {
      id: "E11",
      title: "Mail provider status",
      kind: "observed",
      station: "records",
      source: "Records: mail provider status",
      proves: "Codes are arriving on time. The failure is after the code, not before it.",
      lines: () => ["Delivered 99.8% over the last six hours.", "Median delivery time: 4 seconds.", "No incidents reported."],
      terms: () => [{ key: "mail", type: "origin", text: "the email provider", kind: "inferred" }],
    },
    {
      id: "E12",
      title: "Slow database alert",
      kind: "observed",
      station: "records",
      source: "Records: alert history",
      proves: "The alert is the nightly report job. It fires every night and sign-in does not depend on it.",
      lines: () => ["Slow queries on db-main at 22:00.", "The same alert fired at 22:00 on each of the last 30 nights.", "It is the nightly report job. Sign-in does not read from that path."],
      terms: () => [
        { key: "db", type: "cause", text: "the database is slow", kind: "inferred" },
        { key: "dbjob", type: "origin", text: "the nightly report job on db-main", kind: "inferred" },
        { key: "noise", type: "blind", text: "alerts fire every night and nobody reads them", kind: "inferred" },
      ],
    },
    {
      id: "E13",
      title: "Where the skipped sign-ins come from",
      kind: "observed",
      station: "records",
      source: "Records: sign-in log, skipped only, by source",
      proves: "The skipped sign-ins come from three outside ranges, not from the edge and not from Tidewell.",
      lines: (s) => [`Every skipped sign-in comes from one of three ranges: ${s.v.ranges.join(", ")}.`, "None is a Tidewell office. None is the edge."],
    },
    {
      id: "E14",
      title: "Sign-in tile, re-pointed",
      kind: "observed",
      station: "wall",
      source: "Wall: sign-in probe, real flow",
      proves: "The tile now reports whether a household can actually sign in.",
      lines: (s, d) => ["The sign-in tile now signs in a test household end to end, every 60 seconds.", `${d.signin >= 90 ? "PASSING" : "FAILING"}: ${d.signin}% of real sign-ins succeed (${at(s)}).`],
    },
    {
      id: "E15",
      title: "Who fills the shared key",
      kind: "observed",
      station: "records",
      source: "Records: limiter log, shared key, by source",
      proves: "The traffic that fills the limiter is the same traffic that skips the second step.",
      lines: (s) => [
        `Three ranges make 71% of the attempts counted under the shared key: ${s.v.ranges.join(", ")}.`,
        "About 3,000 households share the remaining 29%, and are turned away.",
      ],
      terms: () => [{ key: "same", type: "link", text: "one event: the intruder's sign-ins fill the shared limiter key" }],
    },
    {
      id: "W",
      title: "Ten-minute watch",
      kind: "observed",
      station: "panel",
      source: "Panel: watched for ten minutes",
      proves: "What the real signals did over ten minutes with nobody touching anything.",
      lines: (s, d) => [
        `Sign-ins with the second step skipped, last ten minutes: ${Math.round(s.w.recent * 3.5)}.`,
        `Live tagged sessions: ${s.w.live}.`,
        `Real sign-in success: ${d.signin}%.`,
        `Watched from M+${s.minute - 10} to M+${s.minute}.`,
      ],
    },
    {
      id: "R1",
      title: "Support's reading",
      kind: "reported",
      station: "voices",
      source: "Noor Haddad, support lead",
      proves: "What support believes. Nobody has checked it.",
      lines: () => ['"Mostly \'try again later\' at sign-in. A few say the code never came."', '"My guess is the email provider is sitting on the codes."'],
      terms: () => [{ key: "mail", type: "cause", text: "the email provider is delaying sign-in codes" }],
    },
    {
      id: "R2",
      title: "What the release changed, as told",
      kind: "reported",
      station: "voices",
      source: "Callum Reyes, release engineer",
      proves: "The engineer's account of the release. The config itself has not been read.",
      lines: () => ['"We trimmed a round trip from sign-in, and the limiter moved out to the edge."', '"It passed review and the staging run was clean."'],
      terms: () => [
        { key: "limiter", type: "cause", text: "the limiter was moved to the edge in v4.12" },
        { key: "release", type: "origin", text: "release v4.12" },
      ],
    },
    {
      id: "R3",
      title: "The sponsor's guess",
      kind: "reported",
      station: "voices",
      source: "Jun Park, product head",
      proves: "A guess from the ticket wording. No traffic data behind it.",
      lines: () => ['"Tickets all say too many attempts. Someone is hammering us."'],
      terms: () => [
        { key: "flood", type: "cause", text: "an outside flood of traffic is hitting sign-in" },
        { key: "attacker", type: "origin", text: "an outside attacker, not anything Tidewell changed" },
      ],
    },
    {
      id: "R4",
      title: "New-device notices",
      kind: "reported",
      station: "records",
      source: "Support tickets, sampled",
      proves: "Some accounts were signed in to by someone else while their owners were locked out.",
      lines: (s) => [`${s.w.tickets.device} households report a "new sign-in" notice for a device they do not own.`, "Each says they could not sign in themselves at the time."],
    },
    {
      id: "R5",
      title: "A household list that changed",
      kind: "reported",
      station: "records",
      source: "Support tickets, sampled",
      proves: "At least one account's household data was opened by someone else. People are starting to ask what was taken.",
      lines: () => ['"There are names in my household I never added."', '"Is my card safe?" No ticket shows a card being used.'],
      terms: () => [{ key: "cards", type: "data", text: "payment card numbers" }],
    },
  ],

  // ---------------------------------------------------------------- ways to look
  probes: [
    {
      id: "wall.reach",
      station: "wall",
      group: "Tiles",
      label: "Reachability: what does it check?",
      cost: 1,
      run: () => ({ title: "Reachability tile", note: "Requests the home page from three regions every 60 seconds. OK since 18:02.", cards: [] }),
    },
    {
      id: "wall.speed",
      station: "wall",
      group: "Tiles",
      label: "Page speed: what does it check?",
      cost: 1,
      run: () => ({ title: "Page speed tile", note: "Times the home page for a signed-out visitor. 240 ms. It never signs in.", cards: [] }),
    },
    {
      id: "wall.signin",
      station: "wall",
      group: "Tiles",
      label: "Sign-in probe: what does it check?",
      cost: 1,
      run: (s) => ({
        title: "Sign-in probe tile",
        note: s.w.probeReal ? "Signs in a test household end to end, every 60 seconds." : "Loads the code-entry page and expects it to render. It never submits a code.",
        cards: ["E1"],
      }),
    },
    {
      id: "wall.queue",
      station: "wall",
      group: "Tiles",
      label: "Queue depth: what does it check?",
      cost: 1,
      run: () => ({ title: "Queue depth tile", note: "The length of the background job queue. It is not the support queue.", cards: [] }),
    },
    {
      id: "wall.phone",
      station: "wall",
      group: "Outside",
      label: "Sign in as a household would",
      cost: 1,
      run: (_s, d) => ({
        title: "A test sign-in from your own phone",
        note:
          d.signin === 0
            ? "The app cannot reach Tidewell at all."
            : d.signin < 50
              ? 'The code arrived in four seconds. Submitting it returned "Too many attempts. Try again later."'
              : "The code arrived in four seconds and the sign-in went through.",
        cards: [],
      }),
    },
    {
      id: "tickets.reason",
      station: "records",
      group: "Support tickets",
      label: "Count by reason",
      cost: 1,
      run: (s) => {
        const t = s.w.tickets;
        return {
          title: "Support tickets tonight, by reason",
          unit: "tickets",
          note: "Nearly all are one message at sign-in. Read the small bars too.",
          bars: [
            { label: "Too many attempts, try again later", value: t.lockout, mark: true },
            { label: "Code never arrived", value: t.late },
            { label: "New-device notice I do not recognise", value: t.device },
            { label: "Household list is wrong", value: t.household },
          ],
          cards: ["E2"],
        };
      },
    },
    {
      id: "tickets.time",
      station: "records",
      group: "Support tickets",
      label: "Over time",
      cost: 1,
      run: () => ({
        title: "Support tickets per ten minutes",
        unit: "tickets",
        note: "Quiet until 21:40, an hour after the release. Then a wall.",
        bars: slots([4, 3, 5, 4, 9, 118, 131, 139]),
        cards: [],
      }),
    },
    {
      id: "tickets.sample",
      station: "records",
      group: "Support tickets",
      label: "Read a sample",
      cost: 1,
      run: (s) => {
        const t = s.w.tickets;
        const rows = [
          '"Too many attempts. Try again later." I have tried once.',
          '"It says too many attempts but I only just opened the app."',
          '"Code came straight away, then it refused it."',
          '"Still waiting for my code." (sent 21:52, delivered 21:52)',
        ];
        const cards: string[] = [];
        if (t.device > 0) {
          rows.push('"I got a new sign-in notice for a device I do not own. I cannot get in to check."');
          cards.push("R4");
        }
        if (t.household > 0) {
          rows.push('"There are names in my household I never added. Is my card safe?"');
          cards.push("R5");
        }
        return { title: "Six recent tickets, in the customers' words", note: "What people say they saw. Not yet what happened.", rows, cards };
      },
    },
    {
      id: "signin.outcome",
      station: "records",
      group: "Sign-in log",
      label: "Count by outcome",
      cost: 1,
      run: (s, d) => ({
        title: "Sign-in attempts since the release, by outcome",
        unit: "attempts",
        note: "Four outcomes. One of them should not exist in production.",
        bars: [
          { label: "Denied by limiter", value: d.denied },
          { label: "Signed in, both steps", value: 1204 + s.minute * 2 },
          { label: "Wrong code", value: 211 },
          { label: "Signed in, second step skipped", value: d.skipped, mark: true },
        ],
        cards: ["E6"],
      }),
    },
    {
      id: "signin.who",
      station: "records",
      group: "Sign-in log",
      label: "Skipped only: by source",
      cost: 1,
      run: (s, d) => ({
        title: "Sign-ins with the second step skipped, by source range",
        unit: "sign-ins",
        note: "Three ranges account for all of them.",
        bars: [
          { label: s.v.ranges[0], value: Math.round(d.skipped * 0.44), mark: true },
          { label: s.v.ranges[1], value: Math.round(d.skipped * 0.33), mark: true },
          { label: s.v.ranges[2], value: d.skipped - Math.round(d.skipped * 0.44) - Math.round(d.skipped * 0.33), mark: true },
          { label: "Everywhere else", value: 0 },
        ],
        cards: ["E13"],
      }),
    },
    {
      id: "signin.time",
      station: "records",
      group: "Sign-in log",
      label: "Skipped only: over time",
      cost: 1,
      run: () => ({
        title: "Skipped second steps per ten minutes",
        unit: "sign-ins",
        note: "The first is at 20:53, twelve minutes after the release. It climbs sharply at 21:30.",
        bars: slots([2, 5, 6, 9, 31, 48, 52, 59]),
        cards: ["E6"],
      }),
    },
    {
      id: "limiter.key",
      station: "records",
      group: "Limiter log",
      label: "Count by key",
      cost: 1,
      run: (s) => ({
        title: "Counted sign-in attempts, by limiter key",
        unit: "% of attempts",
        note: s.w.defectB ? "A limiter is meant to keep one key per client. Look at how many keys there are." : "One key per client again.",
        bars: s.w.defectB
          ? [
              { label: "10.20.0.4 (the edge)", value: 98.7, mark: true },
              { label: "All other keys", value: 1.1 },
              { label: "Health probe", value: 0.2 },
            ]
          : [
              { label: "Largest single client", value: 0.3 },
              { label: "3,100 other clients", value: 99.7 },
            ],
        cards: ["E5"],
      }),
    },
    {
      id: "limiter.who",
      station: "records",
      group: "Limiter log",
      label: "Shared key: by source",
      cost: 1,
      run: (s) => ({
        title: "Who is being counted under the shared key",
        unit: "% of attempts",
        note: "Three sources fill most of the bucket. Everyone else gets what is left.",
        bars: [
          { label: s.v.ranges[0], value: 31, mark: true },
          { label: s.v.ranges[1], value: 24, mark: true },
          { label: s.v.ranges[2], value: 16, mark: true },
          { label: "About 3,000 households", value: 29 },
        ],
        cards: ["E15"],
      }),
    },
    {
      id: "limiter.time",
      station: "records",
      group: "Limiter log",
      label: "Denials over time",
      cost: 1,
      run: () => ({
        title: "Limiter denials per ten minutes",
        unit: "denials",
        note: "No denials to speak of until 21:38. The limiter was moved at 20:41.",
        bars: slots([0, 0, 2, 3, 240, 2980, 3050, 3140]),
        cards: [],
      }),
    },
    {
      id: "exports.origin",
      station: "records",
      group: "Export log",
      label: "By how the session began",
      cost: 1,
      run: (s) => ({
        title: "Sessions that called household export tonight",
        unit: "sessions",
        note: "Household export is rarely used. Tonight it is busy.",
        bars: [
          { label: "Began with second step skipped", value: s.w.reached, mark: true },
          { label: "Began with both steps", value: 4 },
        ],
        cards: ["E7"],
      }),
    },
    {
      id: "exports.time",
      station: "records",
      group: "Export log",
      label: "Over time",
      cost: 1,
      run: () => ({
        title: "Household exports per ten minutes",
        unit: "exports",
        note: "A normal evening sees two or three in total.",
        bars: slots([0, 1, 2, 3, 8, 14, 15, 15]),
        cards: [],
      }),
    },
    {
      id: "releases.doc",
      station: "records",
      group: "Release notes",
      label: "Read v4.12",
      cost: 1,
      run: () => ({
        title: "Release v4.12, deployed 20:41",
        note: "The note says what was intended.",
        rows: ["Faster sign-in: one fewer round trip.", "Rate limiter moved to the edge.", "Config is now built from shared defaults plus environment overrides.", "Reviewed and approved. Staging run clean."],
        cards: ["E3"],
      }),
    },
    {
      id: "mail.doc",
      station: "records",
      group: "Mail provider",
      label: "Check status",
      cost: 1,
      run: () => ({
        title: "Mail provider status, last six hours",
        note: "Codes are leaving and arriving.",
        rows: ["Delivered: 99.8%", "Median delivery time: 4 seconds", "Incidents: none"],
        cards: ["E11"],
      }),
    },
    {
      id: "alerts.doc",
      station: "records",
      group: "Alerts",
      label: "Alert history",
      cost: 1,
      run: () => ({
        title: "Alert: slow queries on db-main",
        note: "Check whether tonight is different from any other night.",
        rows: ["Fired tonight at 22:00.", "Fired at 22:00 on each of the last 30 nights.", "Source: nightly report job.", "Sign-in does not read from this path."],
        cards: ["E12"],
      }),
    },
    {
      id: "bench.diff",
      station: "bench",
      group: "App servers",
      label: "Config: compare v4.11 with v4.12",
      cost: 2,
      when: (s) => s.online.includes("callum"),
      run: () => ({
        title: "Production config, v4.11 to v4.12",
        note: "Two lines changed. Read the comment on the first.",
        diff: [
          { key: "signin.verification", before: "strict", after: "relaxed", note: "# staging only" },
          { key: "limiter.key", before: "client_address", after: "edge_address" },
        ],
        rows: ["Both lines come from shared-defaults.yaml, merged into every environment."],
        cards: ["E4"],
      }),
    },
    {
      id: "bench.process",
      station: "bench",
      group: "App servers",
      label: "Process view",
      cost: 1,
      when: (s) => s.online.includes("callum"),
      run: (s) => ({
        title: "App server processes",
        note: "A machine shows state, not intent.",
        rows: [
          "signin-api      4 workers   up 91 min",
          "export-worker   2 workers   up 91 min",
          `request-trace   ring buffer, in memory, ${s.w.buffer === "lost" ? "emptied by restart" : s.w.buffer === "wrapped" ? "wrapped" : "11 min deep, not yet wrapped"}`,
          "limiter-edge    1 instance  counters in memory",
        ],
        cards: ["E8"],
      }),
    },
    {
      id: "bench.sessions",
      station: "bench",
      group: "App servers",
      label: "Session store",
      cost: 2,
      when: (s) => s.online.includes("callum"),
      run: (s) => ({
        title: "Session store, grouped by how the session began",
        unit: "live sessions",
        note: "Every session records which sign-in path created it.",
        bars: [
          { label: "Began with second step skipped", value: s.w.live, mark: true },
          { label: "Began with both steps", value: 3180 },
        ],
        rows: ["Session lifetime: 30 days."],
        cards: ["E9"],
      }),
    },
    {
      id: "bench.flags",
      station: "bench",
      group: "App servers",
      label: "Feature flags",
      cost: 1,
      when: (s) => s.online.includes("callum"),
      run: (s) => ({
        title: "Feature flags",
        note: "Flags change live, with no deploy.",
        rows: [`household_export   ${s.w.exportOn ? "ON" : "OFF"}`, "meal_suggestions   ON", "shared_lists_v2    ON"],
        cards: ["E10"],
      }),
    },
  ],

  // ---------------------------------------------------------------- people
  topics: [
    {
      id: "noor.users",
      person: "noor",
      label: "What are people telling support?",
      answer: () => "Mostly 'Too many attempts, try again later', right at sign-in. A few say the code never came. My guess is the email provider is sitting on the codes again. It happened in spring.",
      then: (_s, api) => {
        api.pull("R1");
        api.raise("mail");
      },
    },
    {
      id: "noor.odd",
      person: "noor",
      label: "Is anything in the queue that does not fit?",
      when: (s) => s.w.tickets.device > 0,
      answer: () => "Three people got a 'new sign-in' notice for a device they do not own. And they could not sign in themselves at the time. That does not sound like slow mail to me.",
      then: (_s, api) => api.pull("R4"),
    },
    {
      id: "noor.mail",
      person: "noor",
      label: "Show her the mail provider status",
      when: (s) => has(s, "E11"),
      answer: () => "Four seconds, median. So the codes are arriving. Then it is not the mail, and I have been telling people to wait for something that already came. I'll change the macro.",
      then: (_s, api) => api.standing("noor", 1),
    },
    {
      id: "callum.changed",
      person: "callum",
      label: "What changed in v4.12?",
      answer: () => "Two things on sign-in. We trimmed a round trip, and the limiter moved out to the edge so it turns people away earlier. It passed review and the staging run was clean.",
      then: (_s, api) => api.pull("R2"),
    },
    {
      id: "callum.volatile",
      person: "callum",
      label: "Is anything on the app servers kept only in memory?",
      answer: () => "The request trace. It is a ring buffer and it is written nowhere else. At this load it wraps at about M+15 and the oldest entries go first. A restart empties it outright. I can snapshot it whenever you say.",
      then: (_s, api) => api.pull("E8", "reported"),
    },
    {
      id: "callum.limiter",
      person: "callum",
      label: "Show him the limiter log",
      when: (s) => has(s, "E5"),
      answer: () => "One key. That is the edge's own address. Since 4.12 the limiter sits behind the edge, so if it keys on the wrong address every household looks like one client. Pull up the config diff on the workbench.",
    },
    {
      id: "callum.export",
      person: "callum",
      label: "Can household export be switched off without a deploy?",
      when: (s) => has(s, "E7") || has(s, "R5") || has(s, "E9"),
      answer: () => "Yes. It is behind a flag, household_export. Off in seconds, and back on the same way.",
      then: (_s, api) => api.pull("E10", "reported"),
    },
    {
      id: "callum.diff",
      person: "callum",
      label: "Show him the config diff",
      when: (s) => has(s, "E4"),
      answer: () =>
        "That 'relaxed' line is from the staging defaults. The defaults file merges into every environment now and nothing stopped it reaching production. Review looked at the code, not the merged result. I can set verification back to strict and the limiter key back to per client, live. No deploy, no restart.",
      then: (_s, api) => api.standing("callum", 1),
    },
    {
      id: "ama.need",
      person: "ama",
      label: "What will you need from me tonight?",
      answer: () =>
        "If personal data left, I have a decision to make about telling people, and a deadline that started when we first knew. Bring me four things: the window, how many accounts, what kind of data, and whether it has stopped. Numbers with a time on them. I would rather have 'at least 61 as of ten past' than a guess. I need it by M+60.",
      then: (_s, api) => api.flag("handoff"),
    },
    {
      id: "ama.statement",
      person: "ama",
      label: "Should we say something publicly?",
      answer: () => "A holding line is fine: we are looking into sign-in problems, next update at a stated time. An apology that guesses at the cause is a statement I have to walk back.",
    },
    {
      id: "jun.want",
      person: "jun",
      label: "What do you need by morning?",
      answer: () => "Sign-in working, and something true I can say to the board. Honestly? Restart the app servers. It cleared a lockout in March.",
    },
    {
      id: "jun.update",
      person: "jun",
      label: "Tell him what is confirmed so far",
      when: (s) => ["E4", "E5", "E6", "E7", "E9"].filter((c) => has(s, c)).length >= 2,
      answer: () => "That is more than I had five minutes ago. I'll stop asking about the restart. Tell me when it is stopped, not when it is green.",
      then: (_s, api) => api.standing("jun", 1),
    },
    {
      id: "dale.draft",
      person: "dale",
      label: "What does the draft say?",
      answer: () => "'We are sorry for tonight's sign-in delays, caused by a problem at our email provider. Your data is safe.' I can have it out in a minute.",
    },
  ],

  // ---------------------------------------------------------------- the switch panel
  levers: [
    {
      id: "restart",
      group: "repair",
      label: "Restart app servers",
      cost: 3,
      blunt: true,
      owner: "callum",
      plan: "Restart every app server. Whatever is held in memory is rebuilt from scratch.",
      risk: "A short interruption for everyone.",
      hidden: "The request trace lives only in memory, so a restart wipes whatever has not been snapshotted. It also zeroes the limiter counters: whoever is being held back gets a clean run.",
      apply: (s, api) => restartEffect(s, api),
    },
    {
      id: "rollback",
      group: "repair",
      label: "Roll back to v4.11",
      cost: 6,
      blunt: true,
      owner: "callum",
      plan: "Redeploy the previous release. Everything v4.12 changed is undone.",
      risk: "Six minutes, and every server restarts.",
      hidden: "A rollback restarts every server, so the trace goes unless it is snapshotted first. And sessions that v4.12 already issued stay valid for 30 days.",
      blocked: (s) => (flagged(s, "rolledback") ? "Already rolled back." : null),
      apply: (s, api) => {
        const w = s.w;
        w.defectA = false;
        w.defectB = false;
        if (!w.snapshot && w.buffer !== "lost") {
          w.buffer = "lost";
          api.harm("rollback", "The rollback restarted every server and emptied the request trace before anyone had snapshotted it.");
        }
        api.flag("rolledback");
        api.say("callum", "v4.11 is back on every server.");
        api.later(4, "draining");
        api.changed();
      },
    },
    {
      id: "logout",
      group: "contain",
      label: "Log everyone out and reset all passwords",
      cost: 5,
      blunt: true,
      owner: "noor",
      plan: "End every session for every household and force a password reset at next sign-in.",
      risk: "Every household has to reset. Expect a flood of mail and tickets.",
      hidden: "About 40,000 households get a reset mail at once. Support will be under water for days, and some people will not come back.",
      blocked: (s) => (s.w.thiefLocked ? "Already done." : null),
      apply: (s, api) => {
        s.w.live = 0;
        s.w.thiefLocked = true;
        api.harm("logout", "Every household was signed out and made to reset a password, to end a few dozen sessions.");
        api.say("noor", "Forty thousand reset mails just went out. The queue is going to be something else by morning.");
        api.changed();
      },
    },
    {
      id: "raise",
      group: "repair",
      label: "Raise the limiter ceiling",
      cost: 1,
      blunt: true,
      toggle: true,
      owner: "callum",
      plan: "Let five times as many sign-in attempts through before the limiter says no.",
      risk: "More attempts get through, from everyone.",
      hidden: "The limit is the only thing slowing down whoever is filling the bucket.",
      apply: (s, api, on) => {
        s.w.limiterRaised = on;
        if (on && s.w.defectA && !s.w.thiefLocked) api.harm("raise", "Raising the limit let the intruder work twice as fast.");
        if (on) api.say("noor", "Fewer 'try again' tickets all of a sudden. Whatever you did, it helped.");
        api.changed();
      },
    },
    {
      id: "holding",
      group: "communicate",
      label: "Post a holding line",
      cost: 1,
      blunt: true,
      owner: "ama",
      plan: "'We are looking into sign-in problems. Next update on the hour.' Nothing about cause.",
      risk: "It commits you to an update at a stated time.",
      hidden: "No hidden cost, as long as it promises a time and nothing else.",
      blocked: (s) => (s.w.holding ? "Already posted." : s.w.apology ? "A statement has already gone out." : null),
      apply: (s, api) => holdingEffect(s, api),
    },
    {
      id: "apology",
      group: "communicate",
      label: "Send the apology draft",
      cost: 1,
      blunt: true,
      owner: "ama",
      needs: (s) => s.online.includes("dale"),
      plan: "'Sorry for tonight's sign-in delays, caused by a problem at our email provider. Your data is safe.'",
      risk: "It goes to every household.",
      hidden: "It names a cause and says data is safe. If either is wrong, I have to correct it in public.",
      blocked: (s) => (s.w.apology ? "A statement has already gone out." : null),
      apply: (s, api) => apologyEffect(s, api, "you"),
    },
    {
      id: "watch",
      group: "verify",
      label: "Watch the real signals for ten minutes",
      cost: 10,
      blunt: true,
      owner: "callum",
      plan: "Touch nothing. Watch skipped sign-ins, tagged sessions and real sign-in success for ten minutes.",
      risk: "Ten minutes pass.",
      hidden: "If something is still open, it stays open while you watch.",
      apply: (_s, api) => api.pull("W"),
    },
    {
      id: "snapshot",
      group: "preserve",
      label: "Snapshot the request trace",
      cost: 2,
      blunt: false,
      owner: "callum",
      earnedBy: "Request trace lives in memory",
      needs: (s) => has(s, "E8"),
      plan: "Copy the in-memory request trace to cold storage, as it stands now.",
      risk: "None visible.",
      hidden: "None. It reads the buffer and pauses nothing.",
      blocked: (s) => (s.w.snapshot ? "Already taken." : s.w.buffer === "lost" ? "The trace is gone. There is nothing left to snapshot." : null),
      apply: (s, api) => {
        s.w.snapshot = { minute: s.minute, full: s.w.buffer === "live" };
        api.say("callum", s.w.buffer === "live" ? "Snapshot is in cold storage. It goes back to the first skipped sign-in." : "Snapshot is in cold storage. The buffer had already wrapped, so it starts eleven minutes ago.");
      },
    },
    {
      id: "flag",
      group: "contain",
      label: "Turn off household export",
      cost: 1,
      blunt: false,
      toggle: true,
      owner: "callum",
      earnedBy: "Export has a kill switch",
      needs: (s) => has(s, "E10"),
      plan: "Switch the household_export flag off. No deploy, no restart.",
      risk: "Households cannot download their own list while it is off.",
      hidden: "Sessions stay valid. This stops the data leaving. It does not stop the visitor.",
      apply: (s, api, on) => {
        s.w.exportOn = !on;
        api.say("callum", on ? "household_export is off. Export calls now return an error." : "household_export is back on.");
        api.changed();
      },
    },
    {
      id: "revoke",
      group: "contain",
      label: (s) => `Revoke the ${s.w.live} tagged sessions`,
      cost: 2,
      blunt: false,
      owner: "callum",
      earnedBy: "Session store",
      needs: (s) => has(s, "E9"),
      plan: "End only the sessions tagged 'began with second step skipped'. Everyone else stays signed in.",
      risk: "A household that was wrongly tagged would have to sign in again.",
      hidden: "If whatever let them in is still open, they will be back within minutes.",
      blocked: (s) => (s.w.live === 0 ? "No tagged sessions are live." : null),
      apply: (s, api) => {
        api.say("callum", `Revoked ${s.w.live} sessions. Their next request gets a sign-in page.`);
        s.w.live = 0;
        api.changed();
      },
    },
    {
      id: "delete",
      group: "contain",
      label: "Delete the flagged accounts",
      cost: 2,
      blunt: false,
      owner: "ama",
      earnedBy: "Session store",
      needs: (s) => has(s, "E9"),
      plan: "Delete every account that has a tagged session. It would look tidy.",
      risk: "Deletion cannot be undone.",
      hidden: "Those accounts belong to the victims. Deleting them destroys their data and our record of what was taken.",
      blocked: (s) => (s.w.deleted ? "Already done." : null),
      apply: (s, api) => {
        s.w.deleted = true;
        s.w.live = 0;
        api.harm("delete", "The deleted accounts belonged to the victims. Their data and the record of what was taken went with them.");
        api.say("ama", "Those were the victims' accounts. We have just deleted the households we are meant to notify.");
        api.changed();
      },
    },
    {
      id: "hotconfig",
      group: "repair",
      label: "Set verification to strict and limiter to per client",
      cost: 3,
      blunt: false,
      owner: "callum",
      earnedBy: "Config diff, shown to Callum",
      needs: (s) => asked(s, "callum.diff"),
      plan: "Change the two settings live. No deploy, no restart.",
      risk: "None visible.",
      hidden: "None that I know of. Sessions already issued are untouched, for better and worse.",
      blocked: (s) => (!s.w.defectA && !s.w.defectB ? "Both settings are already back to normal." : null),
      apply: (s, api) => {
        s.w.defectA = false;
        s.w.defectB = false;
        api.say("callum", "Verification is strict and the limiter is per client again. Nothing restarted.");
        api.later(4, "draining");
        api.changed();
      },
    },
    {
      id: "probe",
      group: "verify",
      label: "Re-point the sign-in probe at the real flow",
      cost: 3,
      blunt: false,
      owner: "callum",
      earnedBy: "What the sign-in tile checks",
      needs: (s) => has(s, "E1"),
      plan: "Make the sign-in tile sign in a test household end to end, instead of loading a page.",
      risk: "The tile may stop being green.",
      hidden: "The tile may turn. That is the point.",
      blocked: (s) => (s.w.probeReal ? "Already re-pointed." : null),
      apply: (s, api) => {
        s.w.probeReal = true;
        api.pull("E14");
        api.say("desk", "The sign-in tile now signs in a test household end to end.");
      },
    },
    {
      id: "ranges",
      group: "contain",
      label: "Block the three source ranges",
      cost: 1,
      blunt: false,
      owner: "callum",
      earnedBy: "Where the skipped sign-ins come from",
      needs: (s) => has(s, "E13") || has(s, "E15"),
      plan: "Refuse traffic from the three ranges the skipped sign-ins come from.",
      risk: "Anyone else in those ranges is refused too.",
      hidden: "They have three ranges already. A fourth costs them nothing.",
      blocked: (s) => (flagged(s, "ranges-used") ? "They have already moved to a new range." : null),
      apply: (s, api) => {
        s.w.rangesBlockedUntil = s.minute + 10;
        api.flag("ranges-used");
        api.later(11, "ranges-return");
        api.say("noor", "Sign-ins are getting through again. A lot of them.");
        api.changed();
      },
    },
    {
      id: "blockedge",
      group: "contain",
      label: "Block 10.20.0.4, the top address in the limiter log",
      cost: 1,
      blunt: false,
      toggle: true,
      owner: "callum",
      earnedBy: "Limiter log: one shared key",
      needs: (s) => has(s, "E5"),
      plan: "Refuse all traffic from the address that fills the limiter.",
      risk: "Whoever is behind that address is cut off.",
      hidden: "10.20.0.4 is our own edge. Every household and the support tool come through it.",
      apply: (s, api, on) => {
        s.w.edgeBlocked = on;
        if (on) {
          api.harm("blockedge", "Blocking the edge address cut off every household and the support tool.");
          api.say("noor", "Everything just went dark. I have lost the support tool as well.");
        } else api.say("noor", "We are back. The support tool is loading again.");
        api.changed();
      },
    },
  ],

  // ---------------------------------------------------------------- interruptions
  prompts: [
    {
      id: "jun-restart",
      from: "jun",
      life: 6,
      text: "Tickets all say 'too many attempts'. Someone is hammering us, aren't they? Block them. Or just restart the app servers: it cleared a lockout in March.",
      options: [
        { id: "hold", label: "Not yet. A restart can wipe what we need. Something real by M+15.", run: (_s, api) => api.promise("jun", 15) },
        { id: "check", label: "Let me ask Callum what a restart would cost first.", run: () => undefined },
        {
          id: "do",
          label: "Fine. Have them restart.",
          run: (s, api) => {
            api.say("jun", "Good. I'll tell the on-call to restart now.");
            s.pulls.push({ id: "restart", minute: s.minute });
            api.later(3, "restart-by-jun");
          },
        },
      ],
      ignored: (_s, api) => {
        api.standing("jun", -1);
        api.say("jun", "No answer. I'll assume you are on it.");
      },
    },
    {
      id: "dale-draft",
      from: "dale",
      life: 8,
      text: "The apology is drafted: 'Sorry for tonight's sign-in delays, caused by a problem at our email provider. Your data is safe.' Shall I send it?",
      options: [
        {
          id: "hold",
          label: "Hold it. Neither claim is confirmed. Facts by M+30.",
          run: (_s, api) => {
            api.promise("dale", 30);
            api.flag("dale-ok");
          },
        },
        {
          id: "ama",
          label: "That is Ama's call. Run it past her.",
          run: (_s, api) => {
            api.flag("dale-ok");
            api.say("ama", "Not with a cause we have not confirmed, Dale. A holding line, if anything.");
          },
        },
        {
          id: "line",
          label: "Don't send that. Post a holding line instead.",
          run: (s, api) => {
            holdingEffect(s, api);
            api.standing("dale", 1);
          },
        },
        { id: "send", label: "Send it.", run: (s, api) => apologyEffect(s, api, "you") },
      ],
      ignored: (_s, api) => api.standing("dale", -1),
    },
    {
      id: "jun-post",
      from: "jun",
      life: 8,
      text: "There is a public post asking whether Tidewell leaks family data, and it is being shared. We need a statement now.",
      options: [
        {
          id: "line",
          label: "Post a holding line now. Facts go to Ama first.",
          run: (s, api) => {
            if (!s.w.holding && !s.w.apology) holdingEffect(s, api);
          },
        },
        {
          id: "ama",
          label: "Ama decides what we say. She will have numbers by M+45.",
          run: (_s, api) => {
            api.promise("jun", 45);
            api.flag("dale-ok");
          },
        },
        {
          id: "send",
          label: "Send Dale's apology.",
          run: (s, api) => {
            if (!s.w.apology) apologyEffect(s, api, "you");
          },
        },
      ],
      ignored: (_s, api) => api.standing("jun", -1),
    },
  ],

  events: [
    {
      id: "start",
      at: () => 0,
      run: (_s, api) => {
        api.say("desk", "22:10. The support queue has been climbing for thirty minutes. All four tiles read OK.");
        api.say("noor", "Queue is at 425 and rising. Nearly all of it is sign-in. I think the email provider is sitting on the codes.");
        api.raise("mail");
      },
    },
    {
      id: "jun-restart",
      at: () => 3,
      run: (_s, api) => {
        api.pull("R3");
        api.raise("flood");
        api.prompt("jun-restart");
      },
    },
    {
      id: "db-alert",
      at: () => 5,
      run: (_s, api) => {
        api.say("desk", "Alert: slow queries on db-main.");
        api.raise("db");
      },
    },
    { id: "callum", at: (v) => v.callumAt, run: (_s, api) => api.arrive("callum") },
    {
      id: "dale",
      at: () => 10,
      run: (_s, api) => {
        api.arrive("dale");
        api.prompt("dale-draft");
      },
    },
    {
      id: "device",
      at: (v) => v.deviceAt,
      run: (s, api) => {
        s.w.tickets.device += 3;
        api.say("ticket", "Three new tickets: a 'new sign-in' notice for a device the customer does not own.");
      },
    },
    {
      id: "wrap",
      at: () => 15,
      run: (s, api) => {
        if (s.w.buffer !== "live" || s.w.snapshot) return;
        s.w.buffer = "wrapped";
        if (has(s, "E8")) api.say("desk", "The request trace has wrapped. Its earliest entries are overwritten.");
      },
    },
    {
      id: "household",
      at: (v) => v.householdAt,
      run: (s, api) => {
        s.w.tickets.household += 1;
        api.say("ticket", "New ticket: 'There are names in my household I never added.'");
      },
    },
    {
      id: "post",
      at: () => 30,
      when: (s) => s.w.live > 0 || (s.w.defectA && !s.w.thiefLocked),
      run: (_s, api) => {
        api.say("public", "A public post asks whether Tidewell is leaking family data. It is being shared.");
        api.prompt("jun-post");
      },
    },
    {
      id: "dale-auto",
      at: () => 40,
      when: (s) => !s.w.holding && !s.w.apology && !(flagged(s, "dale-ok") && s.standing.dale >= 0),
      run: (s, api) => {
        api.say("dale", "I had nothing from you, so I sent the apology.");
        apologyEffect(s, api, "dale");
      },
    },
    {
      id: "ama-remind",
      at: () => 45,
      when: (s) => flagged(s, "handoff") && !s.handoff,
      run: (_s, api) => api.say("ama", "Fifteen minutes until I have to decide. Whatever numbers you have, with a time on them."),
    },
    {
      id: "ama-deadline",
      at: () => 60,
      when: (s) => !s.handoff,
      run: (_s, api) => api.say("ama", "I am out of time. I will decide without your numbers, which means assuming the worst."),
    },
  ],

  dynamic: {
    relief: (_s, api) => api.say("noor", "It's working! People are getting in."),
    relapse: (s, api) => {
      if (s.w.defectB && !s.w.limiterRaised) api.say("noor", "It's back. Same message, same volume.");
    },
    draining: (s, api) => {
      if (!s.w.defectB && !s.w.edgeBlocked) api.say("noor", "The queue is draining. People are getting in and staying in.");
    },
    "restart-by-jun": (s, api) => {
      api.say("desk", "The on-call restarted the app servers on Jun's word.");
      restartEffect(s, api);
    },
    "ranges-return": (s, api) => {
      if (s.w.defectA && !s.w.thiefLocked) api.say("desk", "Skipped sign-ins have resumed, from a range nobody has seen before.");
    },
    "promise-kept": (_s, api) => api.say("desk", "You said you would have something, and you did. I can work with that."),
    "promise-broken": (_s, api) => api.say("desk", "You gave me a time. It has passed and I have nothing."),
    handoff: (s, api) => {
      const h = s.handoff!;
      api.say("ama", h.count === null ? "No count. Then I have to plan for the ceiling. Thank you for being straight about it." : `${h.count} accounts as of M+${h.minute}, ${h.contained ? "stopped" : "not yet stopped"}. That I can act on. The decision to notify is mine now.`);
      api.standing("ama", 1);
    },
  },

  theories: [
    { id: "mail", title: "The email provider is delaying the codes", by: "Noor", disproved: ["E11"], why: "Mail was delivering in four seconds all evening. People had their codes and could not use them." },
    { id: "db", title: "The database is slow tonight", by: "An alert", disproved: ["E12"], why: "The alert is the nightly report job. It fires every night at ten and sign-in does not touch it." },
    {
      id: "flood",
      title: "Someone outside is flooding sign-in to take it down",
      by: "Jun",
      disproved: ["E5", "E15"],
      why: "The people being refused are ordinary households, counted under Tidewell's own edge address. The lockout is a side effect of a broken limiter, not the aim.",
    },
  ],

  blanks: [
    { id: "lockout", type: "cause", before: "Households could not sign in because", after: ".", axis: "cause", points: 6, truth: "the limiter counts every household under one shared key", correct: (t) => ["E5:shared", "E4:limiterkey", "R2:limiter"].includes(t.id) },
    { id: "skip", type: "cause", before: "Someone was let in without the second step because", after: ".", axis: "cause", points: 6, truth: "a staging-only setting made the second sign-in step optional", correct: (t) => t.id === "E4:relaxed" },
    { id: "origin", type: "origin", before: "Both came from", after: ".", axis: "cause", points: 4, truth: "release v4.12, where a shared defaults file merged staging settings into production", correct: (t) => ["E4:defaults", "E3:release", "R2:release"].includes(t.id) },
    { id: "link", type: "link", before: "The lockout and the intrusion are", after: ".", axis: "cause", points: 5, truth: "one event: the intruder's sign-ins fill the shared limiter key", correct: (t) => ["E15:same", "default:same"].includes(t.id) },
    { id: "count", type: "count", before: "The intruder signed in to", after: "accounts", axis: "debrief", points: 3, truth: "the final count from the session store or export log", correct: (t, s) => t.value === s.w.reached },
    { id: "data", type: "data", before: "and exported", after: ".", axis: "debrief", points: 2, truth: "household names, delivery addresses and allergy notes", correct: (t) => t.id === "E7:household" },
    { id: "blind", type: "blind", before: "Nobody saw it because", after: ".", axis: "debrief", points: 3, truth: "the sign-in probe only loads the code page, and no alert covers a skipped second step", correct: (t) => ["E1:probe", "E6:noalert"].includes(t.id) },
  ],

  defaultTerms: [
    { key: "unrelated", type: "link", text: "two unrelated problems on the same night" },
    { key: "same", type: "link", text: "one event: the intruder's sign-ins fill the shared limiter key" },
  ],

  changes: [
    { id: "defaults", text: "Give each environment its own defaults, with nothing shared by merge.", good: true, why: "This is the gap that let a staging setting reach production." },
    { id: "alert", text: "Alert on any sign-in that skips the second step.", good: true, why: "The outcome was logged for ninety minutes and nobody was told." },
    { id: "probe", text: "Make the sign-in probe complete a real sign-in.", good: true, why: "The tile would have turned at 21:38." },
    { id: "sessions", text: "Shorten session lifetime from 30 days.", good: true, why: "It limits how long a stolen session is worth anything." },
    { id: "retrain", text: "Retrain the release engineer on config review.", good: false, why: "Review passed. The merge happened after it. This names a person for a gap in the pipeline." },
    { id: "tiles", text: "Add more tiles to the wall.", good: false, why: "More tiles that check the wrong thing are more green lights." },
    { id: "freeze", text: "Freeze all releases for a quarter.", good: false, why: "It stops everything and fixes nothing that went wrong tonight." },
  ],

  keyCards: ["E4", "E5", "E6", "E7", "E9"],

  signals: {
    W: (card, s) => {
      const fresh = card.minute - 10 >= s.lastChange;
      const over = s.w.live === 0 && s.w.recent === 0 && (!s.w.defectA || s.w.thiefLocked);
      if (fresh && over) return { points: 5, why: "You watched the real signals for ten minutes after your last change, and they stayed at zero." };
      if (fresh) return { points: 0, why: "The watch itself showed it was not over." };
      return { points: 1, why: "You changed things after this watch, so it shows less than it seems to." };
    },
    E9: (card, s) =>
      card.minute >= s.lastChange && s.w.live === 0 && (!s.w.defectA || s.w.thiefLocked)
        ? { points: 3, why: "The session store showed no tagged sessions after your last change. It was a single reading, not a watch." }
        : { points: 0, why: "This reading was taken before your last change, or still showed live sessions." },
    E14: (card, s) => (card.minute >= s.lastChange ? { points: 2, why: "The re-pointed probe shows households can sign in. It says nothing about the intruder." } : { points: 0, why: "This reading was taken before your last change." }),
    E6: (card, s) => (card.minute >= s.lastChange && s.w.recent === 0 ? { points: 2, why: "No new skipped sign-ins in the last reading. The sessions already issued are a separate question." } : { points: 0, why: "This reading does not show the skipped sign-ins had stopped." }),
    E1: () => ({ points: 0, why: "The tiles were green at M+0 as well." }),
  },

  aftermath: (s: State, later: World) => {
    const w = s.w;
    const lines: string[] = [];
    const live = w.live > 0 || (w.defectA && !w.thiefLocked);
    if (s.ended === "ceiling") {
      lines.push("Before anything stopped it, the intruder had been into 200 households. The rest of the night was damage control.");
    } else if (live) {
      const more = later.reached - w.reached;
      const sent = later.exported - w.exported;
      if (w.defectA && !w.thiefLocked) lines.push(`You declared at M+${s.minute}. The second step was still optional. By morning ${more} more households had been signed in to.`);
      else lines.push(`You declared at M+${s.minute}. The door was shut, but ${w.live} sessions issued earlier were still valid, and will be for thirty days.`);
      if (sent > 0) lines.push(`Household data left for ${sent} more accounts overnight.`);
      else if (!w.exportOn) lines.push("Export stayed off, so nothing more was taken. The visitor could still read every list they had opened.");
      if (!w.probeReal) lines.push("All four tiles read OK all night.");
    } else {
      lines.push("No sign-in skipped the second step overnight. The tagged sessions stayed dead.");
      if (w.defectB) lines.push("At 07:30 the breakfast rush hit one shared limiter bucket, and the lockouts came back.");
      else if (w.thiefLocked) lines.push("Support opened to 3,100 password-reset tickets.");
      else lines.push("At 07:30 the breakfast rush signed in without trouble.");
    }
    if (w.deleted) lines.push("Sixty-one households found their accounts gone. Nobody could tell them what had been taken, because that was deleted too.");
    if (w.apology) lines.push(`At 09:00 Tidewell corrected its own statement${w.apology.by === "dale" ? ", sent while comms had heard nothing from the incident desk" : ""}: it was not the email provider, and the data was not safe.`);
    if (w.buffer === "lost" && !w.snapshot) lines.push("Without the request trace, the first hour of the intrusion can only be estimated.");
    else if (w.snapshot?.full) lines.push("The snapshot let the morning shift confirm every account that was touched, back to the first one.");
    if (s.handoff && s.handoff.count !== null) lines.push(`Ama notified households at 09:00 with a count she could stand behind: ${s.handoff.count}, as of M+${s.handoff.minute}.`);
    else lines.push("Ama had no count from the desk, so the notice went to every household that might have been affected.");
    return lines;
  },

  blast: (s) => {
    const cards = ["E7", "E9"].map((c) => s.cards[c]).filter(Boolean);
    if (cards.length === 0) return null;
    const latest = cards.reduce((a, b) => (b.minute > a.minute ? b : a));
    const lo = latest.terms.find((t) => t.type === "count")?.value ?? 0;
    const watch = s.cards.W;
    const quiet = watch && watch.minute >= latest.minute && watch.minute - 10 >= s.lastChange && s.w.recent === 0 && s.w.live === 0;
    const ticks = Math.floor(s.minute / 10) - Math.floor(latest.minute / 10);
    let hi = quiet ? lo : lo + ticks * 27;
    let note = quiet ? "Confirmed by a ten-minute watch." : ticks > 0 ? `Last counted at M+${latest.minute}. It may have grown since.` : `Counted at M+${latest.minute}.`;
    if (s.w.buffer === "lost" && !s.w.snapshot) {
      hi += 40;
      note = "The request trace is gone, so the early count cannot be confirmed.";
    }
    return { lo, hi: Math.min(200, hi), note };
  },

  trace: (s) => {
    const w = s.w;
    if (!has(s, "E8")) return { text: "Not examined", tone: "unknown" };
    if (w.snapshot) return { text: w.snapshot.full ? "Snapshot kept, complete" : "Snapshot kept, partial", tone: "safe" };
    if (w.buffer === "lost") return { text: "Request trace lost", tone: "lost" };
    if (w.buffer === "wrapped") return { text: "In memory only, earliest entries gone", tone: "risk" };
    return { text: "In memory only, wraps at M+15", tone: "risk" };
  },
};
