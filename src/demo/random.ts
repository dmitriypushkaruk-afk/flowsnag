/** Seeded randomness and time helpers shared by the synthetic demo sets. */

export const HOUR = 3_600_000;

/** mulberry32: small, fast, deterministic. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Log-normal duration around a median (hours), in milliseconds. */
export function waiter(r: () => number) {
  return (medianH: number, spread = 0.9) => {
    const u = Math.max(1e-9, r());
    const v = r();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return Math.exp(Math.log(medianH) + spread * z) * HOUR;
  };
}

/** Move a time to working hours (Mon–Fri, 8:00–18:00 UTC), so maps and animation look like a real office. */
export function workTime(t: number): number {
  const d = new Date(t);
  for (let i = 0; i < 8; i++) {
    const day = d.getUTCDay();
    const h = d.getUTCHours();
    if (day === 0 || day === 6) {
      d.setUTCDate(d.getUTCDate() + (day === 6 ? 2 : 1));
      d.setUTCHours(8, 0, 0, 0);
    } else if (h < 8) d.setUTCHours(8, 0, 0, 0);
    else if (h >= 18) {
      d.setUTCDate(d.getUTCDate() + 1);
      d.setUTCHours(8, 0, 0, 0);
    } else break;
  }
  return d.getTime();
}

export function pick<T>(r: () => number, items: readonly T[], weights?: readonly number[]): T {
  if (!weights) return items[Math.floor(r() * items.length)]!;
  const total = weights.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i]!;
    if (x < 0) return items[i]!;
  }
  return items[items.length - 1]!;
}
