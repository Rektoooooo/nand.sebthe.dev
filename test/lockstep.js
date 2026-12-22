// Runs the gate-level chip and the reference emulator side by side and compares every bit of
// state after every instruction. usage: node test/lockstep.js [programs] [cycles]
require("../js/hdl.js"); require("../js/sim.js"); require("../js/chip.js");
const { RefMachine } = require("./ref-emulator.js");
const NN = globalThis.NN;

const word = (bits, val) => bits.reduce((s, q, i) => s | (val[q] << i), 0);
function chipState(info, sim) {
  const v = sim.val;
  return { pc: word(info.pc, v), r: info.regs.map((r) => word(r, v)), z: v[info.flags.Z], c: v[info.flags.C], n: v[info.flags.N],
    screen: info.screen.map((r) => word(r, v)), work: info.work.map((r) => word(r, v)), sound: word(info.sound, v) };
}
function boot(info, sim) {
  sim.set("RUN", 0);
  for (let i = 0; i < 3; i++) sim.cycle();
  // Reset is released in the middle of the next phase 1, once address 0 has been taken up.
}
function compare(info, sim, ref, where) {
  const s = chipState(info, sim);
  const bad = [];
  for (const k of ["z", "c", "n", "sound"]) if (s[k] !== ref[k]) bad.push(`${k} chip=${s[k]} ref=${ref[k]}`);
  for (const k of ["r", "screen", "work"]) s[k].forEach((x, i) => { if (x !== ref[k][i]) bad.push(`${k}[${i}] chip=${x} ref=${ref[k][i]}`); });
  if (bad.length) throw new Error(`${where}: ${bad.slice(0, 6).join(", ")}`);
}
function lockstep(rom, cycles, seed, pins) {
  const info = NN.buildChip(rom), sim = new NN.Sim(info.nl, seed);
  boot(info, sim);
  // The chip wakes up with noise in memory: hand the same noise to the reference.
  const ref = new RefMachine(rom), s = chipState(info, sim);
  ref.reset(); ref.r.set(s.r); ref.screen.set(s.screen); ref.work.set(s.work);
  ref.z = s.z; ref.c = s.c; ref.n = s.n; ref.sound = s.sound;
  let worst = 0;
  // After boot the clock is low and the next address (0) is waiting. Each cycle runs one word.
  for (let i = 0; i < cycles; i++) {
    if (pins) { const p = pins(i); for (const k of ["left", "right", "tick"]) { ref[k] = p[k]; sim.set(k.toUpperCase(), p[k]); } }
    const pc = ref.pc;
    ref.step();
    sim.tock(); worst = Math.max(worst, sim.settle(2000));
    const got = word(info.pc, sim.val);
    if (got !== pc) throw new Error(`cycle ${i}: chip fetched ${got}, reference ${pc}`);
    if (i === 0) { sim.set("RUN", 1); sim.settle(2000); }
    sim.tock(); worst = Math.max(worst, sim.settle(2000));
    if (sim.nChanged) throw new Error(`cycle ${i}: did not settle`);
    compare(info, sim, ref, `cycle ${i} pc=${pc} word=${(rom[pc] || 0).toString(16)}`);
  }
  return { info, sim, ref, worst };
}
module.exports = { lockstep, chipState, boot, word };

if (require.main === module) {
  let s = 12345;
  const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return Math.floor((s / 4294967296) * n); };
  const programs = +process.argv[2] || 40, cycles = +process.argv[3] || 1500;
  let total = 0, worst = 0; const seen = new Set();
  for (let p = 0; p < programs; p++) {
    const rom = Array.from({ length: 256 }, () => {
      for (;;) {
        const kind = rnd(10);
        let w = rnd(65536);
        if (kind < 6) w &= 0x7fff; else if (kind < 8) w = (w | 0x8000) & ~0x2000; else w |= 0xa000;
        if ((w & 0xb000) === 0xb000 && !(w & 0x4000) && ((w >> 5) & 7) === 7) continue;
        return w;
      }
    });
    const r = lockstep(rom, cycles, p + 1, () => ({ left: rnd(2), right: rnd(2), tick: rnd(2) }));
    total += cycles; worst = Math.max(worst, r.worst);
    for (const w of rom) seen.add(w >> 8);
    if (p === 0) console.log(`${r.info.gates} gates, ${r.sim.fan.length} connections`);
  }
  console.log(`PASS ${programs} random programs, ${total} instructions, every register, flag and memory bit equal; slowest phase ${worst} gate delays`);
}
