# Still Green: design review, revised design, and 3D build plan

Source: `Still Green (working title): Game Design Document` (PDF, 16 pages, dated around 2026-12-03).
This file reviews that document, changes the parts that would not survive a build, replaces
"2D desk, no 3D" with a 3D incident room, and lays out the build order.

Status: Incident 01 is built and playable in this repo, in the 3D room and in flat mode
(`stillgreen.html`, `src/stillgreen/`, `tests/stillgreen.test.ts`). Section 8 lists what was
built and where it differs from the plan below. Not yet playtested with people.

---

## 1. Verdict

The core idea is worth building. "The outage and the theft are the same story" plus "a green
dashboard is a claim to test" is an original hook, Incident 01 is tightly constructed, and the
engineering choices (one reducer, action log as save and replay, content as typed data,
scripted best and worst runs as tests) are right.

Three things would hurt it as written:

1. **The interface gives the answer away.** Levers and claim slots are listed up front, so the
   player can read the solution off the screen.
2. **The numbers do not hold together.** The clock, the exposure rate, the ceiling and the
   evidence counts contradict each other (details in 2.2).
3. **Six panels of text is a form, not a room.** The fantasy is "the calm person in the room",
   and the design has no room. This is what 3D is for.

## 2. Review

### 2.1 Keep as is

- The insight, the false win, and the aftermath instead of a "well done" screen.
- Action-cost clock, pause always available, speed never scored.
- Sources carry a lens: Observed, Reported, Inferred.
- People can be wrong, never malicious. Blameless debrief with the name lint.
- Event-sourced state: seed plus action list is the save, the replay and the debrief timeline.
- Authoring rules: three paths to every key fact, cheap disproof for every red herring.
- Safety rules: fictional civilian company, documentation address ranges, observation not recipes.
- "More than one incident before the first is playtested" stays on the not-yet list.

### 2.2 Contradictions and holes in the source document

| # | Problem | Where | Fix |
|---|---|---|---|
| 1 | Tiles "stay green through the whole incident", but the restart tempts because "tiles turn green". Both cannot be true. | §4 vs §7 wrong fixes | The restart's false relief is human: the ticket rail slows and Noor says "it's working". That is a better trap than a tile. |
| 2 | Evidence counts are fixed (61 sessions, 58 accounts) while the world adds 9 accounts every 10 minutes. The handoff rubric asks for "58 or more", which is stale by the time anyone hands off. | §7 | Evidence values are computed from world state at the moment the card is pulled, and each card shows its "as of" minute. The handoff is scored against the true count at handoff time, within the blast range. |
| 3 | The ceiling of 200 is reached at M+160 if the player does nothing (61 + 9 per tick, 16 ticks). A careful run ends near M+45. "Lost control" cannot happen. | §5, §7 | Bad fixes multiply the rate (table in 3.5). A restart followed by a raised limiter reaches the ceiling at M+80. A careful run never does. |
| 4 | Clock events stop at M+30. Runs last longer than that and the chart goes to M+60. | §7 | Add late beats: Dale acts alone at M+40 if he was left with nothing, and Ama needs the handoff by M+60 to make her decision. |
| 5 | The lever list shows "turn off household export" and "revoke the 61 tagged sessions" from minute 0. That is the solution. | §4, §7 | Broad levers exist from the start. Narrow levers are earned by evidence (3.3). |
| 6 | Claim slots are pre-written ("two release defects, one skipped step, one shared bucket"). Reading the slot solves the case. | §7 rubric | The player builds the statement from terms they have found (3.2). |
| 7 | "Some facts live only in memory until a flush" is ambiguous. If the buffer flushes to disk on its own, waiting preserves evidence, which is backwards. | §4, E8 | It is a ring buffer. Under current load the earliest skipped sign-ins are overwritten at about M+15 unless a snapshot is taken. Preserve now has its own deadline that does not depend on a player mistake. |
| 8 | Outcome tiers mix score bands with conditions and give no precedence. What is 85 points with the cause missing? | §5 | Conditions first, score second: false win, lost control, contained not understood, then the two score bands. |
| 9 | "Rules out the red herrings with evidence" is scored but there is no action that does it. | §5 | Theories are objects on the board that the player marks ruled out by attaching a card (3.2). |
| 10 | "Skipped for some sign-ins" is never defined, so E6's three address ranges have nothing to mean. | §7 | Define it at the level of behaviour only: relaxed mode treats the second step as optional when the request leaves it out. No request details. |
| 11 | No onboarding. Six panels and twelve levers at minute 0. | §4 | Stations open over the first eight minutes (3.6). |
| 12 | A mystery plays once. One incident is about 30 minutes of content for 36 to 49 evenings. | §9, §10 | Seeded variation from the first build, plus fork-from-timeline replay (3.7). |

### 2.3 Thin spots

- **Finding evidence.** Filter chips over 300 log lines are either trivial (the chip names the
  answer) or a needle hunt. Records needs lenses that show shapes, not rows (3.4).
- **People as pressure.** Jun and Dale "push for a statement" with no mechanic behind it (3.6).
- **Verification.** "Skipped verification at zero for 10 minutes" needs to be an action with a
  cost, and Declare needs to ask what the player is relying on (3.3).
- **Only two red herrings, both plainly wrong.** The dangerous wrong theory is the half-true one.
  Add "it is an outside bot attack", which is partly right and leads straight to "block the
  address".

## 3. Revised design

### 3.1 One-line change of direction

You are in a room at night. The room is lit green by a wall of instruments that are wrong. In
the middle of the room is a model of the system that starts nearly empty and gets truer as
you prove things. 3D is the stage and the instrument. All reading happens on crisp flat panels.

### 3.2 The board becomes a statement you build

- Every card you pin adds its **terms** to a bank: a release, a setting, a service, a count, a
  time window, a data category.
- The statement is a set of sentence frames with blanks:
  "Users could not sign in because ___ counts ___." "___ let ___ sign in without ___."
  "___ accounts had ___ read between ___ and ___."
- Each filled blank must cite a pinned card. A blank backed only by Reported cards is marked
  hearsay. A blank backed by nothing is marked Inferred.
- During play the board says only **supported** or **unsupported**, never right or wrong. Truth
  is revealed in the debrief, so the statement cannot be brute-forced.
- **Theories** arrive as cards when someone voices them (mail provider delay, slow database,
  outside bot attack). The player marks each one ruled out by attaching the card that disproves
  it. This is what the Real cause axis scores.

Fill-in-the-blank deduction is a known genre pattern. Frames, terms and content here are original.

### 3.3 Levers: understanding buys precision

| Lever | Available | Needs |
|---|---|---|
| Restart app servers | From the start | Nothing |
| Roll back release | From the start | Nothing |
| Log everyone out, reset passwords | From the start | Nothing |
| Raise limiter ceiling | From the start | Nothing |
| Block an address | From the start | Nothing |
| Send the apology | From the start | Nothing |
| Snapshot trace buffer | Earned | E8, or asking Callum what is volatile |
| Turn off household export (flag) | Earned | E10 |
| Revoke tagged sessions | Earned | E9 |
| Hot config: verification strict, limiter per client | Earned | E4 and Callum |
| Re-point the sign-in probe at the real flow | Earned | E1 |
| Watch a signal for 10 minutes | Earned | Any Observed card |

- The blunt tools are always in reach. The narrow ones appear on the panel only after the
  evidence that justifies them. In the room this is a physical switch panel: guarded red
  switches from the start, blank plates that get a hand-made label when earned.
- **Order matters.** Revoke before Defect A is repaired and the sessions come back on the next
  tick. Repair without revoking and the 30-day sessions stay valid. Both end in a false win.
- **Declare** asks "what are you relying on?" The player picks up to three pinned Observed
  cards as their done signals. The tiles are among the choices. The aftermath plays against
  whatever was picked.

### 3.4 Records: lenses, not rows

A query is a question plus a lens. Four lenses: **count by** (a bar per value), **over time**
(a strip), **who** (distinct sources), **sample** (ten raw lines). The shared bucket is one bar
far taller than the rest. Skipped verification is three clusters in the "who" lens. The player
sees the shape first and reads rows second. Each query costs 1 minute, as in the source document.

### 3.5 Exposure model (starting values, to be tuned by bot runs)

Tick every 10 incident minutes. Base rate 9 accounts per tick. Start at 61. Ceiling 200.

| State | Effect |
|---|---|
| Restart | Next tick is times 3. Trace buffer lost. Blast range widens for the rest of the run. |
| Limiter ceiling raised | Rate times 2 while raised |
| Export flag off | No more data leaves. The intruder can still sign in while the second step is optional, so accounts reached keeps growing. |
| Sessions revoked, Defect A live | Sessions return on the next tick |
| Sessions revoked, Defect A repaired | Access ended |

Checked by hand:

| Run | Result |
|---|---|
| Do nothing | 61 + 9 per tick reaches 205 at M+160 |
| Flag off before M+10 | Accounts with data taken holds at 58. Accounts reached keeps climbing 9 per tick until verification is repaired. |
| Restart at M+5, limiter raised at M+22, nothing else | 88 at M+10, 97 at M+20, then 18 per tick: 205 at M+80. Lost control. |

The **blast estimate** in the top bar is a range. It narrows with each Observed card about
sessions and exports, and widens for good after a restart. The Evidence axis is something the
player can see.

### 3.6 People, promises and pacing

- **Stations open in order.** Minute 0: the wall, the ticket rail, Noor and Jun. Records opens
  on first use. The workbench opens when Callum comes online at M+8, or earlier if asked. The
  lever panel is visible throughout with only the blunt switches live.
- **Interruptions are events that want an answer.** Three kinds of reply: a holding line with a
  time ("facts by M+25"), a hand-off ("ask Ama"), or the thing they asked for.
- **A promise becomes a clock event.** Kept, the person's next ask costs 0 minutes instead of 2.
  Broken, they route around you: at M+40 Dale sends the apology himself if he was given
  nothing. Doing nothing now has a cost too, which the source document lacked.
- No trust meter on screen. It shows in what people say and where they stand.

### 3.7 Replay

- **Seed** varies event times by a few minutes, the address ranges, the counts, which of three
  red herrings is active, and which path surfaces E10 first.
- **Fork from the timeline.** After the first debrief, any point on the replay timeline can be
  resumed as a new run ("go back to before the restart"). It falls out of the event log for
  almost no extra code and it is the best teaching tool in the game.
- Incident 01 keeps a hidden "clean resolution" target that most first runs will miss.

### 3.8 Scoring changes

Axes and weights stay (30, 30, 20, 20). Outcome is decided in this order:

1. False win: declared while access or export was live.
2. Lost control: ceiling reached, or buffer lost and cause not found.
3. Contained, not understood: access ended, statement wrong or unsupported.
4. Clean resolution: 80 or more.
5. Resolved with scars: under 80.

A test bot must show that no strategy that pulls levers without reading evidence scores above
"contained, not understood".

### 3.9 Answers to the source document's open questions

| Question | Recommendation |
|---|---|
| Tone | Warm and human, dry at the edges. Quiet night shift. Not noir. |
| Terminal depth | Structured lenses and safe buttons. No text console in v1. |
| Victim company | Keep Tidewell. Allergy notes and home addresses make the harm easy to feel. |
| Audience order | Cyber-game fans first, learners second. Yes. |
| Clock | Action-cost only. The wall clock in the room makes it readable. |
| Debrief scoring | Statement and cards only. No AI scoring. |
| Product frame | Your own game. Keeps licensing open, which is one reason for its own repo. |
| 2D or 3D | 3D now, as the stage. Flat mode ships alongside it. |
| French | English first, strings as data from the first commit. |

## 4. The 3D design

### 4.1 Principle

**3D is the room. DOM is the paper.** Nothing the player has to read is drawn into a texture.
When a station is in focus, the camera frames the object in the left half of the screen and a
normal HTML panel docks beside it, so text stays sharp, selectable, translatable and reachable
by keyboard and screen reader. (As planned the panel sat exactly over the in-world screen. Docked
beside it reads better: the object stays visible and still reacts while you work.)

This gives **flat mode** for free: the same panels with a station list and no WebGL. It is the
fallback for weak GPUs, and the way the game was built and tested first.

### 4.2 The room

One room. Night. An incident room on an upper floor with a frosted glass wall to a dark open
office and a window to a harbour town.

| Station | Replaces | In the room | What it does in 3D |
|---|---|---|---|
| The wall | Outside | Four large light tiles and a rail of paper tickets | The tiles are the room's key light. The rail gets physically longer. |
| Records | Records | A wide monitor on the desk | Focus brings up the lens panel |
| The glass | Voices | Simple figures at desks behind frosted glass | Someone who wants you stands up and comes to the glass. Their lamp and screen are on when they are online. |
| Workbench | Workbench | A second machine, lid open | Config diff, process view, session store |
| The table | Board | A round table in the centre with the system model | Evidence cards sit on the rim. The model is built from what is proven. |
| The panel | Levers | A switch panel on the front wall, left of the tiles | Blunt switches sit under red guards that lift when armed. Earned switches are blank plates until their evidence is held. |
| The clock | Top bar | A wall clock, and the sky in the window | Hands sweep when an action costs minutes. Dawn arrives in the aftermath. |

### 4.3 The system model

The centre table carries a tabletop model of Tidewell's sign-in path: edge, limiter, sign-in,
session store, export. Traffic is drawn as small moving lights.

- It shows only what the player has evidence for. At minute 0 it is a few grey blocks and a
  green glow. Pin E5 and the limiter becomes one bucket, visibly full. Pin E6 and three thin
  streams separate from the crowd. Pin E9 and the session store shows 61 marked tokens.
- Levers act on it where the player can see. Restart: every light goes out and the buffer
  shelf empties. Block the edge address: every stream stops, including support's.
- The aftermath and the debrief chart are this model replayed along the timeline.

### 4.4 The light is the theme

The room starts bathed in green from the wall. Re-pointing the probe at the real flow turns
one tile amber with the word "failing", and the room's colour shifts with it. A clean
resolution ends with tiles that are green and true, and daylight. Colour is never the only
signal: every tile carries a word and a shape, as the source document requires.

### 4.5 Camera and controls

- Seven authored views. The overview looks in from behind the back wall, which is one-sided,
  like a cutaway, so all six stations are in frame at once. The six station views sit inside
  the room. The camera moves between them on short eased dollies. No walking, no free look
  beyond a little mouse parallax.
- Keys 1 to 6 jump to stations, Escape returns to the overview, F switches to flat view. The
  station buttons and every panel are ordinary focusable DOM. The labels floating in the room
  are a mouse shortcut to the same buttons and are hidden from assistive technology.
- Reduced motion replaces dollies with cuts.

### 4.6 What "high quality" means here

Stylised, not photoreal: matte materials, rounded edges, a dark room lit almost entirely by
its screens and one desk lamp. The quality comes from lighting and restraint, which is
achievable without an art team.

- Three.js on WebGL2, physically based materials, neutral tone mapping (it keeps the green of
  the tiles and the white of their text true; filmic mapping washed both out).
- Area lights for the tile wall, the monitor and the office; a moon through the window and a
  desk lamp cast the shadows; ground-truth ambient occlusion; a dim environment map.
- Light bloom, faint grain and vignette. Frosted glass is real transmission, not a texture.
  No depth of field: it fought the docked panel for attention.
- Procedural geometry, built in code, as in your Party Plaza engine. No model downloads.
- **No rigged human characters in v1.** People are initials on the roster and simple seated
  figures behind frosted glass. Stiff character animation is the fastest way to make
  a small 3D game look cheap, and the glass hides what does not need detail.
- Sound: the shared Ares cues for a new card, a setback and an event. Room tone and a
  signature sound per person are not built yet. No sirens, no voice acting in v1.

Budgets to hold: 60 frames a second at 1080p on a laptop's integrated GPU, under 150 draw
calls, under 300k triangles, under 8 MB to first play, quality tiers that step down on their own.

### 4.7 Reuse from Party Plaza

Your engine at `41 Party Plaza/apps/client/src/engine` (Three.js 0.186, about 2,900 lines) is
the right starting point for the plumbing, not the look.

| Module | Use |
|---|---|
| `renderer.ts` | Engine shell, resize, shader warm-up before first frame |
| `quality.ts` | Tier detection and automatic step-down |
| `loop.ts` | Frame loop |
| `post.ts` | Depth of field and bloom pipeline, retuned |
| `particles.ts` | Starting point for the traffic lights on the model |
| `toy.ts` | Not reused. Glossy toy plastic is the wrong tone. A new "night room" look replaces it. |

## 5. Build plan

### 5.1 Stack

- Vite, TypeScript strict, Vitest. Same as your other projects.
- `sim/`: pure reducer over the action log. No DOM, no Three.js. All rules and scoring.
- `content/`: Incident 01 as typed data with a schema check. Strings keyed for translation.
- `ui/`: React panels. These are the paper, used by both flat mode and the room.
- `room/`: plain Three.js, not react-three-fiber. Reads the same store. Never owns game state.
  Written fresh for this repo rather than copied from Party Plaza (see section 6).
- Saves in local storage. Static hosting. No server.
- Visual checks with Python Playwright in headless Chrome, as on the Ares games.

### 5.2 Phases and gates

| Phase | Output | Gate |
|---|---|---|
| 0. Sheet | Incident 01 rewritten as data to the revised design: cards with "as of" values, terms, statement frames, theories, earned levers, events to M+60, exposure table | Run it on paper with one person as game master. Is the investigation fun? |
| 1. Sim | Reducer, clock, events, exposure, levers, evidence unlock, statement check, scoring, save | Scripted best run scores 80 or more. Scripted worst run is a false win. Bot runs find no dead ends and no blind strategy above "contained, not understood". |
| 2. Flat game | All six panels, board and statement, declare, aftermath, debrief, replay timeline, in a plain grid | Three people finish unassisted. **If it is not fun flat, stop and fix the design. The room will not save it.** |
| 3. Look | One camera view of the room at final quality: wall, desk, panel, lighting, post | A still that looks shippable, at 60 frames a second on integrated graphics |
| 4. Room | All stations, camera moves, panels aligned to in-world screens, hotspots and keyboard, room reacting to the sim (tiles, ticket rail, clock, switches) | A full run played in the room with the keyboard only |
| 5. Model | System model on the table, built from evidence, driven by levers, replay scrubber, aftermath | The debrief replay tells the story with the sound off |
| 6. Presence | People at the glass, call screen, promises, onboarding order, audio, settings, case history, fork from timeline | A new player needs no instructions |
| 7. Tune | Playtests, exposure and score tuning, performance tiers, accessibility pass | Three new players finish, and at least one reaches a clean resolution on a second run |

Phases 1 and 2 are the source document's phases 1 to 4. Phase 3 shares no files with them and
can run alongside phase 2. Phases 4 to 6 are the added cost of 3D: roughly half again on top
of the 2D plan, if the room stays one room and the people stay behind glass.

### 5.3 Risks

| Risk | Guard |
|---|---|
| A reading game dressed in 3D feels like a slow menu | Station changes under half a second. Keys 1 to 6. Flat mode one key away. |
| Scope grows (second room, walking, characters) | The not-yet list in 5.4. One room is the whole game. |
| Laptop performance | Budgets in 4.6, quality tiers from day one, flat mode fallback |
| Text over a 3D screen drifts or blurs | Panels are real DOM placed from the screen's projected corners, snapped to whole pixels |
| The mystery is spent after one run | Seeds and fork-from-timeline in v1, second incident only after the phase 7 gate |
| Content errors in a game that teaches | Schema and reachability tests, plus a review by a working incident responder before release |

### 5.4 Not yet

- Walking, a second room, or rigged human characters.
- A text console, live servers, or sandboxes.
- AI-driven characters or AI scoring.
- Accounts, leaderboards, multiplayer, payments.
- Incident 02 before Incident 01 passes phase 7.
- Real-time clock mode.

## 6. Where it lives

The plan recommended a separate repo, because the source document frames this as your own
product and this repo holds practices built for a client. You chose to build it here. To keep
that choice easy to undo, the game is self-contained: everything is under `src/stillgreen/`
plus one page and one test file, the room code was written fresh rather than copied from
Party Plaza, and the only things it takes from the rest of the repo are the seeded random
helper, the sound cues and the host message convention. Moving it out later is a folder copy.

It is also the first Ares page with a 3D library. Three.js loads only on this page, and only
after the flat game is already on screen.

## 7. Overlap with shipped Ares games

No shipped game has a long session, a place to explore, repair levers that change the system,
or a debrief the player writes. The pieces exist separately:

| Ares game | Shares with Still Green | How Still Green stays different |
|---|---|---|
| Incident Comms | Delayed consequences, facts moving between confirmed and suspected, and an action that destroys the access log | Comms is the whole game there. Here it is one switch and the promises in 3.6. Do not grow it. |
| SOC Dashboard | Evidence requests that cost case minutes while harm continues | One alert and one decision in 5 minutes. No repair, no statement. |
| Cyber Dispatch | Facts gathered from people, and a handoff that only accepts facts you hold | Three callers, no systems. The statement in 3.2 is the same idea at full length. |
| Query Hunt | Pinned evidence, and a conclusion that scores nothing without its support | SQL is the skill there. Lenses in 3.4 are deliberately not a query language. |
| Insider or Accident | Separating the process failure from the person | Six 1-minute cases. |
| Breach Timeline | Reconstructing order from partial records | Could inform the debrief replay. |

Two of the later incidents need a second look before they are written:

- **03 Open Shelf** is close to the Incident Comms "open folder" case, down to "deleting it
  destroys the access records".
- **05 The Quiet Export** is the premise of Insider or Accident at length.

Neither blocks Incident 01. If the same client ever licenses both, change those two.

Two rules the Ares games proved in tests are worth adopting here:

- **Grade on what the player could know at the time of each decision**, never on the hidden
  truth. A narrow fix made on a lucky guess scores less than the same fix made with its card.
- **Every dominant shortcut must lose, shown by a test** (restart first, pull every switch,
  blame Callum, declare at once). This is the bot gate in phase 1.

## 8. What is built

Incident 01, start to finish, in both views. `npm run dev`, then `/stillgreen.html`
(`?flat` for no 3D, `?quality=high|medium|low` to pin a tier, `?seed=` for a fixed run).

| Part | Where | Notes |
|---|---|---|
| Rules | `src/stillgreen/sim/engine.ts` | Pure reducer. Seed plus action log is the save, the replay and the fork point. |
| Incident 01 | `src/stillgreen/data/incident01.ts` | 5 people, 21 cards, 23 looks, 13 questions, 15 switches, 3 theories, 7 statement lines. |
| Scoring | `src/stillgreen/sim/scoring.ts` | Four axes. Outcome order: false win, lost control, not understood, clean, scars. |
| Paper | `src/stillgreen/ui/` | React panels, briefing, declare, aftermath, debrief, score screen with charts and timeline. |
| Room | `src/stillgreen/room/` | `set.ts` the room, `model.ts` the system model on the table, `room.ts` camera, light and post. |
| Tests | `tests/stillgreen.test.ts` | 21 tests. The careful line ends clean at 90 or more. Every shortcut loses. Random and blind bots never get stuck and never beat "contained, not understood". |

Checked by playing the careful line and a careless one through the real interface in headless
Chrome, in the room and in flat view, with no console errors.

Differences from the plan above:

- The switch panel is on the front wall and the overview is a cutaway (4.2, 4.5), so every
  station is visible from the first frame.
- Panels dock beside the object instead of over it, and there is no depth of field (4.1, 4.6).
- People are simple seated figures, with no portraits or call screen (4.2, 4.6).
- Evidence cards live in the table's panel, not on the rim of the 3D table. The table shows
  the system model only.
- The clock advances only when you act. There is no pause key because nothing runs.
- Room tone, per-person sounds, a how-to-play video and translation keys are not done.

Trailer and hub: `public/videos/still-green-trailer.mp4` (48 s, 1080p) is cut by
`tools/make_stillgreen_trailer.py` from the real game, played frame by frame in headless
Chrome: the room, five lessons (question the dashboard; seen, said or assumed; know what a
fix destroys; say what you can support; contain it in the right order), then the false win.
The hub (`index.html`) features the game above the other sections with the trailer and a
six-point "What people learn" list, which lives in the game's entry in
`src/playtest/main.ts`. The hub text does not state the cause. The trailer shows the
statement terms and the score sheet for a second or two each, so a tester who pauses it can
read the answer: show it after a playtest, not before.

### Quick rounds

Built after the first reaction to the length: 25 to 40 minutes suits a capstone, not a practice
slot. Quick rounds are a second way to play, offered on the opening screen, on the hub and at
`stillgreen.html?quick`. The full incident is unchanged.

- A shift is five rounds of sixty seconds, drawn by seed from eight small incidents at Tidewell
  (an expired certificate, a reset storm, a busy server, a stolen laptop, fourteen refunds, a
  muted alert, a caller asking for a code, files being renamed). Rounds not played in the last
  shift come first, so two shifts cover all eight.
- One mechanic, the long game's rules cut down: each source shows its kind and its cost in
  seconds before it is pulled; blunt switches are on the panel from the first second and each
  one hurts; a narrow switch is a blank plate until an observed source earns it; the call is a
  statement picked from the cards held.
- Each round carries one of five habits: question the dashboard; seen, said or assumed; preserve
  before you fix; say what you can support; the right order. Three rounds need two switches, and
  in one the order decides the outcome.
- Score per round: stopped 50, no harm 20, the call 30. Speed is never scored. The clock is
  real, and can be turned off (evidence still costs seconds from the minute).
- Tests (`tests/stillgreen-quick.test.ts`, 45): every fix is earned by an observed source; the
  careful line scores 100 in every round with at least 40 seconds left; every blunt switch
  pulled first is a worse night; listening only to people stops nothing; random play averages
  under 40; reading everything costs at least a third of the minute.
- The 3D room is the backdrop: the wall shows the round's four tiles, all green. Under 900 px
  wide it is one scrolling column with no 3D.
- Not done: a how-to-play video, and review of the eight scenarios by an incident responder.

Next, in order: three people play it flat and three in the room (the phase 2 and phase 5
gates in 5.2); tune costs and the M+15 wrap from what they do; then content review with
incident responders before anyone outside sees it.
