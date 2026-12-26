import * as THREE from '../vendor/three.module.min.js';
import { spiralGroup, makeUniforms, pointsFrom } from './spiral.js';
import { ANDROMEDA, BLACK_HOLES, FRAMES } from '../data.js';
import { rng, gauss } from '../math.js';
import { makeHalo } from './halo.js';

// Neighbouring galaxies, in millions of light years, galactic frame centred on the Milky Way.

function atlasTexture() {
  const T = 128, cols = 4, rows = 2;
  const cv = document.createElement('canvas');
  cv.width = T * cols; cv.height = T * rows;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(cv.width, cv.height);
  const r = rng(99);
  for (let tile = 0; tile < cols * rows; tile++) {
    const tx = (tile % cols) * T, ty = Math.floor(tile / cols) * T;
    const elliptical = tile >= 5;
    const incl = elliptical ? 0.55 + 0.4 * r() : [1, 0.75, 0.45, 0.25, 0.6][tile];
    const arms = 2 + (tile % 2);
    const twist = 3.2 + r() * 2;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const u = (x + 0.5) / T * 2 - 1, v = ((y + 0.5) / T * 2 - 1) / incl;
      const rad = Math.sqrt(u * u + v * v);
      let I;
      if (elliptical) I = Math.exp(-7.6 * (Math.pow(rad, 0.5) - 0.0)) * 3.2;
      else {
        const th = Math.atan2(v, u);
        const spiral = 0.5 + 0.5 * Math.cos(arms * (th - twist * Math.log(rad + 0.05)));
        I = Math.exp(-rad * 4.2) * (0.35 + 0.9 * Math.pow(spiral, 2.5)) + Math.exp(-rad * rad * 70) * 1.4;
      }
      I *= Math.max(0, 1 - rad);
      const core = Math.exp(-rad * 6);
      const R = I * (elliptical ? 1.0 : 0.75 + 0.25 * core), G = I * (elliptical ? 0.82 : 0.78 + 0.1 * core), B = I * (elliptical ? 0.62 : 0.95 - 0.35 * core);
      const k = ((ty + y) * cv.width + tx + x) * 4;
      img.data[k] = Math.min(255, R * 255); img.data[k + 1] = Math.min(255, G * 255); img.data[k + 2] = Math.min(255, B * 255); img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const spriteVert = /* glsl */`
attribute vec3 aColor; attribute float aSize; attribute float aTile; attribute float aRot;
uniform float uScale; uniform float uWeight; uniform float uPr; uniform float uNear;
varying vec3 vC; varying float vA; varying float vTile; varying float vRot;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 1e-6);
  float px = aSize * uScale / depth;
  float a = 1.0;
  if (px < 2.0){ a = max(px * px / 4.0, 0.42); px = 2.0; }
  gl_PointSize = min(px, 220.0) * uPr;
  vA = a * uWeight * smoothstep(uNear * 0.2, uNear, length(mv.xyz));
  vC = aColor * 4.5; vTile = aTile; vRot = aRot;
}`;
const spriteFrag = /* glsl */`
uniform sampler2D uAtlas; varying vec3 vC; varying float vA; varying float vTile; varying float vRot;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  q = mat2(c, -s, s, c) * q;
  if (abs(q.x) > 0.5 || abs(q.y) > 0.5) discard;
  vec2 uv = (q + 0.5);
  float tx = mod(vTile, 4.0), ty = floor(vTile / 4.0);
  vec3 t = texture2D(uAtlas, (vec2(tx + uv.x, 2.0 - ty - uv.y)) / vec2(4.0, 2.0)).rgb;
  vec3 col = t * vC * vA;
  if (max(col.r, max(col.g, col.b)) < 0.00002) discard;
  gl_FragColor = vec4(col, 1.0);
}`;

export class GalaxiesLayer {
  constructor() {
    this.name = 'galaxies';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1e-5, 1e7);
    this.u = makeUniforms({ uGain: { value: 1 } });
    this.weight = this.u.uWeight;
    this.u.uBig.value = 0.0005;
    this.u.uGain.value = 2.2;
    this.u.uFarBoost.value = 0.12;

    // Milky Way stand-in, seen once the detailed layer has faded
    const mw = spiralGroup({ scale: 0.001, seed: 5, radius: 52, scaleLen: 12, nDisc: 30000, nBar: 4000, nBulge: 6000, nDust: 7000, nNeb: 400, nHaze: 900, starSize: 0.12, gain: 1.6,
      arms: [[0.35, 1], [0.35 + Math.PI, 1], [0.35 + Math.PI / 2, 0.6], [0.35 + Math.PI * 1.5, 0.6]], barAngle: -0.47 }, this.u);
    this.root.add(mw);

    const lookFrom = (pos, inclDeg, seed) => {
      const v = new THREE.Vector3(...pos).normalize();
      const axis = new THREE.Vector3().crossVectors(v, new THREE.Vector3(0.3, 1, 0.2).normalize()).normalize();
      const n = v.clone().negate().applyAxisAngle(axis, inclDeg * Math.PI / 180);
      n.applyAxisAngle(v, seed);
      return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    };

    // Andromeda: bigger, golden bulge, a ring of star formation
    const m31 = spiralGroup({ scale: 0.001, seed: 31, radius: 105, scaleLen: 22, thick: 0.7, pitch: 9, r0: 22, armWidth: 3.6, ring: 33,
      arms: [[0.2, 0.75], [0.2 + Math.PI, 0.75]], barLen: 12, bulge: 9, starSize: 0.09, nDisc: 110000, nBar: 6000, nBulge: 34000,
      nDust: 26000, nNeb: 1100, nHaze: 2200, coreGold: 1.3, gain: 2.0 }, this.u);
    m31.position.set(...ANDROMEDA.pos);
    m31.quaternion.copy(lookFrom(ANDROMEDA.pos, 77, 0.6));
    this.root.add(m31);
    this.m31 = m31;

    const m33 = spiralGroup({ scale: 0.001, seed: 33, radius: 30, scaleLen: 7, thick: 0.3, pitch: 18, r0: 4, armWidth: 1.6, arms: [[0, 1], [Math.PI, 1], [1.4, 0.5]],
      barLen: 1, bulge: 1.2, starSize: 0.06, nDisc: 26000, nHaze: 600, nBar: 300, nBulge: 1500, nDust: 5000, nNeb: 500, coreGold: 0.5, gain: 1.2 }, this.u);
    m33.position.set(...FRAMES.galaxies.m33);
    m33.quaternion.copy(lookFrom(FRAMES.galaxies.m33, 55, 2.1));
    this.root.add(m33);

    // Magellanic Clouds: irregular clumps
    const r = rng(17);
    const blob = (centre, n, size, col, seed) => {
      const arr = [];
      const rr = rng(seed);
      for (let i = 0; i < n; i++) {
        const c = Math.floor(rr() * 6);
        const ox = Math.cos(c * 1.7) * size * 0.4, oz = Math.sin(c * 2.3) * size * 0.3;
        arr.push(centre[0] + (gauss(rr) * size * 0.5 + ox) * 1, centre[1] + gauss(rr) * size * 0.2, centre[2] + gauss(rr) * size * 0.35 + oz,
          col[0], col[1], col[2], size * 0.012 * (0.6 + rr()));
      }
      return arr;
    };
    this.root.add(pointsFrom(blob(FRAMES.galaxies.lmc, 7000, 0.014, [0.9, 0.9, 1.0], 3), this.u));
    this.root.add(pointsFrom(blob(FRAMES.galaxies.smc, 3500, 0.007, [0.9, 0.92, 1.0], 4), this.u));

    // M87: giant elliptical, globular clusters, a faint jet
    const m87 = BLACK_HOLES[2].pos;
    const ell = [];
    for (let i = 0; i < 16000; i++) {
      const rr = Math.pow(r(), 3.2) * 0.4;
      const u = r() * 2 - 1, ph = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const b = 0.25 + 0.75 * Math.exp(-rr * 25);
      ell.push(m87[0] + s * Math.cos(ph) * rr, m87[1] + u * rr * 0.85, m87[2] + s * Math.sin(ph) * rr, 1.0 * b, 0.82 * b, 0.6 * b, 0.0035 + r() * 0.004);
    }
    for (let i = 0; i < 30; i++) {
      const rr = Math.abs(gauss(r)) * 0.03;
      ell.push(m87[0] + gauss(r) * rr, m87[1] + gauss(r) * rr, m87[2] + gauss(r) * rr, 1.0, 0.75, 0.45, 0.05 + r() * 0.07);
    }
    for (let i = 0; i < 4000; i++) {
      const rr = 0.04 + Math.pow(r(), 1.5) * 0.35;
      const u = r() * 2 - 1, ph = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      ell.push(m87[0] + s * Math.cos(ph) * rr, m87[1] + u * rr, m87[2] + s * Math.sin(ph) * rr, 1.0, 0.9, 0.75, 0.0012);
    }
    const jetDir = new THREE.Vector3(0.62, 0.3, -0.72).normalize();
    for (let i = 0; i < 2400; i++) {
      const t = Math.pow(r(), 0.8) * 0.017;
      const w = t * 0.06 + 0.0001;
      const k = 0.5 + 0.5 * Math.sin(t * 900);
      ell.push(m87[0] + jetDir.x * t + gauss(r) * w, m87[1] + jetDir.y * t + gauss(r) * w, m87[2] + jetDir.z * t + gauss(r) * w,
        0.55 * (0.6 + k), 0.7 * (0.6 + k), 1.0 * (0.6 + k), 0.0004);
    }
    this.root.add(pointsFrom(ell, this.u));

    // background galaxies as textured sprites in clumps
    const atlas = atlasTexture();
    const pos = [], col = [], size = [], tile = [], rot = [];
    const addGal = (x, y, z, s, elliptical) => {
      pos.push(x, y, z);
      const warm = elliptical ? 1 : 0.4 + r() * 0.6;
      col.push(1.0, 0.88 + 0.08 * (1 - warm), 0.78 + 0.25 * (1 - warm));
      size.push(s);
      tile.push(elliptical ? 5 + Math.floor(r() * 3) : Math.floor(r() * 5));
      rot.push(r() * Math.PI * 2);
    };
    // named neighbours
    for (const k of ['m81', 'cenA', 'm104', 'm51']) addGal(...FRAMES.galaxies[k], 0.09, k === 'cenA' || k === 'm104');
    // Virgo cluster around M87
    for (let i = 0; i < 700; i++) {
      const rr = Math.abs(gauss(r)) * 4.5;
      const d = new THREE.Vector3(gauss(r), gauss(r), gauss(r)).normalize().multiplyScalar(rr);
      addGal(m87[0] + d.x, m87[1] + d.y, m87[2] + d.z, 0.02 + Math.pow(r(), 4) * 0.12, r() < 0.55);
    }
    // groups and filaments out to a few hundred million light years
    const centres = [];
    for (let i = 0; i < 90; i++) {
      const d = new THREE.Vector3(gauss(r), gauss(r) * 0.8, gauss(r)).normalize().multiplyScalar(15 + Math.pow(r(), 0.6) * 420);
      centres.push(d);
    }
    for (let i = 0; i < 9000; i++) {
      const a = centres[Math.floor(r() * centres.length)], b = centres[Math.floor(r() * centres.length)];
      const onFil = r() < 0.55 && a.distanceTo(b) < 160;
      const t = r();
      const p = onFil ? a.clone().lerp(b, t) : a.clone();
      const spread = onFil ? 3 + r() * 4 : Math.abs(gauss(r)) * 9;
      p.add(new THREE.Vector3(gauss(r), gauss(r), gauss(r)).multiplyScalar(spread));
      if (p.length() < 6) continue;
      addGal(p.x, p.y, p.z, 0.025 + Math.pow(r(), 5) * 0.12, r() < 0.35);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
    g.setAttribute('aTile', new THREE.Float32BufferAttribute(tile, 1));
    g.setAttribute('aRot', new THREE.Float32BufferAttribute(rot, 1));
    this.su = { uScale: this.u.uScale, uWeight: this.u.uWeight, uPr: this.u.uPr, uNear: this.u.uNear, uAtlas: { value: atlas } };
    const sp = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.su, vertexShader: spriteVert, fragmentShader: spriteFrag,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    sp.frustumCulled = false;
    this.root.add(sp);
    this.halo = makeHalo([
      { id: ANDROMEDA.id, pos: ANDROMEDA.pos, R: 0.07 },
      { id: 'm87', pos: BLACK_HOLES[2].pos, R: 0.12 },
    ], { scale: this.u.uScale, pr: this.u.uPr, weight: this.u.uWeight, min: 60, max: 480, mult: 2.2, gain: 1.0 });
    this.root.add(this.halo);
  }

  setGlow(map) { this.halo.setGlow(map); }

  update(frame) {
    this.root.position.set(-frame.pos.x, -frame.pos.y, -frame.pos.z);
    this.u.uNear.value = Math.max(frame.dist * 0.06, 0.015);
  }

  setCamera(frame, aspect, fov, h) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.near = Math.max(1e-12, frame.dist * 0.001);
    c.far = frame.dist * 100 + 3000;
    c.updateProjectionMatrix();
    this.u.uScale.value = h * 0.5 / Math.tan(fov * Math.PI / 360);
  }

  targets() {
    return [
      { id: ANDROMEDA.id, pos: new THREE.Vector3(...ANDROMEDA.pos), R: 0.1, kind: 'galaxy' },
      { id: 'm87', pos: new THREE.Vector3(...BLACK_HOLES[2].pos), R: 0.25, kind: 'blackhole' },
    ];
  }

  render(renderer) { if (this.weight.value > 0.002) renderer.render(this.scene, this.camera); }
}
