"""Record "how to play" videos for the Party Plaza ports.

Usage (with an Ares dev server running, e.g. the `ares-counterplay` preview on port 5191):
    python tools/record_videos.py [base_url]
Writes public/videos/<game>.mp4 (served by Vite and copied into dist/). Needs Python Playwright (chromium) and ffmpeg on PATH.
Each run is scripted on a fixed seed so the captions match what is on screen.
"""

import shutil
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5191"
ROOT = Path(__file__).resolve().parent.parent
import os

# CLEAN=1 records b-roll without captions or title cards (used for the trailer), into OUT_DIR.
CLEAN = os.environ.get("CLEAN") == "1"
OUT = Path(os.environ["OUT_DIR"]) if os.environ.get("OUT_DIR") else ROOT / "public" / "videos"
RAW = OUT / "raw"
SIZE = {"width": 1366, "height": 854}

# A visible cursor, click ripples, captions and title cards, injected into every page.
OVERLAY = r"""
(() => {
  const css = `
    #__cur { position: fixed; left: -50px; top: -50px; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%;
      background: rgba(253, 224, 71, .9); border: 2px solid #111; box-shadow: 0 0 12px rgba(253,224,71,.8); pointer-events: none; z-index: 100000; }
    .__ripple { position: fixed; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; border: 3px solid #fde047;
      pointer-events: none; z-index: 99999; animation: __rip .6s ease-out forwards; }
    @keyframes __rip { to { transform: scale(3.2); opacity: 0; } }
    #__cap { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); max-width: 980px; width: max-content; z-index: 99998;
      padding: 14px 22px; border-radius: 14px; background: rgba(4, 10, 24, .94); border: 1px solid #38d6f5; color: #e8f0fb;
      font: 600 21px/1.4 Inter, system-ui, sans-serif; box-shadow: 0 12px 40px rgba(0,0,0,.6); pointer-events: none; transition: opacity .25s; }
    #__cap b { color: #38d6f5; }
    #__cap:empty { opacity: 0; }
    #__title { position: fixed; inset: 0; z-index: 100001; display: grid; place-items: center; text-align: center; pointer-events: none;
      background: radial-gradient(900px 500px at 50% 40%, rgba(40,110,200,.35), transparent 70%), #050b18; color: #e8f0fb; transition: opacity .4s; }
    #__title h1 { font: 800 64px "Exo 2", sans-serif; letter-spacing: .1em; text-transform: uppercase; margin: 0; text-shadow: 0 0 30px rgba(80,170,255,.5); }
    #__title p { font: 600 24px Inter, sans-serif; color: #8fd0ff; margin: 14px 0 0; }
    #__title small { display: block; font: 700 15px "Exo 2", sans-serif; letter-spacing: .3em; text-transform: uppercase; color: #38d6f5; margin-bottom: 18px; }
    #__title.hide { opacity: 0; }`;
  const boot = () => {
    if (document.getElementById('__cur')) return;
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const cur = document.createElement('div'); cur.id = '__cur'; document.body.appendChild(cur);
    const cap = document.createElement('div'); cap.id = '__cap'; document.body.appendChild(cap);
    document.addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', (e) => {
      const r = document.createElement('div'); r.className = '__ripple'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(() => r.remove(), 700);
    }, true);
    window.__caption = (html) => { cap.innerHTML = html || ''; };
    window.__title = (kicker, title, sub) => {
      let t = document.getElementById('__title');
      if (!t) { t = document.createElement('div'); t.id = '__title'; document.body.appendChild(t); }
      t.innerHTML = `<div><small>${kicker}</small><h1>${title}</h1><p>${sub}</p></div>`; t.classList.remove('hide');
    };
    window.__untitle = () => { const t = document.getElementById('__title'); if (t) t.classList.add('hide'); };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
"""


class Director:
    def __init__(self, page: Page):
        self.page = page

    def wait(self, seconds: float) -> None:
        self.page.wait_for_timeout(int(seconds * 1000))

    def say(self, html: str, hold: float = 0) -> None:
        if not CLEAN:
            self.page.evaluate("(h) => window.__caption(h)", html)
        if hold:
            self.wait(hold)

    def title(self, kicker: str, title: str, sub: str, hold: float = 3.2) -> None:
        if CLEAN:
            self.wait(1)
            return
        self.page.evaluate("([k, t, s]) => window.__title(k, t, s)", [kicker, title, sub])
        self.wait(hold)
        self.page.evaluate("() => window.__untitle()")
        self.wait(0.5)

    def point(self, selector: str, hold: float = 0.4) -> tuple[float, float]:
        loc = self.page.locator(selector).first
        try:
            loc.scroll_into_view_if_needed(timeout=2500)
        except Exception:
            # A pulsing "next step" button never counts as stable: scroll it into view directly.
            loc.evaluate("(e) => e.scrollIntoView({ block: 'center' })")
        self.wait(0.2)
        box = loc.bounding_box()
        assert box, f"not visible: {selector}"
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        self.page.mouse.move(x, y, steps=28)
        self.wait(hold)
        return x, y

    def click(self, selector: str, after: float = 0.9) -> None:
        x, y = self.point(selector)
        self.page.mouse.click(x, y)
        self.wait(after)

    def start_game(self, after: float = 1) -> None:
        # Every game opens on its "How to play" walkthrough: skip it (or press Start on its last page).
        self.page.wait_for_selector(".ftue-modal")
        skip = self.page.locator('.ftue-btn[data-do="skip"]')
        self.click('.ftue-btn[data-do="skip"]' if skip.count() else '.ftue-btn[data-do="start"]', after)

    def text(self, selector: str) -> str:
        return self.page.locator(selector).first.inner_text()


# ---------------------------------------------------------------------------

def blast_radius(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/blastradius.html?seed=demo")
    d.title("Project Ares · How to play", "Blast Radius", "Scope before you contain")
    d.say("The briefing: a stolen <b>service account</b> and a command-and-control domain. Your job is to find which hosts are compromised.", 4.5)
    d.start_game(1.2)
    d.say("The map: <b>hexagons are sensors</b>, <b>discs are hosts</b>. Every host starts as an unknown <b>?</b>", 3.5)
    d.click("[data-select=sensor][data-id=hb-dns]")
    d.say("Select a sensor to see which hosts sit behind it, and <b>why it can only count</b> them, not name them.", 3.5)
    d.click("[data-act=read]", 1)
    assert "1" in d.text(".reading strong")
    d.say("Reading a sensor costs <b>5 case minutes</b>. The DNS forwarder counted <b>1 of 3</b> hosts. But which one?", 4)
    d.click("[data-select=sensor][data-id=hb-proxy]", 0.6)
    d.click("[data-act=read]", 1)
    d.say("The proxy also counts <b>1</b>. Only <b>HB-WS-03</b> sits behind <b>both</b> sensors, so it is the best host to check.", 4.5)
    d.click("[data-select=host][data-id=hb-ws-03]")
    d.say("<b>Triage</b> confirms one host for certain, but costs <b>20 minutes</b>. You can't triage everything, so spend it where it settles the most.", 4.5)
    d.click("[data-act=triage]", 1.2)
    assert "Found" in d.text(".reading strong")
    d.say("Indicator found on HB-WS-03. <b>Isolate it.</b>", 2.5)
    d.click("[data-act=decide][data-value=isolate]", 1)
    d.say("Both sensors now read <b>✓ 1/1</b>: HB-WS-03 accounts for both counts. So every other host is <b>proven clean</b>.", 4)
    for host in ["hb-lt-01", "hb-lt-02", "hb-ws-04", "hb-ws-05"]:
        d.click(f"[data-select=host][data-id={host}]", 0.4)
        d.click("[data-act=decide][data-value=keep]", 0.5)
    d.say("Keep the clean hosts online. Taking clean machines offline has a real business cost.", 3)
    d.click("[data-act=submit]", 1.5)
    d.say("Close the case: the map reveals the truth (<b>red ring = compromised</b>) and every host gets a verdict.", 4.5)
    d.click("[data-select=host][data-id=hb-lt-01]", 0.5)
    d.say("Select any host to see <b>what your evidence proved</b>, and how.", 4)
    d.point("#casefile .score-grid", 0.4)
    d.say("Scored on <b>containment</b>, <b>continuity</b>, <b>evidence</b> and <b>efficiency</b>. A lucky guess scores less than a deduction. Speed never counts.", 5)
    d.click("[data-act=answer] >> text=counted", 1.2)
    d.say("A <b>reasoning check</b> after each case. The right answer is always the deduction, never a hunch.", 4.5)
    d.click("[data-act=next]", 1.2)
    d.say("Cases 2 and 3 add more sensors, laptops only the VPN can see, and <b>critical servers</b> that cost ×3 to take offline by mistake.", 5)
    d.title("Blast Radius", "Your turn", "3 cases · 4–6 minutes · open blastradius.html", 3.5)


def defense_in_depth(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/defense.html?seed=demo")
    d.title("Project Ares · How to play", "Defense in Depth", "Layer it. They will adapt.")
    d.say("Three crews, one week, a limited budget, and a business that only accepts so much disruption.", 4)
    d.start_game(1.2)
    d.point("#board .row:nth-child(2)", 0.3)
    d.say("The <b>attack chain board</b>: each campaign has to get through five stages, left to right, to reach the crown jewels.", 5)
    d.click("[data-act=deploy][data-id=macro]", 1)
    d.say("Each control <b>blocks</b>, <b>detects</b> or helps you <b>recover</b> from specific techniques. Blocking macros stops the invoice lure at initial access.", 5)
    d.point("#board .row:nth-child(2) .cell", 0.3)
    d.say("The board shows it straight away: that option is struck through, with the control named.", 3.5)
    d.click("[data-act=deploy][data-id=nordp]", 1)
    d.say("Removing public RDP stops the password spray. Both campaigns are now stopped. But each stop <b>hangs on a single control</b>.", 5)
    d.click("[data-act=deploy][data-id=credguard]", 0.8)
    d.click("[data-act=deploy][data-id=gmsa]", 1)
    d.say("Add a <b>second layer</b> deeper in each path: Credential Guard blocks the LSASS dump, managed passwords block Kerberoasting.", 5)
    d.point("#status .count", 0.3)
    d.say("Watch the <b>friction meter</b>: strong controls slow the business down, and this week it accepts 2.", 4)
    d.click("[data-act=launch]", 0.5)
    d.say("Run the wave: each campaign moves through the stages, one column at a time.", 4.5)
    d.point(".verdicts", 0.3)
    d.say("Both stopped at the front door, and both would <b>still be stopped if that control failed</b>. That is depth.", 5)
    d.click("[data-act=answer] >> text=Credential Guard", 1.2)
    d.say("Reasoning check: <b>if the macro block failed, what stops the lure?</b> The game re-runs it to find out.", 5)
    d.click("[data-act=next]", 1.2)
    d.say("Wednesday: the crews <b>adapt</b>. When their first choice is blocked, they switch to the next option on their list.", 5)
    d.point("#board .row:nth-child(3)", 0.3)
    d.say("Plan for their fallbacks: disk-image lures, relay sign-in pages, a fresh VPN exploit…", 4.5)
    d.title("Defense in Depth", "Your turn", "3 waves · 5–7 minutes · open defense.html", 3.5)


def counterplay(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/counterplay.html?seed=demo")
    d.title("Project Ares · How to play", "Counterplay", "Read it. Name it. Counter it.")
    d.say("You are on call. Three incidents, each played as a duel. <b>First to 3 wins.</b>", 4)
    d.start_game(1.2)
    d.point(".facedown", 0.3)
    d.say("The actor's card is <b>face down</b>.", 2.5)
    d.point("#telemetry", 0.3)
    d.say("All you see is the <b>telemetry</b> it left behind: here, a mail gateway log line.", 4.5)
    d.point(".id-options", 0.3)
    d.say("<b>Step 1: name the technique.</b> Two of the three options are look-alikes.", 3.5)
    d.click("[data-act=identify] >> text=Credential phishing link", 1)
    d.say("<b>Step 2: play a response card.</b> Each card works once per incident. Let's try blocking the sender domain…", 4)
    d.click("[data-act=play][data-value=block-sender]", 1.2)
    d.say("<b>Partial</b>: new mail is blocked, but messages already delivered stay in inboxes. The better card was <b>Purge the email</b>.", 5.5)
    d.click("[data-act=next]", 1)
    d.point("#telemetry", 0.3)
    d.say("A sign-in where MFA was <b>“satisfied by claim in token”</b> from an unregistered device: a stolen session.", 4.5)
    d.click("[data-act=identify] >> text=Session token replay", 0.6)
    d.click("[data-act=play][data-value=revoke]", 1.2)
    d.say("<b>Countered.</b> You score. Every reveal says which field gave it away.", 4)
    d.click("[data-act=next]", 1)
    d.say("Because you countered, the actor <b>switches tactics</b>: an OAuth app that keeps working after a password reset.", 4.5)
    d.click("[data-act=identify] >> text=Malicious OAuth app consent", 0.6)
    d.click("[data-act=play][data-value=oauth]", 1.2)
    d.click("[data-act=next]", 1)
    d.say("Now they try to cash in: a payment-change request from the real, compromised mailbox.", 4)
    d.click("[data-act=identify] >> text=Payment-change request", 0.6)
    d.click("[data-act=play][data-value=callback]", 1.5)
    d.point(".over .score-grid", 0.3)
    d.say("Three counters: <b>actor evicted</b>. Scored on naming the technique, playing the best card you had left, and the outcome.", 5.5)
    d.title("Counterplay", "Your turn", "3 incidents · 5–7 minutes · open counterplay.html", 3.5)


def bit_by_bit(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/bits.html")
    d.title("Project Ares · How to play", "Bit by Bit", "Binary, masks and subnets")
    d.say("The new depot gets <b>10.20.4.0/24</b>. You carve it up, one octet at a time.", 4)
    d.start_game(1)
    d.point(".gears", 0.3)
    d.say("Every answer is one octet: <b>eight gears worth 128 down to 1</b>. Turn gears on until they add up.", 4.5)
    d.say("Build <b>192</b>: 128 fits, then 64 fits. That's it.", 2.5)
    d.click('[data-bit="128"]', 0.5)
    d.click('[data-bit="64"]', 0.6)
    d.click("[data-act=check]", 1)
    d.say("<b>Correct</b>: 128 + 64 = 192. The panel on the left lights a port for every task.", 3.5)
    d.click("[data-act=next]", 0.8)
    d.say("Now <b>37</b>. Let's make a mistake on purpose…", 2.5)
    d.click('[data-bit="32"]', 0.4)
    d.click('[data-bit="8"]', 0.6)
    d.click("[data-act=check]", 1)
    d.say("Every wrong check <b>explains what's off</b>: 40 is 3 too many.", 4)
    d.click('[data-bit="8"]', 0.4)
    d.click('[data-bit="4"]', 0.4)
    d.click('[data-bit="1"]', 0.6)
    d.click("[data-act=check]", 1)
    d.say("32 + 4 + 1 = 37. A second-try answer still scores, just less.", 3.5)
    d.click("[data-act=next]", 0.6)
    d.click("[data-act=reveal]", 0.4)
    d.click("[data-act=next]", 0.8)
    d.say("<b>Masks</b>: the ones sit on the left with no gaps. The readout shows the prefix and usable hosts as you go.", 4.5)
    d.click('[data-bit="128"]', 0.5)
    d.click('[data-bit="64"]', 0.8)
    d.say("Two ones in the last octet: <b>/26, 62 usable hosts</b>.", 3)
    d.click("[data-act=check]", 1.5)
    d.say("Skipping ahead through the sizing tasks to the last stage…", 0.5)
    for _ in range(4):
        d.click("[data-act=next]", 0.3)
        d.click("[data-act=reveal]", 0.3)
    d.click("[data-act=next]", 0.8)
    d.say("Last stage: an alert names <b>10.20.4.77/26</b>. Which segment is it on? <b>AND</b> the address with the mask.", 5)
    d.point(".and", 0.3)
    d.say("Keep a bit only where both rows have a 1. Only the 64 bit survives.", 3.5)
    d.click('[data-bit="64"]', 0.6)
    d.click("[data-act=check]", 1)
    d.say("The network is <b>.64/26</b>: hosts .65 to .126. That's the segment to look at, or isolate.", 4.5)
    d.title("Bit by Bit", "Your turn", "10 tasks · about 5 minutes · open bits.html", 3.5)


def need_to_know(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/jars.html")
    d.title("Project Ares · How to play", "Need to Know", "Every record in the right jar")
    d.say("Meridian Freight is moving its old shared drive. <b>Nothing moves without a label</b>, and the label decides who can open it.", 4.5)
    d.start_game(1)
    d.point(".record", 0.3)
    d.say("Each record says what it is and <b>what is inside</b>. Judge by the contents, not the file name.", 4)
    d.point(".jars", 0.3)
    d.say("Four jars: <b>Public, Internal, Confidential, Restricted</b>. Ask: if this reached the wrong inbox, who would be harmed, and how badly?", 5)
    d.say("A press release that is already on the website: <b>Public</b>.", 2.5)
    d.click('[data-level="0"]', 1)
    d.say("<b>Right jar, +10.</b> Every pick is explained, right or wrong.", 3.5)
    d.click("[data-act=next]", 0.8)
    d.say("The canteen menu: staff only, but harmless. <b>Internal</b>.", 2.5)
    d.click('[data-level="1"]', 1.5)
    d.click("[data-act=next]", 0.8)
    d.say("A payroll export with bank details. Let's label it too low on purpose…", 3)
    d.click('[data-level="1"]', 1)
    d.say("<b>Too low scores 0</b>: that is how data leaks. Bank details and national IDs are <b>Restricted</b>.", 5)
    d.click("[data-act=next]", 0.8)
    d.say("Not sure? <b>Hint</b> is free.", 1.5)
    d.click("[data-act=hint]", 2.5)
    d.click('[data-level="3"]', 2.5)
    d.say("Skipping ahead to the tricky round…", 0.5)
    for level in (2, 3, 1, 2):
        d.click("[data-act=next]", 0.3)
        d.click(f'[data-level="{level}"]', 0.3)
    d.click("[data-act=next]", 0.8)
    d.say("A harmless slide deck… with <b>one slide</b> on an unannounced acquisition. The most sensitive thing sets the label.", 5)
    d.click('[data-level="3"]', 2.5)
    d.click("[data-act=next]", 0.8)
    d.say("Two Internal files, joined: who carries high-value cargo, where and when. Let's over-label it…", 4)
    d.click('[data-level="3"]', 1)
    d.say("<b>Too high scores less</b>: safe, but it blocks people who need it. The combination is <b>Confidential</b>.", 5)
    d.click("[data-act=next]", 0.3)
    d.click('[data-level="0"]', 0.3)
    d.click("[data-act=next]", 0.3)
    d.click('[data-level="2"]', 0.3)
    d.click("[data-act=next]", 1.2)
    d.say("The debrief shows <b>which way you lean</b>, too high or too low, and explains every miss.", 4.5)
    d.page.mouse.wheel(0, 500)
    d.wait(2.5)
    d.title("Need to Know", "Your turn", "12 records · about 5 minutes · open jars.html", 3.5)


def rule_order(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/rules.html")
    d.title("Project Ares · How to play", "Rule Order", "First match wins")
    d.say("Four change tickets for the core firewall. It reads rules <b>top to bottom</b> and stops at the <b>first match</b>.", 4.5)
    d.start_game(1)
    d.point("#packets .packet:nth-child(2)", 0.3)
    d.say("Each ticket has <b>test packets</b> with the verdict they should get. This guest laptop should be <b>denied</b>.", 4.5)
    d.click("[data-act=trace][data-id=p2]", 1)
    d.say("<b>Trace</b> it: rule 1, the broad staff allow, catches it first. The guest deny never gets a look. That's <b>shadowing</b>.", 5.5)
    d.click("[data-act=up][data-id=r2]", 1)
    d.say("Move the specific deny <b>above</b> the broad allow.", 3)
    d.click("[data-act=run]", 1.2)
    d.say("<b>Run all tests</b> as often as you like. All three pass.", 3)
    d.click("[data-act=commit]", 1.2)
    d.say("Pushed: 70 for every packet right, 30 for using the <b>fewest changes</b>, as in a real change window.", 5)
    d.click("[data-act=next]", 1)
    d.point(".default-line", 0.3)
    d.say("Ticket 2: this firewall's built-in default is <b>ALLOW</b>, and a deny-everything rule sits in rule 2.", 4.5)
    d.click("[data-act=toggle][data-id=r2]", 0.5)
    d.click("[data-act=run]", 1)
    d.say("Switching it off fixes browsing… and lets <b>internet RDP and guests through</b>. Two tests fail.", 5)
    d.say("Switch it back on and move it <b>down</b> instead…", 0.5)
    d.click("[data-act=toggle][data-id=r2]", 0.5)
    d.click("[data-act=down][data-id=r2]", 0.5)
    d.click("[data-act=down][data-id=r2]", 0.6)
    d.click("[data-act=run]", 1)
    d.say("The cleanup rule belongs <b>at the bottom</b>. Every test passes.", 3.5)
    d.click("[data-act=commit]", 1.5)
    d.title("Rule Order", "Your turn", "4 tickets · about 5 minutes · open rules.html", 3.5)


def spot_the_risks(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/risks.html")
    d.title("Project Ares · How to play", "Spot the Risks", "See it. Name it. Fix it.")
    d.say("A security walk-round: the office after hours, then a home office before a client call.", 4)
    d.start_game(1)
    d.say("Click anything that looks wrong. Some things only <b>look</b> risky.", 3.5)
    d.click("g.item[data-id=monitor] .hit", 0.8)
    d.say("The inspector asks two things: <b>what is the issue</b>, and <b>what is the best fix</b>.", 3.5)
    d.click("[data-act=issue] >> text=The session is unlocked", 0.8)
    d.click("[data-act=fix] >> text=Lock the screen", 1)
    d.click("g.item[data-id=sticky] .hit", 0.6)
    d.click("[data-act=issue] >> text=A password written", 0.6)
    d.click("[data-act=fix] >> text=Remove it", 1)
    d.say("A password on a sticky note: remove it, change it, and use the password manager.", 3.5)
    d.click("g.item[data-id=locked] .hit", 0.8)
    d.say("This one is a <b>locked</b> screen. That's what good looks like.", 3)
    d.click('[data-act=issue] >> text="Nothing wrong here"', 1)
    d.click("g.item[data-id=usb] .hit", 0.6)
    d.click("[data-act=issue] >> text=An unknown USB drive", 0.6)
    d.click("[data-act=fix] >> text=Hand it to IT", 1)
    d.say("A USB stick labelled ‘PAYROLL’: a classic lure. It goes to IT, unplugged.", 3.5)
    d.click("g.item[data-id=door] .hit", 0.6)
    d.click("[data-act=issue] >> text=A badge-only door", 0.6)
    d.click("[data-act=fix] >> text=Close the door", 1)
    d.point("#walk .flags", 0.3)
    d.say("Your flags build up on the left. Finish the scene when you're done.", 3)
    d.click("[data-act=finish]", 1.5)
    d.say("The review: <b>✓ found</b>, <b>red rings for missed risks</b>, and false alarms marked.", 4.5)
    d.click("g.item[data-id=whiteboard] .hit", 1)
    d.say("Every item explains itself: an admin password and the network map, on a wall visitors can see.", 5)
    d.click("[data-act=next]", 1)
    d.say("Scene 2: working from home. The camera is about to come on…", 4)
    d.title("Spot the Risks", "Your turn", "2 scenes · about 5 minutes · open risks.html", 3.5)


def secure_stack(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/stack.html?debug&sound=off")
    d.start_game(0.5)
    # The game is a phone-shaped frame: put captions beside it instead of over the goal tray.
    p.add_style_tag(content="#__cap { left: 14px; bottom: auto; top: 34%; transform: none; max-width: 236px; width: 236px; font-size: 18px; }")
    d.title("Project Ares · How to play", "Secure Stack", "Match every threat with the defence that stops it")
    d.say("An island-hopping sticker game. Each island adds new threats and new defences.", 3.5)
    d.click('[data-level="0"]', 2.5)

    def find(sticker_id: str, exclude: tuple[float, float] | None = None) -> dict:
        items = [s for s in p.evaluate("window.__stack.stickers()") if s["id"] == sticker_id and not s["frozen"]]
        if exclude:
            items.sort(key=lambda s: -((s["x"] - exclude[0]) ** 2 + (s["y"] - exclude[1]) ** 2))
        return items[0]

    def drag(a: dict, b: dict, after: float = 1.2) -> None:
        p.mouse.move(a["x"], a["y"], steps=20)
        d.wait(0.2)
        p.mouse.down()
        p.mouse.move(b["x"], b["y"], steps=26)
        d.wait(0.15)
        p.mouse.up()
        d.wait(after)

    d.say("<b>Orange and pink blobs are threats.</b> <b>Blue badges are defences.</b> Tap any sticker to read what it is.", 4)
    s = find("phish")
    p.mouse.move(s["x"], s["y"], steps=20)
    p.mouse.down()
    p.mouse.up()
    d.wait(2.5)
    d.point("#field-guide .fg-item.lit", 0.3)
    d.say("The <b>field guide</b> lights up what you tapped. It explains every sticker on the island.", 4)
    # The pile is random: pick a wrong pairing that exists in it.
    ids = {x["id"] for x in p.evaluate("window.__stack.stickers()")}
    wrong = ("pwman", "phish") if {"pwman", "phish"} <= ids else ("report", "weakpw")
    d.say("Drag a defence onto the threat it <b>really</b> stops. Let's try a wrong one first…", 3)
    drag(find(wrong[0]), find(wrong[1]), 0.5)
    d.say("Wrong drops wobble, and the crab says <b>why</b>: which threats that defence stops, and what this threat needs.", 5)
    counters = {"phish": ["report", "mfa"], "weakpw": ["pwman", "mfa"]}

    def right_pair() -> tuple[dict, dict] | None:
        items = p.evaluate("window.__stack.stickers()")
        return next(((dd, t) for t in items for dd in items if dd["id"] in counters.get(t["id"], [])), None)

    pair = right_pair()
    if pair:
        drag(pair[0], pair[1], 0.4)
    d.say("A right match pops, and the crab gives the <b>reason</b> it works.", 4)
    for _ in range(2):
        pair = right_pair()
        if pair:
            drag(pair[0], pair[1], 0.4)
    p.evaluate("document.querySelector('#fg-body').scrollTo({ top: 99999, behavior: 'smooth' })")
    d.point(".fg-pairs", 0.3)
    d.say("Each match fills in the <b>match book</b> with the reason. Quick matches build a <b>streak</b>.", 4.5)
    for _ in range(20):
        if p.evaluate("window.__stack.progress()")["phase"] != "play":
            break
        pair = right_pair()
        if not pair:
            d.wait(1.2)  # the game drops in whatever is missing
            continue
        drag(pair[0], pair[1], 0.8)
    d.wait(1.5)
    d.say("Stars are for <b>understanding</b>, not speed: three stars means one mix-up or fewer. The field notes recap every pairing.", 6)
    d.point(".notes", 0.4)
    d.wait(1.5)
    d.click('[data-go="map"]', 1.2)
    d.say("Later islands add a <b>tide</b> of new threats, <b>unidentified</b> alerts to investigate, and a storm. Don't let the pile settle above the rope.", 5.5)
    d.title("Secure Stack", "Your turn", "5 islands · open stack.html", 3.5)


SPOT_THE_PHISH_URL = "https://ares-cyber-game-remi.remiclassic.chatgpt.site/"


def spot_the_phish(d: Director) -> None:
    # Hosted separately (not in this repo): records the live site.
    p = d.page
    p.goto(SPOT_THE_PHISH_URL)
    p.wait_for_timeout(1500)
    d.title("Project Ares · How to play", "Spot the Phish", "Ares Cyber Game · Mission 01")
    d.say("Ten messages land in your inbox. A robot coach explains the evidence; you choose a safe next step.", 4.5)
    d.click("text=Start mission", 1.5)
    d.point("text=Inspect this email", 0.3)
    d.say("Open an envelope and <b>read the evidence</b>: your context, the sender, the request, and where the link really goes.", 5)
    d.point("text=Simulated link destination", 0.4)
    d.say("Compare it with your context: <b>was this expected?</b> Does the link go to the service it claims? (The site shuffles its messages, so yours may differ.)", 5)
    d.point("text=Report phishing", 0.3)
    d.say("Three choices: <b>Report phishing</b>, <b>Verify another way</b>, or <b>Safe to continue</b> (only for the known, expected workflow).", 5)
    d.click("text=Report phishing", 1.5)
    d.say("Every decision is explained, with the <b>key evidence</b>. A right call restores a node of the network.", 4.5)
    d.click("text=Restore node", 1.2)
    d.click("button:has-text('List view') >> visible=true", 0.8)
    d.click("button:has-text('Message 2') >> visible=true", 1.2)
    d.say("Next message. Unsure? <b>Show a hint</b>, or verify through a known app or a saved contact.", 4.5)
    if p.locator("text=Show a hint").count():
        d.click("text=Show a hint", 2.5)
    d.point("text=Network restored", 0.3)
    d.say("Restore all ten nodes, then test your reasoning on four new messages. Accuracy earns the stars; there's no timer.", 5)
    d.title("Spot the Phish", "Your turn", "10 messages · untimed · opens the live site", 3.5)


# ---------- remixes ----------

def type_slow(d: Director, selector: str, text: str) -> None:
    d.point(selector, 0.2)
    d.page.locator(selector).first.click()
    d.page.keyboard.type(text, delay=110)
    d.wait(0.6)


def pattern_patrol(d: Director) -> None:
    d.page.goto(f"{BASE}/patterns.html")
    d.title("Remix of RegExile · How to play", "Pattern Patrol", "Catch the attack, not the noise")
    d.say("Each level is a log excerpt: real attack lines, and benign look-alikes. Write a regex that flags the attacks <b>and nothing else</b>.", 5)
    d.start_game(1)
    d.point(".logs", 0.3)
    d.say("Lines light up as you type: <b>caught</b>, <b>missed</b> or <b>false alarm</b>.", 3.5)
    type_slow(d, "#rx", "Failed password")
    d.say("Plain words are a pattern too. All failed logins caught, no false alarms: solved.", 4)
    d.click("[data-act=next]", 1)
    d.say("Now only <b>root</b> or <b>admin</b>, because ordinary users go to the help desk.", 3.5)
    type_slow(d, "#rx", "Failed password for (root|admin)")
    d.point(".logs .false", 0.3)
    d.say("<b>False alarm:</b> “admin” also matches a training account called administrator-training.", 4.5)
    d.page.keyboard.type("\\b", delay=150)
    d.wait(0.8)
    d.say("Add a word boundary <b>\\b</b> and the noise is gone. That's detection engineering.", 4.5)
    d.title("Pattern Patrol", "Your turn", "8 detections · open patterns.html", 3.5)


def port_authority(d: Director) -> None:
    d.page.goto(f"{BASE}/ports.html")
    d.title("Remix of Portflow · How to play", "Port Authority", "Every port tells you who is knocking")
    d.say("Connections arrive like ships, each flying a <b>port number</b>. The harbour rules are on the left.", 4.5)
    d.start_game(1.2)
    d.say("First: which service uses port 443?", 2.5)
    d.click("[data-service=https]", 1)
    d.say("HTTPS from the internet to the web server: the policy allows it.", 3)
    d.click("[data-action=allow]", 2)
    d.click("[data-next]", 1.5)
    d.say("Port 23 from the office to the core switch…", 2.5)
    d.click("[data-service=telnet]", 1)
    d.say("Telnet. Let's just allow it…", 2.5)
    d.click("[data-action=allow]", 1.5)
    d.say("No: Telnet sends the admin password in cleartext. The policy says <b>upgrade it to SSH</b>.", 5)
    d.say("Same port can be fine from the VPN and forbidden from the internet. Read where each ship comes from.", 4.5)
    d.title("Port Authority", "Your turn", "15 ships · open ports.html", 3.5)


def confidence_board(d: Director) -> None:
    d.page.goto(f"{BASE}/board.html")
    d.title("Remix of Trivialoot · How to play", "Confidence Board", "Know what you know")
    d.say("Six categories, 24 questions. The twist: every answer carries a <b>confidence wager</b>.", 4.5)
    d.start_game(1)
    d.click('[data-tile="1:2"]', 1.2)
    d.say("Which MFA resists a fake sign-in page that relays your codes?", 3.5)
    d.click('[data-choice="3"]', 0.8)
    d.point(".confs", 0.3)
    d.say("Now, how sure are you? “Certain” wins 2× but loses 6×. Only use it if you'd be right 9 times in 10.", 5)
    d.click('[data-conf="sure"]', 0.6)
    d.click("[data-lock]", 1.5)
    d.say("Right, at “Sure”: +450. Every answer explains itself.", 4)
    d.click("[data-back]", 1)
    d.point("#side .cal", 0.3)
    d.say("Your <b>calibration</b> builds up on the left: how often you're right at each confidence level.", 4.5)
    d.title("Confidence Board", "Your turn", "24 questions · open board.html", 3.5)


def chain_breaker(d: Director) -> None:
    d.page.goto(f"{BASE}/chain.html?debug")
    d.title("Remix of Cylitaire · How to play", "Chain Breaker", "Rebuild it. Then break it early.")
    d.say("Each incident is a shuffled deck: one card for each link of the cyber kill chain.", 4)
    d.start_game(1)
    d.point(".card.big", 0.3)
    d.say("Turn a card over and <b>lay it on its link</b>.", 3)
    top = d.page.evaluate("window.__chain.topStage()")
    d.click(f'[data-stage="{(top + 3) % 7}"]', 1.2)
    d.say("A wrong link wobbles, and tells you whether this step happens earlier or later.", 4)
    for _ in range(7):
        top = d.page.evaluate("window.__chain.topStage()")
        if top is None:
            break
        d.click(f'[data-stage="{top}"]', 0.5)
    d.say("The chain is rebuilt. Now choose the control that <b>breaks it earliest</b>.", 4)
    best = d.page.evaluate("window.__chain.bestBreak()")
    d.click(f'[data-break="{best}"]', 1.5)
    d.say("Broken at Delivery: every link after it never happens. Backups, by contrast, break nothing; they help you recover.", 5.5)
    d.title("Chain Breaker", "Your turn", "3 incidents · open chain.html", 3.5)


def tactic_orbit(d: Director) -> None:
    d.page.goto(f"{BASE}/orbit.html?debug")
    d.title("Remix of Astro-Defense · How to play", "Tactic Orbit", "Name the tactic. Raise the shield.")
    d.say("Ships carry ATT&CK <b>techniques</b> toward the station. It's ringed by eight <b>tactic</b> shields.", 4.5)
    d.start_game(3)
    d.point("#intel .case-title", 0.3)
    d.say("Select a ship to read its intel, then raise the shield for the tactic it serves.", 4)
    tactics = d.page.evaluate("window.__orbit.selectedTactics()") or ["initial"]
    d.click(f'.ring [data-tactic="{tactics[0]}"]', 1.5)
    d.say("Shield up. Calm mode makes ships wait, so it's about knowing, not reflexes.", 4)
    d.wait(3)
    tactics = d.page.evaluate("window.__orbit.selectedTactics()")
    if tactics:
        wrong = "exfil" if "exfil" not in tactics else "initial"
        d.click(f'.ring [data-tactic="{wrong}"]', 1.5)
        d.say("Wrong shield: the intel explains what this step achieves for the attacker.", 4)
        d.click(f'.ring [data-tactic="{tactics[0]}"]', 1.5)
    d.say("Some techniques serve several tactics, like a scheduled task, and any of them counts.", 4.5)
    d.title("Tactic Orbit", "Your turn", "3 waves · open orbit.html", 3.5)


def blind_spots(d: Director) -> None:
    d.page.goto(f"{BASE}/blindspots.html")
    d.title("Remix of Threat Modeler · How to play", "Blind Spots", "You can't stop what you can't see")
    d.say("Nine points of detection budget. Place sensors on the map, then a red team runs three attack paths.", 4.5)
    d.start_game(1)
    for sensor in ["egress", "dbaudit", "fsaudit"]:
        d.click(f'[data-sensor="{sensor}"]', 0.6)
    d.say("Let's watch the exits: egress, database and file auditing…", 3.5)
    d.click("[data-run]", 8.5)
    d.say("Every path was only seen once the attacker was already inside: the exits catch thieves on the way out, after the damage.", 5)
    d.point(".verdict", 0.3)
    d.say("The debrief shows the best plan for this budget: see attacks <b>early</b>, and <b>twice</b>.", 4.5)
    d.title("Blind Spots", "Your turn", "one plan, many tries · open blindspots.html", 3.5)


# ---------- the original Ares practices ----------

def dismiss_walkthrough(d: Director) -> None:
    """Games open a "How to play" walkthrough when play starts; tours skip past it."""
    d.wait(0.4)
    if d.page.locator(".ftue-modal").count():
        skip = d.page.locator('.ftue-btn[data-do="skip"]')
        d.click('.ftue-btn[data-do="skip"]' if skip.count() else '.ftue-btn[data-do="start"]', 0.8)


def opt(d: Director, selector: str, after: float = 1.0) -> bool:
    """Click if it shows up; tours keep going if a step is not there."""
    dismiss_walkthrough(d)
    loc = d.page.locator(f"{selector} >> visible=true").first
    try:
        loc.wait_for(timeout=3000)
        loc.scroll_into_view_if_needed(timeout=2000)
        d.wait(0.3)
    except Exception:
        return False
    box = loc.bounding_box()
    if not box:
        return False
    d.page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=26)
    d.wait(0.35)
    d.page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    d.wait(after)
    return True


def opt_point(d: Director, selector: str) -> None:
    dismiss_walkthrough(d)
    loc = d.page.locator(f"{selector} >> visible=true").first
    try:
        loc.wait_for(timeout=2000)
        loc.scroll_into_view_if_needed(timeout=2000)
        box = loc.bounding_box()
        if box:
            d.page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=26)
            d.wait(0.3)
    except Exception:
        pass


def network_defense(d: Director) -> None:
    d.page.goto(f"{BASE}/network-defense.html?seed=demo")
    d.title("Project Ares · How to play", "Network Defense", "Keep Finance Online")
    d.say("It opens inside a mock course page, as it would in the Ares platform.", 3)
    opt(d, "text=Start practice", 1.5)
    d.say("Protect the network <b>and</b> keep services available. Every action has a visible consequence and a short explanation.", 5)
    opt(d, "button:has-text('Skip guide')", 1.2)
    opt_point(d, "button:has-text('Inspect 20')")
    d.say("Spend action points on <b>Inspect</b>, <b>Access rule</b>, <b>Add route</b> or <b>Revise</b>.", 4.5)
    opt(d, "button:has-text('Inspect 20')", 1.2)
    d.say("Traffic starts <b>amber</b>: needs review. Inspecting reveals evidence; your judgement turns it <b>cyan</b> (permitted) or <b>red</b> (violation).", 5.5)
    opt_point(d, "button:has-text('Launch wave')")
    d.say("Launch the wave and watch traffic flow. Blocking everything never wins: Finance still has to get its invoices.", 5)
    opt(d, "button:has-text('Launch wave')", 4)
    d.say("Three rounds: establish, review, recover. Then a debrief replays your key decisions.", 4.5)
    d.title("Network Defense", "Your turn", "3 rounds · about 5 minutes · open network-defense.html", 3.5)


def phishing_drill(d: Director) -> None:
    d.page.goto(f"{BASE}/phishing.html?seed=demo")
    d.title("Project Ares · How to play", "Phishing Speed Drill", "The Payroll Request")
    d.say("Eight messages in three batches. The first one is guided and untimed.", 4)
    opt(d, "button:has-text('Start the drill')", 1.2)
    opt_point(d, ".inspector, [class*=inspector]")
    d.say("<b>Inspect the cues</b>: sender, link, request and tone. Pick up to two as evidence.", 4.5)
    opt(d, "button:has-text('Sender')", 1.5)
    d.say("The sender is <b>acme-payrol1</b>, with a 1 for an l: a look-alike domain.", 4)
    opt(d, "button:has-text('Link')", 1.5)
    opt_point(d, "button:has-text('Report phishing')")
    d.say("Then decide: <b>Report phishing</b>, <b>Mark safe</b>, or <b>Verify first</b> through a trusted channel.", 4.5)
    opt(d, "button:has-text('Report phishing')", 2)
    d.say("Feedback covers every cue. Reporting, allowing or verifying <b>everything</b> stays below 60%.", 5)
    d.title("Phishing Speed Drill", "Your turn", "8 messages · 3–5 minutes · open phishing.html", 3.5)


def incident_triage(d: Director) -> None:
    d.page.goto(f"{BASE}/triage.html?seed=demo")
    d.title("Project Ares · How to play", "Incident Triage Race", "The Busy Morning")
    d.say("Six alerts are waiting and only <b>two analysts</b> are free. A loud alert may be routine; a quiet one may sit on a critical system.", 5.5)
    opt(d, "button:has-text('Start shift')", 1.2)
    opt_point(d, "#queue")
    d.say("Select an alert to see its <b>timeline</b>, the asset it affects, and how confident the evidence is.", 4.5)
    opt(d, "#queue .alert-card", 1.5)
    opt_point(d, "#details")
    d.say("Read the evidence, then rank it: <b>Immediate</b>, <b>Investigate</b> or <b>Monitor</b> (keys 1–3).", 4.5)
    opt(d, "button:has-text('Immediate')", 1.2)
    d.say("Pick the justification that best supports your call, and <b>link</b> alerts that are the same incident.", 4.5)
    opt_point(d, "button:has-text('Submit triage')")
    d.say("Two updates arrive during the shift. When the evidence changes, revise. Speed is shown, but never scored.", 5)
    d.title("Incident Triage Race", "Your turn", "3 rounds · 4–5 minutes · open triage.html", 3.5)


def privilege_path(d: Director) -> None:
    d.page.goto(f"{BASE}/privilege.html?seed=demo")
    d.title("Project Ares · How to play", "Privilege Path Puzzle", "Who can read payroll?")
    d.say("An access map of people, nested groups and grants. One question: <b>who can reach the payroll files?</b>", 5)
    opt(d, "button:has-text('Start')", 1.5)
    opt_point(d, ".react-flow, [class*=flow]")
    d.say("A user acts as every group they belong to, nested groups included. A grant gives a group Read or Write.", 5)
    opt(d, "button:has-text('Alex Chen · Read · Payroll')", 1)
    d.say("Pick an access check and <b>predict</b> whether it should be allowed…", 3.5)
    opt(d, "button:has-text('Test access')", 2)
    d.say("…then <b>test</b> it: the route lights up across the map, showing exactly why.", 4.5)
    opt_point(d, "button:has-text('Verify fix')")
    d.say("Make the <b>smallest</b> change that fixes it, then <b>verify</b> every check with a before-and-after table.", 5)
    d.title("Privilege Path Puzzle", "Your turn", "3 puzzles · about 5 minutes · open privilege.html", 3.5)


def soc_dashboard(d: Director) -> None:
    d.page.goto(f"{BASE}/soc.html?seed=demo")
    d.title("Project Ares · How to play", "SOC Dashboard Challenge", "A Strange Login")
    d.say("One incident, in depth. Same opening signals, but it could be a compromise or approved audit work.", 5)
    opt(d, "button:has-text('Open the case')", 1.5)
    d.say("Three evidence panels: <b>login</b>, <b>endpoint</b> and <b>network</b>.", 4)
    opt_point(d, "button:has-text('MFA record')")
    d.say("Requesting more evidence costs <b>case minutes</b>, and the transfer keeps running: 80 MB a minute.", 4.5)
    opt(d, "button:has-text('MFA record')", 2)
    opt_point(d, "button:has-text('Contain')")
    d.say("Then respond: <b>Monitor</b>, <b>Investigate</b>, <b>Contain</b>, <b>Escalate</b> or <b>Stand down</b>, citing your evidence.", 5)
    d.say("Decisions are graded on what you knew at the time, never on the hidden truth.", 4.5)
    d.title("SOC Dashboard Challenge", "Your turn", "up to 3 decisions · 4–6 minutes · open soc.html", 3.5)


def cyber_dispatch(d: Director) -> None:
    d.page.goto(f"{BASE}/dispatch.html?seed=demo")
    d.title("Project Ares · How to play", "Cyber Dispatch", "First Shift")
    d.say("Three colleagues will report something odd. You take each call.", 4)
    opt(d, "button:has-text('Start shift')", 1.5)
    d.say("A report comes in: an <b>unexpected MFA prompt</b>.", 3)
    opt(d, "button:has-text('Unexpected MFA prompt')", 1.5)
    d.say("<b>Ask questions</b> to record evidence. Useful ones reveal facts; irrelevant ones only cost shift minutes.", 5)
    d.say("Then set a <b>priority</b>, give an approved <b>next step</b>, and <b>hand off</b> to the right analyst.", 5)
    d.say("Urgent reports have a deadline for a safe next step. Harm is visible, and recoverable.", 4.5)
    d.title("Cyber Dispatch", "Your turn", "3 reports · about 5 minutes · open dispatch.html", 3.5)


def query_hunt(d: Director) -> None:
    d.page.goto(f"{BASE}/queryhunt.html?seed=demo")
    d.title("Project Ares · How to play", "Query Hunt", "Unusual Access")
    d.say("An alert fired overnight. Investigate it with SQL, running locally in your browser.", 4.5)
    opt(d, "button:has-text('Start the investigation')", 1.5)
    d.say("<b>Guided blocks</b> build the query for you, and you see the SQL they make. Or switch to <b>Write SQL</b>.", 5)
    opt(d, "button:has-text('Login events')", 0.7)
    opt(d, "button:has-text('Failed attempts')", 0.7)
    opt(d, "button:has-text('In the alert window')", 0.7)
    opt(d, "button:has-text('Oldest first')", 0.7)
    opt(d, "button:has-text('Run query')", 2)
    d.say("Running a query never grants evidence on its own: <b>pin</b> what the result shows, and <b>explain</b> the finding.", 5)
    d.say("Five challenges build to a conclusion you must support with evidence.", 4)
    d.title("Query Hunt", "Your turn", "5 challenges · about 10 minutes · open queryhunt.html", 3.5)


def cloud_command(d: Director) -> None:
    d.page.goto(f"{BASE}/cloud.html?seed=demo")
    d.title("Project Ares · How to play", "Cloud Command", "First Orbit")
    d.say("Fly to three orbital checkpoints: a traffic surge, a quiet period and an access review.", 4.5)
    opt(d, "button:has-text('Start mission')", 1.5)
    d.say("Diagnostic chips are your <b>evidence</b>. Steer with the arrow keys, or let <b>autopilot</b> fly the leg.", 4.5)
    opt(d, "button:has-text('Let autopilot fly this leg')", 7)
    d.say("At each checkpoint, inspect the service evidence, compare changes, then choose and justify one.", 5)
    d.say("Capacity only helps where it is the constraint, and narrowing access must keep the task working.", 5)
    d.title("Cloud Command", "Your turn", "3 checkpoints · about 5 minutes · open cloud.html", 3.5)


def mfa_fatigue(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/mfa.html")
    d.title("Project Ares · How to play", "MFA Fatigue", "Only approve what you started")
    d.say("An attacker already has your password. All they need now is <b>one tap</b> on your phone.", 4.5)
    d.start_game(1.2)
    d.point(".context", 0.3)
    d.say("On the left: <b>what you are doing right now</b>, where, and the number your sign-in screen shows.", 4.5)
    d.point("#push", 0.3)
    d.say("On the phone: the <b>app</b>, the <b>location</b> and the <b>number</b> on the push.", 3.5)
    d.say("You are signing in to mail at your desk, and the numbers match. It's yours: <b>Approve</b>.", 3.5)
    d.click("[data-resp=approve]", 1.2)
    d.say("Every answer is explained with the clue that settles it.", 3)
    d.click("[data-act=next]", 1)
    d.click("[data-resp=approve]", 0.8)
    d.click("[data-act=next]", 1)
    d.point("#push", 0.3)
    d.say("10:05, a VPN sign-in from another country, and <b>you weren't signing in</b>.", 4)
    d.click("[data-resp=report]", 1.2)
    d.say("<b>Report</b> denies it <b>and</b> tells security, so they can reset your password. Deny alone leaves the attacker trying.", 5)
    d.click("[data-act=next]", 1)
    d.say("Lunch. Laptop locked at your desk. Then the phone starts buzzing.", 3.5)
    d.click("[data-resp=report]", 0.8)
    d.click("[data-act=next]", 0.8)
    d.click("[data-resp=report]", 0.8)
    d.say("Prompt after prompt: this is <b>push bombing</b>. The attacker hopes you'll approve one just to make it stop.", 4.5)
    d.click("[data-act=next]", 1)
    d.point("#sms", 0.3)
    d.say("Now a text from “IT” telling you to approve. <b>Real IT never asks you to approve a prompt you didn't start.</b>", 5)
    d.click("[data-resp=report]", 1.5)
    d.click("[data-act=next]", 1)
    d.say("Back at your desk, signing in to HR, and the number matches. After a storm it's tempting to deny everything…", 4.5)
    d.say("…but <b>denying your own sign-ins locks you out of your work</b>. Approve it.", 3.5)
    d.click("[data-resp=approve]", 1)
    d.click("[data-act=next]", 1)
    d.point("#push-number", 0.3)
    d.say("You <b>are</b> signing in to Chat, but the phone shows 64 and your screen shows 19. Someone else signed in at the same moment.", 5.5)
    d.click("[data-resp=report]", 1.5)
    d.click("[data-act=next]", 1)
    d.point("#push-number", 0.3)
    d.say("The next push matches, <b>19 and 19</b>. That one is yours.", 3.5)
    d.click("[data-resp=approve]", 1)
    d.click("[data-act=next]", 1)
    d.say("The evening round has <b>no hints</b>. Skipping ahead through it…", 2)
    for key in ["a", "a", "a", "r", "r", "r"]:
        p.keyboard.press(key)
        d.wait(0.5)
        p.keyboard.press("n")
        d.wait(0.6)
    p.wait_for_selector(".debrief")
    d.wait(0.8)
    d.say("The debrief: did you secure the day <b>and</b> get your own work done?", 4)
    d.point(".replay", 0.4)
    d.say("Every prompt is replayed with its clues: the time, the place, “you weren't signing in”, a number that doesn't match.", 5)
    d.say("<b>Approve everything</b> gets you breached. <b>Deny everything</b> blocks your own day. Context is the evidence.", 5)
    d.title("MFA Fatigue", "Your turn", "15 prompts · about 5 minutes · open mfa.html", 3.5)


def patch_tuesday(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/patch.html")
    d.title("Project Ares · How to play", "Patch Tuesday", "Five vulnerabilities. Budget for three.")
    d.say("Every month, more vulnerabilities than you can patch. You choose <b>which three</b> get fixed.", 4.5)
    d.start_game(1.2)
    d.point(".vulns", 0.3)
    d.say("Each card shows four signals: <b>severity</b>, <b>exposure</b>, <b>exploit status</b> and <b>asset value</b>.", 4.5)
    d.point(".legend", 0.3)
    d.say("Internet-facing beats internal. <b>Exploited in the wild</b> beats public proof-of-concept code, which beats no exploit.", 5)
    d.point('[data-vuln="FH-2611-01"]', 0.3)
    d.say("The HR server is a <b>9.8 critical</b>. That looks like the obvious first pick…", 3.5)
    d.click('[data-vuln="FH-2611-01"]', 0.6)
    d.say("…so let's patch it, plus the exploited VPN and the exploited booking site.", 3)
    d.click('[data-vuln="FH-2611-02"]', 0.5)
    d.click('[data-vuln="FH-2611-05"]', 0.6)
    d.click("[data-act=commit]", 1.5)
    d.say("Then the month plays out. Every card shows what happened, and why.", 3.5)
    d.point(".vuln.done.out-breach", 0.3)
    d.say("Webmail had public exploit code and faced the internet. It got hit. The 9.8 was internal with no exploit, so it could have waited.", 6)
    d.say("<b>Patching the biggest number first loses.</b> Risk is how likely, times how bad.", 4)
    d.click("[data-act=next]", 1.2)
    d.say("Round 2: <b>inside the walls</b>. An internal bug matters once an attacker has an account.", 4.5)
    for v in ["FH-2611-06", "FH-2611-08", "FH-2611-09"]:
        d.click(f'[data-vuln="{v}"]', 0.5)
    d.say("Domain controller, remote support tool, patient records. The critical on the brochure site can wait.", 4.5)
    d.click("[data-act=commit]", 1.5)
    d.say("All three match the best plan: <b>100% of the month's risk removed</b>.", 3.5)
    d.click("[data-act=next]", 1.2)
    d.say("The final round has <b>no hints</b>. You weigh all four signals yourself.", 3.5)
    for v in ["FH-2611-13", "FH-2611-12", "FH-2611-15"]:
        d.click(f'[data-vuln="{v}"]', 0.5)
    d.click("[data-act=commit]", 1.5)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief replays every choice, and how often you avoided the <b>severity trap</b>.", 4.5)
    d.title("Patch Tuesday", "Your turn", "3 rounds · about 5 minutes · open patch.html", 3.5)


def shadow_it(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/shadowit.html")
    d.title("Project Ares · How to play", "Shadow IT", "Find it. Then decide.")
    d.say("Teams have been adopting their own tools. Walk the office floor and find the ones IT doesn't know about.", 4.5)
    d.start_game(1.2)
    d.point("#floor-view .scene", 0.3)
    d.say("Click anything on the floor to inspect it. <b>Some of these tools are sanctioned</b>: leave those alone.", 4.5)
    d.click('g.item[data-id="personal-share"]', 1)
    d.say("A personal cloud drive in Sales. Read the evidence: data, owner, why they use it, and the sanctioned option.", 5)
    d.click('[data-act=fact][data-value="owner"]', 1)
    d.say("Pick the fact that <b>decides it</b>: it belongs to a person, not the company, so it can never be approved.", 4.5)
    d.point(".decisions", 0.3)
    d.say("Four choices: <b>Block</b>, <b>Approve</b> with conditions, <b>Migrate</b> to the sanctioned tool, or <b>Leave</b> it as is.", 4.5)
    d.click('[data-act=decide][data-value="migrate"]', 1.2)
    d.say("Migrate: Sales keeps working and customer data comes back under company control.", 4)
    d.point(".meter.risk", 0.3)
    d.say("Every call moves two meters: <b>Risk</b> and <b>Team productivity</b>.", 3.5)
    d.click('g.item[data-id="saas-nosso"]', 0.8)
    d.click('[data-act=fact][data-value="alt"]', 0.6)
    d.say("Marketing's project board has no SSO. Let's just <b>block</b> it…", 3)
    d.click('[data-act=decide][data-value="block"]', 1.2)
    d.say("Productivity drops: nine people lose the tool they plan in every day, and nothing replaces it. Approving it with SSO was the better call.", 6)
    d.say("<b>Blocking everything loses.</b> So does approving everything.", 3.5)
    d.click('g.item[data-id="smart-speaker"]', 0.8)
    d.click('[data-act=fact][data-value="mic"]', 0.6)
    d.say("An always-on microphone in the boardroom, on the corporate Wi-Fi. This one gets blocked.", 4)
    d.click('[data-act=decide][data-value="block"]', 1)
    for item, fact in [("ai-tool", "terms"), ("usb-nas", "data"), ("macro", "dest")]:
        d.click(f'g.item[data-id="{item}"]', 0.5)
        d.click(f'[data-act=fact][data-value="{fact}"]', 0.4)
        d.click('[data-act=decide][data-value="migrate"]', 0.6)
    d.say("The AI chatbot, the USB backup box and the macro all move to sanctioned tools.", 3.5)
    d.click("[data-act=finish]", 1.5)
    d.say("The debrief: your score, both meters, and the deciding fact behind every call.", 4.5)
    d.title("Shadow IT", "Your turn", "9 things to find · about 6 minutes · open shadowit.html", 3.5)


def _alert_truths() -> dict[str, str]:
    # Map each alert's log line to "threat" or "noise", read from the game's own content file.
    import re
    src = (ROOT / "src" / "alerts" / "data.ts").read_text(encoding="utf-8")
    return {m.group(1): m.group(2) for m in re.finditer(r'text: "([^"]*)",\s*evidence: "[^"]*",\s*truth: "(threat|noise)"', src)}


def alert_or_noise(d: Director) -> None:
    p = d.page
    truths = _alert_truths()
    p.goto(f"{BASE}/alerts.html?seed=demo")
    d.title("Project Ares · How to play", "Alert or Noise", "Escalate the threats. Dismiss the noise.")
    d.say("Sixty seconds on the SOC console. Alerts keep coming, and most of them are noise.", 4.5)
    d.start_game(1.2)
    d.point(".alert-card", 0.3)
    d.say("Three guided alerts first, with the clock paused. The <b>highlight</b> shows the evidence that decides it.", 4.5)
    d.say("One outside address trying <b>58 accounts</b>, and one got in. That's password spraying: <b>Escalate</b>.", 4.5)
    d.click("[data-call=escalate]", 1.5)
    d.click("[data-act=next]", 1)
    d.say("A nightly backup that ran on schedule. Nothing for an analyst to do: <b>Dismiss</b>.", 3.5)
    d.click("[data-call=dismiss]", 1.2)
    d.click("[data-act=next]", 1)
    d.say("“Impossible travel”, but the second country is <b>the company's own VPN exit</b>. A known false positive.", 4.5)
    d.click("[data-call=dismiss]", 1.2)
    d.point("#queue-meter", 0.3)
    d.say("Watch the <b>analyst queue</b>. Every escalation adds a case. Escalate everything and the analysts are swamped.", 4.5)
    d.click("[data-act=next]", 0.6)
    d.say("Live: <b>←</b> dismiss, <b>→</b> escalate. Take too long and the alert ages out, and a missed threat costs the most.", 0)
    last, n, wasted = "", 0, False
    captions = {3: "", 6: "Read the evidence, not the alert type. Most threats have a look-alike that's harmless.",
                11: "", 15: "Swamped analysts slow down: a caught threat is worth less, and a wasted escalation costs more."}
    for _ in range(400):
        if p.locator("#debrief-title").count():
            break
        card = p.locator(".alert-card:not(.empty) .line")
        text = card.first.inner_text().strip() if card.count() else ""
        if text and text != last:
            last = text
            d.wait(1.1)
            truth = truths.get(text, "noise")
            call = "escalate" if truth == "threat" else "dismiss"
            if n >= 8 and truth == "noise" and not wasted:
                call, wasted = "escalate", True  # one wasted escalation, so the debrief has something to show
            p.keyboard.press("ArrowRight" if call == "escalate" else "ArrowLeft")
            n += 1
            if n in captions:
                d.say(captions[n])
        d.wait(0.2)
    p.wait_for_selector("#debrief-title", timeout=30000)
    d.say("", 0)
    d.wait(1)
    d.say("The debrief: points against the best possible, and your <b>accuracy</b> kept separately.", 4.5)
    d.point("#debrief .panel:nth-of-type(2)", 0.4)
    d.say("Every missed threat and wasted escalation is listed with its log line, the evidence and why.", 5)
    d.say("<b>Escalate everything</b> buries the analysts. <b>Dismiss everything</b> misses the attack. Both lose.", 5)
    d.title("Alert or Noise", "Your turn", "60 seconds · or a 30-second round · open alerts.html", 3.5)


def breach_timeline(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/timeline.html?debug")
    d.title("Project Ares · How to play", "Breach Timeline", "Rebuild it. Then stop it earlier.")
    d.say("An incident's log arrives <b>shuffled</b>. Put it back in order, then find where it could have been stopped first.", 5)
    d.start_game(1.2)
    d.point("#tl", 0.3)
    d.say("Some timestamps are <b>partial or missing</b>, so you can't just sort by time.", 4)
    d.say("Work out what each step <b>needed first</b>: nobody can sign in with a password that hasn't been stolen yet.", 5)
    d.point(".ev:nth-child(3) .grip", 0.3)
    d.say("Drag cards, or use <b>▲ ▼</b>.", 2)
    for _ in range(2):
        d.click(".ev:nth-child(3) [data-move='-1']", 0.6)
    d.click("[data-act=check]", 1.5)
    d.say("<b>Check order</b> says how many clues fit and rings the two cards that clash. You get three checks.", 5)
    d.say("Skipping ahead to the solved order…", 1.5)
    p.evaluate("() => window.__timeline.solve()")
    d.wait(1.2)
    d.click("[data-act=check]", 1.5)
    d.point(".controls", 0.3)
    d.say("Now choose the <b>one control</b> that would have stopped the attack earliest.", 4)
    d.say("Mail filtering? The email came from a supplier's real, hijacked mailbox, so the filter had nothing to flag.", 5)
    d.click("[data-control=mfa]", 0.8)
    d.say("MFA: the attacker has the password, but not the phone.", 3)
    d.click("[data-mark=pp3]", 1)
    d.say("Mark the step it stops with <b>✂ Stops here</b>. Everything after it never happens.", 4)
    d.click("[data-act=lock]", 1.5)
    d.say("Earliest stop. The feedback compares all five controls: EDR or egress monitoring would also work, but <b>days later</b>.", 5.5)
    d.point(".what-happened", 0.4)
    d.say("Each incident ends with a short <b>what happened</b> story.", 4)
    d.say("Later incidents beat the “big” answers. In a push storm, <b>MFA doesn't stop it</b>, so you have to find what does.", 5)
    d.title("Breach Timeline", "Your turn", "3 incidents · or 60 seconds with ?mode=quick · open timeline.html", 3.5)


def password_forge(d: Director) -> None:
    p = d.page

    def type_pw(text: str, clear: bool = True) -> None:
        d.click("#pw", 0.3)
        if clear:
            p.keyboard.press("Control+A")
            p.keyboard.press("Backspace")
        p.keyboard.type(text, delay=110)
        d.wait(0.8)

    p.goto(f"{BASE}/forge.html")
    d.title("Project Ares · How to play", "Password Forge", "Length beats symbols")
    d.say("Build passwords while a <b>cracker panel</b> estimates how long each one would last. Use made-up passwords only, never a real one.", 5)
    d.start_game(1.2)
    d.say("Challenge 1: a password the <b>smart cracker</b> needs at least a year to guess.", 3.5)
    type_pw("P@ssw0rd!")
    d.point("#live-panels", 0.3)
    d.say("Capitals, swaps, a symbol… and it falls <b>instantly</b>. The cracker undoes every swap you know.", 5)
    d.say("The breakdown shows <b>how</b> it was guessed: a common password, letter swaps, a symbol on the end.", 4.5)
    type_pw("tundra velvet quiver")
    d.say("Three uncommon words: much better, but still short of a year.", 3.5)
    type_pw(" pickle", clear=False)
    d.say("Add a fourth word: <b>thousands of years</b>. No symbols needed. Each random word multiplies the guesses.", 5)
    d.click("[data-act=lock]", 1.5)
    d.click("[data-act=next]", 1.2)
    d.say("Then <b>pick the strongest</b>: the symbols and the keyboard walk all fall fast.", 4)
    d.click("[data-option=phrase]", 1.5)
    d.say("Every answer shows the cracker's evidence for each option.", 3.5)
    d.click("[data-act=next]", 1.2)
    d.say("Why does <b>P@ssw0rd2026!</b> fall instantly?", 3)
    d.click("[data-option=habits]", 1.5)
    d.say("Each piece is a habit crackers try first. More symbols or a moved capital barely help, and the game shows why.", 5)
    d.click("[data-act=next]", 1.2)
    d.click("[data-option=random]", 1.2)
    d.click("[data-act=next]", 1.2)
    d.point("#bench", 0.3)
    d.say("<b>The reuse trap.</b> A long, random password, leaked from a shopping site, and also used at work.", 5)
    d.click("[data-option=unique]", 1.5)
    d.say("Credential stuffing doesn't crack anything: it replays the leaked password. <b>Unique passwords and MFA</b> beat it.", 5.5)
    d.click("[data-act=next]", 1.2)
    d.say("The last build: survive the smart cracker for <b>100 years</b>.", 3)
    type_pw("ostrich canyon velvet quiver mosaic")
    d.click("[data-act=lock]", 1.5)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief shows your habits and the patterns in your passwords. The passwords themselves are <b>never saved or sent</b>.", 5)
    d.title("Password Forge", "Your turn", "6 challenges · about 6 minutes · open forge.html", 3.5)


def least_privilege(d: Director) -> None:
    p = d.page

    def grant(item: str, value: str, after: float = 0.6) -> None:
        d.click(f'[data-act=set][data-id="{item}"][data-value="{value}"]', after)

    p.goto(f"{BASE}/access.html")
    d.title("Project Ares · How to play", "Least Privilege", "Enough to work, nothing more")
    d.say("You run the access desk. Each request, grant the <b>smallest set of access</b> that still lets the person do their job.", 5)
    d.start_game(1.2)
    d.point("#tasks", 0.3)
    d.say("Start with the <b>task list</b>, not with what was asked for. What does this person actually need to do?", 4.5)
    d.point("#catalogue", 0.3)
    d.say("Each row is a <b>role</b> or a single <b>right</b>. Set it to No, time-limited or Permanent.", 4)
    grant("role-ap-clerk", "perm", 1)
    d.say("A new accounts clerk: the clerk role covers both tasks. Nothing more is needed.", 3.5)
    d.click("[data-act=commit]", 1.5)
    d.say("Then the <b>week plays out</b>: every task either works or is blocked.", 4)
    d.click("[data-act=next]", 1.2)
    d.say("A <b>role change</b>: from warehouse supervisor to customer service.", 3)
    grant("role-warehouse-supervisor", "none", 0.8)
    d.say("Moving roles means <b>removing</b> the old access, not just adding the new.", 3.5)
    grant("role-cs-agent", "perm", 0.8)
    d.click("[data-act=commit]", 1.5)
    d.click("[data-act=next]", 1.2)
    d.say("A contractor, here for a few weeks. Let's be generous: a staff developer role and production admin, permanent…", 4.5)
    grant("role-staff-developer", "perm", 0.5)
    grant("right-production-admin", "perm", 0.8)
    d.click("[data-act=commit]", 1.8)
    d.point("#verdict", 0.3)
    d.say("The work gets done, but every extra grant meets an <b>incident</b>: a phish, a slip, an account nobody closed.", 5.5)
    d.say("<b>Granting everything loses.</b> So does granting nothing: the work is blocked.", 4)
    d.click("[data-act=next]", 1.2)
    d.say("A senior manager asks for far more than the task needs. One report, for one week: <b>time-limit it</b>.", 4.5)
    grant("right-reports-read", "timed", 0.8)
    d.click("[data-act=commit]", 1.5)
    d.click("[data-act=next]", 1.2)
    d.say("A 2 a.m. emergency: <b>break-glass</b> admin on one database, expiring by itself.", 4)
    grant("right-orderdb-admin", "timed", 0.8)
    d.click("[data-act=commit]", 1.5)
    d.click("[data-act=next]", 1.2)
    d.say("The final request has <b>no hints</b>.", 2.5)
    grant("role-cs-agent", "none", 0.5)
    grant("role-billing-specialist", "perm", 0.5)
    grant("right-refunds-write", "timed", 0.6)
    d.click("[data-act=commit]", 1.5)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief replays every grant: what worked, what was blocked, and what each extra right cost.", 5)
    d.title("Least Privilege", "Your turn", "6 requests · about 6 minutes · open access.html", 3.5)


def insider_or_accident(d: Director) -> None:
    p = d.page

    def case(checks: list[str], cls: str, cite: list[str], resp: str, pace: float = 0.5) -> None:
        for source in checks:
            d.click(f'[data-act=check][data-id="{source}"]', pace)
        d.click(f'[data-act=classify][data-id="{cls}"]', pace)
        for source in cite:
            d.click(f'[data-act=cite][data-id="{source}"]', pace * 0.7)
        d.click(f'[data-act=respond][data-id="{resp}"]', pace)
        d.click("[data-act=file]", 1.2)

    p.goto(f"{BASE}/insider.html")
    d.title("Project Ares · How to play", "Insider or Accident", "Read the context before you judge the person")
    d.say("Six data-loss alerts, each naming a colleague. Was it a mistake, a broken process, a shortcut, theft, or someone else using their account?", 5.5)
    d.start_game(1.2)
    d.say("You have a <b>shared pool of checks</b>. Each one opens an evidence source and reveals one fact.", 4)
    d.click('[data-act=check][data-id="log"]', 1)
    d.say("The audit log says <b>what</b> happened. It rarely says <b>why</b>.", 3.5)
    d.click('[data-act=check][data-id="ticket"]', 1)
    d.click('[data-act=check][data-id="dest"]', 1)
    d.say("The ticket system and the destination settle it: she reported it herself within minutes, and it went to a look-alike name.", 5)
    d.click('[data-act=classify][data-id="mistake"]', 0.8)
    d.say("Say <b>what it was</b>, then tick the facts that support it.", 3)
    d.click('[data-act=cite][data-id="ticket"]', 0.5)
    d.click('[data-act=cite][data-id="dest"]', 0.6)
    d.click('[data-act=respond][data-id="coach"]', 0.8)
    d.say("Then choose a <b>proportionate response</b>. A mistake still needs one: a blame-free conversation and a record.", 4.5)
    d.click("[data-act=file]", 1.5)
    d.say("The outcome plays out, with its effect on <b>staff trust</b> and <b>data exposure</b>.", 4)
    d.click("[data-act=next]", 1)
    case(["ticket", "friction"], "gap", ["ticket", "friction"], "fix")
    d.say("Sometimes the approved way was broken. The fix is the <b>process</b>, not the person.", 4)
    d.click("[data-act=next]", 1)
    d.click('[data-act=check][data-id="log"]', 1)
    d.say("A bulk download at 23:00, one session, valid sign-in. <b>Three cases share this exact log.</b>", 4.5)
    case(["ticket", "dest"], "authorised", ["ticket", "dest"], "close")
    d.say("This one is an approved migration. Accusing here would cost trust for nothing.", 4)
    d.click("[data-act=next]", 1)
    case(["ticket", "friction"], "negligent", ["ticket", "friction"], "coach", 0.35)
    d.click("[data-act=next]", 1)
    d.say("The last two have <b>no hints</b>. Same log again…", 2.5)
    case(["ticket", "dest"], "malicious", ["ticket", "dest"], "investigate", 0.4)
    d.say("…this time a leaver copying to a personal drive. Restrict, preserve evidence, and hand to HR and legal.", 4.5)
    d.click("[data-act=next]", 1)
    case(["ticket", "timing"], "compromised", ["ticket", "timing"], "reset", 0.4)
    d.say("…and here she was the <b>victim</b>: a stolen session. Reset and treat it as an outside attack.", 4.5)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief shows each case's deciding evidence: what you cited, checked or skipped.", 4.5)
    d.say("<b>Always accusing</b> destroys trust. <b>Always closing</b> misses the theft. Check everything and the pool runs out.", 5)
    d.title("Insider or Accident", "Your turn", "6 cases · about 6 minutes · open insider.html", 3.5)


def backup_or_bust(d: Director) -> None:
    p = d.page

    def plan(choices: dict[str, tuple[str, str, bool]], pace: float = 0.35) -> None:
        for system, (freq, loc, test) in choices.items():
            d.click(f'[data-act=freq][data-id="{system}"][data-val="{freq}"]', pace)
            if freq == "none":
                continue
            d.click(f'[data-act=loc][data-id="{system}"][data-val="{loc}"]', pace)
            pressed = p.locator(f'[data-act=test][data-id="{system}"]').get_attribute("aria-pressed") == "true"
            if pressed != test:
                d.click(f'[data-act=test][data-id="{system}"]', pace)

    p.goto(f"{BASE}/backup.html")
    d.title("Project Ares · How to play", "Backup or Bust", "Small budget, one bad day")
    d.say("A small vet practice, a small backup budget. Protect its systems before something goes wrong.", 4.5)
    d.start_game(1.2)
    d.point('[data-sys="patients"]', 0.3)
    d.say("For each system, choose <b>how often</b> to back up, <b>where the copy lives</b>, and whether to pay for a <b>test restore</b>.", 5)
    d.say("The network share is cheap. Let's put every copy there…", 3)
    plan({"patients": ("hourly", "share", True), "drive": ("daily", "share", False), "finance": ("weekly", "share", True), "lab": ("weekly", "share", False)}, 0.45)
    d.click("[data-act=commit]", 1.8)
    d.say("Then the incident hits: <b>ransomware</b>. It encrypts everything it can reach, and it can reach the network share.", 5)
    d.say("Every copy is gone. <b>A backup the disaster can reach is not a backup.</b>", 4.5)
    d.click("[data-act=next]", 1.2)
    d.say("Year 2: a failed disk, a file deleted weeks ago, a cloud account lockout. Match each system to how fast it changes and how long it can be down.", 5.5)
    plan({"patients": ("hourly", "share", True), "finance": ("weekly", "share", True), "drive": ("daily", "cloud", False), "email": ("daily", "share", False), "website": ("weekly", "share", False), "display": ("none", "same", False)})
    d.say("Hourly for patient records, weekly for the website. The waiting-room display is rebuilt from an image, so it needs <b>no backup</b>.", 5)
    d.click("[data-act=commit]", 1.8)
    d.say("Each system shows whether the backup was usable, how much data was lost, and how long it was down.", 4.5)
    d.click("[data-act=next]", 1.2)
    d.say("Year 3, <b>no hints</b>: ransomware with a stolen admin login, so the cloud account is locked too.", 4.5)
    plan({"patients": ("hourly", "offline", True), "booking": ("hourly", "offline", True), "drive": ("daily", "offline", False), "finance": ("weekly", "offline", True), "email": ("daily", "offline", False), "lab": ("weekly", "offline", False), "display": ("none", "same", False)}, 0.3)
    d.say("Only the <b>offline copy</b> is out of reach. Test restores go on the databases, where an untested copy may not restore at all.", 5.5)
    d.click("[data-act=commit]", 1.8)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief replays each choice against what the incident did.", 4)
    d.say("Maximum everywhere doesn't fit the budget. Cheapest everywhere loses everything. <b>Spend where the loss would hurt.</b>", 5)
    d.title("Backup or Bust", "Your turn", "3 years · about 5 minutes · open backup.html", 3.5)


def vendor_vetting(d: Director) -> None:
    p = d.page

    def judge(supplier: str, fact: str, verdict: str, condition: str = "", prefer: bool = False, pace: float = 0.5) -> None:
        d.click(f'[data-act=select][data-id="{supplier}"]', pace)
        d.click(f'#file-view [data-act=flag][data-id="{fact}"]', pace)
        d.click(f'[data-act=verdict][data-value="{verdict}"]', pace)
        if condition:
            d.click(f'[data-act=condition][data-value="{condition}"]', pace)
        if prefer:
            d.click(f'[data-act=prefer][data-id="{supplier}"]', pace)

    p.goto(f"{BASE}/vendor.html")
    d.title("Project Ares · How to play", "Vendor Vetting", "Read the file. Match the risk. Sign.")
    d.say("The business wants a new payroll service. Three suppliers bid, and each would hold every employee's pay and bank details.", 5)
    d.start_game(1.2)
    d.click('[data-act=select][data-id="quillmark"]', 0.8)
    d.point("#file-view", 0.3)
    d.say("Each supplier has a file: questionnaire answers, an audit report, breach history, access and contract terms.", 4.5)
    d.say("Quillmark shows an <b>audit badge</b>. Spend a follow-up question: what does the audit actually cover?", 4.5)
    d.click('[data-act=ask][data-id="covers"]', 1.5)
    d.say("It covers a <b>different product</b>. A badge is only assurance if its scope and date fit what you are buying.", 5)
    d.click('#file-view [data-act=flag][data-id="scope"]', 0.6)
    d.say("<b>Flag</b> the evidence that decides it, then give a verdict.", 3)
    d.click('[data-act=verdict][data-value="reject"]', 0.8)
    judge("paynimbus", "audit", "reject")
    d.say("The cheapest bid has no independent audit at all. Reject.", 3)
    d.click('[data-act=select][data-id="harrowgate"]', 0.6)
    d.click('#file-view [data-act=flag][data-id="breach"]', 0.6)
    d.say("Harrowgate <b>had a breach</b>. They reported it fast, fixed it and had the fix independently tested. That is evidence you can check.", 5.5)
    d.click('[data-act=verdict][data-value="conditions"]', 0.6)
    d.click('[data-act=condition][data-value="mfa"]', 0.6)
    d.click('[data-act=prefer][data-id="harrowgate"]', 0.8)
    d.say("<b>Approve with one condition</b>, and name them as the supplier to sign.", 3.5)
    d.click("[data-act=sign]", 1.8)
    d.say("Then <b>the year plays out</b> and shows what each verdict led to.", 4)
    d.click("[data-act=next]", 1.2)
    d.say("A help-page chatbot that sees no customer data. Low risk, so the cheapest bid is fine and heavy conditions would be overkill.", 5)
    judge("chatperch", "access", "approve", prefer=True, pace=0.4)
    judge("lumenly", "access", "approve", pace=0.4)
    judge("orbisdesk", "access", "reject", pace=0.4)
    d.click("[data-act=sign]", 1.8)
    d.click("[data-act=next]", 1.2)
    d.say("Last, with <b>no hints</b>: a heating contractor who wants a remote link into the building network.", 4.5)
    judge("coolcurrent", "link", "reject", pace=0.4)
    judge("northvane", "date", "reject", pace=0.4)
    judge("fennick", "audit", "conditions", "access", prefer=True, pace=0.4)
    d.click("[data-act=sign]", 1.8)
    d.click("[data-act=next]", 1.5)
    d.say("<b>Reject everyone</b> and the business goes without. <b>Cheapest</b> or <b>whoever has a badge</b> both fail. Match the scrutiny to the data and access.", 6)
    d.title("Vendor Vetting", "Your turn", "3 purchases · about 8 minutes · open vendor.html", 3.5)


def clean_desk(d: Director) -> None:
    p = d.page

    def do(item: str, action: str, pace: float = 0.5) -> None:
        d.click(f'svg [data-act=inspect][data-id="{item}"]', pace)
        d.click(f'[data-act=do][data-value="{action}"]', pace)

    p.goto(f"{BASE}/cleandesk.html")
    d.title("Project Ares · How to play", "Clean Desk", "Secure the office before the clock runs out")
    d.say("It's 17:25. The cleaners come tonight and a client tour arrives in the morning. You have a few minutes per room.", 5)
    d.start_game(1.2)
    d.click('svg [data-act=inspect][data-id="screen-crm"]', 1)
    d.say("Click an object to look at it. Looking is free; <b>every action costs minutes</b>.", 4)
    d.click('[data-act=do][data-value="lock"]', 1)
    d.say("An unlocked screen showing a customer record: <b>lock it</b>. Switching the monitor off would fix nothing.", 4.5)
    do("sticky-note", "shred", 0.7)
    d.say("A password on a sticky note gets shredded.", 2.5)
    d.click('svg [data-act=inspect][data-id="contract"]', 0.8)
    d.say("But a <b>signed original contract</b> must not be shredded. It goes in a locked drawer.", 4)
    d.click('[data-act=do][data-value="drawer"]', 0.8)
    d.click('svg [data-act=inspect][data-id="lunch-menu"]', 0.8)
    d.say("The canteen menu is harmless. <b>Leave it.</b> Tidying everything runs the clock out before the real exposures.", 5)
    d.click("[data-act=leave-room]", 1.8)
    d.say("Leave the room and <b>the night plays out</b>: who saw what.", 4)
    d.click("[data-act=next]", 1.2)
    d.say("The meeting room: a whiteboard with network details, a live visitor badge, a client attendee list.", 4)
    do("whiteboard", "wipe")
    do("notebook", "drawer")
    do("badge", "handin")
    do("attendee-list", "shred")
    d.click("[data-act=leave-room]", 1.8)
    d.click("[data-act=next]", 1.2)
    d.say("The last room gives <b>no hints and no feedback</b> until the night, with no minutes to spare.", 4.5)
    do("payroll", "collect")
    d.click('svg [data-act=inspect][data-id="usb"]', 0.8)
    d.say("An unknown USB stick. Plugging it in “to check” is the <b>worst choice in the game</b>. Remove it and report it.", 5)
    d.click('[data-act=do][data-value="report"]', 0.8)
    do("keys", "handin")
    do("sign-in", "drawer")
    do("reception-pc", "lock")
    d.click("[data-act=leave-room]", 1.8)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief replays every object with the reason: what was sensitive, and whether the action fitted.", 5)
    d.title("Clean Desk", "Your turn", "3 rooms · about 6 minutes · open cleandesk.html", 3.5)


def wifi_or_why_not(d: Director) -> None:
    p = d.page

    def choose(option: str, after: float = 1.2) -> None:
        d.click(f'[data-act=choose][data-id="{option}"]', after)

    p.goto(f"{BASE}/wifi.html")
    d.title("Project Ares · How to play", "Wi-Fi or Why Not", "Judge the connection by the evidence")
    d.say("A two-day work trip with real work to deliver. At every stop you decide how to connect.", 4.5)
    d.start_game(1.2)
    d.say("Read <b>what's around you</b> and what's on the phone. The lounge desk gives out a code for one network. A second one has almost the same name.", 5.5)
    choose("venue")
    d.say("The boarding pass is low risk, and the venue's real network is fine for it. <b>Battery, mobile data and time</b> are all limited.", 5)
    d.click("[data-act=next]", 1)
    d.say("A public USB port, or your own charger in the wall socket?", 3)
    choose("own")
    d.click("[data-act=next]", 1)
    choose("filter", 0.9)
    d.click("[data-act=next]", 0.9)
    choose("decline", 0.9)
    d.click("[data-act=next]", 1)
    d.say("The hotel portal asks for your <b>work password</b>. A contract has to go out tonight.", 4)
    choose("verify")
    d.say("Ring the front desk and join the network they name. <b>A VPN doesn't help if you type your password into a fake page.</b>", 5)
    d.click("[data-act=next]", 1)
    choose("vpn", 1)
    d.click("[data-act=next]", 1)
    d.say("At the café, a QR sticker is pasted over the printed one. Let's turn the VPN on and scan it anyway…", 4.5)
    choose("vpn-qr", 1.5)
    d.say("<b>Compromised.</b> The VPN protects the connection, not where a link sends you. The password on the receipt was the safe route.", 5.5)
    d.click("[data-act=next]", 1)
    d.say("The last day has <b>no hints</b>. A client call from the conference hall: the badge network, with the VPN on.", 4.5)
    choose("badge-vpn", 1)
    d.click("[data-act=next]", 1)
    choose("hotspot", 1.2)
    d.say("In the taxi, your own hotspot, because you saved the data for it.", 3.5)
    d.click("[data-act=next]", 1.5)
    d.say("The debrief replays every stop with the evidence that decided it.", 4)
    d.say("<b>Never connecting</b> misses the deadlines. <b>Connecting to anything</b> gets you compromised. And <b>a VPN doesn't fix everything</b>.", 5.5)
    d.title("Wi-Fi or Why Not", "Your turn", "9 stops · about 5 minutes · open wifi.html", 3.5)


def incident_comms(d: Director) -> None:
    p = d.page

    def pick(ask: str, draft: str, after: float = 0.6) -> None:
        card = p.locator(f'[data-card="{ask}:{draft}"]')
        card.evaluate("(e) => e.scrollIntoView({ block: 'center' })")  # clear of the sticky Send bar
        d.wait(0.2)
        d.click(f'[data-card="{ask}:{draft}"]', after)
        assert card.locator("input").is_checked(), f"pick did not register: {ask}:{draft}"

    def send(after: float = 1.8) -> None:
        d.click("#send", after)

    p.goto(f"{BASE}/comms.html")
    d.title("Project Ares · How to play", "Incident Comms", "Say what is confirmed, in the right order")
    d.say("A breach has just been confirmed, and you lead communications for the next <b>72 hours</b>.", 4.5)
    d.start_game(1.2)
    d.say("On the left: what is <b>confirmed</b>, what is only <b>suspected</b>, and what is <b>not known</b>. That list changes every turn.", 5)
    d.point('[data-ask="it"]', 0.3)
    d.say("Everyone wants an answer, but you can only reach <b>three people a turn</b>. For each, choose a draft, or Hold.", 4.5)
    pick("it", "bridge", 1)
    d.say("IT first, on the <b>phone bridge</b>. The attacker may be reading company email, so the plan stays off it.", 5)
    pick("ceo", "brief", 0.8)
    pick("legal", "call", 0.8)
    d.say("Then the chief executive and legal counsel, with only what is confirmed.", 3.5)
    send()
    d.say("Send, and the clock jumps. Each turn reports what your messages, and your silences, caused.", 4.5)
    d.wait(0.8)
    d.say("Hour 4. It is tempting to tell everyone <b>“no data was affected”</b>. Nobody knows that yet.", 4.5)
    pick("staff", "alert", 0.6)
    pick("press", "holding", 0.6)
    pick("customers", "service", 0.8)
    d.say("A holding statement says what is known and what is being done. A reassurance now gets <b>contradicted at hour 30</b>.", 5.5)
    send()
    d.wait(0.8)
    pick("insurer", "notify", 0.5)
    pick("police", "report", 0.5)
    pick("supplier", "call", 0.6)
    d.say("Hour 12: the insurer, the police and a key supplier, before their deadlines pass.", 4)
    send()
    d.wait(0.8)
    d.say("Hour 30: data theft is now confirmed. The <b>regulator's 72-hour clock</b> is running, so they hear first, then the people affected.", 5.5)
    pick("regulator", "staged", 0.5)
    pick("notice", "direct", 0.5)
    pick("staff-update", "brief", 0.6)
    send()
    d.wait(0.8)
    pick("radio", "lines", 0.5)
    pick("regulator-update", "update", 0.5)
    pick("press-update", "members-first", 0.6)
    d.say("Hour 48: one consistent story for the press, the regulator and members.", 3.5)
    send()
    d.wait(0.8)
    d.say("Hour 60: close the loop with staff. What was learned, and <b>no blame</b>.", 0)
    pick("staff-close", "learned", 2.5)
    send()
    d.say("At hour 72 the incident closes with three <b>trust</b> scores: customers, staff and the regulator.", 4.5)
    d.say("<b>Telling everyone everything</b> loses. <b>Saying nothing</b> loses. <b>Reassuring everyone</b> loses worst of all.", 5.5)
    d.say("The second incident has no attacker and no coaching: a customer file shared with the wrong people.", 4.5)
    d.title("Incident Comms", "Your turn", "2 incidents · 8–10 minutes · open comms.html", 3.5)


def caption_top(d: Director, top: int, left: str = "50%") -> None:
    """The v2 games keep their actions along the bottom edge, so their captions sit near the top."""
    d.page.evaluate(
        "([top, left]) => { const c = document.getElementById('__cap'); if (c) { c.style.bottom = 'auto'; c.style.top = top + 'px'; c.style.left = left; } }",
        [top, left],
    )


def phishing_drill_v2(d: Director) -> None:
    p = d.page
    p.goto(f"{BASE}/phishing-v2.html")
    d.title("Project Ares · How to play", "Phishing Speed Drill v2", "Inspect · Decide · Verify")
    caption_top(d, 20)
    d.say("Two scenarios, with real everyday companies. <b>Quarter-End Close</b> puts you on the finance desk at Circadence: email, texts and Teams.", 3.5)
    d.click("[data-start=quarter-end-close]", 1)
    d.say("A short walkthrough opens first. You can reopen it at any time from <b>How to play</b>.", 2.5)
    d.start_game(1.4)
    caption_top(d, 84)
    d.say("Messages arrive in the <b>inbox</b> on the left. The first is a text message, and it is guided and untimed.", 3.5)
    d.click("#p2-stage .p2-hot[data-cue=sender]", 1.4)
    d.say("<b>Select anything in the message to inspect it.</b> The Inspector shows plain facts, never a verdict: this number is not in the staff directory.", 4.5)
    d.click("[data-inspect=request]", 1.4)
    d.say("Each row in the <b>Inspector</b> is a cue. This one: six Apple gift cards, bought on the company card, codes sent by text.", 4)
    d.click("[data-evidence=sender]", 0.9)
    d.click("[data-evidence=request]", 1.2)
    d.say("Pick up to <b>two cues as evidence</b>. They land in the slots above the three responses.", 3.5)
    d.point(".p2-verdict.report", 0.5)
    d.say("Then respond: <b>Report phishing</b>, <b>Mark safe</b> or <b>Verify first</b>.", 2.5)
    d.click(".p2-verdict.report", 2.4)
    d.say("The call is stamped on the message, every cue is marked, and the points fly to your score. <b>Evidence only counts on a correct call.</b>", 4.5)
    d.click("[data-do=next]", 1.6)
    d.say("Next: a bank notice by email. The clock is running now, for a <b>small speed bonus</b> that only a correct call can earn.", 3.5)
    d.click("#p2-stage .p2-hot[data-cue=link]", 1.2)
    d.say("The link ends in <b>chase.com</b>, and so does the sender. Mail about money is not suspicious for that reason alone.", 4)
    d.click("[data-evidence=link]", 0.8)
    d.click(".p2-verdict.safe", 2.6)
    d.click("[data-do=next]", 1.6)
    d.say("Now the CFO asks for an urgent payment to a new payee. Her address is genuine, so <b>the message alone cannot settle it</b>.", 4.5)
    d.click("[data-inspect=request]", 1)
    d.click("[data-inspect=context]", 1.2)
    d.click("[data-evidence=request]", 0.6)
    d.click("[data-evidence=context]", 0.8)
    d.click(".p2-verdict.verify", 1.4)
    d.say("<b>Verify first</b> asks how you will check. A reply, or a number the message gives you, only reaches whoever sent it.", 4.5)
    d.point("[data-route=trusted]", 0.6)
    d.say("Only a channel Circadence <b>already holds</b> counts: here, her desk line from the directory.", 3)
    d.click("[data-route=trusted]", 3.2)
    d.say("The check comes back: she sent nothing. Her mailbox had been taken over, and no payment moved.", 4)
    d.click("[data-do=next]", 1.4)
    d.say("Six more messages follow, on all three channels. Watch what happens when a check goes through the sender.", 2.5)
    plan = {
        "Direct message from IT Support Desk": "r",
        "Quarter-End Close channel: checklist due Thursday": "s",
        "Text from 28107": "s",
        "Year-end audit: bank confirmation needed": "r",
        "Text from 555-0163": "v:trusted",
        "RE: Invoice 4502, updated remittance details": "v:inMessage",
    }
    # Played at speed from the keyboard, so the video gets to the debrief.
    for step in range(6):
        move = plan[d.text("#p2-subject")]
        p.locator("#p2-stage .p2-hot[data-cue=sender]").first.click()
        p.locator("[data-evidence=sender]").first.click()
        d.wait(0.35)
        if move.startswith("v:"):
            p.keyboard.press("v")
            d.wait(0.6)
            if move == "v:inMessage":
                d.click(f"[data-route={move[2:]}]", 2.4)
                d.say("<b>You asked the sender.</b> The number in the signature reached whoever wrote the message, so it scores nothing.", 4)
            else:
                p.locator(f"[data-route={move[2:]}]").click()
                d.wait(2.3)
        else:
            p.keyboard.press(move)
            d.wait(1.1)
        if step < 5:
            p.keyboard.press("n")
            d.wait(0.9)
    d.click("[data-do=next]", 3)
    caption_top(d, 20)
    d.say("The debrief scores <b>four habits</b>: read the real address, check where it leads, verify on a trusted channel, don't let tone decide.", 5)
    d.point(".p2-focus", 0.5)
    d.say("It ends with <b>one thing to work on</b>. Reporting, allowing or verifying everything stays under 60% of a perfect run.", 4.5)
    d.say("")
    d.title("Phishing Speed Drill v2", "Your turn", "2 scenarios · about 4 minutes each · open phishing-v2.html", 3.5)


def network_defense_v2(d: Director) -> None:
    p = d.page

    def wave(caption: str) -> None:
        """Launch, narrate while the traffic runs, then wait for the result dialog."""
        d.click("[data-action=launch]", 0.6)
        d.say(caption)
        p.wait_for_selector("#modal-root .modal", timeout=45000)
        d.wait(1.2)

    def close_dialog(after: float = 1.2) -> None:
        d.click("#modal-root .actions .btn.primary", after)

    # The game's own "faster waves" setting keeps the video short.
    p.add_init_script("localStorage.setItem('ares-nd:settings', JSON.stringify({ sound: true, reducedMotion: false, largeText: false, fast: true }))")
    p.goto(f"{BASE}/network-defense-v2.html")
    d.title("Project Ares · How to play", "Network Defense v2", "Contain the Breach")
    caption_top(d, 20)
    d.say("Three rounds: <b>scope a rule</b>, <b>draw a segment</b>, then <b>recover</b> without opening a way around it.", 3.5)
    d.click("#course .btn.primary", 1)
    d.start_game(1.5)
    caption_top(d, 118, "38%")
    d.point(".beacon", 0.5)
    d.say("The board shows the problem where it is: the Gateway still has a <b>legacy rule that allows everything</b>.", 4)
    d.click("[data-inspect=outsider]", 1.4)
    d.say("<b>Inspect</b> costs action points and reveals evidence, never a verdict. This host is on no list and is trying the admin console.", 4.5)
    d.click("[data-assess=violates]", 1)
    d.say("You judge it against the policy. Your judgment colours its requests on the board.", 3)
    d.click("[data-action=rule]", 1.2)
    p.locator("#panel [data-rule-field=source]").select_option("outsider")
    d.wait(0.7)
    p.locator("#panel [data-rule-field=service]").select_option("admin")
    d.wait(0.9)
    d.say("Write a <b>narrow Gateway rule</b>. <b>Matches</b> lists the traffic it would catch: the host, and not the supplier.", 4.5)
    d.click("#panel .btn.primary", 1.2)
    wave("Launch the wave. The host is stopped at the Gateway; approved invoices still reach Finance.")
    d.say("Every wave ends with what happened and why. <b>Blocking everything</b> would have stopped the supplier too.", 4)
    close_dialog()
    close_dialog(1.4)
    d.say("Round 2: a <b>kiosk inside the network</b> starts reaching Finance. It never crosses the Gateway, so no Gateway rule can see it.", 5)
    d.click("[data-action=segment]", 1.2)
    p.hover("#panel [data-boundary=finance-office]", force=True)
    d.wait(0.4)
    d.say("A <b>segment</b> is a boundary inside the network. Hover an option to preview its fence before you spend anything.", 4.5)
    d.click("#panel [data-boundary=finance]", 0.9)
    d.click("#panel [data-cross=supplier]", 0.5)
    d.click("#panel [data-cross=clerk]", 0.9)
    d.say("Put the boundary around <b>Finance only</b>, then tick what may cross: the supplier and the Finance clerk. Not the kiosk.", 4.5)
    d.click("#panel [data-save-segment]", 1.6)
    wave("The kiosk is now stopped at the segment gate, while approved work crosses.")
    d.say("<b>Breach contained.</b> Draw the boundary too wide and the kiosk sits inside it with Finance, unchecked.", 4)
    close_dialog(1.4)
    d.say("A <b>reasoning checkpoint</b> follows. It is recorded as learning evidence and never changes your score.", 3.5)
    d.click("#modal-root .modal-body button >> text=never crosses the Gateway", 2.2)
    close_dialog()
    close_dialog(1.6)
    d.say("Round 3: the <b>Core–Finance link has failed</b>. Finance is cut off until another route carries the traffic.", 4)
    d.click("[data-action=route]", 1.2)
    p.hover("#panel [data-candidate=patch]", force=True)
    d.wait(0.4)
    d.say("Two routes. The <b>patch cable</b> is cheaper, but it plugs straight into Finance and goes around your segment.", 4.5)
    p.hover("#panel [data-candidate=relay]", force=True)
    d.wait(0.4)
    d.say("The <b>relay route</b> enters Finance at a segment gate, so the same crossing rules still apply.", 3.5)
    d.click("#panel [data-build=relay]", 1.8)
    wave("Finance is back online, and the kiosk is still stopped at the gate.")
    d.say("Availability restored without weakening the control. <b>Every wave counts</b> in the score, including replays after a setback.", 4.5)
    close_dialog(1.4)
    d.click("#modal-root .modal-body button >> text=Limiting what a device", 2.2)
    close_dialog(2.5)
    caption_top(d, 20, "50%")
    d.say("The debrief: <b>service</b>, <b>security</b> and <b>efficiency</b>, then one card per round with what you did and what happened.", 5)
    d.click("[data-replay] >> nth=1", 1)
    d.say("Press <b>Replay</b> on any wave to watch it again on a small board.", 4.5)
    d.say("")
    d.title("Network Defense v2", "Your turn", "3 rounds · about 5 minutes · open network-defense-v2.html", 3.5)


def network_defense_v3(d: Director) -> None:
    p = d.page

    def wave(caption: str) -> None:
        """Launch, narrate while the traffic runs, then wait for the result dialog."""
        d.click("[data-action=launch]", 0.6)
        d.say(caption)
        p.wait_for_selector("#modal-root .modal", timeout=45000)
        d.wait(1.2)

    def primary(after: float = 1.2) -> None:
        d.click("#modal-root .actions .btn.primary", after)

    # The game's own "faster waves" setting keeps the video short.
    p.add_init_script("localStorage.setItem('ares-nd:settings', JSON.stringify({ sound: true, reducedMotion: false, largeText: false, fast: true }))")
    p.goto(f"{BASE}/network-defense-v3.html")
    d.title("Project Ares · How to play", "Network Defense v3", "Contain the Breach · simplified")
    caption_top(d, 20)
    d.say("Version 3 opens on <b>two choices</b>: a quick round of about 90 seconds, or the full scenario of three rounds.", 4)
    d.point("#course button.small[data-quick=segment]", 0.5)
    d.say("The quick round changes each day, and you can pick one yourself. Here: <b>Segment</b>.", 3)
    d.click("#course button.small[data-quick=segment]", 1.2)
    d.say("One short screen states the problem and what is <b>already in place</b>. It never gives the answer.", 4.5)
    primary(1.5)
    caption_top(d, 118, "38%")
    d.point(".beacon", 0.5)
    d.say("The board marks the problem where it is. The dock holds <b>only the tools this round needs</b>.", 4)
    d.click("[data-inspect=kiosk]", 1.4)
    d.say("<b>Inspect</b> returns evidence as short chips, never a verdict. The policy lines that apply sit right below.", 4.5)
    d.click("[data-assess=violates]", 1)
    d.say("You make the judgment. It is free, and it colours this source on the board.", 3)
    d.click("[data-action=segment]", 1.2)
    p.hover("#panel [data-boundary=finance-office]", force=True)
    d.wait(0.4)
    d.say("A <b>segment</b> is a boundary inside the network. Hover an option to preview its fence before you spend anything.", 4.5)
    d.click("#panel [data-boundary=finance]", 0.9)
    d.click("#panel [data-cross=supplier]", 0.5)
    d.click("#panel [data-cross=clerk]", 0.9)
    d.say("Put it around <b>Finance only</b>, then tick what may cross: the supplier and the Finance clerk. Not the kiosk.", 4.5)
    d.click("#panel [data-save-segment]", 1.6)
    wave("Launch the wave. The kiosk is stopped at the segment gate, while approved work crosses.")
    d.say("The result leads with one line and ends on <b>one idea to take away</b>. That is a whole quick round.", 5)
    d.point("#modal-root .actions .btn.primary", 0.4)
    d.say("From here: another quick round, or the <b>full scenario</b>.", 2.5)
    primary(1.2)
    d.say("The full scenario plays all three problems in order, with a debrief at the end.", 3.5)
    primary(1.5)
    d.say("Round 1 has two tools: <b>Inspect</b> and <b>Gateway rule</b>. Later rounds add one new tool each.", 4)
    d.click("[data-inspect=outsider]", 1.2)
    d.click("[data-assess=violates]", 0.9)
    d.click("[data-action=rule]", 1.2)
    p.locator("#panel [data-rule-field=source]").select_option("outsider")
    d.wait(0.7)
    p.locator("#panel [data-rule-field=service]").select_option("admin")
    d.wait(0.9)
    d.say("Write a <b>narrow Gateway rule</b>. <b>Matches</b> lists the traffic it would catch: the unknown host, and not the supplier.", 4.5)
    d.click("#panel [data-save-rule]", 1.2)
    wave("The host is denied at the Gateway; the supplier's invoices still reach Finance.")
    d.wait(2)
    primary(1.2)
    d.say("Round 2 is the segment problem again. Its tool arrives marked <b>NEW</b>.", 3.5)
    primary(1.6)
    # Played at speed: the quick round already showed this one.
    p.locator("[data-action=segment]").click()
    d.wait(0.5)
    p.locator("#panel [data-boundary=finance]").click()
    p.locator("#panel [data-cross=supplier]").click()
    p.locator("#panel [data-cross=clerk]").click()
    d.wait(0.5)
    d.click("#panel [data-save-segment]", 1.2)
    wave("Every wave counts in the score, including replays after a setback.")
    primary(1.4)
    d.say("In the full scenario a <b>reasoning checkpoint</b> follows. It is learning evidence and never changes your score.", 4)
    d.click("#modal-root .modal-body button >> text=never crosses the Gateway", 2.2)
    primary()
    primary(1.6)
    d.say("Round 3: the <b>link to Finance has failed</b>. Nothing reaches Finance until another route carries the traffic.", 4)
    d.click("[data-action=route]", 1.2)
    p.hover("#panel [data-candidate=patch]", force=True)
    d.wait(0.4)
    d.say("The <b>patch cable</b> is cheaper, but it plugs straight into Finance and goes around your segment.", 4)
    p.hover("#panel [data-candidate=relay]", force=True)
    d.wait(0.4)
    d.say("The <b>relay route</b> enters Finance at a segment gate, so the same crossing rules still apply.", 3.5)
    d.click("#panel [data-build=relay]", 1.8)
    wave("Finance is back online, and the kiosk is still stopped at the gate.")
    d.wait(1.5)
    primary(1.4)
    d.say("The last checkpoint asks what a segment is for.")
    d.click("#modal-root .modal-body button >> text=Limiting what a device", 2.2)
    primary(2.5)
    caption_top(d, 20, "50%")
    d.say("The debrief: <b>service</b>, <b>security</b> and <b>efficiency</b>, then one card per round with what you did and what happened.", 5)
    d.click("[data-replay] >> nth=1", 1)
    d.say("Press <b>Replay</b> on any wave to watch it again on a small board.", 4.5)
    d.say("")
    d.title("Network Defense v3", "Your turn", "Quick round 90 seconds · full scenario 5 minutes · open network-defense-v3.html", 3.5)


# Encoder quality per game (lower is better and larger). The v2 and v3 pages have large glowing
# gradients that cost a lot of bitrate at the default. Clean b-roll for the trailer keeps 22.
CRF = {"phishing-speed-drill-v2": "30", "network-defense-v2": "30", "network-defense-v3": "30"}

GAMES = {
    "pattern-patrol": pattern_patrol,
    "port-authority": port_authority,
    "confidence-board": confidence_board,
    "chain-breaker": chain_breaker,
    "tactic-orbit": tactic_orbit,
    "blind-spots": blind_spots,
    "network-defense": network_defense,
    "phishing-speed-drill": phishing_drill,
    "phishing-speed-drill-v2": phishing_drill_v2,
    "network-defense-v2": network_defense_v2,
    "network-defense-v3": network_defense_v3,
    "incident-triage": incident_triage,
    "privilege-path": privilege_path,
    "soc-dashboard": soc_dashboard,
    "cyber-dispatch": cyber_dispatch,
    "query-hunt": query_hunt,
    "cloud-command": cloud_command,
    "secure-stack": secure_stack,
    "spot-the-phish": spot_the_phish,
    "blast-radius": blast_radius,
    "defense-in-depth": defense_in_depth,
    "counterplay": counterplay,
    "bit-by-bit": bit_by_bit,
    "rule-order": rule_order,
    "spot-the-risks": spot_the_risks,
    "need-to-know": need_to_know,
    "mfa-fatigue": mfa_fatigue,
    "patch-tuesday": patch_tuesday,
    "shadow-it": shadow_it,
    "alert-or-noise": alert_or_noise,
    "breach-timeline": breach_timeline,
    "password-forge": password_forge,
    "least-privilege": least_privilege,
    "insider-or-accident": insider_or_accident,
    "backup-or-bust": backup_or_bust,
    "vendor-vetting": vendor_vetting,
    "clean-desk": clean_desk,
    "wifi-or-why-not": wifi_or_why_not,
    "incident-comms": incident_comms,
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[2:] or list(GAMES)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")  # the installed Chrome; no browser download needed
        for name in only:
            shutil.rmtree(RAW, ignore_errors=True)
            context = browser.new_context(viewport=SIZE, record_video_dir=str(RAW), record_video_size=SIZE)
            context.add_init_script(OVERLAY)
            page = context.new_page()
            try:
                GAMES[name](Director(page))
            finally:
                video = page.video.path()
                context.close()
            target = OUT / f"{name}.mp4"
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", video, "-c:v", "libx264", "-preset", "slow", "-crf", "22" if CLEAN else CRF.get(name, "22"), "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(target)],
                check=True,
            )
            print(f"wrote {target}")
        browser.close()
    shutil.rmtree(RAW, ignore_errors=True)


if __name__ == "__main__":
    main()
