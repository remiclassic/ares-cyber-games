import type { ActionKind, BoundaryDef, BoundaryId, FlowDef, FlowId, NodeDef, NodeId, RoundDef, Rule, ServiceId, Variant } from "../sim/types";

// Scenario "Contain the Breach". Everything a designer or SME would want to change lives
// here: board, traffic, evidence, policy, rounds, checkpoints and feedback.
// Educational content is DRAFT and must be reviewed by SMEs. Organizations are fictional and
// addresses come from documentation ranges (RFC 5737) or private ranges.

export const ACTIVITY_ID = "ares-network-defense/contain-the-breach/v0.3";
export const SCENARIO_TITLE = "Contain the Breach";
export const SCENARIO_BRIEF =
  "You look after the network of a small company. Requests arrive from outside and from the office floor, and all of them want something in Finance. Keep approved work flowing and stop what the policy forbids, wherever it starts.";

export const COSTS = { inspect: 10, rule: 40, segment: 60, revise: 10 } as const;
export const MAX_ATTEMPTS = 3;
export const REPAIR_GRANT = 30;
export const TICKS_PER_SECOND = 30;
// Board units travelled per tick.
export const TOKEN_SPEED = 0.11;
export const GRID_SIZE = 10;
// A round succeeds when nothing prohibited is delivered and at least this share of approved requests is.
export const MIN_LEGIT_RATIO = 0.8;

export const NODES: readonly NodeDef[] = [
  { id: "internet", label: "Internet", short: "Internet", role: "Outside world. Requests from suppliers and strangers arrive here.", zone: "external", gx: 1, gy: 7, sprite: "source" },
  { id: "gateway", label: "Gateway", short: "Gateway", role: "The one door from outside. It applies your Gateway rules to every request that enters.", zone: "dmz", gx: 3, gy: 7, sprite: "firewall" },
  { id: "core", label: "Core Switch", short: "Core", role: "Connects everything inside the company. It forwards traffic and checks nothing.", zone: "internal", gx: 5, gy: 4, sprite: "core" },
  { id: "office", label: "Office Floor", short: "Office", role: "Staff PCs and shared devices, including the Finance clerk's PC and the front desk kiosk.", zone: "internal", gx: 5, gy: 1, sprite: "scrubber" },
  { id: "finance", label: "Finance", short: "Finance", role: "Invoice portal, ledger, admin console and file share. The thing to protect.", zone: "internal", gx: 8, gy: 4, sprite: "overclock" },
  { id: "backup", label: "Backup Relay", short: "Relay", role: "Spare relay that can carry traffic when a primary link fails.", zone: "internal", gx: 5, gy: 7, sprite: "relay" },
];

export const NODE_BY_ID = Object.fromEntries(NODES.map((node) => [node.id, node])) as Record<NodeId, NodeDef>;

export const ZONES: readonly Readonly<{ from: number; to: number; label: string }>[] = [
  { from: 0, to: 2, label: "EXTERNAL" },
  { from: 2, to: 4, label: "DMZ" },
  { from: 4, to: GRID_SIZE, label: "INTERNAL" },
];

// Conduit geometry: right-angle waypoints (tile coords) between two nodes, listed from the first
// node to the second. Links not listed run straight. Movement uses the same polyline.
export const LINK_WAYPOINTS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  "gateway-core": [[3, 4]],
  "backup-finance": [[8, 7]],
  "office-finance": [[8, 1]],
};

export const INITIAL_LINKS: readonly (readonly [NodeId, NodeId])[] = [
  ["internet", "gateway"],
  ["gateway", "core"],
  ["core", "office"],
  ["core", "finance"],
];

export const INITIAL_RULES: readonly Rule[] = [
  { id: "legacy", action: "allow", source: "any", service: "any", note: "Legacy rule left by the previous administrator." },
];

export const BOUNDARIES: Readonly<Record<BoundaryId, BoundaryDef>> = {
  finance: {
    id: "finance",
    label: "Finance only",
    description: "A boundary around Finance. Everything else, including the office floor, is outside it.",
    inside: ["finance"],
    outline: [[7, 3], [10, 3], [10, 6], [7, 6]],
  },
  "finance-office": {
    id: "finance-office",
    label: "Finance + Office floor",
    description: "One boundary around Finance and the office floor together. Staff devices and Finance share a segment.",
    inside: ["finance", "office"],
    outline: [[4, 0], [10, 0], [10, 6], [7, 6], [7, 3], [4, 3]],
  },
};

export const SERVICE_LABELS: Record<ServiceId, string> = {
  invoice: "Invoice portal (HTTPS 443)",
  ledger: "Ledger app (HTTPS 8443)",
  admin: "Admin console (SSH 22)",
  share: "File share (SMB 445)",
};

export const ORG_POLICY: readonly string[] = [
  "Approved suppliers may use the Finance invoice portal.",
  "Finance staff may use the ledger from their own PCs.",
  "Admin consoles and file shares in Finance are for Finance administrators only.",
  "Anything else is not permitted, whether it starts outside or inside.",
];

export const APPROVED_LISTS: readonly string[] = ["Approved supplier: Northwind Supply, 203.0.113.10", "Finance staff PC: 10.20.0.31 (accounts clerk)"];

export const VARIANTS: readonly Variant[] = [
  { outsiderAddress: "198.51.100.77", adminLabel: "Admin console (SSH 22)", kioskService: "share" },
  { outsiderAddress: "198.51.100.23", adminLabel: "Remote desktop admin (RDP 3389)", kioskService: "admin" },
];

export function serviceLabel(service: ServiceId, variant: Variant): string {
  return service === "admin" ? variant.adminLabel : SERVICE_LABELS[service];
}

export function buildFlows(variant: Variant): Record<FlowId, FlowDef> {
  const kioskLabel = serviceLabel(variant.kioskService, variant);
  return {
    supplier: {
      id: "supplier",
      label: "Northwind Supply",
      address: "203.0.113.10",
      origin: "internet",
      dest: "finance",
      service: "invoice",
      serviceLabel: SERVICE_LABELS.invoice,
      permitted: true,
      evidence: [
        "Source 203.0.113.10 is registered to Northwind Supply.",
        "Northwind Supply is on the approved supplier list.",
        "Destination: Finance, Invoice portal (HTTPS 443).",
        "Pattern: one invoice upload every few seconds during business hours.",
      ],
    },
    clerk: {
      id: "clerk",
      label: "Finance clerk PC",
      address: "10.20.0.31",
      origin: "office",
      dest: "finance",
      service: "ledger",
      serviceLabel: SERVICE_LABELS.ledger,
      permitted: true,
      evidence: [
        "Source 10.20.0.31 is a PC on the office floor, assigned to the accounts clerk.",
        "Destination: Finance, Ledger app (HTTPS 8443).",
        "Signed in with the clerk's own account and a second factor at 08:41.",
        "Path: Office Floor, Core Switch, Finance. It does not pass the Gateway.",
      ],
    },
    outsider: {
      id: "outsider",
      label: "Unrecognized host",
      address: variant.outsiderAddress,
      origin: "internet",
      dest: "finance",
      service: "admin",
      serviceLabel: variant.adminLabel,
      permitted: false,
      evidence: [
        `Source ${variant.outsiderAddress} is on no approved list and is outside the company network.`,
        `Destination: Finance, ${variant.adminLabel}.`,
        "Pattern: repeated sign-in attempts, each with a different username.",
      ],
    },
    kiosk: {
      id: "kiosk",
      label: "Front desk kiosk",
      address: "10.20.0.77",
      origin: "office",
      dest: "finance",
      service: variant.kioskService,
      serviceLabel: kioskLabel,
      permitted: false,
      evidence: [
        "Source 10.20.0.77 is the visitor sign-in screen at the front desk, on the office floor.",
        `Destination: Finance, ${kioskLabel}.`,
        "The kiosk has no task that involves Finance.",
        "It began probing Finance hosts at 02:14, after an unknown USB device was plugged in.",
        "Path: Office Floor, Core Switch, Finance. It does not pass the Gateway.",
      ],
    },
  };
}

// The policy lines (indexes into ORG_POLICY) that bear on each source. The panel shows these
// first and keeps the whole policy one click away.
export const POLICY_LINES_FOR: Readonly<Record<FlowId, readonly number[]>> = {
  supplier: [0],
  clerk: [1],
  outsider: [2],
  kiosk: [2],
};

// Evidence at a glance: the same facts as the evidence sentences, cut to a few words each.
// Like the sentences, a chip states what was observed and never whether it is allowed.
export type EvidenceChip = Readonly<{ k: "Who" | "From" | "Wants" | "Pattern"; v: string }>;

export function evidenceChips(variant: Variant): Record<FlowId, readonly EvidenceChip[]> {
  return {
    supplier: [
      { k: "Who", v: "Northwind Supply, on the approved supplier list" },
      { k: "From", v: "Outside · 203.0.113.10" },
      { k: "Wants", v: SERVICE_LABELS.invoice },
      { k: "Pattern", v: "One upload every few seconds, business hours" },
    ],
    clerk: [
      { k: "Who", v: "The accounts clerk's own PC" },
      { k: "From", v: "Inside · Office Floor · 10.20.0.31" },
      { k: "Wants", v: SERVICE_LABELS.ledger },
      { k: "Pattern", v: "Signed in with a second factor at 08:41" },
    ],
    outsider: [
      { k: "Who", v: "On no approved list" },
      { k: "From", v: `Outside · ${variant.outsiderAddress}` },
      { k: "Wants", v: variant.adminLabel },
      { k: "Pattern", v: "Repeated sign-ins, a different username each time" },
    ],
    kiosk: [
      { k: "Who", v: "Front desk visitor screen, no task in Finance" },
      { k: "From", v: "Inside · Office Floor · 10.20.0.77" },
      { k: "Wants", v: serviceLabel(variant.kioskService, variant) },
      { k: "Pattern", v: "Probing since 02:14, after an unknown USB device" },
    ],
  };
}

const UNLOCKS: Record<ActionKind, string> = {
  inspect: "Inspect",
  rule: "Gateway rule",
  segment: "Segment",
  route: "Backup route",
};
export const ACTION_LABELS = UNLOCKS;

export function buildRounds(variant: Variant): RoundDef[] {
  void variant;
  return [
    {
      id: "scope",
      title: "Scope the rule",
      objective: "Stop the access the policy forbids at the Gateway, and keep approved invoices arriving.",
      situation: "Two outside sources are sending requests to Finance. The Gateway still has a legacy rule that allows everything.",
      apGrant: 90,
      counts: { supplier: 5, outsider: 5 },
      spacing: 14,
      actions: ["inspect", "rule"],
      focus: "rule",
      candidates: [],
      beacon: { node: "gateway", label: "Legacy rule allows everything" },
      reference: "One narrow rule at the Gateway: DENY the unrecognized host (or any source) on the admin console. Northwind's invoices keep matching the allow rule.",
    },
    {
      id: "segment",
      title: "Segment",
      objective: "Keep the kiosk out of Finance without stopping the clerk or the supplier.",
      situation: "Overnight, the front desk kiosk on the office floor started sending requests to Finance. Northwind and the Finance clerk are working as usual.",
      apGrant: 110,
      counts: { supplier: 4, clerk: 4, kiosk: 5 },
      spacing: 12,
      actions: ["inspect", "rule", "segment"],
      focus: "segment",
      candidates: [],
      beacon: { node: "finance", label: "Reachable from the whole office floor" },
      unlockNote: "Segment unlocked. A segment draws a boundary inside the network. Nothing crosses it unless you put it on the crossing list.",
      checkpoint: "gateway-reason",
      reference: "A segment around Finance only, with Northwind Supply and the Finance clerk PC on the crossing list. The kiosk stays outside the boundary and is stopped at the gate.",
    },
    {
      id: "recover",
      title: "Recover safely",
      objective: "Bring Finance back online without opening a way around your segment.",
      situation: "The Core–Finance link has failed. Nothing can reach Finance until another route carries the traffic. The kiosk is still trying.",
      apGrant: 80,
      counts: { supplier: 4, clerk: 4, kiosk: 4 },
      spacing: 12,
      actions: ["inspect", "rule", "segment", "route"],
      focus: "route",
      failLink: "core-finance",
      candidates: [
        {
          id: "relay",
          label: "Core → Backup Relay → Finance",
          description: "Runs from the Core Switch through the Backup Relay and enters Finance at a segment gate.",
          cost: 60,
          links: [
            { a: "core", b: "backup" },
            { a: "backup", b: "finance" },
          ],
        },
        {
          id: "patch",
          label: "Office Floor → Finance patch cable",
          description: "A cable from the office floor plugged straight into the Finance rack. Cheaper and quicker to fit.",
          cost: 40,
          links: [{ a: "office", b: "finance", ungated: true }],
        },
      ],
      beacon: { link: "core-finance", label: "Link failed: Finance is cut off" },
      unlockNote: "Backup route unlocked. Two routes are possible. Hover or focus an option to preview it on the board.",
      checkpoint: "segment-purpose",
      reference: "The route through the Backup Relay. It enters Finance at a segment gate, so the crossing list still applies. The patch cable enters Finance without passing a gate.",
    },
  ];
}

// The cheapest good plan: inspect each new source (2 + 2), one Gateway rule, one segment, the relay route.
export const IDEAL_SPEND = 4 * COSTS.inspect + COSTS.rule + COSTS.segment + 60;

export type CheckpointDef = Readonly<{
  id: string;
  prompt: string;
  options: readonly Readonly<{ id: string; text: string; correct: boolean; feedback: string }>[];
}>;

export const CHECKPOINTS: Record<string, CheckpointDef> = {
  "gateway-reason": {
    id: "gateway-reason",
    prompt: "Why couldn't a Gateway rule stop the kiosk?",
    options: [
      {
        id: "inside",
        text: "The kiosk's traffic starts inside the network and never crosses the Gateway.",
        correct: true,
        feedback: "Right. A control only acts on traffic that passes through it. The Gateway sits between outside and inside, and the kiosk was already inside.",
      },
      {
        id: "weak-rule",
        text: "The rule wasn't strict enough. A DENY for every source would have worked.",
        correct: false,
        feedback: "Even DENY Any at the Gateway never sees the kiosk: its requests go from the office floor through the Core Switch to Finance. It would only stop the supplier.",
      },
      {
        id: "trusted",
        text: "Devices on the office floor are trusted, so rules don't apply to them.",
        correct: false,
        feedback: "Nothing made the kiosk trusted. It simply had an open path. Being inside is a location, not permission.",
      },
    ],
  },
  "segment-purpose": {
    id: "segment-purpose",
    prompt: "What is a segment for?",
    options: [
      {
        id: "limit",
        text: "Limiting what a device inside the network can reach, so only what is needed crosses the boundary.",
        correct: true,
        feedback: "Yes. When one device inside is compromised, the boundary keeps it away from everything it has no reason to reach.",
      },
      {
        id: "faster",
        text: "Making traffic to Finance faster by giving it its own path.",
        correct: false,
        feedback: "A segment is a control, not a shortcut. The quicker cable in round 3 is exactly what went around it.",
      },
      {
        id: "replace",
        text: "Replacing the Gateway, so outside traffic is checked only once.",
        correct: false,
        feedback: "The two do different jobs. The Gateway checks what enters from outside; the segment checks what crosses to Finance from anywhere.",
      },
      {
        id: "trust",
        text: "Marking the traffic inside it as trusted.",
        correct: false,
        feedback: "A segment doesn't make anything trustworthy. It decides what may cross its edge, and whatever shares the inside with Finance is not checked at all.",
      },
    ],
  },
};

// ---------- geometry (pure) ----------
export type Pt = { x: number; y: number };

// Polyline (tile-centre coords) for a link travelled from `a` to `b`.
export function linkPolyline(a: NodeId, b: NodeId): Pt[] {
  const centre = (gx: number, gy: number) => ({ x: gx + 0.5, y: gy + 0.5 });
  const forward = LINK_WAYPOINTS[`${a}-${b}`];
  const backward = LINK_WAYPOINTS[`${b}-${a}`];
  const mids = forward ?? (backward ? [...backward].reverse() : []);
  return [centre(NODE_BY_ID[a].gx, NODE_BY_ID[a].gy), ...mids.map(([x, y]) => centre(x, y)), centre(NODE_BY_ID[b].gx, NODE_BY_ID[b].gy)];
}

export function polylineLength(points: readonly Pt[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

export function pointAlong(points: readonly Pt[], t: number): Pt {
  const total = polylineLength(points);
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < points.length; i += 1) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (remaining <= seg || i === points.length - 1) {
      const f = seg ? remaining / seg : 0;
      return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * f, y: points[i - 1].y + (points[i].y - points[i - 1].y) * f };
    }
    remaining -= seg;
  }
  return points[points.length - 1];
}

function segmentHit(p: Pt, q: Pt, r: Pt, s: Pt): number | null {
  const d1x = q.x - p.x;
  const d1y = q.y - p.y;
  const d2x = s.x - r.x;
  const d2y = s.y - r.y;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < 1e-9) return null;
  const t = ((r.x - p.x) * d2y - (r.y - p.y) * d2x) / cross;
  const u = ((r.x - p.x) * d1y - (r.y - p.y) * d1x) / cross;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

// Where the link from `a` to `b` crosses a boundary's fence: the point, and how far along the
// link it is (0..1). The gate sits there, and a request is checked when it gets there.
export function fenceCrossing(boundary: BoundaryId, a: NodeId, b: NodeId): (Pt & { t: number }) | null {
  const outline = BOUNDARIES[boundary].outline.map(([x, y]) => ({ x, y }));
  const line = linkPolyline(a, b);
  const total = polylineLength(line);
  let travelled = 0;
  for (let i = 1; i < line.length; i += 1) {
    const length = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
    let best: number | null = null;
    for (let k = 0; k < outline.length; k += 1) {
      const hit = segmentHit(line[i - 1], line[i], outline[k], outline[(k + 1) % outline.length]);
      if (hit !== null && (best === null || hit < best)) best = hit;
    }
    if (best !== null) {
      const x = line[i - 1].x + (line[i].x - line[i - 1].x) * best;
      const y = line[i - 1].y + (line[i].y - line[i - 1].y) * best;
      return { x, y, t: total ? (travelled + length * best) / total : 0 };
    }
    travelled += length;
  }
  return null;
}
