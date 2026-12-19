import dagre from '@dagrejs/dagre';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ProcessMap as MapData } from '../core/analyze';
import { formatDuration } from '../core/stats';
import { END, START } from '../core/types';

export interface Highlight {
  node?: string;
  edge?: [string, string];
}

/** What colour and labels show: how many cases (frequency) or how long they wait (performance). */
export type MapMode = 'cases' | 'time';

interface Props {
  map: MapData;
  highlight: Highlight | null;
  mode?: MapMode;
  onSelectNode?: (id: string) => void;
}

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Largest zoom "fit" may use, so a tiny map does not turn into huge boxes. */
const MAX_FIT = 1.4;

const NODE_W = 190;
const NODE_H = 56;
const TERMINAL = 28;

interface Laid {
  width: number;
  height: number;
  nodes: { id: string; x: number; y: number; w: number; h: number }[];
  edges: { from: string; to: string; points: { x: number; y: number }[]; label?: { x: number; y: number } }[];
}

function layout(map: MapData, dir: 'TB' | 'LR'): Laid {
  const g = new dagre.graphlib.Graph({ multigraph: false });
  g.setGraph({ rankdir: dir, nodesep: dir === 'LR' ? 50 : 60, ranksep: dir === 'LR' ? 90 : 64, marginx: 20, marginy: 20 });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(map.nodes.map((n) => n.id));
  const hasStart = map.edges.some((e) => e.from === START);
  const hasEnd = map.edges.some((e) => e.to === END);
  if (hasStart) g.setNode(START, { width: TERMINAL, height: TERMINAL });
  if (hasEnd) g.setNode(END, { width: TERMINAL, height: TERMINAL });
  for (const id of ids) g.setNode(id, { width: NODE_W, height: NODE_H });
  for (const e of map.edges) {
    if (e.from === e.to) continue; // self-loops are drawn by hand
    g.setEdge(e.from, e.to, { width: 90, height: 18, labelpos: 'r' });
  }
  dagre.layout(g);
  const graph = g.graph();
  return {
    width: graph.width ?? 400,
    height: graph.height ?? 300,
    nodes: g.nodes().map((id) => {
      const n = g.node(id);
      return { id, x: n.x, y: n.y, w: n.width, h: n.height };
    }),
    edges: g.edges().map((e) => {
      const d = g.edge(e);
      return { from: e.v, to: e.w, points: d.points ?? [], label: d.x !== undefined && d.y !== undefined ? { x: d.x, y: d.y } : undefined };
    }),
  };
}

function path(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  if (rest.length === 0) return `M${first!.x},${first!.y}`;
  // Smooth curve through dagre's points.
  let d = `M${first!.x},${first!.y}`;
  for (let i = 0; i < rest.length; i++) {
    const p = rest[i]!;
    const prev = points[i]!;
    const mx = (prev.x + p.x) / 2;
    const my = (prev.y + p.y) / 2;
    d += i === rest.length - 1 ? ` Q${prev.x},${prev.y} ${p.x},${p.y}` : ` Q${prev.x},${prev.y} ${mx},${my}`;
  }
  return d;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Map waiting time to a colour from calm to hot. Computed as plain rgb() (not CSS color-mix)
 * so an exported SVG looks the same in any viewer. Follows the current theme's tokens.
 */
function heatScale(): (share: number) => string {
  const root = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const cold = hexToRgb(root?.getPropertyValue('--heat-cold') ?? '') ?? [238, 246, 244];
  const hot = hexToRgb(root?.getPropertyValue('--heat-hot') ?? '') ?? [245, 158, 11];
  return (share) => {
    const s = Math.max(0, Math.min(1, share));
    const c = cold.map((v, i) => Math.round(v + (hot[i]! - v) * s));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  };
}

export const ProcessMap = forwardRef<SVGSVGElement, Props>(function ProcessMap({ map, highlight, mode = 'time', onSelectNode }, ref) {
  const heat = heatScale();
  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  const maxMedian = Math.max(1, ...map.nodes.map((n) => n.time?.medianMs ?? 0));
  const maxNodeCount = Math.max(1, ...map.nodes.map((n) => n.count));
  const maxCount = Math.max(1, ...map.edges.map((e) => e.count));
  const isTerminal = (from: string, to: string) => from === START || to === END;
  const maxEdgeMedian = Math.max(1, ...map.edges.filter((e) => !isTerminal(e.from, e.to)).map((e) => e.time.medianMs));
  const edgeData = new Map(map.edges.map((e) => [`${e.from}\u001f${e.to}`, e]));
  const isHi = (from: string, to: string) => highlight?.edge?.[0] === from && highlight.edge[1] === to;

  // Zoom and pan by moving the viewBox; "fit" shows the whole map centred, never above MAX_FIT.
  const svgRef = useRef<SVGSVGElement>(null);
  useImperativeHandle(ref, () => svgRef.current!, []);
  const [width, setWidth] = useState(800);
  const laid = useMemo(() => layout(map, 'TB'), [map]);
  // The frame grows with the map (up to most of the screen), so the map is drawn big instead of
  // shrinking into a fixed box with empty space around it.
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 900;
  const height = Math.round(Math.min(Math.max(360, laid.height * Math.min(width / laid.width, MAX_FIT)), viewportH * 0.85));
  const size = { w: width, h: height };
  const [view, setView] = useState<View | null>(null);
  const fitView = useCallback((): View => {
    const k = Math.min(size.w / laid.width, size.h / laid.height, MAX_FIT);
    const w = size.w / k;
    const h = size.h / k;
    return { x: (laid.width - w) / 2, y: (laid.height - h) / 2, w, h };
  }, [size.w, size.h, laid]);
  useEffect(() => setView(null), [laid]);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry!.contentRect;
      if (r.width > 0) setWidth(r.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pos = new Map(laid.nodes.map((n) => [n.id, n]));
  const v = view ?? fitView();
  const zoom = (factor: number, cx = v.x + v.w / 2, cy = v.y + v.h / 2) => {
    const w = Math.min(Math.max(v.w / factor, 80), laid.width * 6 + 800);
    const h = (w * v.h) / v.w;
    setView({ x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w, h });
  };
  const toSvg = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: v.x + ((clientX - r.left) / r.width) * v.w, y: v.y + ((clientY - r.top) / r.height) * v.h };
  };
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  /** A drag ends with a click on whatever is under the pointer; that click must not select a step. */
  const dragged = useRef(false);

  // Wheel zoom needs a non-passive listener to keep the page from scrolling.
  const wheel = useRef<(e: WheelEvent) => void>(() => undefined);
  wheel.current = (e) => {
    e.preventDefault();
    const p = toSvg(e.clientX, e.clientY);
    zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const h = (e: WheelEvent) => wheel.current(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  return (
    <div className="map-frame" style={{ height }}>
    <svg
      ref={svgRef}
      className="map"
      viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
      data-width={laid.width}
      data-height={laid.height}
      role="img"
      aria-label="Process map"
      xmlns="http://www.w3.org/2000/svg"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        drag.current = { x: e.clientX, y: e.clientY, view: v, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        if (!d.moved) svgRef.current?.setPointerCapture(e.pointerId);
        d.moved = true;
        const r = svgRef.current!.getBoundingClientRect();
        setView({ ...d.view, x: d.view.x - (dx / r.width) * d.view.w, y: d.view.y - (dy / r.height) * d.view.h });
      }}
      onPointerUp={() => {
        dragged.current = !!drag.current?.moved;
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => setView(null)}
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--edge)" />
        </marker>
        <marker id="arrow-hi" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--accent)" />
        </marker>
      </defs>

      {laid.edges.map((e) => {
        const data = edgeData.get(`${e.from}\u001f${e.to}`);
        if (!data) return null;
        const hi = isHi(e.from, e.to);
        const terminal = isTerminal(e.from, e.to);
        const w = mode === 'cases' ? 1 + 7 * Math.sqrt(data.count / maxCount) : 1.5 + 3 * Math.sqrt(data.count / maxCount);
        // Time mode: slow transitions turn hot, so "where it gets stuck" shows on the arrows too.
        const stroke = mode === 'time' && !terminal && !hi && data.time.medianMs > 0 ? heat(Math.sqrt(data.time.medianMs / maxEdgeMedian)) : undefined;
        const mid = e.label ? { x: e.label.x - 45, y: e.label.y } : e.points[Math.floor(e.points.length / 2)];
        const label =
          mode === 'cases' || terminal || data.time.medianMs <= 0 ? String(data.count) : formatDuration(data.time.medianMs);
        return (
          <g key={`${e.from}->${e.to}`} className={hi ? 'edge hi' : 'edge'}>
            <path
              d={path(e.points)}
              data-from={e.from}
              data-to={e.to}
              fill="none"
              strokeWidth={w}
              style={stroke ? { stroke, opacity: 0.95 } : undefined}
              markerEnd={`url(#${hi ? 'arrow-hi' : 'arrow'})`}
            />
            {mid && (
              <text x={mid.x + 8} y={mid.y} className="edge-label" dominantBaseline="middle">
                {label}
                <title>
                  {data.count} cases{!terminal && data.time.medianMs > 0 ? `, median ${formatDuration(data.time.medianMs)}` : ''}
                </title>
              </text>
            )}
          </g>
        );
      })}

      {map.edges
        .filter((e) => e.from === e.to)
        .map((e) => {
          const p = pos.get(e.from);
          if (!p) return null;
          const x = p.x + p.w / 2;
          const y = p.y;
          return (
            <g key={`loop-${e.from}`} className={isHi(e.from, e.to) ? 'edge hi' : 'edge'}>
              <path d={`M${x},${y - 10} C${x + 40},${y - 30} ${x + 40},${y + 30} ${x},${y + 10}`} fill="none" strokeWidth={1.5} markerEnd="url(#arrow)" />
              <text x={x + 36} y={y} className="edge-label">{e.count}</text>
            </g>
          );
        })}

      {laid.nodes.map((n) => {
        if (n.id === START || n.id === END) {
          return (
            <g key={n.id} className="terminal">
              <circle cx={n.x} cy={n.y} r={TERMINAL / 2} />
              <title>{n.id === START ? 'Start' : 'End'}</title>
            </g>
          );
        }
        const data = byId.get(n.id)!;
        const hi = highlight?.node === n.id || highlight?.edge?.includes(n.id);
        const median = data.time?.medianMs ?? 0;
        return (
          <g
            key={n.id}
            className={hi ? 'node hi' : 'node'}
            transform={`translate(${n.x - n.w / 2},${n.y - n.h / 2})`}
            onClick={() => !dragged.current && onSelectNode?.(n.id)}
          >
            <rect width={n.w} height={n.h} rx={10} style={{ fill: heat(mode === 'cases' ? data.count / maxNodeCount : median / maxMedian) }} />
            <text x={n.w / 2} y={23} textAnchor="middle" className="node-title">
              {n.id.length > 22 ? `${n.id.slice(0, 21)}…` : n.id}
            </text>
            <text x={n.w / 2} y={42} textAnchor="middle" className="node-sub">
              {mode === 'cases' ? `${data.count}× · ${data.caseCount} cases` : median > 0 ? `median ${formatDuration(median)}` : `${data.count}×`}
            </text>
            <title>
              {n.id}: reached {data.count} times by {data.caseCount} cases
              {data.time ? `. Median ${formatDuration(data.time.medianMs)}, P90 ${formatDuration(data.time.p90Ms)}` : ''}
            </title>
          </g>
        );
      })}

      {/* Filled by the flow animation. */}
      <g className="tokens" aria-hidden="true" />
    </svg>
      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button onClick={() => zoom(1.3)} aria-label="Zoom in">+</button>
        <button onClick={() => zoom(1 / 1.3)} aria-label="Zoom out">−</button>
        <button onClick={() => setView(null)} aria-label="Fit to screen">Fit</button>
      </div>
    </div>
  );
});
