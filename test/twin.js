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
  need(r.beats === .4 * HZ && !r.wrong && !r.spread && r.astray < 0 && r.picture < 0 && r.moved === r.movedA && r.lit === r.litA, "two healthy copies differ: " + JSON.stringify(r));
}
M.left = M.right = 0;
// a game that runs is never taken for one that has stopped, whichever moment of the frame it is
for (const after of [40, 900, 1500 + rnd(9000)]) {
  M.reset(); for (let i = 0; i < after; i++) M.sim.cycle();
  const r = last(NN.compare(info, NN.snapshot(M), nl.nPins, undefined, 2)); need(r.movedA > r.beats - HZ / 2, `a healthy game seems to stop ${after} beats after a restart: ${r.movedA} of ${r.beats}`);
}

const kinds = {};
for (let k = 0; k < tries; k++) {
  const g = nl.nPins + rnd(nl.a.length - nl.nPins), v = rnd(2); M.sim.repairAll(); M.reset();
  for (let i = 0, n = HZ + rnd(HZ); i < n; i++) M.sim.cycle();
  if (k & 1) for (let i = 0, n = 1 + rnd(90); i < n; i++) M.sim.crawl();
  const snap = NN.snapshot(M), r = last(NN.compare(info, snap, g, v, 3)), text = why.effect(r, v);
  need(text && !/undefined|NaN|Infinity|already stopped/.test(text), "words: " + text);
  // now the real one: same break, same moment
  M.sim.jam(g, v); let moved = 0, seen = "0".repeat(1024); const lit = new Set();
  for (let t = 1; t <= r.beats; t++) {
    M.sim.cycle();
    if (t === r.astray) need(M.address === r.address && r.address !== r.should, `gate ${g}: the program is at ${M.address}, not ${r.address}`);
    if (t % 8 === 0) M.bits.forEach((q, i) => M.sim.val[q] && lit.add(i));
    if (t % NN.Machine.PER_FRAME === 0) { const now = M.bits.map((_, i) => (lit.has(i) ? 1 : 0)).join(""); if (now !== seen) { seen = now; moved = t; } lit.clear(); }
  }
  const left = seen.split("1").length - 1;
  need(moved === r.moved && left === r.lit, `gate ${g}: the picture moved until ${moved} with ${left} lit, not ${r.moved} with ${r.lit}`);
  const kind = text.replace(/[\d,.]+/g, "#").slice(0, 60); kinds[kind] = kinds[kind] || { n: 0, e: `${g}=${v}: ${why.job(g)} ${text}` }; kinds[kind].n++;
}
console.log(`PASS ${id}: every gate has a job, healthy copies agree, ${tries} breaks did what the box says`);
if (process.argv[5]) for (const { n, e } of Object.values(kinds).sort((a, b) => b.n - a.n)) console.log(`${n}× ${e}`);
