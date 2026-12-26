import * as THREE from '../vendor/three.module.min.js';
import { SOLAR } from '../data.js';
import { texture } from '../textures.js';
import { NOISE } from '../glsl.js';
import { rng } from '../math.js';

const DEG = Math.PI / 180;
const J2000 = Date.UTC(2000, 0, 1, 12);

export const orbitRadius = a => 240 * Math.pow(a, 0.6);
export const bodyRadius = b => b.id === 'sun' ? 12.0 : Math.max(b.minR || 0, Math.pow(b.R / 6371, 0.4));

const PLANET_COLOURS = {
  mercury: [0.8, 0.72, 0.62], venus: [1.0, 0.88, 0.66], earth: [0.6, 0.78, 1.0], mars: [1.0, 0.62, 0.42],
  jupiter: [1.0, 0.86, 0.68], saturn: [1.0, 0.9, 0.68], uranus: [0.7, 0.95, 1.0], neptune: [0.5, 0.65, 1.0],
  pluto: [0.95, 0.85, 0.75], moon: [0.85, 0.85, 0.85], io: [1.0, 0.9, 0.5], europa: [0.95, 0.9, 0.82],
  ganymede: [0.8, 0.78, 0.74], callisto: [0.65, 0.6, 0.55], enceladus: [1, 1, 1], titan: [1.0, 0.7, 0.35], triton: [0.95, 0.85, 0.85],
};

const planetVert = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vObjN;
void main(){
  vUv = uv; vObjN = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const planetFrag = /* glsl */`
uniform sampler2D map; uniform sampler2D nightMap; uniform float uReady;
uniform vec3 uSun; uniform vec3 uAtmo; uniform float uAtmoStrength; uniform vec3 uTint; uniform vec3 uFallback;
uniform float uWeight; uniform float uEarth; uniform float uRinged; uniform vec3 uCenter; uniform vec3 uRingN; uniform float uRadius;
uniform sampler2D ringTex; uniform float uTime; uniform float uGas; uniform float uHaze; uniform vec3 uHazeCol; uniform float uGlow;
varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vObjN;
void main(){
  vec3 N = normalize(vN); vec3 L = normalize(uSun - vP); vec3 V = normalize(cameraPosition - vP);
  vec3 base = mix(uFallback, texture2D(map, vUv).rgb, uReady) * uTint;
  base = mix(base, uHazeCol, uHaze);
  float ndl = dot(N, L);
  float d = clamp((ndl + 0.03) / 1.03, 0.0, 1.0);
  d = pow(d, 0.9);
  if (uRinged > 0.5){
    float dn = dot(L, uRingN);
    if (abs(dn) > 1e-4){
      float t = dot(uCenter - vP, uRingN) / dn;
      if (t > 0.0){
        float r = length(vP + L * t - uCenter) / uRadius;
        if (r > 1.239 && r < 2.27){ float a = texture2D(ringTex, vec2((r - 1.239) / (2.27 - 1.239), 0.5)).a; d *= 1.0 - a * 0.8; }
      }
    }
  }
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 col = base * d * 1.55 * (0.82 + 0.18 * pow(ndv, 0.5));
  if (uEarth > 0.5){
    float ocean = smoothstep(0.02, 0.12, base.b - base.r) * (1.0 - smoothstep(0.1, 0.35, base.g));
    vec3 H = normalize(L + V);
    col += vec3(1.0, 0.9, 0.75) * pow(clamp(dot(N, H), 0.0, 1.0), 90.0) * ocean * d * 0.35;
    vec3 night = texture2D(nightMap, vUv).rgb;
    col += night * night * vec3(1.6, 1.15, 0.7) * (1.0 - smoothstep(-0.18, 0.08, ndl)) * 1.8 * uReady;
  }
  // limb scattering
  float rim = pow(1.0 - ndv, 3.0);
  float lit = smoothstep(-0.25, 0.45, ndl);
  col = mix(col, uAtmo * lit * 1.2, clamp(rim * 0.85 * uAtmoStrength, 0.0, 0.9));
  col += uAtmo * lit * pow(1.0 - ndv, 1.5) * 0.08 * uAtmoStrength;
  // warm light, when hovered or breathing
  col = col * (1.0 + 0.16 * uGlow) + vec3(0.815, 0.579, 0.275) * uGlow * pow(1.0 - ndv, 2.5) * 0.45;
  gl_FragColor = vec4(col * uWeight, 1.0);
}`;

const cloudFrag = /* glsl */`
uniform sampler2D map; uniform float uReady; uniform vec3 uSun; uniform float uWeight; uniform float uTime;
varying vec3 vN; varying vec3 vP; varying vec2 vUv;
void main(){
  vec3 N = normalize(vN); vec3 L = normalize(uSun - vP); vec3 V = normalize(cameraPosition - vP);
  float a = texture2D(map, vUv + vec2(uTime, 0.0)).r * uReady;
  float ndl = dot(N, L);
  float d = clamp((ndl + 0.05) / 1.05, 0.0, 1.0);
  vec3 col = vec3(1.0, 0.98, 0.95) * d * 1.7 + vec3(1.0, 0.5, 0.25) * (1.0 - smoothstep(0.0, 0.15, abs(ndl))) * 0.25;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  a *= smoothstep(0.0, 0.25, ndv) * 0.95;
  gl_FragColor = vec4(col * uWeight * a, a);
}`;

const atmoVert = /* glsl */`
varying vec3 vP;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const atmoFrag = /* glsl */`
uniform vec3 uCenter; uniform float uR; uniform float uRA; uniform vec3 uSun; uniform vec3 uAtmo; uniform float uStrength; uniform float uWeight;
varying vec3 vP;
void main(){
  vec3 ro = cameraPosition; vec3 rd = normalize(vP - ro);
  vec3 oc = uCenter - ro; float tc = dot(oc, rd); vec3 cp = ro + rd * tc; float h = length(cp - uCenter);
  if (tc < 0.0) discard;
  float x = (h - uR) / (uRA - uR);
  float band = h > uR ? pow(1.0 - clamp(x, 0.0, 1.0), 2.2) : 0.0;
  vec3 n = normalize(cp - uCenter);
  float lit = smoothstep(-0.35, 0.5, dot(n, normalize(uSun - uCenter)));
  float g = band * lit * uStrength;
  gl_FragColor = vec4(uAtmo * g * 1.3 * uWeight, 1.0);
}`;

// soft warm light around a body's edge: falls away from the limb, never a line
const haloFrag = /* glsl */`
uniform vec3 uCenter; uniform float uR; uniform float uGlow; uniform float uWeight; uniform float uGain; uniform vec3 uSun; uniform float uLitMix;
varying vec3 vP;
void main(){
  vec3 ro = cameraPosition; vec3 rd = normalize(vP - ro);
  vec3 oc = uCenter - ro; float tc = dot(oc, rd);
  if (tc < 0.0) discard;
  float h = length(ro + rd * tc - uCenter);
  float x = max(h - uR, 0.0) / uR;
  float g = exp(-x * 4.5) * 0.3 + exp(-x * 1.7) * 0.085;
  g *= smoothstep(0.0, 0.25, 3.0 - h / uR);
  g *= smoothstep(0.96, 1.02, h / max(uR, 1e-6));
  // gathered towards the lit side, like light rather than a line drawn round it
  vec3 n = normalize(ro + rd * tc - uCenter);
  float lit = 0.4 + 0.6 * smoothstep(-0.7, 0.8, dot(n, normalize(uSun - uCenter + vec3(1e-6))));
  g *= mix(1.0, lit, uLitMix);
  gl_FragColor = vec4(vec3(0.815, 0.579, 0.275) * g * uGlow * uGain * uWeight, 1.0);
}`;

const ringVert = /* glsl */`
varying vec3 vP; varying float vR;
uniform float uInner; uniform float uOuter;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vR = length(position.xy); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const ringFrag = /* glsl */`
uniform sampler2D map; uniform float uReady; uniform vec3 uSun; uniform vec3 uCenter; uniform float uRadius; uniform vec3 uN; uniform float uWeight;
varying vec3 vP; varying float vR;
void main(){
  float r = vR / uRadius;
  float u = (r - 1.239) / (2.27 - 1.239);
  if (u < 0.0 || u > 1.0) discard;
  vec4 t = texture2D(map, vec2(u, 0.5));
  float a = t.a * uReady;
  vec3 L = normalize(uSun - vP); vec3 V = normalize(cameraPosition - vP);
  // planet shadow
  vec3 oc = uCenter - vP; float tc = dot(oc, L); float sh = 1.0;
  if (tc > 0.0){ float h = length(vP + L * tc - uCenter); sh = smoothstep(uRadius * 0.97, uRadius * 1.02, h); }
  float sameSide = sign(dot(L, uN)) * sign(dot(V, uN));
  float lit = sameSide > 0.0 ? 1.0 : 0.25 + 0.6 * pow(clamp(dot(-L, V), 0.0, 1.0), 6.0) * (1.0 - a);
  vec3 col = t.rgb * 1.5 * lit * sh * vec3(1.0, 0.97, 0.9);
  gl_FragColor = vec4(col * uWeight * a, a * 0.96);
}`;

const sunFrag = /* glsl */`
uniform sampler2D map; uniform float uReady; uniform float uTime; uniform float uWeight; uniform float uGlow;
varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vObjN;
${NOISE}
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vP);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  vec3 tex = mix(vec3(1.0, 0.6, 0.2), texture2D(map, vUv).rgb, uReady);
  float g = voronoi3(vObjN * 60.0 + vec3(0.0, uTime * 0.05, 0.0)).x;
  float n = fbm(vObjN * 6.0 + uTime * 0.02);
  vec3 c = tex * (0.85 + 0.35 * n) * (0.9 + 0.25 * smoothstep(0.2, 0.6, g));
  float limb = 0.35 + 0.65 * pow(mu, 0.55);
  vec3 col = c * limb * vec3(5.2, 3.6, 2.1);
  col += vec3(1.0, 0.55, 0.2) * pow(1.0 - mu, 3.0) * 2.0;
  col *= 1.0 + 0.12 * uGlow;
  gl_FragColor = vec4(col * uWeight, 1.0);
}`;

const glowVert = /* glsl */`
attribute float aSize; attribute vec3 aColor; attribute float aRadius; attribute float aGlow;
uniform float uScale; uniform float uWeight; varying vec3 vC; varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float projR = aRadius * uScale / max(1e-6, -mv.z);
  vA = max(1.0, aGlow * 0.7) * (1.0 - smoothstep(1.0, 2.5, projR)) * uWeight;
  vC = mix(aColor, vec3(0.815, 0.579, 0.275) * 1.6, 0.55 * aGlow) * (1.0 + 0.6 * aGlow);
  gl_PointSize = aSize * (1.0 + 1.8 * aGlow);
}`;
const glowFrag = /* glsl */`
varying vec3 vC; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; float a = exp(-r * r * 5.0) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a * 1.6, 1.0); }`;

const dustVert = /* glsl */`
attribute float aPlanet; attribute float aPhase; attribute vec3 aSeed;
uniform mat3 uBasis[9]; uniform float uOrbitR[9]; uniform float uAngle[9]; uniform float uBodyR[9]; uniform vec3 uColor[9];
uniform float uWake; uniform float uTime; uniform float uScale; uniform vec3 uOffset;
varying vec3 vC; varying float vA;
void main(){
  int i = int(aPlanet + 0.5);
  float r = uOrbitR[i];
  float arcLen = 0.09 * r + 14.0;
  float arc = arcLen / r;
  float ph = aPhase;
  float th = uAngle[i] - ph * arc;
  mat3 B = uBasis[i];
  vec3 radial = B * vec3(cos(th), 0.0, -sin(th));
  vec3 tang = B * vec3(-sin(th), 0.0, -cos(th));
  vec3 up = B * vec3(0.0, 1.0, 0.0);
  float br = uBodyR[i];
  float spread = br * 1.2 + arcLen * (0.07 + 0.42 * ph);
  vec3 s = aSeed - 0.5;
  float drift = uTime * (0.05 + aSeed.x * 0.08);
  vec3 p = radial * r + uOffset;
  p += radial * (s.x * spread + ph * ph * arcLen * 0.12 + sin(drift + aSeed.y * 6.28) * 0.04 * ph * arcLen);
  p += up * (s.y * spread * 0.85 + cos(drift * 1.3 + aSeed.z * 6.28) * 0.03 * ph * arcLen);
  p += tang * s.z * spread * 0.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sizeW = (br * 0.16 + arcLen * 0.012) * (0.5 + aSeed.y) * (1.0 + ph);
  float px = sizeW * uScale / max(1e-4, -mv.z);
  gl_PointSize = clamp(px, 1.4, 4.5);
  float twinkle = 0.6 + 0.4 * sin(uTime * (1.5 + aSeed.z * 3.0) + aSeed.x * 40.0);
  float fadeIn = smoothstep(0.0, 0.04, ph);
  vA = pow(1.0 - ph, 1.3) * fadeIn * twinkle * uWake * (0.35 + 0.65 * aSeed.z) * clamp(px * 0.9, 0.35, 1.0) * 1.3;
  vC = mix(vec3(1.0, 0.8, 0.5), uColor[i], 0.45);
}`;
const dustFrag = /* glsl */`
varying vec3 vC; varying float vA;
void main(){ vec2 q = gl_PointCoord - 0.5; float a = (1.0 - smoothstep(0.0, 0.5, length(q))) * vA; if (a < 0.002) discard; gl_FragColor = vec4(vC * a * 1.4, 1.0); }`;

export class SolarLayer {
  constructor() {
    this.name = 'solar';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5000);
    this.weight = { value: 1 };
    this.sunWorld = { value: new THREE.Vector3() };
    this.time = { value: 0 };
    this.bodies = new Map();
    this.simDays = (Date.now() - J2000) / 86400000;
    this.spinDays = this.simDays;
    this.wake = { value: 0 };

    const sphere = new THREE.SphereGeometry(1, 96, 64);
    const ringTex = texture('saturn-ring.png', { priority: 4 });
    ringTex.colorSpace = THREE.SRGBColorSpace;
    ringTex.wrapS = THREE.ClampToEdgeWrapping;

    for (const b of SOLAR) {
      const R = bodyRadius(b);
      const holder = new THREE.Group();
      this.root.add(holder);
      const tilt = new THREE.Group();
      tilt.rotation.x = -(b.tilt || 0) * DEG;
      holder.add(tilt);
      const tex = texture(b.tex, { priority: b.id === 'earth' ? 10 : b.id === 'moon' || b.id === 'sun' ? 8 : b.kind === 'planet' ? 5 : 2 });
      let mat;
      const col = PLANET_COLOURS[b.id] || [1, 0.8, 0.5];
      if (b.kind === 'sun') {
        mat = new THREE.ShaderMaterial({
          uniforms: { map: { value: tex }, uReady: { value: 0 }, uTime: this.time, uWeight: this.weight, uGlow: { value: 0 } },
          vertexShader: planetVert, fragmentShader: sunFrag,
        });
      } else {
        mat = new THREE.ShaderMaterial({
          uniforms: {
            map: { value: tex }, nightMap: { value: b.id === 'earth' ? texture('earth-night', { priority: 9 }) : tex }, uReady: { value: 0 },
            uSun: this.sunWorld, uAtmo: { value: new THREE.Vector3(...(b.atmo || [0, 0, 0])) }, uAtmoStrength: { value: b.atmo ? b.atmoStrength : 0 },
            uTint: { value: new THREE.Vector3(...(b.tint || [1, 1, 1])) }, uFallback: { value: new THREE.Vector3(...col).multiplyScalar(0.6) },
            uWeight: this.weight, uEarth: { value: b.id === 'earth' ? 1 : 0 }, uRinged: { value: b.rings ? 1 : 0 },
            uCenter: { value: new THREE.Vector3() }, uRingN: { value: new THREE.Vector3(0, 1, 0) }, uRadius: { value: R },
            ringTex: { value: ringTex }, uTime: this.time, uGas: { value: 0 }, uHaze: { value: b.haze || 0 }, uHazeCol: { value: new THREE.Vector3(...(b.hazeCol || [0, 0, 0])) },
            uGlow: { value: 0 },
          },
          vertexShader: planetVert, fragmentShader: planetFrag,
        });
      }
      const mesh = new THREE.Mesh(sphere, mat);
      mesh.scale.setScalar(R);
      tilt.add(mesh);
      const entry = { data: b, R, holder, tilt, mesh, mat, tex, pos: new THREE.Vector3(), colour: col, extras: [], glow: 0 };
      {
        const hm = new THREE.ShaderMaterial({
          uniforms: { uCenter: { value: new THREE.Vector3() }, uR: { value: R }, uGlow: { value: 0 }, uWeight: this.weight, uGain: { value: b.kind === 'sun' ? 1.4 : 1.15 }, uSun: this.sunWorld, uLitMix: { value: b.kind === 'sun' ? 0 : 1 } },
          vertexShader: atmoVert, fragmentShader: haloFrag, side: THREE.BackSide, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Mesh(sphere, hm);
        halo.scale.setScalar(R * 3.0);
        halo.renderOrder = 4;
        halo.visible = false;
        holder.add(halo);
        entry.halo = halo; entry.haloMat = hm;
      }

      if (b.id === 'earth') {
        const ct = texture('earth-clouds', { priority: 9 });
        const cm = new THREE.ShaderMaterial({
          uniforms: { map: { value: ct }, uReady: { value: 0 }, uSun: this.sunWorld, uWeight: this.weight, uTime: { value: 0 } },
          vertexShader: planetVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        });
        const clouds = new THREE.Mesh(sphere, cm);
        clouds.scale.setScalar(R * 1.006);
        tilt.add(clouds);
        entry.clouds = clouds; entry.cloudTex = ct;
      }
      if (b.atmo) {
        const RA = R * (b.id === 'titan' || b.id === 'venus' ? 1.07 : b.kind === 'planet' && R > 1.5 ? 1.03 : 1.045);
        const am = new THREE.ShaderMaterial({
          uniforms: { uCenter: { value: new THREE.Vector3() }, uR: { value: R }, uRA: { value: RA }, uSun: this.sunWorld,
            uAtmo: { value: new THREE.Vector3(...b.atmo) }, uStrength: { value: b.atmoStrength }, uWeight: this.weight },
          vertexShader: atmoVert, fragmentShader: atmoFrag, side: THREE.BackSide, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const shell = new THREE.Mesh(sphere, am);
        shell.scale.setScalar(RA);
        holder.add(shell);
        entry.atmo = am;
      }
      if (b.rings) {
        const g = new THREE.RingGeometry(R * 1.239, R * 2.27, 256, 1);
        const rm = new THREE.ShaderMaterial({
          uniforms: { map: { value: ringTex }, uReady: { value: 0 }, uSun: this.sunWorld, uCenter: { value: new THREE.Vector3() },
            uRadius: { value: R }, uN: { value: new THREE.Vector3(0, 1, 0) }, uWeight: this.weight },
          vertexShader: ringVert, fragmentShader: ringFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        });
        const ring = new THREE.Mesh(g, rm);
        ring.rotation.x = -Math.PI / 2;
        ring.renderOrder = 2;
        tilt.add(ring);
        entry.ring = ring; entry.ringMat = rm; entry.ringTex = ringTex;
      }
      if (b.kind === 'sun') {
        const cor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
          uniforms: { uTime: this.time, uWeight: this.weight },
          vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * vec2(length(modelMatrix[0].xyz)); gl_Position = projectionMatrix * mv; }`,
          fragmentShader: /* glsl */`uniform float uTime; uniform float uWeight; varying vec2 vUv; ${NOISE}
            void main(){ float r = length(vUv) * 6.0; if (r < 0.98) discard; float a = atan(vUv.y, vUv.x);
              float rays = 0.65 + 0.35 * fbm3(vec3(cos(a) * 4.0, sin(a) * 4.0, uTime * 0.03 + r * 0.25));
              float g = 0.8 * exp(-(r - 1.0) * 3.2) + 0.22 * exp(-(r - 1.0) * 0.9) * rays;
              g *= (1.0 - smoothstep(3.5, 6.0, r));
              gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * g * 1.8 * uWeight, 1.0); }`,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        cor.scale.setScalar(R * 6);
        cor.renderOrder = 3;
        holder.add(cor);
      }
      this.bodies.set(b.id, entry);
    }

    // far glows so planets read as points of light from afar
    const ids = [...this.bodies.keys()].filter(id => id !== 'sun');
    this.glowIds = ids;
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ids.length * 3), 3));
    gg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(ids.map(id => (this.bodies.get(id).data.kind === 'planet' ? 9 : 5) * Math.min(1.5, devicePixelRatio))), 1));
    gg.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(ids.flatMap(id => this.bodies.get(id).colour)), 3));
    gg.setAttribute('aRadius', new THREE.BufferAttribute(new Float32Array(ids.map(id => this.bodies.get(id).R)), 1));
    gg.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(ids.length), 1));
    this.glowScale = { value: 500 };
    this.glow = new THREE.Points(gg, new THREE.ShaderMaterial({
      uniforms: { uScale: this.glowScale, uWeight: this.weight }, vertexShader: glowVert, fragmentShader: glowFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.glow.frustumCulled = false;
    this.root.add(this.glow);

    this.buildDust();
  }

  buildDust() {
    const planets = SOLAR.filter(b => b.kind === 'planet');
    this.dustPlanets = planets;
    const per = 520, n = per * planets.length;
    const r = rng(7);
    const aPlanet = new Float32Array(n), aPhase = new Float32Array(n), aSeed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      aPlanet[i] = Math.floor(i / per);
      aPhase[i] = Math.pow(r(), 1.25);
      aSeed[i * 3] = r(); aSeed[i * 3 + 1] = r(); aSeed[i * 3 + 2] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aPlanet', new THREE.BufferAttribute(aPlanet, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 3));
    this.dustU = {
      uBasis: { value: planets.map(() => new THREE.Matrix3()) }, uOrbitR: { value: planets.map(p => orbitRadius(p.a)) },
      uAngle: { value: planets.map(() => 0) }, uBodyR: { value: planets.map(p => bodyRadius(p)) },
      uColor: { value: planets.map(p => new THREE.Vector3(...PLANET_COLOURS[p.id])) },
      uWake: this.wake, uTime: this.time, uScale: this.glowScale, uOffset: { value: new THREE.Vector3() },
    };
    for (let i = 0; i < planets.length; i++) this.dustU.uBasis.value[i].copy(this.orbitBasis(planets[i]));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.dustU, vertexShader: dustVert, fragmentShader: dustFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.root.add(this.dust);
  }

  orbitBasis(b) {
    const m = new THREE.Matrix4().makeRotationY((b.node || 0) * DEG).multiply(new THREE.Matrix4().makeRotationX((b.inc || 0) * DEG));
    return new THREE.Matrix3().setFromMatrix4(m);
  }

  // position of body at simDays, in layer-local coordinates (Sun at origin)
  orbitPos(b, days, out) {
    if (b.kind === 'sun') return out.set(0, 0, 0);
    if (b.kind === 'planet') {
      const th = (b.L0 + 360 * days / b.P) * DEG;
      const r = orbitRadius(b.a);
      out.set(Math.cos(th) * r, 0, -Math.sin(th) * r);
      out.applyMatrix3(this.orbitBasis(b));
      return out;
    }
    const parent = this.bodies.get(b.parent);
    this.orbitPos(parent.data, days, out);
    const th = ((b.phase0 || 0) + 360 * days / b.P) * DEG;
    const v = new THREE.Vector3(Math.cos(th) * b.local, 0, -Math.sin(th) * b.local);
    if (b.id === 'moon') v.applyAxisAngle(new THREE.Vector3(1, 0, 0), 5.1 * DEG);
    else {
      if (b.inc) v.applyAxisAngle(new THREE.Vector3(1, 0, 0), b.inc * DEG);
      v.applyAxisAngle(new THREE.Vector3(1, 0, 0), -(parent.data.tilt || 0) * DEG);
    }
    return out.add(v);
  }

  // real heliocentric position in metres (true distances, same angles as the display)
  realPos(id, out = new THREE.Vector3()) {
    const b = this.bodies.get(id).data;
    if (b.kind === 'sun') return out.set(0, 0, 0);
    if (b.kind === 'planet') {
      const th = this.angleOf(b, this.simDays);
      return out.set(Math.cos(th), 0, -Math.sin(th)).applyMatrix3(this.orbitBasis(b)).multiplyScalar(b.a * 1.495978707e11);
    }
    this.realPos(b.parent, out);
    const th = ((b.phase0 || 0) + 360 * this.simDays / b.P) * DEG;
    return out.add(new THREE.Vector3(Math.cos(th), 0, -Math.sin(th)).multiplyScalar(b.a * 1000));
  }

  angleOf(b, days) { return (b.L0 + 360 * days / b.P) * DEG; }

  // advance time. rate in sim days per real second
  advance(dt, rate) {
    this.simDays += rate * dt;
    this.spinDays += Math.min(rate, 0.05) * dt;
    this.time.value += dt;
  }

  posOf(id, out = new THREE.Vector3()) { return out.copy(this.bodies.get(id).pos); }

  update(frame) {
    const days = this.simDays;
    for (const e of this.bodies.values()) this.orbitPos(e.data, days, e.pos);
    const off = frame.pos.clone().negate();
    this.root.position.copy(off);
    this.sunWorld.value.copy(off);
    const tmp = new THREE.Vector3();
    for (const e of this.bodies.values()) {
      e.holder.position.copy(e.pos);
      const b = e.data;
      if (b.kind === 'moon') {
        const p = this.bodies.get(b.parent);
        tmp.subVectors(p.pos, e.pos);
        e.mesh.rotation.y = Math.atan2(-tmp.z, tmp.x) * 0 + (this.spinDays / Math.abs(b.P)) * Math.PI * 2;
      } else if (b.rot) {
        e.mesh.rotation.y = (this.spinDays * 24 / b.rot) * Math.PI * 2;
      }
      if (e.clouds) e.clouds.rotation.y = e.mesh.rotation.y * 1.04 + 0.3;
      const ready = e.tex.userData.ready ? 1 : 0;
      e.mat.uniforms.uReady.value = ready;
      if (e.clouds) e.clouds.material.uniforms.uReady.value = e.cloudTex.userData.ready ? 1 : 0;
      if (e.atmo) e.atmo.uniforms.uCenter.value.copy(e.pos).add(off);
      e.haloMat.uniforms.uCenter.value.copy(e.pos).add(off);
      e.haloMat.uniforms.uGlow.value = e.glow;
      e.halo.visible = e.glow > 0.002;
      e.mat.uniforms.uGlow.value = e.glow;
      if (e.ring) {
        e.ringMat.uniforms.uReady.value = e.ringTex.userData.ready ? 1 : 0;
        e.ringMat.uniforms.uCenter.value.copy(e.pos).add(off);
        const n = new THREE.Vector3(0, 1, 0).applyQuaternion(e.tilt.getWorldQuaternion(new THREE.Quaternion()));
        e.ringMat.uniforms.uN.value.copy(n);
        e.mat.uniforms.uCenter.value.copy(e.pos).add(off);
        e.mat.uniforms.uRingN.value.copy(n);
      }
    }
    // glows
    const gp = this.glow.geometry.attributes.position;
    const ga = this.glow.geometry.attributes.aGlow;
    this.glowIds.forEach((id, i) => { const e = this.bodies.get(id), p = e.pos; gp.setXYZ(i, p.x, p.y, p.z); ga.setX(i, e.glow); });
    gp.needsUpdate = true; ga.needsUpdate = true;
    // dust
    this.dustPlanets.forEach((p, i) => { this.dustU.uAngle.value[i] = this.angleOf(p, days); });
    this.wake.value = frame.wake ?? 0;
    this.dust.visible = this.wake.value > 0.002;
  }

  setCamera(frame, aspect, fov) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(frame.look || new THREE.Vector3());
    c.near = Math.max(1e-4, frame.near ?? frame.dist * 0.02);
    c.far = frame.dist * 4 + 12000;
    c.updateProjectionMatrix();
    this.glowScale.value = (this.renderH || 800) * 0.5 / Math.tan(fov * Math.PI / 360);
  }

  // eased glow per body, from 0 to 1
  setGlow(map) { for (const [id, e] of this.bodies) e.glow = map.get(id) || 0; }

  targets() {
    const out = [];
    for (const e of this.bodies.values()) out.push({ id: e.data.id, pos: e.pos, R: e.R, kind: e.data.kind, parent: e.data.parent });
    return out;
  }

  render(renderer) {
    renderer.render(this.scene, this.camera);
  }
}
