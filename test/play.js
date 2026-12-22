// Plays the game on the reference emulator and reports how it behaves.
require("../js/asm.js"); require("../js/game.js");
const { RefMachine } = require("./ref-emulator.js");
const NN = globalThis.NN;
const p = NN.assemble(NN.gameSource);
console.log("words", p.words.length);
const m = new RefMachine(p.words), WAIT = p.lines.indexOf("LD r0, [port]");
const show = () => { let s = ""; for (let y = 0; y < 32; y++) { for (let x = 0; x < 32; x++) s += (m.screen[y * 4 + (x >> 3)] >> (x & 7)) & 1 ? "█" : "·"; s += "\n"; } return s; };
let frame = 0, cyc = 0, worst = 0, hist = [], waves = 0, lost = 0, minBricks = 99, long = 0;
for (let i = 0; i < 3e7 && frame < 60000; i++) {
  if (m.pc === WAIT) { frame++; m.tick ^= 1; if (frame > 5) { hist.push(cyc); worst = Math.max(worst, cyc); } cyc = 0; if (process.argv[2] && frame === +process.argv[2]) console.log(show());
    // step past the wait loop
    while (true) { m.step(); if (m.pc === WAIT + 4) break; } }
  const w = p.lines[m.pc];
  if (m.pc === p.lines.indexOf("MOV r0, #0x77")) { waves++; }
  if (w === "MOV r0, #12") lost++;
  m.step(); cyc++;
}
hist.sort((a, b) => a - b);
console.log({ frame, median: hist[hist.length >> 1], p99: hist[(hist.length * 0.99) | 0], worst, waves, lost, framesPerWave: frame / waves });
