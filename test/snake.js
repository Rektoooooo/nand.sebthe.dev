// Plays Snake for many frames on the reference emulator. After every step the picture must be
// exactly one unbroken snake and one piece of food: nothing stray, nothing missing.
// usage: node test/snake.js [frames] [auto|mash|mixed] [seed] [show at frame]
require("../js/asm.js"); require("../js/snake.js");
const { RefMachine } = require("./ref-emulator.js");
const NN = globalThis.NN, p = NN.assemble(NN.snakeSource), frames = +process.argv[2] || 100000, mode = process.argv[3] || "auto";
let s = +process.argv[4] || 5; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return Math.floor((s / 4294967296) * n); };
const at = (label) => { for (const k in p.labelAt) if (p.labelAt[k] === label) return +k; throw new Error("no label " + label); };
const m = new RefMachine(p.words), FRAME = at("frame"), WAIT = at("wait"), KEYS = at("nokey"), DEAD = at("dead"), START = at("start"), STEP = at("step");
for (let i = 0; i < 128; i++) m.screen[i] = rnd(256); for (let i = 0; i < 16; i++) m.work[i] = rnd(256);
const lit = (x, y) => (m.screen[(y & 31) * 4 + ((x & 31) >> 3)] >> (x & 7)) & 1;
const show = () => { let t = ""; for (let y = 0; y < 32; y++) { for (let x = 0; x < 32; x++) t += lit(x, y) ? "██" : "· "; t += "\n"; } return t; };
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
let f = 0, games = [], steps = 0, since = 0, worst = 0, cyc = 0, moved = false, full = 0, costs = [];
const fail = (t) => { console.log(show()); throw new Error(`frame ${f}: ${t}`); };
function check() {
  const work = m.work, hx = m.r[4], hy = m.r[5] >> 2; let x = work[3], y = work[4] >> 2, n = 1, from = -1;
  if (!lit(x, y)) fail("the tail is not lit");
  while (x !== hx || y !== hy) {                                  // walk from the tail to the head
    const ways = [0, 1, 2, 3].filter((d) => d !== from && lit(x + DX[d], y + DY[d]));
    if (ways.length !== 1) fail(`${ways.length} ways on from ${x},${y}`);
    const d = ways[0]; x = (x + 2 * DX[d]) & 31; y = (y + 2 * DY[d]) & 31; from = (d + 2) & 3;
    if (!lit(x, y)) fail(`a hole at ${x},${y}`); if (++n > 256) fail("the snake goes round for ever");
  }
  let all = 0; for (let i = 0; i < 1024; i++) all += lit(i & 31, i >> 5);
  const want = 4 + 4 * work[7]; if (n + work[5] !== want) fail(`length ${n} and ${work[5]} to come, should be ${want}`);
  if (all !== 2 * n - 1 + 4) fail(`${all} pixels lit, a snake of ${n} and its food need ${2 * n + 3}`);
  let c = work[6]; if (c & 16) c ^= 15; const fx = (c & 15) * 2, fy = (c >> 4) * 2;
  if (lit(fx, fy) || ![[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => lit(fx + a, fy + b))) fail("the food is not where it should be");
}
while (f < frames) {
  if (m.pc === FRAME && moved) { check(); moved = false; }
  if (m.pc === WAIT) {                                            // a new frame begins
    f++; m.tick = (m.r[1] >> 2) & 1; worst = Math.max(worst, cyc); if (cyc > 40) costs.push(cyc); cyc = 0; since = 0;
    if (mode === "mash" ? f % 9 === 0 : mode === "mixed" && f % 4000 > 3000 && f % 13 === 0) { m.left = rnd(4) === 0 ? 1 : 0; m.right = rnd(4) === 0 ? 1 : 0; }
    if (mode === "mixed" && f % 4000 <= 3000) m.left = m.right = 0;
    if (f === +process.argv[5]) console.log(show());
    for (let i = 0; i < 4; i++) m.step();
    if (m.pc !== WAIT + 4) fail("missed the tick");
  }
  if (m.pc === STEP) { steps++; moved = true; }
  if (m.pc === DEAD) { games.push(m.work[7]); if (m.work[7] === 60) full++; moved = false; }
  m.step(); cyc++;
  if (++since > 20000) fail(`hangs near word ${m.pc}: ${p.lines[m.pc]}`);
}
games.sort((a, b) => a - b); costs.sort((a, b) => a - b);
console.log(`PASS ${mode} ${frames} frames, ${p.words.length} words, ${steps} steps, ${games.length} games of which ${full} filled the board, food eaten: fewest ${games[0]}, median ${games[games.length >> 1]}, most ${games.at(-1)}, now ${m.work[7]}; a step costs ${costs[costs.length >> 1]} instructions, at most ${costs.at(-1)}`);
