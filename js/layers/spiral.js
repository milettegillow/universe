import * as THREE from '../vendor/three.module.min.js';
import { rng, gauss } from '../math.js';

// Particle galaxy builder shared by the Milky Way, Andromeda and Triangulum.
// Positions are in the given unit (kly for the Milky Way), disc in the XZ plane.

const vert = /* glsl */`
attribute vec3 aColor; attribute float aSize;
uniform float uScale; uniform float uWeight; uniform float uNear; uniform float uGain; uniform float uPr; uniform float uMaxPx; uniform float uBig; uniform float uFarBoost;
varying vec3 vC; varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 1e-6);
  float px = aSize * uScale / depth;
  float a = 1.0;
  if (px < 1.2){ a = (px * px) / 1.44 + px * uFarBoost; px = 1.2; }
  float cap = aSize > uBig ? uMaxPx * 6.0 : uMaxPx;
  if (px > cap){ a *= (cap * cap) / (px * px); px = cap; }
  gl_PointSize = px * uPr;
  a *= smoothstep(uNear * 0.3, uNear, length(mv.xyz));
  vA = a * uWeight;
  vC = aColor * uGain;
}`;
const frag = /* glsl */`
varying vec3 vC; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float r2 = dot(q, q) * 4.0; float a = exp(-r2 * 4.0) * vA; if (a < 0.00002) discard; gl_FragColor = vec4(vC * a, 1.0); }`;
const dustFrag = /* glsl */`
varying vec3 vC; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float r2 = dot(q, q) * 4.0; float a = exp(-r2 * 3.0) * vA; if (a < 0.002) discard; gl_FragColor = vec4(vC * a, 1.0); }`;

export function particleMaterial(u, dust = false) {
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: vert, fragmentShader: dust ? dustFrag : frag,
    transparent: true, depthWrite: false, depthTest: false,
    blending: dust ? THREE.CustomBlending : THREE.AdditiveBlending,
    ...(dust ? { blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor } : {}),
  });
}

export function pointsFrom(arr, u, dust = false, scale = 1) {
  const n = arr.length / 7;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = arr[i * 7] * scale; pos[i * 3 + 1] = arr[i * 7 + 1] * scale; pos[i * 3 + 2] = arr[i * 7 + 2] * scale;
    col[i * 3] = arr[i * 7 + 3]; col[i * 3 + 1] = arr[i * 7 + 4]; col[i * 3 + 2] = arr[i * 7 + 5]; size[i] = arr[i * 7 + 6] * scale;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const p = new THREE.Points(g, particleMaterial(u, dust));
  p.frustumCulled = false;
  return p;
}

const YOUNG = [0.62, 0.76, 1.0], MID = [1.0, 0.9, 0.78], OLD = [1.0, 0.72, 0.42], PINK = [1.0, 0.42, 0.6];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function buildSpiral(opts) {
  const o = Object.assign({
    seed: 1, radius: 50, scaleLen: 11, thick: 0.35, arms: [[0, 1], [Math.PI, 1], [Math.PI / 2, 0.5], [Math.PI * 1.5, 0.5]],
    pitch: 13, r0: 9, armWidth: 2.2, nDisc: 140000, nBar: 20000, nBulge: 26000, nDust: 30000, nNeb: 1100, nHaze: 9000,
    barLen: 15, barAngle: 0.47, bulge: 3.4, starSize: 0.035, gain: 1, ring: 0, coreGold: 1,
  }, opts);
  const r = rng(o.seed);
  const k = 1 / Math.tan(o.pitch * Math.PI / 180);
  const armAngle = (rad, a0) => a0 + Math.log(Math.max(rad, 0.5) / o.r0) * k;
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  // irregularity: each arm wobbles and breaks up a little
  const wob = o.arms.map(() => [r() * 6.28, r() * 6.28, 0.12 + r() * 0.12]);
  const armStrength = (rad, th, offset = 0) => {
    let best = 0;
    o.arms.forEach(([a0, amp], i) => {
      const w0 = wob[i];
      const wiggle = Math.sin(rad * 0.21 + w0[0]) * w0[2] + Math.sin(rad * 0.53 + w0[1]) * 0.06;
      const d = wrap(th - armAngle(rad, a0) - offset - wiggle) * rad;
      const w = o.armWidth * (0.6 + rad / o.radius);
      const breakup = 0.65 + 0.35 * Math.sin(rad * 0.9 + w0[0] * 3 + i);
      best = Math.max(best, amp * breakup * Math.exp(-(d * d) / (2 * w * w)));
    });
    if (o.ring) best = Math.max(best, Math.exp(-Math.pow((rad - o.ring) / (o.armWidth * 1.4), 2)) * 0.85);
    return best * smoothstepJS(o.barLen * 0.55, o.barLen * 0.9, rad);
  };
  const stars = [], dust = [], neb = [], glow = [];
  const push = (arr, x, y, z, c, s, b = 1) => arr.push(x, y, z, c[0] * b, c[1] * b, c[2] * b, s);
  const discR = () => -o.scaleLen * Math.log(1 - r() * 0.985) + 0.8;

  // resolved disc stars, clumped along the arms
  let made = 0, guard = 0;
  while (made < o.nDisc && guard++ < o.nDisc * 10) {
    const rad = discR();
    if (rad > o.radius) continue;
    const th = r() * Math.PI * 2;
    const arm = armStrength(rad, th);
    if (r() > 0.22 + 0.78 * arm) continue;
    const h = gauss(r) * o.thick * (0.5 + 0.7 * (1 - arm)) * (0.8 + 0.6 * rad / o.radius);
    const young = arm * r();
    const c = young > 0.5 ? mix3(MID, YOUNG, Math.min(1, (young - 0.5) * 2.5)) : mix3(OLD, MID, Math.min(1, rad / (o.radius * 0.55)));
    const bright = (0.5 + 1.1 * arm) * (young > 0.75 ? 1.7 : 1) * (0.6 + 0.8 * Math.exp(-rad / o.scaleLen)) * (0.4 + Math.pow(r(), 3) * 2.2);
    push(stars, Math.cos(th) * rad, h, -Math.sin(th) * rad, c, o.starSize * (0.6 + r() * 1.2), bright * 1.1 * o.gain);
    made++;
  }
  // unresolved starlight: large faint particles that give the disc a smooth glow
  for (let i = 0; i < o.nHaze; i++) {
    const rad = discR();
    if (rad > o.radius) { i--; continue; }
    const th = r() * Math.PI * 2;
    const arm = armStrength(rad, th);
    const c = mix3(OLD, MID, Math.min(1, rad / o.radius + arm * 0.5));
    push(glow, Math.cos(th) * rad, gauss(r) * o.thick * 0.6, -Math.sin(th) * rad, c, o.armWidth * (0.6 + r() * 0.6), (0.03 + 0.07 * arm) * Math.exp(-rad / (o.scaleLen * 1.6)) * o.gain * 0.55);
  }
  // bar
  for (let i = 0; i < o.nBar; i++) {
    const x = gauss(r) * o.barLen * 0.34, z = gauss(r) * o.barLen * 0.1, y = gauss(r) * o.barLen * 0.04;
    const ca = Math.cos(o.barAngle), sa = Math.sin(o.barAngle);
    push(stars, x * ca - z * sa, y, x * sa + z * ca, mix3(OLD, MID, r() * 0.35), o.starSize * 1.1, (0.7 + r()) * o.gain);
  }
  // bulge
  for (let i = 0; i < o.nBulge; i++) {
    const rr = Math.abs(gauss(r)) * o.bulge;
    const u = r() * 2 - 1, ph = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    push(stars, s * Math.cos(ph) * rr, u * rr * 0.6, s * Math.sin(ph) * rr, mix3(OLD, [1.0, 0.82, 0.56], r()), o.starSize * 1.2, (0.9 + 1.8 * Math.exp(-rr / o.bulge)) * o.gain * o.coreGold);
  }
  // dust lanes on the inner edges of the arms, and around the bar
  let dm = 0; guard = 0;
  while (dm < o.nDust && guard++ < o.nDust * 12) {
    const rad = 2 + r() * (o.radius * 0.85);
    const th = r() * Math.PI * 2;
    const arm = armStrength(rad, th, -0.13);
    if (r() > 0.05 + arm * 0.95) continue;
    const h = gauss(r) * o.thick * 0.22;
    const a = (0.07 + 0.16 * arm) * (0.5 + 0.5 * r());
    push(dust, Math.cos(th) * rad, h, -Math.sin(th) * rad, [a * 0.8, a * 1.0, a * 1.25], o.armWidth * (0.25 + r() * 0.35), 1);
    dm++;
  }
  // pink star-forming regions and young blue clusters
  let nm = 0; guard = 0;
  while (nm < o.nNeb && guard++ < o.nNeb * 50) {
    const rad = o.barLen * 0.7 + r() * (o.radius * 0.8);
    const th = r() * Math.PI * 2;
    const arm = armStrength(rad, th, 0.02);
    if (arm < 0.5 || r() > arm) continue;
    const h = gauss(r) * o.thick * 0.25;
    const big = Math.pow(r(), 2);
    const jr = rad + gauss(r) * o.armWidth * 0.5, jt = th + gauss(r) * 0.04;
    const x = Math.cos(jt) * jr, z = -Math.sin(jt) * jr;
    push(neb, x, h, z, mix3(PINK, [1.0, 0.6, 0.72], r() * 0.5), o.armWidth * (0.03 + big * 0.12), (0.3 + 0.9 * r()) * o.gain);
    if (r() < 0.6) push(neb, x + gauss(r) * 0.3, h, z + gauss(r) * 0.3, YOUNG, o.armWidth * 0.03, 1.6 * o.gain);
    nm++;
  }
  // golden core glow
  for (let i = 0; i < 60; i++) {
    const rr = Math.abs(gauss(r)) * o.bulge * 0.5;
    const ph = r() * Math.PI * 2;
    push(glow, Math.cos(ph) * rr, gauss(r) * rr * 0.35, Math.sin(ph) * rr, [1.0, 0.74, 0.4], o.bulge * (0.9 + r() * 1.6), 0.09 * o.gain * o.coreGold);
  }
  return { stars, dust, neb, glow };
}
const smoothstepJS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return 0.35 + 0.65 * t * t * (3 - 2 * t); };

export function spiralGroup(opts, u) {
  const d = buildSpiral(opts);
  const g = new THREE.Group();
  const k = opts.scale || 1;
  const stars = pointsFrom(d.stars, u, false, k);
  const dust = pointsFrom(d.dust, u, true, k);
  const neb = pointsFrom(d.neb, u, false, k);
  const glow = pointsFrom(d.glow, u, false, k);
  glow.renderOrder = 0; stars.renderOrder = 1; dust.renderOrder = 2; neb.renderOrder = 3;
  g.add(glow, stars, dust, neb);
  return g;
}

export function makeUniforms(extra = {}) {
  return Object.assign({
    uScale: { value: 500 }, uWeight: { value: 1 }, uNear: { value: 0 }, uGain: { value: 1 },
    uPr: { value: Math.min(1.5, devicePixelRatio) }, uMaxPx: { value: 9 }, uBig: { value: 1e9 }, uFarBoost: { value: 0 },
  }, extra);
}
