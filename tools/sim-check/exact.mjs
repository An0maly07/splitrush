/** Plain versions of sin, exp and so on that give the same bits in any language. */
const HALF = Math.PI / 2, LN2 = 0.6931471805599453;

function sin(x) {
  const k = Math.floor(x / HALF + 0.5), r = x - k * HALF, q = ((k % 4) + 4) % 4, r2 = r * r;
  let t = q % 2 ? 1 : r, sum = t;
  for (let n = q % 2 ? 1 : 2; n < 20; n += 2) { t = (-t * r2) / (n * (n + 1)); sum += t; }
  return q < 2 ? sum : -sum;
}

function exp(x) {
  const k = Math.floor(x / LN2 + 0.5), r = x - k * LN2;
  let t = 1, sum = 1;
  for (let n = 1; n < 16; n++) { t = (t * r) / n; sum += t; }
  for (let i = 0; i < k; i++) sum *= 2;
  for (let i = 0; i > k; i--) sum /= 2;
  return sum;
}

function log(x) {
  let e = 0;
  while (x > 1.5) { x /= 2; e++; }
  while (x < 0.75) { x *= 2; e--; }
  const s = (x - 1) / (x + 1), s2 = s * s;
  let t = s, sum = 0;
  for (let n = 1; n < 40; n += 2) { sum += t / n; t *= s2; }
  return 2 * sum + e * LN2;
}

function atan(x) {
  for (let i = 0; i < 3; i++) x = x / (1 + Math.sqrt(1 + x * x));
  const x2 = x * x;
  let t = x, sum = 0;
  for (let n = 1; n < 40; n += 2) { sum += t / n; t = -t * x2; }
  return sum * 8;
}

export function useExactMaths() {
  Math.sin = sin;
  Math.cos = (x) => sin(x + HALF);
  Math.exp = exp;
  Math.pow = (a, b) => (b === 2 ? a * a : b === 3 ? a * a * a : a === 0 ? 0 : exp(b * log(a)));
  Math.hypot = (a, b) => Math.sqrt(a * a + b * b);
  Math.atan2 = (y, x) => {
    if (x === 0 && y === 0) return 0;
    if (Math.abs(x) >= Math.abs(y)) return x > 0 ? atan(y / x) : atan(y / x) + (y >= 0 ? Math.PI : -Math.PI);
    return (y > 0 ? HALF : -HALF) - atan(x / y);
  };
}
