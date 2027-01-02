/**
 * Connected open-world road network (Phase 3).
 *
 * Coordinates are world meters: `x` is east and `s` is north. The renderer maps world
 * `(x, s)` to Three.js `(x, y, -s)` so that world +s points down render -Z, the same
 * forward axis the vehicle models use. Roads use quadratic Bezier curves with an optional
 * control point, per-edge elevation layers and a sampled polyline used by rendering,
 * physics road bounds, traffic, police navigation and tests.
 */

export type RoadClass =
  | 'market'
  | 'street'
  | 'arterial'
  | 'highway'
  | 'country'
  | 'mountain'
  | 'dirt'
  | 'service'
  | 'ramp';

export type RoadLayer = 'ground' | 'elevated' | 'ramp' | 'dirt';
export type RoadCondition = 'normal' | 'broken' | 'construction';

export interface RoadNodeInput {
  id: string;
  x: number;
  s: number;
  y?: number;
  region: string;
  name?: string;
  junction?: boolean;
}

export interface RoadEdgeInput {
  id: string;
  from: string;
  to: string;
  cls: RoadClass;
  width?: number;
  lanes?: number;
  /** Design speed in m/s. */
  speed?: number;
  /** Quadratic Bezier control point in world meters. */
  curve?: { x: number; s: number };
  layer?: RoadLayer;
  name?: string;
  condition?: RoadCondition;
  /** Side of the road closed by construction, relative to the from -> to direction. */
  constructionSide?: -1 | 1;
  divider?: boolean;
  /** Traffic ignores dirt tracks and unfinished lanes. */
  noTraffic?: boolean;
  /** Kerb/pavement width override in meters (0 disables the pavement). */
  sidewalk?: number;
}

export interface RoadNode {
  id: string;
  x: number;
  s: number;
  y: number;
  region: string;
  name?: string;
  junction: boolean;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  cls: RoadClass;
  width: number;
  lanes: number;
  speed: number;
  curve?: { x: number; s: number };
  layer: RoadLayer;
  name?: string;
  condition: RoadCondition;
  constructionSide?: -1 | 1;
  divider: boolean;
  noTraffic: boolean;
  sidewalk: number;
}

export interface RoadSample {
  x: number;
  s: number;
  y: number;
  heading: number;
  /** Distance along the edge polyline at this sample, in meters. */
  d: number;
}

export interface SampledEdge {
  edge: RoadEdge;
  samples: RoadSample[];
  length: number;
}

export interface RoadHit {
  found: boolean;
  edge: RoadEdge | null;
  edgeIndex: number;
  /** Signed lateral offset from the centerline: positive to the right of travel. */
  lateral: number;
  /** Distance along the edge, in meters from its `from` node. */
  d: number;
  x: number;
  s: number;
  y: number;
  heading: number;
  nx: number;
  ns: number;
  width: number;
  /** 0..1 confidence value: lower means the nearest sample is farther away. */
  distance: number;
}

export interface RouteLeg {
  edge: string;
  fromD: number;
  toD: number;
}

export interface Route {
  legs: RouteLeg[];
  length: number;
}

export interface RoutePoint {
  x: number;
  s: number;
  y: number;
  heading: number;
  edge: string | null;
  width: number;
}

export interface EdgeQueryOptions {
  /** Skip edges that traffic must not use. */
  trafficOnly?: boolean;
  /** Skip dirt tracks and mountain tracks. */
  pavedOnly?: boolean;
}

const CLASS_DEFAULTS: Record<RoadClass, { width: number; lanes: number; speed: number; sidewalk: number }> = {
  market: { width: 8.6, lanes: 2, speed: 9, sidewalk: 2.4 },
  street: { width: 10.5, lanes: 2, speed: 12, sidewalk: 3.0 },
  arterial: { width: 13.5, lanes: 4, speed: 17, sidewalk: 3.6 },
  highway: { width: 15.5, lanes: 4, speed: 26, sidewalk: 0 },
  country: { width: 9.0, lanes: 2, speed: 15, sidewalk: 0.8 },
  mountain: { width: 9.5, lanes: 2, speed: 14, sidewalk: 0 },
  dirt: { width: 6.0, lanes: 1, speed: 11, sidewalk: 0 },
  service: { width: 6.5, lanes: 2, speed: 11, sidewalk: 0 },
  ramp: { width: 11.0, lanes: 2, speed: 16, sidewalk: 0 },
};

/** Cost multiplier per road class for route finding (lower is preferred). */
const CLASS_ROUTE_COST: Record<RoadClass, number> = {
  market: 1.05,
  street: 1.0,
  arterial: 0.92,
  highway: 0.85,
  country: 1.15,
  mountain: 1.35,
  dirt: 1.9,
  service: 1.3,
  ramp: 1.0,
};

const SAMPLE_STEP = 6;
const GRID_CELL = 80;

export function roadClassDefaults(cls: RoadClass): { width: number; lanes: number; speed: number; sidewalk: number } {
  return CLASS_DEFAULTS[cls];
}

export function defaultY(value: number | undefined): number {
  return Number.isFinite(value) ? (value as number) : 0;
}

function bezierPoint(
  x0: number,
  s0: number,
  cx: number,
  cs: number,
  x1: number,
  s1: number,
  t: number,
): { x: number; s: number; dx: number; ds: number } {
  const u = 1 - t;
  const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
  const s = u * u * s0 + 2 * u * t * cs + t * t * s1;
  const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx);
  const ds = 2 * u * (cs - s0) + 2 * t * (s1 - cs);
  return { x, s, dx, ds };
}

function sampleEdge(edge: RoadEdge, from: RoadNode, to: RoadNode): SampledEdge {
  const x0 = from.x;
  const s0 = from.s;
  const x1 = to.x;
  const s1 = to.s;
  const cx = edge.curve?.x ?? x0;
  const cs = edge.curve?.s ?? s0;
  const y0 = from.y;
  const y1 = to.y;
  // Approximate control polygon length gives a stable sample count for curved roads.
  let approx = Math.hypot(x1 - x0, s1 - s0);
  if (edge.curve) {
    approx = Math.hypot(cx - x0, cs - s0) + Math.hypot(x1 - cx, s1 - cs);
  }
  const count = Math.max(2, Math.ceil(approx / SAMPLE_STEP));
  const samples: RoadSample[] = [];
  let length = 0;
  let prevX = x0;
  let prevS = s0;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const p = bezierPoint(x0, s0, cx, cs, x1, s1, t);
    const heading = Math.atan2(p.dx, p.ds);
    if (i > 0) length += Math.hypot(p.x - prevX, p.s - prevS);
    samples.push({
      x: p.x,
      s: p.s,
      y: y0 + (y1 - y0) * t,
      heading: Number.isFinite(heading) ? heading : 0,
      d: length,
    });
    prevX = p.x;
    prevS = p.s;
  }
  return { edge, samples, length };
}

function cellKey(gx: number, gs: number): string {
  return `${gx},${gs}`;
}

interface GridEntry {
  edgeIndex: number;
  sampleIndex: number;
}

interface AdjacentEdge {
  edge: string;
  other: string;
  /** +1 when travelling from the queried node toward the edge's `to` node. */
  dir: 1 | -1;
}

/**
 * Immutable connected road network. Built once from layout data; all queries are pure
 * and allocation-free on the hot path (reuse a RoadHit with `nearest`).
 */
export class RoadNetwork {
  readonly nodes = new Map<string, RoadNode>();
  readonly edges = new Map<string, RoadEdge>();
  readonly edgeList: RoadEdge[] = [];
  readonly sampled: SampledEdge[] = [];
  private readonly adjacency = new Map<string, AdjacentEdge[]>();
  private readonly nodeList: RoadNode[] = [];
  private readonly grid = new Map<string, GridEntry[]>();
  private readonly edgeIndex = new Map<string, number>();
  private readonly hitScratch: RoutePoint = { x: 0, s: 0, y: 0, heading: 0, edge: null, width: 0 };

  constructor(nodeInputs: readonly RoadNodeInput[], edgeInputs: readonly RoadEdgeInput[]) {
    for (const n of nodeInputs) {
      if (this.nodes.has(n.id)) throw new Error(`Duplicate road node id: ${n.id}`);
      const node: RoadNode = {
        id: n.id,
        x: n.x,
        s: n.s,
        y: defaultY(n.y),
        region: n.region,
        name: n.name,
        junction: n.junction === true,
      };
      this.nodes.set(node.id, node);
      this.nodeList.push(node);
      this.adjacency.set(node.id, []);
    }
    for (const input of edgeInputs) {
      if (this.edges.has(input.id)) throw new Error(`Duplicate road edge id: ${input.id}`);
      const from = this.nodes.get(input.from);
      const to = this.nodes.get(input.to);
      if (!from || !to) {
        throw new Error(`Road edge ${input.id} references a missing node`);
      }
      const defaults = CLASS_DEFAULTS[input.cls];
      const edge: RoadEdge = {
        id: input.id,
        from: input.from,
        to: input.to,
        cls: input.cls,
        width: input.width ?? defaults.width,
        lanes: input.lanes ?? defaults.lanes,
        speed: input.speed ?? defaults.speed,
        curve: input.curve,
        layer: input.layer ?? (input.cls === 'dirt' ? 'dirt' : 'ground'),
        name: input.name,
        condition: input.condition ?? 'normal',
        constructionSide: input.constructionSide,
        divider: input.divider === true,
        noTraffic: input.noTraffic === true || input.cls === 'dirt',
        sidewalk: input.sidewalk ?? defaults.sidewalk,
      };
      if (edge.lanes < 1) edge.lanes = 1;
      if (!Number.isFinite(edge.width) || edge.width <= 0) edge.width = defaults.width;
      if (!Number.isFinite(edge.speed) || edge.speed <= 0) edge.speed = defaults.speed;
      this.edges.set(edge.id, edge);
      const index = this.edgeList.length;
      this.edgeIndex.set(edge.id, index);
      this.edgeList.push(edge);
      const sampled = sampleEdge(edge, from, to);
      // Snap the exact endpoint coords to the nodes so junctions never show a gap.
      const first = sampled.samples[0];
      const last = sampled.samples[sampled.samples.length - 1];
      first.x = from.x;
      first.s = from.s;
      last.x = to.x;
      last.s = to.s;
      this.sampled.push(sampled);
      this.adjacency.get(from.id)!.push({ edge: edge.id, other: to.id, dir: 1 });
      this.adjacency.get(to.id)!.push({ edge: edge.id, other: from.id, dir: -1 });
      for (let si = 0; si < sampled.samples.length; si++) {
        const smp = sampled.samples[si];
        const key = cellKey(Math.floor(smp.x / GRID_CELL), Math.floor(smp.s / GRID_CELL));
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push({ edgeIndex: index, sampleIndex: si });
      }
    }
  }

  getNode(id: string): RoadNode | undefined {
    return this.nodes.get(id);
  }

  getEdge(id: string): RoadEdge | undefined {
    return this.edges.get(id);
  }

  getSample(edgeId: string): SampledEdge | undefined {
    const index = this.edgeIndex.get(edgeId);
    return index === undefined ? undefined : this.sampled[index];
  }

  edgeLength(edgeId: string): number {
    return this.getSample(edgeId)?.length ?? 0;
  }

  neighbors(nodeId: string): readonly AdjacentEdge[] {
    return this.adjacency.get(nodeId) ?? EMPTY_ADJACENCY;
  }

  allNodes(): readonly RoadNode[] {
    return this.nodeList;
  }

  /** Writes the point and tangent at distance `d` along one edge into `out`. */
  pointAt(edgeId: string, d: number, out: RoutePoint = this.hitScratch): RoutePoint {
    const index = this.edgeIndex.get(edgeId);
    if (index === undefined) {
      out.x = 0;
      out.s = 0;
      out.y = 0;
      out.heading = 0;
      out.edge = null;
      out.width = 0;
      return out;
    }
    const sampled = this.sampled[index];
    const samples = sampled.samples;
    const target = Math.min(sampled.length, Math.max(0, Number.isFinite(d) ? d : 0));
    let lo = 0;
    let hi = samples.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].d <= target) lo = mid;
      else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const span = b.d - a.d;
    const t = span > 1e-6 ? (target - a.d) / span : 0;
    out.x = a.x + (b.x - a.x) * t;
    out.s = a.s + (b.s - a.s) * t;
    out.y = a.y + (b.y - a.y) * t;
    // Average the two tangents around the sample point for smooth headings.
    const h1 = a.heading;
    const h2 = b.heading;
    const diff = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1));
    out.heading = h1 + diff * t;
    out.edge = sampled.edge.id;
    out.width = sampled.edge.width;
    return out;
  }

  /**
   * Finds the nearest road centerline to `(x, s)` while accounting for the current
   * height (`yNow`) so an elevated flyover and the ground road below stay separate.
   * Writes into `out` when given, otherwise into a shared scratch object for the caller
   * to read immediately.
   */
  nearest(x: number, s: number, yNow: number, out: RoadHit = createRoadHit()): RoadHit {
    out.found = false;
    out.edge = null;
    out.edgeIndex = -1;
    out.lateral = 0;
    out.d = 0;
    out.x = x;
    out.s = s;
    out.y = yNow;
    out.heading = 0;
    out.nx = 1;
    out.ns = 0;
    out.width = 0;
    out.distance = Infinity;
    const gx = Math.floor(x / GRID_CELL);
    const gs = Math.floor(s / GRID_CELL);
    let bestScore = Infinity;
    let bestEdge = -1;
    let bestD = 0;
    let bestLateral = 0;
    let bestHeading = 0;
    let bestX = x;
    let bestS = s;
    let bestY = yNow;
    let bestWidth = 0;
    let found = false;

    const considerCell = (cx: number, cs: number): void => {
      const bucket = this.grid.get(cellKey(cx, cs));
      if (!bucket) return;
      for (const entry of bucket) {
        const sampled = this.sampled[entry.edgeIndex];
        const smp = sampled.samples[entry.sampleIndex];
        if (!Number.isFinite(smp.x) || !Number.isFinite(smp.s)) continue;
        const dx = x - smp.x;
        const ds = s - smp.s;
        const sin = Math.sin(smp.heading);
        const cos = Math.cos(smp.heading);
        const along = dx * sin + ds * cos;
        const d = Math.min(sampled.length, Math.max(0, smp.d + along));
        // Cheap rejection before the exact projection.
        const rough = Math.hypot(dx, ds);
        if (rough > bestScore + 24) continue;
        this.pointAt(sampled.edge.id, d, this.hitScratch);
        const nx = Math.cos(this.hitScratch.heading);
        const ns = -Math.sin(this.hitScratch.heading);
        const lateral = (x - this.hitScratch.x) * nx + (s - this.hitScratch.s) * ns;
        const layerGap = Math.abs(this.hitScratch.y - yNow);
        const score = Math.hypot(x - this.hitScratch.x, s - this.hitScratch.s) + layerGap * 5;
        if (score < bestScore) {
          bestScore = score;
          bestEdge = entry.edgeIndex;
          bestD = d;
          bestLateral = lateral;
          bestHeading = this.hitScratch.heading;
          bestX = this.hitScratch.x;
          bestS = this.hitScratch.s;
          bestY = this.hitScratch.y;
          bestWidth = sampled.edge.width;
          found = true;
        }
      }
    };

    for (let radius = 1; radius <= 3 && !found; radius++) {
      for (let ix = -radius; ix <= radius; ix++) {
        for (let is = -radius; is <= radius; is++) {
          if (radius > 1 && Math.abs(ix) !== radius && Math.abs(is) !== radius) continue;
          considerCell(gx + ix, gs + is);
        }
      }
    }
    if (found) {
      out.found = true;
      out.edge = this.edgeList[bestEdge];
      out.edgeIndex = bestEdge;
      out.lateral = bestLateral;
      out.d = bestD;
      out.x = bestX;
      out.s = bestS;
      out.y = bestY;
      out.heading = bestHeading;
      out.nx = Math.cos(bestHeading);
      out.ns = -Math.sin(bestHeading);
      out.width = bestWidth;
      out.distance = Math.hypot(x - bestX, s - bestS);
    }
    return out;
  }

  /** Returns the node within `radius` meters of a point, or null. */
  nearestNode(x: number, s: number, radius = 30): RoadNode | null {
    let best: RoadNode | null = null;
    let bestDist = radius;
    for (const node of this.nodeList) {
      const d = Math.hypot(node.x - x, node.s - s);
      if (d <= bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  /**
   * Shortest travel-time route between two world points. Each leg stores the geometric
   * distance range travelled along its edge, so reverse traversal is explicit and one
   * route can describe U-turns, flyover ramps and ground crossings without ambiguity.
   */
  findRoute(
    fromX: number,
    fromS: number,
    fromY: number,
    toX: number,
    toS: number,
    toY: number,
  ): Route {
    const fromHit = this.nearest(fromX, fromS, fromY, createRoadHit());
    const toHit = this.nearest(toX, toS, toY, createRoadHit());
    if (!fromHit.found || !toHit.found || !fromHit.edge || !toHit.edge) {
      return { legs: [], length: 0 };
    }
    const edgeF = fromHit.edge;
    const edgeT = toHit.edge;
    if (edgeF.id === edgeT.id) {
      return {
        legs: [{ edge: edgeF.id, fromD: fromHit.d, toD: toHit.d }],
        length: Math.abs(toHit.d - fromHit.d),
      };
    }

    const startFrom: { node: string; cost: number; leg: RouteLeg } = {
      node: edgeF.from,
      cost: fromHit.d,
      leg: { edge: edgeF.id, fromD: fromHit.d, toD: 0 },
    };
    const startTo: { node: string; cost: number; leg: RouteLeg } = {
      node: edgeF.to,
      cost: this.edgeLength(edgeF.id) - fromHit.d,
      leg: { edge: edgeF.id, fromD: fromHit.d, toD: this.edgeLength(edgeF.id) },
    };
    const endFrom: { node: string; cost: number; leg: RouteLeg } = {
      node: edgeT.from,
      cost: toHit.d,
      leg: { edge: edgeT.id, fromD: 0, toD: toHit.d },
    };
    const endTo: { node: string; cost: number; leg: RouteLeg } = {
      node: edgeT.to,
      cost: this.edgeLength(edgeT.id) - toHit.d,
      leg: { edge: edgeT.id, fromD: this.edgeLength(edgeT.id), toD: toHit.d },
    };

    // Dijkstra over nodes with the two start endpoints as initial sources.
    const dist = new Map<string, number>();
    const prev = new Map<string, { node: string; edge: string; fromNode: string }>();
    const visited = new Set<string>();
    const sources: Array<{ node: string; cost: number }> = [startFrom, startTo];
    for (const src of sources) {
      const existing = dist.get(src.node);
      if (existing === undefined || src.cost < existing) dist.set(src.node, src.cost);
    }
    for (;;) {
      let current: string | null = null;
      let currentCost = Infinity;
      for (const [node, cost] of dist) {
        if (visited.has(node)) continue;
        if (cost < currentCost) {
          currentCost = cost;
          current = node;
        }
      }
      if (current === null) break;
      visited.add(current);
      for (const adj of this.neighbors(current)) {
        const edge = this.edges.get(adj.edge);
        if (!edge) continue;
        const len = this.edgeLength(edge.id);
        const weight = (len * CLASS_ROUTE_COST[edge.cls]) / Math.max(1, edge.speed);
        const nextCost = currentCost + weight;
        const known = dist.get(adj.other);
        if (known === undefined || nextCost < known) {
          dist.set(adj.other, nextCost);
          prev.set(adj.other, { node: current, edge: edge.id, fromNode: current });
        }
      }
    }

    const candidates: Array<{
      end: { node: string; cost: number; leg: RouteLeg };
      cost: number;
    }> = [];
    for (const end of [endFrom, endTo]) {
      const d = dist.get(end.node);
      if (d !== undefined) candidates.push({ end, cost: d + end.cost });
    }
    if (candidates.length === 0) return { legs: [], length: 0 };
    candidates.sort((a, b) => a.cost - b.cost);
    const chosen = candidates[0];
    const endNode = chosen.end.node;

    // Reconstruct the node path back to whichever source started the chain.
    const nodePath: string[] = [endNode];
    let cursor = endNode;
    while (prev.has(cursor)) {
      cursor = prev.get(cursor)!.node;
      nodePath.push(cursor);
    }
    nodePath.reverse();
    const firstNode = nodePath[0];

    const legs: RouteLeg[] = [];
    let firstLeg: RouteLeg;
    if (firstNode === startFrom.node && startFrom.cost <= startTo.cost + 1e-6) {
      firstLeg = startFrom.leg;
    } else if (firstNode === startTo.node) {
      firstLeg = startTo.leg;
    } else {
      firstLeg = startFrom.leg;
    }
    if (Math.abs(firstLeg.toD - firstLeg.fromD) > 0.01) legs.push(firstLeg);
    for (let i = 1; i < nodePath.length; i++) {
      const a = nodePath[i - 1];
      const b = nodePath[i];
      const link = prev.get(b);
      if (!link || link.node !== a) continue;
      const edge = this.edges.get(link.edge);
      if (!edge) continue;
      const len = this.edgeLength(edge.id);
      const forward = edge.from === a;
      legs.push({
        edge: edge.id,
        fromD: forward ? 0 : len,
        toD: forward ? len : 0,
      });
    }
    if (Math.abs(chosen.end.leg.toD - chosen.end.leg.fromD) > 0.01) {
      const last = legs[legs.length - 1];
      if (last && last.edge === chosen.end.leg.edge) {
        last.toD = chosen.end.leg.toD;
      } else {
        legs.push(chosen.end.leg);
      }
    }
    let length = 0;
    for (const leg of legs) length += Math.abs(leg.toD - leg.fromD);
    return { legs, length };
  }

  /** Writes the world point at `travelled` meters along a route into `out`. */
  routePoint(route: Route, travelled: number, out: RoutePoint): RoutePoint {
    if (route.legs.length === 0) {
      out.x = 0;
      out.s = 0;
      out.y = 0;
      out.heading = 0;
      out.edge = null;
      out.width = 0;
      return out;
    }
    let remaining = Math.max(0, travelled);
    for (const leg of route.legs) {
      const len = Math.abs(leg.toD - leg.fromD);
      if (remaining <= len || leg === route.legs[route.legs.length - 1]) {
        const t = len > 1e-6 ? Math.min(1, remaining / len) : 1;
        const d = leg.fromD + (leg.toD - leg.fromD) * t;
        this.pointAt(leg.edge, d, out);
        if (leg.toD < leg.fromD) out.heading = out.heading + Math.PI;
        return out;
      }
      remaining -= len;
    }
    return out;
  }

  /** Returns all nodes in one connected component (ignoring elevation details). */
  connectedComponents(): string[][] {
    const seen = new Set<string>();
    const components: string[][] = [];
    for (const node of this.nodeList) {
      if (seen.has(node.id)) continue;
      const stack = [node.id];
      const component: string[] = [];
      seen.add(node.id);
      while (stack.length > 0) {
        const id = stack.pop()!;
        component.push(id);
        for (const adj of this.neighbors(id)) {
          if (!seen.has(adj.other)) {
            seen.add(adj.other);
            stack.push(adj.other);
          }
        }
      }
      components.push(component);
    }
    return components;
  }

  /** True when every node is reachable from every other node. */
  isConnected(): boolean {
    return this.connectedComponents().length <= 1;
  }

  /** Lists edges whose centerlines cross in plan without sharing a node or a layer. */
  reportCrossings(): Array<{
    a: string;
    b: string;
    x: number;
    s: number;
    yA: number;
    yB: number;
    separated: boolean;
  }> {
    const results: Array<{ a: string; b: string; x: number; s: number; yA: number; yB: number; separated: boolean }> = [];
    for (let i = 0; i < this.sampled.length; i++) {
      const sa = this.sampled[i];
      for (let j = i + 1; j < this.sampled.length; j++) {
        const sb = this.sampled[j];
        if (sa.edge.from === sb.edge.from || sa.edge.from === sb.edge.to || sa.edge.to === sb.edge.from || sa.edge.to === sb.edge.to) {
          continue;
        }
        for (let a = 0; a < sa.samples.length - 1; a++) {
          const p0 = sa.samples[a];
          const p1 = sa.samples[a + 1];
          for (let b = 0; b < sb.samples.length - 1; b++) {
            const q0 = sb.samples[b];
            const q1 = sb.samples[b + 1];
            const hit = segmentIntersection(p0.x, p0.s, p1.x, p1.s, q0.x, q0.s, q1.x, q1.s);
            if (!hit) continue;
            const yA = p0.y + (p1.y - p0.y) * hit.t;
            const yB = q0.y + (q1.y - q0.y) * hit.u;
            results.push({
              a: sa.edge.id,
              b: sb.edge.id,
              x: hit.x,
              s: hit.s,
              yA,
              yB,
              separated: Math.abs(yA - yB) >= 2,
            });
          }
        }
      }
    }
    return results;
  }

  /** Validation errors: invalid references, non-finite values, zero-length edges. */
  validate(): string[] {
    const errors: string[] = [];
    for (const edge of this.edgeList) {
      if (!this.nodes.has(edge.from)) errors.push(`${edge.id}: missing from node ${edge.from}`);
      if (!this.nodes.has(edge.to)) errors.push(`${edge.id}: missing to node ${edge.to}`);
      if (!(edge.width > 0) || !Number.isFinite(edge.width)) errors.push(`${edge.id}: invalid width`);
      if (!(edge.speed > 0) || !Number.isFinite(edge.speed)) errors.push(`${edge.id}: invalid speed`);
      if (!Number.isFinite(edge.lanes) || edge.lanes < 1) errors.push(`${edge.id}: invalid lanes`);
      const sampled = this.getSample(edge.id);
      if (!sampled || !(sampled.length > 0.5)) {
        errors.push(`${edge.id}: zero length`);
        continue;
      }
      for (const smp of sampled.samples) {
        if (
          !Number.isFinite(smp.x) ||
          !Number.isFinite(smp.s) ||
          !Number.isFinite(smp.y) ||
          !Number.isFinite(smp.heading)
        ) {
          errors.push(`${edge.id}: non-finite geometry`);
          break;
        }
      }
      if (edge.curve && (!Number.isFinite(edge.curve.x) || !Number.isFinite(edge.curve.s))) {
        errors.push(`${edge.id}: non-finite curve control`);
      }
    }
    for (const node of this.nodeList) {
      if (!Number.isFinite(node.x) || !Number.isFinite(node.s) || !Number.isFinite(node.y)) {
        errors.push(`${node.id}: non-finite node`);
      }
    }
    return errors;
  }

  /**
   * Checks that no two edges cross in plan at nearly the same elevation unless they share
   * a node. Elevated flyovers over ground roads are the intended separated crossings.
   */
  validateLayerSeparation(): string[] {
    const errors: string[] = [];
    for (const crossing of this.reportCrossings()) {
      if (!crossing.separated) {
        errors.push(
          `at-grade crossing without junction: ${crossing.a} x ${crossing.b} near (${crossing.x.toFixed(1)}, ${crossing.s.toFixed(1)})`,
        );
      }
    }
    return errors;
  }

  /** Picks a random edge that traffic may use, optionally limited to a center point and radius. */
  pickTrafficEdge(
    rng: { next(): number },
    x: number,
    s: number,
    minRadius: number,
    maxRadius: number,
    options: EdgeQueryOptions = {},
  ): RoadEdge | null {
    for (let attempt = 0; attempt < 24; attempt++) {
      const edge = this.edgeList[Math.floor(rng.next() * this.edgeList.length)];
      if (!edge || edge.noTraffic || edge.condition === 'construction') continue;
      if (options.pavedOnly && (edge.cls === 'dirt' || edge.cls === 'country')) continue;
      if (options.trafficOnly && edge.layer === 'ramp' && edge.cls !== 'ramp') continue;
      const sampled = this.getSample(edge.id);
      if (!sampled || sampled.length < 30) continue;
      const mid = sampled.samples[sampled.samples.length >> 1];
      const dist = Math.hypot(mid.x - x, mid.s - s);
      if (dist < minRadius || dist > maxRadius) continue;
      return edge;
    }
    return null;
  }
}

const EMPTY_ADJACENCY: readonly AdjacentEdge[] = [];

export function createRoadHit(): RoadHit {
  return {
    found: false,
    edge: null,
    edgeIndex: -1,
    lateral: 0,
    d: 0,
    x: 0,
    s: 0,
    y: 0,
    heading: 0,
    nx: 1,
    ns: 0,
    width: 0,
    distance: Infinity,
  };
}

export function createRoutePoint(): RoutePoint {
  return { x: 0, s: 0, y: 0, heading: 0, edge: null, width: 0 };
}

function segmentIntersection(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): { x: number; s: number; t: number; u: number } | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / denom;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  // Ignore endpoint touches; those are junctions or vertex contacts.
  if (t < 1e-4 || t > 1 - 1e-4 || u < 1e-4 || u > 1 - 1e-4) return null;
  return { x: ax + rX * t, s: ay + rY * t, t, u };
}

/** Network-level validation: structural errors plus at-grade layer conflicts. */
export function validateRoadNetwork(network: RoadNetwork): string[] {
  return [...network.validate(), ...network.validateLayerSeparation()];
}

/** A* style helper used by tests and debug tools: returns true when a route exists. */
export function canRoute(
  network: RoadNetwork,
  from: { x: number; s: number; y?: number },
  to: { x: number; s: number; y?: number },
): boolean {
  const route = network.findRoute(from.x, from.s, from.y ?? 0, to.x, to.s, to.y ?? 0);
  return route.legs.length > 0 && Number.isFinite(route.length);
}
