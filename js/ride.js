// "Follow a signal": finds the exact chain of gates that lit one pixel, then replays it.
//
// The simulator can log every flip together with the flip that caused it. So this is not an
// illustration: walking those causes backwards from the pixel leads to the clock pin.
(function (root) {
  const NN = (root.NN = root.NN || {});

  class Ride {
    constructor(machine, L) {
      this.m = machine; this.L = L; this.nl = machine.info.nl;
      this.where = new Map();
      machine.info.screen.forEach((bits, a) => bits.forEach((q, b) => this.where.set(q, [(a % 4) * 8 + b, a >> 2])));
      this.segs = null;
    }

    /** Run ahead to the next time the ball is drawn, note how it came about, and wind back. */
    find() {
      const s = this.m.sim;
      for (let i = 0; i < 3000 && (s.nChanged || s.half & 1); i++) s.crawl();
      for (let c = 0; c < 1500; c++) {
        const back = { val: s.val.slice(), steps: s.steps, half: s.half, when: s.when.slice(), held: this.m.held, frac: this.m.frac };
        const log = (s.log = []);
        s.phase(); const mid = log.length; s.phase();
        s.log = null;
        for (let i = mid; i < log.length; i += 2) {
          const at = this.where.get(log[i]);
          if (!at || !s.val[log[i]] || at[1] < 2 || at[1] > 28 || back.val[log[i]]) continue;
          const path = this.trace(log, i, mid);
          if (!path) continue;
          s.val.set(back.val); s.when.set(back.when); s.steps = back.steps; s.half = back.half; s.nChanged = 0;
          this.m.held = back.held; this.m.frac = 0;
          s.act.fill(0);
          return { ...path, pixel: at, start: back.steps, address: this.m.address };
        }
      }
      return null;
    }

    trace(log, i, mid) {
      const nl = this.nl, back = (i) => { const p = []; for (; i >= 0; i = log[i + 1]) p.push(log[i]); return p.reverse(); };
      const write = back(i);                               // second half of the beat: the write itself
      const k = write.findIndex((g) => /^picture byte \d+$/.test(nl.name[nl.a[g]] || ""));
      if (k < 0) return null;
      const sel = nl.a[write[k]];
      let j = -1;
      for (let q = 0; q < mid; q += 2) if (log[q] === sel) j = q;
      if (j < 0) return null;                              // this byte was already selected
      const choose = back(j);                              // first half: finding the place
      if (choose[0] !== nl.pins.CLK || choose.length < 25) return null;
      return { choose, write: write.slice(k) };
    }

    /** The drawn metal from the gate driving net a to the input of gate b, as points. */
    wire(a, b) {
      const L = this.L, nl = this.nl, S = L.seg;
      if (!this.segs) { this.segs = new Map(); L.segNet.forEach((n, i) => { if (!this.segs.has(n)) this.segs.set(n, []); this.segs.get(n).push(i); }); }
      const pin = nl.a[b] === a ? L.PIN.a : L.PIN.b;
      let p = [L.gx[b] + pin[0], L.gy[b] + pin[1]];
      const pts = [p], list = this.segs.get(a) || [];
      for (let guard = 0; guard < 40; guard++) {
        let best = -1, bd = -1;
        for (const i of list) {
          const x0 = S[i * 6], y0 = S[i * 6 + 1], x1 = S[i * 6 + 2], y1 = S[i * 6 + 3], e = .02;
          if (p[0] < Math.min(x0, x1) - e || p[0] > Math.max(x0, x1) + e || p[1] < Math.min(y0, y1) - e || p[1] > Math.max(y0, y1) + e) continue;
          const len = Math.abs(p[0] - x0) + Math.abs(p[1] - y0);
          if (len > e && (best < 0 || S[i * 6 + 4] < bd)) { best = i; bd = S[i * 6 + 4]; }
        }
        if (best < 0) break;
        p = [S[best * 6], S[best * 6 + 1]];
        pts.push(p);
        if (bd < .01) break;
      }
      pts.reverse();
      let len = 0; const at = [0];
      for (let i = 1; i < pts.length; i++) at.push(len += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]));
      return { pts, at, len };
    }

    static along(w, f) {
      const d = w.len * f;
      for (let i = 1; i < w.pts.length; i++) if (d <= w.at[i]) { const k = (d - w.at[i - 1]) / (w.at[i] - w.at[i - 1] || 1), a = w.pts[i - 1], b = w.pts[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
      return w.pts[w.pts.length - 1];
    }
  }
  NN.Ride = Ride;
})(typeof window !== "undefined" ? window : globalThis);
