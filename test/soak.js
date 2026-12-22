// Plays many frames on the reference emulator: the program must never hang, lose the count of
// bricks, or leave stray pixels. usage: node test/soak.js [frames] [auto|mash] [seed]
require("../js/asm.js"); require("../js/game.js");
const { RefMachine } = require("./ref-emulator.js");
const NN = globalThis.NN, p = NN.assemble(NN.gameSource), frames = +process.argv[2] || 200000, mash = process.argv[3] === "mash";
const m = new RefMachine(p.words), W = p.lines.indexOf("LD r0, [port]"), Q = p.lines.indexOf("LD r0, [pace]"), L = p.lines.indexOf("MOV r0, #12");
let s = +process.argv[4] || 5; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return Math.floor((s / 4294967296) * n); };
const pop = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
let f = 0, last = 0, w = [], lost = 0, since = 0, worst = 0;
while (f < frames) {
  if (m.pc === W) {
    f++; m.tick ^= 1;
    if (since > worst && f > 3) worst = since;
    since = 0;
    if (mash && f % 15 === 0) { m.left = rnd(3) === 0 ? 1 : 0; m.right = rnd(3) === 0 ? 1 : 0; }
    if (f > 4) {
      let bricks = 0, mid = 0, bat = 0;
      for (let i = 12; i < 64; i++) bricks += pop(m.screen[i]);
      for (let i = 64; i < 120; i++) mid += pop(m.screen[i]);
      for (let i = 120; i < 124; i++) bat += pop(m.screen[i]);
      const ball = m.work[1] && m.work[0] >= 12 && m.work[0] < 64 ? 1 : 0;
      if (bricks - ball !== m.work[5] * 6) throw new Error(`frame ${f}: ${bricks - ball} brick pixels, ${m.work[5]} bricks`);
      if (mid > 1 || bat < 5 || bat > 7) throw new Error(`frame ${f}: stray pixels, middle ${mid}, paddle row ${bat}`);
    }
    do m.step(); while (m.pc !== W + 4);
  }
  if (m.pc === Q) { w.push(f - last); last = f; }
  if (m.pc === L) lost++;
  m.step();
  if (++since > 5000) throw new Error(`hangs near word ${m.pc}: ${p.lines[m.pc]} at frame ${f}`);
}
w.sort((a, b) => a - b);
console.log(`PASS ${mash ? "mash" : "auto"} ${frames} frames, ${p.words.length} words, waves ${w.length}, median ${w[w.length >> 1]}, longest ${w.at(-1)}, balls lost ${lost}, slowest frame ${worst} instructions`);
