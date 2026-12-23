import * as THREE from './vendor/three.module.min.js';

// Lazy texture loading: a request returns a texture object immediately (blank until loaded),
// requests are served one or two at a time in priority order.
const cache = new Map();
const queue = [];
let active = 0;
let renderer = null;
const MAX = 2;

export function initTextures(r) { renderer = r; }

function pump() {
  while (active < MAX && queue.length) {
    queue.sort((a, b) => b.priority - a.priority);
    const job = queue.shift();
    active++;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      job.tex.image = img;
      job.tex.needsUpdate = true;
      job.tex.userData.ready = true;
      job.resolve(job.tex);
      active--; pump();
    };
    img.onerror = () => { active--; job.resolve(job.tex); pump(); };
    img.src = job.url;
  }
}

export function texture(name, { priority = 0, srgb = true, repeat = false } = {}) {
  const url = name.includes('.') ? `/assets/tex/${name}` : `/assets/tex/${name}.webp`;
  if (cache.has(url)) {
    const c = cache.get(url);
    const q = queue.find(j => j.url === url);
    if (q) q.priority = Math.max(q.priority, priority);
    return c.tex;
  }
  const tex = new THREE.Texture();
  tex.userData.ready = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  cache.set(url, { tex, promise });
  queue.push({ url, tex, priority, resolve });
  pump();
  return tex;
}

export function bump(name, priority) {
  const url = name.includes('.') ? `/assets/tex/${name}` : `/assets/tex/${name}.webp`;
  const q = queue.find(j => j.url === url);
  if (q) q.priority = Math.max(q.priority, priority);
}

export function ready(name) {
  const url = name.includes('.') ? `/assets/tex/${name}` : `/assets/tex/${name}.webp`;
  const c = cache.get(url);
  return c ? c.promise : Promise.resolve(null);
}

export function pending() { return queue.length + active; }
