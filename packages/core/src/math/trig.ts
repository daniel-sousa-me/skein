/**
 * Sine and cosine from basic arithmetic only. `Math.sin` may differ in the last bits between
 * engines, while `+ - * /`, `Math.floor` and `Math.sqrt` are exact by specification.
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

/** Taylor series on [-π/4, π/4], accurate to about 1e-16. */
function sinCore(x: number): number {
  const q = x * x;
  return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156 * (1 - q / 210)))))));
}
function cosCore(x: number): number {
  const q = x * x;
  return 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90 * (1 - q / 132 * (1 - q / 182 * (1 - q / 240)))))));
}

export function sin(x: number): number { return quarter(x, 0); }
export function cos(x: number): number { return quarter(x, 1); }

function quarter(x: number, shift: number): number {
  const k = Math.floor(x / (PI / 2) + 0.5);
  const r = x - k * (PI / 2);
  switch ((((k + shift) % 4) + 4) % 4) {
    case 0: return sinCore(r);
    case 1: return cosCore(r);
    case 2: return -sinCore(r);
    default: return -cosCore(r);
  }
}
