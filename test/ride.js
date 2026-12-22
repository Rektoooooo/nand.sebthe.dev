// The chain shown by "follow a signal" must be real: each gate listens to the one before it.
for (const f of ["hdl", "chip", "sim", "asm", "game", "snake", "layout", "machine", "ride"]) require(`../js/${f}.js`);
const NN = globalThis.NN, p = NN.assemble(process.argv[2] === "snake" ? NN.snakeSource : NN.gameSource), info = NN.buildChip(p.words), L = NN.layout(info), M = new NN.Machine(info), R = new NN.Ride(M, L), nl = info.nl;
for (let i = 0; i < 9000; i++) M.sim.cycle();
let shortest = 1e9, longest = 0, blocks = new Set();
for (let k = 0; k < 12; k++) {
  const t = performance.now(), r = R.find(), ms = performance.now() - t;
  if (!r) throw new Error("no ride found");
  const chain = (c) => { for (let i = 1; i < c.length; i++) if (nl.a[c[i]] !== c[i - 1] && nl.b[c[i]] !== c[i - 1]) throw new Error("broken chain"); };
  chain(r.choose); chain(r.write);
  if (nl.a[r.write[0]] !== r.choose.at(-1)) throw new Error("the two halves do not meet");
  for (let i = 1; i < r.choose.length; i++) { const w = R.wire(r.choose[i - 1], r.choose[i]); if (w.at.length < 2 && r.choose[i - 1] >= nl.nPins) throw new Error(`no metal between ${r.choose[i - 1]} and ${r.choose[i]}`); }
  // replay and check that the pixel really lights up
  const q = r.write.find((g) => R.where.has(g)); const was = M.sim.val[q];
  let n = 0; while (!(M.sim.val[q] && !was) && n++ < 400) M.sim.crawl();
  if (n >= 400) throw new Error("replay did not light the pixel");
  shortest = Math.min(shortest, r.choose.length); longest = Math.max(longest, r.choose.length); r.choose.forEach((g) => blocks.add(nl.block[g]));
  if (k === 0) console.log(`found in ${ms | 0} ms:`, r.choose.map((g) => nl.name[g]).filter(Boolean).join(" > "), "| pixel", r.pixel);
  for (let i = 0; i < 700; i++) M.sim.cycle();
}
console.log(`PASS 12 rides, chains of ${shortest} to ${longest} gates through ${[...blocks].filter(Boolean).join(", ")}`);
