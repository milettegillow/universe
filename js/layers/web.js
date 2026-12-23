import * as THREE from '../vendor/three.module.min.js';
import { makeUniforms, pointsFrom } from './spiral.js';
import { rng, gauss } from '../math.js';

// The observable universe, in billions of light years: a web of filaments and voids
export class WebLayer {
  constructor() {
    this.name = 'web';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.spin = new THREE.Group();
    this.root.add(this.spin);
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1e5);
    this.u = makeUniforms({ uGain: { value: 1 } });
    this.u.uMaxPx.value = 10;
    this.u.uBig.value = 0.6;
    this.weight = this.u.uWeight;
    const R = 46.5;
    const r = rng(2024);
    const nodes = [];
    while (nodes.length < 620) {
      const p = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).multiplyScalar(R);
      if (p.length() < R) nodes.push({ p, mass: Math.pow(r(), 3) });
    }
    const arr = [];
    const fade = p => { const l = p.length(); return Math.max(0, Math.min(1, (R - l) / 6)); };
    const add = (p, c, s, b) => { const f = fade(p); if (f <= 0) return; arr.push(p.x, p.y, p.z, c[0] * b * f, c[1] * b * f, c[2] * b * f, s); };
    const FIL = [0.55, 0.62, 1.0], WARM = [1.0, 0.78, 0.5], VIOLET = [0.75, 0.55, 1.0];
    const edges = new Set();
    for (let i = 0; i < nodes.length; i++) {
      const d = nodes.map((n, j) => [n.p.distanceToSquared(nodes[i].p), j]).sort((a, b) => a[0] - b[0]);
      for (let k = 1; k <= 3; k++) {
        const j = d[k][1];
        if (Math.sqrt(d[k][0]) > 17) continue;
        edges.add(i < j ? `${i}-${j}` : `${j}-${i}`);
      }
    }
    for (const e of edges) {
      const [i, j] = e.split('-').map(Number);
      const a = nodes[i].p, b = nodes[j].p;
      const len = a.distanceTo(b);
      const n = Math.floor(len * 26);
      const bend = new THREE.Vector3(gauss(r), gauss(r), gauss(r)).multiplyScalar(len * 0.12);
      for (let k = 0; k < n; k++) {
        let t = r();
        t = t < 0.5 ? 0.5 * Math.pow(2 * t, 1.6) : 1 - 0.5 * Math.pow(2 * (1 - t), 1.6);
        const p = a.clone().lerp(b, t).addScaledVector(bend, Math.sin(Math.PI * t));
        const w = 0.18 + 0.35 * Math.sin(Math.PI * t);
        p.add(new THREE.Vector3(gauss(r), gauss(r), gauss(r)).multiplyScalar(w));
        const c = r() < 0.25 ? VIOLET : FIL;
        add(p, c, 0.1 + r() * 0.14, 0.32 + 0.3 * r());
      }
    }
    for (const nd of nodes) {
      const n = 40 + Math.floor(nd.mass * 500);
      for (let k = 0; k < n; k++) {
        const rr = Math.abs(gauss(r)) * (0.25 + nd.mass * 0.8);
        const p = nd.p.clone().add(new THREE.Vector3(gauss(r), gauss(r), gauss(r)).normalize().multiplyScalar(rr));
        add(p, WARM, 0.1 + r() * 0.18, 0.5 + 0.8 * r());
      }
      add(nd.p, WARM, 1.2 + nd.mass * 2.5, 0.12 + nd.mass * 0.2);
    }
    for (let k = 0; k < 14000; k++) {
      const p = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).multiplyScalar(R);
      add(p, FIL, 0.12, 0.12);
    }
    this.points = pointsFrom(arr, this.u);
    this.spin.add(this.points);
  }

  update(frame, dt) {
    this.root.position.set(-frame.pos.x, -frame.pos.y, -frame.pos.z);
    this.spin.rotation.y += dt * 0.0035;
    this.spin.rotation.x = Math.sin(performance.now() * 0.00002) * 0.04;
    this.u.uNear.value = frame.dist * 0.05;
  }

  setCamera(frame, aspect, fov, h) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.near = Math.max(1e-12, frame.dist * 0.001);
    c.far = frame.dist * 100 + 500;
    c.updateProjectionMatrix();
    this.u.uScale.value = h * 0.5 / Math.tan(fov * Math.PI / 360);
  }

  targets() { return []; }
  render(renderer) { if (this.weight.value > 0.002) renderer.render(this.scene, this.camera); }
}
