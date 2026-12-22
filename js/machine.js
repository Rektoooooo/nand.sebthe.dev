// Runs the chip in time: clock, reset, buttons and frame tick, at any speed from real time
// down to one gate delay after another.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const PER_FRAME = 120;                 // clock cycles between two frame ticks
  const FPS = 60, HZ = PER_FRAME * FPS;  // 7,200 clock cycles a second is "real time"

  class Machine {
    constructor(info, seed) {
      this.info = info;
      this.sim = new NN.Sim(info.nl, seed || 11);
      this.left = 0; this.right = 0;
      this.glow = new Float32Array(1024);   // what the eye sees of each pixel
      this.lit = new Uint8Array(1024);      // pixels that were on at any time since this was cleared
      this.bits = info.screen.flat();
      this.delays = 88;                     // gate delays per clock cycle, measured as it runs
      this.owed = 0;
      this.frac = 0;
      this.sim.onTock = () => this.beforeTock();
      this.reset();
    }

    get now() { return this.sim.steps + this.frac; }

    reset() { this.sim.set("RUN", 0); this.held = 0; }

    /** Called just before the clock pin flips; the chip is quiet, so inputs may change now. */
    beforeTock() {
      const s = this.sim, goingHigh = !(s.half & 1);
      if (goingHigh) {
        s.set("LEFT", this.left); s.set("RIGHT", this.right);
        const c = s.half >> 1;
        if (c % PER_FRAME === 0) s.set("TICK", (c / PER_FRAME) & 1);
      } else if (!s.val[s.pins.RUN] && ++this.held >= 4 && !this.hold) s.set("RUN", 1);
    }

    /**
     * Let time pass. speed is in gate delays per second; full = as fast as the real thing.
     * Never uses more than budget milliseconds.
     */
    run(dt, speed, full, budget) {
      const s = this.sim, t0 = performance.now();
      const see = (w) => { const v = s.val, b = this.bits, g = this.glow, l = this.lit; for (let i = 0; i < 1024; i++) { const on = v[b[i]]; l[i] |= on; g[i] += (on - g[i]) * w; } };
      if (full) {
        this.frac = 0;
        this.owed = Math.min(this.owed + dt * HZ, HZ / 12);
        const was = s.steps; let done = 0;
        while (this.owed >= 1) {
          const n = Math.min(12, this.owed | 0);
          for (let i = 0; i < n; i++) s.cycle();
          this.owed -= n; done += n;
          see(.12);
          if (performance.now() - t0 > budget) { this.owed = 0; break; }
        }
        if (done) this.delays += ((s.steps - was) / done - this.delays) * .05;
        return;
      }
      this.owed = 0;
      this.frac += dt * speed;
      let n = Math.floor(this.frac), k = 0;
      this.frac -= n;
      while (n-- > 0) { s.crawl(); if (++k % 1000 === 0) { see(.12); if (performance.now() - t0 > budget) break; } }
      see(Math.min(1, dt * 14));
    }

    byte(bits) { return bits.reduce((v, q, i) => v | (this.sim.val[q] << i), 0); }
    get sound() { return this.byte(this.info.sound); }
    get address() { return this.byte(this.info.pc); }
  }
  Machine.HZ = HZ; Machine.PER_FRAME = PER_FRAME;
  NN.Machine = Machine;
})(typeof window !== "undefined" ? window : globalThis);
