// Event-driven simulator. Every gate takes exactly one gate delay to answer.
//
// There is no shortcut anywhere: no behavioural memory, no edge-triggered register, no
// lookup of the program. One step looks at every gate whose input just changed, works out
// its NAND, and then flips the ones that disagree, all at once.
(function (root) {
  const NN = (root.NN = root.NN || {});

  class Sim {
    constructor(nl, seed) {
      const n = (this.n = nl.a.length);
      this.nPins = nl.nPins;
      this.pins = nl.pins;
      this.a = Int32Array.from(nl.a);
      this.b = Int32Array.from(nl.b);
      this.a0 = Int32Array.from(nl.a);   // the wiring as designed, for repairs
      this.b0 = Int32Array.from(nl.b);
      this.val = new Uint8Array(n);
      this.act = new Uint16Array(n);     // flips since the renderer last looked
      this.when = new Float64Array(n).fill(-1e9);  // step of the last flip

      // fan-out lists: which gates listen to net i
      const cnt = new Int32Array(n + 1);
      for (let g = this.nPins; g < n; g++) {
        cnt[this.a[g] + 1]++;
        if (this.b[g] !== this.a[g]) cnt[this.b[g] + 1]++;
      }
      for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
      this.first = cnt.slice();
      this.fan = new Int32Array(cnt[n]);
      const at = cnt.slice();
      for (let g = this.nPins; g < n; g++) {
        this.fan[at[this.a[g]]++] = g;
        if (this.b[g] !== this.a[g]) this.fan[at[this.b[g]]++] = g;
      }

      this.changed = new Int32Array(n);  // nets that flipped on the last step
      this.nChanged = 0;
      this.next = new Int32Array(n);
      this.mark = new Int32Array(n);
      this.stamp = 0;
      this.steps = 0;       // gate delays since power-on
      this.flips = 0;
      this.half = 0;        // half clock cycles since power-on
      this.busy = 0;        // steps spent in the current half cycle
      this.maxBusy = 600;   // a broken chip can ring for ever; give up waiting after this
      this.log = null;      // when set, records which flip caused which
      this.broken = new Map();
      this.powerOn(nl, seed);
    }

    powerOn(nl, seed) {
      let s = (seed || 1) >>> 0;
      const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 16) & 1;
      this.val.fill(1);
      for (let i = 0; i < this.nPins; i++) this.val[i] = 0;
      this.val[this.pins.VDD] = 1;
      // Real memory wakes up holding noise. So does this.
      for (const [q, qn] of nl.latches) { const v = rnd(); this.val[q] = v; this.val[qn] = 1 - v; }
      for (let pass = 0; pass < 60; pass++) {
        let moved = 0;
        for (let g = this.nPins; g < this.n; g++) {
          const v = 1 ^ (this.val[this.a[g]] & this.val[this.b[g]]);
          if (v !== this.val[g]) { this.val[g] = v; moved++; }
        }
        if (!moved) break;
      }
      this.nChanged = 0;
    }

    /**
     * Two perfectly matched gates can chase each other for ever: both rise, both fall, both
     * rise. Real gates are never perfectly matched, so one of them wins. Let one win.
     */
    untangle() {
      const q = [];
      for (let k = 0; k < this.nChanged; k++) q.push(this.changed[k]);
      this.nChanged = 0;
      for (let i = 0; i < q.length && i < 40000; i++) {
        for (let j = this.first[q[i]], e = this.first[q[i] + 1]; j < e; j++) {
          const g = this.fan[j], v = 1 ^ (this.val[this.a[g]] & this.val[this.b[g]]);
          if (v === this.val[g]) continue;
          this.val[g] = v; this.act[g]++; this.when[g] = this.steps; q.push(g);
        }
      }
    }

    set(pin, v) {
      const i = this.pins[pin];
      v = v ? 1 : 0;
      if (this.val[i] === v) return;
      this.val[i] = v;
      this.act[i]++;
      this.when[i] = this.steps;
      this.changed[this.nChanged++] = i;
      if (this.log) this.log.push(i, -1);
    }

    /** One gate delay. Returns how many gates flipped. */
    step() {
      const { a, b, val, fan, first, changed, next, mark, act, when } = this;
      const stamp = ++this.stamp, t = ++this.steps, nc = this.nChanged;
      let m = 0;
      for (let k = 0; k < nc; k++) {
        const net = changed[k];
        for (let j = first[net], e = first[net + 1]; j < e; j++) {
          const g = fan[j];
          if (mark[g] === stamp) continue;
          mark[g] = stamp;
          if ((val[a[g]] & val[b[g]]) === val[g]) next[m++] = g;   // NAND says otherwise
        }
      }
      if (this.log) this.record(m);
      for (let k = 0; k < m; k++) {
        const g = next[k];
        val[g] ^= 1;
        act[g]++;
        when[g] = t;
      }
      this.next = changed; this.changed = next;
      this.nChanged = m;
      this.flips += m;
      return m;
    }

    /** Remember, for each flip, the earlier flip that triggered it. */
    record(m) {
      const last = this.lastLog || (this.lastLog = new Int32Array(this.n).fill(-1));
      if (!this.log.primed) { last.fill(-1); this.log.primed = true; }
      for (let k = 0; k < this.nChanged; k++) {
        // pins flipped by set() were logged there; find them
        const net = this.changed[k];
        if (net < this.nPins) for (let i = this.log.length - 2; i >= 0; i -= 2) if (this.log[i] === net) { last[net] = i; break; }
      }
      const base = this.log.length;
      const stampOf = this.when, t = this.steps - 1;
      for (let k = 0; k < m; k++) {
        const g = this.next[k], A = this.a[g], B = this.b[g];
        // the input that flipped on the previous step is the cause
        const c = stampOf[A] === t && last[A] >= 0 ? A : B;
        this.log.push(g, last[c]);
      }
      for (let k = 0; k < m; k++) last[this.next[k]] = base + 2 * k;
    }

    settle(max) {
      let i = 0;
      while (this.nChanged && i < max) { this.step(); i++; }
      return i;
    }

    /** Flip the clock pin. The chip has settled (or run out of patience). */
    tock() {
      if (this.onTock) this.onTock();
      this.half++;
      this.busy = 0;
      this.set("CLK", this.half & 1);
    }

    /** One whole clock cycle: clock high, settle, clock low, settle. */
    cycle() {
      if (this.half & 1) this.phase();
      this.phase(); this.phase();
    }
    phase() {
      if (this.nChanged && this.settle(this.maxBusy) === this.maxBusy) this.untangle();
      this.tock();
      if (this.settle(this.maxBusy) === this.maxBusy) this.untangle();
    }

    /** Advance by one gate delay, moving the clock on when the chip has gone quiet. */
    crawl() {
      if (this.busy > this.maxBusy) this.untangle();
      if (!this.nChanged) this.tock();
      this.busy++;
      return this.step();
    }

    // ---- faults -------------------------------------------------------------------------

    /** Jam a gate's output at 0 or 1 by rewiring its inputs to the supply rails. */
    jam(g, v) {
      if (g < this.nPins) return;
      const p = this.pins[v ? "GND" : "VDD"];
      this.a[g] = p; this.b[g] = p;
      this.broken.set(g, v);
      this.poke(g);
    }
    repair(g) {
      if (!this.broken.delete(g)) return;
      this.a[g] = this.a0[g]; this.b[g] = this.b0[g];
      this.poke(g);
    }
    repairAll() { for (const g of [...this.broken.keys()]) this.repair(g); }

    /** Re-evaluate one gate now, because its wiring changed. */
    poke(g) {
      const v = 1 ^ (this.val[this.a[g]] & this.val[this.b[g]]);
      if (v === this.val[g]) return;
      this.val[g] = v;
      this.act[g]++;
      this.when[g] = this.steps;
      for (let k = 0; k < this.nChanged; k++) if (this.changed[k] === g) return;
      this.changed[this.nChanged++] = g;
    }
  }

  NN.Sim = Sim;
})(typeof window !== "undefined" ? window : globalThis);
