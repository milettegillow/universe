import * as THREE from '../vendor/three.module.min.js';
import { STARS, EXOPLANETS } from '../data.js';
import { NOISE } from '../glsl.js';
import { tempToRGB } from '../math.js';

// Close views of single objects at their own scale (radius 1): stars, and imagined exoplanets.

const vert = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec3 vObj;
void main(){ vObj = position; vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`;

const starFrag = /* glsl */`
uniform vec3 uColor; uniform float uTime; uniform float uCells; uniform float uWeight; uniform float uSpots;
varying vec3 vN; varying vec3 vP; varying vec3 vObj;
${NOISE}
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vP);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  vec3 o = normalize(vObj);
  float scale = 34.0 / uCells;
  vec2 v1 = voronoi3(o * scale + vec3(0.0, uTime * 0.03, uTime * 0.02));
  float gran = smoothstep(0.0, 0.6, v1.y - v1.x);
  float big = fbm(o * (3.0 / uCells) + uTime * 0.01);
  float n = 0.55 + 0.45 * gran;
  n *= 0.75 + 0.5 * big;
  float spots = smoothstep(0.62, 0.7, fbm(o * 2.2 + 3.0)) * uSpots;
  n *= 1.0 - spots * 0.75;
  float limb = 0.3 + 0.7 * pow(mu, 0.6);
  vec3 col = uColor * n * limb * 1.3;
  col = mix(col, col * vec3(1.15, 0.75, 0.5), (1.0 - mu) * 0.6);
  gl_FragColor = vec4(col * uWeight, 1.0);
}`;

const coronaVert = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }`;
const coronaFrag = /* glsl */`
uniform vec3 uColor; uniform float uWeight; uniform float uTime; uniform float uExtent; uniform float uInner; varying vec2 vUv;
${NOISE}
void main(){
  float r = length(vUv) * uExtent; if (r < 0.985 * uInner) discard; r = max(r, 1.0);
  float a = atan(vUv.y, vUv.x);
  float rays = 0.75 + 0.25 * fbm3(vec3(cos(a) * 3.0, sin(a) * 3.0, uTime * 0.04 + r * 0.2));
  float g = 0.8 * exp(-(r - 1.0) * 3.0) + 0.3 * exp(-(r - 1.0) * 0.6) * rays + 0.05 * exp(-(r - 1.0) * 0.15);
  gl_FragColor = vec4(uColor * g * 0.55 * uWeight, 1.0);
}`;

const planetFrag = /* glsl */`
uniform vec3 uStarDir; uniform vec3 uStarColor; uniform float uLook; uniform float uTime; uniform float uWeight;
varying vec3 vN; varying vec3 vP; varying vec3 vObj;
${NOISE}
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vP); vec3 L = normalize(uStarDir);
  vec3 o = normalize(vObj);
  float ndl = dot(N, L);
  float sub = dot(o, L);
  vec3 base; float spec = 0.0; float atmo = 0.25; vec3 atmoCol = vec3(0.6, 0.75, 1.0);
  float cl = fbm(o * 3.0 + vec3(uTime * 0.01, 0.0, 0.0)) ;
  if (uLook < 0.5){
    // eyeball world: ocean facing the star, ice beyond, a ring of land and sunset at the terminator
    float land = smoothstep(0.52, 0.6, fbm(o * 4.0 + 7.0));
    float ice = (1.0 - smoothstep(0.05, 0.35, sub + (fbm(o * 6.0) - 0.5) * 0.25));
    vec3 ocean = mix(vec3(0.02, 0.07, 0.16), vec3(0.03, 0.14, 0.24), fbm(o * 9.0));
    vec3 rock = mix(vec3(0.22, 0.16, 0.12), vec3(0.4, 0.3, 0.22), fbm(o * 12.0));
    base = mix(ocean, rock, land);
    base = mix(base, vec3(0.78, 0.82, 0.86), ice);
    spec = (1.0 - land) * (1.0 - ice);
    float clouds = smoothstep(0.5, 0.75, cl + 0.15 * smoothstep(0.2, 1.0, sub));
    base = mix(base, vec3(0.95), clouds * 0.8);
    atmoCol = vec3(1.0, 0.6, 0.45);
  } else if (uLook < 1.5){
    // ice world with a dark open sea facing the star
    float cracks = (1.0 - smoothstep(0.0, 0.03, abs(fbm(o * 5.0) - 0.5))) * 0.6 + (1.0 - smoothstep(0.0, 0.02, abs(fbm(o * 11.0 + 3.0) - 0.5))) * 0.3;
    vec3 ice = mix(vec3(0.72, 0.78, 0.84), vec3(0.9, 0.93, 0.96), fbm(o * 7.0));
    ice = mix(ice, vec3(0.45, 0.5, 0.6), cracks);
    float sea = smoothstep(0.78, 0.86, sub + (fbm(o * 5.0) - 0.5) * 0.15);
    base = mix(ice, vec3(0.03, 0.06, 0.1), sea);
    spec = sea;
    atmo = 0.15;
    atmoCol = vec3(0.7, 0.85, 1.0);
  } else {
    // hazy water-rich sub-Neptune: soft bands under thick haze
    float lat = o.y;
    float bands = fbm(vec3(lat * 6.0, lat * 2.0, 0.0) + vec3(fbm(o * 3.0 + uTime * 0.005) * 1.5));
    base = mix(vec3(0.22, 0.38, 0.48), vec3(0.58, 0.7, 0.74), smoothstep(0.3, 0.7, bands));
    base = mix(base, vec3(0.75, 0.82, 0.86), smoothstep(0.55, 0.8, cl) * 0.4);
    atmo = 0.9;
    atmoCol = vec3(0.65, 0.85, 0.95);
  }
  float d = clamp((ndl + 0.04) / 1.04, 0.0, 1.0);
  vec3 col = base * d * uStarColor * 0.78;
  vec3 H = normalize(L + V);
  col += uStarColor * pow(clamp(dot(N, H), 0.0, 1.0), 50.0) * spec * d * 0.9;
  // sunset ring at the terminator
  col += uStarColor * vec3(1.0, 0.45, 0.2) * exp(-pow((ndl - 0.03) * 9.0, 2.0)) * 0.05;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.3, 0.4, ndl);
  col = mix(col, atmoCol * uStarColor * 0.7, clamp(rim * atmo, 0.0, 0.5));
  gl_FragColor = vec4(col * uWeight, 1.0);
}`;

const atmoFrag = /* glsl */`
uniform vec3 uStarDir; uniform vec3 uColor; uniform float uStrength; uniform float uWeight; varying vec3 vP;
void main(){
  vec3 ro = cameraPosition; vec3 rd = normalize(vP - ro);
  float tc = dot(-ro, rd); vec3 cp = ro + rd * tc; float h = length(cp);
  if (tc < 0.0 || h < 1.0) discard;
  float band = pow(1.0 - clamp((h - 1.0) / 0.06, 0.0, 1.0), 2.4);
  float lit = smoothstep(-0.3, 0.5, dot(normalize(cp), normalize(uStarDir)));
  gl_FragColor = vec4(uColor * band * lit * uStrength * uWeight, 1.0);
}`;

export class CloseupLayer {
  constructor() {
    this.name = 'closeup';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1e5);
    this.weight = { value: 0 };
    this.time = { value: 0 };
    this.sphere = new THREE.SphereGeometry(1, 128, 96);
    this.current = null;
  }

  makeStar(colour, cells = 1, spots = 0) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(this.sphere, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Vector3(...colour) }, uTime: this.time, uCells: { value: cells }, uWeight: this.weight, uSpots: { value: spots } },
      vertexShader: vert, fragmentShader: starFrag,
    }));
    g.add(m);
    const cor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Vector3(...colour) }, uWeight: this.weight, uTime: this.time, uExtent: { value: 8 }, uInner: { value: 1 } },
      vertexShader: coronaVert, fragmentShader: coronaFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    cor.scale.setScalar(8);
    g.add(cor);
    g.userData.mesh = m;
    return g;
  }

  configure(id) {
    if (this.current === id) return;
    this.current = id;
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse(o => { if (o.material) o.material.dispose(); });
    }
    this.binary = null;
    const star = STARS.find(s => s.id === id);
    if (star) {
      const col = tempToRGB(star.temp);
      const lum = col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11;
      const c = col.map(v => Math.pow(v / lum, 1.7) * 0.75 + 0.04);
      const s = this.makeStar(c, star.cells || 1, star.id === 'proxima-centauri' ? 0.6 : star.cells ? 0.4 : 0.15);
      if (star.oblate) { s.scale.set(1, star.oblate, 1); s.children[1].material.uniforms.uInner.value = star.oblate; s.children[1].scale.set(8, 8 / star.oblate, 8); }
      this.root.add(s);
      if (star.binary) {
        const bc = tempToRGB(5260).map(v => v / 0.62 * 0.5 + 0.2);
        const b = this.makeStar(bc, 1, 0.2);
        b.scale.setScalar(0.71);
        this.root.add(b);
        this.binary = { a: s, b };
      }
      if (id === 'sirius') {
        const wd = this.makeStar([0.75, 0.85, 1.0], 0.2, 0);
        wd.scale.setScalar(0.035);
        wd.position.set(-9, 1.5, -14);
        this.root.add(wd);
      }
      this.kind = 'star';
      return;
    }
    const p = EXOPLANETS.find(e => e.id === id);
    if (p) {
      const sc = tempToRGB(p.starTemp);
      const lum = sc[0] * 0.3 + sc[1] * 0.59 + sc[2] * 0.11;
      const starColour = sc.map(v => (v / lum) * 0.55 + 0.45);
      const dir = new THREE.Vector3(-0.85, 0.12, -0.5).normalize();
      const look = { eyeball: 0, ice: 1, hycean: 2 }[p.look];
      const planet = new THREE.Mesh(this.sphere, new THREE.ShaderMaterial({
        uniforms: { uStarDir: { value: dir }, uStarColor: { value: new THREE.Vector3(...starColour) }, uLook: { value: look }, uTime: this.time, uWeight: this.weight },
        vertexShader: vert, fragmentShader: planetFrag,
      }));
      // turn the planet so its star-facing side is the lit one
      this.root.add(planet);
      const shell = new THREE.Mesh(this.sphere, new THREE.ShaderMaterial({
        uniforms: { uStarDir: { value: dir }, uColor: { value: new THREE.Vector3(...starColour).multiplyScalar(look === 2 ? 1.1 : 0.7) }, uStrength: { value: look === 2 ? 0.7 : 0.35 }, uWeight: this.weight },
        vertexShader: /* glsl */`varying vec3 vP; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: atmoFrag, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      shell.scale.setScalar(1.06);
      this.root.add(shell);
      // the host star: far away, at its real angular size
      const dist = 400;
      const s = this.makeStar(starColour.map(v => v * 0.55 + 0.1), 1, 0.3);
      s.scale.setScalar(Math.tan(p.starAngular / 2) * dist * 2.2);
      s.position.copy(dir).multiplyScalar(dist);
      this.root.add(s);
      this.kind = 'exoplanet';
    }
  }

  update(frame, dt) {
    this.time.value += dt;
    this.root.position.set(-frame.pos.x, -frame.pos.y, -frame.pos.z);
    if (this.binary) {
      // two suns circling each other, slowly
      const t = this.time.value * 0.025 + 2.2;
      this.binary.b.position.set(Math.cos(t) * 7.5, Math.sin(t) * 1.2, Math.sin(t) * 7.5);
    }
  }

  setCamera(frame, aspect, fov) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.near = Math.max(0.001, (frame.dist - 1.2) * 0.2);
    c.far = 5000;
    c.updateProjectionMatrix();
  }

  render(renderer) { if (this.weight.value > 0.002 && this.current) renderer.render(this.scene, this.camera); }
}
