import { useEffect, useRef, useState, type RefObject } from 'react';
import { tokenPositions, type Replay } from '../core/replay';

interface Props {
  svgRef: RefObject<SVGSVGElement | null>;
  replay: Replay;
  onClose: () => void;
}

/** Seconds the whole period takes at 1× speed. */
const BASE_SECONDS = 40;
const SPEEDS = [0.5, 1, 2, 4];
const SVG_NS = 'http://www.w3.org/2000/svg';
const DAY = 86_400_000;

function fmtMoment(ms: number, spanMs: number): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return spanMs < 3 * DAY ? `${date}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : date;
}

/**
 * Flow animation (FR-11): cases move along the map's arrows while they wait for their next step.
 * Dots are drawn straight into the map's `.tokens` group on every frame, without React re-renders
 * of the map itself.
 */
export function FlowPlayer({ svgRef, replay, onClose }: Props) {
  const [t, setT] = useState(replay.from);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const tRef = useRef(t);
  tRef.current = t;
  const span = Math.max(1, replay.to - replay.from);

  // Keep the time inside the period when filters change it.
  useEffect(() => {
    setT((v) => Math.min(Math.max(v, replay.from), replay.to));
  }, [replay]);

  // Advance the clock.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const next = tRef.current + ((now - last) / 1000) * (span / BASE_SECONDS) * speed;
      last = now;
      if (next >= replay.to) {
        setT(replay.to);
        setPlaying(false);
        return;
      }
      setT(next);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, span, replay.to]);

  // Draw the dots for the current time.
  useEffect(() => {
    const svg = svgRef.current;
    const layer = svg?.querySelector<SVGGElement>('.tokens');
    if (!svg || !layer) return;
    const paths = new Map<string, SVGPathElement>();
    svg.querySelectorAll<SVGPathElement>('path[data-from]').forEach((p) => paths.set(`${p.dataset.from}\u001f${p.dataset.to}`, p));
    const dots = layer.children;
    let n = 0;
    for (const pos of tokenPositions(replay, t)) {
      const path = paths.get(`${pos.from}\u001f${pos.to}`);
      if (!path) continue;
      const pt = path.getPointAtLength(pos.progress * path.getTotalLength());
      let dot = dots[n] as SVGCircleElement | undefined;
      if (!dot) {
        dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('r', '4.5');
        layer.appendChild(dot);
      }
      dot.setAttribute('cx', pt.x.toFixed(1));
      dot.setAttribute('cy', pt.y.toFixed(1));
      dot.style.display = '';
      n++;
    }
    for (let i = n; i < dots.length; i++) (dots[i] as SVGCircleElement).style.display = 'none';
  }, [svgRef, replay, t]);

  // Remove the dots when the player closes.
  useEffect(() => {
    const svg = svgRef.current;
    return () => svg?.querySelector('.tokens')?.replaceChildren();
  }, [svgRef]);

  const atEnd = t >= replay.to;
  return (
    <div className="flow-player" role="group" aria-label="Flow animation">
      <button
        onClick={() => {
          if (atEnd) setT(replay.from);
          setPlaying(atEnd || !playing);
        }}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? '❚❚ Pause' : '▶ Play'}
      </button>
      <input
        type="range"
        min={replay.from}
        max={replay.to}
        step={span / 1000}
        value={t}
        onChange={(e) => {
          setPlaying(false);
          setT(Number(e.target.value));
        }}
        aria-label="Time"
      />
      <output className="flow-time">{fmtMoment(t, span)}</output>
      <label>
        Speed{' '}
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed">
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
      {replay.tokens.length < replay.caseCount && (
        <span className="hint">
          {replay.tokens.length} of {replay.caseCount.toLocaleString('en')} cases shown
        </span>
      )}
      <button className="link" onClick={onClose} aria-label="Close flow animation">
        ✕
      </button>
    </div>
  );
}
