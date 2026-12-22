// Turns the netlist into a chip: a place for every gate and a path for every wire.
//
// Style: rows of cells with wiring channels between them, as standard-cell chips were drawn
// in the early 1980s. Two metal layers. Horizontal wires run in the channels on the lower
// one, vertical wires run anywhere on the upper one, and they only meet where there is a via.
// Every wire gets a track of its own, so nothing touches that should not (test/layout.js
// checks this from the finished geometry).
//
// Distances are in wiring tracks; one track is 2.5 micrometres. y grows downwards.
(function (root) {
  const NN = (root.NN = root.NN || {});

  const CW = 10, CH = 12;                       // size of a NAND cell
  const PIN = { a: [2, 6.5], b: [4, 7.5], y: [8, 5.5] };   // where wires touch down inside it
  const TRUNK = [0, 1, 3, 5, 6, 7, 9];          // x positions left over for vertical wires
  const UM = 2.5;

  const rng = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

  /** Give every gate of a block a column and a row. */
  function place(nl, gates, plan, ext) {
    const { cols, rows } = plan, extra = plan.extra || 0;
    const grid = new Int32Array(cols * rows).fill(-1);
    const col = new Map(), row = new Map();
    const put = (g, c, r) => {
      const i = r * cols + c;
      if (c < 0 || r < 0 || c >= cols || r >= rows) throw new Error(`gate ${g} placed outside its block`);
      if (grid[i] !== -1) throw new Error(`two gates at ${c},${r}`);
      grid[i] = g; col.set(g, c); row.set(g, r);
    };
    const seq = new Map(), near = [], free = [];
    for (const g of gates) {
      const h = nl.slot[g];
      if (h && h.c !== undefined) {
        let c = h.c;
        if (h.seq) { const n = seq.get(h) || 0; seq.set(h, n + 1); c += n; }
        put(g, c, h.r + extra);
      } else if (h && h.near) near.push([g, h]);
      else free.push(g);
    }
    for (const [g, h] of near) {
      let best = null, bd = 1e9;
      const lo = Math.max(0, h.cols[0]), hi = Math.min(cols - 1, h.cols[1]);
      const r0 = h.extra ? 0 : extra, r1 = h.extra ? extra : rows;
      for (let r = r0; r < r1; r++) {
        const dy = Math.abs(r - extra - h.near[1]) * 2;
        if (dy >= bd) continue;
        for (let c = lo; c <= hi; c++) {
          if (grid[r * cols + c] !== -1) continue;
          const d = dy + Math.abs(c - h.near[0]);
          if (d < bd) { bd = d; best = [c, r]; }
        }
      }
      if (!best) throw new Error(`no room near ${JSON.stringify(h)}`);
      put(g, best[0], best[1]);
    }
    if (free.length) anneal(nl, free, grid, cols, rows, col, row, ext, put);
    return { col, row };
  }

  /** Simulated annealing on wire length, for the parts with no obvious order. */
  function anneal(nl, free, grid, cols, rows, col, row, ext, put) {
    const rnd = rng(7);
    let k = 0;
    const slots = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (grid[r * cols + c] === -1) slots.push([c, r]);
    const step = slots.length / free.length;
    for (const g of free) { const s = slots[Math.floor(k++ * step)]; put(g, s[0], s[1]); }

    const nets = new Map();
    const touch = (net, g) => { if (net < 2) return; if (!nets.has(net)) nets.set(net, new Set()); nets.get(net).add(g); };
    for (const g of free) { touch(g, g); touch(nl.a[g], g); touch(nl.b[g], g); }
    const of = new Map(free.map((g) => [g, []]));
    const list = [];
    for (const [net, set] of nets) {
      if (set.size < 2 && !ext.has(net)) continue;
      const n = { gs: [...set], ext: ext.has(net), cost: 0 };
      list.push(n);
      for (const g of n.gs) of.get(g).push(n);
    }
    const cost = (n) => {
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = n.ext ? rows : -1;
      for (const g of n.gs) { const c = col.get(g), r = row.get(g); if (c < x0) x0 = c; if (c > x1) x1 = c; if (r < y0) y0 = r; if (r > y1) y1 = r; }
      return x1 - x0 + (y1 - y0) * 2;
    };
    for (const n of list) n.cost = cost(n);
    const total = free.length * 500;
    for (let it = 0; it < total; it++) {
      const T = 6 * Math.pow(0.02, it / total), w = Math.max(2, (1 - it / total) * Math.max(cols, rows));
      const g = free[(rnd() * free.length) | 0], c = col.get(g), r = row.get(g);
      const c2 = Math.round(c + (rnd() * 2 - 1) * w), r2 = Math.round(r + (rnd() * 2 - 1) * w);
      if (c2 < 0 || r2 < 0 || c2 >= cols || r2 >= rows || (c2 === c && r2 === r)) continue;
      const h = grid[r2 * cols + c2];
      const seen = h === -1 ? of.get(g) : [...new Set([...of.get(g), ...of.get(h)])];
      let was = 0; for (const n of seen) was += n.cost;
      const swap = (a, ca, ra, b, cb, rb) => {
        grid[rb * cols + cb] = a; grid[ra * cols + ca] = b;
        col.set(a, cb); row.set(a, rb);
        if (b !== -1) { col.set(b, ca); row.set(b, ra); }
      };
      swap(g, c, r, h, c2, r2);
      let now = 0; for (const n of seen) now += cost(n);
      if (now <= was || rnd() < Math.exp((was - now) / T)) for (const n of seen) n.cost = cost(n);
      else swap(g, c2, r2, h, c, r);
    }
  }

  /** Pack intervals into as few tracks as possible, left edge first. */
  function pack(items) {
    items.sort((p, q) => p.x0 - q.x0);
    const end = [];
    for (const it of items) {
      let t = 0;
      while (t < end.length && end[t] > it.x0 - 1) t++;
      end[t] = it.x1; it.track = t;
    }
    return end.length;
  }

  function layout(info) {
    const nl = info.nl, n = nl.a.length;
    const byBlock = {};
    for (let g = nl.nPins; g < n; g++) (byBlock[nl.block[g]] = byBlock[nl.block[g]] || []).push(g);

    // which blocks does each net visit?
    const visits = new Map();
    const visit = (net, b) => { if (net < 2) return; if (!visits.has(net)) visits.set(net, new Set()); visits.get(net).add(b); };
    for (let g = nl.nPins; g < n; g++) { visit(g, nl.block[g]); visit(nl.a[g], nl.block[g]); visit(nl.b[g], nl.block[g]); }
    const ext = new Set();
    for (const [net, s] of visits) if (s.size > 1 || net < nl.nPins) ext.add(net);
    for (const s of info.sound) ext.add(s);

    const auto = (b, rows, fill) => ({ cols: Math.ceil(byBlock[b].length / rows / fill), rows });
    const R = info.rom, S = info.screenAt;
    const plans = {
      clock: auto("clock", 12, 0.75), counter: auto("counter", 12, 0.75), control: auto("control", 12, 0.72),
      flags: auto("flags", 12, 0.72), registers: { cols: 48, rows: 16, even: 2 }, arithmetic: auto("arithmetic", 14, 0.78),
      result: auto("result", 12, 0.72), outside: auto("outside", 12, 0.7), scratch: { cols: 4 + 2 * S.byteW, rows: 18, extra: 2, even: 2 },
      program: { cols: R.lead + R.banks * R.bankW, rows: R.bankRows + 2, extra: 2, even: 1, up: true },
      picture: { cols: S.lead + 4 * S.byteW, rows: 66, extra: 2, even: 2, up: true },
    };
    const upper = ["counter", "control", "flags", "registers", "arithmetic", "result", "clock", "outside", "scratch"];
    const lower = ["program", "picture"];

    const wires = new Map();                    // net -> { hs, vs }
    const wire = (net) => { if (!wires.has(net)) wires.set(net, { net, hs: [], vs: [], pins: [] }); return wires.get(net); };
    const blocks = {};

    for (const name of [...upper, ...lower]) {
      const plan = plans[name], gates = byBlock[name];
      const { col, row } = place(nl, gates, plan, ext);
      blocks[name] = routeBlock(nl, name, plan, gates, col, row, ext, wire);
    }

    // ---- floor plan --------------------------------------------------------------------
    const GAP = 36, MARGIN = 190;
    let x = 0, lowW = 0, upW = 0, upH = 0, lowH = 0;
    for (const b of lower) { blocks[b].x = lowW; lowW += blocks[b].w + GAP; lowH = Math.max(lowH, blocks[b].h); }
    lowW -= GAP;
    for (const b of upper) { upW += blocks[b].w; upH = Math.max(upH, blocks[b].h); }
    // the space left over in the upper row goes to the maker's mark, in the middle
    const mark = lowW - upW - GAP * upper.length;
    for (const b of upper) {
      blocks[b].x = x + 0.5;                    // half a track off the lower row, so wires from
      x += blocks[b].w + GAP;                   // above and below never land on each other
      if (b === "arithmetic") x += mark + GAP;
    }
    for (const b of upper) blocks[b].y = upH - blocks[b].h;

    // ---- the bus: one channel across the whole chip --------------------------------------
    const bus = [];
    for (const w of wires.values()) {
      const taps = w.vs.filter((v) => v.exit);
      if (!taps.length) continue;
      for (const t of taps) t.gx = t.x + blocks[t.block].x;
      let x0 = Math.min(...taps.map((t) => t.gx)), x1 = Math.max(...taps.map((t) => t.gx));
      if (w.net < nl.nPins) x0 = -60;
      if (info.sound.includes(w.net)) x1 = lowW + 60;
      const h = { net: w.net, x0, x1, bus: true };
      w.bus = h; bus.push(h);
    }
    const tracks = pack(bus), PITCH = 1.5;
    const busY = upH + 8, busH = tracks * PITCH;
    for (const b of lower) blocks[b].y = busY + busH + 8;

    // ---- final coordinates ---------------------------------------------------------------
    const W = lowW, H = busY + busH + 8 + lowH;
    const gx = new Float32Array(n), gy = new Float32Array(n);
    for (const name in blocks) {
      const b = blocks[name];
      for (const g of byBlock[name]) { gx[g] = b.x + b.col.get(g) * CW; gy[g] = b.y + b.rowY[b.row.get(g)]; }
    }
    for (const w of wires.values()) {
      for (const h of w.hs) { const b = blocks[h.block]; h.y = b.y + b.chanY[h.row] + h.track; h.x0 += b.x; h.x1 += b.x; }
      if (w.bus) w.bus.y = busY + w.bus.track * PITCH;
      for (const v of w.vs) {
        const b = blocks[v.block];
        v.x += b.x;
        const ys = v.hs.map((h) => h.y);
        if (v.exit) ys.push(w.bus.y);
        v.y0 = Math.min(...ys); v.y1 = Math.max(...ys);
      }
      if (w.bus) w.hs.push(w.bus);
    }

    // input pads on the left, sound pads on the right
    const pads = [];
    const padAt = (net, i, count, right) => {
      const w = wires.get(net), y = busY + busH / 2 + (i - (count - 1) / 2) * 62, xp = right ? W + 128 : -128;
      const xv = right ? W + 60 - i * 3 : -60 + i * 3;
      if (right) w.bus.x1 = xv; else w.bus.x0 = xv;
      const v = { x: xv, y0: Math.min(w.bus.y, y), y1: Math.max(w.bus.y, y), hs: [w.bus] };
      const h = { net, x0: right ? xv : xp, x1: right ? xp : xv, y, pad: true };
      v.hs.push(h); w.vs.push(v); w.hs.push(h);
      pads.push({ net, x: xp, y, name: nl.name[net] });
    };
    [nl.pins.CLK, nl.pins.RUN, nl.pins.LEFT, nl.pins.RIGHT, nl.pins.TICK].forEach((p, i) => padAt(p, i, 5, false));
    info.sound.forEach((s, i) => padAt(s, i, 8, true));

    // ---- segments, with the distance a signal has travelled from the gate that drives it ----
    const seg = [], segNet = [], segLayer = [], via = [], viaNet = [], reach = new Float32Array(n);
    for (const w of wires.values()) {
      if (!w.hs.length) continue;               // an output nobody listens to
      const nodes = [], at = new Map();
      const node = (x, y) => { const k = x.toFixed(2) + "," + y.toFixed(2); if (!at.has(k)) { at.set(k, nodes.length); nodes.push({ x, y, e: [], d: Infinity }); } return at.get(k); };
      const runs = [];
      // pins: a short vertical wire from inside the cell down to the channel
      let src = -1;
      for (const p of w.pins) {
        const [ox, oy] = PIN[p.pin], x = gx[p.g] + ox, y = gy[p.g] + oy;
        const v = { x, y0: y, y1: p.h.y, hs: [p.h] };
        const a = node(x, y);
        v.ends = [a];
        if (p.pin === "y") src = a;
        w.vs.push(v);
      }
      for (const v of w.vs) for (const h of v.hs.concat(v.exit ? [w.bus] : [])) {
        const id = node(v.x, h.y);
        (v.ids = v.ids || v.ends || []).push(id);
        (h.ids = h.ids || []).push(id);
        via.push(v.x, h.y); viaNet.push(w.net);
      }
      if (w.net < nl.nPins) { const h = w.hs.find((h) => h.pad); src = node(-128, h.y); h.ids.push(src); }
      else { const h = w.hs.find((h) => h.pad); if (h) h.ids.push(node(W + 128, h.y)); }
      for (const r of [...w.hs, ...w.vs]) {
        if (!r.ids) continue;
        const horizontal = "x0" in r;
        const ids = [...new Set(r.ids)].sort((p, q) => (horizontal ? nodes[p].x - nodes[q].x : nodes[p].y - nodes[q].y));
        for (let i = 1; i < ids.length; i++) {
          const A = nodes[ids[i - 1]], B = nodes[ids[i]], len = Math.abs(A.x - B.x) + Math.abs(A.y - B.y);
          A.e.push([ids[i], len]); B.e.push([ids[i - 1], len]);
        }
        runs.push([horizontal, ids]);
      }
      // walk outwards from the driver
      nodes[src].d = 0;
      const q = [src];
      while (q.length) { const i = q.pop(); for (const [j, len] of nodes[i].e) if (nodes[i].d + len < nodes[j].d) { nodes[j].d = nodes[i].d + len; q.push(j); } }
      let far = 0;
      for (const o of nodes) if (o.d < Infinity) far = Math.max(far, o.d);
      reach[w.net] = far;
      w.whole = nodes.every((o) => o.d < Infinity);
      for (const [horizontal, ids] of runs) {
        let m = 0;
        for (let i = 1; i < ids.length; i++) if (nodes[ids[i]].d < nodes[ids[m]].d) m = i;
        for (const e of [0, ids.length - 1]) if (e !== m) {
          const A = nodes[ids[m]], B = nodes[ids[e]];
          seg.push(A.x, A.y, B.x, B.y, A.d, B.d); segNet.push(w.net); segLayer.push(horizontal ? 0 : 1);
        }
      }
    }

    const markAt = blocks.arithmetic.x + blocks.arithmetic.w + GAP;
    return {
      W, H, UM, CW, CH, PIN, gx, gy, blocks, pads, wires, tracks,
      bus: { y: busY, h: busH }, mark: { x: markAt, y: 0, w: mark, h: upH }, margin: MARGIN,
      seg: Float32Array.from(seg), segNet: Int32Array.from(segNet), segLayer: Uint8Array.from(segLayer),
      via: Float32Array.from(via), viaNet: Int32Array.from(viaNet), reach,
    };
  }

  /** Wires inside one block: a horizontal per row it visits, joined by vertical trunks. */
  function routeBlock(nl, name, plan, gates, col, row, ext, wire) {
    const { cols, rows } = plan;
    const nets = new Map();
    const pin = (net, g, which) => {
      if (net < 2) return;                      // tied to a supply rail inside the cell
      if (!nets.has(net)) nets.set(net, []);
      nets.get(net).push({ g, pin: which, x: col.get(g) * CW + PIN[which][0], r: row.get(g) });
    };
    for (const g of gates) {
      pin(g, g, "y");
      pin(nl.a[g], g, "a");
      if (nl.b[g] !== nl.a[g]) pin(nl.b[g], g, "b");
    }
    const chan = Array.from({ length: rows }, () => []);
    const nx = cols * TRUNK.length, used = new Uint8Array(nx * (rows + 1));
    const xOf = (i) => Math.floor(i / TRUNK.length) * CW + TRUNK[i % TRUNK.length];

    // Long vertical wires choose first.
    const order = [...nets.entries()].map(([net, pins]) => {
      let r0 = 1e9, r1 = -1;
      for (const p of pins) { r0 = Math.min(r0, p.r); r1 = Math.max(r1, p.r); }
      return { net, pins, span: r1 - r0 + (ext.has(net) ? rows : 0) };
    }).sort((p, q) => q.span - p.span || p.net - q.net);

    for (const { net, pins } of order) {
      const w = wire(net), out = ext.has(net);
      if (pins.length < 2 && !out) { continue; }
      const byRow = (ps) => { const m = new Map(); for (const p of ps) { const e = m.get(p.r) || [1e9, -1e9]; e[0] = Math.min(e[0], p.x); e[1] = Math.max(e[1], p.x); m.set(p.r, e); } return m; };
      const mid = (ps) => { const xs = ps.map((p) => p.x).sort((a, b) => a - b); return xs[xs.length >> 1]; };

      // one trunk, or one per cluster of pins?
      const sorted = pins.slice().sort((p, q) => p.x - q.x), clusters = [[sorted[0]]];
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].x - sorted[i - 1].x > 4 * CW) clusters.push([]);
        clusters[clusters.length - 1].push(sorted[i]);
      }
      const costOf = (ps) => { const m = byRow(ps), x = mid(ps); let c = 0, r0 = 1e9, r1 = -1; for (const [r, e] of m) { c += Math.max(e[1], x) - Math.min(e[0], x); r0 = Math.min(r0, r); r1 = Math.max(r1, r); } return c + (r1 - r0) * 18; };
      let groups = [pins];
      if (clusters.length > 1) {
        const many = clusters.reduce((s, c) => s + costOf(c), 0) + (sorted[sorted.length - 1].x - sorted[0].x);
        if (many < costOf(pins)) groups = clusters;
      }

      const allRows = pins.map((p) => p.r).sort((a, b) => a - b);
      // blocks with spare rows at the top tie long nets together there, out of the array's way
      const link = groups.length > 1 && plan.extra ? 1 : out ? (plan.up ? allRows[0] : allRows[allRows.length - 1]) : allRows[allRows.length >> 1];
      const hs = new Map();                     // horizontals of this net, by row (and group)
      const need = (r, k, x) => {
        const key = groups.length > 1 && r === link ? `${r}` : `${r}:${k}`;
        if (!hs.has(key)) { const h = { net, block: name, row: r, x0: x, x1: x }; hs.set(key, h); chan[r].push(h); w.hs.push(h); }
        const h = hs.get(key);
        h.x0 = Math.min(h.x0, x); h.x1 = Math.max(h.x1, x);
        return h;
      };
      groups.forEach((ps, k) => {
        for (const p of ps) { p.h = need(p.r, k, p.x); w.pins.push(p); }
        const rs = [...new Set(ps.map((p) => p.r))].sort((a, b) => a - b);
        if (groups.length > 1 && !rs.includes(link)) rs.push(link);
        rs.sort((a, b) => a - b);
        const exit = out && k === groups.length >> 1;
        if (rs.length < 2 && !exit) return;
        // rows of cells this trunk has to share its x with: index r+1 is the channel under row r
        const lo = exit && plan.up ? 0 : rs[0] + 1, hi = exit && !plan.up ? rows : rs[rs.length - 1] + 1;
        const want = Math.round((mid(ps) / CW) * TRUNK.length);
        let best = -1;
        for (let d = 0; d < nx && best < 0; d++) for (const i of d ? [want - d, want + d] : [want]) {
          if (i < 0 || i >= nx) continue;
          let ok = true;
          for (let r = lo; r <= hi; r++) if (used[i * (rows + 1) + r]) { ok = false; break; }
          if (ok) { best = i; break; }
        }
        if (best < 0) throw new Error(`${name}: no vertical track left for net ${net}`);
        for (let r = lo; r <= hi; r++) used[best * (rows + 1) + r] = 1;
        const x = xOf(best), v = { x, block: name, hs: rs.map((r) => need(r, k, x)), exit };
        v.hs = [...new Set(v.hs)];
        w.vs.push(v);
      });
    }

    const depth = chan.map(pack), most = Math.max(...depth);
    // arrays keep an even rhythm: every row (or every second row) gets the same height
    const extra = plan.extra || 0, same = [0, 0];
    depth.forEach((d, r) => { if (plan.even && r >= extra) same[(r - extra) % plan.even] = Math.max(same[(r - extra) % plan.even], d); });
    const rowY = [], chanY = [];
    let y = 0;
    for (let r = 0; r < rows; r++) {
      rowY.push(y); chanY.push(y + CH + 1);
      y += CH + 1 + (plan.even && r >= extra ? same[(r - extra) % plan.even] : Math.max(1, depth[r])) + 1;
    }
    return { name, cols, rows, col, row, rowY, chanY, w: cols * CW, h: y, depth: most, depths: depth, extra: plan.extra || 0, gates: gates.length };
  }

  NN.layout = layout;
})(typeof window !== "undefined" ? window : globalThis);
