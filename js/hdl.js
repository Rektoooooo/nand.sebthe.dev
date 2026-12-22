// A netlist where the only part is the 2-input NAND gate.
//
// Net numbers and gate numbers are the same thing: gate g drives net g.
// The first few nets are the chip's input pins, which no gate drives.
(function (root) {
  const NN = (root.NN = root.NN || {});

  class Netlist {
    constructor() {
      this.a = [];        // input A of gate g (a net number)
      this.b = [];        // input B of gate g
      this.name = [];     // optional readable name of net g
      this.block = [];    // which block of the chip the gate sits in
      this.slot = [];     // placement hint written by the builder, see layout.js
      this.latches = [];  // [q, qn] pairs, so the simulator can wake them up in some state
      this.pins = {};
      this.nPins = 0;
      this.cur = null;
      this.hint = null;
    }

    pin(name) {
      const id = this.a.length;
      this.a.push(-1); this.b.push(-1);
      this.name.push(name); this.block.push(null); this.slot.push(null);
      this.pins[name] = id;
      this.nPins = id + 1;
      return id;
    }

    /** Everything built inside fn belongs to this block. */
    in(block, fn) {
      const was = this.cur;
      this.cur = block;
      const r = fn();
      this.cur = was;
      return r;
    }

    /** Placement hint for every gate built inside fn. */
    at(hint, fn) {
      const was = this.hint;
      this.hint = hint;
      const r = fn();
      this.hint = was;
      return r;
    }

    nand(a, b, name) {
      const id = this.a.length;
      this.a.push(a); this.b.push(b);
      this.name.push(name || null);
      this.block.push(this.cur);
      this.slot.push(this.hint);
      return id;
    }

    inv(a, name) { return this.nand(a, a, name); }
    and(a, b, name) { return this.inv(this.nand(a, b), name); }
    or(a, b, name) { return this.nand(this.inv(a), this.inv(b), name); }

    xor(a, b, name) {
      const m = this.nand(a, b);
      return this.nand(this.nand(a, m), this.nand(m, b), name);
    }

    /** s ? x : y, given s and its inverse */
    mux(s, sn, x, y, name) { return this.nand(this.nand(s, x), this.nand(sn, y), name); }

    /** Four NANDs that remember one bit: follows d while e is 1, holds while e is 0. */
    latch(d, e, name) {
      const s = this.nand(d, e);
      const r = this.nand(s, e);
      const q = this.nand(s, -1, name);
      const qn = this.nand(r, q);
      this.b[q] = qn;
      this.latches.push([q, qn]);
      return q;
    }

    /**
     * OR of many active-low signals. high() is 1 when any of them is 0; low() is its inverse.
     * place(kind, items) lets the caller say where each gate goes.
     */
    high(low, place) {
      const put = (k, f) => (place ? this.at(place(k, low), f) : f());
      if (low.length === 1) return put("inv", () => this.inv(low[0]));
      const m = low.length >> 1;
      const l = this.low(low.slice(0, m), place), r = this.low(low.slice(m), place);
      return put("nand", () => this.nand(l, r));
    }
    low(low, place) {
      if (low.length === 1) return low[0];
      const h = this.high(low, place);
      const f = () => this.inv(h);
      return place ? this.at(place("inv", low), f) : f();
    }
  }

  NN.Netlist = Netlist;
})(typeof window !== "undefined" ? window : globalThis);
