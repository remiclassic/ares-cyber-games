import { FramePacer } from "../../ui/framePacer";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { buildModel } from "./model";
import { PANEL, SEATS, TABLE, buildSet } from "./set";
import type { RoomApi, RoomView } from "./view";

// The room controller: renderer, camera, post-processing, and the labels that float in the room.
// The 3D is the place; everything you read or press is ordinary DOM laid beside it.

export type RoomOptions = {
  onStation(id: string): void;
  onPerson?(id:RoomView["people"][number]["id"]):void;
  reducedMotion: boolean;
  quality: string | null;
  levers: number;
};

type Tier = "high" | "medium" | "low";
const TIERS: Record<Tier, { ratio: number; samples: number; ao: boolean; bloom: boolean; shadows: boolean }> = {
  high: { ratio: 2, samples: 4, ao: true, bloom: true, shadows: true },
  medium: { ratio: 1.5, samples: 0, ao: false, bloom: true, shadows: true },
  low: { ratio: 1, samples: 0, ao: false, bloom: false, shadows: false },
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const seatMid = (SEATS[0] + SEATS[SEATS.length - 1]) / 2;

// Camera positions, authored. The overview looks in from behind the (one-sided) back wall.
const VIEWS: Record<string, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  overview: { pos: V(-2.3, 1.95, 5.2), look: V(0.7, 1.12, -1.6) },
  wall: { pos: V(0.3, 1.78, 1.05), look: V(0.3, 1.8, -3.6) },
  records: { pos: V(-0.4, 1.22, 3.1), look: V(-0.56, 1.08, 1.74) },
  bench: { pos: V(1.02, 1.18, 2.9), look: V(0.74, 0.9, 1.9) },
  voices: { pos: V(-1.0, 1.58, 0.35), look: V(4.5, 1.22, seatMid) },
  table: { pos: V(0, 2.12, 1.2), look: V(0, 0.8, TABLE.z) },
  panel: { pos: V(PANEL.x + 0.4, 1.62, -0.85), look: V(PANEL.x, PANEL.y, PANEL.z) },
};

const HOTS = [
  { id: "wall", key: "1", name: "The wall", at: V(0, 2.98, -3.5) },
  { id: "records", key: "2", name: "Records", at: V(-0.56, 1.46, 1.74) },
  { id: "voices", key: "3", name: "The glass", at: V(4.45, 2.5, seatMid) },
  { id: "bench", key: "4", name: "Workbench", at: V(0.86, 1.16, 1.9) },
  { id: "table", key: "5", name: "The table", at: V(-0.8, 1.0, TABLE.z) },
  { id: "panel", key: "6", name: "The panel", at: V(PANEL.x, 2.42, PANEL.z) },
];

const FilmShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, time: { value: 0 }, grain: { value: 0.035 }, vignette: { value: 0.5 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float grain; uniform float vignette; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - vignette * smoothstep(0.3, 0.85, length(d) * 1.25);
      c.rgb += (hash(vUv * vec2(1873.0, 1049.0) + fract(time) * 91.7) - 0.5) * grain;
      gl_FragColor = c;
    }`,
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, html = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

export async function createRoom(canvas: HTMLCanvasElement, labels: HTMLElement, opts: RoomOptions, signal: AbortSignal, onReady: () => void): Promise<RoomApi> {
  // Tile and switch labels are drawn to canvases, so the display face has to be in before we draw.
  if (document.fonts?.load) {
    const wait = Promise.all(["600 34px", "700 25px", "800 104px"].map((f) => document.fonts.load(`${f} "Exo 2"`)));
    await Promise.race([wait, new Promise((r) => setTimeout(r, 500))]).catch(() => undefined);
  }
  signal.throwIfAborted();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030509);
  const forced = opts.quality === "high" || opts.quality === "medium" || opts.quality === "low" ? opts.quality : null;
  // Software WebGL can take seconds per frame before the normal quality sampler warms up.
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const software = debug && /swiftshader|llvmpipe|software renderer|microsoft basic render/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  let tier: Tier = forced ?? (software ? "low" : (navigator.hardwareConcurrency ?? 8) <= 4 ? "medium" : "high");
  let env: THREE.WebGLRenderTarget | undefined;
  if (tier !== "low") {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = new RoomEnvironment();
    env = pmrem.fromScene(environment, 0.04);
    environment.dispose();
    scene.environment = env.texture;
    scene.environmentIntensity = 0.16;
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 60);
  const set = buildSet(scene, opts.levers);
  const model = buildModel(scene);

  // ---- post-processing
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.blendIntensity = 0.85;
  gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  composer.addPass(gtao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);

  // Glass, glows and ghosts must not write into the ambient-occlusion depth pass.
  let soft: THREE.Object3D[] = [];
  const was: boolean[] = [];
  const collectSoft = () => {
    soft = [];
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.Material;
      if (mat.transparent || mesh.userData.soft) soft.push(mesh);
    });
  };
  const renderAO = gtao.render.bind(gtao);
  gtao.render = (...args: Parameters<GTAOPass["render"]>) => {
    for (let i = 0; i < soft.length; i += 1) {
      was[i] = soft[i].visible;
      soft[i].visible = false;
    }
    renderAO(...args);
    for (let i = 0; i < soft.length; i += 1) soft[i].visible = was[i];
  };

  // ---- quality
  const casters: THREE.Light[] = [];
  scene.traverse((o) => {
    const light = o as THREE.Light;
    if (light.isLight && light.castShadow) casters.push(light);
  });
  const pace = new FramePacer();
  let dirty = true;
  let constrained = false;
  let width = 0;
  let height = 0;
  const resize = () => {
    const w = Math.max(2, canvas.clientWidth);
    const h = Math.max(2, canvas.clientHeight);
    const cfg = TIERS[tier];
    // Bound full-screen post-processing buffers on retina and 4K screens.
    const budget = tier === "high" ? 3_200_000 : tier === "medium" ? 2_100_000 : constrained ? 650_000 : 1_200_000;
    const ratio = Math.min(window.devicePixelRatio || 1, cfg.ratio, software && !forced ? .78 : 2,
      forced ? Infinity : Math.sqrt(budget / (w * h)));
    dirty = true;
    width = w;
    height = h;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) renderer.setSize(w, h, false);
    if (tier !== "low") {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
    } else {
      composer.setSize(4, 4);
    }
    const aspect = w / h;
    camera.aspect = aspect;
    // Keep the horizontal view on narrow windows.
    camera.fov = aspect >= 1.6 ? 50 : Math.min(78, (2 * Math.atan(Math.tan((50 * Math.PI) / 360) * (1.6 / aspect)) * 180) / Math.PI);
    camera.updateProjectionMatrix();
  };
  const applyTier = () => {
    const cfg = TIERS[tier];
    // Refraction renders the office twice. Use tinted glass on lower tiers.
    set.glass.setRefraction(tier === "high");
    renderer.transmissionResolutionScale = .5;
    gtao.enabled = cfg.ao;
    bloom.enabled = cfg.bloom;
    for (const light of casters) light.castShadow = cfg.shadows;
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
      if (rt.samples !== cfg.samples) {
        rt.samples = cfg.samples;
        rt.dispose();
      }
    }
    resize();
  };
  applyTier();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  // ---- labels
  const hots = HOTS.map((h) => {
    const node = el("button", "sg-hot", `<kbd>${h.key}</kbd><span>${h.name}</span>`);
    node.type = "button";
    node.tabIndex = -1;
    node.addEventListener("click", () => opts.onStation(h.id));
    labels.append(node);
    return { ...h, node };
  });
  const personTags = new Map<string, HTMLElement>();
  const modelTags = new Map<string, HTMLElement>();
  const tmp = new THREE.Vector3();
  const place = (node: HTMLElement, at: THREE.Vector3, show: boolean, clamp: boolean) => {
    tmp.copy(at).project(camera);
    const behind = tmp.z > 1 || tmp.z < -1;
    let x = (tmp.x * 0.5 + 0.5) * width;
    let y = (-tmp.y * 0.5 + 0.5) * height;
    if (clamp) {
      x = Math.min(width - 80, Math.max(80, x));
      y = Math.min(height - 40, Math.max(104, y));
    }
    const on = show && !behind && (clamp || (x > -40 && x < width + 40 && y > 0 && y < height));
    node.style.opacity = on ? "1" : "0";
    node.style.pointerEvents = on && node.tagName === "BUTTON" ? "auto" : "none";
    node.style.left = `${x.toFixed(1)}px`;
    node.style.top = `${y.toFixed(1)}px`;
  };

  // ---- camera
  let station: string | null = null;
  let view: RoomView | null = null;
  const pos = VIEWS.overview.pos.clone();
  const look = VIEWS.overview.look.clone();
  const goalPos = pos.clone();
  const goalLook = look.clone();
  let shift = 0;
  let shiftGoal = 0;
  let fresh = true;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointer.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  if (!opts.reducedMotion) window.addEventListener("pointermove", onPointer, { passive: true });
  const right = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const seatAt = new THREE.Vector3();

  let dawn = 0;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  let disposed = false;
  let drawn = false;
  // Frame-time watch: step the quality down if this machine cannot hold the room.
  let frames = 0;
  let spent = 0;
  let warm = 0;
  let stalled = 0;

  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || !width) return;
    if (!dirty && opts.reducedMotion && station !== "table") return;
    const moving = pos.distanceToSquared(goalPos) > .0001 || Math.abs(shiftGoal - shift) > .001;
    if (!dirty && !pace.ready(now, moving || station === "voices" || station === "table" ? 60 : 30)) return;
    const raw = dirty ? 1 / 60 : (now - last) / 1000;
    dirty = false;
    const dt = Math.min(0.1, Math.max(0, raw));
    last = now;
    t += dt;

    // React to sustained misses quickly, ignoring individual shader compiles
    // or a single long interval after switching tabs.
    if (!forced && !constrained) {
      stalled = raw > .065 ? stalled + 1 : 0;
      if (stalled >= 5) {
        constrained = tier === "low";
        tier = "low";
        frames = spent = stalled = warm = 0;
        applyTier();
      } else if (tier !== "low" && raw < .2) {
        warm += raw;
        if (warm > .8) {
          frames += 1;
          spent += raw;
          if (frames >= 30) {
            if (spent / frames > 1 / 25) {
              tier = tier === "high" ? "medium" : "low";
              applyTier();
              warm = 0;
            }
            frames = spent = 0;
          }
        }
      }
    }

    const snap = fresh || opts.reducedMotion;
    const k = snap ? 1 : 1 - Math.exp(-dt * 3.6);
    pos.lerp(goalPos, k);
    look.lerp(goalLook, k);
    shift += (shiftGoal - shift) * (snap ? 1 : 1 - Math.exp(-dt * 5));
    fresh = false;
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
    const sway = station ? 0.035 : 0.16;
    eye.copy(pos);
    if (!opts.reducedMotion) {
      right.subVectors(look, pos).cross(camera.up).normalize();
      eye.addScaledVector(right, pointer.sx * sway + Math.sin(t * 0.23) * 0.012);
      eye.y += -pointer.sy * sway * 0.4 + Math.sin(t * 0.31) * 0.008;
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    if (shift > 0.002) camera.setViewOffset(width, height, shift * width, shift * 0.32 * height, width, height);
    else if (camera.view?.enabled) camera.clearViewOffset();

    if (view) {
      dawn += ((view.dawn ? 1 : 0) - dawn) * (opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 0.5));
      set.shell.setDawn(dawn);
    }
    set.glass.update(dt, opts.reducedMotion);
    set.panel.update(dt, opts.reducedMotion);
    model.update(dt, t);
    film.uniforms.time.value = opts.reducedMotion ? 0 : t;
    if (tier === "low") renderer.render(scene, camera);
    else composer.render(dt);
    if (!drawn) {
      drawn = true;
      onReady();
    }

    camera.updateMatrixWorld();
    for (const h of hots) place(h.node, h.at, station === null, true);
    if (view) {
      for (const p of view.people) {
        const node = personTags.get(p.id);
        if (!node || !set.glass.anchor(p.id, seatAt)) continue;
        place(node, seatAt, p.online && (station === "voices" || (station === null && p.waiting)), false);
      }
    }
    for (const tag of model.tags()) {
      const node = modelTags.get(tag.id);
      if (node) place(node, tag.pos, station === "table", false);
    }
  };
  raf = requestAnimationFrame(frame);

  return {
    update(next) {
      dirty = true;
      view = next;
      set.wall.set(next);
      set.glass.set(next);
      set.panel.set(next);
      model.set(next.model);
      collectSoft();
      const anyone = next.people.some((p) => p.waiting);
      for (const h of hots) h.node.classList.toggle("is-waiting", h.id === "voices" && anyone);
      for (const p of next.people) {
        let node = personTags.get(p.id);
        if (!node) {
          node = el(opts.onPerson?"button":"div", "sg-tag");
          if(opts.onPerson){
            node.tabIndex=-1;
            node.addEventListener("click",()=>opts.onPerson?.(p.id));
          }
          node.style.opacity = "0";
          labels.append(node);
          personTags.set(p.id, node);
        }
        node.classList.toggle("is-waiting", p.waiting);
        const html = `${p.name}${p.waiting ? "<small>▲ waiting on you</small>" : ""}`;
        if (node.innerHTML !== html) node.innerHTML = html;
      }
      for (const tag of model.tags()) {
        let node = modelTags.get(tag.id);
        if (!node) {
          node = el("div", "sg-tag");
          node.style.opacity = "0";
          labels.append(node);
          modelTags.set(tag.id, node);
        }
        node.classList.toggle("is-ghost", tag.ghost);
        const html = `${tag.title}<small>${tag.sub}</small>`;
        if (node.innerHTML !== html) node.innerHTML = html;
      }
    },
    focus(next, instant) {
      dirty = true;
      station = next && VIEWS[next] ? next : null;
      const v = VIEWS[station ?? "overview"];
      goalPos.copy(v.pos);
      goalLook.copy(v.look);
      shiftGoal = station ? 0.23 : 0;
      if (instant) fresh = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointer);
      for (const node of [...hots.map((h) => h.node), ...personTags.values(), ...modelTags.values()]) node.remove();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          for (const value of Object.values(mat)) if (value instanceof THREE.Texture) value.dispose();
          mat.dispose();
        }
      });
      env?.dispose();
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
    },
  };
}
