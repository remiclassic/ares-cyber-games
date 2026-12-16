import "../ui/practice.css";
import "./style.css";
import { learningNotes, media, setupPreviews } from "./walkthroughs";
import { $, esc } from "../ui/dom";

// Playtest hub: one card per Party Plaza port, each opening its own page.

type Entry = Readonly<{
  page: string;
  external?: boolean; // hosted elsewhere: always opens in a new tab, no seed
  core?: boolean; // one of the original Ares practices (listed in their own section)
  v2?: boolean; // a second version of a core practice (listed first, in its own section)
  remix?: string; // name of the Project Ares games-team game this remixes
  video?: string; // how-to-play recording; card shows no player until one is made
  poster?: string; // still frame shown before the video plays
  quick?: string; // label for a second, shorter way to play the same game (opens the page with ?quick)
  learn?: readonly (readonly [string, string])[]; // what people learn: [lesson, how the game teaches it]; shown in the featured row
  title: string;
  tagline: string;
  origin: string;
  minutes: string;
  practises: string;
  watch: readonly string[];
}>;

const GAMES: readonly Entry[] = [
  {
    page: "stack.html",
    video: "videos/secure-stack.mp4",
    title: "Secure Stack",
    tagline: "Match every threat with the defence that stops it",
    origin: "a sticker-merge pile game",
    minutes: "5 islands · 2–4 min each",
    practises: "A bright, touch-first physics pile: drag each defence onto the threat it really stops. Wrong drops explain why; every match teaches one line.",
    watch: ["Is it fun enough to replay for three stars?", "Do players read the crab's explanations, or just guess faster?"],
  },
  {
    page: "https://ares-cyber-game-remi.remiclassic.chatgpt.site/",
    external: true,
    video: "videos/spot-the-phish.mp4",
    title: "Spot the Phish",
    tagline: "Ares Cyber Game · Mission 01",
    origin: "the Ares Cyber Game site",
    minutes: "10 messages · untimed",
    practises: "An inbox of ten fictional messages with a robot coach: read the evidence, then report, verify another way, or continue safely.",
    watch: ["Do players read the context line before deciding?", "Is “Verify another way” understood as a real option?"],
  },
  {
    page: "blastradius.html",
    video: "videos/blast-radius.mp4",
    title: "Blast Radius",
    tagline: "Scope before you contain",
    origin: "Honey Hive",
    minutes: "4–6 min",
    practises: "Scoping a compromise from aggregate sensors, then isolating, keeping or watching each host.",
    watch: ["Does case 1 teach “triage the overlap” without help?", "Is Watch understood as honest uncertainty?"],
  },
  {
    page: "defense.html",
    video: "videos/defense-in-depth.mp4",
    title: "Defense in Depth",
    tagline: "Layer it. They will adapt.",
    origin: "Picnic Patrol",
    minutes: "5–7 min",
    practises: "Placing controls along the attack chain over three waves while attackers switch to fallbacks.",
    watch: ["Do testers ask “what if that control failed?” by wave 2?", "Is the friction budget noticed?"],
  },
  {
    page: "counterplay.html",
    video: "videos/counterplay.mp4",
    title: "Counterplay",
    tagline: "Read it. Name it. Counter it.",
    origin: "Leaf Stone Wave",
    minutes: "5–7 min",
    practises: "Reading a raw log line, naming the technique, and playing the response that actually removes it.",
    watch: ["Are the look-alikes too easy or too hard?", "Do partial fixes feel fair?"],
  },
  {
    page: "bits.html",
    video: "videos/bit-by-bit.mp4",
    title: "Bit by Bit",
    tagline: "Binary, masks and subnets",
    origin: "Bolt Buddies",
    minutes: "about 5 min",
    practises: "Building octets with eight bit gears: binary, subnet masks, sizing a subnet, and finding the network an alert came from.",
    watch: ["Does the live “/26 · 62 usable” readout help or give it away?", "Is the AND view clear without the hint?"],
  },
  {
    page: "jars.html",
    video: "videos/need-to-know.mp4",
    title: "Need to Know",
    tagline: "Every record in the right jar",
    origin: "Fix-it bench Water Jars",
    minutes: "about 5 min",
    practises: "Sorting twelve records from an old shared drive into Public, Internal, Confidential or Restricted, including mixed files, combined data and labels that change over time.",
    watch: ["Do testers lean too high or too low?", "Is the aggregation record a surprise?"],
  },
  {
    page: "rules.html",
    video: "videos/rule-order.mp4",
    title: "Rule Order",
    tagline: "First match wins",
    origin: "Fix-it bench and Tangle Lines",
    minutes: "about 5 min",
    practises: "Reordering and switching off firewall rules until every test packet gets the right verdict, in the fewest changes.",
    watch: ["Do testers trace before they move rules?", "Is the allow-by-default ticket a surprise?"],
  },
  {
    page: "risks.html",
    video: "videos/spot-the-risks.mp4",
    title: "Spot the Risks",
    tagline: "See it. Name it. Fix it.",
    origin: "Picture hunts",
    minutes: "about 5 min",
    practises: "A walk-round of an office after hours and a home office before a client call: find the risks, name them, pick the fix.",
    watch: ["Which risks get missed most?", "Do the decoys cause false alarms?"],
  },
  // ---------- remixes of the Project Ares games team's hub games ----------
  {
    page: "patch.html",
    video: "videos/patch-tuesday.mp4",
    title: "Patch Tuesday",
    tagline: "Five vulnerabilities, budget for three",
    origin: "an original Ares design",
    minutes: "3 rounds · about 5 min",
    practises: "Choosing which three of five vulnerabilities to patch each month by real risk (exposure, active exploitation, asset value), not the biggest severity score.",
    watch: ["Do testers fall for the 9.8 critical in round 1?", "Are the Likelihood and Impact bars read, or ignored?"],
  },
  {
    page: "alerts.html",
    video: "videos/alert-or-noise.mp4",
    title: "Alert or Noise",
    tagline: "Escalate the threats, dismiss the noise",
    origin: "an original Ares design",
    minutes: "60 s · or a 30 s round",
    practises: "Sixty seconds of SOC alerts: escalate the real threats, dismiss the noise, and don't bury the analysts. Most threats have a harmless look-alike, so the evidence decides.",
    watch: ["Is 3 seconds per alert too fast for new learners?", "Do testers notice the analyst queue filling up?"],
  },
  {
    page: "forge.html",
    video: "videos/password-forge.mp4",
    title: "Password Forge",
    tagline: "Length and unpredictability beat symbols",
    origin: "an original Ares design",
    minutes: "6 challenges · about 6 min",
    practises: "Building and judging passwords while a live cracker panel shows why length and unpredictability beat symbol rules, and why a reused password is weak everywhere.",
    watch: ["Do testers still reach for leetspeak first?", "Is the reuse challenge a surprise?"],
  },
  {
    page: "mfa.html",
    video: "videos/mfa-fatigue.mp4",
    title: "MFA Fatigue",
    tagline: "Only approve what you started",
    origin: "an original Ares design",
    minutes: "15 prompts · about 5 min",
    practises: "One workday of MFA push prompts: approve only the sign-ins you started, spot push bombing and number-match tricks, and report the rest.",
    watch: ["Does anyone approve the “IT helpdesk” prompt?", "After the push storm, do testers deny their own sign-ins?"],
  },
  {
    page: "shadowit.html",
    video: "videos/shadow-it.mp4",
    title: "Shadow IT",
    tagline: "Find it. Weigh it. Keep work moving.",
    origin: "an original Ares design",
    minutes: "9 finds · about 6 min",
    practises: "Walking the office floor to find tools teams adopted on their own, then deciding: block, approve with conditions, or migrate. Block everything and productivity collapses.",
    watch: ["Do testers block the sanctioned decoys?", "Is the deciding-fact step clear?"],
  },
  {
    page: "timeline.html",
    video: "videos/breach-timeline.mp4",
    title: "Breach Timeline",
    tagline: "Rebuild it. Then stop it earlier.",
    origin: "an original Ares design",
    minutes: "3 incidents · or 60 s quick mode",
    practises: "Rebuilding a shuffled incident log with missing timestamps from what each step needed first, then choosing the control that would have stopped it earliest.",
    watch: ["Do testers use the dependency clues or guess?", "Do they always reach for MFA or EDR?"],
  },
  {
    page: "access.html",
    video: "videos/least-privilege.mp4",
    title: "Least Privilege",
    tagline: "Enough to work, nothing more",
    origin: "an original Ares design",
    minutes: "6 requests · about 6 min",
    practises: "Running the access desk: for a joiner, a mover, a contractor, a pushy director and a 2 a.m. emergency, granting the smallest set of roles and rights that lets the work happen, then watching each extra grant meet a phish, a slip or a forgotten account.",
    watch: ["Do testers read the task list, or grant what the requester asked for?", "Do they find time-limiting and removing old access before the playback punishes them?"],
  },
  {
    page: "backup.html",
    video: "videos/backup-or-bust.mp4",
    title: "Backup or Bust",
    tagline: "Small budget, one bad day",
    origin: "an original Ares design",
    minutes: "3 years · about 5 min",
    practises: "Spending a limited backup budget across a small practice's systems (how often, where the copy lives, whether to test a restore) so each one survives the incident that actually hits.",
    watch: ["Do testers put copies on the network share in year 1 despite the ransomware warning?", "In year 3, do they work out that only the offline copy is safe?"],
  },
  {
    page: "vendor.html",
    video: "videos/vendor-vetting.mp4",
    title: "Vendor Vetting",
    tagline: "Read the file. Match the risk. Sign.",
    origin: "an original Ares design",
    minutes: "3 purchases · about 8 min",
    practises: "Reviewing three supplier bids per purchase (questionnaire, audit scope and date, breach handling, access, contract terms), then approving, conditioning or rejecting each in proportion to the data and access involved, and seeing the year that follows.",
    watch: ["Do testers read the audit's scope line and date, or stop at the badge?", "Do they put heavyweight conditions on the low-risk chatbot?"],
  },
  {
    page: "cleandesk.html",
    video: "videos/clean-desk.mp4",
    title: "Clean Desk",
    tagline: "Secure the office before the clock runs out",
    origin: "an original Ares design",
    minutes: "3 rooms · about 6 min",
    practises: "It is 17:25 and visitors are coming: spending a few minutes per room deciding what to lock, shred, hand in, wipe or leave alone, then watching who saw what overnight.",
    watch: ["Do testers burn minutes on harmless objects and run out before the real exposures?", "In the final room, does anyone shred the sign-in book or plug in the USB stick?"],
  },
  {
    page: "wifi.html",
    video: "videos/wifi-or-why-not.mp4",
    title: "Wi-Fi or Why Not",
    tagline: "Judge the connection by the evidence",
    origin: "an original Ares design",
    minutes: "9 stops · about 5 min",
    practises: "A two-day work trip through a lounge, plane, hotel, café, conference and taxi: choosing how to connect at each stop so the work arrives on time without handing over a password, a session or the device.",
    watch: ["Do testers read the evidence around them, or pick by network name and signal?", "Do they save mobile data for the taxi, or get surprised when an option is disabled?"],
  },
  {
    page: "insider.html",
    video: "videos/insider-or-accident.mp4",
    title: "Insider or Accident",
    tagline: "Read the context before you judge the person",
    origin: "an original Ares design",
    minutes: "6 cases · about 6 min",
    practises: "Six data-loss alerts each name a colleague: spending a limited pool of checks to work out whether it was a mistake, a broken process, a shortcut, theft, a stolen account or approved work, then choosing a fair, proportionate response.",
    watch: ["Do testers pick the sources that separate the explanations, or read top to bottom?", "On the three 23:00 look-alikes, does HR context pull them toward accusing?"],
  },
  {
    page: "comms.html",
    video: "videos/incident-comms.mp4",
    title: "Incident Comms",
    tagline: "Say what is confirmed, in the right order",
    origin: "an original Ares design",
    minutes: "2 incidents · 8–10 min",
    practises: "Leading communications for the 72 hours after a confirmed breach: deciding each turn who hears from you and which draft they get, while the facts change and earlier messages come back to help or haunt you.",
    watch: ["Do testers read Confirmed / Suspected / Not known before choosing drafts?", "When a consequence lands at hour 30, do they connect it to the message they sent at hour 4?"],
  },
  {
    page: "stillgreen.html",
    video: "videos/still-green-trailer.mp4",
    poster: "videos/still-green-trailer.jpg",
    title: "Still Green",
    tagline: "Every tile is green. Find out what is wrong anyway",
    origin: "an original Ares design",
    minutes: "25–40 min, or 1-minute rounds",
    quick: "Quick rounds · 1 min each",
    practises: "Running one long incident from a 3D incident room: pulling evidence that costs time, telling what was observed from what was reported or assumed, building a statement you can support, and choosing containment in the right order while the clock and the people keep moving.",
    watch: ["Do testers reach for the restart and the rollback before they have read anything?", "When they declare it resolved, can they say which cards they are relying on?", "Does the room help them find their way, or do they switch to the flat view?"],
    learn: [
      ["Question the dashboard", "A green tile proves only what its check measures. Players learn to ask what each monitor really tests before they trust it."],
      ["Tell seen from said from assumed", "Every card is marked observed, reported or inferred, and carries the minute it was read. A count from ten minutes ago is a floor, not a total."],
      ["Preserve evidence before you fix", "Some records exist only in memory. Players learn which fixes destroy them, and to take the snapshot first."],
      ["Say only what you can support", "The statement of cause is built from the player's own cards, and rival theories are ruled out with evidence, not dropped."],
      ["Contain it in the right order", "Blunt fixes are always on offer and each one makes the night worse. Narrow fixes are earned by evidence, and the order they go in matters."],
      ["Work with the people in the room", "Colleagues can be wrong but are never malicious. A handoff needs numbers with a time on them, and the debrief names gaps in the system, not a person."],
    ],
  },
  {
    remix: "RegExile",
    page: "patterns.html",
    video: "videos/pattern-patrol.mp4",
    title: "Pattern Patrol",
    tagline: "Catch the attack, not the noise",
    origin: "remix",
    minutes: "8 detections · 5–10 min",
    practises: "Write regular expressions that flag the attack lines in real-looking logs without flagging their benign look-alikes: detection engineering, precision and recall.",
    watch: ["Does the live highlighting make regex approachable?", "Do players learn from the false-alarm notes?"],
  },
  {
    remix: "Portflow",
    page: "ports.html",
    video: "videos/port-authority.mp4",
    title: "Port Authority",
    tagline: "Every port tells you who is knocking",
    origin: "remix",
    minutes: "15 ships · about 5 min",
    practises: "Name the service from its port, then apply the harbour policy: allow, block, or upgrade cleartext protocols to their secure versions.",
    watch: ["Is the source (internet, VPN, office) read before deciding?", "Is the upgrade yard understood?"],
  },
  {
    remix: "Trivialoot",
    page: "board.html",
    video: "videos/confidence-board.mp4",
    title: "Confidence Board",
    tagline: "Know what you know",
    origin: "remix",
    minutes: "24 questions · 10 min",
    practises: "A six-category board where every answer carries a confidence wager. Overconfidence costs most, and the debrief shows your calibration.",
    watch: ["Do players use “Certain” too often?", "Does the calibration chart land?"],
  },
  {
    remix: "Cylitaire: Kill Chain",
    page: "chain.html",
    video: "videos/chain-breaker.mp4",
    title: "Chain Breaker",
    tagline: "Rebuild it. Then break it early.",
    origin: "remix",
    minutes: "3 incidents · about 6 min",
    practises: "Patience-style: lay each incident card on its kill-chain link, then choose the control that breaks the chain earliest.",
    watch: ["Are Weaponization and Delivery confused?", "Do players pick the backup as a break?"],
  },
  {
    remix: "Astro-Defense",
    page: "orbit.html",
    video: "videos/tactic-orbit.mp4",
    title: "Tactic Orbit",
    tagline: "Name the tactic. Raise the shield.",
    origin: "remix",
    minutes: "3 waves · about 5 min",
    practises: "Ships carry ATT&CK techniques toward the station; tag each with the tactic it serves to raise the right shield. Calm mode makes it about knowledge, not reflexes.",
    watch: ["Is calm mode on or off for most players?", "Do multi-tactic techniques confuse or teach?"],
  },
  {
    remix: "Threat Modeler",
    page: "blindspots.html",
    video: "videos/blind-spots.mp4",
    title: "Blind Spots",
    tagline: "You can't stop what you can't see",
    origin: "remix",
    minutes: "one plan · 3–5 min",
    practises: "Place detection sensors on a system map within a budget; a red team runs three attack paths, and you score on how early, and how often, each was seen.",
    watch: ["Do players over-invest in exfiltration monitoring?", "Does the best-plan comparison prompt a retry?"],
  },
  // ---------- the original Ares practices ----------
  {
    core: true,
    page: "network-defense.html",
    video: "videos/core/network-defense.mp4",
    poster: "videos/core/network-defense.jpg",
    title: "Network Defense",
    tagline: "Keep Finance Online",
    origin: "Ares core",
    minutes: "about 5 min",
    practises: "An isometric network board: inspect traffic, write access rules and add backup routes, keeping Finance available while denying prohibited activity.",
    watch: ["Is the first action understood without coaching?", "Do players avoid blanket blocking?"],
  },
  {
    core: true,
    page: "phishing.html",
    video: "videos/core/phishing.mp4",
    poster: "videos/core/phishing.jpg",
    title: "Phishing Speed Drill",
    tagline: "The Payroll Request",
    origin: "Ares core",
    minutes: "3–5 min",
    practises: "An inbox of eight messages: pick up to two cues as evidence, then report, mark safe or verify first. Feedback on every cue.",
    watch: ["Do players pick evidence before deciding?", "Is “Verify first” used for the ambiguous ones?"],
  },
  {
    core: true,
    page: "triage.html",
    video: "videos/core/triage.mp4",
    poster: "videos/core/triage.jpg",
    title: "Incident Triage Race",
    tagline: "The Busy Morning",
    origin: "Ares core",
    minutes: "4–5 min",
    practises: "Six alerts, three lanes and only two analysts free: rank urgency, justify each call, link alerts that are the same incident, and revise as updates arrive.",
    watch: ["Do loud-but-routine alerts get over-prioritised?", "Is linking alerts discovered?"],
  },
  {
    core: true,
    page: "privilege.html",
    video: "videos/core/privilege.mp4",
    poster: "videos/core/privilege.jpg",
    title: "Privilege Path Puzzle",
    tagline: "Who can read payroll?",
    origin: "Ares core",
    minutes: "3–5 min",
    practises: "An access graph of users, nested groups and grants: predict who can reach a resource, test the path, then make the minimal fix.",
    watch: ["Are nested groups understood?", "Do players find the minimal fix?"],
  },
  {
    core: true,
    page: "soc.html",
    video: "videos/core/soc.mp4",
    poster: "videos/core/soc.jpg",
    title: "SOC Dashboard Challenge",
    tagline: "A Strange Login",
    origin: "Ares core",
    minutes: "4–6 min",
    practises: "One incident in depth: request evidence on a time budget, then monitor, investigate, contain or escalate while a transfer keeps running.",
    watch: ["Do players over-investigate a real compromise?", "Is containment justified with evidence?"],
  },
  {
    core: true,
    page: "dispatch.html",
    video: "videos/core/dispatch.mp4",
    poster: "videos/core/dispatch.jpg",
    title: "Cyber Dispatch",
    tagline: "First Shift",
    origin: "Ares core",
    minutes: "about 5 min",
    practises: "Three colleagues report something odd: ask questions, record evidence, set a priority, give a safe next step and hand off to the right analyst.",
    watch: ["Are irrelevant questions avoided?", "Does the handoff carry the evidence?"],
  },
  {
    core: true,
    page: "queryhunt.html",
    video: "videos/core/queryhunt.mp4",
    poster: "videos/core/queryhunt.jpg",
    title: "Query Hunt",
    tagline: "Unusual Access",
    origin: "Ares core",
    minutes: "about 10 min",
    practises: "An SQL investigation with guided blocks or free SQL: run queries, pin the evidence a result shows, and explain the finding.",
    watch: ["Do beginners manage with guided blocks?", "Is the evidence-pinning step clear?"],
  },
  {
    core: true,
    page: "cloud.html",
    video: "videos/core/cloud.mp4",
    poster: "videos/core/cloud.jpg",
    title: "Cloud Command",
    tagline: "First Orbit",
    origin: "Ares core",
    minutes: "about 5 min",
    practises: "Fly between three orbital checkpoints: collect diagnostics, then scale capacity, right-size and narrow access, and see the consequences.",
    watch: ["Is the flight a distraction or a motivator?", "Is the access-review security gate understood?"],
  },
  // ---------- version 2 of two core practices (kept last so the other cards keep their numbers) ----------
  {
    v2: true,
    page: "phishing-v2.html",
    video: "videos/phishing-speed-drill-v2.mp4",
    title: "Phishing Speed Drill v2",
    tagline: "Monday Inbox · Quarter-End Close",
    origin: "Phishing Speed Drill",
    minutes: "2 scenarios · about 4 min each",
    practises: "Real everyday companies, at Circadence: Microsoft, DocuSign, PayPal, Amazon, Zoom and more, by email, text and Teams. Some fakes are nearly perfect and some real mail looks fake. Inspect cues, back the call with evidence, and verify on a channel already on file.",
    watch: ["Do players report the genuine Microsoft, DocuSign and Zoom mail?", "Do they pick the number on file, or call the one in the message?"],
  },
  {
    v2: true,
    page: "network-defense-v2.html",
    video: "videos/network-defense-v2.mp4",
    title: "Network Defense v2",
    tagline: "Contain the Breach",
    origin: "Network Defense",
    minutes: "3 rounds · about 5 min",
    practises: "A compromised kiosk inside the network reaches Finance, where Gateway rules never see it. Scope a rule, draw a segment around Finance and choose what may cross, then recover from a failed link without bridging the boundary.",
    watch: ["Is the first action found without coaching?", "Do players reach for a Gateway rule before the segment, and does the explanation land?"],
  },  {
    v2: true,
    page: "network-defense-v3.html",
    video: "videos/network-defense-v3.mp4",
    title: "Network Defense v3",
    tagline: "Contain the Breach · simplified, with quick rounds",
    origin: "Network Defense v2",
    minutes: "quick round about 90 s · full scenario about 5 min",
    practises: "The same rules as v2 with far less on screen: each round shows only the tools and policy it needs, evidence comes as short chips, and results lead with one line. A quick round plays a single problem on its own, for a break between lessons.",
    watch: ["Is there still too much to read before the first move?", "Is a quick round short enough for a break, and does its one-line takeaway land?"],
  },
];

function url(entry: Entry, quick = false): string {
  if (entry.external) return entry.page;
  const seed = ($("#seed") as HTMLInputElement).value.trim();
  const query = [quick ? "quick" : "", seed ? `seed=${encodeURIComponent(seed)}` : ""].filter(Boolean).join("&");
  return query ? `${entry.page}?${query}` : entry.page;
}

function videoPlayer(entry: Entry) {
  if (!entry.video) return "";
  const updated = media(entry.page, entry.video);
  const poster = updated?.poster ?? entry.poster;
  const src = updated?.src ?? (poster ? entry.video : entry.video + "#t=1.5");
  return `<video controls playsinline preload="${poster ? "none" : "metadata"}"
    ${updated ? 'class="gameplay-film"' : ""} src="${src}" ${poster ? `poster="${poster}"` : ""}
    aria-label="How to play ${esc(entry.title)}"></video>`;
}

const card = (entry: Entry, index: number) => `
  <article class="game-card" id="guide-${index}">
    <p class="kicker">${index + 1} · ${entry.remix ? `remix · ${esc(entry.minutes)}` : `from ${esc(entry.origin)} · ${esc(entry.minutes)}`}</p>
    <h2>${esc(entry.title)}</h2>
    <p class="tag">${esc(entry.tagline)}</p>
    ${entry.remix ? `<p class="credit">A remix of <b>${esc(entry.remix)}</b> by the Project Ares games team. New content, new twist.</p>` : ""}
    ${videoPlayer(entry)}
    <p>${esc(entry.practises)}</p>
    ${learningNotes(entry.page)}
    <h3>Watch for</h3>
    <ul>${entry.watch.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
    <div class="plays">
      <a class="btn primary" href="${entry.page}" data-index="${index}" ${entry.external ? 'target="_blank" rel="noopener"' : ""}>Play ${esc(entry.title)}${entry.external ? " ↗" : ""}</a>
      ${entry.quick ? `<a class="btn" href="${entry.page}?quick" data-index="${index}" data-quick="1">${esc(entry.quick)}</a>` : ""}
    </div>
  </article>`;
const numbered = GAMES.map((entry, index) => ({ entry, index }));

/* Featured gameplay and learning goals. */
const feature = (entry: Entry, index: number) => `
  <div class="feature-top">
    ${videoPlayer(entry)}
    <div class="feature-pitch">
      <p class="kicker">New · ${esc(entry.minutes)}</p>
      <h2>${esc(entry.title)}</h2>
      <p class="tag">${esc(entry.tagline)}</p>
      <p>${esc(entry.practises)}</p>
      <div class="plays">
        <a class="btn primary" href="${entry.page}" data-index="${index}">Play the full incident</a>
        ${entry.quick ? `<a class="btn" href="${entry.page}?quick" data-index="${index}" data-quick="1">${esc(entry.quick)}</a>` : ""}
      </div>
      ${entry.quick ? `<p class="muted small">Short on time? Quick rounds are five one-minute incidents built on the same habits.</p>` : ""}
    </div>
  </div>
  <h3>What people learn</h3>
  <ol class="learn">${(entry.learn ?? []).map(([lesson, how]) => `<li><b>${esc(lesson)}</b><span>${esc(how)}</span></li>`).join("")}</ol>`;
const featured = numbered.find(({ entry }) => entry.learn);
if (featured) $("#feature").innerHTML = feature(featured.entry, featured.index);
$("#v2").innerHTML = numbered.filter(({ entry }) => entry.v2).map(({ entry, index }) => card(entry, index)).join("");
$("#games").innerHTML = numbered.filter(({ entry }) => !entry.core && !entry.remix && !entry.v2).map(({ entry, index }) => card(entry, index)).join("");
$("#remixes").innerHTML = numbered.filter(({ entry }) => entry.remix).map(({ entry, index }) => card(entry, index)).join("");
$("#core").innerHTML = numbered.filter(({ entry }) => entry.core).map(({ entry, index }) => card(entry, index)).join("");

const openGame = (event: Event) => {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-index]");
  if (!link) return;
  event.preventDefault();
  const target = url(GAMES[Number(link.dataset.index)], link.dataset.quick === "1");
  if (GAMES[Number(link.dataset.index)].external || ($("#newtab") as HTMLInputElement).checked) window.open(target, "_blank", "noopener");
  else location.href = target;
};
$("#feature").addEventListener("click", openGame);
$("#v2").addEventListener("click", openGame);
$("#games").addEventListener("click", openGame);
$("#core").addEventListener("click", openGame);
$("#remixes").addEventListener("click", openGame);

// Shortcuts use the catalog's URLs, seeds and tab preference.
const updates = [
  ["defense.html", "5–7 min", "Drag defenses onto the 3D map. Can you stop three waves as the attackers switch routes?", "#58daff", "M12 2 3 5v6q0 7 9 11 9-4 9-11V5Z M8 12l3 3 5-6"],
  ["network-defense-v3.html", "90 sec quick round", "Inspect a request and guide the drone to Finance. Decide which traffic should get through.", "#ffcb68", "M2 3h7v6H2z M15 15h7v6h-7z M9 6h9v6 M6 9v9h9"],
  ["blastradius.html", "4–6 min", "Read a sensor, then mark devices on the map. Contain the incident while keeping healthy systems online.", "#c5a4ff", "M12 2a10 10 0 1 0 10 10 M12 7a5 5 0 1 0 5 5 M12 12 21 3"],
  ["stillgreen.html", "25–40 min full incident", "The dashboard looks fine. Visit the glass and select a coworker to find out what customers are experiencing.", "#65efaa", "M2 12h5l3-9 4 18 3-9h5"],
  ["phishing-v2.html", "4 min per scenario", "Drag clues from a message into evidence. Decide whether to report it, verify it or mark it safe.", "#ff9b83", "M2 5h20v14H2z M2 6l10 8L22 6"],
] as const;
const latest = document.createElement("section");
latest.id = "updated";
latest.setAttribute("aria-labelledby", "updated-title");
latest.innerHTML = `
  <div class="update-heading">
    <h2 class="section-title" id="updated-title">Recently updated</h2>
    <a href="puzzles.html">Six cyber puzzles →</a>
    <a href="#library">Full catalog ↓</a>
  </div>
  <div class="update-grid">${updates.map(([page, duration, challenge, color, path]) => {
    const { entry, index } = numbered.find(item => item.entry.page === page)!;
    const film = media(page, entry.video)!;
    return `<article style="--accent:${color}">
      <button type="button" class="watch-game" data-title="${esc(entry.title)}" data-movie="${film.src}" aria-label="Watch ${esc(entry.title)} gameplay">
        <video src="${film.preview}" poster="${film.cover}" preload="none" muted loop playsinline aria-hidden="true"></video>
        <span>▶ Watch gameplay</span>
      </button>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>
      <h3>${esc(entry.title)}</h3>
      <small>${esc(duration)}</small>
      <p>${esc(challenge)}</p>
      ${learningNotes(page)}
      <div class="update-actions">
        <a class="btn primary" href="${entry.page}" data-index="${index}" aria-label="Playtest ${esc(entry.title)}">Playtest →</a>
        <a href="#guide-${index}" aria-label="About ${esc(entry.title)} and video">Full guide</a>
      </div>
    </article>`;
  }).join("")}</div>`;
$(".seed-row").id = "library";
$(".hub-head").after(latest);
latest.addEventListener("click", openGame);
setupPreviews(latest);
