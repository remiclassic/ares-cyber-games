import "./juice.css";

// Game-feel helpers shared by the v2 practices: small synthesised sounds and DOM effects
// (count-up numbers, floating points, particle bursts, shakes). Everything here is decoration:
// with reduced motion on, effects are skipped and values are set at once; with sound off,
// nothing plays. No game rule depends on any of it.

export function motionOK(): boolean {
  return !document.documentElement.classList.contains("reduce-motion");
}

// ---------- sound ----------
let context: AudioContext | null = null;
let soundOn = true;

export function setJuiceSound(on: boolean): void {
  soundOn = on;
}

// [frequency Hz, duration s, wave, volume, slide-to Hz (optional)]
type Note = readonly [number, number, OscillatorType, number, number?];

const SOUNDS = {
  tick: [[1200, 0.025, "square", 0.02]],
  pop: [[520, 0.05, "sine", 0.06, 880]],
  whoosh: [[220, 0.14, "sine", 0.04, 660]],
  scan: [[900, 0.09, "sine", 0.03, 1500]],
  pick: [[660, 0.05, "triangle", 0.05], [990, 0.07, "triangle", 0.05]],
  drop: [[500, 0.06, "triangle", 0.04, 300]],
  stamp: [[140, 0.09, "square", 0.07, 70], [90, 0.1, "triangle", 0.06]],
  ring: [[480, 0.16, "sine", 0.04], [0, 0.06, "sine", 0], [480, 0.16, "sine", 0.04]],
  connect: [[700, 0.06, "sine", 0.05], [1050, 0.09, "sine", 0.05]],
  good: [[523, 0.08, "sine", 0.06], [659, 0.08, "sine", 0.06], [784, 0.14, "sine", 0.06]],
  great: [[523, 0.07, "sine", 0.06], [659, 0.07, "sine", 0.06], [784, 0.07, "sine", 0.06], [1047, 0.2, "sine", 0.06]],
  partial: [[440, 0.1, "triangle", 0.05], [415, 0.14, "triangle", 0.05]],
  bad: [[300, 0.12, "sawtooth", 0.035, 180], [160, 0.2, "sawtooth", 0.035]],
  combo: [[784, 0.05, "square", 0.03], [1175, 0.09, "square", 0.03]],
  build: [[200, 0.08, "triangle", 0.06, 420], [620, 0.1, "sine", 0.05]],
  shield: [[320, 0.07, "square", 0.035, 200]],
  deliver: [[980, 0.05, "sine", 0.035]],
  breach: [[600, 0.1, "square", 0.04, 300], [300, 0.16, "square", 0.04, 150]],
  zap: [[1400, 0.05, "sawtooth", 0.03, 200], [90, 0.12, "square", 0.04]],
  launch: [[260, 0.2, "sine", 0.05, 780]],
  win: [[523, 0.1, "sine", 0.06], [659, 0.1, "sine", 0.06], [784, 0.1, "sine", 0.06], [1047, 0.12, "sine", 0.06], [1319, 0.3, "sine", 0.06]],
} satisfies Record<string, readonly Note[]>;

export type SoundName = keyof typeof SOUNDS;

export function sfx(name: SoundName): void {
  if (!soundOn) return;
  try {
    context ??= new AudioContext();
    let at = context.currentTime;
    for (const [frequency, duration, type, volume, slideTo] of SOUNDS[name] as readonly Note[]) {
      if (frequency > 0 && volume > 0) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, at);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + duration);
        gain.gain.setValueAtTime(volume, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        osc.connect(gain).connect(context.destination);
        osc.start(at);
        osc.stop(at + duration + 0.02);
      }
      at += duration * 0.92;
    }
  } catch {
    // Audio is optional.
  }
}

// ---------- effects ----------
type Point = Readonly<{ x: number; y: number }>;

function centre(target: Element | Point): Point {
  if (!(target instanceof Element)) return target;
  const box = target.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function layer(): HTMLElement {
  let element = document.querySelector<HTMLElement>("#juice-layer");
  if (!element) {
    element = document.createElement("div");
    element.id = "juice-layer";
    element.setAttribute("aria-hidden", "true");
    document.body.appendChild(element);
  }
  return element;
}

const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

// Animates a number in an element. Sets the final value at once under reduced motion.
export function countUp(element: HTMLElement, from: number, to: number, ms = 650, format: (n: number) => string = (n) => String(n)): void {
  if (!motionOK() || from === to) {
    element.textContent = format(to);
    return;
  }
  const started = performance.now();
  const token = String(started);
  element.dataset.count = token;
  const frame = (now: number): void => {
    if (element.dataset.count !== token) return;
    const t = Math.min(1, (now - started) / ms);
    element.textContent = format(Math.round(from + (to - from) * easeOut(t)));
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // A background tab gets no animation frames: make sure the final value still lands.
  window.setTimeout(() => {
    if (element.dataset.count === token) element.textContent = format(to);
  }, ms + 250);
}

export type Tone = "good" | "bad" | "gold" | "info";

// A short label that rises from `from` and, if `to` is given, flies on to it (points to the score).
export function floatText(from: Element | Point, text: string, options: Readonly<{ to?: Element; tone?: Tone; onArrive?: () => void }> = {}): void {
  if (!motionOK()) {
    options.onArrive?.();
    return;
  }
  const start = centre(from);
  const node = document.createElement("div");
  node.className = `juice-float ${options.tone ?? "good"}`;
  node.textContent = text;
  node.style.left = `${start.x}px`;
  node.style.top = `${start.y}px`;
  layer().appendChild(node);
  const end = options.to ? centre(options.to) : { x: start.x, y: start.y - 70 };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const frames: Keyframe[] = options.to
    ? [
        { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
        { transform: "translate(-50%, -120%) scale(1.25)", opacity: 1, offset: 0.25 },
        { transform: "translate(-50%, -120%) scale(1)", opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0.2 },
      ]
    : [
        { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
        { transform: "translate(-50%, -110%) scale(1.2)", opacity: 1, offset: 0.2 },
        { transform: `translate(-50%, calc(-50% + ${dy}px)) scale(1)`, opacity: 0 },
      ];
  const duration = options.to ? 950 : 1100;
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    node.remove();
    options.onArrive?.();
  };
  node.animate(frames, { duration, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" }).onfinish = finish;
  // Animations stall in a background tab; the callback must not.
  window.setTimeout(finish, duration + 200);
}

const BURST_COLORS: Record<Tone, readonly string[]> = {
  good: ["#3ddc84", "#8ff5bd", "#38d6f5", "#ffffff"],
  bad: ["#ff5d6c", "#ff9aa3", "#f6b93b"],
  gold: ["#fde047", "#f6b93b", "#ffffff", "#38d6f5"],
  info: ["#38d6f5", "#6aa8ff", "#ffffff"],
};

// A small spray of particles from a point.
export function burst(at: Element | Point, options: Readonly<{ tone?: Tone; count?: number; spread?: number }> = {}): void {
  if (!motionOK()) return;
  const origin = centre(at);
  const colors = BURST_COLORS[options.tone ?? "good"];
  const count = options.count ?? 16;
  const spread = options.spread ?? 90;
  const host = layer();
  for (let i = 0; i < count; i += 1) {
    const dot = document.createElement("i");
    dot.className = "juice-dot";
    const size = 4 + Math.random() * 6;
    dot.style.cssText = `left:${origin.x}px;top:${origin.y}px;width:${size}px;height:${size}px;background:${colors[i % colors.length]};border-radius:${Math.random() > 0.5 ? "50%" : "2px"}`;
    host.appendChild(dot);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const distance = spread * (0.45 + Math.random() * 0.75);
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    dot
      .animate(
        [
          { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
          { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y + 26}px)) scale(0.2) rotate(${Math.random() * 360}deg)`, opacity: 0 },
        ],
        { duration: 520 + Math.random() * 380, easing: "cubic-bezier(0.1, 0.7, 0.3, 1)" },
      )
      .finished.then(() => dot.remove(), () => dot.remove());
    window.setTimeout(() => dot.remove(), 1400);
  }
}

// Confetti across the top of the screen for a strong finish.
export function confetti(tone: Tone = "gold"): void {
  if (!motionOK()) return;
  const width = window.innerWidth;
  for (let i = 0; i < 5; i += 1) {
    window.setTimeout(() => burst({ x: width * (0.15 + 0.175 * i), y: window.innerHeight * 0.28 }, { tone, count: 18, spread: 150 }), i * 110);
  }
}

export function shake(element: Element, strength = 7): void {
  if (!motionOK()) return;
  const s = strength;
  element.animate(
    [
      { transform: "translate(0, 0)" },
      { transform: `translate(${-s}px, ${s * 0.3}px)` },
      { transform: `translate(${s}px, ${-s * 0.3}px)` },
      { transform: `translate(${-s * 0.6}px, 0)` },
      { transform: `translate(${s * 0.4}px, 0)` },
      { transform: "translate(0, 0)" },
    ],
    { duration: 340, easing: "ease-out" },
  );
}

// Restarts a CSS animation class on an element (pop, flash, glow).
export function retrigger(element: Element | null, className: string): void {
  if (!element) return;
  element.classList.remove(className);
  void (element as HTMLElement).offsetWidth;
  element.classList.add(className);
}

// Runs `callback` after `ms`, or at once under reduced motion.
export function afterMotion(ms: number, callback: () => void): number {
  return window.setTimeout(callback, motionOK() ? ms : 0);
}
