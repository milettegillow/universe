import { LIFE_ORDER } from './data.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor() {
    this.block = $('block');
    this.distance = $('distance');
    this.hoverEl = $('hover');
    this.opening = $('opening');
    this.closeBtn = $('close');
    this.lifeBtn = $('life');
    this.overlay = $('overlay');
    this.shade = $('shade');
    this.key = null;
    this.pending = null;
    this.timer = 0;
    this.openingGone = false;
    this.hoverId = null;
    $('hint').textContent = matchMedia('(hover: none) and (pointer: coarse)').matches ? 'Pinch to leave home' : 'Scroll to leave home';
  }

  hideOpening() {
    if (this.openingGone) return;
    this.openingGone = true;
    this.opening.classList.add('gone');
    setTimeout(() => { this.opening.style.display = 'none'; }, 3000);
  }

  // one block of text at a time, crossfaded
  setBlock(key, html) {
    if (key === this.key && (this.pending === null || this.pending.key === key)) {
      if (key && html !== this.html && this.block.classList.contains('on')) { this.block.innerHTML = html; this.html = html; }
      return;
    }
    if (this.pending && this.pending.key === key) return;
    this.pending = { key, html };
    clearTimeout(this.timer);
    const swap = () => {
      const p = this.pending; this.pending = null;
      this.key = p.key; this.html = p.html;
      this.block.innerHTML = p.html || '';
      if (p.key) requestAnimationFrame(() => this.block.classList.add('on'));
    };
    if (this.block.classList.contains('on')) {
      this.block.classList.remove('on');
      this.timer = setTimeout(swap, 900);
    } else swap();
    this.shade.classList.toggle('on', !!key || this.distance.classList.contains('on'));
  }

  focusBlock(t, line, imagined) {
    const name = `<h2 class="name">${esc(t.name)}${imagined ? '<span class="imagined">Imagined</span>' : ''}</h2>`;
    return `${name}<p class="line">${esc(line)}</p>`;
  }

  stopBlock(s) {
    return `<h2 class="place">${esc(s.place)}</h2><p class="temp">${esc(s.temp)}</p><p class="line">${esc(s.line)}</p>`;
  }

  lineBlock(text, big = true) { return `<p class="line${big ? ' big' : ''}">${esc(text)}</p>`; }

  setDistance(text, on) {
    if (text !== null && this.distText !== text) { this.distance.textContent = text; this.distText = text; }
    this.distance.classList.toggle('on', on);
    this.shade.classList.toggle('on', on || !!this.key);
  }

  setHover(name, x, y) {
    if (!name) { this.hoverEl.classList.remove('on'); this.hoverId = null; return; }
    if (this.hoverEl.textContent !== name) this.hoverEl.textContent = name;
    const w = this.hoverEl.offsetWidth || 120;
    let px = x, py = y;
    if (px + w > innerWidth - 16) px = x - w - 2 * (this.lastOffset || 30);
    this.hoverEl.style.transform = `translate(${Math.round(px)}px, ${Math.round(py - 15)}px)`;
    this.hoverEl.classList.add('on');
  }

  setClose(on) { this.closeBtn.classList.toggle('on', on); this.closeBtn.tabIndex = on ? 0 : -1; }
  setLife(on) { this.lifeBtn.classList.toggle('on', on); this.lifeBtn.tabIndex = on ? 0 : -1; }

  buildLife(targets, onPick) {
    const list = $('life-list');
    list.innerHTML = '';
    for (const id of LIFE_ORDER) {
      const t = targets.get(id);
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.name;
      b.addEventListener('click', () => onPick(id));
      li.appendChild(b);
      list.appendChild(li);
    }
  }

  openOverlay() {
    this.overlay.hidden = false;
    requestAnimationFrame(() => this.overlay.classList.add('on'));
    this.overlayOpen = true;
    setTimeout(() => this.overlay.querySelector('#life-list button')?.focus({ preventScroll: true }), 60);
  }

  closeOverlay() {
    if (!this.overlayOpen) return;
    this.overlayOpen = false;
    this.overlay.classList.remove('on');
    setTimeout(() => { if (!this.overlayOpen) this.overlay.hidden = true; }, 900);
  }
}
