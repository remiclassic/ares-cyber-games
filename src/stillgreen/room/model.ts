import * as THREE from "three";
import { TABLE, box, std } from "./set";
import type { RoomView } from "./view";

// The system model on the centre table: Tidewell's sign-in path as a tabletop diorama.
// It draws what the player has evidence for. Before the limiter log is read, every household
// sails through and the model tells the same green story as the wall. Each card makes it truer.

const Y = 0.012;
const X = { start: -0.96, edge: -0.7, limiter: -0.36, step1: -0.02, step2: 0.28, store: 0.62 };
const RING = { x: -0.19, z: -0.42 };
const GHOST = 0x44505e;
const USER = new THREE.Color(0.35, 0.7, 1.15);
const USER_DENIED = new THREE.Color(0.28, 0.32, 0.42);
const INTRUDER = new THREE.Color(2.6, 1.25, 0.2);

type Mote = { kind: "user" | "intruder"; x: number; z: number; lane: number; speed: number; state: "in" | "back" | "over" | "export" | "wait"; wait: number; hop: number };

export type ModelTag = { id: string; pos: THREE.Vector3; title: string; sub: string; ghost: boolean };

export function buildModel(scene: THREE.Scene) {
  const g = new THREE.Group();
  g.position.copy(TABLE);
  scene.add(g);
  const plinth = std(0x151a20, 0.45, 0.5);
  const ghost = () => std(GHOST, 0.7, 0, { transparent: true, opacity: 0.32, depthWrite: false });
  const lit = (color: number, intensity = 1.6) => std(0x0c0f13, 0.4, 0.3, { emissive: color, emissiveIntensity: intensity });

  // A faint guide line for the path.
  const path = new THREE.Mesh(new THREE.PlaneGeometry(X.store - X.start, 0.012), new THREE.MeshBasicMaterial({ color: 0x24313f }));
  path.rotation.x = -Math.PI / 2;
  path.position.set((X.start + X.store) / 2, Y, 0);
  g.add(path);

  for (const x of [X.edge, X.limiter, X.step1, X.step2, X.store]) box(g, 0.2, 0.02, 0.26, plinth, x, 0.01, 0, 0.006).castShadow = false;

  // Edge: an arch.
  const edgeMat = lit(0x6fd0f2, 0.55);
  box(g, 0.022, 0.13, 0.022, edgeMat, X.edge, 0.085, -0.1);
  box(g, 0.022, 0.13, 0.022, edgeMat, X.edge, 0.085, 0.1);
  box(g, 0.022, 0.022, 0.222, edgeMat, X.edge, 0.158, 0);
  const bar = box(g, 0.02, 0.1, 0.2, std(0x200807, 0.4, 0, { emissive: 0xff4a3a, emissiveIntensity: 2.2 }), X.edge, 0.08, 0);
  bar.visible = false;

  // Limiter: one bucket, or one per client.
  const bucketGhost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 28, 1, true), ghost());
  bucketGhost.position.set(X.limiter, 0.095, 0);
  g.add(bucketGhost);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.17, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xcfe2f2, transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  shell.position.set(X.limiter, 0.105, 0);
  const fillMat = std(0x241503, 0.4, 0, { emissive: 0xf0a020, emissiveIntensity: 2.0 });
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.16, 32), fillMat);
  fill.position.set(X.limiter, 0.1, 0);
  g.add(shell, fill);
  const small = new THREE.Group();
  small.position.set(X.limiter, 0, 0);
  const smallFill = std(0x06140f, 0.4, 0, { emissive: 0x45d98a, emissiveIntensity: 1.5 });
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05 + (i % 3) * 0.02, 14), smallFill);
    c.position.set(Math.cos(a) * 0.06, 0.045 + (i % 3) * 0.01, Math.sin(a) * 0.085);
    small.add(c);
  }
  g.add(small);

  // The two sign-in steps: frames with a bar that drops.
  const gate = (x: number) => {
    const frame = lit(0x6fd0f2, 0.5);
    box(g, 0.02, 0.12, 0.02, frame, x, 0.08, -0.095);
    box(g, 0.02, 0.12, 0.02, frame, x, 0.08, 0.095);
    box(g, 0.02, 0.02, 0.21, frame, x, 0.147, 0);
    return frame;
  };
  gate(X.step1);
  const step2Frame = gate(X.step2);
  const step2Bar = box(g, 0.012, 0.012, 0.19, std(0x06140f, 0.4, 0, { emissive: 0x45d98a, emissiveIntensity: 1.8 }), X.step2, 0.06, 0);

  // Session store: a small rack of tokens. Tagged ones glow amber.
  const TOK = 24;
  const tokens = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), new THREE.MeshBasicMaterial(), TOK);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < TOK; i += 1) {
    m4.makeTranslation(X.store - 0.04 + (i % 4) * 0.03, 0.04 + Math.floor(i / 8) * 0.032, -0.05 + (Math.floor(i / 4) % 2) * 0.1);
    tokens.setMatrixAt(i, m4);
  }
  g.add(tokens);

  // Household export: a chute off the side of the board, with a gate.
  const chuteMat = std(GHOST, 0.6, 0, { transparent: true, opacity: 0.35, depthWrite: false });
  box(g, 0.05, 0.012, 0.34, chuteMat, X.store, 0.02, 0.3);
  const chuteGate = box(g, 0.08, 0.07, 0.012, std(0x200807, 0.4, 0, { emissive: 0xff4a3a, emissiveIntensity: 2 }), X.store, 0.05, 0.2);
  chuteGate.visible = false;

  // Request trace: a ring that fills, wraps, or goes dark.
  const SEG = 12;
  const ring = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.014, 0.018), new THREE.MeshBasicMaterial(), SEG);
  for (let i = 0; i < SEG; i += 1) {
    const a = (i / SEG) * Math.PI * 2;
    m4.makeRotationY(-a);
    m4.setPosition(RING.x + Math.cos(a) * 0.075, 0.03, RING.z + Math.sin(a) * 0.075);
    ring.setMatrixAt(i, m4);
  }
  g.add(ring);
  const copy = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 24), std(0x06121a, 0.4, 0, { emissive: 0x6fd0f2, emissiveIntensity: 1.8 }));
  copy.position.set(RING.x + 0.17, 0.02, RING.z);
  copy.visible = false;
  g.add(copy);

  // Traffic.
  const N = 110;
  const motes: Mote[] = [];
  let seed = 31337;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i += 1) {
    motes.push({ kind: i < 78 ? "user" : "intruder", x: X.start + rnd() * (X.store - X.start), z: 0, lane: (rnd() - 0.5) * 0.14, speed: 0.16 + rnd() * 0.14, state: "in", wait: rnd() * 3, hop: 0 });
  }
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshBasicMaterial(), N);
  dots.frustumCulled = false;
  g.add(dots);
  const glow = new THREE.PointLight(0x45d98a, 0.4, 2.6, 1.8);
  glow.position.set(0, 0.7, 0);
  g.add(glow);

  let view: RoomView["model"] | null = null;
  let restarts = 0;
  let dark = 0;
  const col = new THREE.Color();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  const respawn = (mo: Mote, stagger = true) => {
    mo.x = X.start;
    mo.state = "wait";
    mo.wait = stagger ? rnd() * 2.4 : 0;
    mo.lane = (rnd() - 0.5) * 0.14;
    mo.hop = 0;
    mo.z = mo.lane;
  };

  return {
    group: g,
    set(v: RoomView["model"]) {
      view = v;
      if (v.restarts > restarts) dark = 1.6;
      restarts = v.restarts;
      const lk = v.limiter !== "unknown";
      bucketGhost.visible = !lk;
      shell.visible = fill.visible = v.limiter === "shared";
      small.visible = v.limiter === "split";
      bar.visible = v.blocked;
      const s2 = v.step2;
      step2Frame.emissive.set(s2 === "unknown" ? 0x6fd0f2 : s2 === "open" ? 0xf0a020 : 0x45d98a);
      step2Frame.emissiveIntensity = s2 === "unknown" ? 0.5 : 1.3;
      step2Bar.visible = s2 !== "unknown";
      step2Bar.position.y = s2 === "open" ? 0.165 : 0.06;
      (step2Bar.material as THREE.MeshStandardMaterial).emissive.set(s2 === "open" ? 0xf0a020 : 0x45d98a);
      const tagged = v.store === null ? 0 : Math.min(TOK, Math.ceil((v.store / 61) * 9));
      for (let i = 0; i < TOK; i += 1) {
        if (v.store === null) col.setRGB(0.1, 0.12, 0.15);
        else if (i < tagged) col.copy(INTRUDER);
        else col.setRGB(0.2, 0.5, 0.75);
        tokens.setColorAt(i, col);
      }
      if (tokens.instanceColor) tokens.instanceColor.needsUpdate = true;
      const ex = v.exportPath;
      chuteMat.color.set(ex === "unknown" ? GHOST : 0x2a3340);
      chuteMat.opacity = ex === "unknown" ? 0.3 : 0.9;
      chuteGate.visible = ex === "off";
      const lost = v.buffer === "lost";
      for (let i = 0; i < SEG; i += 1) {
        if (v.buffer === "unknown") col.setRGB(0.1, 0.12, 0.15);
        else if (lost) col.setRGB(0.25, 0.04, 0.03);
        else if (v.buffer === "wrapped" && i < 3) col.setRGB(0.6, 0.12, 0.08);
        else col.setRGB(0.5, 1.5, 2.0);
        ring.setColorAt(i, col);
      }
      if (ring.instanceColor) ring.instanceColor.needsUpdate = true;
      copy.visible = v.buffer === "saved";
      const trouble = v.limiter === "shared" || s2 === "open" || (v.store ?? 0) > 0;
      glow.color.set(trouble ? 0xf0a020 : 0x45d98a);
    },
    update(dt: number, t: number) {
      if (!view) return;
      const v = view;
      dark = Math.max(0, dark - dt);
      const limiterKnown = v.limiter !== "unknown";
      const pass = limiterKnown ? v.signin / 100 : 1;
      fill.scale.y = 0.86 + Math.sin(t * 3) * 0.05;
      fill.position.y = 0.02 + (0.16 * fill.scale.y) / 2;
      for (let i = 0; i < N; i += 1) {
        const mo = motes[i];
        const intr = mo.kind === "intruder";
        const shown = dark <= 0 && (!intr || v.intruderActive);
        if (mo.state === "wait") {
          mo.wait -= dt;
          if (mo.wait <= 0) mo.state = "in";
        } else if (mo.state === "in") {
          const before = mo.x;
          mo.x += mo.speed * dt;
          if (v.blocked && before < X.edge && mo.x >= X.edge) mo.state = "back";
          else if (!intr && before < X.limiter && mo.x >= X.limiter && rnd() > pass) mo.state = "back";
          else if (intr && before < X.step2 - 0.03 && mo.x >= X.step2 - 0.03) {
            if (v.step2 === "open") mo.state = "over";
            else if (v.step2 === "shut") mo.state = "back";
          }
          if (mo.x >= X.store) {
            if (intr && v.exportPath === "on" && (v.store ?? 1) > 0) mo.state = "export";
            else respawn(mo);
          }
        } else if (mo.state === "over") {
          mo.x += mo.speed * dt;
          mo.hop = Math.sin(Math.min(1, (mo.x - (X.step2 - 0.03)) / 0.1) * Math.PI) * 0.16;
          if (mo.x >= X.step2 + 0.07) {
            mo.hop = 0;
            mo.state = "in";
          }
        } else if (mo.state === "back") {
          mo.x -= mo.speed * 1.5 * dt;
          mo.z += (mo.lane + 0.16 - mo.z) * Math.min(1, dt * 5);
          if (mo.x <= X.start) respawn(mo);
        } else if (mo.state === "export") {
          mo.z += mo.speed * 1.2 * dt;
          if (mo.z > 0.47) respawn(mo);
        }
        if (mo.state === "in" || mo.state === "over") mo.z += (mo.lane - mo.z) * Math.min(1, dt * 5);
        const visible = shown && mo.state !== "wait";
        pos.set(mo.x, 0.035 + mo.hop, mo.z);
        scale.setScalar(visible ? (intr && v.intruder ? 1.25 : 1) : 0.0001);
        m4.compose(pos, quat, scale);
        dots.setMatrixAt(i, m4);
        if (mo.state === "back") col.copy(USER_DENIED);
        else if (intr && v.intruder) col.copy(INTRUDER);
        else col.copy(USER);
        dots.setColorAt(i, col);
      }
      dots.instanceMatrix.needsUpdate = true;
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
      glow.intensity = dark > 0 ? 0.04 : 0.4;
    },
    tags(): ModelTag[] {
      if (!view) return [];
      const v = view;
      const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).add(TABLE);
      return [
        { id: "edge", pos: at(X.edge, 0.2, 0), title: "Edge", sub: v.blocked ? "blocked: nothing gets in" : "everything arrives here", ghost: false },
        { id: "limiter", pos: at(X.limiter, 0.23, 0), title: "Limiter", sub: v.limiter === "unknown" ? "not examined" : v.limiter === "shared" ? `one shared key · ${v.signin}% get through` : "one key per client", ghost: v.limiter === "unknown" },
        { id: "step1", pos: at(X.step1, 0.2, 0), title: "Password", sub: "the first step", ghost: false },
        { id: "step2", pos: at(X.step2, 0.2, 0), title: "Second step", sub: v.step2 === "unknown" ? "not examined" : v.step2 === "open" ? "optional" : "required", ghost: v.step2 === "unknown" },
        { id: "store", pos: at(X.store, 0.17, -0.02), title: "Sessions", sub: v.store === null ? "not examined" : `${v.store} tagged, live`, ghost: v.store === null },
        { id: "export", pos: at(X.store, 0.08, 0.36), title: "Household export", sub: v.exportPath === "unknown" ? "not examined" : v.exportPath === "on" ? "on" : "off", ghost: v.exportPath === "unknown" },
        {
          id: "trace",
          pos: at(RING.x, 0.1, RING.z),
          title: "Request trace",
          sub: v.buffer === "unknown" ? "not examined" : v.buffer === "live" ? "in memory only" : v.buffer === "wrapped" ? "wrapped: earliest gone" : v.buffer === "saved" ? "snapshot kept" : "lost",
          ghost: v.buffer === "unknown",
        },
      ];
    },
  };
}
