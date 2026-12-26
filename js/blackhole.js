import * as THREE from './vendor/three.module.min.js';
import { FullScreen, FS_VERT } from './post.js';
import { NOISE, STARFIELD } from './glsl.js';
import { clamp, smoothstep, smootherstep, formatDilation } from './math.js';
import { offsetFrom } from './controller.js';
import { LY } from './data.js';

// Light paths around a non-rotating black hole, integrated per pixel.
// Units: Schwarzschild radius = 1. Photon orbits obey d2x/dl2 = -1.5 h^2 x / r^5.

const frag = /* glsl */`
precision highp float;
uniform samplerCube uEnv; uniform float uEnvReady; uniform sampler2D tScene; uniform float uSceneMix;
uniform vec3 uCam; uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform float uTanHalf; uniform float uAspect;
uniform float uTime; uniform float uDisc; uniform float uDiscIn; uniform float uDiscOut; uniform float uDiscGain;
uniform vec4 uComp; uniform float uFade; uniform float uEnvGain; uniform vec3 uTint; uniform float uSteps; uniform float uJet;
uniform mat3 uEnvRot; uniform float uGlow;
varying vec2 vUv;
${NOISE}
${STARFIELD}

vec3 envSample(vec3 d){
  vec3 e = uEnvReady > 0.5 ? textureCube(uEnv, uEnvRot * d).rgb * uEnvGain : vec3(0.0);
  return e + starfield(d) * 0.55;
}

vec3 background(vec3 d){
  vec3 env = envSample(d);
  if (uSceneMix > 0.001){
    float z = dot(d, uFwd);
    if (z > 0.05){
      vec2 p = vec2(dot(d, uRight) / (z * uTanHalf * uAspect), dot(d, uUp) / (z * uTanHalf));
      vec2 uv = p * 0.5 + 0.5;
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0){
        float edge = smoothstep(0.0, 0.04, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
        return mix(env, texture2D(tScene, uv).rgb, uSceneMix * edge);
      }
    }
  }
  return env;
}

// warm blackbody-like ramp, x around 1 for the inner disc
vec3 ramp(float x){
  vec3 c = mix(vec3(0.55, 0.12, 0.02), vec3(1.0, 0.45, 0.12), smoothstep(0.15, 0.55, x));
  c = mix(c, vec3(1.0, 0.82, 0.55), smoothstep(0.5, 1.0, x));
  c = mix(c, vec3(1.0, 0.97, 0.92), smoothstep(1.0, 1.7, x));
  c = mix(c, vec3(0.8, 0.88, 1.0), smoothstep(1.9, 3.2, x));
  return c;
}

vec4 discAt(vec3 p, vec3 v){
  float r = length(p.xz);
  if (r < uDiscIn || r > uDiscOut) return vec4(0.0);
  float phi = atan(p.z, p.x);
  float omega = 2.2 * pow(r, -1.5);
  // two phases so the shear never winds up forever
  float P = 18.0;
  float t1 = mod(uTime, P), t2 = mod(uTime + P * 0.5, P);
  float w = abs(t1 / P * 2.0 - 1.0);
  float a1 = phi + omega * t1 * 3.0, a2 = phi + omega * t2 * 3.0;
  float lr = log(r);
  float n1 = fbm(vec3(cos(a1) * 2.2, sin(a1) * 2.2, lr * 7.0)) ;
  float n2 = fbm(vec3(cos(a2) * 2.2, sin(a2) * 2.2, lr * 7.0 + 3.0));
  float n = mix(n1, n2, w);
  float streak = fbm(vec3(cos(phi * 1.0 + omega * uTime) * 6.0, sin(phi + omega * uTime) * 6.0, lr * 22.0));
  float prof = pow(uDiscIn / r, 0.75) * pow(max(0.0, 1.0 - sqrt(uDiscIn * 0.98 / r)), 0.25);
  float edge = smoothstep(uDiscIn, uDiscIn * 1.12, r) * (1.0 - smoothstep(uDiscOut * 0.55, uDiscOut, r));
  float dens = edge * (0.45 + 0.9 * n) * (0.65 + 0.7 * streak);
  // Doppler beaming and gravitational redshift
  vec3 vdir = normalize(vec3(-p.z, 0.0, p.x));
  float beta = clamp(sqrt(0.5 / max(r - 1.0, 0.05)), 0.0, 0.75);
  float gam = 1.0 / sqrt(1.0 - beta * beta);
  float cosT = dot(vdir, -normalize(v));
  float g = 1.0 / (gam * (1.0 - beta * cosT));
  g *= sqrt(max(0.0, 1.0 - 1.0 / r));
  float I = prof * dens * pow(g, 3.5) * uDiscGain;
  vec3 col = ramp(prof * 2.2 * g) * I;
  float a = clamp(dens * 0.9 * smoothstep(0.0, 0.25, prof * 4.0), 0.0, 0.96);
  return vec4(col, a);
}

void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uFwd + uRight * ndc.x * uTanHalf * uAspect + uUp * ndc.y * uTanHalf);
  vec3 pos = uCam;
  float rc = length(pos);
  vec3 col = vec3(0.0); float alpha = 0.0;
  float R0 = 70.0;
  vec3 vel = dir;
  bool captured = false;
  float glow = 0.0;
  float tca = -dot(pos, dir);
  vec3 cpt = pos + dir * tca;
  float b = length(cpt);
  if (rc > R0){
    if (tca < 0.0 || b > R0){
      // weak field: bend toward the hole by 2 / b
      float ang = 2.0 / max(b, 1.0);
      vec3 n = normalize(-cpt);
      vec3 d2 = normalize(dir * cos(ang) + n * sin(ang));
      vec3 bg = background(d2);
      gl_FragColor = vec4(bg * (1.0 - uFade), 1.0);
      return;
    }
    pos += dir * (tca - sqrt(max(0.0, R0 * R0 - b * b)));
  }
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  float dmin = 1e9;
  int N = int(uSteps);
  for (int i = 0; i < 520; i++){
    if (i >= N) break;
    float r = length(pos);
    if (r < 1.0){ captured = true; break; }
    float dt = clamp(0.06 * r * r / (r + 1.5), 0.012, 2.5);
    vec3 acc = -1.5 * h2 * pos / pow(r, 5.0);
    vec3 prev = pos;
    vel += acc * dt;
    pos += vel * dt;
    if (uDisc > 0.5 && prev.y * pos.y < 0.0){
      float t = prev.y / (prev.y - pos.y);
      vec3 hit = mix(prev, pos, t);
      vec4 dc = discAt(hit, vel);
      col += (1.0 - alpha) * dc.rgb * dc.a;
      alpha += (1.0 - alpha) * dc.a;
      if (alpha > 0.985) break;
    }
    if (uComp.w > 0.0){
      float dc = length(pos - uComp.xyz) - uComp.w;
      dmin = min(dmin, dc);
      if (dc < 0.0){
        vec3 nrm = normalize(pos - uComp.xyz);
        float lim = 0.55 + 0.45 * abs(dot(nrm, normalize(vel)));
        col += (1.0 - alpha) * vec3(0.85, 0.92, 1.0) * 9.0 * lim;
        alpha = 1.0; break;
      }
    }
    if (r > R0 + 2.0 && dot(pos, vel) > 0.0) break;
  }
  if (!captured && alpha < 0.999){
    vec3 bg = background(normalize(vel));
    col += (1.0 - alpha) * bg;
  }
  if (uComp.w > 0.0) col += vec3(0.6, 0.75, 1.0) * exp(-max(dmin, 0.0) / (uComp.w * 1.4)) * 0.9 * (1.0 - alpha * 0.5);
  // relativistic jet, faint, along the axis (M87)
  if (uJet > 0.0){
    vec3 ax = vec3(0.0, 1.0, 0.0);
    float along = dot(cpt, ax);
    float rad = length(cpt - ax * along);
    float j = exp(-rad / (2.0 + abs(along) * 0.08)) * smoothstep(4.0, 30.0, abs(along)) * exp(-abs(along) / 400.0);
    col += vec3(0.55, 0.7, 1.0) * j * uJet * (tca > 0.0 ? 1.0 : 0.0);
  }
  // a breath of warm light just outside the shadow's edge (impact parameter 2.6)
  if (uGlow > 0.001){
    float e = max(b - 2.62, 0.0);
    col += vec3(0.815, 0.579, 0.275) * uGlow * smoothstep(2.35, 2.75, b) * (exp(-e / 0.7) * 0.55 + exp(-e / 4.0) * 0.18);
  }
  gl_FragColor = vec4(col * uTint * (1.0 - uFade), 1.0);
}`;

const CFG = {
  'gaia-bh21': { disc: 0, layer: 'stars', comp: true, envGain: 1.0, tint: [1, 1, 1] },
  'sagittarius-a': { disc: 1, din: 3, dout: 16, gain: 5.5, layer: 'galaxy', envGain: 0.03, near: 0.35, tint: [1, 1, 1] },
  m87: { disc: 1, din: 3, dout: 20, gain: 6.0, layer: 'galaxies', envGain: 0.022, near: 0.004, jet: 0.25, tint: [1, 0.98, 0.95] },
};
const UNIT = { stars: LY, galaxy: LY * 1e3, galaxies: LY * 1e6 };

export class BlackHole {
  constructor(app) {
    this.app = app;
    this.scale = 0.75;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(1e-6, 1e7, this.cubeRT);
    this.envFor = null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uEnv: { value: this.cubeRT.texture }, uEnvReady: { value: 0 }, tScene: { value: null }, uSceneMix: { value: 0 },
        uCam: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() },
        uTanHalf: { value: 0.46 }, uAspect: { value: 1 }, uTime: { value: 0 }, uDisc: { value: 1 }, uDiscIn: { value: 3 }, uDiscOut: { value: 16 },
        uDiscGain: { value: 2 }, uComp: { value: new THREE.Vector4() }, uFade: { value: 0 }, uEnvGain: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        uSteps: { value: 360 }, uJet: { value: 0 }, uEnvRot: { value: new THREE.Matrix3() }, uGlow: { value: 0 },
      },
      vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false,
    });
    this.fs = new FullScreen(this.mat);
    this.fall = null;
    this.time = 0;

    const ctl = app.ctl;
    ctl.on('fallPush', (over, vD) => {
      const t = ctl.focus?.t;
      if (!t || t.group !== 'bh' || this.fall) return;
      ctl.mode = 'fall';
      this.fall = { depth: 0.002, v: Math.min(0.5, Math.max(0.03, -(vD || 0) * 0.136) + over * 0.6), exiting: false, look: 0, held: 0 };
    });
    ctl.on('fallInput', (kind, v) => {
      if (!this.fall) return;
      if (kind === 'zoom') this.fall.v += -v * 0.3;
      if (kind === 'drag') { ctl.focus.vyaw -= v[0] * 0.004; ctl.focus.vpitch += v[1] * 0.003; }
    });
    ctl.on('exitFall', () => { if (this.fall) this.fall.exiting = true; });
    ctl.on('leave', () => { this.fall = null; });
  }

  setSize(w, h) {
    this.W = w; this.H = h;
    this.target.setSize(Math.max(1, Math.floor(w * this.scale)), Math.max(1, Math.floor(h * this.scale)));
  }

  // distance above the horizon while falling, r - 1 in Schwarzschild radii, for the clock
  fallX() {
    const d = clamp(this.fall.depth, 0, 1), m = Math.exp(this.app.ctl.focus.minD) - 1;
    return m * Math.pow(10, -19 * Math.pow(d, 1.6));
  }
  // and the distance the picture is drawn from: float precision stops well short of the clock
  visR() {
    const d = clamp(this.fall.depth, 0, 1), m = Math.exp(this.app.ctl.focus.minD) - 1;
    return 1 + Math.max(2.5e-4, m * Math.pow(10, -5.4 * d * d));
  }

  update(dt) {
    this.time += dt;
    const ctl = this.app.ctl;
    if (!this.fall || ctl.mode !== 'fall') return;
    const F = this.fall;
    if (F.exiting) {
      F.v = 0;
      F.depth -= dt * Math.max(0.25, F.depth * 0.9);
      if (F.depth <= 0) { this.fall = null; ctl.mode = 'focus'; ctl.focus.logD = ctl.focus.minD + 0.05; ctl.back(); return; }
    } else {
      F.depth += F.v * dt;
      F.v *= Math.exp(-dt * 2.4);
      if (F.depth > 1.15) { F.depth = 1.15; F.v = Math.min(F.v, 0); }
      // hold on black before the last line
      F.held = F.depth > 1.02 ? F.held + dt : 0;
      if (F.depth < 0) {
        this.fall = null; ctl.mode = 'focus'; ctl.focus.logD = ctl.focus.minD + 0.02; ctl.focus.vD = Math.max(0.3, -F.v * 4); return;
      }
    }
  }

  cover(f) {
    if (this.fall) return 1;
    return f.layers.bh.w > 0.995 && this.envFor === f.layers.bh.id ? 1 : 0;
  }

  capture(id, f) {
    const app = this.app, r = app.renderer, cfg = CFG[id];
    const layer = app.layers[cfg.layer];
    const t = app.ctl.targets.get(id);
    const local = app.ctl.posIn(t, cfg.layer);
    // clear the faces
    for (let i = 0; i < 6; i++) { r.setRenderTarget(this.cubeRT, i); r.setClearColor(0, 1); r.clear(true, true, false); }
    const saved = { w: layer.weight.value, halo: layer.halo?.visible, ga: layer.glowU ? [layer.glowU.uGA0.value, layer.glowU.uGA1.value] : null };
    layer.weight.value = 1;
    // no hover light in the captured sky
    if (layer.halo) layer.halo.visible = false;
    if (layer.glowU) { layer.glowU.uGA0.value = 0; layer.glowU.uGA1.value = 0; }
    const frame = { pos: local, dist: 1e-9, offset: new THREE.Vector3(0, 0, 1), near: null, wake: 0, hide: null };
    layer.update(frame, 0);
    const u = layer.u;
    let savedScale, savedNear, savedMax;
    if (u) { savedScale = u.uScale.value; savedNear = u.uNear.value; savedMax = u.uMaxPx.value; u.uScale.value = 256; u.uNear.value = cfg.near || 0; u.uMaxPx.value = 3; }
    this.cubeCam.position.set(0, 0, 0);
    this.cubeCam.near = 1e-9; this.cubeCam.far = 1e9;
    for (const c of this.cubeCam.children) { c.near = id === 'm87' ? 1e-4 : 1e-3; c.far = 1e7; c.updateProjectionMatrix(); }
    const ac = r.autoClear; r.autoClear = false;
    if (cfg.layer === 'stars') {
      layer.skyWeight.value = 1;
      layer.sky.position.set(0, 0, 0); layer.sky.scale.setScalar(1e5);
      this.cubeCam.update(r, layer.skyScene);
    }
    this.cubeCam.update(r, layer.scene);
    r.autoClear = ac;
    if (u) { u.uScale.value = savedScale; u.uNear.value = savedNear; u.uMaxPx.value = savedMax; }
    layer.weight.value = saved.w;
    if (layer.halo) layer.halo.visible = saved.halo;
    if (saved.ga) { layer.glowU.uGA0.value = saved.ga[0]; layer.glowU.uGA1.value = saved.ga[1]; }
    this.envFor = id;
    this.mat.uniforms.uEnvReady.value = 1;
  }

  render(f, src, app) {
    const bh = f.layers.bh;
    if (!(bh.w > 0.002) && !this.fall) return null;
    const id = bh.id || app.ctl.focus?.t.id;
    const cfg = CFG[id];
    if (!cfg) return null;
    if (this.envFor !== id) this.capture(id, f);
    const U = this.mat.uniforms;
    const t = app.ctl.targets.get(id);
    const layer = app.layers[cfg.layer];
    // camera relative to the hole, in Schwarzschild radii, straight from the frame
    const lf = f.layers[cfg.layer];
    const offset = offsetFrom(f.yaw, f.pitch);
    const bhLocal = app.ctl.posIn(t, cfg.layer);
    const rel = lf.pos.clone().sub(bhLocal).addScaledVector(offset, lf.dist).multiplyScalar(UNIT[cfg.layer] / t.rs);
    const fwd = offset.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    let fade = 0;
    if (this.fall) {
      const d = this.fall.depth;
      rel.copy(offset).multiplyScalar(this.visR());
      // turn round, slowly, to watch the universe shrink into a circle of light behind you
      const look = smootherstep(0.12, 0.5, d);
      const q = new THREE.Quaternion().setFromAxisAngle(up, Math.PI * look);
      fwd.applyQuaternion(q); right.applyQuaternion(q);
      fade = smoothstep(0.9, 1.0, d);
    }
    U.uCam.value.copy(rel);
    U.uRight.value.copy(right); U.uUp.value.copy(up); U.uFwd.value.copy(fwd);
    U.uTanHalf.value = Math.tan(app.fov * Math.PI / 360);
    U.uAspect.value = app.aspect;
    U.uTime.value = this.time;
    U.uDisc.value = cfg.disc; U.uDiscIn.value = cfg.din || 3; U.uDiscOut.value = cfg.dout || 16; U.uDiscGain.value = cfg.gain || 2;
    U.uEnvGain.value = cfg.envGain; U.uTint.value.set(...cfg.tint); U.uJet.value = cfg.jet || 0;
    U.uFade.value = fade;
    U.uGlow.value = this.fall ? 0 : (this.glow || 0) * (cfg.comp ? 0.3 : 1);
    const sceneMix = this.fall ? 0 : clamp(1 - (bh.w - 0.6) / 0.4, 0, 1);
    U.uSceneMix.value = this.cover(f) ? 0 : sceneMix;
    U.tScene.value = src;
    if (cfg.comp) {
      // a small white dwarf, drawn close so that its light visibly bends round the hole
      const a = this.time * 0.07, R = 9.5, inc = 0.42;
      U.uComp.value.set(Math.cos(a) * R, Math.sin(a) * R * Math.sin(inc), Math.sin(a) * R * Math.cos(inc), 0.32);
    } else U.uComp.value.set(0, 0, 0, 0);
    const r = rel.length();
    U.uSteps.value = r < 3 ? 520 : app.quality < 0.8 ? 260 : 380;
    const want = app.quality < 0.75 ? 0.55 : r < 4 ? 0.65 : 0.75;
    // never change picture quality in the middle of a flight
    if (app.ctl.mode !== 'flight' && Math.abs(want - this.scale) > 0.01) { this.scale = want; this.setSize(this.W, this.H); }
    this.fs.render(app.renderer, this.target);
    return this.target.texture;
  }

  // the single text block while near a black hole
  textFor(ui, fs) {
    const t = fs.t;
    const r = Math.exp(fs.logD);
    const def = Math.exp(fs.maxD) > 60 ? 26 : 15;
    if (r > def * 0.82) { ui.setBlock(t.id, ui.focusBlock(t, t.line)); return true; }
    if (r > def * 0.55) { ui.setBlock(t.id + '-fact', ui.focusBlock(t, t.facts[0])); return true; }
    ui.setBlock(t.id + '-dil', ui.lineBlock(formatDilation(r)));
    return true;
  }

  fallText(ui) {
    if (!this.fall) return false;
    const d = this.fall.depth;
    if (d > 1.02 && this.fall.held > 2.6) ui.setBlock('bh-end', ui.lineBlock('Nobody knows what happens next.'));
    else if (d > 0.9) ui.setBlock(null, '');
    else { const x = this.fallX(); ui.setBlock('bh-dil', ui.lineBlock(formatDilation(1 + x, x))); }
    return true;
  }
}
