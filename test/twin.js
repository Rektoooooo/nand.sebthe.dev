// The box about a broken gate, checked: two healthy copies never differ, and what is said about
// a break is what the real machine goes on to do.   node test/twin.js [bricks|snake] [breaks] [seed]
for (const f of ["hdl", "chip", "sim", "asm", "game", "snake", "machine", "words", "twin", "why"]) require("../js/" + f + ".js");
const NN = globalThis.NN, id = process.argv[2] || "bricks", tries = +process.argv[3] || 40; let s = +process.argv[4] || 1;
const rnd = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
const need = (ok, what) => { if (!ok) { console.log("FAIL " + what); process.exit(1); } };
NN.choose(id);
const info = NN.buildChip(NN.assemble(NN[NN.game.source]).words), nl = info.nl, M = new NN.Machine(info, s), HZ = NN.Machine.HZ;
const why = new NN.Why(info, M.sim), last = (g) => { let r; for (const x of g) r = x; return r; };

for (let g = nl.nPins; g < nl.a.length; g++) need(why.job(g) && !/undefined|NaN/.test(why.job(g)), `gate ${g} (${nl.name[g] || nl.block[g]}) has no job: ${why.job(g)}`);
for (const [q, x, y] of [[info.screen[0][0], 1, 1], [info.screen[127][7], 32, 32]]) need(why.job(q).includes(`column ${x}, row ${y}.`), "pixel: " + why.job(q));
info.work.forEach((w, k) => w.forEach((q, b) => need(nl.name[q] === `scratch byte ${k} bit ${b}`, "scratch byte " + k)));

// nothing broken: no difference, also from the middle of a beat, with buttons down, or in reset
for (let k = 0; k < 8; k++) {
  for (let i = 0, n = 2000 + rnd(9000); i < n; i++) M.sim.cycle();
  M.left = k & 1; M.right = (k >> 1) & 1; if (k === 5) M.reset(); if (k & 1) for (let i = 0, n = 1 + rnd(200); i < n; i++) M.sim.crawl();
  const r = last(NN.compare(info, NN.snapshot(M), nl.nPins + rnd(nl.a.length - nl.nPins), undefined, .4));
  need(r.beats === .4 * HZ && !r.wrong && !r.spread && r.astray < 0 && !r.differ && r.moved === r.movedA && r.lit === r.litA, "two healthy copies differ: " + JSON.stringify(r));
}
M.left = M.right = 0;
// a game that runs is never taken for one that has stopped, whichever moment of the frame it is
for (const after of [40, 900, 1500 + rnd(9000)]) {
  M.reset(); for (let i = 0; i < after; i++) M.sim.cycle();
  const r = last(NN.compare(info, NN.snapshot(M), nl.nPins, undefined, 2)); need(r.movedA > r.beats - HZ / 2, `a healthy game seems to stop ${after} beats after a restart: ${r.movedA} of ${r.beats}`);
}

// which gates: from every part of the chip, and always some that set the beat or say "write now"
const parts = {}; for (let g = nl.nPins; g < nl.a.length; g++) (parts[nl.block[g]] = parts[nl.block[g]] || []).push(g);
const timing = [...parts.clock, ...nl.name.flatMap((n, g) => (/^(phase|write)/.test(n || "") ? [g] : []))], names = Object.keys(parts), picks = [];
for (let k = 0; k < tries; k++) { const from = k % 3 === 0 ? timing : parts[names[rnd(names.length)]]; picks.push([from[rnd(from.length)], rnd(2)]); }

const H = new NN.Machine(info, 3), kinds = {};      // a healthy chip, to hold the words against
const put = (m, snap) => { m.sim.repairAll(); m.sim.val.set(snap.val); m.sim.changed.set(snap.changed); m.sim.nChanged = snap.changed.length; m.sim.half = snap.half; m.held = snap.held; };
for (const [g, v] of picks) {
  for (let i = 0, n = 300 + rnd(2500); i < n; i++) M.sim.cycle();
  if (rnd(2)) for (let i = 0, n = 1 + rnd(90); i < n; i++) M.sim.crawl();
  const snap = NN.snapshot(M), at = `gate ${g} (${nl.name[g] || nl.block[g]}) stuck ${v}: `;
  let r; const it = NN.compare(info, snap, g, v, 2), t0 = performance.now(); for (let s = it.next(); !s.done; s = it.next(performance.now() - t0 > 3000)) r = s.value;
  const text = why.effect(r, v);
  need(text && !/undefined|NaN|Infinity|already stopped/.test(text), at + text);
  // the real one from here on: same break, same moment
  put(H, snap); M.sim.jam(g, v);
  let moved = 0, seen = "0".repeat(1024), most = 0, apart = -1, same = true, wrong = 0; const lit = new Set();
  const check = () => {
    if (H.sim.val[g] !== v) wrong++;
    if (apart >= 0) return;
    let p = 0; for (const q of M.bits) p += H.sim.val[q] ^ M.sim.val[q]; most = Math.max(most, p);
    if (same) for (let i = 0; i < H.sim.n; i++) if (H.sim.val[i] !== M.sim.val[i]) { same = false; break; }
  };
  if (M.sim.half & 1) { M.sim.phase(); H.sim.phase(); check(); }
  for (let t = 1; t <= r.beats; t++) {
    for (let h = 0; h < 2; h++) { M.sim.phase(); H.sim.phase(); check(); }
    if (apart < 0 && M.address !== H.address) { apart = t; need(r.astray === t && r.address === M.address && r.should === H.address, at + `the program goes to ${M.address} instead of ${H.address} at beat ${t}, but the box says ${r.address}, ${r.should}, ${r.astray}`); }
    if (t % 8 === 0) M.bits.forEach((q, i) => M.sim.val[q] && lit.add(i));
    if (t % NN.Machine.PER_FRAME === 0) { const now = M.bits.map((_, i) => (lit.has(i) ? 1 : 0)).join(""); if (now !== seen) { seen = now; moved = t; } lit.clear(); }
  }
  need(apart === r.astray, at + `no wrong turn, but the box says beat ${r.astray}`);
  if (text.startsWith("Nothing changes")) need(same && !wrong && apart < 0, at + "something does change");
  if (/the game goes on/.test(text) && apart < 0) need(/pixel/.test(text) === most > 0, at + `${most} pixels wrong, but: ${text}`);
  need(most === r.most, at + `${most} pixels wrong at once, not ${r.most}`);
  need(moved === r.moved && seen.split("1").length - 1 === r.lit, at + `the picture moved until ${moved}, not ${r.moved}`);
  const kind = text.replace(/[\d,.]+/g, "#").replace(/ (is|are|beats?|gates?) /g, " ").slice(-60); kinds[kind] = kinds[kind] || { n: 0, e: at + text }; kinds[kind].n++;
  put(M, snap);
}
console.log(`PASS ${id}: every gate has a job, healthy copies agree, ${tries} breaks did what the box says`);
if (process.argv[5]) for (const { n, e } of Object.values(kinds).sort((a, b) => b.n - a.n)) console.log(`${n}× ${e}`);
