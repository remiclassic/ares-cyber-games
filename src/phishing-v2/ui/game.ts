import { effect } from "../../ui/audio";

import { announce, esc, isModalOpen } from "../../ui/dom";
import { afterMotion, burst, countUp, floatText, retrigger, sfx, shake } from "../../ui/juice";
import { isTutorialOpen, renderNextStep, type NextStep } from "../../ui/tutorial";
import type { DrillHost } from "../host";
import {
  MAX_EVIDENCE,
  PAR_SECONDS,
  feedbackText,
  orderMessages,
  resultTitle,
  scoreDecision,
  speedBonus,
  verifyRouteOrder,
} from "../sim/drill";
import type { BodyBlock, Channel, Cue, CueFlag, CueKind, Decision, Message, Quality, Scenario, Verdict, VerifyRoute } from "../sim/types";
import { icon, type IconName } from "./icons";

export type DrillRun = Readonly<{
  scenario: Scenario;
  seed: string;
  order: readonly Message[];
  decisions: readonly Decision[];
  durationSeconds: number;
}>;

export type GameCallbacks = Readonly<{
  onComplete: (run: DrillRun) => void;
  onExit: () => void;
  onHelp: () => void;
  onToggleSound: () => boolean;
  soundOn: () => boolean;
}>;

export const VERDICT_LABEL: Record<Verdict, string> = { report: "Report phishing", safe: "Mark safe", verify: "Verify first" };
export const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", sms: "Text message", chat: "Teams chat" };
export const CHANNEL_ICON: Record<Channel, IconName> = { email: "mail", sms: "sms", chat: "chat" };
export const QUALITY_ICON: Record<Quality, IconName> = { correct: "check", partial: "minus", wrong: "cross" };
export const FLAG_LABEL: Record<CueFlag, string> = { suspicious: "Suspicious", matches: "Matches", policy: "Needs a check", weak: "Weak alone" };

const VERDICT_ICON: Record<Verdict, IconName> = { report: "alert", safe: "shield", verify: "phone" };
const VERDICT_KEY: Record<Verdict, string> = { report: "R", safe: "S", verify: "V" };
const VERDICT_HINT: Record<Verdict, string> = {
  report: "Send to security",
  safe: "Allow the message",
  verify: "Check it first",
};
const STAMP: Record<Verdict, string> = { report: "Reported", safe: "Marked safe", verify: "Checked" };
const CUE_ICON: Record<CueKind, IconName> = {
  sender: "target", replyTo: "reply", link: "link", attachment: "clip", request: "doc", tone: "tone", context: "building",
};

type Phase = "inspect" | "route" | "calling" | "result";

type State = {
  scenario: Scenario;
  seed: string;
  order: Message[];
  index: number;
  decisions: Decision[];
  inspected: string[];
  evidence: string[];
  phase: Phase;
  route: VerifyRoute | null;
  showReplyTo: boolean;
  tab: "cues" | "reference";
  // Milliseconds spent deciding on the current message (paused under dialogs).
  elapsedMs: number;
  score: number;
  streak: number;
  startedAt: number;
};

function hue(text: string): number {
  let total = 0;
  for (const ch of text) total = (total * 31 + ch.charCodeAt(0)) % 360;
  return total;
}

// Marks the given characters inside a fact (after the decision only).
function factHtml(fact: string, highlight: string | undefined, reveal: boolean): string {
  const safe = esc(fact);
  if (!reveal || !highlight) return safe;
  const needle = esc(highlight);
  return safe.split(needle).join(`<mark>${needle}</mark>`);
}

export class GameController {
  private state: State | null = null;
  private timer = 0;
  private lastTick = 0;
  private pending = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: () => DrillHost,
    private readonly callbacks: GameCallbacks,
  ) {
    let clue:string|undefined;
    const clear=()=>{clue=undefined; this.root.classList.remove("pinning")};
    this.root.addEventListener("dragstart",event=>{
      if(this.state?.phase!=="inspect")return;
      const el=(event.target as Element).closest<HTMLElement>("[data-cue-card],[data-cue]");
      clue=el?.dataset.cueCard ?? el?.dataset.cue;
      if(!clue || !event.dataTransfer)return;
      event.dataTransfer.setData("text/plain",clue);
      event.dataTransfer.effectAllowed="copy";
      this.root.classList.add("pinning");
    });
    this.root.addEventListener("dragend",clear);
    this.root.addEventListener("dragover",event=>{
      if(clue && (event.target as Element).closest("#p2-slots"))event.preventDefault();
    });
    this.root.addEventListener("drop",event=>{
      const id=clue;
      clear();
      if(!id || this.state?.phase!=="inspect" || !(event.target as Element).closest("#p2-slots"))return;
      event.preventDefault();
      if(this.state.evidence.includes(id))return;
      if(this.state.evidence.length>=MAX_EVIDENCE){announce("Remove a clue first.");sfx("drop");return}
      if(!this.state.inspected.includes(id))this.inspect(id,"message");
      this.toggleEvidence(id);
    });
    this.root.addEventListener("click", (event) => this.onClick(event));
    document.addEventListener("keydown", (event) => this.onKey(event));
  }

  start(scenario: Scenario, seed: string): void {
    this.stop();
    this.state = {
      scenario,
      seed,
      order: orderMessages(scenario.messages, seed),
      index: 0,
      decisions: [],
      inspected: [],
      evidence: [],
      phase: "inspect",
      route: null,
      showReplyTo: false,
      tab: "cues",
      elapsedMs: 0,
      score: 0,
      streak: 0,
      startedAt: performance.now(),
    };
    this.host().started(seed);
    this.host().record({ verb: "started", object: scenario.id });
    this.renderShell();
    this.renderAll(true);
    this.lastTick = performance.now();
    this.timer = window.setInterval(() => this.tick(), 200);
  }

  stop(): void {
    window.clearInterval(this.timer);
    window.clearTimeout(this.pending);
    this.timer = 0;
    this.state = null;
  }

  get active(): boolean {
    return this.state !== null;
  }

  private get message(): Message {
    return this.state!.order[this.state!.index];
  }

  private get decision(): Decision | undefined {
    return this.state!.decisions[this.state!.index];
  }

  // ---------- clock ----------
  private tick(): void {
    const state = this.state;
    if (!state) return;
    const now = performance.now();
    const delta = now - this.lastTick;
    this.lastTick = now;
    const deciding = state.phase === "inspect" || state.phase === "route";
    if (!deciding || isTutorialOpen() || isModalOpen() || document.hidden) return;
    state.elapsedMs += Math.min(delta, 1000);
    this.renderTimer();
  }

  private seconds(): number {
    return Math.floor(this.state!.elapsedMs / 1000);
  }

  // ---------- rendering ----------
  private renderShell(): void {
    const state = this.state!;
    this.root.innerHTML = `
      <header class="p2-hud">
        <div class="p2-brand">
          ${icon("logo")}
          <div><b>PROJECT ARES</b><span>Phishing Speed Drill · ${esc(state.scenario.title)}</span></div>
        </div>
        <div class="p2-stats">
          <div class="p2-stat p2-progress" id="p2-progress"></div>
          <div class="p2-stat p2-timer" id="p2-timer"></div>
          <div class="p2-stat p2-streak" id="p2-streak"></div>
          <div class="p2-stat p2-score" id="p2-score-box">${icon("star")}<span class="p2-k">Score</span><b id="p2-score">0</b></div>
        </div>
        <div class="p2-tools">
          <button type="button" class="help-btn" data-do="help"><span aria-hidden="true">?</span>How to play</button>
          <button type="button" class="p2-icon-btn" data-do="sound" id="p2-sound"></button>
          <button type="button" class="p2-icon-btn" data-do="exit" aria-label="Leave the drill" title="Leave the drill">${icon("exit")}</button>
        </div>
      </header>
      <div class="next-bar" id="p2-next"></div>
      <main class="p2-grid" id="drill-main">
        <aside class="p2-panel p2-inbox" aria-label="Inbox" id="p2-inbox"></aside>
        <section class="p2-panel p2-stage" id="p2-stage" aria-label="Message"></section>
        <aside class="p2-panel p2-inspector" aria-label="Inspector" id="p2-inspector"></aside>
        <section class="p2-actions" id="p2-actions" aria-label="Your response"></section>
      </main>
      <p class="p2-tagline">Inspect<span>·</span>Decide<span>·</span>Verify<span>·</span>Learn why</p>`;
    this.renderSound();
  }

  private renderSound(): void {
    const on = this.callbacks.soundOn();
    const button = this.root.querySelector<HTMLElement>("#p2-sound");
    if (!button) return;
    button.innerHTML = icon(on ? "sound" : "mute");
    button.setAttribute("aria-label", on ? "Sound on. Turn sound off" : "Sound off. Turn sound on");
    button.setAttribute("aria-pressed", String(on));
    button.title = on ? "Sound on" : "Sound off";
  }

  private renderAll(fresh: boolean): void {
    this.renderHud();
    this.renderInbox(fresh);
    this.renderStage(fresh);
    this.renderInspector(fresh);
    this.renderActions(fresh);
    this.renderNext();
  }

  private renderHud(): void {
    const state = this.state!;
    const pips = state.order
      .map((_, i) => {
        const decision = state.decisions[i];
        const cls = decision ? decision.quality : i === state.index ? "now" : "";
        return `<i class="${cls}"></i>`;
      })
      .join("");
    this.root.querySelector("#p2-progress")!.innerHTML = `<span class="p2-k">Message</span><b>${state.index + 1}<small> / ${state.order.length}</small></b><span class="p2-pips" aria-hidden="true">${pips}</span>`;
    const hot = state.streak >= 2;
    this.root.querySelector("#p2-streak")!.innerHTML = `${icon("flame")}<span class="p2-k">Streak</span><b>${state.streak}</b>`;
    this.root.querySelector("#p2-streak")!.classList.toggle("hot", hot);
    this.renderTimer();
  }

  private renderTimer(): void {
    const state = this.state!;
    const box = this.root.querySelector<HTMLElement>("#p2-timer");
    if (!box) return;
    const circumference = 2 * Math.PI * 15;
    if (this.message.guided) {
      box.className = "p2-stat p2-timer guided";
      box.innerHTML = `<svg class="p2-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15"/></svg><span class="p2-timer-text"><b>Guided</b><small>Untimed</small></span>`;
      return;
    }
    const used = state.phase === "result" || state.phase === "calling" ? (this.decision?.seconds ?? this.seconds()) : this.seconds();
    const left = Math.max(0, PAR_SECONDS - used);
    const bonus = speedBonus(used, false);
    const fraction = left / PAR_SECONDS;
    const text = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    box.className = `p2-stat p2-timer ${left === 0 ? "spent" : left <= 10 ? "low" : ""}`;
    box.innerHTML = `
      <svg class="p2-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15"/><circle class="arc" cx="18" cy="18" r="15" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - fraction)}"/></svg>
      <span class="p2-timer-text"><b>${text}</b><small>${bonus > 0 ? `Speed bonus +${bonus}` : "No speed bonus"}</small></span>`;
  }

  private renderInbox(fresh: boolean): void {
    const state = this.state!;
    const batch = this.message.batch;
    const visible = state.order.filter((m) => m.batch <= batch);
    const items = visible
      .map((m) => {
        const i = state.order.indexOf(m);
        const decision = state.decisions[i];
        const current = i === state.index;
        const arriving = fresh && m.batch === batch && i >= state.index && state.order.findIndex((o) => o.batch === batch) === state.index;
        return `
          <li class="p2-item ${current ? "current" : ""} ${decision ? "done" : ""} ${arriving ? "arriving" : ""}" style="--i:${i - state.index}" ${current ? 'aria-current="true"' : ""}>
            <span class="p2-avatar" style="--hue:${hue(m.fromName)}">${esc(m.initials)}</span>
            <span class="p2-item-text">
              <span class="p2-item-row"><span class="p2-item-from">${esc(m.fromName)}</span><span class="p2-item-time">${esc(m.time)}</span></span>
              <span class="p2-item-subject">${esc(m.subject)}</span>
              <span class="p2-item-preview">${esc(m.preview)}</span>
            </span>
            <span class="p2-item-side">
              <span class="p2-chan" title="${CHANNEL_LABEL[m.channel]}">${icon(CHANNEL_ICON[m.channel])}<span class="sr-only">${CHANNEL_LABEL[m.channel]}</span></span>
              ${decision ? `<span class="p2-item-result ${decision.quality}">${icon(QUALITY_ICON[decision.quality])}<span class="sr-only">${decision.quality}</span></span>` : ""}
            </span>
          </li>`;
      })
      .join("");
    const waiting = state.order.length - visible.length;
    this.root.querySelector("#p2-inbox")!.innerHTML = `
      <div class="p2-partner"></div>
      <div class="p2-panel-head">${icon("mail")}<h2>Inbox</h2><span>Batch ${batch} of 3</span></div>
      <ol class="p2-list">${items}</ol>
      <p class="p2-inbox-foot">${waiting > 0 ? `${waiting} more on the way` : "Last batch"} · ${esc(state.scenario.inbox)}</p>`;
    this.scanDesk();
  }

  private scannerObserver?: IntersectionObserver;
  private scanDesk():void {
    const state = this.state!;
    const desk = this.root.querySelector<HTMLElement>(".p2-partner")!;
    const outcome = this.decision?.quality;
    const pinned = state.evidence.length > 0;
    const cues = this.message.cues;
    desk.innerHTML = `<div class="scanner-scene"></div>
      <div class="scanner-tools"><strong>${outcome ? "Case reviewed" : "Scan clues"} · ${state.inspected.length}/${cues.length}</strong>
      <div>${cues.map(c=>{
        const picked = state.evidence.includes(c.id);
        const found = state.inspected.includes(c.id);
        return `<button class="${picked?"pinned":found?"found":""}" type="button" data-inspect="${esc(c.id)}" title="${esc(c.label)}" aria-label="Scan ${esc(c.label)}${picked?", pinned":found?", inspected":""}" ${state.phase!=="inspect"?"disabled":""}>${icon(CUE_ICON[c.kind])}${picked?"★":found?"✓":""}</button>`;
      }).join("")}</div></div>`;
    const stage=desk.querySelector<HTMLElement>(".scanner-scene")!;
    const mood = outcome === "correct" ? "win" : outcome ? "miss" : state.inspected.length ? "scan" : "idle";
    this.scannerObserver?.disconnect();
    this.scannerObserver = new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting || !stage.isConnected) return;
      observer.disconnect();
      void Promise.all([import("../../ui/diorama"), import("../../ui/flight")]).then(
        ([{project, cyan, mint, gold, coral}, {fly}]) => {
          if (!stage.isConnected) return;
          const color = outcome === "wrong" ? coral : outcome === "partial" ? gold : outcome || pinned ? mint : cyan;
          stage.innerHTML = '<span class="flight-unit" aria-hidden="true">◎</span>';
          project(stage, [{model:"pad", x:50, y:83, color}], [], (w,h) => Math.min(w*.6,h*.5));
          fly(stage,"analyst",mood);
        }
      ).catch(() => { /* Keep the scanner icon and clue controls available offline. */ });
    });
    this.scannerObserver.observe(stage);
  }

  private hot(cue: string, inner: string, cls: string, label: string): string {
    const state = this.state!;
    const found = this.message.cues.find((c) => c.id === cue);
    const revealed = !!this.decision;
    const mark = revealed && found && found.flag !== "weak" ? `mark-${found.flag}` : "";
    const seen = state.inspected.includes(cue) ? "seen" : "";
    const flag = revealed && found && found.flag !== "weak" ? `<span class="p2-flag ${found.flag}">${FLAG_LABEL[found.flag]}</span>` : "";
    return `<button type="button" draggable="${!revealed}" class="p2-hot ${cls} ${mark} ${seen}" data-cue="${esc(cue)}" aria-label="${esc(label)}">${inner}</button>${flag}`;
  }

  private blockHtml(block: BodyBlock, bubble: boolean, index: number): string {
    const wrap = (inner: string, extra = "") => (bubble ? `<div class="p2-bubble ${extra}" style="--i:${index}">${inner}</div>` : inner);
    switch (block.type) {
      case "p":
        return bubble ? wrap(esc(block.text)) : `<p>${esc(block.text)}</p>`;
      case "button":
        return wrap(`<div class="p2-cta-row">${this.hot(block.cue, esc(block.text), "p2-cta", `Inspect the button: ${block.text}`)}</div>`, "card");
      case "link":
        return wrap(`<div class="p2-link-row"><span>${esc(block.lead)}</span> ${this.hot(block.cue, `${icon("link")}<span>${esc(block.text)}</span>`, "p2-link", `Inspect the link: ${block.text}`)}</div>`);
      case "attachment":
        return wrap(
          `<div class="p2-attach-row">${this.hot(block.cue, `${icon("clip")}<span><b>${esc(block.name)}</b><small>${esc(block.meta)}</small></span>`, "p2-attach", `Inspect the attachment: ${block.name}`)}</div>`,
          "card",
        );
      case "sign":
        return bubble ? "" : `<p class="p2-sign">${block.lines.map(esc).join("<br />")}</p>`;
    }
  }

  private stageHtml(): string {
    const state = this.state!;
    const m = this.message;
    const avatar = `<span class="p2-avatar big" style="--hue:${hue(m.fromName)}">${esc(m.initials)}</span>`;
    if (m.channel === "sms") {
      const contact = m.cues.find((c) => c.id === "sender")?.facts.some((f) => /not (saved|on file)/i.test(f)) ? "Not in contacts" : "Text alerts";
      return `
        <h2 id="p2-subject" class="sr-only" tabindex="-1">${esc(m.subject)}</h2>
        <div class="p2-phone">
          <div class="p2-phone-top"><span>${esc(m.time)}</span><i></i><span>Work phone</span></div>
          <div class="p2-sms-head">${avatar}<div>${this.hot("sender", `<b>${esc(m.fromAddress)}</b><span>${contact}</span>`, "p2-sender", `Inspect the sender: ${m.fromAddress}`)}</div></div>
          <div class="p2-bubbles"><div class="p2-day">Today · ${esc(m.time)}</div>${m.body.map((b, i) => this.blockHtml(b, true, i)).join("")}</div>
          <div class="p2-compose" aria-hidden="true"><span>Text message</span>${icon("plus")}</div>
        </div>`;
    }
    if (m.channel === "chat") {
      const badge = m.external ? `<span class="p2-badge ext">External</span>` : `<span class="p2-badge org">${esc(state.scenario.org)}</span>`;
      return `
        <h2 id="p2-subject" class="sr-only" tabindex="-1">${esc(m.subject)}</h2>
        <div class="p2-chat">
          <div class="p2-chat-bar"><b>${icon("chat")}${esc(state.scenario.chatName)}</b><span>${esc(m.brand.tag)}</span></div>
          <div class="p2-chat-body">
            ${avatar}
            <div class="p2-chat-col">
              <div class="p2-chat-who">${this.hot("sender", `<b>${esc(m.fromName)}</b>${badge}<span>${esc(m.fromAddress)}</span>`, "p2-sender", `Inspect the sender: ${m.fromName}`)}<time>${esc(m.time)}</time></div>
              <div class="p2-bubbles chat">${m.body.map((b, i) => this.blockHtml(b, true, i)).join("")}</div>
            </div>
          </div>
          <div class="p2-compose" aria-hidden="true"><span>Message ${esc(m.fromName)}</span>${icon("plus")}</div>
        </div>`;
    }
    const replyTo = m.replyTo
      ? state.showReplyTo || this.decision
        ? this.hot("replyTo", `<span>reply-to: ${esc(m.replyTo)}</span>`, "p2-replyto", `Inspect the reply-to address: ${m.replyTo}`)
        : `<button type="button" class="p2-replyto-toggle" data-do="replyto">show reply-to</button>`
      : "";
    return `
      <div class="p2-mail-title"><h2 id="p2-subject" tabindex="-1">${esc(m.subject)}</h2><span class="p2-chip">${m.external ? "External" : "Internal"}</span></div>
      <div class="p2-mail-from">
        ${avatar}
        <div class="p2-mail-from-text">
          ${this.hot("sender", `<b>${esc(m.fromName)}</b><span>&lt;${esc(m.fromAddress)}&gt;</span>`, "p2-sender", `Inspect the sender: ${m.fromName}, ${m.fromAddress}`)}
          <span class="p2-mail-to">to ${esc(state.scenario.inbox)} ${replyTo}</span>
        </div>
        <span class="p2-mail-time">${esc(m.time)}</span>
      </div>
      <div class="p2-paper">
        <div class="p2-letterhead"><b>${esc(m.brand.name)}</b><span>${esc(m.brand.tag)}</span></div>
        ${m.body.map((b, i) => this.blockHtml(b, false, i)).join("")}
      </div>`;
  }

  private renderStage(fresh: boolean): void {
    const m = this.message;
    const decision = this.decision;
    const stage = this.root.querySelector<HTMLElement>("#p2-stage")!;
    const scroll = stage.scrollTop;
    const stamp = decision
      ? `<div class="p2-stamp ${decision.response} ${decision.quality}" aria-hidden="true">${decision.response === "verify" && decision.route !== "trusted" ? "Asked the sender" : STAMP[decision.response]}</div>`
      : "";
    stage.innerHTML = `<article class="p2-msg ${m.channel} ${fresh ? "arriving" : ""}"><div class="p2-channel-tag">${icon(CHANNEL_ICON[m.channel])}${CHANNEL_LABEL[m.channel]}</div>${this.stageHtml()}${stamp}</article>`;
    stage.scrollTop = fresh ? 0 : scroll;
  }

  private cueHtml(cue: Cue, index: number): string {
    const state = this.state!;
    const decision = this.decision;
    const inspected = state.inspected.includes(cue.id);
    const picked = state.evidence.includes(cue.id);
    const head = `${icon(CUE_ICON[cue.kind])}<span class="p2-cue-label">${esc(cue.label)}</span>`;
    if (decision) {
      const note = decision.evidence.includes(cue.id)
        ? cue.strength === "strong"
          ? `<p class="p2-cue-note good">${icon("check")}Your evidence · relevant</p>`
          : `<p class="p2-cue-note weak">${icon("minus")}Your evidence · weak alone</p>`
        : decision.missedCues.includes(cue.id)
          ? `<p class="p2-cue-note missed">${icon("alert")}Missed cue</p>`
          : "";
      return `
        <li class="p2-cue revealed ${cue.flag}" style="--i:${index}">
          <div class="p2-cue-head">${head}<span class="p2-flag ${cue.flag}">${FLAG_LABEL[cue.flag]}</span></div>
          <ul class="p2-facts">${cue.facts.map((f) => `<li>${factHtml(f, cue.highlight, true)}</li>`).join("")}</ul>
          <p class="p2-why">${esc(cue.why)}</p>${note}
        </li>`;
    }
    if (!inspected) {
      return `<li class="p2-cue" style="--i:${index}"><button type="button" class="p2-cue-head" data-inspect="${esc(cue.id)}">${head}<span class="p2-cue-state">Inspect${icon("chevron")}</span></button></li>`;
    }
    const full = !picked && state.evidence.length >= MAX_EVIDENCE;
    return `
      <li draggable="true" class="p2-cue open ${picked ? "picked" : ""}" data-cue-card="${esc(cue.id)}" style="--i:${index}">
        <div class="p2-cue-head">${head}${picked ? `<span class="p2-cue-state on">${icon("check")}Evidence</span>` : ""}</div>
        <ul class="p2-facts">${cue.facts.map((f) => `<li>${factHtml(f, cue.highlight, false)}</li>`).join("")}</ul>
        <button type="button" class="p2-evidence-btn" data-evidence="${esc(cue.id)}" aria-pressed="${picked}" ${full ? "disabled" : ""}>${picked ? "Remove from evidence" : full ? "Evidence is full" : "Use as evidence"}</button>
      </li>`;
  }

  private renderInspector(fresh: boolean): void {
    const state = this.state!;
    const decision = this.decision;
    const panel = this.root.querySelector<HTMLElement>("#p2-inspector")!;
    const scroll = panel.querySelector<HTMLElement>(".p2-tabpanel")?.scrollTop ?? 0;
    const tabs = `
      <div class="p2-tabs" role="tablist">
        <button type="button" role="tab" id="p2-tab-cues" aria-controls="p2-tabpanel" aria-selected="${state.tab === "cues"}" data-tab="cues">${icon("search")}Inspector</button>
        <button type="button" role="tab" id="p2-tab-reference" aria-controls="p2-tabpanel" aria-selected="${state.tab === "reference"}" data-tab="reference">${icon("building")}On file</button>
      </div>`;
    const body =
      state.tab === "reference"
        ? `<p class="p2-hint">What ${esc(state.scenario.org)} has on file. Compare the message with it.</p>${state.scenario.reference.map((s) => `<div class="p2-ref"><h3>${esc(s.title)}</h3><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("")}`
        : `<p class="p2-hint">${decision ? "What each cue showed, and how your evidence held up." : `Drag clues to evidence or tap to inspect.`}</p>
           <ul class="p2-cues ${fresh || decision ? "stagger" : ""}">${this.message.cues.map((c, i) => this.cueHtml(c, i)).join("")}</ul>`;
    panel.innerHTML = `${tabs}<div class="p2-tabpanel" id="p2-tabpanel" role="tabpanel" aria-labelledby="p2-tab-${state.tab}">${body}</div>`;
    if (!fresh) panel.querySelector<HTMLElement>(".p2-tabpanel")!.scrollTop = scroll;
  }

  private slotsHtml(): string {
    const state = this.state!;
    const slots = Array.from({ length: MAX_EVIDENCE }, (_, i) => {
      const id = state.evidence[i];
      const cue = id ? this.message.cues.find((c) => c.id === id) : undefined;
      return cue
        ? `<button type="button" class="p2-slot filled" data-evidence="${esc(cue.id)}" aria-label="Remove ${esc(cue.label)} from evidence">${icon(CUE_ICON[cue.kind])}<span>${esc(cue.label)}</span>${icon("cross")}</button>`
        : `<span class="p2-slot">${icon("plus")}<span>Evidence ${i + 1}</span></span>`;
    }).join("");
    return `<div class="p2-slots" id="p2-slots"><span class="p2-slots-k">Drop evidence here</span>${slots}</div>`;
  }

  private renderActions(fresh: boolean): void {
    const state = this.state!;
    const box = this.root.querySelector<HTMLElement>("#p2-actions")!;
    const m = this.message;
    if (state.phase === "inspect") {
      box.className = `p2-actions sticky ${fresh ? "arriving" : ""}`;
      box.innerHTML = `
        ${this.slotsHtml()}
        <div class="p2-verdicts">
          ${(["report", "safe", "verify"] as const)
            .map(
              (v) => `
            <button type="button" class="p2-verdict ${v}" data-verdict="${v}">
              <span class="p2-verdict-ico">${icon(VERDICT_ICON[v])}</span>
              <span class="p2-verdict-text"><b>${VERDICT_LABEL[v]}</b><small>${VERDICT_HINT[v]}</small></span>
              <kbd>${VERDICT_KEY[v]}</kbd>
            </button>`,
            )
            .join("")}
        </div>`;
      return;
    }
    if (state.phase === "route") {
      const routes = verifyRouteOrder(state.seed, m.id);
      box.className = "p2-actions";
      box.innerHTML = `
        <div class="p2-route" role="group" aria-labelledby="p2-route-title">
          <div class="p2-route-head">
            <span class="p2-verdict-ico">${icon("phone")}</span>
            <div><h3 id="p2-route-title" tabindex="-1">How will you check it?</h3><p>Pick one. The clock is still running.</p></div>
            <button type="button" class="p2-back" data-do="route-back">${icon("back")}Back <kbd>Esc</kbd></button>
          </div>
          <div class="p2-route-options">
            ${routes.map((r, i) => `<button type="button" class="p2-route-btn" data-route="${r}" style="--i:${i}"><kbd>${i + 1}</kbd><span>${esc(m.verify[r])}</span></button>`).join("")}
          </div>
        </div>`;
      return;
    }
    if (state.phase === "calling") {
      const label = m.verify[state.route ?? "reply"];
      box.className = "p2-actions";
      box.innerHTML = `
        <div class="p2-call" role="status">
          <span class="p2-call-ico">${icon(state.route === "reply" ? "reply" : "phone")}<i></i><i></i></span>
          <div><b>Checking…</b><p>${esc(label)}</p></div>
          <span class="p2-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        </div>`;
      return;
    }
    const decision = this.decision!;
    const last = state.index === state.order.length - 1;
    const p = decision.points;
    const chips = [
      `<span class="p2-chip-pt">Decision <b>+${p.accuracy}</b></span>`,
      p.evidence ? `<span class="p2-chip-pt">Evidence <b>+${p.evidence}</b></span>` : "",
      p.streak ? `<span class="p2-chip-pt hot">Streak <b>+${p.streak}</b></span>` : "",
      p.speed ? `<span class="p2-chip-pt">Speed <b>+${p.speed}</b></span>` : "",
    ].join("");
    const coach =
      decision.quality === "correct" && decision.strongPicked.length === 0
        ? `<p class="p2-result-coach">Streak reset. Pin stronger evidence.</p>`
        : decision.missedCues.length
          ? `<p class="p2-result-coach">Missed cues are marked in the Inspector.</p>`
          : "";
    const checked = decision.response === "verify" ? `<span class="p2-result-k">${decision.route === "trusted" ? "What the check found" : "What came back"}</span>` : "";
    box.className = "p2-actions";
    box.innerHTML = `
      <div class="p2-result ${decision.quality}">
        <span class="p2-result-ico" id="p2-result-ico">${icon(QUALITY_ICON[decision.quality])}</span>
        <div class="p2-result-text">
          <h3 id="p2-result-title" tabindex="-1">${esc(resultTitle(m, decision))}<span> · ${esc(m.headline)}</span></h3>
          ${checked}<p>${esc(feedbackText(m, decision))}</p>${coach}
          <div class="p2-points">${chips}<span class="p2-total" id="p2-total">+${p.total}</span></div>
        </div>
        <button type="button" class="p2-next" data-do="next">${last ? "See debrief" : "Next message"} <kbd>N</kbd></button>
      </div>`;
  }

  private nextStep(): NextStep {
    const state = this.state!;
    const m = this.message;
    if (state.phase === "result") {
      const last = state.index === state.order.length - 1;
      const total = this.decision!.points.total;
      return {
        label: "Done",
        tone: "ready",
        text: `<strong>+${total} points.</strong> Read why in the result and the Inspector, then press <strong>${last ? "See debrief" : "Next message"}</strong> (<kbd>N</kbd>).`,
        targets: [".p2-next"],
      };
    }
    if (state.phase === "calling") return { label: "Checking", text: "Making the check…" };
    if (state.phase === "route") {
      return { label: "Verify", text: "Choose <strong>how</strong> you will check this message.", hint: "Press <kbd>1</kbd>, <kbd>2</kbd> or <kbd>3</kbd>, or <kbd>Esc</kbd> to go back.", targets: [] };
    }
    if (m.guided) {
      const label = `Guided ${Math.min(4, 1 + (state.inspected.includes("sender") ? 1 : 0) + (state.inspected.length >= 2 ? 1 : 0) + (state.evidence.length ? 1 : 0))} / 4`;
      const hint = "This first message is untimed.";
      if (!state.inspected.includes("sender")) return { label, text: "Inspect the <strong>sender</strong>.", hint, targets: ["#p2-stage .p2-hot[data-cue='sender']"] };
      if (state.inspected.length < 2) return { label, text: "Inspect another clue.", hint, targets: [".p2-cue-head[data-inspect]"] };
      if (state.evidence.length === 0) return { label, text: "Drag a clue or tap <strong>Use as evidence</strong>.", hint, targets: [".p2-evidence-btn"] };
      return { label, text: "Make your call.", hint: "Use On file to compare.", targets: [".p2-verdicts"] };
    }
    if (state.inspected.length === 0) return { text: "Inspect the message: select the sender, a link or an attachment, or a row in the Inspector.", hint: `Then pick up to ${MAX_EVIDENCE} cues as evidence and respond.` };
    if (state.evidence.length === 0) return { text: "Press <strong>Use as evidence</strong> on a cue that supports your decision, then respond.", hint: "<kbd>R</kbd> report · <kbd>S</kbd> safe · <kbd>V</kbd> verify" };
    return { label: "Ready", tone: "ready", text: "Respond when you are ready: <kbd>R</kbd> report · <kbd>S</kbd> safe · <kbd>V</kbd> verify.", hint: `Evidence ${state.evidence.length} / ${MAX_EVIDENCE}.` };
  }

  private renderNext(): void {
    const bar = this.root.querySelector<HTMLElement>("#p2-next");
    if (bar) renderNextStep(bar, this.nextStep());
  }

  // ---------- moves ----------
  private inspect(cueId: string, from: "message" | "inspector"): void {
    const state = this.state!;
    if (state.phase !== "inspect") return;
    const cue = this.message.cues.find((c) => c.id === cueId);
    if (!cue) return;
    state.tab = "cues";
    const first = !state.inspected.includes(cueId);
    if (first) {
      state.inspected.push(cueId);
      this.host().record({ verb: "inspected", object: `${this.message.id}/${cueId}` });
      effect("sweep",.35);
    } else sfx("tick");
    this.renderStage(false);
    this.renderInspector(false);
    this.renderNext();
    this.scanDesk();
    const card = this.root.querySelector<HTMLElement>(`[data-cue-card="${CSS.escape(cueId)}"]`);
    if (card) {
      if (first) card.classList.add("scanning");
      else retrigger(card, "juice-flash");
      card.scrollIntoView({ block: "nearest", behavior: "auto" });
      if (from === "inspector") card.querySelector<HTMLElement>(".p2-evidence-btn")?.focus();
    }
    const spot = this.root.querySelector<HTMLElement>(`#p2-stage .p2-hot[data-cue="${CSS.escape(cueId)}"]`);
    if (spot && first) spot.classList.add("scanning");
    if (first) announce(`${cue.label}: ${cue.facts.join(". ")}`);
  }

  private toggleEvidence(cueId: string): void {
    const state = this.state!;
    if (state.phase !== "inspect") return;
    const cue = this.message.cues.find((c) => c.id === cueId);
    if (!cue) return;
    const at = state.evidence.indexOf(cueId);
    if (at >= 0) {
      state.evidence.splice(at, 1);
      sfx("drop");
      announce(`${cue.label} removed from evidence.`);
    } else {
      if (state.evidence.length >= MAX_EVIDENCE) return;
      state.evidence.push(cueId);
      this.host().record({ verb: "selected", object: `${this.message.id}/${cueId}` });
      effect("pin");
      announce(`${cue.label} added as evidence. ${state.evidence.length} of ${MAX_EVIDENCE}.`);
    }
    this.scanDesk();
    const source = this.root.querySelector<HTMLElement>(`[data-cue-card="${CSS.escape(cueId)}"] .p2-evidence-btn`);
    const origin = source?.getBoundingClientRect();
    this.renderInspector(false);
    this.renderActions(false);
    this.renderNext();
    if (at < 0) {
      const slot = this.root.querySelectorAll<HTMLElement>(".p2-slot.filled")[state.evidence.length - 1];
      if (slot) {
        retrigger(slot, "juice-pop");
        if (origin) floatText({ x: origin.left + origin.width / 2, y: origin.top }, cue.label, { to: slot, tone: "info" });
      }
    }
    this.root.querySelector<HTMLElement>(`[data-cue-card="${CSS.escape(cueId)}"] .p2-evidence-btn`)?.focus();
  }

  private choose(response: Verdict): void {
    const state = this.state!;
    if (state.phase !== "inspect") return;
    if (response === "verify") {
      state.phase = "route";
      this.scanDesk();
      sfx("pop");
      this.renderActions(false);
      this.renderNext();
      this.revealActions();
      this.root.querySelector<HTMLElement>(".p2-route-btn")?.focus({ preventScroll: true });
      return;
    }
    this.decide(response, null);
  }

  private chooseRoute(route: VerifyRoute): void {
    const state = this.state!;
    if (state.phase !== "route") return;
    state.route = route;
    state.phase = "calling";
    // The clock stops when the check is made, not when its answer comes back.
    const seconds = this.seconds();
    sfx("ring");
    this.renderActions(false);
    this.renderNext();
    announce("Making the check.");
    this.pending = afterMotion(1500, () => {
      if (this.state !== state) return;
      sfx("connect");
      this.decide("verify", route, seconds);
    });
  }

  private decide(response: Verdict, route: VerifyRoute | null, secondsAt?: number): void {
    const state = this.state!;
    const m = this.message;
    const before = state.score;
    const decision = scoreDecision(m, response, route, state.evidence, secondsAt ?? this.seconds(), state.streak, state.inspected);
    state.decisions.push(decision);
    state.score += decision.points.total;
    state.streak = decision.streakAfter;
    state.phase = "result";
    this.host().record({
      verb: "answered",
      object: m.id,
      result: { response, route: decision.route, best: decision.best, quality: decision.quality, evidence: decision.evidence, points: decision.points.total },
    });
    sfx("stamp");
    this.renderHud();
    this.renderInbox(false);
    this.renderStage(false);
    this.renderInspector(false);
    this.renderActions(false);
    this.renderNext();

    const stage = this.root.querySelector<HTMLElement>("#p2-stage")!;
    const ico = this.root.querySelector<HTMLElement>("#p2-result-ico");
    const scoreEl = this.root.querySelector<HTMLElement>("#p2-score")!;
    const total = this.root.querySelector<HTMLElement>("#p2-total");
    scoreEl.textContent = String(before);
    afterMotion(260, () => {
      if (this.state !== state) return;
      if (decision.quality === "correct") {
        sfx(decision.streakAfter >= 2 ? "great" : "good");
        if (ico) burst(ico, { tone: decision.streakAfter >= 3 ? "gold" : "good", count: decision.streakAfter >= 3 ? 26 : 16 });
      } else if (decision.quality === "partial") {
        sfx("partial");
      } else {
        sfx("bad");
        shake(stage);
        if (ico) burst(ico, { tone: "bad", count: 8, spread: 50 });
      }
    });
    const land = (): void => {
      if (this.state !== state) return;
      countUp(scoreEl, before, state.score, 500);
      retrigger(this.root.querySelector("#p2-score-box"), "juice-pop");
      if (decision.streakAfter >= 2) {
        sfx("combo");
        retrigger(this.root.querySelector("#p2-streak"), "juice-pop");
      }
    };
    if (decision.points.total > 0 && total) afterMotion(420, () => floatText(total, `+${decision.points.total}`, { to: scoreEl, tone: "gold", onArrive: land }));
    else land();

    this.revealActions();
    const title = resultTitle(m, decision);
    announce(`${title}. ${m.headline} ${decision.points.total} points.`);
    this.root.querySelector<HTMLElement>("#p2-result-title")?.focus({ preventScroll: true });
  }

  // On narrow screens the response area sits below the Inspector: bring it into view.
  private revealActions(): void {
    if (window.matchMedia("(max-width: 1000px)").matches) this.root.querySelector("#p2-actions")?.scrollIntoView({ block: "center" });
  }

  private next(): void {
    const state = this.state!;
    if (state.phase !== "result") return;
    if (state.index === state.order.length - 1) {
      const run: DrillRun = {
        scenario: state.scenario,
        seed: state.seed,
        order: state.order,
        decisions: state.decisions,
        durationSeconds: Math.round((performance.now() - state.startedAt) / 1000),
      };
      this.callbacks.onComplete(run);
      return;
    }
    const batchBefore = this.message.batch;
    state.index += 1;
    state.inspected = [];
    state.evidence = [];
    state.phase = "inspect";
    state.route = null;
    state.showReplyTo = false;
    state.tab = "cues";
    state.elapsedMs = 0;
    sfx("whoosh");
    this.renderAll(true);
    const m = this.message;
    announce(`${m.batch !== batchBefore ? `Batch ${m.batch}. ` : ""}Message ${state.index + 1} of ${state.order.length}, ${CHANNEL_LABEL[m.channel]}: ${m.subject}, from ${m.fromName}.`);
    this.root.querySelector<HTMLElement>("#p2-subject")?.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 1000px)").matches) this.root.querySelector("#p2-stage")?.scrollIntoView({ block: "start" });
  }

  // ---------- input ----------
  private onClick(event: Event): void {
    if (!this.state) return;
    const target = event.target as HTMLElement;
    const pick = <T extends string>(attr: string): T | undefined => target.closest<HTMLElement>(`[data-${attr}]`)?.dataset[attr] as T | undefined;
    const action = pick<string>("do");
    if (action === "help") return this.callbacks.onHelp();
    if (action === "exit") return this.callbacks.onExit();
    if (action === "sound") {
      if (this.callbacks.onToggleSound()) sfx("pop");
      return this.renderSound();
    }
    if (action === "next") return this.next();
    if (action === "route-back") return this.routeBack();
    if (action === "replyto") {
      this.state.showReplyTo = true;
      this.renderStage(false);
      return this.inspect("replyTo", "message");
    }
    const tab = pick<"cues" | "reference">("tab");
    if (tab) {
      this.state.tab = tab;
      sfx("tick");
      this.renderInspector(false);
      this.root.querySelector<HTMLElement>(`#p2-tab-${tab}`)?.focus();
      return;
    }
    const evidence = pick<string>("evidence");
    if (evidence) return this.toggleEvidence(evidence);
    const inspect = pick<string>("inspect");
    if (inspect) return this.inspect(inspect, "inspector");
    const cue = pick<string>("cue");
    if (cue && target.closest("#p2-stage")) return this.inspect(cue, "message");
    const verdict = pick<Verdict>("verdict");
    if (verdict) return this.choose(verdict);
    const route = pick<VerifyRoute>("route");
    if (route) return this.chooseRoute(route);
  }

  private routeBack(): void {
    const state = this.state!;
    if (state.phase !== "route") return;
    state.phase = "inspect";
    this.scanDesk();
    sfx("tick");
    this.renderActions(false);
    this.renderNext();
    this.root.querySelector<HTMLElement>(".p2-verdict.verify")?.focus();
  }

  private onKey(event: KeyboardEvent): void {
    const state = this.state;
    if (!state || this.root.hidden || isTutorialOpen() || isModalOpen()) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const key = event.key.toLowerCase();
    if (state.phase === "inspect") {
      const verdict = ({ r: "report", s: "safe", v: "verify" } as Record<string, Verdict>)[key];
      if (verdict) {
        event.preventDefault();
        this.choose(verdict);
      }
    } else if (state.phase === "route") {
      if (key === "escape") {
        event.preventDefault();
        this.routeBack();
      } else if (["1", "2", "3"].includes(key)) {
        event.preventDefault();
        this.chooseRoute(verifyRouteOrder(state.seed, this.message.id)[Number(key) - 1]);
      }
    } else if (state.phase === "result" && key === "n") {
      event.preventDefault();
      this.next();
    }
  }
}
