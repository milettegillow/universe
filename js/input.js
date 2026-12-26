// Pointer, wheel, pinch and keyboard input. Tells drags apart from clicks.
const IS_MAC = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
// Safari says outright whether the direction was inverted from the device; elsewhere assume macOS does
const wheelInverted = e => typeof e.webkitDirectionInvertedFromDevice === 'boolean' ? e.webkitDirectionInvertedFromDevice : IS_MAC;

export class Input {
  constructor(el, handlers) {
    this.el = el; this.h = handlers;
    this.pointers = new Map();
    this.hover = null;
    this.touch = false;
    this.pinchDist = 0;
    // wheel gestures: a gap of 150ms or more starts a new one
    this.lastWheel = -1e9; this.gestureStart = 0;
    this.pendingWheel = 0;
    el.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    el.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', e => this.onUp(e, true));
    el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { this.hover = null; this.h.hover(null); } });
    // stop the page itself from zooming or scrolling
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', e => { if (e.target === el || e.touches.length > 1) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', e => e.preventDefault());
    window.addEventListener('keydown', e => {
      if (e.ctrlKey && ['+', '-', '=', '0'].includes(e.key)) e.preventDefault();
      this.h.key(e);
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  onWheel(e) {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= 400;
    // scrolling up always zooms in, by how the fingers or wheel physically move: Macs invert wheel events
    // (natural scrolling), so turn them back. A trackpad pinch (ctrl+wheel) is never inverted.
    if (!e.ctrlKey && wheelInverted(e)) dy = -dy;
    // trackpad pinch arrives as ctrl+wheel
    const k = e.ctrlKey ? 0.012 : 0.0022;
    dy = Math.max(-240, Math.min(240, dy));
    const now = performance.now();
    const fresh = now - this.lastWheel >= 150;
    if (fresh) this.gestureStart = now;
    this.lastWheel = now;
    // momentum from a gesture that began before the last selection is ignored
    if (this.h.wheelGate && !this.h.wheelGate(this.gestureStart)) return;
    // each gesture says once where it began and which way it went
    if (fresh && dy !== 0) this.h.gesture?.({ x: e.clientX, y: e.clientY, dir: Math.sign(dy), touch: false });
    this.pendingWheel += dy * k;
  }

  // release wheel input over a few frames so that a stepped mouse wheel glides
  tick(dt) {
    const p = this.pendingWheel;
    if (p === 0) return;
    const take = Math.abs(p) < 2e-4 ? p : p * (1 - Math.exp(-dt / 0.045));
    this.pendingWheel -= take;
    this.h.zoom(take, 'wheel');
  }

  clearWheel() { this.pendingWheel = 0; }

  onDown(e) {
    this.touch = e.pointerType === 'touch';
    this.el.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchFresh = true;
      for (const p of this.pointers.values()) p.moved = 99;
    }
    this.h.start();
  }

  onMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && e.target === this.el) { this.hover = [e.clientX, e.clientY]; this.h.hover(this.hover); }
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(p.x - p.sx, p.y - p.sy));
    if (this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0 && d > 0) {
        const v = -Math.log(d / this.pinchDist) * 2.6;
        // the pinch's direction is known at its first real movement; its midpoint says what it is over
        if (this.pinchFresh && Math.abs(v) > 0.004) {
          this.pinchFresh = false;
          this.h.gesture?.({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dir: Math.sign(v), touch: true });
        }
        this.h.zoom(v, 'pinch');
      }
      this.pinchDist = d;
      return;
    }
    if (p.moved > 6) {
      this.el.classList.add('dragging');
      this.h.drag(dx, dy);
    }
    if (e.pointerType === 'mouse') { this.hover = [e.clientX, e.clientY]; this.h.hover(this.hover); }
  }

  onUp(e, cancel) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    this.el.classList.remove('dragging');
    if (!cancel && p.moved < 8 && performance.now() - p.t < 600 && this.pointers.size === 0) this.h.click(e.clientX, e.clientY, e.pointerType);
  }
}
