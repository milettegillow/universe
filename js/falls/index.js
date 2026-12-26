import * as THREE from '../vendor/three.module.min.js';
import { FullScreen, FS_VERT } from '../post.js';
import { clamp, smoothstep, smootherstep, lerp } from '../math.js';
import { texture } from '../textures.js';
import { FRAGMENTS } from './shaders.js';
import { WORLDS } from './worlds.js';

const V3 = (a) => new THREE.Vector3(...a);
const dirFrom = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
const ALT0 = 0.002;
const toZ = a => Math.asinh(a / ALT0);
const fromZ = z => ALT0 * Math.sinh(z);

// A grey, slightly red-capped stand-in for Charon, made here rather than borrowed from another body.
function charonTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 128);
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = new Float32Array(32 * 16).map(() => rnd());
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const fx = x / 8, fy = y / 8, ix = Math.floor(fx) % 32, iy = Math.min(15, Math.floor(fy));
    const v = n[iy * 32 + ix] * 0.5 + n[iy * 32 + (ix + 1) % 32] * 0.25 + n[Math.min(15, iy + 1) * 32 + ix] * 0.25;
    const lat = 1 - y / 128;
    const cap = Math.max(0, (lat - 0.82) / 0.18);
    let r = 120 + v * 50, gg = 116 + v * 46, b = 112 + v * 42;
    r = r * (1 - cap) + 110 * cap; gg = gg * (1 - cap) + 62 * cap; b = b * (1 - cap) + 48 * cap;
    const i = (y * 256 + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  t.userData.ready = true;
  return t;
}

function uniforms() {
  const u = {};
  const f = (k, v) => (u[k] = { value: v });
  ['uTime', 'uAspect', 'uTanHalf', 'uYaw', 'uPitch', 'uAlt', 'uR', 'uCover', 'uExposure', 'uSunSize', 'uHs', 'uAtmo', 'uFogDen',
    'uCloudBase', 'uCloudTop', 'uCloudCover', 'uCloudScale', 'uAmp', 'uScale', 'uSea', 'uTexOn', 'uParentOn', 'uParentAng', 'uParentRing',
    'uTexBias', 'uCloudMapOn', 'uMapSea', 'uVeil', 'uIce', 'uFloor', 'uWind', 'uLightScale', 'uGlowAmt', 'uDark', 'uLightning', 'uRing', 'uHeat'].forEach(k => f(k, 0));
  ['uSun', 'uSunCol', 'uSkyZen', 'uSkyHor', 'uFogCol', 'uCloudCol', 'uGroundA', 'uGroundB', 'uGroundC', 'uSeaCol', 'uParentDir', 'uParentTint',
    'uDeck0', 'uDeck1', 'uDeck2', 'uDeck3', 'uGlow'].forEach(k => f(k, new THREE.Vector3()));
  ['uFeat', 'uFeat2', 'uFeat3', 'uDeckAlt', 'uDeckScale', 'uDeckDen'].forEach(k => f(k, new THREE.Vector4()));
  f('uOffset', new THREE.Vector2()); f('uLand', new THREE.Vector2());
  f('tScene', null); f('uTex', null); f('uParentTex', null); f('uRingTex', null); f('uCloudTex', null);
  return u;
}

export class Falls {
  constructor(app) {
    this.app = app;
    this.active = null;
    this.mats = {};
    this.scale = 0.6;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u = uniforms();
    this.fs = new FullScreen(new THREE.MeshBasicMaterial());
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.charon = null;
    const ctl = app.ctl;
    ctl.on('fallPush', (over, vD) => {
      const t = ctl.focus?.t;
      if (!t || t.group !== 'solar' || !WORLDS[t.id] || this.active) return;
      // carry the zoom speed straight on: focus zoom is 2.2 per input, the fall 0.3
      this.begin(t, Math.min(0.6, Math.max(0.03, -vD * 0.136) + over));
    });
    ctl.on('fallInput', (kind, v) => {
      const F = this.active; if (!F || F.exiting) return;
      if (kind === 'zoom') F.v += -v * 0.3;
      if (kind === 'drag') { F.vyaw -= v[0] * 0.0035; F.vpitch += v[1] * 0.0028; }
    });
    ctl.on('exitFall', () => { if (this.active) this.active.exiting = 0.0001; });
    ctl.on('leave', () => this.end());
  }

  get cover() {
    const F = this.active;
    if (!F) return 0;
    const c = smoothstep(0.0, 0.05, F.d);
    return F.exiting ? c * (1 - smoothstep(0, 0.9, F.exiting)) : c;
  }

  setSize(w, h) {
    this.W = w; this.H = h;
    this.target.setSize(Math.max(1, Math.floor(w * this.scale)), Math.max(1, Math.floor(h * this.scale)));
  }

  material(T) {
    if (!this.mats[T]) this.mats[T] = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FS_VERT, fragmentShader: FRAGMENTS[T], depthTest: false, depthWrite: false });
    return this.mats[T];
  }

  begin(t, v) {
    const W = WORLDS[t.id];
    const ctl = this.app.ctl;
    ctl.mode = 'fall';
    // slots: stops, with facts in the gaps between them, then any left over before the first stop
    const stops = t.stops || [], facts = (t.facts || []).slice();
    const slots = [];
    const gaps = Math.max(0, stops.length - 1);
    const inGap = facts.splice(0, gaps);
    const before = facts;
    for (const f of before) slots.push({ fact: f });
    stops.forEach((s, i) => { slots.push({ stop: s, i }); if (i < inGap.length) slots.push({ fact: inGap[i] }); });
    const M = slots.length, w = 0.9 / M;
    slots.forEach((s, i) => { s.a = 0.04 + w * i; s.b = 0.04 + w * (i + 1); s.c = s.a + w * 0.35; });
    slots[M - 1].b = 9;
    // keyframes at each stop
    const keys = [];
    const stopSlots = slots.filter(s => s.stop);
    const k0 = { ...(W.keys?.[0] || {}) };
    keys.push({ d: 0, z: toZ(W.start), ...k0 });
    stopSlots.forEach(s => keys.push({ d: s.c, z: toZ(W.alts[s.i]), ...(W.keys?.[s.i] || {}) }));
    this.active = { t, W, slots, keys, d: 0.002, v, yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, exiting: 0, time: 0 };
    // textures, lazily
    const texName = W.tex || t.tex;
    this.u.uTex.value = texName ? texture(texName, { priority: 0 }) : this.black;
    if (W.parent) {
      if (W.parent.tex === 'charon') this.u.uParentTex.value = this.charon ||= charonTexture();
      else this.u.uParentTex.value = texture(W.parent.tex, { priority: 0 });
    }
    this.u.uCloudTex.value = W.cloudMap ? texture(W.cloudMap, { priority: 0 }) : this.black;
    if (W.ring || W.parent?.ring) this.u.uRingTex.value = texture('saturn-ring.png', { priority: 0 });
    this.fs.mesh.material = this.material(W.T);
  }

  end() {
    if (!this.active) return;
    this.active = null;
    // dispose of the scene we are no longer in
    for (const k in this.mats) this.mats[k].dispose();
    this.mats = {};
  }

  forceExit() {
    if (!this.active) return;
    this.end();
    this.app.ctl.mode = 'focus';
  }

  key(name, def) {
    const F = this.active, K = F.keys, d = F.d;
    const val = (k) => (k[name] !== undefined ? k[name] : undefined);
    // the value at each keyframe, carrying the last one forward
    let prev = null;
    for (let i = 0; i < K.length; i++) {
      const vi = val(K[i]);
      if (vi === undefined) continue;
      if (K[i].d >= d) {
        if (!prev) return vi;
        const s = smootherstep(prev.d, K[i].d, d);
        return lerp(prev.v, vi, s);
      }
      prev = { d: K[i].d, v: vi };
    }
    return prev ? prev.v : def;
  }

  update(dt) {
    const F = this.active;
    if (!F) return;
    const ctl = this.app.ctl;
    F.time += dt;
    if (F.exiting) {
      F.exiting += dt;
      if (F.exiting > 0.9) { this.end(); ctl.mode = 'focus'; ctl.back(); }
      return;
    }
    F.d += F.v * dt;
    F.v *= Math.exp(-dt * 2.6);
    if (F.d > 1.02) { F.d = 1.02; F.v = Math.min(0, F.v); }
    if (F.d < 0) {
      // climbed back out: hand the view back to the focused body
      const out = -F.v;
      this.end();
      ctl.mode = 'focus';
      ctl.focus.logD = ctl.focus.minD + 0.01;
      ctl.focus.vD = clamp(out * 3, 0.15, 0.6);
      return;
    }
    F.yaw += F.vyaw * dt; F.vyaw *= Math.exp(-dt * 3.2);
    F.pitch = clamp(F.pitch + F.vpitch * dt, -1.2, 1.2); F.vpitch *= Math.exp(-dt * 3.2);
    // drift back to the composed view when left alone
    F.pitch *= Math.exp(-dt * 0.15);
  }

  // look just below the horizon, whose dip depends on height; from far up, look down at the world
  basePitch(W, R, alt) {
    if (alt < 0 && W.T === 'D') {
      const dep = -alt;
      if (dep < (W.ice || 0)) return lerp(-0.05, -0.7, smoothstep(0, 3, dep));
      return lerp(-0.7, -0.2, smoothstep(W.ice, W.floor - 1, dep));
    }
    if (alt < 0 && W.T === 'B') return lerp(-0.14, -0.35, smoothstep(0, -1500, alt));
    if (alt < 0) return -0.25 + 0.1 * smoothstep(0, -300000, alt);
    const dip = Math.acos(R / (R + alt));
    const k = smoothstep(Math.log10(W.start), Math.log10(W.start) - 0.6, Math.log10(Math.max(1e-4, alt)));
    const min = W.T === 'B' ? 0.13 : W.T === 'A' ? 0.12 : (W.look ?? 0.07);
    return -Math.min(1.45, dip + lerp(1.0, min, smootherstep(0, 1, k)));
  }

  render(src, app) {
    const F = this.active;
    if (!F) return null;
    const W = F.W, t = F.t, U = this.u;
    const alt = fromZ(this.key('z', 0));
    U.tScene.value = src;
    U.uTime.value = F.time;
    U.uAspect.value = app.aspect;
    U.uTanHalf.value = Math.tan(app.fov * Math.PI / 360) * 1.15;
    U.uYaw.value = F.yaw + (W.yaw || 0);
    U.uPitch.value = clamp(this.basePitch(W, t.Rkm || t.R, alt) + this.key('pitch', 0) + F.pitch, -1.5, 1.4);
    U.uAlt.value = alt;
    U.uR.value = t.Rkm || t.R;
    U.uCover.value = this.cover;
    // light
    const sunEl = this.key('sunEl', W.sunEl ?? 0.55), sunAz = W.sunAz ?? -0.6;
    U.uSun.value.copy(dirFrom(sunAz, sunEl));
    const light = this.key('light', 1);
    U.uSunCol.value.set(1.0, 0.93, 0.82).multiplyScalar(light);
    U.uSunSize.value = W.sunSize ?? 0.0047;
    U.uExposure.value = this.key('exposure', W.exposure ?? 1);
    const dawn = this.key('dawn', 0);
    const sky = W.sky || [[0, 0, 0], [0, 0, 0]];
    U.uSkyZen.value.copy(V3(sky[0])); U.uSkyHor.value.copy(V3(sky[1]));
    if (W.dawnSky) { U.uSkyZen.value.lerp(V3(W.dawnSky[0]), dawn); U.uSkyHor.value.lerp(V3(W.dawnSky[1]), dawn); }
    if (dawn > 0) U.uSunCol.value.lerp(new THREE.Vector3(1.0, 0.6, 0.32), dawn * 0.8);
    U.uHs.value = W.hs ?? 10;
    U.uAtmo.value = (W.atmo ?? 0) * (W.skyBoost ?? 1);
    U.uFogDen.value = this.key('fogDen', W.fogDen ?? 0);
    U.uFogCol.value.copy(V3(W.fogCol || [0, 0, 0]));
    if (W.dawnFog) U.uFogCol.value.lerp(V3(W.dawnFog), dawn);
    // clouds
    const c = W.clouds;
    U.uCloudCover.value = c ? c.cover : 0;
    if (c) { U.uCloudBase.value = c.base; U.uCloudTop.value = c.top; U.uCloudCol.value.copy(V3(c.col)); U.uCloudScale.value = c.scale; }
    // ground
    const g = W.ground || [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    U.uGroundA.value.copy(V3(g[0])); U.uGroundB.value.copy(V3(g[1])); U.uGroundC.value.copy(V3(g[2]));
    U.uAmp.value = W.amp ?? 0.2; U.uScale.value = W.scale ?? 5;
    U.uSea.value = W.sea ? 1 : 0; U.uSeaCol.value.copy(V3(W.seaCol || [0, 0, 0]));
    U.uFeat.value.set(W.craters || 0, W.delta || 0, W.shore || 0, W.cracks || 0);
    if (W.T === 'C') {
      U.uFeat2.value.set(0, W.sunHidden || 0, 0, this.key('rain', 0));
      U.uFeat3.value.set(W.glacier || 0, c ? c.dens : 0, c ? c.fog : 0, W.ridges || 0);
    } else {
      U.uFeat2.value.set(this.key('lava', 0), this.key('plumes', 0), W.geysers || 0, 0);
      U.uFeat3.value.set(W.glacier || 0, this.key('aurora', 0), W.haze || 0, W.ridges || 0);
    }
    U.uOffset.value.set(this.key('offX', 0), 0);
    const tex = U.uTex.value;
    U.uTexOn.value = tex && tex !== this.black && tex.userData?.ready ? 1 : 0;
    U.uLand.value.set(...(W.land || [0, 0]));
    U.uTexBias.value = W.texBias || 0; U.uMapSea.value = W.mapSea ? 1 : 0; U.uVeil.value = W.veil || 0;
    const ctx = U.uCloudTex.value;
    U.uCloudMapOn.value = ctx && ctx !== this.black && ctx.userData?.ready ? 1 : 0;
    const P = W.parent;
    U.uParentOn.value = P && U.uParentTex.value?.userData?.ready ? 1 : 0;
    if (P) {
      U.uParentDir.value.copy(dirFrom(P.az, P.el)); U.uParentAng.value = P.ang; U.uParentRing.value = P.ring && U.uRingTex.value?.userData?.ready ? 1 : 0;
      U.uParentTint.value.copy(V3(P.tint || [1, 1, 1]));
    }
    U.uIce.value = W.ice || 0; U.uFloor.value = W.floor || 0;
    U.uHeat.value = W.T === 'A' ? this.key('heat', 0) : this.key('glints', 0);
    // gas giants
    if (W.decks) {
      const k = W.decks;
      U.uDeckAlt.value.set(...k.alt); U.uDeckScale.value.set(...k.scale); U.uDeckDen.value.set(...k.den);
      U.uDeck0.value.copy(V3(k.col[0])); U.uDeck1.value.copy(V3(k.col[1])); U.uDeck2.value.copy(V3(k.col[2])); U.uDeck3.value.copy(V3(k.col[3]));
      U.uWind.value = W.wind; U.uLightScale.value = W.lightScale; U.uGlow.value.copy(V3(W.glow));
      U.uGlowAmt.value = this.key('glowAmt', 0); U.uLightning.value = this.key('lightning', 0);
      U.uRing.value = W.ring && U.uRingTex.value?.userData?.ready ? 1 : 0;
      // then black
      U.uDark.value = 1 - smoothstep(0.9, 1.0, F.d);
    }
    const want = app.quality < 0.75 ? 0.45 : 0.6;
    if (Math.abs(want - this.scale) > 0.01) { this.scale = want; this.setSize(this.W, this.H); }
    this.fs.render(app.renderer, this.target);
    return this.target.texture;
  }

  updateText(ui) {
    const F = this.active;
    if (!F) return;
    if (F.exiting) { ui.setBlock(null, ''); return; }
    const s = F.slots.find(s => F.d >= s.a && F.d < s.b);
    if (!s) { ui.setBlock(null, ''); return; }
    const key = F.t.id + '-slot-' + F.slots.indexOf(s);
    if (s.stop) ui.setBlock(key, ui.stopBlock(s.stop));
    else ui.setBlock(key, ui.lineBlock(s.fact, false));
  }
}
