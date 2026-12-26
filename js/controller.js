import * as THREE from './vendor/three.module.min.js';
import { SOLAR, STARS, EXOPLANETS, BLACK_HOLES, ANDROMEDA, FRAMES, LY, AU } from './data.js';
import { Curve, clamp, lerp, smoothstep, easeInOut, lerpAngle, wrapAngle } from './math.js';
import { bodyRadius } from './layers/solar.js';

export const LMIN = 7.15, LMAX = 26.64;
const KLY = LY * 1e3, MLY = LY * 1e6, GLY = LY * 1e9;
export const SOLAR_CURVE = new Curve([[7.0, 0.2], [7.5, 0.62], [8.0, 0.86], [8.6, 1.08], [9.5, 1.48], [10.3, 2.04], [11.2, 2.72], [12.0, 3.18], [12.7, 3.55], [13.5, 3.8], [15, 4.2], [17, 4.5]]);
export const LAYERS = ['web', 'galaxies', 'galaxy', 'stars', 'solar', 'closeup'];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ECL = FRAMES.eclToGal.map(r => V(...r));
const SUN_REAL = V(...FRAMES.sunInGalaxy).multiplyScalar(1000); // ly, galactic frame, origin at the centre
const GC_STARS = V(...FRAMES.gcFromSunEcl);
const M31_REAL = V(...ANDROMEDA.pos).multiplyScalar(1e6);
const starsToReal = p => SUN_REAL.clone().addScaledVector(ECL[0], p.x).addScaledVector(ECL[1], p.y).addScaledVector(ECL[2], p.z);
const realToStars = r => { const d = r.clone().sub(SUN_REAL); return V(d.dot(ECL[0]), d.dot(ECL[1]), d.dot(ECL[2])); };

export const offsetFrom = (yaw, pitch, out = V()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const anglesFrom = v => { const n = v.clone().normalize(); return { yaw: Math.atan2(n.x, n.z), pitch: Math.asin(clamp(n.y, -1, 1)) }; };

const BH_RS = { 'gaia-bh21': 29.5e3, 'sagittarius-a': 1.23e10, m87: 1.92e13 };

// ---- target registry -------------------------------------------------------------
export function buildTargets() {
  const T = new Map();
  for (const b of SOLAR) T.set(b.id, { ...b, group: 'solar', Rkm: b.R, R: bodyRadius(b), real: SUN_REAL.clone() });
  for (const s of STARS) T.set(s.id, { ...s, group: 'star', starsPos: V(...s.pos), real: starsToReal(V(...s.pos)) });
  for (const p of EXOPLANETS) T.set(p.id, { ...p, group: 'exo', starsPos: V(...p.pos), real: starsToReal(V(...p.pos)) });
  for (const b of BLACK_HOLES) {
    let real;
    if (b.layer === 'stars') real = starsToReal(V(...b.pos));
    else if (b.layer === 'galaxy') real = V(0, 0, 0);
    else real = V(...b.pos).multiplyScalar(1e6);
    T.set(b.id, { ...b, group: 'bh', starsPos: b.layer === 'stars' ? V(...b.pos) : realToStars(real), real, rs: BH_RS[b.id] });
  }
  T.set(ANDROMEDA.id, { ...ANDROMEDA, group: 'galaxy', real: V(...ANDROMEDA.pos).multiplyScalar(1e6) });
  return T;
}

const RANGES = {
  solar: t => t.id === 'sun' ? [1.35, 10, 3.0] : [1.22, 12, 3.2],
  star: () => [1.7, 9, 3.6],
  exo: () => [1.45, 8, 3.2],
  bh: t => t.dormant ? [4, 50, 15] : [8, 70, 26],
  galaxy: () => [0.1, 1.6, 0.24],
};

// ---- frames ------------------------------------------------------------------------
function emptyFrame() {
  const f = { L: LMIN, yaw: 0, pitch: 0, wake: 0, rate: 0, layers: {} };
  for (const k of LAYERS) f.layers[k] = { pos: V(), dist: 1, w: 0 };
  f.layers.sky = { w: 0 };
  f.layers.bh = { w: 0, r: 30, id: null };
  f.hide = null; f.closeupId = null; f.near = null;
  return f;
}

function copyFrame(dst, src) {
  dst.L = src.L; dst.yaw = src.yaw; dst.pitch = src.pitch; dst.wake = src.wake; dst.rate = src.rate;
  for (const k of LAYERS) { dst.layers[k].pos.copy(src.layers[k].pos); dst.layers[k].dist = src.layers[k].dist; dst.layers[k].w = src.layers[k].w; }
  dst.layers.sky.w = src.layers.sky.w;
  Object.assign(dst.layers.bh, src.layers.bh);
  dst.hide = src.hide ? src.hide.clone() : null; dst.closeupId = src.closeupId; dst.near = src.near;
  dst.focusId = src.focusId; dst.focusD = src.focusD;
  return dst;
}

function blendFrames(out, a, b, t) {
  if (t <= 0) return copyFrame(out, a);
  if (t >= 1) return copyFrame(out, b);
  out.L = lerp(a.L, b.L, t);
  out.yaw = lerpAngle(a.yaw, b.yaw, t); out.pitch = lerp(a.pitch, b.pitch, t);
  out.wake = lerp(a.wake, b.wake, t); out.rate = Math.exp(lerp(Math.log(a.rate + 1e-6), Math.log(b.rate + 1e-6), t));
  for (const k of LAYERS) {
    const A = a.layers[k], B = b.layers[k], O = out.layers[k];
    O.pos.lerpVectors(A.pos, B.pos, t);
    O.dist = Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), t));
    O.w = lerp(A.w, B.w, t);
  }
  out.layers.sky.w = lerp(a.layers.sky.w, b.layers.sky.w, t);
  const bh = t > 0.5 ? b.layers.bh : a.layers.bh;
  out.layers.bh.id = bh.id;
  out.layers.bh.w = lerp(a.layers.bh.w, b.layers.bh.w, t);
  out.layers.bh.r = Math.exp(lerp(Math.log(a.layers.bh.r), Math.log(b.layers.bh.r), t));
  out.hide = (t > 0.5 ? b.hide : a.hide); out.closeupId = a.closeupId || b.closeupId;
  out.near = a.near != null && b.near != null ? lerp(a.near, b.near, t) : null;
  out.focusId = t > 0.5 ? b.focusId : a.focusId;
  out.focusD = t > 0.5 ? b.focusD : a.focusD;
  return out;
}

export class Controller {
  constructor(layers) {
    this.layers = layers;
    this.targets = buildTargets();
    this.mode = 'roam';
    this.roam = { L: 7.4, vL: 0, yaw: 0, pitch: 0.12, vyaw: 0, vpitch: 0 };
    this.focus = null;
    this.flight = null;
    this.settle = null;
    this.savedRoam = null;
    this.frame = emptyFrame();
    this._a = emptyFrame(); this._b = emptyFrame(); this._c = emptyFrame(); this._d = emptyFrame();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.listeners = {};
    this.lastInput = 0;
    this.viewScale = 1;
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach(f => f(...a)); }

  // ---- position helpers --------------------------------------------------------
  solarPos(id) { return this.layers.solar.posOf(id); }

  posIn(t, layer) {
    if (layer === 'solar') return t.group === 'solar' ? this.solarPos(t.id) : V();
    if (layer === 'closeup') return V();
    if (layer === 'stars') return t.group === 'solar' ? V() : t.starsPos ? t.starsPos.clone() : realToStars(t.real);
    const r = t.real;
    if (layer === 'galaxy') return r.clone().multiplyScalar(1e-3);
    if (layer === 'galaxies') return r.clone().multiplyScalar(1e-6);
    if (layer === 'web') return r.clone().multiplyScalar(1e-9);
    return V();
  }

  // real distance of the camera from a focused target, metres
  realDist(t, d) {
    if (t.group === 'solar') return (d / t.R) * t.Rkm * 1000;
    if (t.group === 'star') return d * t.Rsun * 6.957e8;
    if (t.group === 'exo') return d * 7e6;
    if (t.group === 'bh') return d * t.rs;
    if (t.group === 'galaxy') return d * MLY;
    return d;
  }

  // ---- roam ---------------------------------------------------------------------
  roamCentre(L, layer) {
    const wSun = smoothstep(9.3, 10.9, L), wgc = smoothstep(20.3, 21.4, L);
    if (layer === 'solar') return this.solarPos('earth').multiplyScalar(1 - wSun);
    if (layer === 'stars') return GC_STARS.clone().multiplyScalar(wgc);
    const real = SUN_REAL.clone().multiplyScalar(1 - wgc);
    // at the scale of galaxies, centre on the Local Group so Andromeda and the Milky Way share the view
    const wlg = smoothstep(21.9, 23.0, L) * 0.42;
    if (wlg > 0) real.lerp(M31_REAL, wlg);
    if (layer === 'galaxy') return real.multiplyScalar(1e-3);
    if (layer === 'galaxies') return real.multiplyScalar(1e-6);
    if (layer === 'web') return real.multiplyScalar(1e-9);
    return V();
  }

  layerDist(L, layer) {
    const m = Math.pow(10, L);
    if (layer === 'solar') return Math.pow(10, SOLAR_CURVE.at(L));
    if (layer === 'stars') return m / LY;
    if (layer === 'galaxy') return m / KLY;
    if (layer === 'galaxies') return m / MLY;
    if (layer === 'web') return m / GLY * (1 + 0.9 * smoothstep(25.2, 26.64, L));
    return 1;
  }

  roamWeights(L, f) {
    f.layers.solar.w = 1 - smoothstep(14.2, 15.2, L);
    f.layers.stars.w = 1 - smoothstep(19.8, 20.8, L);
    f.layers.sky.w = 1 - smoothstep(18.0, 19.3, L);
    f.layers.galaxy.w = smoothstep(19.0, 20.0, L) * (1 - smoothstep(23.4, 24.2, L));
    f.layers.galaxies.w = smoothstep(22.2, 23.0, L) * (1 - smoothstep(25.6, 26.3, L));
    f.layers.web.w = smoothstep(24.7, 25.6, L);
    f.layers.closeup.w = 0;
    f.layers.bh.w = 0;
  }

  // overview frame at L, centred on a blend of two sources' positions
  overview(f, L, yaw, pitch, centreFn) {
    f.L = L; f.yaw = yaw; f.pitch = pitch;
    for (const k of LAYERS) { f.layers[k].pos.copy(centreFn(k)); f.layers[k].dist = this.layerDist(L, k) * this.viewScale; }
    this.roamWeights(L, f);
    f.wake = smoothstep(10.2, 11.8, L);
    f.rate = lerp(0.004, 14.7, smoothstep(9.6, 11.6, L));
    f.hide = null; f.closeupId = null; f.near = null; f.focusId = null;
    return f;
  }

  roamFrame(f, r) { return this.overview(f, r.L, r.yaw, r.pitch, k => this.roamCentre(r.L, k)); }

  // ---- focus --------------------------------------------------------------------
  focusLequiv(t, d) {
    // d as displayed: roam stands back by viewScale too, so the two agree
    if (t.group === 'solar') return SOLAR_CURVE.inv(Math.log10(d / this.viewScale));
    if (t.group === 'star') return Math.max(15.6, Math.log10(this.realDist(t, d)));
    if (t.group === 'exo') return 16.0;
    if (t.group === 'bh') return t.id === 'gaia-bh21' ? 16.6 : t.id === 'sagittarius-a' ? 20.7 : 23.8;
    if (t.group === 'galaxy') return 22.7;
    return 10;
  }

  focusFrame(f, fs) {
    const t = fs.t;
    const d = this.shownD(t, Math.exp(fs.logD));
    f.L = this.focusLequiv(t, d);
    f.yaw = fs.yaw; f.pitch = fs.pitch;
    const realM = this.realDist(t, d);
    for (const k of LAYERS) {
      const l = f.layers[k];
      l.pos.copy(this.posIn(t, k));
      l.dist = k === 'solar' ? (t.group === 'solar' ? d : 3000) : k === 'closeup' ? d : Math.max(1e-12, realM / ({ stars: LY, galaxy: KLY, galaxies: MLY, web: GLY })[k]);
      l.w = 0;
    }
    if (t.group === 'galaxy') f.layers.galaxies.dist = d;
    const L = f.layers;
    L.sky.w = 0; L.bh.w = 0; L.bh.id = null;
    if (t.group === 'solar') { L.solar.w = 1; L.stars.w = 1; L.sky.w = 1; }
    else if (t.group === 'star' || t.group === 'exo') { L.stars.w = 1; L.sky.w = 1; L.closeup.w = 1; }
    else if (t.group === 'galaxy') { L.galaxies.w = 1; }
    else if (t.group === 'bh') {
      L.bh.w = 1; L.bh.id = t.id; L.bh.r = d;
      if (t.id === 'gaia-bh21') { L.stars.w = 1; L.sky.w = 1; }
      else if (t.id === 'sagittarius-a') { L.galaxy.w = 1; }
      else { L.galaxies.w = 1; }
    }
    f.hide = t.group === 'star' || t.group === 'exo' ? t.starsPos.clone() : null;
    f.closeupId = t.group === 'star' || t.group === 'exo' ? t.id : null;
    f.wake = 0;
    f.rate = 0.0035;
    f.near = t.group === 'solar' ? Math.max(1e-4, (d - t.R) * 0.25) : null;
    f.focusId = t.id; f.focusD = d;
    return f;
  }

  // on narrow screens, keep the body inside the frame by standing a little further back
  shownD(t, d0) {
    const R0 = t.group === 'solar' ? t.R : t.group === 'galaxy' ? 0 : 1;
    return R0 + (d0 - R0) * this.viewScale;
  }

  defaultFocus(t) {
    const [mn, mx, def] = RANGES[t.group](t);
    const R = t.group === 'solar' ? t.R : 1;
    let yaw = this.frame.yaw, pitch = 0.16;
    if (t.group === 'solar' && t.id !== 'sun') {
      const p = this.solarPos(t.id);
      const toSun = p.clone().negate().normalize();
      const off = toSun.applyAxisAngle(V(0, 1, 0), t.id === 'pluto' ? 0.6 : t.id === 'earth' ? 1.45 : 1.25);
      ({ yaw } = anglesFrom(off));
      pitch = t.rings ? 0.32 : 0.14;
    } else if (t.group === 'exo') {
      const off = V(-0.85, 0.12, -0.5).normalize().applyAxisAngle(V(0, 1, 0), 1.25);
      ({ yaw } = anglesFrom(off)); pitch = 0.12;
    } else if (t.group === 'bh') { pitch = t.dormant ? 0.25 : 0.12; }
    else if (t.group === 'galaxy') {
      const m31 = this.layers.galaxies.m31;
      const n = V(0, 1, 0).applyQuaternion(m31.quaternion);
      const toUs = V(...ANDROMEDA.pos).negate().normalize();
      if (n.dot(toUs) < 0) n.negate();
      ({ yaw, pitch } = anglesFrom(n.multiplyScalar(0.9).add(toUs.multiplyScalar(0.5))));
    }
    return { t, logD: Math.log(def * R), minD: Math.log(mn * R), maxD: Math.log(mx * R), vD: 0, yaw, pitch, vyaw: 0, vpitch: 0, life: false };
  }

  // ---- sources and flights ---------------------------------------------------------
  sourceRoam(r) { return { kind: 'roam', r: { ...r } }; }
  sourceFocus(fs) { return { kind: 'focus', fs }; }

  sourceSnap(real) { return { kind: 'snap', f: copyFrame(emptyFrame(), this.frame), real }; }

  sourceFrame(src, f) {
    if (src.kind === 'snap') return copyFrame(f, src.f);
    return src.kind === 'roam' ? this.roamFrame(f, src.r) : this.focusFrame(f, src.fs);
  }
  sourceL(src) {
    if (src.kind === 'snap') return src.f.L;
    return src.kind === 'roam' ? src.r.L : this.focusLequiv(src.fs.t, this.shownD(src.fs.t, Math.exp(src.fs.logD)));
  }
  sourceCentre(src, L, layer) {
    if (src.kind === 'snap') return src.f.layers[layer].pos.clone();
    if (src.kind === 'roam') return this.roamCentre(src.r.L, layer);
    return this.posIn(src.fs.t, layer);
  }
  sourceSolar(src) {
    if (src.kind === 'snap') return src.f.L < 14;
    if (src.kind === 'roam') return src.r.L < 14;
    return src.fs.t.group === 'solar';
  }
  sourceReal(src) {
    // approximate real position (ly, galactic frame) and, for solar bodies, heliocentric metres
    if (src.kind === 'snap') return { real: src.real.real.clone(), solar: src.real.solar };
    if (src.kind === 'roam') {
      const L = src.r.L;
      const wgc = smoothstep(20.3, 21.4, L);
      return { real: SUN_REAL.clone().multiplyScalar(1 - wgc), solar: smoothstep(9.3, 10.9, L) > 0.5 ? null : 'earth' };
    }
    const t = src.fs.t;
    return { real: t.real.clone(), solar: t.group === 'solar' ? t.id : null };
  }

  separationL(a, b) {
    const A = this.sourceReal(a), B = this.sourceReal(b);
    let m;
    if (A.solar || B.solar) {
      const pa = A.solar ? this.layers.solar.realPos(A.solar) : V(), pb = B.solar ? this.layers.solar.realPos(B.solar) : V();
      const ly = A.real.distanceTo(B.real);
      m = ly > 0.01 ? ly * LY : pa.distanceTo(pb);
    } else m = A.real.distanceTo(B.real) * LY;
    return Math.log10(Math.max(m, 1)) + 0.4;
  }

  startFlight(from, to, opts = {}) {
    const La = this.sourceL(from), Lb = this.sourceL(to);
    // led by a gesture: glide straight in, never pulling out first
    let Lp = opts.led ? Math.max(La, Lb) : Math.max(La, Lb, this.separationL(from, to));
    const total = (Lp - La) + (Lp - Lb);
    // within the solar system, flights are short
    const local = this.sourceSolar(from) && this.sourceSolar(to);
    const dur = opts.duration ?? (opts.led ? 2.2 : local ? clamp(2.5 + total * 0.12, 2.5, 3.5) : clamp(3.4 + total * 0.22, 4, 7));
    this.flight = { from, to, La, Lb, Lp, t: 0, dur, h: total > 0.01 ? clamp((Lp - La) / total, 0.22, 0.78) : 0.5, onDone: opts.onDone, reduced: this.reducedMotion,
      speed: opts.led ? 0.6 : 1, hurry: 0, out: 0, led: !!opts.led, cam0: opts.cam0 };
    if (this.reducedMotion) this.flight.dur = 1.2;
    this.mode = 'flight';
    this.emit('flight', to);
  }

  flightFrame(f, fl) {
    const u = clamp(fl.t / fl.dur, 0, 1);
    if (fl.reduced) {
      // short fade: hold the start, swap at the darkest point
      this.fade = Math.sin(Math.PI * u);
      return this.sourceFrame(u < 0.5 ? fl.from : fl.to, f);
    }
    const ue = u;
    let L = ue < fl.h ? lerp(fl.La, fl.Lp, easeInOut(ue / fl.h)) : lerp(fl.Lp, fl.Lb, easeInOut((ue - fl.h) / (1 - fl.h)));
    let s = smoothstep(0.18, 0.82, ue);
    const A = this.sourceFrame(fl.from, this._a), B = this.sourceFrame(fl.to, this._b);
    // a gesture-led glide: the camera travels in a straight line to where it will end, so the body
    // slides to the centre as it grows and whatever was in the way drifts aside
    if (fl.led) return this.ledFrame(f, fl, ue, A, B);
    const yaw = lerpAngle(A.yaw, B.yaw, smoothstep(0.1, 0.9, ue)), pitch = lerp(A.pitch, B.pitch, smoothstep(0.1, 0.9, ue));
    const ca = {}, cb = {};
    for (const k of LAYERS) { ca[k] = this.sourceCentre(fl.from, L, k); cb[k] = this.sourceCentre(fl.to, L, k); }
    const mid = this.overview(this._c, L, yaw, pitch, k => ca[k].clone().lerp(cb[k], s));
    const wA = 1 - smoothstep(0.0, Math.min(0.45, fl.h * 0.9), ue);
    const wB = smoothstep(Math.max(0.55, 1 - (1 - fl.h) * 0.9), 1.0, ue);
    blendFrames(this._d, mid, A, wA);
    blendFrames(f, this._d, B, wB);
    this.fade = 0;
    return f;
  }

  // led by a gesture: travel straight along the pointer's ray, turning onto the body early,
  // so that it glides to the centre as it grows
  ledFrame(f, fl, u, A, B) {
    const kp = smoothstep(0, 1, u);
    const kv = 1 - Math.pow(1 - smoothstep(0, 1, Math.min(1, u * 1.15)), 1.8);
    const camB = B.layers.solar.pos.clone().addScaledVector(offsetFrom(B.yaw, B.pitch), B.layers.solar.dist);
    const cam = fl.cam0.clone().lerp(camB, kp);
    const centre = A.layers.solar.pos.clone().lerp(B.layers.solar.pos, kv);
    const rel = cam.clone().sub(centre);
    const dist = Math.max(1e-4, rel.length());
    const { yaw, pitch } = anglesFrom(rel);
    const L = SOLAR_CURVE.inv(Math.log10(dist / this.viewScale));
    const ca = {}, cb = {};
    for (const k of LAYERS) { ca[k] = this.sourceCentre(fl.from, L, k); cb[k] = this.sourceCentre(fl.to, L, k); }
    const mid = this.overview(this._c, L, yaw, pitch, k => k === 'solar' ? centre.clone() : ca[k].clone().lerp(cb[k], kv));
    mid.layers.solar.dist = dist;
    blendFrames(f, mid, B, smoothstep(0.8, 1.0, u));
    this.fade = 0;
    return f;
  }

  // ---- public actions --------------------------------------------------------------
  flyTo(id, opts = {}) {
    const t = this.targets.get(id);
    if (!t) return;
    if (this.mode === 'roam') this.savedRoam = { ...this.roam, vL: 0, vyaw: 0, vpitch: 0 };
    else if (this.mode === 'flight' && this.flight?.to.kind === 'roam') this.savedRoam = { ...this.flight.to.r, vL: 0, vyaw: 0, vpitch: 0 };
    const from = this.currentSource();
    if (this.focus && this.mode !== 'flight') this.emit('leave');
    this.focus = null;
    const fs = this.defaultFocus(t);
    fs.life = !!opts.life;
    let cam0 = null;
    if (opts.led) {
      // arrive looking back along the ray from where we are now
      const fr = this.frame;
      cam0 = fr.layers.solar.pos.clone().addScaledVector(offsetFrom(fr.yaw, fr.pitch), fr.layers.solar.dist);
      ({ yaw: fs.yaw, pitch: fs.pitch } = anglesFrom(cam0.clone().sub(this.solarPos(t.id))));
    }
    this.selectedAt = performance.now();
    this.startFlight(from, this.sourceFocus(fs), { led: !!opts.led, cam0, onDone: () => { this.mode = 'focus'; this.focus = fs; this.arrived(fs); this.emit('arrive', t, fs); } });
  }

  // the moment a body is reached: let gravity take hold, gently
  arrived(fs) {
    fs.arriveT = 0;
    fs.drift = !this.reducedMotion && this.canFall(fs.t) && !fs.auto;
    fs.driftW = fs.drift ? 1 : 0;
    // ease off well before the body fills the screen, and never as far as the fall
    fs.driftTo = Math.max(fs.minD + 0.3, fs.logD - (fs.t.group === 'bh' ? 0.15 : 0.26));
    fs.breath = this.canFall(fs.t);
  }

  // the id of the body that is selected, or being flown to
  get selectedId() {
    if (this.mode === 'flight') return this.flight?.to.kind === 'focus' ? this.flight.to.fs.t.id : null;
    return this.focus ? this.focus.t.id : null;
  }

  currentSource() {
    if (this.mode === 'focus' && this.focus) return this.sourceFocus(this.focus);
    if (this.mode === 'fall' && this.focus) return this.sourceFocus(this.focus);
    if (this.mode === 'flight' && this.flight) {
      // start from exactly what is on screen now
      const fl = this.flight, u = fl.t / fl.dur;
      return this.sourceSnap(this.sourceReal(u > 0.5 ? fl.to : fl.from));
    }
    if (this.settle) return this.sourceSnap(this.sourceReal(this.sourceRoam(this.roam)));
    return this.sourceRoam(this.roam);
  }

  back() {
    if (this.mode === 'fall') { this.emit('exitFall'); return; }
    if (this.mode !== 'focus' && !(this.mode === 'flight' && this.flight?.to.kind === 'focus')) return;
    const target = this.savedRoam || { ...this.roam };
    const from = this.currentSource();
    this.focus = null;
    this.emit('leave');
    this.startFlight(from, this.sourceRoam(target), { onDone: () => { this.mode = 'roam'; Object.assign(this.roam, target, { vL: 0, vyaw: 0, vpitch: 0 }); this.emit('roam'); } });
  }

  jumpTo(id) {
    const t = this.targets.get(id);
    if (!t) return false;
    this.savedRoam = { ...this.roam };
    this.focus = this.defaultFocus(t);
    this.mode = 'focus';
    this.selectedAt = performance.now();
    this.arrived(this.focus);
    this.emit('arrive', t, this.focus);
    return true;
  }

  interruptFlight(vL = 0) {
    if (this.mode !== 'flight' || !this.flight) return;
    const snap = copyFrame(emptyFrame(), this.frame);
    this.roam.L = clamp(snap.L, LMIN, LMAX);
    this.roam.yaw = snap.yaw; this.roam.pitch = snap.pitch;
    this.roam.vL = vL;
    this.flight = null;
    this.focus = null;
    this.mode = 'roam';
    this.settle = { from: snap, t: 0, dur: 1.8 };
    this.emit('leave');
    this.emit('roam');
  }

  // ---- input -----------------------------------------------------------------------
  input(kind, v) {
    this.lastInput = performance.now();
    if (this.mode === 'flight') {
      const fl = this.flight;
      if (fl.to.kind === 'focus') {
        // flying to a body: zooming in hurries it along, dragging steers the arrival, only a deliberate pull out cancels
        const fs = fl.to.fs;
        if (kind === 'zoom') {
          fs.zoomed = true;
          if (v < 0) { fl.hurry += -v; fl.out = 0; fs.vD += v * 2.2 * this.inGain(fs.t); fs.touched = true; }
          else {
            fl.out += v;
            if (fl.out > 0.32) this.interruptFlight(fl.out);
          }
        } else if (kind === 'drag') { fs.vyaw -= v[0] * 0.006; fs.vpitch += v[1] * 0.0045; }
        return;
      }
      if (kind === 'zoom' || kind === 'drag') this.interruptFlight();
      else return;
    }
    if (this.mode === 'roam') {
      if (kind === 'zoom') this.roam.vL += v * 1.0;
      if (kind === 'drag') { this.roam.vyaw -= v[0] * 0.0045; this.roam.vpitch += v[1] * 0.0035; this.lastDrag = performance.now(); }
    } else if (this.mode === 'focus') {
      const f = this.focus;
      if (kind === 'zoom') { f.vD += v * 2.2 * (v < 0 ? this.inGain(f.t) : 1); f.zoomed = true; f.touched = true; }
      if (kind === 'drag') { f.vyaw -= v[0] * 0.006; f.vpitch += v[1] * 0.0045; f.touched = true; }
    } else if (this.mode === 'fall') {
      this.emit('fallInput', kind, v);
    }
  }

  // ---- update -----------------------------------------------------------------------
  update(dt) {
    this.fade = 0;
    if (this.mode === 'roam') {
      const r = this.roam;
      r.L += r.vL * dt; r.vL *= Math.exp(-dt * 3.2);
      if (r.L < LMIN && r.vL < 0 && !this.settle) { this.selectEarth(); return this.update(0); }
      if (r.L < LMIN) { r.L = LMIN + (r.L - LMIN) * 0.6; r.vL *= 0.3; }
      if (r.L > LMAX) { r.L = LMAX + (r.L - LMAX) * 0.6; r.vL *= 0.3; }
      r.yaw = wrapAngle(r.yaw + r.vyaw * dt); r.vyaw *= Math.exp(-dt * 3.5);
      r.pitch = clamp(r.pitch + r.vpitch * dt, -1.35, 1.35); r.vpitch *= Math.exp(-dt * 3.5);
      // the opening tilts down to frame the Moon; leaving home, ease back to the usual low view
      if (this.openTilt != null) {
        if (this.lastDrag) this.openTilt = null;
        else {
          const k = smoothstep(7.6, 8.8, r.L);
          r.pitch += (0.2 - this.openTilt) * (k - (this.openK ?? 0));
          this.openK = k;
          if (k >= 1) this.openTilt = null;
        }
      }
      // a slow, cinematic drift toward a view that shows each scale well, never while the user is steering
      if (performance.now() - (this.lastDrag || -1e9) > 4000) {
        const w = smoothstep(18.8, 20.2, r.L);
        const target = r.L < 22.4 ? 0.72 : lerp(0.72, 0.38, smoothstep(22.4, 23.6, r.L));
        r.pitch += (target - r.pitch) * w * (1 - Math.exp(-dt * 0.35));
      }
      this.roamFrame(this.frame, r);
      if (this.settle) {
        this.settle.t += dt;
        const k = smoothstep(0, this.settle.dur, this.settle.t);
        blendFrames(this.frame, this.settle.from, copyFrame(this._a, this.frame), k);
        if (k >= 1) this.settle = null;
      }
    } else if (this.mode === 'focus' || this.mode === 'fall') {
      const f = this.focus;
      if (this.mode === 'focus') {
        f.arriveT = (f.arriveT || 0) + dt;
        // as if gravity has hold of you: a very slow drift in, which any input takes over from
        if (f.drift) {
          if (f.touched) f.driftW *= Math.exp(-dt * 3);
          const k = smoothstep(0.4, 3.5, f.arriveT) * f.driftW;
          if (f.logD > f.driftTo) f.logD += (f.driftTo - f.logD) * (1 - Math.exp(-dt * 0.1)) * k;
        }
        f.logD += f.vD * dt; f.vD *= Math.exp(-dt * 3.4);
        if (f.logD < f.minD) {
          const over = f.minD - f.logD;
          f.logD = f.minD;
          // keep the speed: the fall carries it on
          if (f.vD < 0 && this.canFall(f.t)) this.emit('fallPush', over, f.vD);
          if (this.mode === 'focus') f.vD *= 0.2;
        }
        if (f.auto && f.vD > 0 && f.logD > f.autoD + 0.004) { this.releaseEarth(); return this.update(0); }
        if (f.logD > f.maxD) {
          // a continued push outwards lets go, like the x
          f.push = (f.push || 0) + Math.max(0, f.vD) * dt + (f.logD - f.maxD) * dt * 2;
          f.logD = f.maxD + (f.logD - f.maxD) * 0.6; f.vD *= 0.3;
          if (f.push > 0.09 && f.vD > 0.02) { f.push = 0; this.back(); return this.frame; }
        } else f.push = 0;
      }
      f.yaw = wrapAngle(f.yaw + f.vyaw * dt); f.vyaw *= Math.exp(-dt * 3.5);
      f.pitch = clamp(f.pitch + f.vpitch * dt, -1.35, 1.35); f.vpitch *= Math.exp(-dt * 3.5);
      this.focusFrame(this.frame, f);
    } else if (this.mode === 'flight') {
      const fl = this.flight;
      // a scroll inwards hurries the flight along
      fl.hurry *= Math.exp(-dt * 2.5);
      // led by a gesture, the fingers set the pace; left alone it still settles, gently
      const want = fl.led ? 0.5 + Math.min(3.2, fl.hurry * 4) : 1 + Math.min(1.6, fl.hurry * 2.5);
      fl.speed += (want - fl.speed) * (1 - Math.exp(-dt * 5));
      fl.out *= Math.exp(-dt * 1.5);
      fl.t += dt * fl.speed;
      if (fl.to.kind === 'focus') {
        // the destination keeps any zoom or drag made on the way, so arrival carries straight on
        const fs = fl.to.fs;
        fs.logD += fs.vD * dt; fs.vD *= Math.exp(-dt * 3.4);
        if (fs.logD < fs.minD) { fs.logD = fs.minD; if (!this.canFall(fs.t)) fs.vD *= 0.2; }
        if (fs.logD > fs.maxD) { fs.logD = fs.maxD; fs.vD = 0; }
        fs.yaw = wrapAngle(fs.yaw + fs.vyaw * dt); fs.vyaw *= Math.exp(-dt * 3.5);
        fs.pitch = clamp(fs.pitch + fs.vpitch * dt, -1.35, 1.35); fs.vpitch *= Math.exp(-dt * 3.5);
      }
      this.flightFrame(this.frame, fl);
      if (fl.t >= fl.dur) { this.flight = null; fl.onDone && fl.onDone(); }
    }
    return this.frame;
  }

  canFall(t) { return t.group === 'solar' || t.group === 'bh'; }

  // scrolling in towards a world you can fall into carries a little further, so one gesture is enough
  inGain(t) { return t.group === 'bh' ? 2.35 : this.canFall(t) ? 1.8 : 1; }

  // closest to home in roam: Earth is selected from exactly this view, so the next scroll falls in
  // zoom in on whatever is pointed at: a planet or moon is selected as part of the same gesture
  zoomTo(id) {
    if (id === this.selectedId) return;
    if (id === 'earth' && this.mode === 'roam' && this.canSelectEarthHere()) { this.selectEarth(Math.max(LMIN, this.roam.L)); return; }
    this.flyTo(id, { led: true });
  }
  canSelectEarthHere() {
    const r = this.roam, t = this.targets.get('earth');
    if (this.settle || r.L > 9.2) return false;
    const dRoam = Math.pow(10, SOLAR_CURVE.at(Math.max(LMIN, r.L))) * this.viewScale;
    const d0 = t.R + (dRoam - t.R) / this.viewScale;
    return Math.log(d0) < Math.log(RANGES.solar(t)[1] * t.R) - 0.15;
  }
  selectEarth(L = LMIN) {
    const r = this.roam, t = this.targets.get('earth');
    const dRoam = Math.pow(10, SOLAR_CURVE.at(L)) * this.viewScale;
    const d0 = t.R + (dRoam - t.R) / this.viewScale;
    const fs = this.defaultFocus(t);
    fs.yaw = r.yaw; fs.pitch = r.pitch; fs.vyaw = r.vyaw; fs.vpitch = r.vpitch;
    fs.logD = Math.log(d0);
    fs.auto = true; fs.autoD = fs.logD; fs.zoomed = true;
    // carry the speed: d(ln d)/dL along the curve, and the focus zoom is 2.2 times the roam zoom
    const slope = Math.log(10) * (SOLAR_CURVE.at(L + 0.01) - SOLAR_CURVE.at(L - 0.01)) / 0.02;
    fs.vD = r.vL * slope * dRoam / (dRoam - t.R + t.R * this.viewScale);
    this.savedRoam = { ...r, L, vL: 0, vyaw: 0, vpitch: 0 };
    r.L = L; r.vL = 0;
    this.focus = fs;
    this.mode = 'focus';
    this.selectedAt = performance.now();
    this.arrived(fs);
    this.emit('arrive', t, fs);
  }
  releaseEarth() {
    const fs = this.focus, t = fs.t, r = this.roam;
    const d = this.shownD(t, Math.exp(fs.logD));
    r.L = Math.max(LMIN, SOLAR_CURVE.inv(Math.log10(d / this.viewScale)));
    const slope = Math.log(10) * (SOLAR_CURVE.at(r.L + 0.01) - SOLAR_CURVE.at(r.L - 0.01)) / 0.02;
    r.vL = fs.vD * (d - t.R + t.R * this.viewScale) / d / slope;
    r.yaw = fs.yaw; r.pitch = fs.pitch; r.vyaw = fs.vyaw; r.vpitch = fs.vpitch;
    this.focus = null;
    this.mode = 'roam';
    this.emit('leave');
    this.emit('roam');
  }
}

export { starsToReal, realToStars, GC_STARS, SUN_REAL, anglesFrom };
