import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { RoomView } from "./view";

// The incident room: one night office, built in code. Units are metres. The room is lit almost
// entirely by its instruments, a desk lamp, and whatever comes through the window.
//   x: -4.5 (window wall, switch panel) .. +4.5 (glass wall, the office beyond)
//   z: -3.6 (the wall of tiles) .. +3.6 (behind the desk)

export const ROOM = { halfW: 4.5, halfD: 3.6, height: 3 };
export const TABLE = new THREE.Vector3(0, 0.76, -0.9);
export const PANEL = new THREE.Vector3(-3.3, 1.62, -ROOM.halfD + 0.02);
export const SEATS = [-2.8, -1.75, -0.7, 0.35, 1.4];

const FONT = '"Exo 2", "Segoe UI", system-ui, sans-serif';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// A fine grain used as a roughness map, so large flat surfaces do not look like plastic.
function grain(size: number, low: number, high: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(size, size);
  const img = ctx.createImageData(size, size);
  let seed = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = low + ((seed >>> 8) / 16777216) * (high - low);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.filter = "blur(1.2px)";
  ctx.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function std(color: number, roughness = 0.8, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

export function box(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, radius = 0): THREE.Mesh {
  const geo = radius > 0 ? new RoundedBoxGeometry(w, h, d, radius < .03 ? 1 : 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(parent: THREE.Object3D, rTop: number, rBottom: number, h: number, material: THREE.Material, x: number, y: number, z: number, segments = 32): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- the wall of tiles
function drawTile(ctx: CanvasRenderingContext2D, tile: RoomView["tiles"][number]): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (tile.ok) {
    g.addColorStop(0, "#15904c");
    g.addColorStop(1, "#0a5c30");
  } else {
    g.addColorStop(0, "#c98a12");
    g.addColorStop(1, "#8a5604");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 40px ${FONT}`;
  ctx.textBaseline = "top";
  ctx.fillText(tile.name, 36, 30);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${tile.word.length > 3 ? 104 : 150}px ${FONT}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(tile.word, 34, h - 44);
  // Shape backs up colour: a disc for OK, a triangle for not.
  ctx.beginPath();
  if (tile.ok) ctx.arc(w - 74, 62, 26, 0, Math.PI * 2);
  else {
    ctx.moveTo(w - 74, 30);
    ctx.lineTo(w - 44, 88);
    ctx.lineTo(w - 104, 88);
    ctx.closePath();
  }
  ctx.fill();
}

function buildWall(root: THREE.Group) {
  const group = new THREE.Group();
  root.add(group);
  const z = -ROOM.halfD;
  box(group, 3.3, 2.05, 0.08, std(0x0b0e12, 0.6, 0.2), 0, 1.8, z + 0.05, 0.02);
  const tiles: { mesh: THREE.Mesh; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; key: string }[] = [];
  const TW = 1.36;
  const TH = 0.78;
  for (let i = 0; i < 4; i += 1) {
    const [c, ctx] = canvas(640, 368);
    const tex = texture(c);
    const material = new THREE.MeshBasicMaterial({ map: tex });
    material.color.setScalar(1.0);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), material);
    const col = i % 2;
    const row = Math.floor(i / 2);
    mesh.position.set((col - 0.5) * (TW + 0.1), 2.24 - row * (TH + 0.1), z + 0.1);
    group.add(mesh);
    box(group, TW + 0.05, TH + 0.05, 0.03, std(0x05070a, 0.4, 0.4), mesh.position.x, mesh.position.y, z + 0.082, 0.01);
    tiles.push({ mesh, ctx, tex, key: "" });
  }
  const light = new THREE.RectAreaLight(0x3ddc84, 5.5, 2.9, 1.7);
  light.position.set(0, 1.85, z + 0.14);
  light.lookAt(0, 1.2, 2);
  group.add(light);

  // The ticket rail: every paper slip is a batch of support tickets. It only gets longer.
  const railY = 0.62;
  cyl(group, 0.009, 0.009, 4.3, std(0x8a9099, 0.3, 0.9), 0, railY + 0.07, z + 0.2, 12).rotation.z = Math.PI / 2;
  for (const x of [-2.15, 2.15]) box(group, 0.03, 0.03, 0.2, std(0x30353c, 0.4, 0.8), x, railY + 0.07, z + 0.1);
  const MAX = 150;
  const slips = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.115), std(0xe9e3d2, 0.95, 0, { side: THREE.DoubleSide, emissive: 0x2b2a24, emissiveIntensity: 0.35 }), MAX);
  slips.castShadow = true;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < MAX; i += 1) {
    e.set(rnd() * 0.12, rnd() * 0.5, rnd() * 0.09);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(-2.05 + i * 0.0275, railY + rnd() * 0.012, z + 0.2 + rnd() * 0.012), q, new THREE.Vector3(1, 1 + rnd() * 0.12, 1));
    slips.setMatrixAt(i, m);
  }
  slips.count = 18;
  group.add(slips);

  // The wall clock.
  const clock = new THREE.Group();
  clock.position.set(2.45, 2.25, z + 0.07);
  group.add(clock);
  cyl(clock, 0.3, 0.3, 0.04, std(0x15191e, 0.5, 0.5), 0, 0, 0, 48).rotation.x = Math.PI / 2;
  const [fc, fctx] = canvas(256, 256);
  fctx.fillStyle = "#d9dccf";
  fctx.beginPath();
  fctx.arc(128, 128, 124, 0, Math.PI * 2);
  fctx.fill();
  fctx.strokeStyle = "#1b1f24";
  for (let i = 0; i < 60; i += 1) {
    const a = (i / 60) * Math.PI * 2;
    const long = i % 5 === 0;
    fctx.lineWidth = long ? 5 : 1.5;
    fctx.beginPath();
    fctx.moveTo(128 + Math.sin(a) * (long ? 98 : 108), 128 - Math.cos(a) * (long ? 98 : 108));
    fctx.lineTo(128 + Math.sin(a) * 116, 128 - Math.cos(a) * 116);
    fctx.stroke();
  }
  const faceMat = new THREE.MeshStandardMaterial({ map: texture(fc), roughness: 0.9, emissive: 0xffffff, emissiveMap: texture(fc), emissiveIntensity: 0.16 });
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.27, 48), faceMat);
  face.position.z = 0.022;
  clock.add(face);
  const handMat = std(0x0c0e11, 0.5);
  const hour = new THREE.Group();
  const minute = new THREE.Group();
  box(hour, 0.022, 0.15, 0.006, handMat, 0, 0.06, 0).castShadow = false;
  box(minute, 0.014, 0.23, 0.006, handMat, 0, 0.1, 0).castShadow = false;
  hour.position.z = 0.03;
  minute.position.z = 0.036;
  clock.add(hour, minute);

  return {
    light,
    set(view: RoomView) {
      view.tiles.forEach((tile, i) => {
        const key = `${tile.name}|${tile.word}|${tile.ok}`;
        if (tiles[i].key === key) return;
        tiles[i].key = key;
        drawTile(tiles[i].ctx, tile);
        tiles[i].tex.needsUpdate = true;
      });
      const bad = view.tiles.filter((t) => !t.ok).length;
      light.color.set(0x3ddc84).lerp(new THREE.Color(0xf0a020), bad / 4);
      slips.count = Math.max(18, Math.min(MAX, Math.round(18 + (view.tickets - 425) / 8)));
      const total = view.clockMinutes;
      minute.rotation.z = -((total % 60) / 60) * Math.PI * 2;
      hour.rotation.z = -(((total / 60) % 12) / 12) * Math.PI * 2;
    },
    redraw() {
      for (const t of tiles) t.key = "";
    },
  };
}

// ---------------------------------------------------------------- shell: floor, walls, window
function drawSky(dawn: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (dawn) {
    g.addColorStop(0, "#6f8fb8");
    g.addColorStop(0.5, "#e9b98a");
    g.addColorStop(0.62, "#f6d3a0");
    g.addColorStop(0.63, "#8b7a78");
    g.addColorStop(1, "#4b5560");
  } else {
    g.addColorStop(0, "#050a16");
    g.addColorStop(0.55, "#0e1c33");
    g.addColorStop(0.62, "#1a2d47");
    g.addColorStop(0.63, "#060b14");
    g.addColorStop(1, "#03060b");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  let seed = 4242;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!dawn) {
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = `rgba(220,230,255,${0.2 + rnd() * 0.6})`;
      ctx.fillRect(rnd() * 1024, rnd() * 250, 1.5, 1.5);
    }
  }
  // A harbour town along the horizon: roofs, a few lit windows, and their reflections.
  let x = 0;
  while (x < 1024) {
    const w = 14 + rnd() * 46;
    const h = 10 + rnd() * 58;
    ctx.fillStyle = dawn ? "#3b3f4a" : "#070b12";
    ctx.fillRect(x, 320 - h, w, h);
    const lights = dawn ? 1 : 2 + Math.floor(rnd() * 5);
    for (let i = 0; i < lights; i += 1) {
      const lx = x + 3 + rnd() * (w - 6);
      const ly = 320 - h + 4 + rnd() * (h - 8);
      const warm = rnd() > 0.25;
      ctx.fillStyle = warm ? `rgba(255,205,130,${dawn ? 0.5 : 0.95})` : "rgba(170,210,255,0.9)";
      ctx.fillRect(lx, ly, 3, 3);
      ctx.fillStyle = warm ? "rgba(255,190,110,0.16)" : "rgba(150,200,255,0.14)";
      ctx.fillRect(lx - 1, 322, 4, 60 + rnd() * 70);
    }
    x += w + rnd() * 5;
  }
  return texture(c);
}

const NIGHT = 12;

function buildShell(root: THREE.Group) {
  const { halfW, halfD, height } = ROOM;
  const wallMat = std(0x2a333e, 0.93, 0, { roughnessMap: grain(256, 0.8, 1) });
  const trim = std(0x0b0e12, 0.5, 0.3);
  const rough = grain(256, 0.25, 0.75);
  rough.repeat.set(10, 8);
  const floorMat = std(0x2a3138, 0.36, 0.05, { roughnessMap: rough });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2 + 9, halfD * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.x = 2.25;
  floor.receiveShadow = true;
  root.add(floor);
  box(root, halfW * 2, 0.1, halfD * 2, std(0x0d1014, 0.95), 0, height + 0.05, 0);
  // Two unlit ceiling troughs give the ceiling some depth.
  for (const z of [-1.4, 1.2]) box(root, 5.4, 0.04, 0.22, std(0x161a20, 0.6, 0.2), 0, height - 0.02, z);
  // Front wall (tiles) and back wall.
  box(root, halfW * 2, height, 0.12, wallMat, 0, height / 2, -halfD - 0.06);
  // The back wall is one-sided: the overview looks in from behind it, as into a cutaway.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, height), wallMat);
  back.position.set(0, height / 2, halfD);
  back.rotation.y = Math.PI;
  back.receiveShadow = true;
  root.add(back);
  // Left wall, with a window opening from z=-3.0 to z=-0.5.
  const x = -halfW - 0.06;
  const w0 = -3.0;
  const w1 = -0.5;
  box(root, 0.12, height, halfD + w0, wallMat, x, height / 2, (-halfD + w0) / 2);
  box(root, 0.12, height, halfD - w1, wallMat, x, height / 2, (w1 + halfD) / 2);
  box(root, 0.12, 0.85, w1 - w0, wallMat, x, 0.425, (w0 + w1) / 2);
  box(root, 0.12, height - 2.5, w1 - w0, wallMat, x, 2.5 + (height - 2.5) / 2, (w0 + w1) / 2);
  box(root, 0.2, 0.04, w1 - w0 + 0.1, trim, x + 0.06, 0.87, (w0 + w1) / 2);
  for (const z of [w0 + (w1 - w0) / 3, w0 + ((w1 - w0) * 2) / 3]) box(root, 0.06, 1.65, 0.05, trim, x, 1.675, z);
  box(root, 0.06, 0.05, w1 - w0, trim, x, 1.9, (w0 + w1) / 2);
  // Skirting.
  box(root, halfW * 2, 0.09, 0.02, trim, 0, 0.045, -halfD + 0.01);
  box(root, 0.02, 0.09, halfD * 2, trim, -halfW + 0.01, 0.045, 0);

  // Outside: a harbour town at night, and the same town at dawn.
  const night = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshBasicMaterial({ map: drawSky(false) }));
  night.position.set(-14, 3.2, -1.75);
  night.rotation.y = Math.PI / 2;
  const dawn = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshBasicMaterial({ map: drawSky(true), transparent: true, opacity: 0 }));
  dawn.position.copy(night.position).setX(-13.9);
  dawn.rotation.y = Math.PI / 2;
  (dawn.material as THREE.MeshBasicMaterial).color.setScalar(1.6);
  root.add(night, dawn);

  const moon = new THREE.DirectionalLight(0x8fb2ff, NIGHT);
  moon.position.set(-10, 6.2, -3.4);
  moon.target.position.set(0.6, 0, -0.4);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -9;
  moon.shadow.camera.right = 9;
  moon.shadow.camera.top = 7;
  moon.shadow.camera.bottom = -7;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 34;
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 5;
  root.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(0x3a4350, 0x07090b, 0.32);
  root.add(hemi);

  const nightColor = new THREE.Color(0x8fb2ff);
  const dawnColor = new THREE.Color(0xffc48a);
  return {
    moon,
    setDawn(t: number) {
      (dawn.material as THREE.MeshBasicMaterial).opacity = t;
      moon.color.copy(nightColor).lerp(dawnColor, t);
      moon.intensity = NIGHT + t * 14;
      hemi.intensity = 0.32 + t * 1.4;
    },
  };
}

// ---------------------------------------------------------------- your desk
function screenTexture(kind: "records" | "bench"): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 256);
  ctx.fillStyle = kind === "records" ? "#07121f" : "#0a0f12";
  ctx.fillRect(0, 0, 512, 256);
  if (kind === "records") {
    const bars = [0.2, 0.92, 0.3, 0.16, 0.5, 0.12];
    bars.forEach((v, i) => {
      ctx.fillStyle = "rgba(140,170,200,0.35)";
      ctx.fillRect(24, 36 + i * 32, 120, 8);
      ctx.fillStyle = i === 1 ? "#d08a1f" : "#3987e5";
      ctx.fillRect(160, 32 + i * 32, v * 320, 16);
    });
  } else {
    ctx.fillStyle = "rgba(160,220,190,0.55)";
    let seed = 7;
    for (let i = 0; i < 13; i += 1) {
      seed = (seed * 16807) % 2147483647;
      ctx.fillRect(22, 22 + i * 17, 90 + (seed % 330), 6);
    }
    ctx.fillStyle = "#d08a1f";
    ctx.fillRect(22, 22 + 5 * 17, 250, 6);
  }
  return texture(c);
}

function buildDesk(root: THREE.Group) {
  const g = new THREE.Group();
  root.add(g);
  const wood = std(0x35271e, 0.5, 0, { roughnessMap: grain(128, 0.4, 0.75) });
  const dark = std(0x111418, 0.55, 0.3);
  const steel = std(0x4a5058, 0.35, 0.85);
  box(g, 2.7, 0.045, 0.86, wood, 0, 0.752, 2.02, 0.012);
  for (const x of [-1.25, 1.25]) box(g, 0.04, 0.73, 0.78, dark, x, 0.365, 2.02);
  box(g, 2.46, 0.3, 0.02, dark, 0, 0.56, 1.66);

  // Records: a wide monitor.
  const mon = new THREE.Group();
  mon.position.set(-0.56, 0.775, 1.74);
  g.add(mon);
  box(mon, 1.02, 0.44, 0.03, dark, 0, 0.33, 0, 0.012);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture("records") });
  screenMat.color.setScalar(1.25);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 0.39), screenMat);
  screen.position.set(0, 0.33, 0.017);
  mon.add(screen);
  box(mon, 0.05, 0.14, 0.04, steel, 0, 0.07, -0.03);
  box(mon, 0.3, 0.012, 0.18, steel, 0, 0.006, -0.02, 0.005);
  const monLight = new THREE.RectAreaLight(0x7fb4ff, 2.2, 0.95, 0.38);
  monLight.position.set(-0.56, 1.1, 1.78);
  monLight.lookAt(-0.56, 0.9, 3.2);
  g.add(monLight);
  box(g, 0.44, 0.014, 0.14, dark, -0.56, 0.782, 2.1, 0.005);

  // Workbench: a laptop, angled.
  const lap = new THREE.Group();
  lap.position.set(0.78, 0.775, 1.92);
  lap.rotation.y = -0.32;
  g.add(lap);
  box(lap, 0.36, 0.016, 0.25, steel, 0, 0.008, 0, 0.005);
  const lid = new THREE.Group();
  lid.position.set(0, 0.016, -0.125);
  lid.rotation.x = -0.28;
  lap.add(lid);
  box(lid, 0.36, 0.24, 0.01, steel, 0, 0.12, 0, 0.004);
  const lapMat = new THREE.MeshBasicMaterial({ map: screenTexture("bench") });
  const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), lapMat);
  lapScreen.position.set(0, 0.122, 0.006);
  lid.add(lapScreen);

  // Desk lamp: the one warm light in the room.
  const lamp = new THREE.Group();
  lamp.position.set(0.2, 0.775, 1.7);
  lamp.rotation.y = Math.PI;
  g.add(lamp);
  cyl(lamp, 0.07, 0.08, 0.02, dark, 0, 0.01, 0);
  const arm = cyl(lamp, 0.008, 0.008, 0.46, steel, -0.07, 0.23, 0, 10);
  arm.rotation.z = 0.3;
  const head = cyl(lamp, 0.035, 0.085, 0.11, std(0x1a1d22, 0.4, 0.6, { side: THREE.DoubleSide }), -0.2, 0.44, 0.03, 24);
  head.rotation.z = -0.9;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd9a8 }));
  (bulb.material as THREE.MeshBasicMaterial).color.setScalar(1).multiply(new THREE.Color(6, 4.2, 2.6));
  bulb.position.set(-0.22, 0.42, 0.03);
  lamp.add(bulb);
  const spot = new THREE.SpotLight(0xffca94, 7, 3.6, 0.66, 0.85, 1.6);
  spot.position.set(0.42, 1.2, 1.67);
  spot.target.position.set(0.72, 0.76, 2.02);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0008;
  spot.shadow.radius = 4;
  g.add(spot, spot.target);

  // Small things that make it someone's desk.
  cyl(g, 0.04, 0.035, 0.09, std(0xc9c3b4, 0.6), 0.25, 0.82, 2.2, 24);
  box(g, 0.21, 0.012, 0.29, std(0xe6e0cf, 0.95), -1.02, 0.782, 2.14).rotation.y = 0.2;
  box(g, 0.012, 0.012, 0.14, std(0x20242a, 0.4), -0.94, 0.792, 2.16).rotation.y = 0.5;
  return { screen: screenMat, lap: lapMat };
}

// ---------------------------------------------------------------- the glass, and the office beyond
function buildGlass(root: THREE.Group) {
  const g = new THREE.Group();
  root.add(g);
  const x = ROOM.halfW;
  const depth = ROOM.halfD * 2;
  const frame = std(0x0c0f13, 0.45, 0.5);
  const wall = std(0x2a333e, 0.9);
  box(g, 0.1, 0.34, depth, wall, x, 0.17, 0);
  box(g, 0.1, 0.4, depth, wall, x, 2.8, 0);
  for (let z = -ROOM.halfD; z <= ROOM.halfD + 0.01; z += 1.8) box(g, 0.07, 2.3, 0.06, frame, x, 1.45, z);
  // Frosted: you can see who is there and what they are doing, not what is on their screens.
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(depth, 2.26), new THREE.MeshPhysicalMaterial({ color: 0xd9e8ef, roughness: 0.24, metalness: 0, transmission: 1, thickness: 0.02, ior: 1.2 }));
  pane.position.set(x, 1.47, 0);
  pane.rotation.y = -Math.PI / 2;
  pane.userData.soft = true;
  g.add(pane);
  // Beyond: a dark open office, one lamp per desk.
  const far = std(0x1d232b, 0.95);
  box(g, 0.12, 3, depth + 2, far, x + 4.6, 1.5, 0);
  box(g, 5, 0.1, depth + 2, std(0x0c0f13, 0.95), x + 2.4, 3.05, 0);
  for (const z of [-ROOM.halfD - 1, ROOM.halfD + 1]) box(g, 4.7, 3, 0.1, far, x + 2.3, 1.5, z);
  const office = new THREE.RectAreaLight(0xffc890, 0.2, 6.4, 1.6);
  office.position.set(x + 0.4, 1.5, 0);
  office.lookAt(0, 1.1, 0);
  g.add(office);

  const deskMat = std(0x161b21, 0.6, 0.2);
  const chairMat = std(0x101317, 0.7, 0.1);
  const hairColours=[0x292332,0x271f22,0x151d28,0x78452f,0x5e5e65];
  const trousers=std(0x1b2532);
  const keys=std(0x374857);
  const lightStrip=new THREE.MeshBasicMaterial({color:0x8ad8dd});
  let elapsed=0;
  const cloth = [0x3b4654, 0x54463c, 0x34503f, 0x44395c, 0x55492f];
  type Seat = { id: string; z: number; figure: THREE.Group; pose: (amount:number,time:number) => void; lamp: THREE.PointLight; bulb: THREE.MeshBasicMaterial; screen: THREE.MeshBasicMaterial; at: number; lit: number; goal: number; online: boolean };
  const seats: Seat[] = [];
  const order = ["ama", "noor", "jun", "callum", "dale"];
  order.forEach((id, i) => {
    const z = SEATS[i];
    box(g, 0.7, 0.04, 1.0, deskMat, x + 2.1, 0.74, z);
    box(g, 0.04, 0.72, 0.9, deskMat, x + 2.4, 0.36, z);
    const screen = new THREE.MeshBasicMaterial({ color: 0x0a1018 });
    const monitor = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.34), screen);
    monitor.position.set(x + 2.28, 1.05, z);
    monitor.rotation.y = -Math.PI / 2;
    g.add(monitor);
    box(g, 0.03, 0.38, 0.6, deskMat, x + 2.3, 1.05, z).castShadow = false;
    const bulb = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), bulb);
    bulbMesh.position.set(x + 2.2, 1.0, z - 0.4);
    g.add(bulbMesh);
    const lamp = new THREE.PointLight(0xffc48a, 0, 4.6, 1.6);
    lamp.position.set(x + 2.05, 1.25, z - 0.38);
    g.add(lamp);
    // Local +X faces the monitor. Each limb pivots at its joint, in metres.
    const figure = new THREE.Group();
    const skin=std([0x8b5945,0xc58667,0xd9a482,0xd6a485,0x97624c][i]);
    const hair=std(hairColours[i]);
    const body=std(cloth[i]);
    const joint=(parent:THREE.Object3D,x:number,y:number,z:number)=>{
      const pivot=new THREE.Group();
      pivot.position.set(x,y,z);
      parent.add(pivot);
      return pivot;
    };
    const torso=joint(figure,0,0,0);
    box(torso,.25,.55,.36,body,0,.28,0,.09);
    cyl(torso,.062,.075,.1,skin,0,.57,0,12);
    const head=joint(torso,0,.62,0);
    box(head,.204,.252,.192,skin,.016,.09,0,.075);
    box(head,.225,.116,.212,hair,-.004,.175,0,.055);
    box(head,.068,i%2?.18:.25,.198,hair,-.074,.08,0,.032);
    if(i===0 || i===3)box(head,.105,.125,.13,hair,-.135,.15,0,.05);
    box(head,.04,.052,.04,skin,.118,.068,0,.018);
    // ID badge, keyboard, a screen stand and a desk tray.
    box(torso,.014,.092,.064,keys,.13,.34,-.068);
    box(torso,.015,.017,.049,lightStrip,.133,.36,-.068);
    box(g,.145,.016,.42,keys,x+1.91,.774,z);
    for(let j=0;j<4;j++)box(g,.014,.005,.38,deskMat,x+1.86+.029*j,.784,z);
    box(g,.05,.16,.06,chairMat,x+2.29,.84,z);
    box(g,.2,.014,.25,chairMat,x+2.25,.77,z);
    box(g,.14,.03,.1,keys,x+1.94,.78,z+.34,.012);
    const limbs=[-1,1].map(side=>{
      box(head,.021,.023,.028,hair,.113,.103,.045*side,.007);
      const shoulder=joint(torso,0,.48,.205*side);
      box(shoulder,.112,.32,.108,body,0,-.13,0,.05);
      const elbow=joint(shoulder,0,-.27,0);
      box(elbow,.09,.24,.09,body,0,-.108,0,.04);
      box(elbow,.078,.119,.08,skin,0,-.26,0,.034);
      const hip=joint(figure,0,0,side*.087);
      box(hip,.157,.443,.148,trousers,0,-.176,0,.064);
      const knee=joint(hip,0,-.391,0);
      box(knee,.117,.414,.114,trousers,0,-.195,0,.048);
      box(knee,.219,.095,.12,chairMat,.047,-.402,0,.038);
      return {side,shoulder,elbow,hip,knee};
    });
    const pose=(a:number,t:number)=>{
      const rise=Math.min(1,a*4);
      const walk=Math.max(0,(a-.25)/.75);
      const stride=Math.sin(walk*Math.PI*4)*Math.sin(walk*Math.PI);
      figure.position.set(x+1.6-walk*1.19, .565+.285*rise+.025*Math.abs(stride),z+.36*Math.sin(Math.PI*walk));
      figure.rotation.y=-Math.PI*Math.min(1,a*2);
      torso.rotation.z=-.095*(1-rise)+.012*Math.sin(t*2+i);
      head.rotation.y=.18*Math.sin(t*.95+i);
      head.rotation.z=-.15*(1-rise)+.065*Math.sin(t*2.5+i);
      for(const {side,shoulder,elbow,hip,knee} of limbs) {
        const step=stride*side;
        hip.rotation.z=(1-rise)*1.48+step*.47;
        knee.rotation.z=-(1-rise)*1.57-Math.max(0,step)*.53;
        const wave=side===1?Math.max(0,walk*5-4):0;
        shoulder.rotation.z=(1-rise)*.29-step*.36+wave*1.87;
        shoulder.rotation.x=-side*(.09+wave*.32);
        elbow.rotation.z=(1-rise)*(.99+.085*Math.sin(t*10+side+i))+.17+wave*(1+.25*Math.sin(3*t));
      }
    };
    figure.visible = false;
    g.add(figure);
    box(g, 0.05, 0.5, 0.44, chairMat, x + 1.36, 0.82, z, 0.02);
    box(g, 0.44, 0.05, 0.44, chairMat, x + 1.56, 0.5, z, 0.02);
    box(g, 0.05, 0.48, 0.05, chairMat, x + 1.56, 0.24, z);
    seats.push({ id, z, figure, pose, lamp, bulb, screen, at: 0, lit: 0, goal: 0, online: false });
  });

  return {
    seats,
    setRefraction(enabled: boolean) {
      pane.material.transmission = enabled ? 1 : 0;
      pane.material.transparent = !enabled;
      pane.material.opacity = enabled ? 1 : .085;
      pane.material.depthWrite = enabled;
      pane.material.needsUpdate = true;
    },
    set(view: RoomView) {
      let n = 0;
      for (const seat of seats) {
        const p = view.people.find((v) => v.id === seat.id);
        seat.online = !!p?.online;
        seat.goal = p?.online && (p.waiting || view.interview === p.id) ? 1 : 0;
        if (seat.online) n += 1;
      }
      office.intensity = 0.12 + n * 0.1;
    },
    update(dt: number, instant: boolean) {
      if (!instant) elapsed+=dt;
      const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
      for (const seat of seats) {
        seat.at = instant ? seat.goal : seat.at + THREE.MathUtils.clamp(seat.goal-seat.at,-dt*.58,dt*.58);
        seat.lit += ((seat.online ? 1 : 0) - seat.lit) * k;
        seat.figure.visible = seat.lit > 0.04;
        // Someone who wants you stands up and comes to the glass.
        if(seat.figure.visible)seat.pose(seat.at,instant?0:elapsed);
        seat.lamp.intensity = seat.lit * 4.2;
        seat.bulb.color.setRGB(seat.lit * 5, seat.lit * 3.4, seat.lit * 1.9);
        seat.screen.color.setRGB(0.03 + seat.lit * 0.2, 0.05 + seat.lit * 0.36, 0.08 + seat.lit * 0.6);
      }
    },
    anchor(id: string, out: THREE.Vector3): boolean {
      const seat = seats.find((v) => v.id === id);
      if (!seat) return false;
      out.copy(seat.figure.position);
      out.y += 1.03;
      return true;
    },
  };
}

// ---------------------------------------------------------------- the switch panel
function drawLabel(text: string, blunt: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(384, 112);
  ctx.fillStyle = blunt ? "#e8e2d0" : "#f3f0e6";
  ctx.fillRect(0, 0, 384, 112);
  ctx.fillStyle = blunt ? "#8a1d14" : "#12202c";
  ctx.fillRect(0, 0, 10, 112);
  ctx.fillStyle = "#11151a";
  ctx.font = `700 29px ${FONT}`;
  ctx.textBaseline = "middle";
  const words = text.split(" ");
  const lines: string[] = [""];
  for (const w of words) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
    if (ctx.measureText(next).width > 350 && lines[lines.length - 1]) lines.push(w);
    else lines[lines.length - 1] = next;
  }
  const shown = lines.slice(0, 3);
  shown.forEach((line, i) => ctx.fillText(line, 22, 58 + (i - (shown.length - 1) / 2) * 32));
  return texture(c);
}

function buildPanel(root: THREE.Group, count: number) {
  const g = new THREE.Group();
  g.position.copy(PANEL); // on the front wall, left of the tiles; local +z points into the room
  root.add(g);
  const COLS = 5;
  const rows = Math.ceil(count / COLS);
  const CW = 0.36;
  const CH = 0.37;
  const steel = std(0x2b3037, 0.42, 0.75, { roughnessMap: grain(128, 0.3, 0.6) });
  const dark = std(0x13161a, 0.6, 0.4);
  box(g, COLS * CW + 0.12, rows * CH + 0.12, 0.05, steel, 0, 0, 0.025, 0.012);
  const pick = new THREE.SpotLight(0xffe2c0, 5, 4, 0.62, 0.8, 1.4);
  pick.position.set(0, 1.25, 1.2);
  pick.target.position.set(0, -0.05, 0);
  g.add(pick, pick.target);

  type Cell = { stick: THREE.Group; guard: THREE.Group | null; led: THREE.MeshBasicMaterial; label: THREE.Mesh; labelText: string; plate: THREE.Mesh; on: number; up: number; onGoal: number; upGoal: number; visible: boolean; armed: boolean };
  const cells: Cell[] = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const c = new THREE.Group();
    c.position.set((col - (COLS - 1) / 2) * CW, ((rows - 1) / 2 - row) * CH, 0.05);
    g.add(c);
    const plate = box(c, CW - 0.03, CH - 0.03, 0.008, dark, 0, 0, 0.004, 0.004);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.05, 0.09), new THREE.MeshBasicMaterial({ color: 0x555555, visible: false }));
    label.position.set(0, 0.115, 0.0095);
    c.add(label);
    cyl(c, 0.028, 0.03, 0.014, steel, 0, -0.04, 0.015, 20).rotation.x = Math.PI / 2;
    const stick = new THREE.Group();
    stick.position.set(0, -0.04, 0.018);
    c.add(stick);
    const lever = cyl(stick, 0.007, 0.009, 0.07, std(0xc7ccd3, 0.25, 0.95), 0, 0, 0.035, 10);
    lever.rotation.x = Math.PI / 2;
    const led = new THREE.MeshBasicMaterial({ color: 0x1a1d21 });
    const ledMesh = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), led);
    ledMesh.position.set(0.12, -0.04, 0.012);
    c.add(ledMesh);
    cells.push({ stick, guard: null, led, label, labelText: "", plate, on: 0, up: 0, onGoal: 0, upGoal: 0, visible: false, armed: false });
  }
  const guardMat = new THREE.MeshPhysicalMaterial({ color: 0xc22a1d, transparent: true, opacity: 0.62, roughness: 0.2, metalness: 0, clearcoat: 1, depthWrite: false });
  let t = 0;
  return {
    group: g,
    set(view: RoomView) {
      view.levers.forEach((l, i) => {
        const cell = cells[i];
        if (!cell) return;
        cell.visible = l.visible;
        cell.armed = l.armed;
        cell.onGoal = l.on ? 1 : 0;
        cell.upGoal = l.armed ? 1 : 0;
        cell.stick.visible = l.visible;
        if (l.visible && cell.labelText !== l.label) {
          cell.labelText = l.label;
          const m = cell.label.material as THREE.MeshBasicMaterial;
          m.map?.dispose();
          m.map = drawLabel(l.label, l.blunt);
          m.color.setScalar(0.82);
          m.visible = true;
          m.needsUpdate = true;
        }
        if (cell.guard) cell.guard.visible = l.visible;
        if (l.blunt && l.visible && !cell.guard) {
          const hinge = new THREE.Group();
          hinge.position.set(0, 0.035, 0.012);
          const cover = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.15, 0.1, 2, 0.012), guardMat);
          cover.position.set(0, -0.075, 0.05);
          cover.renderOrder = 2;
          hinge.add(cover);
          cell.stick.parent!.add(hinge);
          cell.guard = hinge;
        }
      });
    },
    update(dt: number, instant: boolean) {
      t += dt;
      const k = instant ? 1 : 1 - Math.exp(-dt * 9);
      for (const cell of cells) {
        cell.on += (cell.onGoal - cell.on) * k;
        cell.up += (cell.upGoal - cell.up) * k;
        cell.stick.rotation.x = 0.5 - cell.on * 1.0;
        if (cell.guard) cell.guard.rotation.x = -cell.up * 1.9;
        if (!cell.visible) cell.led.color.setRGB(0.05, 0.055, 0.06);
        else if (cell.armed) cell.led.color.setRGB(3.2 * (0.55 + 0.45 * Math.sin(t * 7)), 1.5, 0.1);
        else if (cell.on > 0.5) cell.led.color.setRGB(0.3, 2.6, 1.0);
        else cell.led.color.setRGB(0.5, 0.14, 0.1);
      }
    },
  };
}

// ---------------------------------------------------------------- the centre table
function buildTable(root: THREE.Group) {
  const top = std(0x0d1216, 0.5, 0.2);
  cyl(root, 1.02, 1.0, 0.04, top, TABLE.x, TABLE.y - 0.02, TABLE.z, 72);
  cyl(root, 0.09, 0.14, 0.7, std(0x15191e, 0.4, 0.7), TABLE.x, 0.37, TABLE.z, 24);
  cyl(root, 0.42, 0.46, 0.03, std(0x15191e, 0.4, 0.7), TABLE.x, 0.015, TABLE.z, 40);
}

export function buildSet(scene: THREE.Scene, leverCount: number) {
  const root = new THREE.Group();
  scene.add(root);
  const shell = buildShell(root);
  const wall = buildWall(root);
  buildDesk(root);
  const glass = buildGlass(root);
  const panel = buildPanel(root, leverCount);
  buildTable(root);
  return { root, shell, wall, glass, panel };
}
