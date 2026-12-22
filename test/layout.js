// Checks the finished geometry the way a chip maker would, without trusting the router:
//   design rules: two different nets never touch or come too close on the same layer
//   connectivity: following the drawn metal from every driver reaches exactly the pins the netlist says
require("../js/hdl.js"); require("../js/chip.js"); require("../js/asm.js"); require("../js/game.js"); require("../js/snake.js"); require("../js/layout.js");
const NN = globalThis.NN;
const p = NN.assemble(process.argv[2] === "snake" ? NN.snakeSource : NN.gameSource), info = NN.buildChip(p.words), nl = info.nl;
let t = performance.now();
const L = NN.layout(info);
console.log(`placed and routed in ${(performance.now() - t) | 0} ms: ${L.W} x ${L.H.toFixed(0)} tracks = ${(L.W * L.UM / 1000).toFixed(1)} x ${(L.H * L.UM / 1000).toFixed(1)} mm, ${L.segNet.length} wires, ${L.viaNet.length} vias, bus ${L.tracks} tracks`);
for (const k in L.blocks) { const b = L.blocks[k]; console.log(k.padEnd(11), `${b.cols}x${b.rows}`, "channel", b.depth, "at", b.x, b.y.toFixed(0), "size", b.w, b.h, "gates", b.gates); }

// ---- cells do not overlap
const cells = new Set();
for (let g = nl.nPins; g < nl.a.length; g++) { const k = L.gx[g] + "," + L.gy[g]; if (cells.has(k)) throw new Error("cells overlap at " + k); cells.add(k); }

// ---- design rules: sweep each layer
const S = L.seg, N = L.segNet.length;
let closest = 1e9;
for (const layer of [0, 1]) {
  const lines = new Map();
  const c = layer ? 0 : 1, a = layer ? 1 : 0;     // fixed coordinate, running coordinate
  const all = [];
  for (let i = 0; i < N; i++) if (L.segLayer[i] === layer) {
    if (Math.abs(S[i * 6 + c] - S[i * 6 + 2 + c]) > 1e-6) throw new Error("diagonal wire");
    all.push({ f: S[i * 6 + c], lo: Math.min(S[i * 6 + a], S[i * 6 + 2 + a]), hi: Math.max(S[i * 6 + a], S[i * 6 + 2 + a]), net: L.segNet[i] });
  }
  all.sort((x, y) => x.f - y.f);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length && all[j].f - all[i].f < 0.99; j++) {
    const x = all[i], y = all[j];
    if (x.net === y.net) continue;
    if (x.lo <= y.hi + 0.45 && y.lo <= x.hi + 0.45) {
      const d = y.f - x.f;
      if (d < closest) closest = d;
      if (d < 0.49) throw new Error(`layer ${layer}: nets ${x.net} (${nl.name[x.net]}) and ${y.net} (${nl.name[y.net]}) ${d} apart at ${x.f}, ${Math.max(x.lo, y.lo)}`);
    }
  }
}
// ---- connectivity, rebuilt from geometry alone
const key = (x, y) => x.toFixed(2) + "," + y.toFixed(2);
const viaAt = new Map();
for (let i = 0; i < L.viaNet.length; i++) viaAt.set(key(L.via[i * 2], L.via[i * 2 + 1]), L.viaNet[i]);
const segsOf = new Map();
for (let i = 0; i < N; i++) { const n = L.segNet[i]; (segsOf.get(n) || segsOf.set(n, []).get(n)).push(i); }
let pins = 0;
const touches = (i, x, y) => { const x0 = Math.min(S[i * 6], S[i * 6 + 2]), x1 = Math.max(S[i * 6], S[i * 6 + 2]), y0 = Math.min(S[i * 6 + 1], S[i * 6 + 3]), y1 = Math.max(S[i * 6 + 1], S[i * 6 + 3]); return x >= x0 - 1e-3 && x <= x1 + 1e-3 && y >= y0 - 1e-3 && y <= y1 + 1e-3; };
const wanted = new Map();
const want = (n, g, pin) => { if (n < 2) return; (wanted.get(n) || wanted.set(n, []).get(n)).push([L.gx[g] + L.PIN[pin][0], L.gy[g] + L.PIN[pin][1]]); };
for (let g = nl.nPins; g < nl.a.length; g++) { want(g, g, "y"); want(nl.a[g], g, "a"); if (nl.a[g] !== nl.b[g]) want(nl.b[g], g, "b"); }
const viasOf = new Map();
for (let i = 0; i < L.viaNet.length; i++) { const n = L.viaNet[i]; (viasOf.get(n) || viasOf.set(n, []).get(n)).push([L.via[i * 2], L.via[i * 2 + 1]]); }
let lonely = 0;
for (const [n, ps] of wanted) {
  const segs = segsOf.get(n) || [];
  if (ps.length === 1 && !segs.length) { lonely++; continue; }     // drives nothing
  const group = segs.map((_, i) => i);
  const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  // same layer: touching ends join. different layers: only through a via.
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const a = segs[i], b = segs[j];
    if (L.segLayer[a] !== L.segLayer[b]) continue;
    if (touches(b, S[a * 6], S[a * 6 + 1]) || touches(b, S[a * 6 + 2], S[a * 6 + 3])) group[find(i)] = find(j);
  }
  for (const [x, y] of viasOf.get(n) || []) { let f = -1; segs.forEach((s, i) => { if (touches(s, x, y)) { if (f < 0) f = i; else group[find(i)] = find(f); } }); }
  const r = find(0);
  segs.forEach((_, i) => { if (find(i) !== r) throw new Error(`net ${n} (${nl.name[n]}) is in pieces`); });
  for (const [x, y] of ps) { pins++; if (!segs.some((s) => L.segLayer[s] === 1 && touches(s, x, y))) throw new Error(`net ${n} (${nl.name[n]}) misses a pin at ${x},${y}`); }
}
let len = 0; for (let i = 0; i < N; i++) len += Math.abs(S[i * 6 + 4] - S[i * 6 + 5]);
console.log(`PASS no shorts (closest wires ${closest} tracks apart), every net in one piece, ${pins} pins reached, ${lonely} outputs unused, ${(len * L.UM / 1e6).toFixed(2)} m of wire`);
