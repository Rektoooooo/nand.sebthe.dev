// Moving the camera: where the seven stops are, how to fly between them, how to zoom by hand.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const MM = 400, RHO = 1.4;
  const smooth = (t) => t * t * (3 - 2 * t), clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // How the camera leans at each depth: [height of view in tracks, pitch, yaw]
  const LEAN = [[52800, .30, 0], [22000, .52, 0], [2520, .34, 0], [900, .52, .10], [330, .62, .20], [34, .42, .12], [6.4, .32, 0], [.6, .20, 0], [.00115, .58, .34]];

  /** The smoothest path between two views: out, across and in again (van Wijk and Nuij, 2003). */
  function path(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), w0 = a.h, w1 = b.h, k = Math.log(w1 / w0), R2 = RHO * RHO;
    if (d < 1e-7 * Math.min(w0, w1) || d < 1e-9) return { length: Math.abs(k) / RHO, at: (s) => ({ x: b.x, y: b.y, h: w0 * Math.exp(Math.sign(k) * RHO * s) }) };
    const b0 = (w1 * w1 - w0 * w0 + R2 * R2 * d * d) / (2 * w0 * R2 * d), b1 = (w1 * w1 - w0 * w0 - R2 * R2 * d * d) / (2 * w1 * R2 * d);
    const r0 = -Math.asinh(b0), r1 = -Math.asinh(b1), S = (r1 - r0) / RHO;
    return {
      length: S, at: (s) => {
        // measured from the nearer end, so that a dive onto one atom does not lose its aim
        const r = RHO * s + r0, u = (w0 / R2) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0)), v = (w1 / R2) * (Math.sinh(r1) - Math.cosh(r1) * Math.tanh(r));
        const h = (w0 * Math.cosh(r0)) / Math.cosh(r);
        return s * 2 < S ? { x: a.x + (dx * u) / d, y: a.y + (dy * u) / d, h } : { x: b.x - (dx * v) / d, y: b.y - (dy * v) / d, h };
      },
    };
  }

  class Flight {
    constructor(cam, info, L) {
      this.cam = cam; this.info = info; this.L = L; this.nl = info.nl;
      this.cx = L.W / 2; this.cy = L.H / 2;
      this.atRest = true;                     // resting at the console, and keeping it in place. Any flight or zoom ends that.
      this.tiltP = 0; this.tiltY = 0;            // how far the visitor has leaned the view
      this.wobbleP = 0; this.wobbleY = 0;
      this.pending = 0; this.anchor = null;      // zoom still to be done, and the point it is about
      this.vx = 0; this.vy = 0;
      this.leg = null; this.calm = false;
      this.free = { top: 0, bottom: 1 };         // part of the window the console may use
      // a coarse grid to find gates by position
      this.bins = new Map();
      for (let g = this.nl.nPins; g < this.nl.a.length; g++) { const k = this.key(L.gx[g] + 5, L.gy[g] + 6); if (!this.bins.has(k)) this.bins.set(k, []); this.bins.get(k).push(g); }
      this.home = this.nl.name.indexOf("sum bit 0");
    }
    key(x, y) { return Math.floor(x / 24) * 4096 + Math.floor(y / 24); }

    /** The gate under a point, or with near = true the closest one. */
    gateAt(x, y, near) {
      const L = this.L; let best = -1, bd = near ? 1e9 : .01;
      const span = near ? 3 : 1, kx = Math.floor(x / 24), ky = Math.floor(y / 24);
      for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) for (const g of this.bins.get((kx + i) * 4096 + ky + j) || []) {
        const dx = Math.max(L.gx[g] - x, 0, x - L.gx[g] - 10), dy = Math.max(L.gy[g] - y, 0, y - L.gy[g] - 12), d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = g; }
      }
      return best;
    }
    blockAt(x, y) {
      for (const k in this.L.blocks) { const b = this.L.blocks[k]; if (x > b.x - 16 && x < b.x + b.w + 16 && y > b.y - 16 && y < b.y + b.h + 16) return k; }
      return null;
    }
    /** The four switches of a gate: two that pull up (p) and two that pull down (n). */
    channel(g, i) { return { x: this.L.gx[g] + [3, 6, 3, 6][i], y: this.L.gy[g] + [3.1, 3.1, 9.65, 9.65][i] }; }
    channelNear(x, y) {
      const g = this.gateAt(x, y, true); if (g < 0) return null;
      let b = 0, bd = 1e9;
      for (let i = 0; i < 4; i++) { const c = this.channel(g, i), d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; b = i; } }
      return { gate: g, i: b, ...this.channel(g, b) };
    }

    // ---- the seven stops --------------------------------------------------------------------

    get aspect() { return this.cam.w / this.cam.hpx; }
    heights() {
      const a = this.aspect, room = Math.max(.25, this.free.bottom - this.free.top);
      return [Math.max(168 / a, 100 / room) * MM, Math.max(55, 54 / a) * MM, Math.max(6.75, 9.4 / a) * MM, Math.max(330, 250 / a), Math.max(34, 26 / a), Math.max(6.4, 5 / a), Math.max(.00115, .0010 / a)];
    }
    /** Where stop i is. From close by, "gate" means the gate you are looking at. */
    stop(i) {
      const h = this.heights()[i], c = this.cam;
      if (i < 3) return { x: this.cx, y: this.cy + (i < 2 ? 0 : this.aspect > 1.25 ? 190 : 20), h };      // wide: a little higher, so that the buttons don't cover the picture memory
      if (i === 3) { const b = this.L.blocks[this.close() ? this.blockAt(c.x, c.y) || "arithmetic" : "arithmetic"]; return b.w < 900 && b.h < 500 ? { x: b.x + b.w / 2, y: b.y + b.h / 2, h } : { x: this.close() ? c.x : b.x + b.w / 2, y: this.close() ? c.y : b.y + b.h / 2, h }; }
      const t = this.target();
      if (i === 4) return { x: this.L.gx[t.gate] + 5, y: this.L.gy[t.gate] + 6, h };
      return { x: t.x, y: t.y, h };
    }
    close() { return this.cam.h < 1100; }
    target() {
      const c = this.cam;
      if (this.close()) {
        const n = this.channelNear(c.x, c.y);
        if (n && c.h < 14) return n;
        if (n && c.h < 200) { const i = 2; return { gate: n.gate, i, ...this.channel(n.gate, i) }; }
      }
      return { gate: this.home, i: 2, ...this.channel(this.home, 2) };
    }
    /** Depth as a number from 0 (console) to 6 (atoms). */
    depth(h) {
      const s = this.heights(); h = h || this.cam.h;
      for (let i = 0; i < 6; i++) if (h >= s[i + 1]) return i + clamp(Math.log(s[i] / h) / Math.log(s[i] / s[i + 1]), 0, 1);
      return 6;
    }
    heightAt(d) { const s = this.heights(), i = Math.min(5, Math.floor(d)); return s[i] * Math.pow(s[i + 1] / s[i], d - i); }

    // ---- flying -----------------------------------------------------------------------------

    /** Fly to a view. Resolves with false if the visitor took over on the way. */
    to(v, seconds) {
      this.halt(); this.atRest = false;
      const c = this.cam, a = { x: c.x, y: c.y, h: c.h };
      if (this.calm) { c.x = v.x; c.y = v.y; c.h = v.h; this.tiltP = this.tiltY = 0; return new Promise((r) => setTimeout(() => r(true), 60)); }
      const p = path(a, v), time = seconds || clamp(.7 + p.length * .5, .9, 7);
      return new Promise((done) => { this.leg = { p, v, t: 0, time, done, p0: this.tiltP, y0: this.tiltY }; });
    }
    halt() { const l = this.leg; this.leg = null; this.pending = 0; this.vx = this.vy = 0; this.pull = null; if (l) l.done(false); }

    zoomAbout(x, y, f) {
      this.atRest = false;
      const c = this.cam, s = this.heights(), h = clamp(c.h * f, s[6] * .8, s[0] * 1.06); f = h / c.h;
      c.x = x + (c.x - x) * f; c.y = y + (c.y - y) * f; c.h = h;
    }
    /** Ask for a zoom by a factor of e^k about a window point. */
    zoom(k, px, py) { if (this.leg) this.halt(); this.atRest = false; this.pending += k; this.anchor = [px, py]; this.pull = null; }
    /** Glide to a depth, for the ruler. */
    glide(d) { if (this.leg) this.halt(); this.atRest = false; this.pull = this.heightAt(d); }

    pan(dx, dy) { this.cam.x += dx; this.cam.y += dy; }

    lean() {
      const c = this.cam, k = LEAN, h = c.e;
      let p = k[0][1], y = k[0][2];
      for (let i = 1; i < k.length; i++) {
        if (h > k[i][0] || i === k.length - 1) { const t = smooth(clamp(Math.log(k[i - 1][0] / h) / Math.log(k[i - 1][0] / k[i][0]), 0, 1)); p = k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t; y = k[i - 1][2] + (k[i][2] - k[i - 1][2]) * t; break; }
      }
      c.pitch = clamp(p + this.tiltP + this.wobbleP, 0, 1.25); c.yaw = y + this.tiltY + this.wobbleY;
    }

    update(dt, dragging) {
      const c = this.cam, L = this.L;
      if (this.leg) {
        const l = this.leg; l.t = Math.min(1, l.t + dt / l.time);
        const e = l.t < .5 ? 4 * l.t ** 3 : 1 - Math.pow(-2 * l.t + 2, 3) / 2, q = .25 * l.t + .75 * e, s = l.t === 1 ? l.v : l.p.at(q * l.p.length);
        c.x = s.x; c.y = s.y; c.h = s.h; this.tiltP = l.p0 * (1 - e); this.tiltY = l.y0 * (1 - e);
        if (l.t === 1) { this.leg = null; l.done(true); }
        return this.lean();
      }
      let inward = false;
      if (this.pull) {
        const left = Math.log(this.pull / c.h), k = left * (1 - Math.exp(-dt * 9));
        const t = left < 0 ? this.target() : { x: c.x, y: c.y };
        this.zoomAbout(t.x, t.y, Math.exp(k)); inward = left < 0;
        if (Math.abs(left) < .002) this.pull = null;
      } else if (Math.abs(this.pending) > .0005) {
        const k = this.pending * (1 - Math.exp(-dt * 13)); this.pending -= k; inward = k < 0;
        const p = c.pick(this.anchor[0], this.anchor[1], 0) || [c.x, c.y];
        this.zoomAbout(p[0], p[1], Math.exp(k));
      }
      if (!dragging) { this.pan(this.vx * dt, this.vy * dt); const f = Math.exp(-dt * 5); this.vx *= f; this.vy *= f; }

      // close in, the view slides onto the nearest switch, so a dive always ends in a channel
      if (inward && c.h < 16) { const t = this.channelNear(c.x, c.y); if (t) { const k = 1 - Math.exp(-dt * 14 * smooth(clamp((16 - c.h) / 12, 0, 1))); c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; } }
      if (c.h < 1.3) { const t = this.channelNear(c.x, c.y), r = .22; if (t) { c.x = clamp(c.x, t.x - r, t.x + r); c.y = clamp(c.y, t.y - (t.i > 1 ? .7 : 1.1), t.y + (t.i > 1 ? .7 : 1.1)); } }
      // and from far away it slides back to the middle
      const M = L.margin * .4, rx = Math.max(0, L.W / 2 + M - c.h * this.aspect * .36), ry = Math.max(0, L.H / 2 + M - c.h * .36), k = 1 - Math.exp(-dt * 10);
      const tx = clamp(c.x, this.cx - rx, this.cx + rx), ty = clamp(c.y, this.cy - ry, this.cy + ry);
      if (c.h > 9000) { c.x = tx; c.y = ty; } else { c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; }
      this.lean();
    }
  }
  Flight.path = path;
  NN.Flight = Flight;
})(typeof window !== "undefined" ? window : globalThis);
