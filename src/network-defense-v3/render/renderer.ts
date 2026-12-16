import { BOUNDARIES, GRID_SIZE, INITIAL_LINKS, LINK_WAYPOINTS, NODES, NODE_BY_ID, TOKEN_SPEED, VARIANTS, ZONES, buildFlows, buildRounds, fenceCrossing, linkPolyline, pointAlong, polylineLength, type Pt } from "../data/scenario";
import { findPath } from "../sim/engine";
import { insideSegment } from "../sim/policy";
import { createRng, nextFloat } from "../../sim/rng";
import type { Assessment, BoundaryId, FlowId, GameState, Link, NodeId, RouteCandidate, Token } from "../sim/types";

// Isometric Canvas 2D renderer in the Project Ares look (after the v1 renderer): an extruded
// board over a night city, glowing right-angle conduits with flow chevrons, buildings on
// pedestals. New here: the segment fence and its gates, token trails, impact effects, link
// build and failure animations, and ghost previews of options before they are bought.
// Everything animated has a still form under reduced motion, and nothing here decides a rule.

export const COLORS = {
  cyan: "#22d3ee",
  amber: "#fbbf24",
  red: "#fb7185",
  conduit: "#3d8bff",
  inbound: "#ffa940",
  backup: "#b794ff",
  online: "#4ade80",
  fence: "#2dd4bf",
  open: "#ffb454",
};

const G = GRID_SIZE;
const ZONE_TINT = ["rgba(255, 169, 64, 0.06)", "rgba(251, 191, 36, 0.035)", "rgba(61, 139, 255, 0.05)"];

export type Insets = Readonly<{ top: number; right: number; bottom: number; left: number }>;
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

// A short-lived effect at a board position (grid coordinates), started at `t0` (ms).
export type Effect = { kind: "deliver" | "shield" | "breach" | "lost"; x: number; y: number; t0: number };

export type View = {
  width: number;
  height: number;
  dpr: number;
  time: number;
  alpha: number;
  reducedMotion: boolean;
  selectedNode: NodeId | null;
  // Route options drawn as dashed ghosts; the hovered one is brighter.
  candidates: readonly RouteCandidate[];
  hoverCandidate: string | null;
  // A boundary previewed before it is built.
  ghostBoundary: BoundaryId | null;
  focusFlow: FlowId | null;
  effects: readonly Effect[];
  // When each link / the segment was built (ms), for the draw-in animations.
  linkBuiltAt: Readonly<Record<string, number>>;
  segmentBuiltAt: number | null;
  shakeUntil: number;
  compact?: boolean;
  skipBloom?: boolean;
  insets?: Insets;
};

export type Layout = Readonly<{ tw: number; th: number; ox: number; oy: number }>;

const SLAB = 0.95;
const PEDESTAL_R = 0.7;
const PEDESTAL_H = 0.46;
// How much of the floating HUD and action dock the board may slide under. Buildings sit in
// the middle band of the slab, so its empty back and front corners can tuck behind them.
const TUCK_TOP = 0.4;
const TUCK_BOTTOM = 0.55;

export function computeLayout(width: number, height: number, compact = false, insets: Insets = NO_INSETS): Layout {
  const top = compact ? insets.top : insets.top * (1 - TUCK_TOP);
  const bottom = compact ? insets.bottom : insets.bottom * (1 - TUCK_BOTTOM);
  const sw = Math.max(50, width - insets.left - insets.right);
  const sh = Math.max(50, height - top - bottom);
  const overhang = compact ? 0.55 : 0.5;
  const tw = Math.max(compact ? 12 : 22, Math.min(sw / (G + 0.3), sh / (G / 2 + SLAB / 2 + overhang + 0.15)));
  const th = tw / 2;
  const totalH = G * th + SLAB * th + overhang * tw;
  return { tw, th, ox: insets.left + sw / 2, oy: top + (sh - totalH) / 2 + overhang * tw };
}

export function gridToScreen(layout: Layout, gx: number, gy: number): Pt {
  return { x: layout.ox + (gx - gy) * (layout.tw / 2), y: layout.oy + (gx + gy) * (layout.th / 2) };
}

export function nodeScreen(layout: Layout, id: NodeId): Pt {
  const node = NODE_BY_ID[id];
  return gridToScreen(layout, node.gx + 0.5, node.gy + 0.5);
}

// Where a route option's pin sits (grid coords): the middle of its last link.
export function candidateAnchor(candidate: RouteCandidate): Pt {
  const last = candidate.links[candidate.links.length - 1];
  return pointAlong(linkPolyline(last.a, last.b), 0.5);
}

export function linkMidpoint(id: string): Pt {
  const [a, b] = id.split("-") as [NodeId, NodeId];
  return pointAlong(linkPolyline(a, b), 0.5);
}

const sprites = new Map<string, HTMLImageElement>();
let spritesReady: Promise<void> | null = null;
export function loadSprites(): Promise<void> {
  spritesReady ??= Promise.all(
    [...new Set(NODES.map((node) => node.sprite))].map(
      (name) =>
        new Promise<void>((resolve) => {
          const image = new Image();
          image.onload = () => {
            sprites.set(name, image);
            resolve();
          };
          image.onerror = () => resolve();
          image.src = `./assets/${name}.png`;
        }),
    ),
  ).then(() => undefined);
  return spritesReady;
}

// ------------------------------------------------------------------ static layer

function pathTiles(): Set<string> {
  const tiles = new Set<string>();
  const add = (x: number, y: number) => tiles.add(`${Math.floor(x)},${Math.floor(y)}`);
  const pairs: [NodeId, NodeId][] = INITIAL_LINKS.map(([a, b]) => [a, b]);
  for (const round of buildRounds(VARIANTS[0])) for (const candidate of round.candidates) for (const link of candidate.links) pairs.push([link.a, link.b]);
  for (const key of Object.keys(LINK_WAYPOINTS)) pairs.push(key.split("-") as [NodeId, NodeId]);
  for (const [a, b] of pairs) {
    const pts = linkPolyline(a, b);
    for (let i = 1; i < pts.length; i += 1) {
      const steps = Math.ceil(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) * 2);
      for (let s = 0; s <= steps; s += 1) add(pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * s) / steps, pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * s) / steps);
    }
  }
  for (const node of NODES) for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) tiles.add(`${node.gx + dx},${node.gy + dy}`);
  // Keep the fence lines clear of decoration.
  for (const boundary of Object.values(BOUNDARIES)) {
    const outline = boundary.outline;
    for (let i = 0; i < outline.length; i += 1) {
      const [x0, y0] = outline[i];
      const [x1, y1] = outline[(i + 1) % outline.length];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
      for (let s = 0; s <= steps; s += 1) {
        const x = x0 + ((x1 - x0) * s) / steps;
        const y = y0 + ((y1 - y0) * s) / steps;
        add(x, y);
        add(x - 1, y);
        add(x, y - 1);
        add(x - 1, y - 1);
      }
    }
  }
  return tiles;
}

function isoBox(c: CanvasRenderingContext2D, layout: Layout, gx: number, gy: number, w: number, d: number, h: number, top: string, left: string, right: string): { top: Pt[] } {
  const a = gridToScreen(layout, gx, gy);
  const b = gridToScreen(layout, gx + w, gy);
  const e = gridToScreen(layout, gx + w, gy + d);
  const f = gridToScreen(layout, gx, gy + d);
  const up = (p: Pt) => ({ x: p.x, y: p.y - h });
  const poly = (pts: Pt[], fill: string) => {
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) c.lineTo(p.x, p.y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  poly([f, e, up(e), up(f)], left);
  poly([e, b, up(b), up(e)], right);
  const topPts = [up(a), up(b), up(e), up(f)];
  poly(topPts, top);
  return { top: topPts };
}

function windows(c: CanvasRenderingContext2D, layout: Layout, gx: number, gy: number, w: number, d: number, h: number, rng: ReturnType<typeof createRng>, alpha: number): void {
  const f = gridToScreen(layout, gx, gy + d);
  const e = gridToScreen(layout, gx + w, gy + d);
  const rows = Math.max(1, Math.floor(h / (layout.th * 0.28)));
  for (let r = 0; r < rows; r += 1) {
    for (let k = 1; k < 4; k += 1) {
      if (nextFloat(rng) < 0.55) continue;
      const t = k / 4;
      const x = f.x + (e.x - f.x) * t;
      const y = f.y + (e.y - f.y) * t - (r + 0.6) * (h / (rows + 0.4));
      c.fillStyle = nextFloat(rng) < 0.72 ? `rgba(120, 205, 255, ${alpha})` : `rgba(255, 186, 96, ${alpha})`;
      c.fillRect(x - 1, y - 1, Math.max(1.5, layout.tw * 0.034), Math.max(1.5, layout.tw * 0.024));
    }
  }
}

const staticCache = new Map<string, HTMLCanvasElement>();

function drawStatic(ctx: CanvasRenderingContext2D, layout: Layout, view: View): void {
  const key = `${view.width}x${view.height}@${view.dpr}:${layout.tw.toFixed(2)}:${layout.ox.toFixed(1)}:${layout.oy.toFixed(1)}:${view.compact ? 1 : 0}`;
  let cached = staticCache.get(key);
  if (!cached) {
    cached = document.createElement("canvas");
    cached.width = Math.round(view.width * view.dpr);
    cached.height = Math.round(view.height * view.dpr);
    const c = cached.getContext("2d")!;
    c.scale(view.dpr, view.dpr);
    paintStatic(c, layout, view);
    // Keep only two full boards plus the smaller replay thumbnails.
    if (staticCache.size >= 4) staticCache.delete(staticCache.keys().next().value!);
    if (!view.compact) {
      const full = [...staticCache.keys()].filter(k => k.endsWith(":0"));
      if (full.length >= 2) staticCache.delete(full[0]);
    }
    staticCache.set(key, cached);
  }
  ctx.drawImage(cached, 0, 0, view.width, view.height);
}

function paintStatic(c: CanvasRenderingContext2D, layout: Layout, view: View): void {
  const { tw, th } = layout;
  const center = gridToScreen(layout, G / 2, G / 2);

  const sky = c.createRadialGradient(center.x, center.y - th * 2, tw, center.x, center.y, Math.max(view.width, view.height));
  sky.addColorStop(0, "#142f66");
  sky.addColorStop(0.3, "#0c2048");
  sky.addColorStop(0.65, "#07132c");
  sky.addColorStop(1, "#040a1a");
  c.fillStyle = sky;
  c.fillRect(0, 0, view.width, view.height);
  // Light haze rising behind the board.
  if (!view.compact) {
    const haze = c.createRadialGradient(center.x, center.y - th * 4, tw * 0.5, center.x, center.y - th * 4, tw * 7);
    haze.addColorStop(0, "rgba(70, 150, 255, 0.16)");
    haze.addColorStop(1, "rgba(70, 150, 255, 0)");
    c.fillStyle = haze;
    c.fillRect(0, 0, view.width, view.height);
  }

  // City blocks around the board.
  const rng = createRng("ares-city-v2");
  const reach = view.compact ? 7 : 14;
  const blocks: { gx: number; gy: number; w: number; d: number; h: number }[] = [];
  for (let gy = -reach; gy < G + reach; gy += 1.4) {
    for (let gx = -reach; gx < G + reach; gx += 1.4) {
      const inside = gx > -2.2 && gx < G + 1.2 && gy > -2.2 && gy < G + 1.2;
      if (inside || nextFloat(rng) < 0.35) continue;
      // Towers get taller away from the board, so the skyline frames it without covering it.
      const far = Math.min(1, Math.max(0, (Math.hypot(gx - G / 2, gy - G / 2) - G / 2) / 6));
      blocks.push({ gx: gx + nextFloat(rng) * 0.3, gy: gy + nextFloat(rng) * 0.3, w: 0.7 + nextFloat(rng) * 0.5, d: 0.7 + nextFloat(rng) * 0.5, h: th * (0.5 + nextFloat(rng) * (2.6 + far * 4.2)) });
    }
  }
  blocks.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
  for (const b of blocks) {
    const dist = Math.hypot(b.gx - G / 2, b.gy - G / 2);
    const fade = Math.max(0.16, 1 - (dist - G / 2) / (reach + 4));
    c.globalAlpha = fade;
    const box = isoBox(c, layout, b.gx, b.gy, b.w, b.d, b.h, "#17305e", "#0e2146", "#091733");
    // Parapets, lit service sheds and antenna masts on the skyline.
    if(!view.compact && b.h>th*1.2){
      c.save();
      c.translate(0,-b.h);
      isoBox(c,layout,b.gx+.16,b.gy+.15,b.w*.51,b.d*.49,th*.16,"#365984","#193465","#13294f");
      const roof=gridToScreen(layout,b.gx+.26,b.gy+.26);
      if(b.h>th*2.8){
        c.strokeStyle="#769dcc";
        c.lineWidth=1.5;
        c.beginPath();
        c.moveTo(roof.x,roof.y);
        c.lineTo(roof.x,roof.y-th*.77);
        c.stroke();
        c.fillStyle="#ff9567";
        c.shadowColor="#ff7050";
        c.shadowBlur=6;
        c.fillRect(roof.x-1.5,roof.y-th*.77,3,3);
      }
      c.restore();
    }
    // Lit roof edge.
    c.strokeStyle = "rgba(110, 180, 255, 0.45)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(box.top[3].x, box.top[3].y);
    c.lineTo(box.top[2].x, box.top[2].y);
    c.lineTo(box.top[1].x, box.top[1].y);
    c.stroke();
    windows(c, layout, b.gx, b.gy, b.w, b.d, b.h, rng, 0.75 * fade);
    // Some towers carry a vertical light strip.
    if (!view.compact && nextFloat(rng) < 0.3 && b.h > th * 1.6 && b.gx + b.gy < G) {
      const foot = gridToScreen(layout, b.gx + b.w * 0.5, b.gy + b.d);
      c.save();
      const warm = nextFloat(rng) < 0.45;
      c.shadowColor = warm ? "#ffb347" : "#38d6f5";
      c.shadowBlur = 8;
      c.strokeStyle = warm ? "rgba(255, 190, 100, 0.9)" : "rgba(110, 225, 255, 0.9)";
      c.lineWidth = Math.max(1.5, tw * 0.02);
      c.beginPath();
      c.moveTo(foot.x, foot.y - b.h * 0.25);
      c.lineTo(foot.x, foot.y - b.h * 0.8);
      c.stroke();
      c.restore();
    }
  }
  c.globalAlpha = 1;

  // Board shadow and slab.
  const slab = SLAB * th;
  const s0 = gridToScreen(layout, 0, 0);
  const s1 = gridToScreen(layout, G, 0);
  const s2 = gridToScreen(layout, G, G);
  const s3 = gridToScreen(layout, 0, G);
  if (!view.compact) {
    // Light spilling from under the slab.
    c.save();
    c.filter = "blur(34px)";
    c.fillStyle = "rgba(40, 130, 255, 0.38)";
    c.beginPath();
    c.moveTo(s0.x, s0.y + slab);
    c.lineTo(s1.x + 40, s1.y + slab + 10);
    c.lineTo(s2.x, s2.y + slab + 50);
    c.lineTo(s3.x - 40, s3.y + slab + 10);
    c.closePath();
    c.fill();
    c.restore();
  }
  c.save();
  c.fillStyle = "rgba(0, 0, 0, 0.6)";
  c.filter = view.compact ? "none" : "blur(16px)";
  c.beginPath();
  c.moveTo(s0.x, s0.y + slab + 10);
  c.lineTo(s1.x + 10, s1.y + slab + 10);
  c.lineTo(s2.x, s2.y + slab + 22);
  c.lineTo(s3.x - 10, s3.y + slab + 10);
  c.closePath();
  c.fill();
  c.restore();
  const face = (pts: Pt[], fill: string | CanvasGradient) => {
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) c.lineTo(p.x, p.y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const down = (p: Pt) => ({ x: p.x, y: p.y + slab });
  const leftFace = c.createLinearGradient(s3.x, s3.y, s3.x, s3.y + slab);
  leftFace.addColorStop(0, "#1e3d78");
  leftFace.addColorStop(0.5, "#122650");
  leftFace.addColorStop(1, "#081430");
  face([s3, s2, down(s2), down(s3)], leftFace);
  const rightFace = c.createLinearGradient(s1.x, s1.y, s1.x, s1.y + slab);
  rightFace.addColorStop(0, "#16305f");
  rightFace.addColorStop(0.5, "#0d1e42");
  rightFace.addColorStop(1, "#060f26");
  face([s2, s1, down(s1), down(s2)], rightFace);
  // Light channels running round the slab's sides, and a lit lower edge.
  c.save();
  c.shadowColor = "#3d8bff";
  c.shadowBlur = view.compact ? 3 : 10;
  for (const [a, b] of [[s3, s2], [s2, s1]] as [Pt, Pt][]) {
    for (const [at, color, width] of [[0.42, "rgba(90, 170, 255, 0.9)", 2], [0.72, "rgba(60, 120, 230, 0.5)", 1], [1, "rgba(120, 200, 255, 0.85)", 1.5]] as [number, string, number][]) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(a.x, a.y + slab * at);
      c.lineTo(b.x, b.y + slab * at);
      c.stroke();
    }
  }
  c.restore();
  const topFace = c.createLinearGradient(s0.x, s0.y, s2.x, s2.y);
  topFace.addColorStop(0, "#071530");
  topFace.addColorStop(1, "#09193a");
  face([s0, s1, s2, s3], topFace);

  // Tiles, tinted by zone.
  const used = pathTiles();
  for (let gy = 0; gy < G; gy += 1) {
    for (let gx = 0; gx < G; gx += 1) {
      const inset = 0.055;
      const pts = [gridToScreen(layout, gx + inset, gy + inset), gridToScreen(layout, gx + 1 - inset, gy + inset), gridToScreen(layout, gx + 1 - inset, gy + 1 - inset), gridToScreen(layout, gx + inset, gy + 1 - inset)];
      // Glossy plates: lit at the back edge, darker toward the viewer.
      const plate = c.createLinearGradient(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
      plate.addColorStop(0, (gx + gy) % 2 ? "#142c5c" : "#122854");
      plate.addColorStop(1, (gx + gy) % 2 ? "#0c1c3e" : "#0b1a39");
      face(pts, plate);
      c.strokeStyle = "rgba(130, 190, 255, 0.16)";
      c.lineWidth = 1;
      c.stroke();
      face(pts, ZONE_TINT[Math.max(0, ZONES.findIndex((zone) => gx >= zone.from && gx < zone.to))]);
    }
  }

  // Decorative server blocks on free tiles.
  const decoRng = createRng("ares-deco-v2");
  const deco: { gx: number; gy: number; w: number; h: number }[] = [];
  for (let gy = 0; gy < G; gy += 1) {
    for (let gx = 0; gx < G; gx += 1) {
      if (used.has(`${gx},${gy}`) || nextFloat(decoRng) < 0.45) continue;
      deco.push({ gx: gx + 0.2, gy: gy + 0.2, w: 0.35 + nextFloat(decoRng) * 0.3, h: th * (0.25 + nextFloat(decoRng) * 0.75) });
    }
  }
  deco.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
  for (const d of deco) {
    const box = isoBox(c, layout, d.gx, d.gy, d.w, d.w, d.h, "#20407c", "#142a56", "#0d1f44");
    c.strokeStyle = "rgba(140, 200, 255, 0.4)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(box.top[0].x, box.top[0].y);
    for (const p of box.top.slice(1)) c.lineTo(p.x, p.y);
    c.closePath();
    c.stroke();
    windows(c, layout, d.gx, d.gy, d.w, d.w, d.h, decoRng, 0.85);
  }

  // Zone boundaries and labels.
  c.setLineDash([6, 6]);
  c.lineWidth = 1.5;
  c.strokeStyle = "rgba(160, 190, 240, 0.35)";
  for (const zone of ZONES.slice(1)) {
    const a = gridToScreen(layout, zone.from, 0);
    const b = gridToScreen(layout, zone.from, G);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  c.setLineDash([]);
  if (!view.compact) {
    c.font = `700 ${Math.max(10, tw * 0.13)}px "Exo 2", Inter, system-ui, sans-serif`;
    c.textAlign = "center";
    c.fillStyle = "rgba(215, 232, 255, 0.85)";
    for (const zone of ZONES) {
      const p = gridToScreen(layout, (zone.from + zone.to) / 2, G);
      c.fillText(zone.label, p.x - tw * 0.15, p.y + slab + tw * 0.2);
    }
    const inbound = gridToScreen(layout, -0.4, NODE_BY_ID.internet.gy + 0.5);
    c.textAlign = "right";
    c.fillStyle = "rgba(255, 190, 120, 0.85)";
    c.fillText("INBOUND", inbound.x - 6, inbound.y - 4);
    c.fillText("TRAFFIC ›", inbound.x - 6, inbound.y + tw * 0.13);
  }

  // Glowing perimeter.
  const rim = (): void => {
    c.beginPath();
    c.moveTo(s0.x, s0.y);
    c.lineTo(s1.x, s1.y);
    c.lineTo(s2.x, s2.y);
    c.lineTo(s3.x, s3.y);
    c.closePath();
  };
  c.save();
  c.lineJoin = "round";
  // A wide soft halo, a saturated tube, then a hot core.
  c.shadowColor = "#3d9bff";
  c.shadowBlur = view.compact ? 5 : 26;
  c.strokeStyle = "rgba(61, 150, 255, 0.9)";
  c.lineWidth = view.compact ? 2 : Math.max(3, tw * 0.05);
  rim();
  c.stroke();
  c.shadowBlur = view.compact ? 2 : 8;
  c.strokeStyle = "rgba(200, 235, 255, 0.95)";
  c.lineWidth = view.compact ? 1 : Math.max(1.2, tw * 0.016);
  rim();
  c.stroke();
  // Warm corner lights.
  c.shadowColor = "#ffb347";
  c.shadowBlur = view.compact ? 3 : 16;
  c.strokeStyle = "#ffc266";
  c.lineWidth = view.compact ? 1.5 : Math.max(2.5, tw * 0.04);
  c.lineCap = "round";
  const corners: [Pt, Pt, Pt][] = [[s0, s1, s3], [s1, s0, s2], [s2, s1, s3], [s3, s0, s2]];
  for (const [at, n1, n2] of corners) {
    for (const toward of [n1, n2]) {
      c.beginPath();
      c.moveTo(at.x, at.y);
      c.lineTo(at.x + (toward.x - at.x) * 0.055, at.y + (toward.y - at.y) * 0.055);
      c.stroke();
    }
  }
  c.restore();

  // Vignette: pulls the eye to the board.
  if (!view.compact) {
    const vignette = c.createRadialGradient(center.x, center.y, Math.min(view.width, view.height) * 0.35, center.x, center.y, Math.max(view.width, view.height) * 0.8);
    vignette.addColorStop(0, "rgba(2, 6, 16, 0)");
    vignette.addColorStop(1, "rgba(2, 6, 16, 0.55)");
    c.fillStyle = vignette;
    c.fillRect(0, 0, view.width, view.height);
  }
}

// ------------------------------------------------------------------ conduits

function toScreen(layout: Layout, pts: readonly Pt[]): Pt[] {
  return pts.map((p) => gridToScreen(layout, p.x, p.y));
}

function strokePath(ctx: CanvasRenderingContext2D, pts: readonly Pt[]): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

// The first `t` (0..1) of a polyline, in the same coordinates.
function cutPolyline(points: readonly Pt[], t: number): Pt[] {
  if (t >= 1) return [...points];
  const total = polylineLength(points);
  let remaining = Math.max(0, t) * total;
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (remaining >= seg) {
      out.push(points[i]);
      remaining -= seg;
    } else {
      const f = seg ? remaining / seg : 0;
      out.push({ x: points[i - 1].x + (points[i].x - points[i - 1].x) * f, y: points[i - 1].y + (points[i].y - points[i - 1].y) * f });
      break;
    }
  }
  return out;
}

function chevrons(ctx: CanvasRenderingContext2D, pts: readonly Pt[], spacing: number, offset: number, size: number, color: string): void {
  ctx.fillStyle = color;
  let carry = offset % spacing;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!len) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    let d = carry;
    for (; d < len - size; d += spacing) {
      const x = a.x + ux * d;
      const y = a.y + uy * d;
      ctx.beginPath();
      ctx.moveTo(x + ux * size, y + uy * size);
      ctx.lineTo(x - uy * size * 0.6, y + ux * size * 0.6);
      ctx.lineTo(x + uy * size * 0.6, y - ux * size * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    carry = Math.max(0, d - len);
  }
}

// Draw a link the way traffic flows on it: towards Finance.
function flowDirection(link: Link): [NodeId, NodeId] {
  const rank: Record<NodeId, number> = { internet: 0, gateway: 1, office: 2, core: 3, backup: 4, finance: 5 };
  return rank[link.a] <= rank[link.b] ? [link.a, link.b] : [link.b, link.a];
}

function drawConduit(ctx: CanvasRenderingContext2D, layout: Layout, view: View, link: Link): void {
  const [from, to] = flowDirection(link);
  const grid = linkPolyline(from, to);
  const builtAt = view.linkBuiltAt[link.id];
  const grow = builtAt === undefined || view.reducedMotion ? 1 : Math.min(1, (view.time - builtAt) / 650);
  const pts = toScreen(layout, cutPolyline(grid, grow));
  const w = Math.max(6, layout.tw * 0.2);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Recessed channel.
  ctx.strokeStyle = "#050c1a";
  ctx.lineWidth = w;
  strokePath(ctx, pts);
  ctx.strokeStyle = "rgba(110, 170, 255, 0.34)";
  ctx.lineWidth = w - 3;
  strokePath(ctx, pts);
  ctx.strokeStyle = "#071230";
  ctx.lineWidth = w - 5;
  strokePath(ctx, pts);

  if (link.status === "down") {
    ctx.strokeStyle = "rgba(251, 113, 133, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 7]);
    strokePath(ctx, pts);
    ctx.setLineDash([]);
    const mid = pointAlong(grid, 0.5);
    const m = gridToScreen(layout, mid.x, mid.y);
    // Sparks: short random strokes around the break, re-seeded a few times a second.
    if (!view.reducedMotion) {
      const rng = createRng(`spark:${Math.floor(view.time / 90)}`);
      ctx.strokeStyle = "rgba(255, 220, 150, 0.9)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i += 1) {
        const angle = nextFloat(rng) * Math.PI * 2;
        const r0 = layout.tw * 0.1;
        const r1 = layout.tw * (0.14 + nextFloat(rng) * 0.2);
        if (nextFloat(rng) < 0.45) continue;
        ctx.beginPath();
        ctx.moveTo(m.x + Math.cos(angle) * r0, m.y + Math.sin(angle) * r0 * 0.6);
        ctx.lineTo(m.x + Math.cos(angle + 0.3) * r1, m.y + Math.sin(angle + 0.3) * r1 * 0.6);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#1b0d18";
    ctx.beginPath();
    ctx.arc(m.x, m.y, Math.max(9, layout.tw * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.red;
    ctx.lineWidth = 2;
    ctx.stroke();
    const k = Math.max(4, layout.tw * 0.045);
    ctx.beginPath();
    ctx.moveTo(m.x - k, m.y - k);
    ctx.lineTo(m.x + k, m.y + k);
    ctx.moveTo(m.x + k, m.y - k);
    ctx.lineTo(m.x - k, m.y + k);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const color = link.kind === "backup" ? COLORS.backup : link.a === "internet" || link.b === "internet" ? COLORS.inbound : COLORS.conduit;
  ctx.shadowColor = color;
  ctx.shadowBlur = view.compact ? 4 : 22;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = w * 0.6;
  strokePath(ctx, pts);
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(2.5, layout.tw * 0.04);
  strokePath(ctx, pts);
  // Hot core.
  ctx.shadowBlur = view.compact ? 0 : 6;
  ctx.strokeStyle = "rgba(240, 250, 255, 0.9)";
  ctx.lineWidth = Math.max(1, layout.tw * 0.012);
  strokePath(ctx, pts);
  ctx.shadowBlur = 0;
  const offset = view.reducedMotion ? 0 : (view.time / 1000) * layout.tw * 0.55;
  chevrons(ctx, pts, layout.tw * 0.42, offset, Math.max(3, layout.tw * 0.04), "rgba(230, 242, 255, 0.85)");
  // Bright head while the link is still drawing in.
  if (grow < 1 && pts.length > 0) {
    const head = pts[pts.length - 1];
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(head.x, head.y, Math.max(4, layout.tw * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCandidates(ctx: CanvasRenderingContext2D, state: GameState, layout: Layout, view: View): void {
  for (const candidate of view.candidates) {
    if (state.builtRoutes.includes(candidate.id)) continue;
    const hovered = view.hoverCandidate === candidate.id;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.strokeStyle = hovered ? "#ffffff" : "rgba(220, 235, 255, 0.5)";
    ctx.lineWidth = hovered ? 3.5 : 2;
    if (hovered) {
      ctx.shadowColor = COLORS.backup;
      ctx.shadowBlur = 14;
    }
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = view.reducedMotion ? 0 : -view.time / 60;
    for (const link of candidate.links) strokePath(ctx, toScreen(layout, linkPolyline(link.a, link.b)));
    ctx.restore();
  }
}

// ------------------------------------------------------------------ segment fence and gates

type FenceEdge = { a: Pt; b: Pt; front: boolean };

function fenceEdges(boundary: BoundaryId): FenceEdge[] {
  const outline = BOUNDARIES[boundary].outline.map(([x, y]) => ({ x, y }));
  const cx = outline.reduce((n, p) => n + p.x, 0) / outline.length;
  const cy = outline.reduce((n, p) => n + p.y, 0) / outline.length;
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { a, b, front: (a.x + b.x) / 2 + (a.y + b.y) / 2 > cx + cy };
  });
}

function drawFence(ctx: CanvasRenderingContext2D, layout: Layout, view: View, boundary: BoundaryId, which: "back" | "front", ghost: boolean): void {
  const builtAt = view.segmentBuiltAt;
  const rise = ghost || builtAt === null || view.reducedMotion ? 1 : Math.min(1, (view.time - builtAt) / 800);
  const eased = 1 - Math.pow(1 - rise, 3);
  const height = layout.th * (ghost ? 0.5 : 0.95) * eased;
  const shimmer = view.reducedMotion ? 0.8 : 0.75 + 0.25 * Math.sin(view.time / 420);
  ctx.save();
  for (const edge of fenceEdges(boundary)) {
    if (edge.front !== (which === "front")) continue;
    const a = gridToScreen(layout, edge.a.x, edge.a.y);
    const b = gridToScreen(layout, edge.b.x, edge.b.y);
    const alpha = (ghost ? 0.4 : 1) * shimmer;
    const wall = ctx.createLinearGradient(0, Math.min(a.y, b.y) - height, 0, Math.max(a.y, b.y));
    wall.addColorStop(0, `rgba(45, 212, 191, ${0.03 * alpha})`);
    wall.addColorStop(1, `rgba(45, 212, 191, ${(which === "front" ? 0.2 : 0.3) * alpha})`);
    ctx.fillStyle = wall;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y - height);
    ctx.lineTo(a.x, a.y - height);
    ctx.closePath();
    ctx.fill();
    // Ground line and top rail.
    ctx.strokeStyle = `rgba(94, 234, 212, ${0.9 * alpha})`;
    ctx.lineWidth = ghost ? 1.5 : 2;
    if (ghost) {
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = view.reducedMotion ? 0 : -view.time / 70;
    } else {
      ctx.shadowColor = COLORS.fence;
      ctx.shadowBlur = view.compact ? 3 : 10;
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - height);
    ctx.lineTo(b.x, b.y - height);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
    // Posts.
    if (!ghost) {
      ctx.strokeStyle = `rgba(94, 234, 212, ${0.35 * alpha})`;
      ctx.lineWidth = 1;
      const posts = Math.max(1, Math.round(Math.hypot(edge.b.x - edge.a.x, edge.b.y - edge.a.y)));
      for (let i = 0; i <= posts; i += 1) {
        const t = i / posts;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - height);
        ctx.stroke();
      }
      // A sweep of light along the top while the fence rises.
      if (rise < 1) {
        const x = a.x + (b.x - a.x) * rise;
        const y = a.y + (b.y - a.y) * rise;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, y - height, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// Gate (or missing gate) where a link enters the boundary.
function drawGateMarker(ctx: CanvasRenderingContext2D, at: Pt, tw: number, open: boolean, ghost: boolean): void {
  const s = Math.max(0.7, tw / 100);
  const color = open ? COLORS.open : COLORS.fence;
  ctx.save();
  ctx.translate(at.x, at.y - 6 * s);
  ctx.scale(s, s);
  ctx.globalAlpha = ghost ? 0.85 : 1;
  ctx.fillStyle = open ? "#3a2408" : "#06302c";
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  if (open) ctx.setLineDash([3, 3]);
  ctx.beginPath();
  if (open) ctx.arc(0, 0, 12, 0, Math.PI * 2);
  else {
    ctx.moveTo(0, -13);
    ctx.lineTo(11, -8);
    ctx.lineTo(10, 3);
    ctx.quadraticCurveTo(6, 10, 0, 13);
    ctx.quadraticCurveTo(-6, 10, -10, 3);
    ctx.lineTo(-11, -8);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = open ? "#ffe2b8" : "#ccfbf1";
  ctx.font = `800 ${open ? 6.5 : 7}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (open) {
    ctx.fillText("NO", 0, -3.5);
    ctx.fillText("GATE", 0, 4);
  } else ctx.fillText("GATE", 0, 0);
  ctx.restore();
}

function drawGates(ctx: CanvasRenderingContext2D, state: GameState, layout: Layout, view: View): void {
  const boundary = view.ghostBoundary ?? state.segment?.boundary ?? null;
  if (!boundary) return;
  const inside = (id: NodeId) => insideSegment({ boundary, allow: [] }, id);
  const mark = (a: NodeId, b: NodeId, ungated: boolean, ghost: boolean) => {
    if (inside(a) === inside(b)) return;
    const [from, to] = inside(b) ? [a, b] : [b, a];
    const crossing = fenceCrossing(boundary, from, to);
    if (crossing) drawGateMarker(ctx, gridToScreen(layout, crossing.x, crossing.y), layout.tw, ungated, ghost);
  };
  for (const link of state.links) if (link.status === "up") mark(link.a, link.b, !!link.ungated, view.ghostBoundary !== null && view.ghostBoundary !== state.segment?.boundary);
  for (const candidate of view.candidates) {
    if (state.builtRoutes.includes(candidate.id)) continue;
    if (view.hoverCandidate && view.hoverCandidate !== candidate.id) continue;
    for (const link of candidate.links) mark(link.a, link.b, !!link.ungated, true);
  }
}

// ------------------------------------------------------------------ nodes

export type NodeHealth = "online" | "offline" | "breached" | "idle";

export function nodeHealth(state: GameState, id: NodeId): NodeHealth {
  if (id !== "finance") return "idle";
  if (state.tokens.some((token) => token.state === "delivered" && !token.permitted)) return "breached";
  if (!findPath(state.links, "core", "finance")) return "offline";
  return "online";
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawPedestal(ctx: CanvasRenderingContext2D, layout: Layout, gx: number, gy: number, rim: string, selected: boolean): number {
  const h = PEDESTAL_H * layout.th;
  const cx = gx + 0.5;
  const cy = gy + 0.5;
  const r = PEDESTAL_R;
  const { top } = isoBox(ctx, layout, cx - r, cy - r, r * 2, r * 2, h, "#1d3c75", "#132a58", "#0c1d42");
  const inner = 0.16;
  const up = (p: Pt) => ({ x: p.x, y: p.y - h });
  const plate = [gridToScreen(layout, cx - r + inner, cy - r + inner), gridToScreen(layout, cx + r - inner, cy - r + inner), gridToScreen(layout, cx + r - inner, cy + r - inner), gridToScreen(layout, cx - r + inner, cy + r - inner)].map(up);
  ctx.beginPath();
  ctx.moveTo(plate[0].x, plate[0].y);
  for (const p of plate.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  const plateFill = ctx.createLinearGradient(plate[0].x, plate[0].y, plate[2].x, plate[2].y);
  plateFill.addColorStop(0, "#2a52a0");
  plateFill.addColorStop(1, "#16306a");
  ctx.fillStyle = plateFill;
  ctx.fill();
  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(top[0].x, top[0].y);
    for (const p of top.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.shadowColor = rim;
  ctx.shadowBlur = 22;
  ctx.strokeStyle = selected ? "#ffffff" : rim;
  ctx.lineWidth = selected ? 4 : Math.max(2.5, layout.tw * 0.035);
  outline();
  ctx.stroke();
  ctx.shadowBlur = 5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
  ctx.lineWidth = 1;
  outline();
  ctx.stroke();
  ctx.restore();
  return h;
}

function drawDome(ctx: CanvasRenderingContext2D, x: number, baseY: number, r: number, view: View): void {
  const shimmer = view.reducedMotion ? 0.5 : 0.5 + 0.25 * Math.sin(view.time / 700);
  ctx.save();
  const g = ctx.createRadialGradient(x, baseY - r * 0.55, r * 0.1, x, baseY - r * 0.3, r);
  g.addColorStop(0, `rgba(120, 200, 255, ${0.05 + shimmer * 0.06})`);
  g.addColorStop(0.75, `rgba(61, 139, 255, ${0.12 + shimmer * 0.08})`);
  g.addColorStop(1, "rgba(120, 200, 255, 0.35)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, baseY, r, r * 0.5, 0, 0, Math.PI, false);
  ctx.ellipse(x, baseY, r, r * 1.05, 0, Math.PI, Math.PI * 2, false);
  ctx.fill();
  ctx.strokeStyle = `rgba(150, 215, 255, ${0.5 + shimmer * 0.3})`;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = "#60a5fa";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.ellipse(x, baseY, r, r * 1.05, 0, Math.PI, Math.PI * 2, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, baseY, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// Holographic gateway wall across the inbound path. More rules, denser wall.
function drawHoloWall(ctx: CanvasRenderingContext2D, layout: Layout, gx: number, gy: number, height: number, lift: number, view: View, rules: number): void {
  const a = gridToScreen(layout, gx + 0.95, gy + 0.05);
  const b = gridToScreen(layout, gx + 0.95, gy + 0.95);
  a.y -= lift;
  b.y -= lift;
  const flicker = view.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(view.time / 260);
  ctx.save();
  const g = ctx.createLinearGradient(0, a.y - height, 0, a.y);
  g.addColorStop(0, `rgba(120, 210, 255, ${0.05 * flicker})`);
  g.addColorStop(1, `rgba(61, 160, 255, ${0.32 * flicker})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(b.x, b.y - height);
  ctx.lineTo(a.x, a.y - height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(160, 225, 255, ${0.8 * flicker})`;
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 10;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgba(160, 225, 255, ${0.22 * flicker})`;
  ctx.lineWidth = 1;
  const bars = Math.min(10, 3 + rules * 2);
  for (let i = 1; i < bars; i += 1) {
    const t = i / bars;
    ctx.beginPath();
    ctx.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - height);
    ctx.stroke();
  }
  ctx.restore();
}

type LabelJob = { x: number; y: number; baseY: number; text: string; status: string | null; health: NodeHealth; selected: boolean };

function drawNodes(ctx: CanvasRenderingContext2D, state: GameState, layout: Layout, view: View, labels: LabelJob[]): void {
  const order = [...NODES].sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
  for (const node of order) {
    const p = nodeScreen(layout, node.id);
    const size = layout.tw * (view.compact ? 1.2 : 1.42);
    const health = nodeHealth(state, node.id);
    const selected = view.selectedNode === node.id;
    const rim = health === "breached" ? COLORS.red : health === "offline" ? "#64748b" : health === "online" ? COLORS.online : "#4f8dff";

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.5);
    const pulse = view.reducedMotion ? 0.6 : 0.6 + 0.2 * Math.sin(view.time / 500 + node.gx);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, layout.tw * 1.3);
    glow.addColorStop(0, hexAlpha(rim, 0.5 * pulse));
    glow.addColorStop(0.5, hexAlpha(rim, 0.14 * pulse));
    glow.addColorStop(1, hexAlpha(rim, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, layout.tw * 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const lift = drawPedestal(ctx, layout, node.gx, node.gy, rim, selected);
    const image = sprites.get(node.sprite);
    if (image) {
      ctx.save();
      // The sprites are lit for a darker scene: lift them to match the board, with a coloured rim light.
      ctx.filter = health === "offline" ? "grayscale(0.9) brightness(0.55)" : view.compact ? "none" : "brightness(1.06) saturate(1.2) contrast(1.05)";
      if (!view.compact && health !== "offline") {
        ctx.shadowColor = hexAlpha(rim, 0.8);
        ctx.shadowBlur = 14;
      }
      ctx.drawImage(image, p.x - size / 2, p.y - lift - size * 0.74, size, size);
      ctx.restore();
    }
    if (node.id === "core") drawDome(ctx, p.x, p.y - lift + layout.th * 0.05, layout.tw * 0.62, view);
    if (node.id === "gateway") drawHoloWall(ctx, layout, node.gx, node.gy, size * 0.62, lift, view, state.rules.filter((rule) => rule.id !== "legacy").length);

    labels.push({
      x: p.x,
      y: p.y - lift - size * 0.82,
      baseY: p.y + layout.th * 0.75,
      text: (layout.tw < 70 ? node.short : node.label).toUpperCase(),
      status: health === "offline" ? "OFFLINE" : health === "breached" ? "UNAUTHORIZED ACCESS" : null,
      health,
      selected,
    });
  }
}

function drawLabels(ctx: CanvasRenderingContext2D, labels: readonly LabelJob[], layout: Layout): void {
  const small = layout.tw < 70;
  const fontSize = small ? 9 : Math.max(11, Math.min(16, layout.tw * 0.14));
  for (const label of labels) {
    ctx.save();
    ctx.font = `700 ${fontSize}px "Exo 2", Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(label.text).width + (small ? 14 : 22);
    const h = fontSize + (small ? 8 : 12);
    ctx.fillStyle = "rgba(6, 16, 40, 0.92)";
    roundRect(ctx, label.x - w / 2, label.y - h / 2, w, h, small ? 4 : 8);
    ctx.fill();
    ctx.save();
    ctx.shadowColor = label.health === "breached" ? COLORS.red : "#4aa8ff";
    ctx.shadowBlur = small ? 0 : 10;
    ctx.strokeStyle = label.selected ? "#ffffff" : label.health === "breached" ? COLORS.red : "rgba(130, 200, 255, 0.95)";
    ctx.lineWidth = small ? 1 : 1.5;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#eaf2ff";
    ctx.fillText(label.text, label.x, label.y + 0.5);
    if (label.status) {
      ctx.font = `800 ${fontSize - 1}px Inter, system-ui, sans-serif`;
      const sw = ctx.measureText(label.status).width + 12;
      ctx.fillStyle = label.health === "offline" ? "#334155" : "#9f1239";
      roundRect(ctx, label.x - sw / 2, label.baseY - h / 2, sw, h, 4);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(label.status, label.x, label.baseY + 0.5);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ tokens

// Grid position of a token, `ahead` ticks into the future (for smooth drawing between ticks).
export function tokenGrid(state: GameState, token: Token, ahead = 0): Pt {
  if (!token.path) {
    const origin = NODE_BY_ID[buildFlows(state.variant)[token.flow].origin];
    return { x: origin.gx + 0.5, y: origin.gy + 0.5 };
  }
  const from = token.path[Math.min(token.leg, token.path.length - 1)];
  const to = token.path[token.leg + 1];
  if (!to) return { x: NODE_BY_ID[from].gx + 0.5, y: NODE_BY_ID[from].gy + 0.5 };
  const line = linkPolyline(from, to);
  const progress = token.progress + (token.state === "moving" ? ahead * (TOKEN_SPEED / Math.max(0.01, polylineLength(line))) : 0);
  return pointAlong(line, Math.max(0, Math.min(1, progress)));
}

export function drawToken(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, assessment: Assessment | undefined, alpha = 1): void {
  const color = assessment === "permitted" ? COLORS.cyan : assessment === "violates" ? COLORS.red : COLORS.amber;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
  halo.addColorStop(0, hexAlpha(color, 0.6));
  halo.addColorStop(1, hexAlpha(color, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#0b1220";
  if (assessment === "permitted") {
    ctx.fillStyle = COLORS.cyan;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, 0);
    ctx.lineTo(-r * 0.1, r * 0.4);
    ctx.lineTo(r * 0.5, -r * 0.35);
    ctx.stroke();
  } else if (assessment === "violates") {
    ctx.fillStyle = COLORS.red;
    roundRect(ctx, -r, -r, r * 2, r * 2, 3);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.45);
    ctx.lineTo(r * 0.45, r * 0.45);
    ctx.moveTo(r * 0.45, -r * 0.45);
    ctx.lineTo(-r * 0.45, r * 0.45);
    ctx.stroke();
  } else {
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r * 1.2);
    g.addColorStop(0, "#fff3c4");
    g.addColorStop(1, COLORS.amber);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.2);
    ctx.lineTo(r * 1.2, 0);
    ctx.lineTo(0, r * 1.2);
    ctx.lineTo(-r * 1.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0b1220";
    ctx.font = `800 ${r * 1.3}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, r * 0.08);
  }
  ctx.restore();
}

function drawTokens(ctx: CanvasRenderingContext2D, state: GameState, layout: Layout, view: View): void {
  const r = Math.max(4, layout.tw * 0.07);
  const lift = layout.th * 0.35;
  const running = state.phase === "running";
  for (const token of state.tokens) {
    const assessment = state.assessments[token.flow];
    const dim = view.focusFlow && view.focusFlow !== token.flow ? 0.3 : 1;
    const color = assessment === "permitted" ? COLORS.cyan : assessment === "violates" ? COLORS.red : COLORS.amber;
    if (token.state === "moving") {
      const ahead = running ? view.alpha : 0;
      // Trail: fading dots where the token just was.
      if (!view.reducedMotion) {
        for (let k = 4; k >= 1; k -= 1) {
          const g = tokenGrid(state, token, ahead - k * 1.3);
          const p = gridToScreen(layout, g.x, g.y);
          ctx.fillStyle = hexAlpha(color, 0.3 * (1 - k / 5) * dim);
          ctx.beginPath();
          ctx.arc(p.x, p.y - lift, r * (1 - k * 0.13), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const g = tokenGrid(state, token, ahead);
      const p = gridToScreen(layout, g.x, g.y);
      drawToken(ctx, p.x, p.y - lift, r, assessment, dim);
    } else if (token.state === "blocked" || token.state === "failed") {
      const age = state.tick - token.resolvedTick;
      if (age > 45) continue;
      const fade = view.reducedMotion ? (age < 30 ? 1 : 0) : 1 - age / 45;
      const g = tokenGrid(state, token);
      const p = gridToScreen(layout, g.x, g.y);
      const back = token.state === "blocked" && !view.reducedMotion ? Math.min(1, age / 10) * layout.tw * 0.18 : 0;
      const cx = p.x - back;
      const cy = p.y - lift - (view.reducedMotion ? 0 : age * 0.35);
      drawToken(ctx, cx, cy, r, assessment, fade * dim);
      ctx.save();
      ctx.globalAlpha = fade * dim;
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - r * 1.4, cy - r * 1.4);
      ctx.lineTo(cx + r * 1.4, cy + r * 1.4);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ------------------------------------------------------------------ effects

const EFFECT_MS: Record<Effect["kind"], number> = { deliver: 550, shield: 520, breach: 900, lost: 600 };

function drawEffects(ctx: CanvasRenderingContext2D, layout: Layout, view: View): void {
  if (view.reducedMotion) return;
  const lift = layout.th * 0.35;
  for (const effect of view.effects) {
    const life = EFFECT_MS[effect.kind];
    const age = (view.time - effect.t0) / life;
    if (age < 0 || age > 1) continue;
    const p = gridToScreen(layout, effect.x, effect.y);
    const color = effect.kind === "deliver" ? COLORS.online : effect.kind === "shield" ? "#e0f2fe" : effect.kind === "breach" ? COLORS.red : "#94a3b8";
    ctx.save();
    ctx.translate(p.x, p.y - lift);
    // Expanding ground rings.
    const rings = effect.kind === "breach" ? 3 : 1;
    for (let i = 0; i < rings; i += 1) {
      const a = Math.min(1, Math.max(0, age * 1.2 - i * 0.18));
      if (a <= 0 || a >= 1) continue;
      ctx.save();
      ctx.scale(1, 0.5);
      ctx.strokeStyle = hexAlpha(color, 1 - a);
      ctx.lineWidth = effect.kind === "breach" ? 4 : 3;
      ctx.beginPath();
      ctx.arc(0, 0, layout.tw * (0.2 + a * (effect.kind === "breach" ? 1.1 : 0.6)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (effect.kind === "shield") {
      // Hexagonal shield flash, standing upright where the request was stopped.
      const size = layout.tw * (0.22 + age * 0.12);
      ctx.strokeStyle = hexAlpha("#7dd3fc", 1 - age);
      ctx.fillStyle = hexAlpha("#38bdf8", 0.3 * (1 - age));
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let k = 0; k < 6; k += 1) {
        const angle = (Math.PI / 3) * k + Math.PI / 6;
        const x = Math.cos(angle) * size;
        const y = Math.sin(angle) * size - size * 0.4;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (effect.kind === "deliver" || effect.kind === "breach") {
      // Rising motes.
      const rng = createRng(`fx:${effect.t0}`);
      ctx.fillStyle = hexAlpha(color, 1 - age);
      for (let k = 0; k < (effect.kind === "breach" ? 10 : 6); k += 1) {
        const angle = nextFloat(rng) * Math.PI * 2;
        const reach = layout.tw * (0.15 + nextFloat(rng) * 0.45) * age;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * reach, Math.sin(angle) * reach * 0.5 - age * layout.th * (0.4 + nextFloat(rng) * 0.6), 2 + nextFloat(rng) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A cheap bloom: the frame, shrunk and blurred, added back over itself so lights spill.
let bloomCanvas: HTMLCanvasElement | null = null;
function drawBloom(ctx: CanvasRenderingContext2D): void {
  const source = ctx.canvas;
  const w = Math.max(1, Math.round(source.width / 4));
  const h = Math.max(1, Math.round(source.height / 4));
  bloomCanvas ??= document.createElement("canvas");
  if (bloomCanvas.width !== w || bloomCanvas.height !== h) {
    bloomCanvas.width = w;
    bloomCanvas.height = h;
  }
  const b = bloomCanvas.getContext("2d");
  if (!b) return;
  b.globalCompositeOperation = "copy";
  // Contrast keeps only the bright parts, so dark areas stay dark.
  b.filter = "blur(4px) contrast(2.1) brightness(0.7)";
  b.drawImage(source, 0, 0, w, h);
  b.filter = "none";
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.3;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bloomCanvas, 0, 0, source.width, source.height);
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, state: GameState, view: View): Layout {
  const layout = computeLayout(view.width, view.height, view.compact, view.insets);
  // Hidden or not-yet-laid-out canvases have no size; drawing would throw.
  if (view.width < 1 || view.height < 1) return layout;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  drawStatic(ctx, layout, view);
  ctx.save();
  if (!view.reducedMotion && view.time < view.shakeUntil) {
    const power = Math.min(1, (view.shakeUntil - view.time) / 350) * 5;
    ctx.translate((Math.sin(view.time / 17) + Math.sin(view.time / 7)) * power * 0.5, Math.cos(view.time / 13) * power * 0.5);
  }
  const boundary = state.segment?.boundary ?? null;
  const ghost = view.ghostBoundary && view.ghostBoundary !== boundary ? view.ghostBoundary : null;
  for (const link of state.links) drawConduit(ctx, layout, view, link);
  drawCandidates(ctx, state, layout, view);
  if (boundary && !ghost) drawFence(ctx, layout, view, boundary, "back", false);
  if (ghost) drawFence(ctx, layout, view, ghost, "back", true);
  const labels: LabelJob[] = [];
  drawNodes(ctx, state, layout, view, labels);
  // Show the physical route while examining a source. This preview never uses
  // the hidden policy answer or predicts the filtering outcome.
  if(view.focusFlow && state.phase==="planning"){
    const flow=buildFlows(state.variant)[view.focusFlow];
    const path=findPath(state.links,flow.origin,flow.dest);
    if(path){
      const points = path.slice(1).flatMap((to,i)=>linkPolyline(path[i],to));
      const line = toScreen(layout,points);
      for (const p of line) p.y -= layout.th * .6;
      ctx.save();
      ctx.lineCap="round";
      ctx.lineWidth=7;
      ctx.strokeStyle="#192346";
      strokePath(ctx,line);
      ctx.lineWidth=4;
      ctx.strokeStyle="#ffdb67";
      ctx.shadowBlur=12;
      ctx.shadowColor="#ffab33";
      ctx.setLineDash([3,14]);
      ctx.lineDashOffset=view.reducedMotion?0:-view.time/14;
      strokePath(ctx,line);
      const spot=pointAlong(line,view.reducedMotion ? .5 : (view.time%2000)/2000);
      ctx.beginPath();
      ctx.arc(spot.x,spot.y,6,0,Math.PI*2);
      ctx.fillStyle="#fff4b2";
      ctx.fill();
      ctx.restore();
    }
  }
  drawTokens(ctx, state, layout, view);
  if (boundary && !ghost) drawFence(ctx, layout, view, boundary, "front", false);
  if (ghost) drawFence(ctx, layout, view, ghost, "front", true);
  drawGates(ctx, state, layout, view);
  drawEffects(ctx, layout, view);
  ctx.restore();
  // Bloom before the labels, so text stays crisp.
  if (!view.compact && !view.skipBloom) drawBloom(ctx);
  drawLabels(ctx, labels, layout);
  return layout;
}
