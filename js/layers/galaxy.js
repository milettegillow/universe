import * as THREE from '../vendor/three.module.min.js';
import { spiralGroup, makeUniforms } from './spiral.js';
import { FRAMES } from '../data.js';
import { makeHalo } from './halo.js';

// The Milky Way, in thousands of light years. Galactic centre at the origin, Sun at FRAMES.sunInGalaxy.
export class GalaxyLayer {
  constructor() {
    this.name = 'galaxy';
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.001, 1e7);
    this.u = makeUniforms();
    this.weight = this.u.uWeight;
    this.u.uBig.value = 0.5;
    // arms placed so the Sun (at angle pi, 26.7 kly) sits between the Sagittarius and Perseus arms
    this.galaxy = spiralGroup({
      seed: 11, radius: 52, scaleLen: 12, thick: 0.4, pitch: 13.5, r0: 10, armWidth: 2.3,
      arms: [[0.35, 1], [0.35 + Math.PI, 1], [0.35 + Math.PI / 2, 0.55], [0.35 + Math.PI * 1.5, 0.55]],
      barLen: 15, barAngle: -0.47, bulge: 3.3, starSize: 0.035, nDisc: 150000,
    }, this.u);
    this.root.add(this.galaxy);
    this.sun = new THREE.Vector3(...FRAMES.sunInGalaxy);
    this.halo = makeHalo([{ id: 'sagittarius-a', pos: [0, 0, 0], R: 0.6 }], { scale: this.u.uScale, pr: this.u.uPr, weight: this.u.uWeight, min: 70, max: 220, mult: 2.0, gain: 1.1 });
    this.root.add(this.halo);
  }

  setGlow(map) { this.halo.setGlow(map); }

  update(frame) {
    this.root.position.set(-frame.pos.x, -frame.pos.y, -frame.pos.z);
    this.u.uNear.value = Math.max(frame.dist * 0.08, 0.25);
  }

  setCamera(frame, aspect, fov, h) {
    const c = this.camera;
    c.aspect = aspect; c.fov = fov;
    c.position.copy(frame.offset).multiplyScalar(frame.dist);
    c.up.set(0, 1, 0);
    c.lookAt(0, 0, 0);
    c.near = Math.max(1e-9, frame.dist * 0.001);
    c.far = frame.dist * 100 + 1000;
    c.updateProjectionMatrix();
    this.u.uScale.value = h * 0.5 / Math.tan(fov * Math.PI / 360);
  }

  targets() { return [{ id: 'sagittarius-a', pos: new THREE.Vector3(0, 0, 0), R: 0, kind: 'blackhole' }]; }

  render(renderer) { if (this.weight.value > 0.002) renderer.render(this.scene, this.camera); }
}
