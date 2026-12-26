import * as THREE from '../vendor/three.module.min.js';

// A soft, warm swell of light around a distant body when it is hovered: gaussian falloff, never a line.
const vert = /* glsl */`
attribute float aR; attribute float aGlow;
uniform float uScale; uniform float uPr; uniform float uMin; uniform float uMax; uniform float uMult;
varying float vG;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float projR = aR * uScale / max(1e-9, -mv.z);
  vG = aGlow;
  gl_PointSize = aGlow > 0.001 ? clamp(projR * uMult, uMin, uMax) * (0.8 + 0.35 * aGlow) * uPr : 0.0;
}`;
const frag = /* glsl */`
uniform float uWeight; uniform float uGain;
varying float vG;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = (exp(-r * r * 6.0) * 0.45 + exp(-r * 3.0) * 0.3) * (1.0 - smoothstep(0.7, 1.0, r));
  gl_FragColor = vec4(vec3(0.815, 0.579, 0.275) * a * vG * uGain * uWeight, 1.0);
}`;

export function makeHalo(items, { scale, pr, weight, min = 60, max = 480, mult = 2.4, gain = 1 }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(items.flatMap(i => i.pos), 3));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(items.map(i => i.R), 1));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(items.map(() => 0), 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uScale: scale, uPr: pr, uWeight: weight, uMin: { value: min }, uMax: { value: max }, uMult: { value: mult }, uGain: { value: gain } },
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  pts.frustumCulled = false;
  pts.renderOrder = 10;
  pts.visible = false;
  pts.setGlow = map => {
    const a = g.attributes.aGlow;
    let any = false;
    items.forEach((it, i) => { const v = (map.get(it.id) || 0) * (it.k ?? 1); a.setX(i, v); if (v > 0.001) any = true; });
    a.needsUpdate = true;
    pts.visible = any;
  };
  return pts;
}
