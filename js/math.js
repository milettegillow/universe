export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smootherstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));
export const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeSine = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
export const wrapAngle = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;

// Monotone cubic interpolation (Fritsch-Carlson) through [x, y] keys, linear extrapolation at the ends
export class Curve {
  constructor(keys) {
    this.x = keys.map(k => k[0]); this.y = keys.map(k => k[1]);
    const n = keys.length, d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((this.y[i + 1] - this.y[i]) / (this.x[i + 1] - this.x[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
      if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    this.m = m;
  }
  at(x) {
    const X = this.x, Y = this.y, n = X.length;
    if (x <= X[0]) return Y[0] + (x - X[0]) * this.m[0];
    if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]) * this.m[n - 1];
    let i = 0; while (x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * this.m[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * this.m[i + 1];
  }
  inv(y) {
    let lo = this.x[0] - 20, hi = this.x[this.x.length - 1] + 20;
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (this.at(mid) < y) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
}

const C = 299792458;
function nice(v) {
  if (v >= 100) return Math.round(v).toLocaleString('en-GB');
  if (v >= 10) return String(Math.round(v));
  const r = Math.round(v * 10) / 10;
  return r % 1 === 0 ? String(r) : r.toFixed(1);
}
function unit(v, one, many) { return (nice(v) === '1' ? one : many); }

// "8 light minutes from home", "4.2 light years from home", "2.5 million light years from home"
export function formatDistance(m) {
  const s = m / C;
  let t;
  if (s < 1) {
    const km = m / 1000;
    const r = km >= 10000 ? Math.round(km / 1000) * 1000 : km >= 1000 ? Math.round(km / 100) * 100 : Math.round(km / 10) * 10;
    t = `${r.toLocaleString('en-GB')} km`;
  } else if (s < 60) t = `${nice(s)} ${unit(s, 'light second', 'light seconds')}`;
  else if (s < 3600) t = `${nice(s / 60)} ${unit(s / 60, 'light minute', 'light minutes')}`;
  else if (s < 86400) t = `${nice(s / 3600)} ${unit(s / 3600, 'light hour', 'light hours')}`;
  else if (s < 86400 * 365.25) t = `${nice(s / 86400)} ${unit(s / 86400, 'light day', 'light days')}`;
  else {
    const ly = s / (86400 * 365.25);
    if (ly < 1e6) t = `${ly < 100 ? nice(ly) : (ly < 10000 ? Math.round(ly / 10) * 10 : Math.round(ly / 1000) * 1000).toLocaleString('en-GB')} ${unit(ly, 'light year', 'light years')}`;
    else if (ly < 1e9) t = `${nice(ly / 1e6)} million light years`;
    else t = `${nice(ly / 1e9)} billion light years`;
  }
  return `${t} from home`;
}

// One minute at radius r (in Schwarzschild radii) for a static observer, expressed at home
// r in Schwarzschild radii; x = r - 1, when known more precisely than r itself
export function formatDilation(r, x = r - 1) {
  const f = Math.sqrt((1 + x) / Math.max(1e-30, x));
  const min = f;
  let t;
  if (min < 60) t = `${nice(min)} ${unit(min, 'minute', 'minutes')}`;
  else if (min < 1440) t = `${nice(min / 60)} ${unit(min / 60, 'hour', 'hours')}`;
  else if (min < 525960) t = `${nice(min / 1440)} ${unit(min / 1440, 'day', 'days')}`;
  else {
    const y = min / 525960;
    if (y < 1000) t = `${nice(y)} ${unit(y, 'year', 'years')}`;
    else if (y < 1e6) t = `${nice(y / 1000)} thousand years`;
    else t = `${nice(y / 1e6)} million years`;
  }
  return `One minute here is ${t} at home`;
}

// B-V colour index to linear RGB via temperature (Ballesteros 2012, then a blackbody fit)
export function bvToTemp(bv) { return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)); }
export function tempToRGB(T) {
  const t = T / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708 * Math.log(t) - 161.1196; b = t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448; }
  else { r = 329.6987 * Math.pow(t - 60, -0.1332); g = 288.1222 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = v => Math.pow(clamp(v, 0, 255) / 255, 2.2);
  return [c(r), c(g), c(b)];
}

export function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
