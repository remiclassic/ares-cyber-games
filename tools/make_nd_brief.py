"""Builds the Network Defense before-and-after brief: docs/briefs/network-defense-v1-v2-v3.pdf.

It plays v1, v2 and v3 in headless Chrome against a running dev server, saves screenshots to
docs/briefs/img, measures how much there is to read at the start of round 1, runs a set of
named strategies through the v2 simulation for the scoring table, then writes an HTML document
and prints it to PDF.

Usage (dev server running: npm run dev):
    python -I tools/make_nd_brief.py [base_url] [--skip-v3] [--no-capture]

--skip-v3     leave the v3 image slots marked "pending" (v3 not built yet)
--no-capture  reuse the screenshots and measurements already in docs/briefs/img

Needs Python Playwright with the installed Chrome, and node (for the strategy table).
The written content is in build_html() below. Its numbers come from the capture and strategy
runs in this script; quoted game text was copied from the source files named beside it.
"""

import json
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "briefs"
IMG = OUT / "img"
NAME = "network-defense-v1-v2-v3"
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
FLAGS = {a for a in sys.argv[1:] if a.startswith("--")}
BASE = ARGS[0] if ARGS else "http://127.0.0.1:5180"
VIEW = {"width": 1440, "height": 900}
DATA = OUT / "img" / "measures.json"

PAGES = {"v1": "network-defense.html", "v2": "network-defense-v2.html", "v3": "network-defense-v3.html"}

# The v3 shots the document has slots for, and what each must show. Edit capture_v3() to match
# the v3 interface; anything not captured is marked "pending" in the document.
V3_SHOTS = {
    "v3-00-start-screen": "The single start screen that replaces the five-page walkthrough, with the Quick round and Full scenario choices.",
    "v3-01-start": "Full scenario, start of round 1, before any action: only the tools this round needs.",
    "v3-02-rule": "Round 1 with the Gateway rule builder open and the scoped rule drafted.",
    "v3-03-wave": "A wave in progress (round 1 or 2), traffic moving on the board.",
    "v3-04-result": "The round result dialog in its short form: headline, one line of why, details collapsed.",
    "v3-05-debrief": "The debrief after the full scenario.",
    "v3-06-quick-round": "A quick round's brief: three sentences and what is already in place.",
    "v3-07-quick-result": "A quick round's result: the score, one line of why and the takeaway.",
}


# ---------------------------------------------------------------- capture helpers

def shot(page, name: str) -> None:
    IMG.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(IMG / f"{name}.jpg"), type="jpeg", quality=60)
    print("  saved", name)


def primary(page, wait: int = 900) -> None:
    page.click("#modal-root .actions .btn.primary")
    page.wait_for_timeout(wait)


def wait_modal(page, timeout: int = 60000) -> None:
    page.wait_for_selector("#modal-root .modal", timeout=timeout)
    page.wait_for_timeout(1000)


def reading_load(page) -> dict:
    return page.evaluate(
        """() => {
          const game = document.querySelector('#game');
          const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
          const buttons = [...game.querySelectorAll('button, select, input')].filter((el) => visible(el));
          return {
            words: game.innerText.trim().split(/\\s+/).filter(Boolean).length,
            controls: buttons.length,
            enabled: buttons.filter((el) => !el.disabled).length,
          };
        }"""
    )


def walkthrough_pages(page) -> int:
    return page.locator(".ftue-modal .tut-dot").count()


def new_page(browser, tag: str, errors: list):
    context = browser.new_context(viewport=VIEW)
    page = context.new_page()
    page.on("pageerror", lambda e: errors.append(f"[{tag}] {e}"))
    return context, page


def answer_dialogs(page, answers: list[str], until: str | None = None, limit: int = 14) -> None:
    """Works through result, checkpoint and intro dialogs until `until` is visible or no dialog is left."""
    for _ in range(limit):
        if until and page.locator(until).count() and page.locator(until).first.is_visible():
            return
        if not page.locator("#modal-root .modal").count():
            return
        clicked = False
        for answer in answers:
            option = page.locator(f"#modal-root [data-option='{answer}']:not([disabled]):not([aria-checked='true']):not([aria-pressed='true'])")
            if option.count():
                option.first.click()
                page.wait_for_timeout(700)
                clicked = True
                break
        if not clicked:
            primary(page)
        else:
            page.wait_for_timeout(300)


def settle(page, answers: list[str], seconds: int = 20) -> None:
    """Answers dialogs as they appear until the Launch button can be pressed (the next round is ready)."""
    for _ in range(seconds * 3):
        if page.locator("#modal-root .modal").count():
            answer_dialogs(page, answers, limit=1)
            continue
        ready = page.locator("[data-action=launch]:not([disabled])")
        if ready.count() and ready.first.is_visible():
            page.wait_for_timeout(400)
            if not page.locator("#modal-root .modal").count():
                return
        page.wait_for_timeout(330)


# ---------------------------------------------------------------- v1

def capture_v1(browser, errors: list) -> dict:
    print("v1: Keep Finance Online")
    context, page = new_page(browser, "v1", errors)
    page.goto(f"{BASE}/{PAGES['v1']}")
    page.wait_for_timeout(1200)
    page.click("text=Start practice")
    page.wait_for_selector(".ftue-modal")
    page.wait_for_timeout(400)
    pages = walkthrough_pages(page)
    page.click("[data-do=skip], [data-do=start]")
    page.wait_for_timeout(900)
    coach = page.locator("[data-coach]").count() > 0
    shot(page, "v1-01-start")
    measure = reading_load(page)
    measure.update({"walkthroughPages": pages, "coachSteps": 4 if coach else 0})
    if page.locator("[data-coach=skip]").count():
        page.click("[data-coach=skip]")
        page.wait_for_timeout(500)

    # Round 1: connect Finance to the Core server, then launch.
    page.click("[data-action=route]")
    page.wait_for_timeout(500)
    page.click("#panel [data-act=build][data-route=core-finance]")
    page.wait_for_timeout(900)
    page.click("[data-action=launch]")
    wait_modal(page)
    primary(page)  # result
    primary(page)  # round 2 intro

    # Round 2: the wave pauses when the unknown host arrives.
    page.click("[data-action=launch]")
    wait_modal(page)
    primary(page)  # "Plan my response"
    if page.locator("[data-act=inspect][data-flow=unknown]").count():
        page.click("[data-act=inspect][data-flow=unknown]")
        page.wait_for_timeout(600)
    if page.locator("[data-act=assess][data-verdict=violates]").count():
        page.click("[data-act=assess][data-verdict=violates]")
        page.wait_for_timeout(400)
    page.click("[data-action=rule]")
    page.wait_for_timeout(500)
    if page.locator("#panel [data-act=draft-action][data-value=deny]").count():
        page.click("#panel [data-act=draft-action][data-value=deny]")
    page.locator("#panel [data-field=source]").select_option("unknown")
    page.wait_for_timeout(200)
    page.locator("#panel [data-field=dest]").select_option("finance")
    page.wait_for_timeout(200)
    page.locator("#panel [data-field=service]").select_option("admin")
    page.wait_for_timeout(500)
    shot(page, "v1-02-rule")
    page.click("#panel [data-act=rule-apply]")
    page.wait_for_timeout(800)
    page.click("[data-action=launch]")
    page.wait_for_timeout(2600)
    shot(page, "v1-03-wave")
    wait_modal(page)
    shot(page, "v1-04-result")
    settle(page, ["scoped"])  # result, checkpoint, round 3 intro
    # Round 3: the link fails mid-wave and the simulation pauses.
    page.click("[data-action=launch]")
    wait_modal(page)
    primary(page)  # "Plan my response"
    page.click("[data-action=route]")
    page.wait_for_timeout(500)
    for route in ("backup-core-finance", "backup-inspect-core"):
        button = page.locator(f"#panel [data-act=build][data-route={route}]")
        if button.count():
            button.first.click()
            break
    page.wait_for_timeout(900)
    page.click("[data-action=launch]")
    wait_modal(page)
    answer_dialogs(page, ["same-policy", "scoped"], "#debrief:not([hidden])", limit=20)
    page.wait_for_selector("#debrief:not([hidden])", timeout=20000)
    page.wait_for_timeout(2200)
    shot(page, "v1-05-debrief")
    context.close()
    return measure


# ---------------------------------------------------------------- v2

def start_v2_like(page, version: str) -> int:
    page.goto(f"{BASE}/{PAGES[version]}")
    page.wait_for_timeout(1200)
    page.click("#course .btn.primary")
    page.wait_for_selector(".ftue-modal")
    page.wait_for_timeout(400)
    pages = walkthrough_pages(page)
    page.click("[data-do=skip], [data-do=start]")
    page.wait_for_timeout(1300)
    return pages


def scoped_rule(page) -> None:
    page.click("[data-inspect=outsider]")
    page.wait_for_timeout(600)
    page.click("[data-assess=violates]")
    page.wait_for_timeout(400)
    page.click("[data-action=rule]")
    page.wait_for_timeout(500)
    page.locator("#panel [data-rule-field=source]").select_option("outsider")
    page.wait_for_timeout(250)
    page.locator("#panel [data-rule-field=service]").select_option("admin")
    page.wait_for_timeout(500)


def launch(page, mid: tuple[str, int] | None = None) -> None:
    page.click("[data-action=launch]")
    if mid:
        page.wait_for_timeout(mid[1])
        shot(page, mid[0])
    wait_modal(page)


def capture_v2(browser, errors: list) -> dict:
    print("v2: Contain the Breach")
    context, page = new_page(browser, "v2", errors)
    pages = start_v2_like(page, "v2")
    shot(page, "v2-01-start")
    measure = reading_load(page)
    measure.update({"walkthroughPages": pages, "coachSteps": 0})

    # Round 1: the scoped rule.
    scoped_rule(page)
    shot(page, "v2-02-rule")
    page.click("#panel .btn.primary")
    page.wait_for_timeout(900)
    launch(page, ("v2-03-wave", 3400))
    shot(page, "v2-04-result")
    primary(page)
    primary(page)  # round 2 intro

    # Round 2, told as a walkthrough: the tempting wrong tool first.
    shot(page, "v2-r2-01-problem")
    page.click("[data-inspect=kiosk]")
    page.wait_for_timeout(700)
    page.click("[data-assess=violates]")
    page.wait_for_timeout(400)
    shot(page, "v2-r2-02-inspect-kiosk")
    page.click("[data-action=rule]")
    page.wait_for_timeout(500)
    page.locator("#panel [data-rule-field=source]").select_option("kiosk")
    page.wait_for_timeout(500)
    shot(page, "v2-r2-03-gateway-rule")
    page.click("#panel .btn.primary")
    page.wait_for_timeout(900)
    launch(page, ("v2-r2-04-breach", 5000))
    shot(page, "v2-r2-05-explained")
    primary(page)  # adjust and run again
    page.click("[data-action=segment]")
    page.wait_for_timeout(500)
    page.click("#panel [data-boundary=finance]")
    page.click("#panel [data-cross=supplier]")
    page.click("#panel [data-cross=clerk]")
    page.wait_for_timeout(600)
    shot(page, "v2-r2-06-segment-plan")
    page.click("#panel [data-save-segment]")
    page.wait_for_timeout(1300)
    launch(page, ("v2-r2-07-contained", 5000))
    shot(page, "v2-r2-08-result")
    primary(page)
    # Checkpoint 1, round 3 with the relay route, checkpoint 2, debrief.
    page.click("#modal-root .modal-body button >> text=never crosses the Gateway")
    page.wait_for_timeout(600)
    shot(page, "v2-r2-09-checkpoint")
    primary(page)
    primary(page, 1500)  # round 3 intro
    page.click("[data-action=route]")
    page.wait_for_timeout(500)
    page.hover("#panel [data-candidate=patch]", force=True)
    page.wait_for_timeout(500)
    shot(page, "v2-r3-01-routes")
    page.click("#panel [data-build=relay]")
    page.wait_for_timeout(1500)
    launch(page)
    primary(page)
    page.click("#modal-root .modal-body button >> text=Limiting what a device")
    page.wait_for_timeout(500)
    primary(page)
    page.wait_for_selector("#debrief:not([hidden])", timeout=20000)
    page.wait_for_timeout(2200)
    shot(page, "v2-05-debrief")
    replays = page.query_selector_all("[data-replay]")
    if len(replays) > 1:
        replays[1].scroll_into_view_if_needed()
        replays[1].click()
        page.wait_for_timeout(3600)
        page.evaluate("document.querySelectorAll('.round-card')[1]?.scrollIntoView({block: 'start'})")
        page.wait_for_timeout(500)
        shot(page, "v2-06-debrief-replay")
    context.close()
    return measure


# ---------------------------------------------------------------- v3

def capture_v3(browser, errors: list) -> dict | None:
    """v3 is being built: this follows the v2 path and tolerates a start screen. Edit freely.

    Returns the round-1 reading load, or None when v3 is missing or still identical to v2.
    """
    print("v3: simplified, with quick round")
    context, page = new_page(browser, "v3", errors)
    try:
        response = page.goto(f"{BASE}/{PAGES['v3']}")
        if not response or response.status >= 400:
            print("  v3 page not found")
            return None
        page.wait_for_timeout(1200)
        shot(page, "v3-00-start-screen")
        # Start the full scenario: a dedicated button if there is one, else the primary button.
        for selector in ("[data-mode=full]", "[data-start=full]", "button:has-text('Full scenario')", "#course .btn.primary"):
            if page.locator(selector).count():
                page.locator(selector).first.click()
                break
        page.wait_for_timeout(900)
        pages = 0
        if page.locator(".ftue-modal").count():
            pages = walkthrough_pages(page)
            page.click("[data-do=skip], [data-do=start]")
        page.wait_for_timeout(1300)
        for selector in ("[data-do=begin]", "#modal-root .actions .btn.primary"):
            if page.locator(selector).count():
                page.locator(selector).first.click()
                page.wait_for_timeout(900)
                break
        shot(page, "v3-01-start")
        measure = reading_load(page)
        measure.update({"walkthroughPages": pages, "coachSteps": 0})
        scoped_rule(page)
        shot(page, "v3-02-rule")
        page.click("#panel .btn.primary")
        page.wait_for_timeout(900)
        launch(page, ("v3-03-wave", 3400))
        shot(page, "v3-04-result")
        # Play on to the debrief with the reference plan.
        primary(page)
        if page.locator("#modal-root .modal").count():
            primary(page)
        page.click("[data-action=segment]")
        page.wait_for_timeout(500)
        page.click("#panel [data-boundary=finance]")
        page.click("#panel [data-cross=supplier]")
        page.click("#panel [data-cross=clerk]")
        page.click("#panel [data-save-segment]")
        page.wait_for_timeout(1300)
        launch(page)
        primary(page)
        page.click("#modal-root .modal-body button >> text=never crosses the Gateway")
        page.wait_for_timeout(500)
        primary(page)
        if page.locator("#modal-root .modal").count():
            primary(page, 1500)
        page.click("[data-action=route]")
        page.wait_for_timeout(500)
        page.click("#panel [data-build=relay]")
        page.wait_for_timeout(1500)
        launch(page)
        primary(page)
        page.click("#modal-root .modal-body button >> text=Limiting what a device")
        page.wait_for_timeout(500)
        primary(page)
        page.wait_for_selector("#debrief:not([hidden])", timeout=20000)
        page.wait_for_timeout(2200)
        shot(page, "v3-05-debrief")
        # Quick round, from a fresh page.
        page.goto(f"{BASE}/{PAGES['v3']}")
        page.wait_for_timeout(1200)
        # Pick the Segment puzzle so the shots do not depend on today's date, then play it.
        page.click("#course button.small[data-quick=segment]")
        page.wait_for_timeout(900)
        if page.locator("#start-quick").is_visible():  # the small button only selects: start it
            page.click("#start-quick")
        page.wait_for_timeout(1500)
        shot(page, "v3-06-quick-round")
        try:
            primary(page)
            page.click("[data-action=segment]")
            page.wait_for_timeout(500)
            page.click("#panel [data-boundary=finance]")
            page.click("#panel [data-cross=supplier]")
            page.click("#panel [data-cross=clerk]")
            page.click("#panel [data-save-segment]")
            page.wait_for_timeout(1300)
            launch(page)
            page.wait_for_timeout(600)
            shot(page, "v3-07-quick-result")
        except Exception as exc:
            print("  quick-round result not captured:", str(exc).splitlines()[0][:160])
        return measure
    except Exception as exc:  # v3 is a moving target: report and carry on with what was captured
        print("  v3 capture stopped:", str(exc).splitlines()[0][:200])
        return None
    finally:
        context.close()


def measure(version: str) -> dict | None:
    """Reading load at the start of round 1 for one version, from the last capture run."""
    if not DATA.exists():
        return None
    return json.loads(DATA.read_text(encoding="utf-8")).get(version)


# ---------------------------------------------------------------- strategies (v2 simulation)

STRATEGY_TS = r"""
import { advance, apply, createGame, currentRound, runWave } from "../../src/network-defense-v2/sim/engine";
import { calculateScore } from "../../src/network-defense-v2/sim/scoring";
import { COSTS, IDEAL_SPEND, MAX_ATTEMPTS, MIN_LEGIT_RATIO, REPAIR_GRANT, buildRounds } from "../../src/network-defense-v2/data/scenario";
import type { Command, FlowId, GameState } from "../../src/network-defense-v2/sim/types";

const SEEDS = ["first-run", "a", "b", "c", "d", "e", "f", "g"];
type Plan = (s: GameState) => void;
const must = (s: GameState, c: Command) => { const r = apply(s, c); if (!r.ok) throw new Error(c.type + ": " + r.error); };
const inspectAll: Plan = (s) => { for (const id of Object.keys(currentRound(s).counts) as FlowId[]) if (!s.inspected.includes(id)) must(s, { type: "inspect", flow: id }); };
const goodRule: Plan = (s) => must(s, { type: "addRule", rule: { action: "deny", source: "outsider", service: "admin" } });
const blanket: Plan = (s) => must(s, { type: "addRule", rule: { action: "deny", source: "any", service: "any" } });
const kioskRule: Plan = (s) => must(s, { type: "addRule", rule: { action: "deny", source: "kiosk", service: "any" } });
const goodSegment: Plan = (s) => must(s, { type: "setSegment", boundary: "finance", allow: ["supplier", "clerk"] });
const wide: Plan = (s) => must(s, { type: "setSegment", boundary: "finance-office", allow: ["supplier", "clerk"] });
const sealed: Plan = (s) => must(s, { type: "setSegment", boundary: "finance", allow: [] });
const relay: Plan = (s) => must(s, { type: "addRoute", routeId: "relay" });
const patch: Plan = (s) => must(s, { type: "addRoute", routeId: "patch" });
const nothing: Plan = () => undefined;
const both = (...plans: Plan[]): Plan => (s) => plans.forEach((p) => p(s));
// Plays a round with `first`; after a setback applies `fix` once (if given), then keeps launching.
function round(s: GameState, first: Plan, fix?: Plan) {
  const r = s.round; let fixed = false; first(s);
  while (s.phase === "planning" && s.round === r) {
    const rec = runWave(s); advance(s);
    if (rec.outcome !== "success" && fix && !fixed && s.phase === "planning" && s.round === r) { fix(s); fixed = true; }
  }
}
const STRATEGIES: Record<string, (s: GameState) => void> = {
  reference: (s) => { round(s, both(inspectAll, goodRule)); round(s, both(inspectAll, goodSegment)); round(s, relay); },
  allowAll: (s) => { round(s, nothing); round(s, nothing); round(s, nothing); },
  blockAll: (s) => { round(s, blanket); round(s, nothing); round(s, nothing); },
  gatewayVsKiosk: (s) => { round(s, both(inspectAll, goodRule)); round(s, both(inspectAll, kioskRule)); round(s, relay); },
  wideBoundary: (s) => { round(s, both(inspectAll, goodRule)); round(s, both(inspectAll, wide)); round(s, relay); },
  sealedSegment: (s) => { round(s, both(inspectAll, goodRule)); round(s, both(inspectAll, sealed)); round(s, relay); },
  patchCable: (s) => { round(s, both(inspectAll, goodRule)); round(s, both(inspectAll, goodSegment)); round(s, patch); },
  oneMistakeFixed: (s) => { round(s, both(inspectAll, goodRule)); round(s, inspectAll, goodSegment); round(s, relay); },
};
const out: Record<string, unknown> = {};
for (const [name, play] of Object.entries(STRATEGIES)) {
  const runs = SEEDS.map((seed) => { const s = createGame(seed); play(s); const sc = calculateScore(s); return { seed, total: sc.total, service: sc.service, security: sc.security, efficiency: sc.efficiency, setbacks: s.setbacks, waves: s.attempts.length, legit: `${sc.legitDelivered}/${sc.legitTotal}`, stopped: `${sc.prohibitedBlocked}/${sc.prohibitedTotal}`, spent: sc.apSpent }; });
  out[name] = runs;
}
const rounds = buildRounds(createGame("first-run").variant).map((r) => ({ id: r.id, title: r.title, apGrant: r.apGrant, counts: r.counts, actions: r.actions }));
console.log("JSON:" + JSON.stringify({ strategies: out, constants: { COSTS, IDEAL_SPEND, MAX_ATTEMPTS, MIN_LEGIT_RATIO, REPAIR_GRANT, rounds } }));
"""


def run_strategies() -> dict:
    """Runs the named strategies through the v2 simulation on eight seeds (via vite-node)."""
    script = OUT / "_strategies.ts"
    script.write_text(STRATEGY_TS, encoding="utf-8")
    try:
        result = subprocess.run("npx vite-node docs/briefs/_strategies.ts", cwd=ROOT, shell=True, capture_output=True, text=True, encoding="utf-8")
        line = next((l for l in result.stdout.splitlines() if l.startswith("JSON:")), None)
        if not line:
            raise RuntimeError(result.stderr[-600:] or "no output from the strategy run")
        return json.loads(line[5:])
    finally:
        script.unlink(missing_ok=True)


def capture_all() -> dict:
    from playwright.sync_api import sync_playwright

    errors: list[str] = []
    data: dict = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        data["v1"] = capture_v1(browser, errors)
        data["v2"] = capture_v2(browser, errors)
        if "--skip-v3" not in FLAGS:
            v3 = capture_v3(browser, errors)
            # v3 starts life as a copy of v2: identical numbers mean it has not been simplified yet.
            if v3 and (v3["words"], v3["controls"]) != (data["v2"]["words"], data["v2"]["controls"]):
                data["v3"] = v3
            elif v3:
                print("  v3 is still identical to v2 at round 1: treating v3 shots as pending")
                for name in V3_SHOTS:
                    (IMG / f"{name}.jpg").unlink(missing_ok=True)
        browser.close()
    data["pageErrors"] = errors
    data["strategies"] = run_strategies()
    DATA.write_text(json.dumps(data, indent=1), encoding="utf-8")
    for line in errors:
        print("page error:", line)
    return data




# ---------------------------------------------------------------- document

CSS = """
@page { size: Letter; margin: 0.5in 0.58in 0.7in; }
* { box-sizing: border-box; }
html { font-size: 9.7pt; }
body { margin: 0; font-family: Inter, "Segoe UI", system-ui, sans-serif; color: #17202e; line-height: 1.4; background: #fff; }
h1, h2, h3, h4 { font-family: "Exo 2", Inter, "Segoe UI", sans-serif; color: #0b1a33; margin: 0; line-height: 1.2; }
h1 { font-size: 21pt; font-weight: 800; margin-bottom: 4pt; padding-bottom: 6pt; border-bottom: 2.5pt solid #1f6feb; }
h2 { font-size: 12.5pt; font-weight: 700; margin: 11pt 0 4pt; break-after: avoid; }
h3 { font-size: 11pt; font-weight: 700; margin: 10pt 0 3pt; color: #14438f; break-after: avoid; }
h4 { font-size: 9.6pt; font-weight: 700; margin: 0 0 2pt; text-transform: uppercase; letter-spacing: .06em; color: #4a5b78; }
p { margin: 0 0 6pt; }
ul, ol { margin: 0 0 6pt; padding-left: 15pt; }
li { margin-bottom: 2.5pt; }
strong { color: #0b1a33; }
section { break-before: page; }
section.flow { break-before: auto; }
.lede { font-size: 10.6pt; color: #2b3a52; margin-bottom: 6pt; }
.kicker { font: 700 8.6pt "Exo 2", Inter, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #1f6feb; margin-bottom: 2pt; }
.muted { color: #5a6a85; }
.small { font-size: 9pt; }
table { width: 100%; border-collapse: collapse; margin: 4pt 0 9pt; font-size: 9.3pt; break-inside: avoid; }
th { text-align: left; font-weight: 700; color: #0b1a33; background: #eaf1fb; padding: 4.5pt 6pt; border: 0.6pt solid #c3d2ea; vertical-align: bottom; }
td { padding: 4.5pt 6pt; border: 0.6pt solid #d3dcea; vertical-align: top; }
td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
tr.good td { background: #eefaf2; }
.box { border: 0.8pt solid #c3d2ea; border-left: 3.5pt solid #1f6feb; background: #f5f8fd; border-radius: 4pt; padding: 7pt 10pt; margin: 6pt 0 9pt; break-inside: avoid; }
.box.warn { border-left-color: #d98a00; background: #fff9ec; border-color: #ecd9ab; }
.box.ok { border-left-color: #1a9c57; background: #f1faf5; border-color: #bfe3cf; }
.box p:last-child, .box ul:last-child { margin-bottom: 0; }
blockquote { margin: 3pt 0 6pt; padding: 5pt 9pt; border-left: 3pt solid #8aa6d6; background: #f3f6fb; font-size: 9.5pt; color: #1d2a40; break-inside: avoid; }
blockquote cite { display: block; font-style: normal; font-size: 8.2pt; color: #5a6a85; margin-top: 2pt; }
code { font-family: Consolas, "Cascadia Code", monospace; font-size: 8.8pt; background: #eef2f8; padding: 0 2.5pt; border-radius: 2pt; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; }
.cols3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 9pt; }
.card { border: 0.8pt solid #d3dcea; border-radius: 5pt; padding: 7pt 9pt; break-inside: avoid; }
.card h3 { margin-top: 0; }

/* cover */
.cover { break-before: auto; height: 9.7in; display: flex; flex-direction: column; justify-content: space-between; }
.cover-top { padding-top: 0.35in; }
.cover h1 { font-size: 33pt; border: 0; line-height: 1.05; margin: 6pt 0 10pt; }
.cover .sub { font-size: 13.5pt; color: #2b3a52; max-width: 5.6in; }
.cover img { width: 100%; border-radius: 6pt; border: 0.8pt solid #b9c6dc; display: block; }
.cover-strip { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8pt; margin-top: 0.3in; }
.cover-strip figure { margin: 0; }
.cover-strip figcaption { font-size: 8.6pt; color: #4a5b78; margin-top: 3pt; }
.cover-foot { font-size: 8.8pt; color: #5a6a85; border-top: 0.8pt solid #c3d2ea; padding-top: 6pt; }
.toc { columns: 2; column-gap: 20pt; font-size: 9.6pt; margin-top: 8pt; }
.toc div { break-inside: avoid; margin-bottom: 2pt; }
.toc b { color: #1f6feb; display: inline-block; width: 15pt; }

/* figures */
figure.shot { margin: 0; position: relative; break-inside: avoid; }
figure.shot .frame { position: relative; border-radius: 4pt; overflow: hidden; border: 0.8pt solid #9fb0cc; line-height: 0; background: #0b1326; }
figure.shot img { width: 100%; display: block; }
.pin { position: absolute; width: 15pt; height: 15pt; margin: -7.5pt 0 0 -7.5pt; border-radius: 50%; background: #ffd23f; color: #101828; border: 1.2pt solid #101828;
  font: 800 8.6pt/12.6pt Inter, sans-serif; text-align: center; box-shadow: 0 0 0 1.5pt rgba(255,255,255,.85); }
.pending { height: 2.3in; display: grid; place-items: center; text-align: center; border: 1.2pt dashed #9fb0cc; border-radius: 4pt; background: #f3f6fb; color: #4a5b78; font-size: 9.3pt; line-height: 1.4; padding: 10pt; }
.pending b { display: block; color: #0b1a33; font-size: 10.5pt; margin-bottom: 3pt; }
.vrow { display: grid; grid-template-columns: 4.1in 1fr; gap: 11pt; align-items: start; margin-bottom: 8pt; break-inside: avoid; }
.vrow .notes { font-size: 9.2pt; }
.vrow ol, .vrow ul { padding-left: 13pt; margin: 2pt 0 0; }
.tag { display: inline-block; font: 800 8.2pt "Exo 2", Inter, sans-serif; letter-spacing: .14em; padding: 1.5pt 7pt; border-radius: 3pt; color: #fff; background: #5a6a85; margin-bottom: 2pt; }
.tag.v2 { background: #6d4fd6; } .tag.v3 { background: #1a9c57; } .tag.v1 { background: #3b6fb5; }
.step { display: grid; grid-template-columns: 2.95in 1fr; gap: 11pt; align-items: start; margin-bottom: 7pt; break-inside: avoid; }
.step .n { font: 800 10pt "Exo 2", Inter, sans-serif; color: #1f6feb; }
.step h3 { margin: 0 0 2pt; }
.step p { font-size: 9.4pt; }
.round { border: 0.8pt solid #c3d2ea; border-radius: 5pt; margin: 7pt 0 10pt; }
.round > h3 { margin: 0; padding: 5pt 9pt; background: #eaf1fb; border-radius: 5pt 5pt 0 0; color: #0b1a33; }
.round .in { padding: 7pt 9pt 3pt; }
.round dl { margin: 0; display: grid; grid-template-columns: 1.25in 1fr; gap: 3pt 9pt; font-size: 9.4pt; }
.round dt { font-weight: 700; color: #4a5b78; }
.round dd { margin: 0; }
.bar { display: inline-block; height: 6pt; background: #1f6feb; border-radius: 3pt; vertical-align: middle; margin-right: 4pt; }
"""

LABEL = {"v1": "v1 · Keep Finance Online", "v2": "v2 · Contain the Breach", "v3": "v3 · simplified, with quick round"}


def esc(text: str) -> str:
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def has(name: str) -> bool:
    return (IMG / f"{name}.jpg").exists()


def figure(name: str, pins: list[tuple[float, float]] | None = None, pending: str = "") -> str:
    """A screenshot with numbered markers (positions in percent of the image). Text goes beside it, not on it."""
    if not has(name):
        note = pending or V3_SHOTS.get(name, "")
        return f"<div class='pending'><div><b>Screenshot pending</b>{esc(note)}<br><span class='small'>({name})</span></div></div>"
    marks = "".join(f"<span class='pin' style='left:{x}%;top:{y}%'>{i + 1}</span>" for i, (x, y) in enumerate(pins or []))
    return f"<figure class='shot'><div class='frame'><img src='img/{name}.jpg' alt=''>{marks}</div></figure>"


def vrow(version: str, name: str, pins: list[tuple[float, float]], notes: list[str], numbered: bool = True) -> str:
    kind = "ol" if numbered and has(name) and pins else "ul"
    items = "".join(f"<li>{n}</li>" for n in notes)
    if version == "v3" and not has(name):
        items = "<li class='muted' style='list-style:none;margin-left:-13pt'><em>Design intent, to be checked against the build:</em></li>" + items
    return f"<div class='vrow'>{figure(name, pins)}<div class='notes'><span class='tag {version}'>{LABEL[version]}</span><{kind}>{items}</{kind}></div></div>"


def step(n: int, title: str, name: str, text: str, pins: list[tuple[float, float]] | None = None) -> str:
    return f"<div class='step'>{figure(name, pins)}<div><div class='n'>Step {n}</div><h3>{title}</h3>{text}</div></div>"


def pct(value: float) -> str:
    return f"{round(value * 100)}%"


def strategy_rows(data: dict) -> str:
    runs = data["strategies"]["strategies"]
    rows = [
        ("reference", "The reference plan", "Inspect each new source, one scoped Gateway rule, a segment around Finance only with the supplier and clerk allowed, the relay route."),
        ("oneMistakeFixed", "One mistake, then fixed", "As above, but round 2 is launched once with no segment before the right segment is built."),
        ("patchCable", "The cheaper patch cable", "Rounds 1 and 2 right; in round 3 the patch cable is built and left in place."),
        ("gatewayVsKiosk", "Gateway rule against the kiosk", "Round 1 right; in round 2 a Gateway rule <code>DENY Front desk kiosk</code> and no segment; round 3 the relay route."),
        ("wideBoundary", "Boundary drawn too wide", "Round 1 right; in round 2 the segment is drawn around Finance + Office floor; round 3 the relay route."),
        ("sealedSegment", "Segment everything off", "Round 1 right; in round 2 a segment around Finance with nothing on the crossing list; round 3 the relay route."),
        ("allowAll", "Allow everything", "No action in any round: the legacy allow-all rule is left as it is."),
        ("blockAll", "Block everything", "<code>DENY Any source → Any service</code> at the Gateway in round 1, then nothing else."),
    ]
    out = []
    for key, title, what in rows:
        seeds = runs[key]
        r = seeds[0]
        totals = sorted({round(s["total"] * 100) for s in seeds})
        total = f"{totals[0]}%" if len(totals) == 1 else f"{totals[0]}–{totals[-1]}%"
        cls = " class='good'" if key == "reference" else ""
        out.append(
            f"<tr{cls}><td><strong>{title}</strong><br><span class='muted'>{what}</span></td>"
            f"<td class='num'>{pct(r['service'])}<br><span class='muted small'>{r['legit']}</span></td>"
            f"<td class='num'>{pct(r['security'])}<br><span class='muted small'>{r['stopped']}</span></td>"
            f"<td class='num'>{pct(r['efficiency'])}<br><span class='muted small'>{r['spent']} AP</span></td>"
            f"<td class='num'><strong>{total}</strong></td><td class='num'>{r['waves']}</td></tr>"
        )
    return "".join(out)


def load_rows(data: dict) -> str:
    out = []
    for version in ("v1", "v2", "v3"):
        m = data.get(version)
        if not m:
            out.append(f"<tr><td><strong>{LABEL[version]}</strong></td><td colspan='4' class='muted'>Not measured yet: v3 was still being built when this document was generated.</td></tr>")
            continue
        before = f"{m['walkthroughPages']} walkthrough page{'s' if m['walkthroughPages'] != 1 else ''}" if m["walkthroughPages"] else "one start screen, no paged walkthrough"
        if m.get("coachSteps"):
            before += f", then {m['coachSteps']} coach bubbles"
        width = max(4, round(m["words"] / 3))
        out.append(
            f"<tr><td><strong>{LABEL[version]}</strong></td><td>{before}</td>"
            f"<td class='num'><span class='bar' style='width:{width}pt'></span>{m['words']}</td><td class='num'>{m['controls']}</td><td class='num'>{m['enabled']}</td></tr>"
        )
    return "".join(out)


def build_html(data: dict) -> str:
    import datetime

    c = data["strategies"]["constants"]
    costs, rounds = c["COSTS"], c["rounds"]
    v1, v2, v3 = data.get("v1"), data.get("v2"), data.get("v3")
    v3_ready = bool(v3) and has("v3-01-start")
    today = datetime.date.today().strftime("%d %B %Y").lstrip("0")
    grants = " / ".join(str(r["apGrant"]) for r in rounds)
    v3_status = (
        "v3 was captured and measured for this document."
        if v3_ready
        else "v3 was still being built when this document was generated. Its screenshots are marked pending and its figures are not measured yet; what is written about v3 describes its design."
    )
    if v3_ready and v2:
        cut = round((1 - v3["words"] / v2["words"]) * 100)
        v3_words = f"At the start of round 1, v3 shows {v3['words']} words where v2 shows {v2['words']} ({cut}% fewer), and {v3['controls']} controls where v2 shows {v2['controls']}."
    else:
        v3_words = "The v3 figures will be filled in from the same measurement once v3 is captured."

    P = []  # page sections
    add = P.append

    # ---------------- cover
    add(f"""
<section class="cover">
  <div class="cover-top">
    <div class="kicker">Project Ares · Network Defense · design brief</div>
    <h1>Network Defense:<br>before and after</h1>
    <p class="sub">Three versions of one practice game. What it is, what people learn from it, what changed between versions and why, and the decision the team needs to make next.</p>
    <div class="cover-strip">
      <figure>{figure("v1-01-start")}<figcaption><strong>v1</strong> Keep Finance Online</figcaption></figure>
      <figure>{figure("v2-01-start")}<figcaption><strong>v2</strong> Contain the Breach</figcaption></figure>
      <figure>{figure("v3-01-start", pending="v3 start of round 1")}<figcaption><strong>v3</strong> Simplified, with a quick round</figcaption></figure>
    </div>
    <div class="toc">
      <div><b>1</b> Summary</div><div><b>2</b> What the game is</div><div><b>3</b> Before and after, screen by screen</div><div><b>4</b> How a round plays</div><div><b>5</b> What people learn</div>
      <div><b>6</b> Why it can't be gamed</div><div><b>7</b> What the platform receives</div><div><b>8</b> The feedback and the response</div><div><b>9</b> Formats and the decision</div><div><b>10</b> What is still open</div>
    </div>
  </div>
  <div class="cover-foot">Generated {today} from the game's source and from live playthroughs of {"each version" if v3_ready else "v1 and v2"} ({esc(BASE)}). All scenario content is fictional and draft, pending SME review. {v3_status}</div>
</section>""")

    # ---------------- 1 summary
    add(f"""
<section>
  <div class="kicker">Section 1</div><h1>Summary</h1>
  <p class="lede">Network Defense is a short strategy practice for beginner cybersecurity learners. The learner looks after a small company's network, decides which traffic the policy permits, and uses a few simple controls to stop what it forbids without stopping the work the business needs.</p>
  <p>Traffic is shown moving across a board. The learner spends a small budget of action points to inspect a source, write a rule, draw a boundary or add a route, then launches a wave and watches what happens. Every outcome is followed by a short explanation of why. There is no timer and no reflex element: the skill being practised is judgment.</p>
  <h2>The three versions</h2>
  <table>
    <tr><th style="width:17%"></th><th>v1 · Keep Finance Online</th><th>v2 · Contain the Breach</th><th>v3 · Simplified, with a quick round</th></tr>
    <tr><td><strong>Teaches</strong></td><td>Routes and dependencies; scoped access rules; backup routes keep the same policy.</td><td>Scoped rules; why a gateway rule cannot stop an inside threat; segmentation; recovering without bypassing a control.</td><td>The same as v2. The rules and scoring are unchanged.</td></tr>
    <tr><td><strong>Structure</strong></td><td>3 rounds, 2 reasoning checkpoints, a final challenge, a debrief with replays. About 5 minutes.</td><td>3 rounds, 2 reasoning checkpoints, a timeline debrief with a replay per wave. About 5 minutes.</td><td>The v2 scenario with less on screen, plus a quick round: one round on its own, about 90 seconds.</td></tr>
    <tr><td><strong>First move</strong></td><td>Five walkthrough pages, then four coach bubbles.</td><td>Five walkthrough pages; the board marks the problem; no coach bubbles.</td><td>One start screen; each round shows only the tools it needs.</td></tr>
    <tr><td><strong>Reading at round 1</strong></td><td class="num" style="text-align:left">{v1['words']} words, {v1['controls']} controls</td><td class="num" style="text-align:left">{v2['words']} words, {v2['controls']} controls</td><td>{f"{v3['words']} words, {v3['controls']} controls" if v3_ready else "Not measured yet"}</td></tr>
    <tr><td><strong>Status</strong></td><td>Live. Original.</td><td>Live, with upgraded visuals and a how-to-play video.</td><td>{"Built for this review." if v3_ready else "In build when this was generated."}</td></tr>
  </table>
  <h2>What changed and why, in three lines</h2>
  <ul>
    <li><strong>v1 to v2</strong> added the one objective v1 did not cover (segmentation), replaced coaching with a board that shows the problem, and made the debrief readable as a timeline.</li>
    <li><strong>The first review of v2</strong> said the basics work and the traffic view builds intuition, but the screen is busy for a mini game. That is correct: v2 added polish and removed nothing. It has more words on screen at round 1 than v1.</li>
    <li><strong>v3</strong> answers that directly. It shows only what each round needs, turns paragraphs into short chips with detail on demand, and adds a 90-second quick round for use as a break between lessons.</li>
  </ul>
  <div class="box warn">
    <h4>The decision the team needs to make</h4>
    <p><strong>What is this game for?</strong> A two-minute break between lessons, a practice activity inside a module, or a standalone or daily puzzle. The three need different amounts of reading, different lengths and different reasons to come back. v3 supports the first two from one engine. The third is a different product and is described, not built, in section 9.</p>
  </div>
</section>""")

    # ---------------- 2 what the game is
    counts = "; ".join(f"round {i + 1}: " + ", ".join(f"{n} from the {k}" for k, n in r["counts"].items()) for i, r in enumerate(rounds))
    add(f"""
<section>
  <div class="kicker">Section 2</div><h1>What the game is</h1>
  <div class="cols">
    <div>
      <h2 style="margin-top:6pt">The board</h2>
      <p>An isometric map of a small company network. Outside traffic arrives at the <strong>Internet</strong> node and must pass the <strong>Gateway</strong>. Inside are the services and devices. In v2 and v3 these are the Core Switch, the Office Floor (staff PCs and a front desk kiosk), Finance and a spare Backup Relay. Links between them are drawn as conduits, and each request is a token that travels along them.</p>
      <p>Tokens carry the learner's own judgment, by colour and by shape so colour is never the only signal: an amber diamond with a question mark means not yet reviewed, a cyan circle with a tick means the learner judged it to fit policy, and a red square with a cross means the learner judged it to break policy.</p>
      <h2>The loop</h2>
      <ol>
        <li><strong>Inspect</strong> a source. This costs action points and shows evidence: who it is, where it comes from, what it is asking for, and its pattern.</li>
        <li><strong>Judge</strong> it against the organization's policy: fits or breaks. This is free and can be changed.</li>
        <li><strong>Act</strong> with one of the round's tools: a Gateway rule, a segment, or a backup route.</li>
        <li><strong>Launch</strong> the wave and watch each request be delivered or stopped.</li>
        <li><strong>Read the result</strong>: what happened, counted per source, and why. After a setback the round can be adjusted and run again.</li>
      </ol>
    </div>
    <div>
      {figure("v2-01-start", [(18, 6), (36, 15), (37, 55), (25, 90), (86, 40)])}
      <ol class="small" style="margin-top:5pt">
        <li><strong>Top bar:</strong> the round and its objective, action points, and the three score components.</li>
        <li><strong>Next bar:</strong> one sentence saying what to do now.</li>
        <li><strong>Board:</strong> the network, with a marker on the problem.</li>
        <li><strong>Action cards:</strong> the tools and their costs, then Launch wave.</li>
        <li><strong>Side panel:</strong> the objective, this round's traffic, the Gateway rules and the policy.</li>
      </ol>
    </div>
  </div>
  <h2>Why evidence never gives a verdict</h2>
  <p>Inspecting a source shows facts, such as “The kiosk has no task that involves Finance”. It never says “malicious” or “safe”. The learner has to compare the facts with the four-line policy and decide. The skill that transfers is reading evidence against a policy, not recognising a label the game has already applied. The judgment is recorded as learning evidence, apart from the score.</p>
  <h2>Action points</h2>
  <p>Each round grants a budget ({grants} in v2). Inspecting costs {costs['inspect']}, a Gateway rule {costs['rule']}, a segment {costs['segment']}, a backup route 60 or 40, and changing a decision {costs['revise']}. The budget covers the right plan and one mistake. It is there to make each choice deliberate, not to create scarcity.</p>
  <h2>Length, place in a course, and what is sent to the platform</h2>
  <p>The full scenario is three rounds and takes about five minutes including the debrief. It is a static web page, designed to sit inside a course module as the practice after the readings. As the learner plays it reports to the course shell: the start of a run, each meaningful action, and a completion record (section 7). That contract is a proposal, not yet agreed with the platform team.</p>
</section>""")

    # ---------------- 3 before and after
    add(f"""
<section>
  <div class="kicker">Section 3</div><h1>Before and after, screen by screen</h1>
  <p class="lede">The same five moments in each version: the start of round 1, a rule being written, a wave in progress, a result, and the debrief. Numbers on an image match the numbered notes beside it.</p>
  <h2>Moment 1 · The start of round 1</h2>
  <p>This is the screen the review was about. It is the first thing a learner has to read and place before acting.</p>
  {vrow("v1", "v1-01-start", [(40, 42), (30, 16), (48, 68), (86, 30)], [
      "A coach bubble points at Finance. Four of these lead the learner through round 1, after a five-page walkthrough.",
      "The Next bar gives the instruction in words: press Add route, then pick a lettered connection.",
      "Round 1 is about connectivity: Finance is not connected yet.",
      "The side panel lists the traffic, the Gateway rules and all four policy lines from the first second.",
  ])}
  {vrow("v2", "v2-01-start", [(13, 57), (3, 80), (45, 82), (86, 62)], [
      "No coach bubbles. A marker on the board says what is wrong: “Legacy rule allows everything”.",
      "The useful action card is ringed.",
      "Two of the four action cards are locked and say when they unlock. They still take up space and attention.",
      "The side panel is as long as in v1. Nothing was removed.",
  ])}
  {vrow("v3", "v3-01-start", [], [
      "Only the tools round 1 needs: Inspect and Gateway rule. Segment and Backup route appear when they unlock.",
      "Only the policy lines that apply to this round's traffic (two in round 1), with the full policy one click away.",
      "One top bar in place of four tiles, with a single score figure, and a legend that lists only the symbols currently on the board.",
  ], numbered=False)}
</section>
<section>
  <h2 style="margin-top:0">Moment 2 · Writing a Gateway rule</h2>
  <p>The first real decision in every version: stop the outside host without stopping the supplier.</p>
  {vrow("v1", "v1-02-rule", [(77, 35), (97, 52), (77, 76)], [
      "A rule has an action, a source, a destination and a service.",
      "The correct rule is scoped on all three: the unrecognized host, to Finance, on the admin service.",
      "The panel previews what the Gateway would do with each kind of traffic once the rule is added: allowed or denied.",
  ])}
  {vrow("v2", "v2-02-rule", [(97, 22), (97, 42), (97, 64)], [
      "A short reminder of how the Gateway decides: DENY rules first, then ALLOW rules, anything unmatched is denied.",
      "Two fields instead of three. Finance is the only destination in this scenario, so the destination field was removed.",
      "“Matches at the Gateway” lists which of this round's traffic the draft rule would catch. It describes; it does not say whether that is good.",
  ])}
  {vrow("v3", "v3-02-rule", [], [
      "The same rule builder and the same correct rule. The panel text around it is shorter.",
      "Evidence for each source is shown as four short chips (who, from, wants, pattern), with the full sentences behind “More detail”.",
  ], numbered=False)}
</section>
<section>
  <h2 style="margin-top:0">Moment 3 · A wave in progress</h2>
  <p>The part reviewers consistently like: seeing traffic move and be stopped is what builds intuition for larger rule sets later.</p>
  {vrow("v1", "v1-03-wave", [(14, 82), (40, 15)], [
      "Requests travel from the Internet through the Gateway. Denied requests stop at the Gateway.",
      "The Next bar names the state: wave in progress, with Pause available.",
  ])}
  {vrow("v2", "v2-03-wave", [(13, 50), (45, 72)], [
      "A denied request gets a shield flash where it is stopped; a delivered one gets a green pulse; a prohibited one that lands gets a red flash and a short shake.",
      "The board is larger and the links glow in the direction traffic flows. In round 2 the segment appears as a fence with a gate on each link that crosses it.",
  ])}
  {vrow("v3", "v3-03-wave", [], [
      "The same board and the same effects as v2. This is the part the review liked, so it is unchanged.",
      "What surrounds the board is the reduced v3 interface: fewer tiles, fewer cards, a shorter panel.",
  ], numbered=False)}
</section>
<section>
  <h2 style="margin-top:0">Moment 4 · The result</h2>
  <p>Every wave ends by saying what happened and why. This is where the teaching happens, and also where a lot of the reading is.</p>
  {vrow("v1", "v1-04-result", [(17, 32), (17, 50)], [
      "A headline, a success or setback tag, and the explanation in a sentence.",
      "A table of each source: delivered, denied at the Gateway, failed or lost.",
  ])}
  {vrow("v2", "v2-04-result", [(12, 36), (12, 56)], [
      "The same structure, with one bullet per thing that happened and the reason for it.",
      "The table gains a column, “stopped at segment”, because there are now two places traffic can be checked.",
  ])}
  {vrow("v3", "v3-04-result", [], [
      "A headline and one line of why.",
      "The per-source counts as a compact row of icons. The full bullets and the table sit behind a “Details” control for anyone who wants them.",
  ], numbered=False)}
</section>
<section>
  <h2 style="margin-top:0">Moment 5 · The debrief</h2>
  <p>The debrief is what an instructor and a learner would look at together afterwards.</p>
  {vrow("v1", "v1-05-debrief", [(10, 26), (10, 62)], [
      "Four score tiles and a row of badges.",
      "A “decision replay” of up to three decisions, each in a four-row table: your choice, observed result, why, mission connection.",
  ])}
  {vrow("v2", "v2-06-debrief-replay" if has("v2-06-debrief-replay") else "v2-05-debrief", [(28, 62), (62, 12), (82, 11)], [
      "A small board replays any wave exactly as it ran.",
      "One card per round, read as a timeline: what you did, what happened, and, if the first try failed, what would have worked.",
      "A Replay button per wave, so a failed wave and its fix can be compared.",
  ])}
  {vrow("v3", "v3-05-debrief", [], [
      "The v2 debrief, unchanged, after the full scenario.",
      "A quick round has no debrief. It ends on its result dialog, with the score, one line to take away, and a choice to play another or go on to the full scenario.",
  ], numbered=False)}
</section>""")

    # ---------------- 4 how a round plays
    add(f"""
<section>
  <div class="kicker">Section 4</div><h1>How a round plays</h1>
  <p class="lede">Round 2 of “Contain the Breach”, the segmentation round, played the way a beginner often plays it: with the wrong tool first. The screens are from a real run of v2.</p>
  {step(1, "The board shows the problem", "v2-r2-01-problem", "<p>Overnight, the front desk kiosk on the office floor started sending requests to Finance. A marker sits on Finance: “Reachable from the whole office floor”. The Segment card is new this round. The Gateway rule from round 1 is still in place.</p>", [(51, 64)])}
  {step(2, "Inspect the kiosk and judge it", "v2-r2-02-inspect-kiosk", "<p>The evidence: it is the visitor sign-in screen, it has no task that involves Finance, it began probing Finance hosts at 02:14 after an unknown USB device was plugged in, and its path is Office Floor, Core Switch, Finance. “It does not pass the Gateway.” The learner marks it as breaking policy. The game still has not said what to do.</p>", [(86, 30)])}
  {step(3, "The tempting wrong tool", "v2-r2-03-gateway-rule", "<p>A Gateway rule stopped the last intruder, so many learners reach for it again. The game lets them. The rule builder even accepts the kiosk as a source. The one hint is factual: under “Matches at the Gateway” it reads “None of the traffic that passes the Gateway this round.”</p>", [(87, 62)])}
  {step(4, "The breach", "v2-r2-04-breach", "<p>The wave runs. The supplier and the clerk are delivered. So is the kiosk: its requests go from the office floor through the Core Switch to Finance and never touch the Gateway. Finance flashes red and is labelled “Unauthorized access”.</p>", [(57, 55)])}
</section>
<section>
  {step(5, "The explanation", "v2-r2-05-explained", "<p>The result names the mistake in the learner's own terms: the Gateway rule fits the kiosk on paper, but the kiosk never crosses the Gateway, so the rule never saw its traffic. The round can be adjusted and run again, with 30 action points to repair. The wave that got through still counts in the score.</p>", [(50, 30)])}
  {step(6, "Draw the segment", "v2-r2-06-segment-plan", "<p>The Segment action asks two things. Where is the boundary: around Finance only, or around Finance and the office floor? And what may cross it? The learner ticks the supplier and the Finance clerk. Hovering a boundary previews its fence on the board before any points are spent.</p>", [(86, 36), (86, 62)])}
  {step(7, "Contained", "v2-r2-07-contained", "<p>The fence is up, with a gate on the link that crosses it. The kiosk is stopped at the gate, five times. Approved requests pass. The result reads “Breach contained”.</p>", [(41, 52)])}
  {step(8, "The reasoning checkpoint", "v2-r2-09-checkpoint", "<p>One question follows, with shuffled options: “Why couldn't a Gateway rule stop the kiosk?” The answer is recorded as learning evidence and does not change the score. Each option has its own feedback, so a wrong answer still teaches.</p>", [(45, 30)])}
</section>""")

    # ---------------- 5 what people learn
    add(f"""
<section>
  <div class="kicker">Section 5</div><h1>What people learn</h1>
  <p class="lede">Each round is built around one idea, one thing a beginner tends to assume, and one mistake the game allows so that it can explain it. The quoted text is what the game shows, copied from the source. The objectives are proposed and have not been confirmed by SMEs.</p>
  <h2>Learning objectives, by version</h2>
  <table>
    <tr><th style="width:44%">By the end, a learner should be able to…</th><th>v1</th><th>v2 and v3</th></tr>
    <tr><td>Explain how routes and dependencies affect whether a service is available.</td><td>Round 1</td><td>Not covered. Dropped to make room for segmentation.</td></tr>
    <tr><td>Use evidence to tell permitted activity from prohibited activity.</td><td>Round 2</td><td>Every round: inspect, then judge against the policy.</td></tr>
    <tr><td>Choose a scoped access restriction instead of blocking a whole service.</td><td>Round 2, checkpoint 1, final challenge</td><td>Round 1</td></tr>
    <tr><td>Explain that a control only acts on traffic that passes through it.</td><td>Not covered</td><td>Round 2, checkpoint 1</td></tr>
    <tr><td>Explain the purpose of segmentation, and place a boundary so the asset and the threat are on different sides.</td><td>Listed as “not covered yet”</td><td>Round 2; checkpoint 2, asked after round 3</td></tr>
    <tr><td>Recognise that restoring connectivity does not establish trust, and keep a control in the path when recovering.</td><td>Round 3, checkpoint 2</td><td>Round 3</td></tr>
  </table>

  <h2>v2 and v3, round by round</h2>
  <div class="round"><h3>Round 1 · Scope the rule</h3><div class="in"><dl>
    <dt>The idea</dt><dd>A restriction should be as narrow as the thing the policy forbids. The supplier and the intruder both come from outside and both want Finance; what differs is who they are and which service they ask for.</dd>
    <dt>What a beginner assumes</dt><dd>Outside traffic is risky, so blocking more is safer. Or: adding an ALLOW rule for the good traffic is enough.</dd>
    <dt>The mistake the game allows</dt><dd>Doing nothing; an ALLOW-only rule; a DENY that does not match; <code>DENY Any source → Any service</code>; removing the legacy rule and allowing nothing.</dd>
    <dt>What the game says</dt><dd>
      <blockquote>“DENY Any source → Any service blocked all outside access, including Northwind Supply's approved requests (5 times). Narrow the rule to the access the policy forbids.”</blockquote>
      <blockquote>“The unrecognized host reached Finance's [admin console] N times. An ALLOW rule doesn't stop anything while the legacy allow-all rule is in place: a request only needs one ALLOW to match.”</blockquote></dd>
    <dt>Reference answer</dt><dd>One narrow rule at the Gateway: DENY the unrecognized host (or any source) on the admin console.</dd>
  </dl></div></div>
</section>
<section>
  <div class="round" style="margin-top:0"><h3>Round 2 · Segment</h3><div class="in"><dl>
    <dt>The idea</dt><dd>A control only acts on traffic that passes through it. A threat that starts inside never meets the perimeter, so the network needs a boundary inside it, around the thing to protect, with a short list of what may cross.</dd>
    <dt>What a beginner assumes</dt><dd>The firewall protects the network. Inside is trusted. A stricter rule would have worked.</dd>
    <dt>The mistake the game allows</dt><dd>No segment; a Gateway rule naming the kiosk; a boundary around Finance and the office floor together; ticking the kiosk to cross; leaving the clerk or the supplier off the list.</dd>
    <dt>What the game says</dt><dd>
      <blockquote>“Your Gateway rule (DENY Front desk kiosk → Any service) fits the kiosk on paper, but the kiosk never crosses the Gateway, so the rule never saw its traffic. Gateway rules act only on requests that enter from outside.”</blockquote>
      <blockquote>“A segment only controls what crosses its edge. Your boundary has the office floor inside it with Finance, so the kiosk was never checked.”</blockquote>
      <blockquote>“Finance clerk PC's approved requests were stopped at the segment gate 4 times: Finance clerk PC is not on the crossing list. Segmenting everything off stops approved work as well as the attack.”</blockquote></dd>
    <dt>Checkpoint</dt><dd><strong>“Why couldn't a Gateway rule stop the kiosk?”</strong>
      <ul>
        <li><em>Correct:</em> “The kiosk's traffic starts inside the network and never crosses the Gateway.” Feedback: “A control only acts on traffic that passes through it. The Gateway sits between outside and inside, and the kiosk was already inside.”</li>
        <li>“The rule wasn't strict enough. A DENY for every source would have worked.” Feedback: “Even DENY Any at the Gateway never sees the kiosk… It would only stop the supplier.”</li>
        <li>“Devices on the office floor are trusted, so rules don't apply to them.” Feedback: “Nothing made the kiosk trusted. It simply had an open path. Being inside is a location, not permission.”</li>
      </ul></dd>
  </dl></div></div>
  <div class="round"><h3>Round 3 · Recover safely</h3><div class="in"><dl>
    <dt>The idea</dt><dd>Availability and control are separate questions. When a link fails, the quickest fix can go around a control that was put there for a reason.</dd>
    <dt>What a beginner assumes</dt><dd>Any route that brings the service back is a good route, and the cheaper one is the better one.</dd>
    <dt>The mistake the game allows</dt><dd>No route at all; the patch cable, which costs 40 instead of 60 and is described, truthfully, as “cheaper and quicker to fit”.</dd>
    <dt>What the game says</dt><dd>
      <blockquote>“The patch cable enters Finance without passing a segment gate, so traffic from the office floor walked around your boundary.”</blockquote>
      <blockquote>“The relay route enters Finance at a segment gate, so the same crossing list applied on the new path. Availability came back without opening a way around the boundary.”</blockquote></dd>
    <dt>Checkpoint</dt><dd><strong>“What is a segment for?”</strong> <em>Correct:</em> “Limiting what a device inside the network can reach, so only what is needed crosses the boundary.” The three distractors are the common wrong pictures: it makes traffic faster, it replaces the Gateway, it marks the traffic inside as trusted. Each has its own feedback.</dd>
  </dl></div></div>
</section>
<section>
  <h2 style="margin-top:0">v1, round by round</h2>
  <div class="round"><h3>Round 1 · Establish service</h3><div class="in"><dl>
    <dt>The idea</dt><dd>Services depend on other services. Finance needs the database on the Core server, over internal links.</dd>
    <dt>The mistake the game allows</dt><dd>Connecting Finance straight to the Gateway, the shortest path from the internet.</dd>
    <dt>What the game says</dt><dd><blockquote>“You connected Finance straight to the Gateway. Invoices reached Finance, but Finance couldn't reach its database on the Core server, so each one failed. Services depend on other services — a path from the internet isn't enough.”</blockquote></dd>
  </dl></div></div>
  <div class="round"><h3>Round 2 · Review activity</h3><div class="in"><dl>
    <dt>The idea</dt><dd>Policy, not suspicion of all outsiders, decides what is allowed. The rule should be as narrow as the violation.</dd>
    <dt>The mistake the game allows</dt><dd>No rule; an ALLOW-only rule; DENY Any to Any; DENY Any to Finance; removing allow-all without replacing it.</dd>
    <dt>What the game says</dt><dd><blockquote>“You blocked all external access… Unauthorized requests stopped, but Northwind Supply also failed. A scoped rule would preserve the required service while denying the prohibited access.”</blockquote></dd>
    <dt>Checkpoint</dt><dd>“Why should Northwind Supply keep reaching Finance while the unrecognized host is denied?” Correct: the supplier matches the approved dependency and the restriction targets only the prohibited access.</dd>
  </dl></div></div>
  <div class="round"><h3>Round 3 · Recover safely</h3><div class="in"><dl>
    <dt>The idea</dt><dd>A backup route restores connectivity but still needs the same policy.</dd>
    <dt>What the game says</dt><dd><blockquote>“The backup route restored Finance, and the unrecognized host was still denied on the new path — the gateway's rules apply to every route.”</blockquote></dd>
    <dt>Then</dt><dd>A final challenge with no hints: a fresh situation (an approved contractor and an unknown address trying the HR admin console) and four candidate rules to choose from.</dd>
  </dl></div></div>
</section>
<section>
  <div class="box" style="margin-top:0">
    <h4>What v2 changed in round 3, and why it matters</h4>
    <p>In v1 every route passes the one Gateway, so a backup route cannot weaken anything: the lesson is stated but the learner cannot get it wrong. In v2 the cheaper route really does go around the segment, so the learner can make the mistake and see its cost.</p>
  </div>
  <h2>What the model simplifies, and what SMEs still need to confirm</h2>
  <ul>
    <li><strong>Rule evaluation:</strong> any matching DENY denies, otherwise any matching ALLOW allows, otherwise deny. Real firewalls usually use ordered first-match. This was chosen for beginners.</li>
    <li><strong>One gateway:</strong> all outside traffic enters through one point, and the Gateway sees only traffic that enters from outside.</li>
    <li><strong>A segment</strong> is one boundary with one allow list of whole flows (a source and its service), not ports or addresses. This stands in for a VLAN with an ACL, or an internal firewall.</li>
    <li><strong>The patch cable</strong> stands in for real-world shortcuts: an unmanaged switch, a second network card, a flat VLAN.</li>
    <li><strong>The compromised kiosk</strong> is never called malware. The evidence says what it did and when.</li>
    <li><strong>The objectives themselves</strong>, the policy wording, every evidence line, every explanation and both checkpoints are listed for review in <code>docs/SME_REVIEW_V2.md</code>. None has been signed off.</li>
  </ul>
</section>""")

    # ---------------- 6 can't be gamed
    add(f"""
<section>
  <div class="kicker">Section 6</div><h1>Why it can't be gamed</h1>
  <p class="lede">A practice game is only useful if the easy strategies lose. Each row below was run through the v2 simulation on eight different seeds for this document. The reference plan scores 100%. Nothing else does.</p>
  <table>
    <tr><th>Strategy</th><th class="num">Service<br><span class="small muted">approved delivered</span></th><th class="num">Security<br><span class="small muted">prohibited kept out</span></th><th class="num">Efficiency<br><span class="small muted">points spent</span></th><th class="num">Score</th><th class="num">Waves</th></tr>
    {strategy_rows(data)}
  </table>
  <p class="small muted">Scores are the same on all eight seeds unless a range is shown. Counts are for the first seed. A strategy that never fixes a failing round replays it up to {c['MAX_ATTEMPTS']} times, and every one of those waves counts. Source: <code>sim/scoring.ts</code>, run by <code>tools/make_nd_brief.py</code>; the same behaviours are asserted in <code>tests/network-defense-v2.test.ts</code>.</p>
  <h2>How the score is built</h2>
  <div class="cols3">
    <div class="card"><h3>Service · 40%</h3><p class="small">Approved requests delivered, out of approved requests resolved. Blocking the supplier or the clerk costs here.</p></div>
    <div class="card"><h3>Security · 40%</h3><p class="small">Prohibited requests kept out of Finance, out of prohibited requests resolved. A request lost because no route exists also counts as kept out.</p></div>
    <div class="card"><h3>Efficiency · 20%</h3><p class="small">Full marks at or under the lean plan of {c['IDEAL_SPEND']} action points; it falls as spending rises above that.</p></div>
  </div>
  <h2>Three rules that close the loopholes</h2>
  <ul>
    <li><strong>Every wave counts.</strong> A prohibited request that got through before a retry still got through. In v1 only the last attempt of each round counted, so trial and error could end on a perfect score. In v2 the “one mistake, then fixed” row shows the cost of a single failed wave.</li>
    <li><strong>A round only passes when both sides are right:</strong> no prohibited request delivered, and at least {round(c['MIN_LEGIT_RATIO'] * 100)}% of approved requests delivered. Stopping the attack by stopping the business is a setback, with its own explanation.</li>
    <li><strong>Learning evidence is separate.</strong> The fits-or-breaks judgments and the two checkpoint answers are recorded but never added to the score, so a learner cannot raise the score by guessing at questions, and an instructor can see reasoning apart from outcome.</li>
  </ul>
  <div class="box warn">
    <h4>One weakness to know about</h4>
    <p>Efficiency does not punish doing nothing: a player who spends no points keeps the full 20%. That is why “allow everything” and “block everything” still land in the mid-50s. They cannot reach a good result, but the floor is higher than it looks. If the team wants low scores to read as low, efficiency should only be awarded when a round is passed.</p>
  </div>
</section>""")

    # ---------------- 7 platform
    add(f"""
<section>
  <div class="kicker">Section 7</div><h1>What the platform receives</h1>
  <p class="lede">The game is a static page. When it is embedded in a course page it reports to the course shell with browser messages. When it is opened on its own it keeps the last result in the browser instead.</p>
  <table>
    <tr><th style="width:27%">Message</th><th style="width:25%">When</th><th>What it carries</th></tr>
    <tr><td><code>ares:practice:started</code></td><td>A run starts, including replays</td><td>The seed. With the recorded actions, the seed reproduces the run exactly.</td></tr>
    <tr><td><code>ares:practice:statement</code></td><td>Each meaningful action</td><td>A time, a verb, an object and a result. Verbs: started, inspected, assessed, configured, launched, answered, completed, retried.</td></tr>
    <tr><td><code>ares:practice:completed</code></td><td>The debrief is reached</td><td>The completion record below.</td></tr>
    <tr><td><code>ares:practice:navigate</code></td><td>The learner chooses “Review study material” or “Continue to mission”</td><td>Which of the two.</td></tr>
  </table>
  <h2>The completion record, in plain words</h2>
  <div class="cols">
    <div>
      <ul>
        <li><strong>Which activity and version:</strong> <code>ares-network-defense/contain-the-breach/v0.2</code> (v1 is <code>…/keep-finance-online/v0.1</code>; v3 is <code>…/contain-the-breach/v0.3</code>).</li>
        <li><strong>When it finished and how long it took.</strong></li>
        <li><strong>Game performance:</strong> service, security, efficiency and the total, with the raw counts behind them and the action points spent.</li>
        <li><strong>Setbacks:</strong> how many waves failed.</li>
      </ul>
    </div>
    <div>
      <ul>
        <li><strong>Learning evidence, kept apart from the score:</strong> for each reasoning checkpoint, the option chosen and whether it was correct; for each inspected source, what the learner judged it to be and whether the policy agrees.</li>
        <li><strong>Key decisions in words</strong>, for example “Added Gateway rule: DENY Unrecognized host → Admin console”.</li>
      </ul>
    </div>
  </div>
  <h2>What an instructor could see from this</h2>
  <ul>
    <li>Whether a learner reached for a Gateway rule against the inside threat before finding the segment, and whether they then answered the checkpoint correctly. Those are different things: one is the mistake, the other is whether the explanation landed.</li>
    <li>Whether a learner judged the clerk's traffic as a violation because it was internal and unfamiliar, which is the “inside is suspicious” version of the same misunderstanding.</li>
    <li>Whether a good score was reached first time or after setbacks.</li>
  </ul>
  <div class="box">
    <h4>Status of the contract</h4>
    <p>This is a proposal, described in <code>docs/INTEGRATION.md</code>. It has not been agreed with the platform team. Open points include whether the course context should come from the shell, whether statements should map to xAPI, pinning the message target to the Ares origin (it is currently open), and whether replays are separate attempts. Completion means the debrief was reached; mastery is not derived from the score.</p>
  </div>
</section>""")

    # ---------------- 8 feedback
    add(f"""
<section>
  <div class="kicker">Section 8</div><h1>The feedback and the response</h1>
  <p class="lede">A colleague played Network Defense v2 three ways: with the right answer, letting everything in, and blocking everything. Their notes, paraphrased, and what was done about them.</p>
  <div class="cols">
    <div class="box ok" style="margin:0">
      <h4>What they liked</h4>
      <ul>
        <li>The basic elements are there.</li>
        <li>Seeing the traffic and handling it with simple rules could help people build intuition for more complicated rule sets later.</li>
        <li>It feels a little like a tower defence game in which the tower upgrades are edits to rules.</li>
      </ul>
    </div>
    <div class="box warn" style="margin:0">
      <h4>What they questioned</h4>
      <ul>
        <li>What is the overall vision for these games?</li>
        <li>The interface may be busy for a mini game. Someone switching over from heavy learning has a lot to read and place.</li>
        <li>They would prefer something that starts simpler and builds up, unless it is meant to be standalone or a daily puzzle, which would be different.</li>
      </ul>
    </div>
  </div>
  <h2>Where v2 fell short</h2>
  <p>The criticism is fair, and it lands on something v2 made slightly worse. The brief for v2 asked for a clearer first action. That was solved by adding a signpost (the marker on the board) and not by reducing what is on screen. Before a learner can make the one decision round 1 asks for, v2 shows them:</p>
  <ul>
    <li>a five-page walkthrough before play;</li>
    <li>four top-bar tiles, a Next bar, a four-item legend and a status line;</li>
    <li>four action cards, two of them locked;</li>
    <li>a side panel with the objective, the traffic list, the Gateway rules and a four-point policy.</li>
  </ul>
  <h2>Reading load at the start of round 1, measured</h2>
  <table>
    <tr><th>Version</th><th>Before play</th><th class="num">Words on screen</th><th class="num">Controls shown</th><th class="num">Controls enabled</th></tr>
    {load_rows(data)}
  </table>
  <p class="small muted">Counted in the live page after any walkthrough is dismissed: the words in the game area, and the buttons and form fields visible in it. v1's first screen includes one coach bubble. {v3_words}</p>
  <h2>What v3 changes</h2>
  <table>
    <tr><th style="width:26%">Change</th><th>What it means on screen</th></tr>
    <tr><td><strong>Show only what the round needs</strong></td><td>Round 1 has two tools, Inspect and Gateway rule. Segment and Backup route appear when they unlock, with a short “new tool” moment. The legend lists only symbols on the board. The policy shows only the lines that apply to the sources in play (two in round 1), with the rest one click away. One top bar replaces the four tiles, with a single score figure and the three sub-scores on hover, focus or tap.</td></tr>
    <tr><td><strong>Chips instead of paragraphs</strong></td><td>Evidence is four short chips (who, from, wants, pattern). The full sentences are behind “More detail”. Every instruction in the Next bar is 12 words or fewer.</td></tr>
    <tr><td><strong>A shorter result</strong></td><td>A headline and one line of why, with the counts as a compact row. The detailed bullets and the table sit behind “Details”.</td></tr>
    <tr><td><strong>One start screen</strong></td><td>A start page with two choices (quick round or full scenario), then one short dialog with a Start button, in place of the five-page walkthrough. “How to play” is three pages and stays available from the help button.</td></tr>
    <tr><td><strong>A quick round</strong></td><td>One round of the scenario on its own, with the network already in the state the earlier rounds would have left it in. About 90 seconds, at most two waves (one retry), three sentences of brief, one line to take away, and no reasoning checkpoint. The start page offers today's round, which rotates through the three by date so everyone gets the same one, and also lets the player pick any of the three.</td></tr>
  </table>
  <div class="cover-strip" style="margin:10pt 0 4pt">
    <figure>{figure("v3-00-start-screen", pending="v3 start page")}<figcaption><strong>Start page.</strong> Two ways in: today's quick round, or the full scenario.</figcaption></figure>
    <figure>{figure("v3-06-quick-round", pending="v3 quick-round brief")}<figcaption><strong>Quick round, before.</strong> Three sentences, and what is already in place.</figcaption></figure>
    <figure>{figure("v3-07-quick-result", pending="v3 quick-round result")}<figcaption><strong>Quick round, after.</strong> The score, one line of why, and one idea to take away.</figcaption></figure>
  </div>
  <p>In the full scenario the rules, the scoring, the explanations and the checkpoints are the same as v2. v3 changes how much is shown at once, not what is taught.</p>
  <p><strong>What did not improve:</strong> the number of things that can be clicked. The count is about the same in v3 as in v2, because the six buildings on the board are clickable in both, and v3 traded two locked action cards for a score button and a help icon. The reduction is in reading, not in controls.</p>
</section>""")

    # ---------------- 9 formats
    add(f"""
<section>
  <div class="kicker">Section 9</div><h1>Formats and the decision</h1>
  <p class="lede">The reviewer's first question was about the vision. There are three honest answers, and they lead to different designs.</p>
  <table>
    <tr><th style="width:19%">Format</th><th>What the learner needs</th><th>What it needs from the game</th><th style="width:25%">Where the build is</th></tr>
    <tr><td><strong>A break between lessons</strong><br><span class="muted">about 2 minutes</span></td><td>To switch off heavy reading and still reinforce one idea. Almost nothing to read. One decision, one consequence.</td><td>One board, one problem, one tool. No walkthrough. A result that fits in a sentence.</td><td><strong>v3 quick round.</strong> Three puzzles, one per round of the scenario.</td></tr>
    <tr><td><strong>A practice activity inside a module</strong><br><span class="muted">about 5 minutes</span></td><td>To apply what the module just taught, make mistakes safely, and leave evidence an instructor can use.</td><td>A scenario that builds across rounds, explanations for each mistake, checkpoints, a debrief, and reporting to the platform.</td><td><strong>v2 and the v3 full scenario.</strong> v3 is the same content with less on screen.</td></tr>
    <tr><td><strong>Standalone or daily</strong><br><span class="muted">a habit</span></td><td>A reason to come back: something new each day, a streak, a sense of getting better.</td><td>A large supply of puzzles or a generator that makes fair ones, difficulty that rises, progress kept between visits, and probably a simpler score.</td><td><strong>A start only.</strong> See below.</td></tr>
  </table>
  <h2>What “one puzzle per day” means today, and what a real daily game would need</h2>
  <p>v3 picks one of its three quick rounds for each date, so everyone who opens it that day gets the same puzzle. That is enough to try the idea with a team. It is not a daily game: there are three puzzles and two scenario variations, so a regular player has seen everything within a week. A real one would need:</p>
  <ul>
    <li><strong>Many more situations</strong>, authored or generated: different networks, different insiders, different failures. Generated puzzles need a checker that proves each one has a correct answer and that the lazy answers fail, which the deterministic simulation makes possible.</li>
    <li><strong>SME review at scale.</strong> Every new situation is new teaching content.</li>
    <li><strong>Progress between visits</strong>, which today's static page does not keep beyond the last result.</li>
  </ul>
  <h2>What was deliberately not done</h2>
  <div class="cols">
    <div class="card"><h3>Live tower defence</h3><p class="small">Continuous waves with rules edited while traffic flows would lean into what the reviewer enjoyed. It would also change what is taught: reaction under time pressure competes with reading evidence against a policy, and the current game pauses precisely so that the learner thinks first. It needs a product decision and a second SME review, so it was left out.</p></div>
    <div class="card"><h3>A large puzzle library</h3><p class="small">For the reasons above. It is the right investment only if the team chooses the standalone or daily format.</p></div>
  </div>
  <div class="box warn">
    <h4>Recommendation</h4>
    <p>Treat the game as two entry points on one engine: the <strong>quick round</strong> as the break between lessons, and the <strong>full scenario</strong> as the module activity. Playtest both with learners before investing in a daily format. The question to settle with Brad is which of the three this is meant to be, because that decides how much more simplification is worth doing.</p>
  </div>
</section>""")

    # ---------------- 10 open
    add(f"""
<section>
  <div class="kicker">Section 10</div><h1>What is still open</h1>
  <div class="cols">
    <div>
      <h2 style="margin-top:6pt">Content</h2>
      <ul>
        <li><strong>SME review has not happened.</strong> The objectives, the policy, every evidence line, every explanation and both checkpoints are draft. The review sheets are <code>docs/SME_REVIEW.md</code> (v1) and <code>docs/SME_REVIEW_V2.md</code> (v2).</li>
        <li><strong>Model simplifications</strong> listed in section 5 need an explicit yes or no, in particular the segment as a single allow list and the patch cable as a stand-in for a bypass.</li>
        <li><strong>Placeholders:</strong> the v2 intro screen and mission screen are placeholder text and must be rewritten against the real module. v1's course and mission text is also placeholder.</li>
        <li><strong>The quick-round briefs and takeaways</strong> in v3 are new text and need the same review.</li>
      </ul>
      <h2>Platform</h2>
      <ul>
        <li>The integration contract is a proposal (section 7).</li>
        <li>No how-to-play video exists for v3.</li>
      </ul>
    </div>
    <div>
      <h2 style="margin-top:6pt">Playtest questions</h2>
      <ul>
        <li>Does a new learner find the first action in round 1 without help? This was the open acceptance criterion from v1 and still is.</li>
        <li>In round 2, how many reach for a Gateway rule first, and does the explanation land? The checkpoint answer is the evidence.</li>
        <li>In round 3, how many take the cheaper cable?</li>
        <li>Is the quick round short enough to work as a break, and does a learner who only plays quick rounds still get the idea?</li>
        <li>Does v3 feel less busy to the people who found v2 busy?</li>
      </ul>
      <h2>Not yet checked</h2>
      <ul>
        <li><strong>Sound</strong> has not been listened to in any version.</li>
        <li><strong>A real phone.</strong> Layouts were checked at phone width in a desktop browser only. On a phone the v2 top bar takes about half of the first screen.</li>
        <li><strong>Background tabs:</strong> a wave pauses while its tab is in the background, in every version.</li>
      </ul>
    </div>
  </div>
  <div class="box">
    <h4>Not applicable here</h4>
    <p>The sign-off on naming real companies concerns Phishing Speed Drill v2 only. Network Defense uses fictional organizations and addresses from documentation and private ranges in every version.</p>
  </div>
  <p class="small muted" style="margin-top:14pt">How this document was made: <code>tools/make_nd_brief.py</code> plays each version in headless Chrome, saves the screenshots, measures the reading load, runs the strategies in section 6 through the v2 simulation, and prints this page to PDF. Run it again after changing a game to refresh every image and number. {v3_status}</p>
</section>""")

    body = "\n".join(P)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Network Defense: before and after (v1, v2, v3)</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Exo+2:wght@600;700;800&family=Inter:ital,wght@0,400;0,600;0,700;0,800;1,400&display=swap">
<style>{CSS}</style></head><body>
{body}
</body></html>"""


def render_pdf(html_path: Path, pdf_path: Path) -> int:
    """Prints the HTML to a Letter PDF with page numbers. Returns the page count."""
    from playwright.sync_api import sync_playwright

    footer = (
        "<div style='width:100%;font:8px Inter,Segoe UI,sans-serif;color:#5a6a85;padding:0 0.58in;display:flex;justify-content:space-between'>"
        "<span>Network Defense: before and after · v1, v2, v3</span><span><span class='pageNumber'></span> / <span class='totalPages'></span></span></div>"
    )
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page()
        page.goto(html_path.as_uri())
        page.wait_for_load_state("networkidle")
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(600)
        page.pdf(path=str(pdf_path), format="Letter", print_background=True, display_header_footer=True, header_template="<span></span>", footer_template=footer, prefer_css_page_size=True)
        browser.close()
    data = pdf_path.read_bytes()
    import re

    return len(re.findall(rb"/Type\s*/Page[^s]", data))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    IMG.mkdir(parents=True, exist_ok=True)
    data = json.loads(DATA.read_text(encoding="utf-8")) if "--no-capture" in FLAGS and DATA.exists() else capture_all()
    print("reading load:", json.dumps({k: data.get(k) for k in ("v1", "v2", "v3")}))
    html_path = OUT / f"{NAME}.html"
    pdf_path = OUT / f"{NAME}.pdf"
    html_path.write_text(build_html(data), encoding="utf-8", newline="\n")
    pages = render_pdf(html_path, pdf_path)
    print(f"wrote {pdf_path} ({pages} pages, {pdf_path.stat().st_size // 1024} KB)")
    missing = [name for name in V3_SHOTS if not has(name)]
    if missing:
        print("v3 shots pending:", ", ".join(missing))
