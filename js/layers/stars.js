import * as THREE from '../vendor/three.module.min.js';
import { STARS, EXOPLANETS, BLACK_HOLES, FRAMES } from '../data.js';
import { bvToTemp, tempToRGB } from '../math.js';
import { texture } from '../textures.js';

const starVert = /* glsl */`
attribute float aAbs; attribute vec3 aColor;
uniform float uPx; uniform float uWeight; uniform vec3 uHide; uniform float uPr; uniform float uFar;
uniform vec3 uGP0; uniform vec3 uGP1; uniform float uGA0; uniform float uGA1;
varying vec3 vC; varying float vA; varying float vG; varying vec3 vH;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(length(mv.xyz), 1e-7);
  float m = aAbs + 5.0 * log(d / 3.26156) / log(10.0) - 5.0;
  float flux = pow(10.0, -0.4 * (m - 1.0));
  float a = (1.0 - smoothstep(4.8, 7.8, m));
  float hidden = smoothstep(1e-5, 4e-5, length(position - uHide));
  float size = clamp(1.7 + 2.6 * pow(flux, 0.28), 1.6, 13.0);
  gl_PointSize = size * uPr;
  vA = a * hidden * uWeight;
  // distant fade so the ball of stars does not end in a hard shell
  vA *= 1.0 - smoothstep(uFar * 0.6, uFar, d) * 0.0;
  vC = aColor * clamp(pow(flux, 0.62), 0.0, 22.0) * 1.15;
  // hovered: a swelling, warmer halo, bright enough to find even a faint star
  float g = uGA0 * (1.0 - step(1.5e-4, length(position - uGP0))) + uGA1 * (1.0 - step(1.5e-4, length(position - uGP1)));
  vG = g; vH = vec3(0.0);
  if (g > 0.0){
    float grown = size + g * (26.0 + size * 1.2);
    gl_PointSize = grown * uPr;
    vA = max(vA, g * 0.9 * hidden * uWeight);
    // keep the core's own size on the grown sprite, and wrap it in warm light
    vG = g * (1.0 - size / grown);
    vC *= 1.0 + 0.35 * g;
    vH = vec3(0.815, 0.579, 0.275) * g * hidden * uWeight * (0.9 + 0.25 * min(dot(vC, vec3(0.33)), 3.0));
  }
}`;
const starFrag = /* glsl */`
varying vec3 vC; varying float vA; varying float vG; varying vec3 vH;
void main(){
  vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0;
  // r measured on the star's own size, even when the sprite has grown for the hover light
  float rc = r / max(1.0 - vG, 0.05);
  float core = exp(-rc * rc * 9.0);
  float halo = exp(-rc * 4.0) * 0.18;
  float warm = (exp(-r * r * 5.0) * 0.32 + exp(-r * 3.0) * 0.16) * (1.0 - smoothstep(0.8, 1.0, r));
  vec3 col = vC * (core + halo) * vA + vH * warm;
  if (max(col.r, max(col.g, col.b)) < 0.002) discard;
  gl_FragColor = vec4(col, 1.0);
}`;

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const skyFrag = /* glsl */`
uniform sampler2D map; uniform float uReady; uniform float uWeight; uniform mat3 uEclToGal;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 g = uEclToGal * d;
  float l = atan(-g.z, g.x);
  float b = asin(clamp(g.y, -1.0, 1.0));
  vec2 uv = vec2(0.5 - l / 6.2831853, 0.5 - b / 3.14159265);
  vec3 c = texture2D(map, uv).rgb * uReady;
  c = max(c - 0.006, 0.0) * 2.6;
  c *= vec3(1.08, 1.0, 0.86);
  gl_FragColor = vec4(c * uWeight, 1.0);
}`;

export class StarsLayer {
  constructor() {
    this.name = 'stars';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1e-6, 1e6);
    this.weight = { value: 1 };
    this.skyWeight = { value: 1 };
    this.px = { value: 1 };
    this.hide = { value: new THREE.Vector3(1e9, 0, 0) };
    this.pr = { value: Math.min(1.5, devicePixelRatio) };
    this.far = { value: 5000 };
    this.ready = false;
    this.glowU = { uGP0: { value: new THREE.Vector3(1e9, 0, 0) }, uGP1: { value: new THREE.Vector3(1e9, 0, 0) }, uGA0: { value: 0 }, uGA1: { value: 0 } };
    // where each target's own point of light is, and how strongly it may glow
    this.glowAt = new Map();
    for (const st of STARS) this.glowAt.set(st.id, { p: new THREE.Vector3(...st.pos), k: 1 });
    for (const p of EXOPLANETS) this.glowAt.set(p.id, { p: new THREE.Vector3(...p.pos), k: 1 });
    this.glowAt.set(BLACK_HOLES[0].id, { p: new THREE.Vector3(...BLACK_HOLES[0].pos.map(v => v + 0.0004)), k: 0.2 });

    const skyTex = texture('milky-way', { priority: 9 });
    const m = new THREE.Matrix3();
    const e = FRAMES.eclToGal;
    // columns are the ecliptic basis vectors expressed in the galactic frame
    m.set(e[0][0], e[1][0], e[2][0], e[0][1], e[1][1], e[2][1], e[0][2], e[1][2], e[2][2]);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: skyTex }, uReady: { value: 0 }, uWeight: this.skyWeight, uEclToGal: { value: m } },
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthTest: false, depthWrite: false,
    });
    this.skyTex = skyTex;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.skyScene = new THREE.Scene();
    this.skyScene.add(this.sky);

    this.load();
  }

  async load() {
    const res = await fetch('/assets/data/stars.bin');
    const buf = new Float32Array(await res.arrayBuffer());
    const extra = [
      ...EXOPLANETS.map(p => [...p.pos, p.absmag, p.ci]),
      [...BLACK_HOLES[0].pos.map(v => v + 0.0004), 11.2, -0.1],
    ];
    const n = buf.length / 5 + extra.length;
    const pos = new Float32Array(n * 3), abs = new Float32Array(n), col = new Float32Array(n * 3);
    const put = (i, x, y, z, M, ci) => {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; abs[i] = M;
      const c = tempToRGB(bvToTemp(ci));
      const lum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
      // keep colour but normalise luminance, slightly desaturated like the eye sees stars
      for (let k = 0; k < 3; k++) col[i * 3 + k] = (c[k] / Math.max(0.05, lum)) * 0.75 + 0.25;
    };
    let i = 0;
    for (let s = 0; s < buf.length; s += 5, i++) if (Math.abs(buf[s]) + Math.abs(buf[s + 1]) + Math.abs(buf[s + 2]) > 1e-6) put(i, buf[s], buf[s + 1], buf[s + 2], buf[s + 3], buf[s + 4]); else put(i, 0, 0, 0, 99, 0.6);
    for (const x of extra) put(i++, ...x);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aAbs', new THREE.BufferAttribute(abs, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uPx: this.px, uWeight: this.weight, uHide: this.hide, uPr: this.pr, uFar: this.far, ...this.glowU },
      vertexShader: starVert, fragmentShader: starFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.root.add(this.points);
    this.ready = true;
  }

  update(frame) {
    this.root.position.set(-frame.pos.x, -frame.pos.y, -frame.pos.z);
    if (frame.hide) this.hide.value.copy(frame.hide); else this.hide.value.set(1e9, 0, 0);
    this.skyMat.uniforms.uReady.value = this.skyTex.userData.ready ? 1 : 0;
  }

  setCamera(frame, aspect, fov) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.near = Math.max(1e-9, frame.dist * 0.01);
    c.far = Math.max(1e5, frame.dist * 100);
    c.updateProjectionMatrix();
    this.sky.position.copy(c.position);
    this.sky.scale.setScalar(c.far * 0.5);
  }

  setGlow(map) {
    const on = [];
    for (const [id, v] of map) { const g = this.glowAt.get(id); if (g && v > 0.001) on.push([g, v * g.k]); }
    on.sort((a, b) => b[1] - a[1]);
    const U = this.glowU;
    U.uGA0.value = on[0] ? on[0][1] : 0; if (on[0]) U.uGP0.value.copy(on[0][0].p);
    U.uGA1.value = on[1] ? on[1][1] : 0; if (on[1]) U.uGP1.value.copy(on[1][0].p);
  }

  targets() {
    const list = STARS.map(s => ({ id: s.id, pos: new THREE.Vector3(...s.pos), R: 0, kind: 'star' }));
    for (const p of EXOPLANETS) list.push({ id: p.id, pos: new THREE.Vector3(...p.pos), R: 0, kind: 'exoplanet' });
    list.push({ id: BLACK_HOLES[0].id, pos: new THREE.Vector3(...BLACK_HOLES[0].pos), R: 0, kind: 'blackhole' });
    return list;
  }

  renderSky(renderer) { if (this.skyWeight.value > 0.002) renderer.render(this.skyScene, this.camera); }
  render(renderer) { if (this.points && this.weight.value > 0.002) renderer.render(this.scene, this.camera); }
}
