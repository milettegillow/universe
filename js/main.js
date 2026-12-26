import * as THREE from './vendor/three.module.min.js';
import { Post } from './post.js';
import { installShaderSafety } from './glsl.js';
import { initTextures, bump } from './textures.js';
import { SolarLayer } from './layers/solar.js';
import { StarsLayer } from './layers/stars.js';
import { GalaxyLayer } from './layers/galaxy.js';
import { GalaxiesLayer } from './layers/galaxies.js';
import { WebLayer } from './layers/web.js';
import { CloseupLayer } from './layers/closeup.js';
import { Controller, LAYERS, offsetFrom, anglesFrom, LMIN } from './controller.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { SCALE_LINES } from './data.js';
import { formatDistance, clamp, smoothstep } from './math.js';

installShaderSafety(THREE);

const canvas = document.getElementById('scene');

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) { return false; }
}

if (!webglAvailable()) {
  document.getElementById('nogl').hidden = false;
  for (const id of ['opening', 'lower', 'life', 'close', 'scene']) document.getElementById(id).style.display = 'none';
} else {
  start();
}

function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    document.getElementById('nogl').hidden = false;
    canvas.style.display = 'none';
    return;
  }
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  initTextures(renderer);

  const post = new Post(renderer);
  const layers = {
    solar: new SolarLayer(), stars: new StarsLayer(), galaxy: new GalaxyLayer(),
    galaxies: new GalaxiesLayer(), web: new WebLayer(), closeup: new CloseupLayer(),
  };
  const ctl = new Controller(layers);
  const ui = new UI();
  const ext = { bh: null, fall: null };
  const app = { renderer, post, layers, ctl, ui, ext, quality: 1, W: 1, H: 1, fov: 50, aspect: 1, time: 0 };
  window.__universe = app;

  // opening view: Earth, close, lit from the side, with the Moon set beside it (see composeOpening)
  layers.solar.update({ pos: new THREE.Vector3(), wake: 0 });
  {
    const e = layers.solar.posOf('earth');
    const off = e.clone().negate().normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.75);
    const a = anglesFrom(off);
    ctl.roam.yaw = a.yaw; ctl.roam.pitch = 0.2; ctl.roam.L = 7.42;
  }
  const moonPhase0 = layers.solar.bodies.get('moon').data.phase0 || 0;

  // Earth stays the hero; the Moon is placed in its orbit so it sits off to one side, fully in frame,
  // clear of Earth, the title and the hint, on any date and at any screen size. Its motion from there is unchanged.
  function composeOpening() {
    const solar = layers.solar;
    const moon = solar.bodies.get('moon'), b = moon.data;
    b.phase0 = moonPhase0;
    solar.update({ pos: new THREE.Vector3(), wake: 0 });
    const e = solar.posOf('earth');
    const off = e.clone().negate().normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.75);
    const a = anglesFrom(off);
    const W = innerWidth, H = innerHeight, portrait = H > W * 1.05;
    const cam = new THREE.PerspectiveCamera(app.fov, app.aspect, 0.01, 5000);
    const th = Math.tan(app.fov * Math.PI / 360);
    const place = pitch => {
      cam.position.copy(offsetFrom(a.yaw, pitch)).multiplyScalar(ctl.layerDist(7.42, 'solar') * ctl.viewScale).add(e);
      cam.up.set(0, 1, 0); cam.lookAt(e); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    };
    const proj = (p, R) => {
      const depth = -p.clone().applyMatrix4(cam.matrixWorldInverse).z;
      if (depth <= 0) return null;
      const n = p.clone().project(cam);
      return { x: (n.x * 0.5 + 0.5) * W, y: (-n.y * 0.5 + 0.5) * H, r: R / (depth * th) * H * 0.5, depth };
    };
    const rects = ['title', 'hint'].map(id => document.getElementById(id).getBoundingClientRect());
    const hitsRect = (m, q) => {
      const cx = Math.max(q.left - 14, Math.min(m.x, q.right + 14)), cy = Math.max(q.top - 14, Math.min(m.y, q.bottom + 14));
      return Math.hypot(m.x - cx, m.y - cy) < m.r;
    };
    const target = portrait ? { x: 0.72 * W, y: 0.2 * H } : { x: 0.8 * W, y: 0.3 * H };
    const days = solar.simDays, p = new THREE.Vector3();
    let best = null;
    // look down a little more if need be, so the Moon's orbit opens out beside Earth
    for (let pitch = 0.2; pitch <= 0.97; pitch += 0.04) {
    place(pitch);
    const E = proj(e, solar.bodies.get('earth').R);
    for (let deg = 0; deg < 360; deg += 1) {
      b.phase0 = deg - 360 * days / b.P;
      solar.orbitPos(b, days, p);
      const m = proj(p, moon.R);
      if (!m || m.r < 14) continue;
      // fully in frame, away from the corners where the x and the button live
      const pad = m.r + 18;
      if (m.x < pad || m.x > W - pad || m.y < pad + 70 || m.y > H - pad - 80) continue;
      if (Math.hypot(m.x - E.x, m.y - E.y) < E.r + m.r + Math.max(26, E.r * 0.3)) continue;
      if (rects.some(q => hitsRect(m, q))) continue;
      // prefer a Moon that is well lit, as it is from home
      const toSun = p.clone().negate().normalize(), toCam = cam.position.clone().sub(p).normalize();
      const lit = (1 + toSun.dot(toCam)) / 2;
      const score = Math.hypot(m.x - target.x, m.y - target.y) / Math.min(W, H) + Math.max(0, 0.5 - lit) * 1.5 + (pitch - 0.2) * 0.6
        + Math.max(0, m.r - E.r * 0.28) / E.r * 5;
      if (!best || score < best.score) best = { deg, score, m, lit, pitch };
    }
    }
    b.phase0 = best ? best.deg - 360 * days / b.P : moonPhase0;
    Object.assign(ctl.roam, { yaw: a.yaw, pitch: best ? best.pitch : 0.2, L: 7.42, vL: 0, vyaw: 0, vpitch: 0 });
    ctl.openTilt = best ? best.pitch : null;
    solar.update({ pos: new THREE.Vector3(), wake: 0 });
    app.openingMoon = best;
  }

  // ---- size and quality ---------------------------------------------------------------
  function resize() {
    const pr = Math.min(1.5, window.devicePixelRatio || 1) * app.quality;
    const w = Math.max(1, Math.floor(innerWidth * pr)), h = Math.max(1, Math.floor(innerHeight * pr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
    post.setSize(w, h);
    app.W = w; app.H = h; app.aspect = w / h;
    app.fov = Math.max(50, 2 * Math.atan(Math.tan(18 * Math.PI / 180) / app.aspect) * 180 / Math.PI);
    app.pr = pr;
    ctl.viewScale = clamp(1 / (app.aspect * 1.25), 1, 1.9);
    layers.solar.renderH = h;
    for (const l of Object.values(layers)) if (l.pr) l.pr.value = pr;
    for (const l of [layers.galaxy, layers.galaxies, layers.web]) l.u.uPr.value = pr;
    ext.bh?.setSize(w, h);
    ext.fall?.setSize(w, h);
  }
  addEventListener('resize', resize);
  resize();

  const perf = { acc: 0, n: 0, good: 0, cooldown: 0 };
  function adapt(dt) {
    perf.acc += dt; perf.n++;
    perf.cooldown -= dt;
    if (perf.acc < 1.5) return;
    const avg = perf.acc / perf.n;
    perf.acc = 0; perf.n = 0;
    if (perf.cooldown > 0) return;
    // never change picture quality in the middle of a flight
    if (ctl.mode === 'flight') return;
    if (avg > 1 / 42 && app.quality > 0.5) { app.quality = Math.max(0.5, app.quality * 0.85); perf.cooldown = 2; perf.good = 0; resize(); }
    else if (avg < 1 / 57) { perf.good++; if (perf.good > 4 && app.quality < 1) { app.quality = Math.min(1, app.quality * 1.1); perf.good = 0; perf.cooldown = 3; resize(); } }
  }

  // ---- input ----------------------------------------------------------------------------
  let started = false;
  const firstInput = () => { if (!started) { started = true; ui.hideOpening(); } };
  let hoverAt = null;
  let ignoreBefore = 0;
  const input = new Input(canvas, {
    start: () => firstInput(),
    // a scroll that began before the last click is leftover momentum
    wheelGate: start => start >= ignoreBefore,
    // zooming in over a planet or moon takes you there, decided once as the gesture begins
    gesture: g => {
      if (g.dir >= 0 || ui.overlayOpen) return;
      if (!(ctl.mode === 'roam' || (ctl.mode === 'focus' && ctl.focus?.auto))) return;
      const hit = zoomTarget(g.x, g.y, g.touch);
      if (!hit || hit.id === ctl.selectedId) return;
      firstInput();
      ctl.zoomTo(hit.id);
    },
    zoom: (v) => { firstInput(); ctl.input('zoom', v); },
    drag: (dx, dy) => { firstInput(); ctl.input('drag', [dx, dy]); },
    hover: p => { hoverAt = p; },
    click: (x, y, type) => {
      firstInput();
      const hit = pick(x, y, type === 'touch' ? 1.6 : 1);
      if (hit && (ctl.mode === 'roam' || ctl.mode === 'focus' || ctl.mode === 'flight')) {
        // the body already selected does nothing
        if (hit.id === ctl.selectedId) return;
        ignoreBefore = performance.now();
        input.clearWheel();
        ctl.flyTo(hit.id);
      }
    },
    key: e => {
      if (e.key === 'Escape') {
        if (ui.overlayOpen) { closeLife(); return; }
        firstInput(); ctl.back();
      }
    },
  });
  ui.closeBtn.addEventListener('click', () => ctl.back());

  // life on other planets
  const openLife = () => { firstInput(); ui.openOverlay(); app.dimTarget = 1; };
  const closeLife = () => { ui.closeOverlay(); app.dimTarget = 0; ui.lifeBtn.focus({ preventScroll: true }); };
  ui.lifeBtn.addEventListener('click', openLife);
  document.getElementById('overlay-close').addEventListener('click', closeLife);
  ui.buildLife(ctl.targets, id => {
    ui.closeOverlay(); app.dimTarget = 0;
    if (ctl.mode === 'fall') { if (ext.fall?.active) ext.fall.forceExit(); else if (ext.bh?.fall) { ext.bh.fall = null; ctl.mode = 'focus'; } }
    ignoreBefore = performance.now();
    input.clearWheel();
    ctl.flyTo(id, { life: true });
  });
  ui.overlay.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...ui.overlay.querySelectorAll('button, a')];
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  app.dim = 0; app.dimTarget = 0;

  // ---- picking --------------------------------------------------------------------------
  const tmp = new THREE.Vector3();
  function candidates() {
    const f = ctl.frame, out = [];
    const L = f.L;
    const lw = k => f.layers[k].w;
    const proj = (layer, local, R) => {
      const lf = f.layers[layer.name];
      tmp.copy(local).sub(lf.pos);
      const cam = layer.camera;
      const depth = tmp.clone().applyMatrix4(cam.matrixWorldInverse).z;
      if (depth > -1e-9) return null;
      tmp.project(cam);
      if (Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) return null;
      const sx = (tmp.x * 0.5 + 0.5) * innerWidth, sy = (-tmp.y * 0.5 + 0.5) * innerHeight;
      const rpx = R > 0 ? R / (-depth * Math.tan(app.fov * Math.PI / 360)) * innerHeight * 0.5 : 0;
      return { x: sx, y: sy, rpx };
    };
    const focusId = ctl.selectedId;
    if (lw('solar') > 0.5) {
      const camLocal = layers.solar.camera.position.clone().add(f.layers.solar.pos);
      for (const t of layers.solar.targets()) {
        if (t.id === focusId) continue;
        if (t.kind === 'moon') {
          const parent = layers.solar.posOf(t.parent);
          if (camLocal.distanceTo(parent) > 40) continue;
        }
        const p = proj(layers.solar, t.pos, t.R);
        if (p) out.push({ id: t.id, ...p, pri: t.kind === 'moon' ? 1.1 : 1, kind: t.kind });
      }
    }
    if (lw('stars') > 0.5 && L > 13.5) {
      for (const t of layers.stars.targets()) {
        if (t.id === focusId) continue;
        const near = t.kind !== 'star' || t.id === 'proxima-centauri';
        if (near && L < 16.2) continue;
        const p = proj(layers.stars, t.pos, 0);
        if (p) out.push({ id: t.id, ...p, pri: 1 });
      }
    }
    if (lw('galaxy') > 0.5 && L > 20.3 && focusId !== 'sagittarius-a') {
      const p = proj(layers.galaxy, new THREE.Vector3(), 0);
      if (p) out.push({ id: 'sagittarius-a', ...p, pri: 1 });
    }
    if (lw('galaxies') > 0.5) {
      for (const t of layers.galaxies.targets()) {
        if (t.id === focusId) continue;
        if (t.id === 'm87' && L < 23.3) continue;
        const p = proj(layers.galaxies, t.pos, t.R);
        if (p) out.push({ id: t.id, ...p, pri: 1 });
      }
    }
    return out;
  }
  function pick(x, y, scale = 1) {
    if (ctl.mode === 'fall') return null;
    let best = null, bestScore = Infinity;
    for (const c of candidates()) {
      const r = Math.max(c.rpx * 1.15, 30 * scale);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d > r) continue;
      const score = d / r * c.pri;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  app.candidates = candidates;

  // planets and moons big enough to aim at (the Moon whenever it is beside Earth); nearest centre relative to size wins
  function zoomTarget(x, y, touch) {
    let best = null, bestScore = Infinity;
    for (const c of candidates()) {
      if (c.kind !== 'planet' && c.kind !== 'moon') continue;
      if (c.rpx < 10 && c.id !== 'moon') continue;
      const r = touch ? Math.max(c.rpx * 1.35, 44) : Math.max(c.rpx * 1.12, 22);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d > r) continue;
      const score = d / r;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
  app.zoomTarget = zoomTarget;

  // ---- warm light: on hover, and one slow breath after arriving somewhere you can fall into ----------
  const glowV = new Map(), glowOut = new Map();
  let hoverId = null;
  function updateGlow(dt) {
    if (hoverId && !glowV.has(hoverId)) glowV.set(hoverId, 0);
    glowOut.clear();
    for (const [id, v] of glowV) {
      const nv = id === hoverId ? Math.min(1, v + dt / 0.25) : Math.max(0, v - dt / 0.5);
      if (nv <= 0) { glowV.delete(id); continue; }
      glowV.set(id, nv);
      glowOut.set(id, nv * nv * (3 - 2 * nv));
    }
    const fs = ctl.focus;
    if (fs && fs.breath && ctl.mode === 'focus') {
      if (fs.zoomed) fs.breathAmp = (fs.breathAmp ?? 1) * Math.exp(-dt * 3);
      const amp = fs.breathAmp ?? 1;
      const t = (fs.arriveT || 0) - 1.0;
      let b = 0;
      if (t > 0) {
        // the first breath over about three seconds, then a faint one every six
        const first = t < 3.2 ? Math.pow(Math.sin(Math.PI * t / 3.2), 2) * 0.8 : 0;
        const tt = t - 3.2;
        const later = tt > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, (tt % 6) / 3.2)), 2) * 0.28 : 0;
        b = Math.max(first, later) * amp;
      }
      if (b > 0.001) glowOut.set(fs.t.id, Math.max(glowOut.get(fs.t.id) || 0, b));
    }
    layers.solar.setGlow(glowOut);
    layers.stars.setGlow(glowOut);
    layers.galaxy.setGlow(glowOut);
    layers.galaxies.setGlow(glowOut);
    if (ext.bh) ext.bh.glow = fs ? glowOut.get(fs.t.id) || 0 : 0;
  }

  // ---- URL: ?at=saturn ------------------------------------------------------------------
  const params = new URLSearchParams(location.search);
  const at = (params.get('at') || '').toLowerCase().replace(/\*/g, '').replace(/[\s_]+/g, '-');
  const alias = { andromeda: 'andromeda-galaxy', 'm87-black-hole': 'm87', 'sagittarius-a-star': 'sagittarius-a', 'sgr-a': 'sagittarius-a', 'the-moon': 'moon', 'the-sun': 'sun', 'trappist-1e': 'trappist-1-e', 'lhs-1140b': 'lhs-1140-b', 'k2-18b': 'k2-18-b', 'gaia-bh-21': 'gaia-bh21' };
  const atId = alias[at] || at;
  if (atId && ctl.targets.has(atId)) {
    started = true;
    ui.openingGone = true;
    ui.opening.style.display = 'none';
    const t = ctl.targets.get(atId);
    if (t.tex) bump(t.tex, 20);
    ctl.jumpTo(atId);
  }

  if (!started) {
    composeOpening();
    addEventListener('resize', () => { if (!started) composeOpening(); });
    document.fonts?.ready.then(() => { if (!started) composeOpening(); });
  }

  // ---- text --------------------------------------------------------------------------------
  const scaleState = { key: null, since: 0, shown: null, until: 0 };
  function scaleKey(L) {
    if (L > 10.8 && L < 14.2) return 'solar';
    if (L > 16.0 && L < 19.4) return 'stars';
    if (L > 20.7 && L < 22.1) return 'galaxy';
    if (L > 22.9 && L < 25.0) return 'galaxies';
    if (L > 25.7) return 'web';
    return null;
  }
  ctl.on('arrive', () => { app.textHold = 0; });
  ctl.on('leave', () => { ui.setBlock(null, ''); });

  function updateText(dt, now) {
    const f = ctl.frame;
    const mode = ctl.mode;
    ui.setClose(mode === 'focus' || mode === 'fall' || (mode === 'flight' && ctl.flight?.to.kind === 'focus'));
    ui.setLife(started && !ui.overlayOpen && mode !== 'fall');
    if (mode === 'fall') { ui.setDistance(null, false); if (ext.bh?.fall) ext.bh.fallText(ui); else ext.fall?.updateText(ui); return; }
    if (mode === 'roam') {
      ui.setDistance(formatDistance(Math.pow(10, f.L)), started);
      const k = scaleKey(ctl.roam.L);
      if (k !== scaleState.key) { scaleState.key = k; scaleState.since = now; if (!k) scaleState.shown = null; }
      const settled = k && now - scaleState.since > 1400 && Math.abs(ctl.roam.vL) < 0.4;
      if (settled && scaleState.shown !== k) { scaleState.shown = k; scaleState.until = now + 6500; }
      if (scaleState.shown && scaleState.shown === k && now < scaleState.until) ui.setBlock('scale-' + k, ui.lineBlock(SCALE_LINES[k]));
      else ui.setBlock(null, '');
    } else if (mode === 'focus') {
      ui.setDistance(null, false);
      const fs = ctl.focus, t = fs.t;
      if (ext.bh && t.group === 'bh' && ext.bh.textFor(ui, fs)) return;
      let line = fs.life && t.life ? t.life : t.line;
      let key = t.id + (fs.life ? '-life' : '');
      if ((t.group === 'exo') && t.facts) {
        const [mn, , def] = [fs.minD, fs.maxD, Math.log(3.2)];
        const k = clamp((def - fs.logD) / (def - mn), 0, 1);
        const idx = k < 0.3 ? -1 : k < 0.72 ? 0 : 1;
        if (idx >= 0 && t.facts[idx]) {
          ui.setBlock(key + '-fact' + idx, ui.focusBlock(t, t.facts[idx], true));
          return;
        }
      }
      ui.setBlock(key, ui.focusBlock(t, line, t.group === 'exo'));
    } else if (mode === 'flight') {
      ui.setDistance(null, false);
      ui.setBlock(null, '');
    }
  }

  // ---- render loop ------------------------------------------------------------------------
  const lf = {};
  for (const k of LAYERS) lf[k] = { pos: new THREE.Vector3(), dist: 1, offset: new THREE.Vector3(), near: null, wake: 0, hide: null };
  let last = performance.now(), running = true;

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    app.time += dt;
    adapt(dt);

    input.tick(dt);
    const f = ctl.update(dt);
    updateGlow(dt);
    if (ext.fall) ext.fall.update(dt, f);
    if (ext.bh) ext.bh.update(dt);
    layers.solar.advance(dt, f.rate);
    app.dim += (app.dimTarget - app.dim) * (1 - Math.exp(-dt * 4));

    const offset = offsetFrom(f.yaw, f.pitch);
    for (const k of LAYERS) {
      const o = lf[k], s = f.layers[k];
      o.pos.copy(s.pos); o.dist = s.dist; o.offset.copy(offset); o.near = k === 'solar' ? f.near : null;
      o.wake = f.wake; o.hide = f.hide;
      const layer = layers[k];
      layer.weight.value = s.w;
    }
    layers.stars.skyWeight.value = f.layers.sky.w;
    if (f.closeupId) layers.closeup.configure(f.closeupId);
    const fallCover = ext.fall ? ext.fall.cover : 0;
    const bhCover = ext.bh ? ext.bh.cover(f) : 0;

    renderer.setRenderTarget(post.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    if (fallCover < 0.999 && bhCover < 0.999) {
      for (const k of LAYERS) {
        const layer = layers[k];
        if (f.layers[k].w < 0.002 && !(k === 'stars' && f.layers.sky.w > 0.002)) continue;
        layer.update(lf[k], dt);
        layer.setCamera(lf[k], app.aspect, app.fov, app.H);
        renderer.clearDepth();
        if (k === 'stars') layer.renderSky(renderer);
        layer.render(renderer);
      }
    } else {
      // keep simulation positions current even when hidden
      layers.solar.update(lf.solar);
    }
    let src = post.target.texture;
    if (ext.bh) src = ext.bh.render(f, src, app) || src;
    if (ext.fall) src = ext.fall.render(src, app) || src;
    post.finish(src, { time: app.time, fade: ctl.fade || 0, dim: app.dim, bloom: 0.055, exposure: 1.0, threshold: 0.85 });

    // hover
    if (hoverAt && (ctl.mode === 'roam' || ctl.mode === 'focus') && !ui.overlayOpen) {
      const h = pick(hoverAt[0], hoverAt[1]);
      hoverId = h ? h.id : null;
      if (h) {
        ui.lastOffset = Math.max(h.rpx, 8) + 16;
        ui.setHover(ctl.targets.get(h.id).name, h.x + ui.lastOffset, h.y);
        canvas.classList.add('pointing');
      } else { ui.setHover(null); canvas.classList.remove('pointing'); }
    } else { hoverId = null; ui.setHover(null); canvas.classList.remove('pointing'); }

    updateText(dt, now);
  }
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  });

  app.extend = (name, obj) => { ext[name] = obj; obj.setSize?.(app.W, app.H); };
  import('./blackhole.js').then(m => app.extend('bh', new m.BlackHole(app))).catch(() => {});
  import('./falls/index.js').then(m => app.extend('fall', new m.Falls(app))).catch(() => {});
}
