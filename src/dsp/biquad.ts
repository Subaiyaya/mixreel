export interface Coefs { b0: number; b1: number; b2: number; a1: number; a2: number }

const norm = (b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Coefs =>
  ({ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 });

/** RBJ cookbook filters. */
export function lowpass(fs: number, f: number, q = Math.SQRT1_2): Coefs {
  const w = (2 * Math.PI * f) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  return norm((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
}
export function highpass(fs: number, f: number, q = Math.SQRT1_2): Coefs {
  const w = (2 * Math.PI * f) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  return norm((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
}
export function bandpass(fs: number, f: number, q: number): Coefs {
  const w = (2 * Math.PI * f) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  return norm(al, 0, -al, 1 + al, -2 * c, 1 - al);
}
export function peak(fs: number, f: number, q: number, db: number): Coefs {
  const A = 10 ** (db / 40), w = (2 * Math.PI * f) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  return norm(1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
}
export function highshelf(fs: number, f: number, db: number): Coefs {
  const A = 10 ** (db / 40), w = (2 * Math.PI * f) / fs, c = Math.cos(w);
  const al = (Math.sin(w) / 2) * Math.SQRT2, s = 2 * Math.sqrt(A) * al;
  return norm(A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s),
    A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s);
}

/** Filters `x` in place (transposed direct form II) and returns it. */
export function run(x: Float32Array, c: Coefs): Float32Array {
  let z1 = 0, z2 = 0;
  const { b0, b1, b2, a1, a2 } = c;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = b0 * v + z1;
    z1 = b1 * v - a1 * y + z2;
    z2 = b2 * v - a2 * y;
    x[i] = y;
  }
  return x;
}
