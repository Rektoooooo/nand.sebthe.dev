// The real games, on the real chip, against the reference emulator: every bit after every instruction.
// usage: node test/game-on-chip.js [instructions] [bricks|snake] [seed]
const { lockstep } = require("./lockstep.js");
require("../js/asm.js"); require("../js/game.js"); require("../js/snake.js");
const NN = globalThis.NN, which = process.argv[3] || "bricks", p = NN.assemble(which === "snake" ? NN.snakeSource : NN.gameSource), N = +process.argv[2] || 60000, PER = 120;
let s = +process.argv[4] || 9; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return Math.floor((s / 4294967296) * n); };
let l = 0, r = 0;
const t = performance.now();
const { info, sim, worst } = lockstep(p.words, N, s, (i) => {
  if (i > N / 2 && i % 2400 === 0) { l = rnd(2); r = rnd(2); }      // second half: someone mashes the buttons
  return { left: l, right: r, tick: Math.floor(i / PER) & 1 };
});
const ones = p.words.reduce((a, w) => a + w.toString(2).replace(/0/g, "").length, 0);
console.log(`PASS ${N} instructions of ${which}, identical. ${info.gates} gates, program ${p.words.length} words (${ones} ones), slowest phase ${worst} gate delays, ${(sim.flips / N) | 0} flips per instruction`);
const by = {}; for (let g = sim.nPins; g < sim.n; g++) by[info.nl.block[g]] = (by[info.nl.block[g]] || 0) + sim.act[g];
