import * as THREE from './vendor/three.module.min.js';
import { TONEMAP, FINITE } from './glsl.js';

export const FS_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export class FullScreen {
  constructor(material) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }
  set material(m) { this.mesh.material = m; }
  get material() { return this.mesh.material; }
  render(renderer, target) { renderer.setRenderTarget(target); renderer.render(this.scene, this.camera); }
}

const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(4, 4, { ...rtOpts, depthBuffer: true });
    this.levels = [];
    for (let i = 0; i < 6; i++) this.levels.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));
    this.ups = [];
    for (let i = 0; i < 5; i++) this.ups.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));

    this.downMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 }, uFirst: { value: 0 } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; uniform float uFirst; varying vec2 vUv;
        ${FINITE}
        vec3 s(vec2 o){ vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb; return uFirst > 0.5 ? finite3(c) : c; }
        void main(){
          vec3 c = s(vec2(0)) * 0.5 + (s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1))) * 0.125;
          if (uFirst > 0.5){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uThreshold, uThreshold + 1.2, l); c = min(c, vec3(60.0)); }
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.upMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uTexel; varying vec2 vUv;
        void main(){
          vec3 c = vec3(0.0);
          c += texture2D(tSrc, vUv + vec2(-1,-1) * uTexel).rgb; c += texture2D(tSrc, vUv + vec2(0,-1) * uTexel).rgb * 2.0; c += texture2D(tSrc, vUv + vec2(1,-1) * uTexel).rgb;
          c += texture2D(tSrc, vUv + vec2(-1,0) * uTexel).rgb * 2.0; c += texture2D(tSrc, vUv).rgb * 4.0; c += texture2D(tSrc, vUv + vec2(1,0) * uTexel).rgb * 2.0;
          c += texture2D(tSrc, vUv + vec2(-1,1) * uTexel).rgb; c += texture2D(tSrc, vUv + vec2(0,1) * uTexel).rgb * 2.0; c += texture2D(tSrc, vUv + vec2(1,1) * uTexel).rgb;
          gl_FragColor = vec4(c / 16.0 + texture2D(tAdd, vUv).rgb, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.22 }, uExposure: { value: 1.0 },
        uTime: { value: 0 }, uFade: { value: 0 }, uDim: { value: 0 }, uGrain: { value: 0.035 }, uRes: { value: new THREE.Vector2(1, 1) },
        uVignette: { value: 0.55 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uBloom; uniform float uExposure; uniform float uTime;
        uniform float uFade; uniform float uDim; uniform float uGrain; uniform vec2 uRes; uniform float uVignette; varying vec2 vUv;
        ${TONEMAP}
        ${FINITE}
        float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        void main(){
          vec3 c = finite3(texture2D(tScene, vUv).rgb);
          vec3 b = finite3(texture2D(tBloom, vUv).rgb);
          c = c + b * uBloom;
          c *= uExposure;
          c = aces(c);
          // warm, slightly lifted blacks, gentle gold in the highlights
          c = pow(c, vec3(0.98, 1.0, 1.04));
          c = mix(c, c * vec3(1.03, 1.0, 0.95), smoothstep(0.2, 0.9, dot(c, vec3(0.33))));
          vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
          float v = 1.0 - uVignette * smoothstep(0.35, 1.25, length(q));
          c *= v;
          c = pow(c, vec3(1.0 / 2.2));
          float g = h(vUv * uRes + fract(uTime * 13.17) * 917.0) - 0.5;
          c += g * uGrain * (0.6 + 0.4 * (1.0 - dot(c, vec3(0.33))));
          c *= (1.0 - uFade) * (1.0 - uDim * 0.55);
          gl_FragColor = vec4(finite3(c), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.fs = new FullScreen(this.compMat);
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.target.setSize(w, h);
    let lw = Math.max(1, w >> 1), lh = Math.max(1, h >> 1);
    for (let i = 0; i < this.levels.length; i++) {
      this.levels[i].setSize(lw, lh);
      if (i < this.ups.length) this.ups[i].setSize(lw, lh);
      lw = Math.max(1, lw >> 1); lh = Math.max(1, lh >> 1);
    }
    this.compMat.uniforms.uRes.value.set(w, h);
  }

  // source: texture holding the HDR frame
  finish(source, params) {
    const r = this.renderer;
    const L = this.levels;
    let src = source;
    for (let i = 0; i < L.length; i++) {
      this.downMat.uniforms.tSrc.value = src;
      this.downMat.uniforms.uTexel.value.set(1 / (i === 0 ? this.w : L[i - 1].width), 1 / (i === 0 ? this.h : L[i - 1].height));
      this.downMat.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.downMat.uniforms.uThreshold.value = params.threshold ?? 0.9;
      this.fs.material = this.downMat;
      this.fs.render(r, L[i]);
      src = L[i].texture;
    }
    // upsample: ups[i] = blur(level i+1 or ups[i+1]) + level i
    let up = L[L.length - 1].texture;
    for (let i = L.length - 2; i >= 0; i--) {
      this.upMat.uniforms.tSrc.value = up;
      this.upMat.uniforms.tAdd.value = L[i].texture;
      this.upMat.uniforms.uTexel.value.set(1 / L[i + 1].width, 1 / L[i + 1].height);
      this.fs.material = this.upMat;
      this.fs.render(r, this.ups[i]);
      up = this.ups[i].texture;
    }
    const u = this.compMat.uniforms;
    u.tScene.value = source;
    u.tBloom.value = up;
    u.uBloom.value = params.bloom ?? 0.22;
    u.uExposure.value = params.exposure ?? 1;
    u.uTime.value = params.time;
    u.uFade.value = params.fade ?? 0;
    u.uDim.value = params.dim ?? 0;
    this.fs.material = this.compMat;
    this.fs.render(r, null);
  }
}
