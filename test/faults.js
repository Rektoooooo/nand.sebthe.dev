// What happens to the picture when one gate, picked at random, is jammed? Usage: node test/faults.js [gates] [seed]
for (const f of ["hdl", "chip", "sim", "asm", "game", "layout", "machine"]) require(`../js/${f}.js`);
const NN = globalThis.NN, p = NN.assemble(NN.gameSource), info = NN.buildChip(p.words), nl = info.nl;
const N = +process.argv[2] || 40; let x = +process.argv[3] || 1; const rnd = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
const FRAMES = 420, CYC = NN.Machine.PER_FRAME; // seven seconds of play
function film(g, v) {
  const M = new NN.Machine(info), s = M.sim; if (g !== undefined) s.jam(g, v);
  const out = []; for (let f = 0; f < FRAMES; f++) { for (let i = 0; i < CYC; i++) s.cycle(); let h = 7; for (let i = 0; i < 1024; i++) h = (Math.imul(h, 31) + s.val[M.bits[i]]) | 0; out.push(h); }
  return out;
}
const good = film(), again = film(); if (good.some((h, i) => h !== again[i])) throw new Error("two healthy runs differ");
const total = nl.a.length, tally = { same: 0, wrong: 0, stopped: 0 };
for (let k = 0; k < N; k++) {
  const g = nl.nPins + Math.floor(rnd() * (total - nl.nPins)), film1 = film(g, rnd() < .5 ? 0 : 1);
  const differs = film1.some((h, i) => h !== good[i] && i > 5), last = film1.slice(-120), stopped = last.every((h) => h === last[0]);
  tally[!differs ? "same" : stopped ? "stopped" : "wrong"]++;
}
console.log(JSON.stringify(tally));
