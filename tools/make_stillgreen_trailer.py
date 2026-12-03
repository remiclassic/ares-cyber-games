"""Builds the Still Green trailer: public/videos/still-green-trailer.mp4 (1920x1080, 48 s).

Usage, with a dev server running (for example the `ares-stillgreen` preview on port 5192):
    python tools/make_stillgreen_trailer.py [base_url]
    python tools/make_stillgreen_trailer.py --no-record     # re-cut from the frames already captured

Needs Python Playwright with the installed Chrome, numpy, scipy and ffmpeg. Everything is generated
here: the footage is the real game played by script, the cards and name tags are rendered from
HTML, and the soundtrack is synthesised with the instruments in make_trailer.py.

The footage is captured frame by frame, not screen-recorded. The page's requestAnimationFrame is
swapped for a stepper, so every frame of the 3D room is rendered at full quality and exactly
1/30 s after the last, however long the screenshot takes.

Timeline (100 BPM, a bar is 2.4 s):
  0.0  card   22:10, the queue is climbing          2.4  room   every tile is green
  7.2  card   someone is already inside             9.6  card   title
  12.0 five lessons, 4.8 s each: the wall, evidence kinds, the panel, the statement, the call
  36.0 card   restart it and call it done?          37.2 the false win
  38.4 finale
"""

import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_trailer as mt  # noqa: E402  (instruments, card styles, ffmpeg helpers)

ROOT = Path(__file__).resolve().parent.parent
W = ROOT / "trailer-work" / "stillgreen"
GFX = W / "gfx"
SEG = W / "seg"
RAW = W / "frames"
OUT = ROOT / "public" / "videos" / "still-green-trailer.mp4"
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE = ARGS[0] if ARGS else "http://localhost:5192"
FPS = 30
SR = mt.SR
BAR = 2.4
TOTAL = 48.0
CLIP = int(2 * BAR * FPS)  # 144 frames

# name -> (tag, headline, one line). These five are the hub card's "What you learn" list.
TAGS = {
    "room": ("22:10", "Every tile is green", "The wall says nothing is wrong."),
    "wall": ("Learn 01", "Question the dashboard", "A green tile proves only what it checks."),
    "kinds": ("Learn 02", "Seen, said or assumed", "Know which kind of evidence you are holding."),
    "panel": ("Learn 03", "Know what a fix destroys", "A restart wipes the only record of the night."),
    "statement": ("Learn 04", "Say what you can support", "Build the statement from cards, not from a hunch."),
    "call": ("Learn 05", "Contain it in the right order", "Then the night plays forward against your call."),
    "falsewin": ("The fast fix", "Every shortcut loses", "And the debrief shows you why."),
}

# The name tag leaves early where the footage needs the whole frame (the score sheet).
TAG_OUT = {"call": 3.2}

GREEN = """
.card { background: radial-gradient(1200px 600px at 50% 45%, #0e4129 0%, #06180f 45%, #010503 100%); }
.card::before { background: linear-gradient(rgba(61,220,132,.06) 1px, transparent 1px) 0 0/100% 64px, linear-gradient(90deg, rgba(61,220,132,.06) 1px, transparent 1px) 0 0/64px 100%; }
.kicker { color: #3ddc84; }
.big { text-shadow: 0 0 40px rgba(61,220,132,.7), 0 0 120px rgba(61,220,132,.3); }
.mid { text-shadow: 0 0 40px rgba(61,220,132,.5); }
.sub { color: #a9d8bd; max-width: 1300px; line-height: 1.4; }
.line { background: linear-gradient(90deg, transparent, #3ddc84, transparent); }
.tags span { border-color: rgba(61,220,132,.6); color: #d6f7e4; }
.lt .bar { background: #3ddc84; box-shadow: 0 0 24px #3ddc84; }
.lt .tag { color: #3ddc84; text-transform: uppercase; }
.lt .name { font-size: 58px; }
.lt .skill { color: #c4e6d2; }
"""
CARDS = {
    "cold1": '<div class="inner"><div class="kicker">22:10</div><div class="mid">The support queue<br>is climbing.</div></div>',
    "cold2": '<div class="inner"><div class="mid">Someone is<br>already inside.</div></div>',
    "title": '<div class="inner"><div class="kicker">Project Ares · Incident room</div><div class="big">Still Green</div><div class="line"></div><div class="sub">One incident. One night. One room.</div></div>',
    "fast": '<div class="inner"><div class="mid">Restart it and<br>call it done?</div></div>',
    "final": '<div class="inner"><div class="kicker">Project Ares</div><div class="big">Still Green</div><div class="line"></div>'
    '<div class="sub">Find the real cause. Stop it without making it worse.<br>Say only what you can support.</div>'
    '<div class="tags"><span>1 INCIDENT · 25–40 MIN</span><span>3D ROOM OR FLAT VIEW</span><span>EVERY SHORTCUT EXPLAINED</span></div></div>',
}


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True)


# ---------------------------------------------------------------- footage

# Swaps requestAnimationFrame for a stepper once __manual() is called, and adds a visible cursor.
STEPPER = r"""
(() => {
  const real = window.requestAnimationFrame.bind(window);
  const vt = { t: 0, q: [], manual: false };
  window.requestAnimationFrame = (cb) => { if (!vt.manual) return real(cb); vt.q.push(cb); return vt.q.length; };
  window.__manual = () => { vt.t = performance.now(); vt.manual = true; };
  window.__step = (ms) => { vt.t += ms; const q = vt.q; vt.q = []; for (const cb of q) cb(vt.t); };
  const boot = () => {
    const style = document.createElement('style');
    style.textContent = `
      #__cur { position: fixed; left: -50px; top: -50px; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%;
        background: rgba(253, 224, 71, .92); border: 2px solid #111; box-shadow: 0 0 12px rgba(253,224,71,.8); pointer-events: none; z-index: 100000; }
      #__cur.down { transform: scale(1.7); background: #fff; }
      body.cine #__cur, body.cine .sg-top, body.cine .sg-left, body.cine .sg-labels, body.cine .sg-paper { opacity: 0 !important; }
      body.clip .sg-left { opacity: 0 !important; }
      /* Dialogs dock to the right in the footage, so the name tag has the lower left to itself. */
      body.clip .sg-overlay, body.cine .sg-overlay { justify-items: end; padding-right: 26px; }
      body.clip .sg-overlay .sg-dialog, body.cine .sg-overlay .sg-dialog { width: min(680px, 100%); }`;
    document.head.appendChild(style);
    const cur = document.createElement('div'); cur.id = '__cur'; document.body.appendChild(cur);
    document.addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; }, true);
  };
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
"""

L = {
    "people": {"noor": "Noor Haddad", "callum": "Callum Reyes", "ama": "Ama Boateng", "jun": "Jun Park"},
    "replies": [
        "Not yet. A restart can wipe what we need.",
        "Don't send that. Post a holding line instead.",
        "Post a holding line now. Facts go to Ama first.",
    ],
    "records": {
        "limiter.key": ("Limiter log", "Count by key"),
        "limiter.who": ("Limiter log", "Shared key: by source"),
        "signin.outcome": ("Sign-in log", "Count by outcome"),
        "exports.origin": ("Export log", "By how the session began"),
        "mail.doc": ("Mail provider", "Check status"),
        "alerts.doc": ("Alerts", "Alert history"),
    },
    "bench": {"flags": "Feature flags", "diff": "Config: compare v4.11 with v4.12", "sessions": "Session store"},
    "ask": {
        "noor.users": ("noor", "What are people telling support?"),
        "callum.volatile": ("callum", "Is anything on the app servers kept only in memory?"),
        "callum.diff": ("callum", "Show him the config diff"),
        "ama.need": ("ama", "What will you need from me tonight?"),
    },
    "levers": {
        "snapshot": "Snapshot the request trace",
        "flag": "Turn off household export",
        "hotconfig": "Set verification to strict",
        "revoke": "Revoke the",
        "watch": "Watch the real signals",
        "restart": "Restart app servers",
    },
    "theories": {"mail": ("The email provider", "E11"), "db": ("The database is slow", "E12"), "flood": ("Someone outside is flooding", "E15")},
    # blank order on the statement, with (text prefix, card title) of the supported term
    "blanks": [
        ("the limiter counts every household", "Limiter log"),
        ("a staging-only setting", "Config diff"),
        ("release v4.12", "Config diff"),
        ("one event", "Who fills the shared key"),
        ("(as of M+", "Session store"),
        ("household names, delivery", "Household export"),
        ("the sign-in probe only loads", "What the sign-in tile checks"),
    ],
    "changes": ["Give each environment its own defaults", "Make the sign-in probe complete a real sign-in"],
    "note": "The shared defaults file merged a staging setting into production, and the probe did not exercise sign-in.",
}
KEY = {"wall": "1", "records": "2", "voices": "3", "bench": "4", "table": "5", "panel": "6"}


class Take:
    """One browser session of the game, stepped by hand."""

    def __init__(self, browser, seed: str):
        self.pg = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5)
        self.pg.on("pageerror", lambda e: print("  page error:", e))
        self.pg.add_init_script(STEPPER)
        self.pg.goto(f"{BASE}/stillgreen.html?quality=high&seed={seed}")
        self.pg.evaluate("localStorage.clear()")
        self.pg.reload()
        self.pg.click(".sg-btn-primary")
        self.pg.wait_for_timeout(2500)  # the room loads and warms up in real time
        self.pg.evaluate("window.__manual()")
        self.paper = self.pg.locator(".sg-paper")
        self.mouse = (640.0, 420.0)
        self.pg.mouse.move(*self.mouse)
        self.dir: Path | None = None
        self.n = 0

    # -- frames
    def step(self, frames: int = 1) -> None:
        for _ in range(frames):
            self.pg.evaluate("window.__step(1000 / 30)")
            if self.dir is not None:
                self.pg.screenshot(path=str(self.dir / f"{self.n:04d}.jpg"), type="jpeg", quality=94)
                self.n += 1

    def begin(self, name: str, mode: str) -> None:
        self.dir = RAW / name
        shutil.rmtree(self.dir, ignore_errors=True)
        self.dir.mkdir(parents=True)
        self.n = 0
        self.pg.evaluate(f"document.body.className = '{mode}'")

    def end(self, total: int) -> None:
        if self.n > total:
            raise RuntimeError(f"{self.dir.name}: {self.n} frames, over the {total} allowed")
        self.step(total - self.n)
        print(f"  {self.dir.name}: {self.n} frames")
        self.dir = None
        self.pg.evaluate("document.body.className = ''")

    def glide(self, x: float, y: float, frames: int) -> None:
        x0, y0 = self.mouse
        for i in range(1, frames + 1):
            k = i / frames
            k = k * k * (3 - 2 * k)
            self.pg.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k)
            self.step()
        self.mouse = (x, y)

    def press(self, locator, travel: int = 12, after: int = 6) -> None:
        """Move the cursor to something and click it, on camera."""
        locator.scroll_into_view_if_needed()
        box = locator.bounding_box()
        self.glide(box["x"] + min(box["width"] / 2, 120), box["y"] + box["height"] / 2, travel)
        self.pg.evaluate("document.getElementById('__cur').classList.add('down')")
        self.step(2)
        locator.click()
        self.pg.evaluate("document.getElementById('__cur').classList.remove('down')")
        self.pg.wait_for_timeout(40)
        self.replies()
        self.step(after)

    # -- the game, off camera
    def go(self, station: str | None) -> None:
        self.pg.keyboard.press(KEY[station] if station else "Escape")
        self.pg.wait_for_timeout(40)

    def replies(self) -> None:
        for text in L["replies"]:
            button = self.pg.locator(".sg-prompt button", has_text=text)
            if button.count():
                button.first.click()
                self.pg.wait_for_timeout(40)

    def done(self) -> None:
        self.pg.wait_for_timeout(40)
        self.replies()

    def records(self, probe: str) -> None:
        group, label = L["records"][probe]
        self.go("records")
        self.paper.get_by_role("tab", name=group, exact=True).click()
        self.paper.locator(".sg-lenses button", has_text=label).click()
        self.done()

    def bench(self, probe: str) -> None:
        self.go("bench")
        self.paper.locator(".sg-lenses button", has_text=L["bench"][probe]).click()
        self.done()

    def person(self, who: str) -> None:
        self.go("voices")
        self.paper.locator(".sg-person", has_text=L["people"][who]).click()
        self.pg.wait_for_timeout(40)

    def ask(self, topic: str) -> None:
        who, label = L["ask"][topic]
        self.person(who)
        self.paper.locator(".sg-btn-ask", has_text=label).click()
        self.done()

    def lever(self, name: str) -> None:
        self.go("panel")
        art = self.paper.locator(".sg-lever", has_text=L["levers"][name])
        art.locator(".sg-lever-act button").first.click()
        self.pg.wait_for_timeout(40)
        art.locator(".sg-btn-danger").click()
        self.done()

    def option(self, scope, index: int):
        text, card = L["blanks"][index]
        return scope.locator(".sg-options li").filter(has_text=text).filter(has_text=card).locator("button").first

    def clock(self) -> str:
        return self.pg.locator(".sg-gauge strong small").first.inner_text()


def record() -> None:
    from playwright.sync_api import sync_playwright

    RAW.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11"])
        t = Take(browser, "tidewell")
        pg, paper = t.pg, t.paper

        # The room: start on the tiles, then pull back through the desk to the whole office.
        t.go("wall")
        t.step(70)
        pg.evaluate("document.body.className = 'cine'")
        t.step(4)
        t.begin("room", "cine")
        t.glide(560, 400, 22)
        t.go(None)
        t.glide(820, 330, CLIP - 22)
        t.end(CLIP)
        t.step(20)

        # 01 The wall: what the green tile checks, and what a household sees.
        t.begin("wall", "clip")
        t.go("wall")
        t.step(26)
        t.press(paper.locator(".sg-tile", has_text="Sign-in probe").get_by_role("button"), 12, 34)
        t.press(paper.get_by_role("button", name="Sign in as a household would"), 14, 10)
        t.end(CLIP)

        # 02 Kinds of evidence: what support believes, then what the limiter log shows.
        t.begin("kinds", "clip")
        t.go("voices")
        t.step(24)
        t.press(paper.locator(".sg-btn-ask", has_text="What are people telling support?"), 12, 28)
        t.go("records")
        t.step(22)
        t.press(paper.get_by_role("tab", name="Limiter log", exact=True), 9, 3)
        t.press(paper.locator(".sg-lenses button", has_text="Count by key"), 9, 6)
        t.end(CLIP)

        # Off camera: get the release engineer in and save the request trace before it wraps.
        t.person("callum")
        paper.get_by_role("button", name="Page").click()
        t.done()
        t.ask("callum.volatile")
        t.lever("snapshot")
        t.go(None)
        t.step(40)

        # 03 The panel: lift the guard on the restart, read what it costs, leave it.
        t.begin("panel", "clip")
        t.go("panel")
        t.step(30)
        restart = paper.locator(".sg-lever", has_text="Restart app servers")
        t.press(restart.locator(".sg-lever-act button").first, 14, 26)
        if restart.locator(".sg-btn-quiet", has_text="what it really does").is_enabled():
            t.press(restart.locator(".sg-btn-quiet", has_text="what it really does"), 10, 30)
        t.press(restart.locator(".sg-lever-act .sg-btn-quiet"), 10, 8)
        t.end(CLIP)

        # Off camera: the rest of the careful line.
        t.bench("flags")
        t.lever("flag")
        t.records("signin.outcome")
        t.records("limiter.who")
        t.bench("diff")
        t.ask("callum.diff")
        t.lever("hotconfig")
        t.records("exports.origin")
        t.bench("sessions")
        t.lever("revoke")
        t.records("mail.doc")
        t.records("alerts.doc")
        t.ask("ama.need")
        t.lever("watch")
        t.bench("sessions")
        t.person("ama")
        form = paper.locator(".sg-handoff")
        form.locator("select").nth(0).select_option("E9:reached")
        form.locator("select").nth(1).select_option("E7:household")
        form.locator("input[type=checkbox]").check()
        form.get_by_role("button", name="Give her the numbers").click()
        t.done()
        t.go("table")
        paper.get_by_role("tab", name="Statement").click()
        for theory, (title, card) in L["theories"].items():
            paper.locator(".sg-theory", has_text=title).locator("select").select_option(card)
            pg.wait_for_timeout(40)
        paper.get_by_role("tab", name="Evidence").click()
        t.go(None)
        t.step(40)
        print("  careful line done at", t.clock())

        # 04 The table: the model now shows what was proven; build the statement from cards.
        t.begin("statement", "clip")
        t.go("table")
        t.step(40)
        t.press(paper.get_by_role("tab", name="Statement"), 10, 6)
        for i in (0, 1):
            t.press(paper.locator(".sg-blank").nth(i), 8, 5)
            t.press(t.option(paper, i), 8, 8)
        t.end(CLIP)
        for i in range(2, 7):
            paper.locator(".sg-blank").nth(i).click()
            t.option(paper, i).click()
            pg.wait_for_timeout(40)

        # 05 The call: declare, the next morning, the score.
        t.begin("call", "clip")
        t.go(None)
        t.step(12)
        t.press(pg.get_by_role("button", name="Declare resolved").first, 12, 6)
        dialog = pg.locator(".sg-dialog")
        t.press(dialog.locator(".sg-signal", has_text="Ten-minute watch"), 8, 3)
        t.press(dialog.locator(".sg-signal", has_text="Session store").first, 6, 3)
        t.press(dialog.locator(".sg-btn-danger"), 8, 0)
        pg.wait_for_timeout(2300)  # the aftermath lines arrive on CSS time
        t.step(40)
        pg.get_by_role("button", name="Write the debrief").click()
        debrief = pg.locator(".sg-debrief")
        for change in L["changes"]:
            debrief.locator("label", has_text=change).click()
        debrief.locator("textarea").fill(L["note"])
        debrief.get_by_role("button", name="File the debrief").click()
        pg.wait_for_timeout(500)
        t.glide(1250, 690, 6)
        t.end(CLIP)
        print("  outcome:", pg.locator(".sg-overlay").last.locator("h2").first.inner_text())
        pg.close()

        # The false win: sit down, restart, call it done.
        t = Take(browser, "tidewell")
        pg, paper = t.pg, t.paper
        t.lever("restart")
        pg.get_by_role("button", name="Declare resolved").first.click()
        pg.locator(".sg-dialog .sg-btn-danger").click()
        pg.get_by_role("button", name="Write the debrief").click()
        pg.locator(".sg-debrief").get_by_role("button", name="File the debrief").click()
        pg.wait_for_timeout(600)
        t.begin("falsewin", "cine")
        t.step(1)
        t.end(1)
        print("  outcome:", pg.locator(".sg-overlay").last.locator("h2").first.inner_text())
        browser.close()


# ---------------------------------------------------------------- graphics and segments

def make_graphics() -> None:
    from playwright.sync_api import sync_playwright

    GFX.mkdir(parents=True, exist_ok=True)
    css = mt.CSS + GREEN
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        for name, body in CARDS.items():
            page.set_content(f"<style>{css}</style><div class='card'>{body}</div>")
            page.wait_for_timeout(700)
            page.screenshot(path=str(GFX / f"{name}.png"))
        for name, (tag, title, skill) in TAGS.items():
            page.set_content(
                f"<style>{css} html,body{{background:transparent}}</style>"
                f"<div class='lt'><div class='bar'></div><div class='box'><div class='tag'>{tag}</div><div class='name'>{title}</div><div class='skill'>{skill}</div></div></div>"
            )
            page.wait_for_timeout(250)
            page.screenshot(path=str(GFX / f"lt-{name}.png"), omit_background=True)
        browser.close()


def clip_segment(name: str, dur: float, out: Path, tag_at: float = 0.5) -> None:
    tag_out = TAG_OUT.get(name)
    leave = f",fade=out:st={tag_out}:d=0.3:alpha=1" if tag_out else ""
    frames = sorted((RAW / name).glob("*.jpg"))
    still = len(frames) == 1
    source = ["-loop", "1", "-framerate", str(FPS), "-t", str(dur), "-i", str(frames[0])] if still else ["-framerate", str(FPS), "-i", str(RAW / name / "%04d.jpg")]
    graph = (
        f"[0:v]scale=1920:1080:flags=lanczos,fade=in:st=0:d=0.12[v];"
        f"[1:v]format=rgba,fade=in:st={tag_at}:d=0.3:alpha=1{leave}[l];[v][l]overlay=0:0,fade=out:st={dur - 0.1}:d=0.1,format=yuv420p[o]"
    )
    run(["ffmpeg", "-y", "-loglevel", "error", *source, "-loop", "1", "-t", str(dur), "-i", str(GFX / f"lt-{name}.png"),
         "-filter_complex", graph, "-map", "[o]", "-an", "-r", str(FPS), "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-t", str(dur), str(out)])


def make_segments() -> list[Path]:
    SEG.mkdir(parents=True, exist_ok=True)
    mt.GFX = GFX  # card_segment reads its stills from here
    order = [
        ("card", "cold1", BAR, False), ("clip", "room", 2 * BAR, 1.6), ("card", "cold2", BAR, True), ("card", "title", BAR, True),
        ("clip", "wall", 2 * BAR, 0.5), ("clip", "kinds", 2 * BAR, 0.5), ("clip", "panel", 2 * BAR, 0.5),
        ("clip", "statement", 2 * BAR, 0.5), ("clip", "call", 2 * BAR, 0.5),
        ("card", "fast", BAR / 2, True), ("clip", "falsewin", BAR / 2, 0.15), ("card", "final", 4 * BAR, True),
    ]
    paths = []
    for i, (kind, name, dur, extra) in enumerate(order):
        out = SEG / f"{i:02d}.mp4"
        if kind == "card":
            mt.card_segment(name, dur, out, extra)
        else:
            clip_segment(name, dur, out, extra)
        paths.append(out)
    return paths


# ---------------------------------------------------------------- soundtrack

def make_music(path: Path) -> None:
    mix = np.zeros(int(TOTAL * SR) + SR * 6)
    beat = BAR / 4

    def put(x, at, g=1.0):
        a = int(at * SR)
        b = min(len(mix), a + len(x))
        mix[a:b] += g * x[: b - a]

    # Cold open: a low drone, a wall clock, a heartbeat on each bar.
    t = mt.t_axis(12.5)
    drone = mt.lowpass(sum(mt.saw(36.71 * (1 + d), t) for d in (-0.004, 0, 0.004)), 200) * 0.2 * np.minimum(1, t / 2.5) * np.minimum(1, (12.5 - t) / 1.5)
    put(drone, 0)
    for i, at in enumerate(np.arange(0.0, 9.6, beat)):
        put(mt.hat(0.2 if i % 2 == 0 else 0.11, 0.035), at)
    for at in (2.4, 4.8, 7.2):
        put(mt.kick(0.6), at)
        put(mt.kick(0.38), at + 0.24)
    put(mt.riser(2.2, 0.4), 7.4)
    # Title.
    put(mt.impact(1.0), 9.6)
    put(mt.braam(0.7, 2.6), 9.6)
    # The five lessons: a restrained pulse that fills in as the night goes on.
    for n, bar in enumerate(np.arange(12.0, 36.0, BAR)):
        root, notes = mt.CHORDS[n % 4]
        late = n >= 5
        if n % 2 == 0:
            put(mt.impact(0.45), bar)
        put(mt.pad_chord(notes, BAR, 0.2 if not late else 0.25), bar)
        for i in range(8):  # eighth-note bass
            put(mt.bass_note(root if i % 4 != 3 else notes[2], beat / 2, 0.3 if i % 2 == 0 else 0.2), bar + i * beat / 2)
        for b in range(4):
            at = bar + b * beat
            if b % 2 == 0:
                put(mt.kick(0.85), at)
            elif late:
                put(mt.snare(0.42), at)
            put(mt.hat(0.14, 0.04), at)
            put(mt.hat(0.08, 0.04), at + beat / 2)
        if n >= 8:  # last lesson: an arpeggio on top
            for i, name in enumerate([notes[0], notes[1], notes[2], notes[1]] * 2):
                put(mt.lead_note(mt.NOTES[name] * 4, beat / 2, 0.09), bar + i * beat / 2)
    for i, at in enumerate(np.arange(34.8, 36.0, beat / 4)):
        put(mt.snare(0.2 + 0.3 * i / 8), at)
    put(mt.riser(1.6, 0.5), 34.4)
    # "Restart it and call it done?" Near silence, then the false win lands.
    for i, at in enumerate(np.arange(36.0, 37.2, beat)):
        put(mt.hat(0.2, 0.035), at)
    put(mt.impact(0.9), 37.2)
    put(mt.tom(0.8, 50), 37.2)
    # Finale.
    put(mt.impact(1.3), 38.4)
    put(mt.braam(1.0, 6.0), 38.4)
    tail = mt.t_axis(9.6)
    put(mt.lowpass(sum(mt.saw(f * (1 + d), tail) for f in (73.42, 110.0, 146.83, 174.61) for d in (-0.003, 0.003)), 1200) * 0.06 * np.exp(-tail * 0.3), 38.4)
    for i, at in enumerate(np.arange(40.8, 46.0, beat)):
        put(mt.hat(0.12 * (1 - i / 10) if i < 10 else 0.0, 0.035), at)
    put(mt.tom(0.8, 55), 43.2)

    mix = mix[: int(TOTAL * SR)]
    mix = np.tanh(1.2 * mix / (np.max(np.abs(mix)) + 1e-9)) * 0.89
    n = int(2.5 * SR)
    mix[-n:] *= np.linspace(1, 0, n)
    stereo = np.stack([mix, np.roll(mix, 220) * 0.98], axis=1)
    wavfile.write(path, SR, (stereo * 32767).astype(np.int16))


# ---------------------------------------------------------------- assemble

def main() -> None:
    W.mkdir(parents=True, exist_ok=True)
    if "--no-record" not in sys.argv:
        print("recording from", BASE)
        record()
    make_graphics()
    segments = make_segments()
    listing = W / "concat.txt"
    listing.write_text("".join(f"file '{p.as_posix()}'\n" for p in segments))
    silent = W / "silent.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(silent)])
    music = W / "music.wav"
    make_music(music)
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent), "-i", str(music), "-map", "0:v", "-map", "1:a",
         "-c:v", "libx264", "-crf", "21", "-preset", "slow", "-pix_fmt", "yuv420p",
         "-af", "acompressor=threshold=-18dB:ratio=3:attack=5:release=120,loudnorm=I=-14:TP=-1:LRA=9", "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
         "-shortest", "-movflags", "+faststart", str(OUT)])
    run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "3.9", "-i", str(OUT), "-frames:v", "1", "-q:v", "3", str(OUT.with_suffix(".jpg"))])
    print("wrote", OUT)


if __name__ == "__main__":
    main()
