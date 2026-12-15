/**
 * Fachlogik „Brüche addieren“ (Lernweg A). Results are checked here – never by a language model.
 * Detects the classic mistake (adding numerators AND denominators) so the coach can give the right hint, and makes
 * similar exercises deterministically from a seed (same seed → same exercise, also offline).
 */
export interface Fraction { n: number; d: number }
export interface FractionSum { a: Fraction; b: Fraction }

const gcd = (x: number, y: number): number => (y === 0 ? Math.abs(x) : gcd(y, x % y));
export const lcm = (x: number, y: number) => Math.abs(x * y) / gcd(x, y);
export const simplify = (f: Fraction): Fraction => { const g = gcd(f.n, f.d) || 1; return { n: f.n / g, d: f.d / g }; };
export const add = ({ a, b }: FractionSum): Fraction => { const d = lcm(a.d, b.d); return simplify({ n: a.n * (d / a.d) + b.n * (d / b.d), d }); };
export const show = (f: Fraction) => `${f.n}/${f.d}`;

/** "3/4", " 7 / 8 ", "1 1/2" (mixed) → fraction; anything else → null. */
export function parseFraction(input: string): Fraction | null {
  const t = input.trim().replace(/\s+/g, " ");
  const mixed = /^(\d{1,3}) (\d{1,3})\s?\/\s?(\d{1,3})$/.exec(t);
  if (mixed) { const w = +mixed[1], n = +mixed[2], d = +mixed[3]; return d > 0 ? { n: w * d + n, d } : null; }
  const m = /^(-?\d{1,4})\s?\/\s?(\d{1,4})$/.exec(t);
  if (m) { const d = +m[2]; return d > 0 ? { n: +m[1], d } : null; }
  const whole = /^-?\d{1,4}$/.exec(t);
  return whole ? { n: +t, d: 1 } : null;
}

/** "1/2 + 1/3" → sum; null if not a plain two-fraction addition. */
export function parseSum(input: string): FractionSum | null {
  const m = /^\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*\+\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*$/.exec(input);
  if (!m) return null;
  const a = { n: +m[1], d: +m[2] }, b = { n: +m[3], d: +m[4] };
  return a.d > 0 && b.d > 0 ? { a, b } : null;
}

export type FractionVerdict =
  | { kind: "correct"; simplified: boolean }
  | { kind: "added-both" }          // 1/2 + 1/3 = 2/5
  | { kind: "common-denominator" }  // right denominator, wrong numerator
  | { kind: "not-simplified-wrong" }
  | { kind: "wrong" }
  | { kind: "unreadable" };

export function checkSum(sum: FractionSum, answer: string): FractionVerdict {
  const f = parseFraction(answer);
  if (!f) return { kind: "unreadable" };
  const right = add(sum), mine = simplify(f);
  if (mine.n === right.n && mine.d === right.d) return { kind: "correct", simplified: f.n === right.n && f.d === right.d };
  if (f.n === sum.a.n + sum.b.n && f.d === sum.a.d + sum.b.d) return { kind: "added-both" };
  const L = lcm(sum.a.d, sum.b.d);
  if (f.d === L || f.d % L === 0) return { kind: "common-denominator" };
  return { kind: "wrong" };
}

/** Tiny deterministic PRNG (mulberry32) so exercises are reproducible from a seed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A similar exercise: unlike denominators from 2–12, proper fractions, result ≤ 2. */
export function similarSum(seed: number): FractionSum {
  const r = rng(seed), pick = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  for (let i = 0; i < 50; i++) {
    const d1 = pick(2, 8), d2 = pick(2, 12);
    if (d1 === d2) continue;
    const a = { n: pick(1, d1 - 1), d: d1 }, b = { n: pick(1, d2 - 1), d: d2 };
    if (lcm(d1, d2) <= 24) return { a, b };
  }
  return { a: { n: 1, d: 2 }, b: { n: 1, d: 3 } };
}

/** Prepared help ladder (works without AI): hint → partial step → similar example. */
export function fractionHints(sum: FractionSum): string[] {
  const L = lcm(sum.a.d, sum.b.d);
  return [
    `Sind ${show(sum.a)} und ${show(sum.b)} gleich große Stücke? Stell dir zwei Pizzen vor: eine in ${sum.a.d}, eine in ${sum.b.d} Teile geschnitten.`,
    `Finde eine Zahl, in die ${sum.a.d} und ${sum.b.d} beide hineinpassen. Tipp: ${L}.`,
    `Erweitere beide Brüche auf ${L}-tel: ${show(sum.a)} = ${sum.a.n * (L / sum.a.d)}/${L} und ${show(sum.b)} = ${sum.b.n * (L / sum.b.d)}/${L}. Jetzt kannst du die Zähler addieren.`,
  ];
}
