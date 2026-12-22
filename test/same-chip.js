// Bricks and Snake must run on the same processor: outside the program, every gate has to be the
// same gate, listening to the same two wires.
for (const f of ["hdl", "chip", "asm", "game", "snake"]) require(`../js/${f}.js`);
const NN = globalThis.NN, A = NN.buildChip(NN.assemble(NN.gameSource).words).nl, B = NN.buildChip(NN.assemble(NN.snakeSource).words).nl;
const list = (n) => { const at = new Map(), l = []; for (let g = n.nPins; g < n.a.length; g++) if (n.block[g] !== "program") { at.set(g, l.length); l.push(g); } return { n, l, at }; };
const p = list(A), q = list(B); if (p.l.length !== q.l.length || A.nPins !== B.nPins) throw new Error("not the same number of gates");
const from = (s, i) => (i < s.n.nPins ? "pin " + i : s.at.has(i) ? "gate " + s.at.get(i) : "program " + (s.n.name[i] || "?"));
for (let i = 0; i < p.l.length; i++) for (const k of ["a", "b"]) { const x = from(p, A[k][p.l[i]]), y = from(q, B[k][q.l[i]]); if (x !== y || x.endsWith("?")) throw new Error(`gate ${i}: ${x} is not ${y}`); }
console.log(`PASS ${p.l.length} gates outside the program are wired the same in both. The program has ${A.a.length - A.nPins - p.l.length} gates for Bricks and ${B.a.length - B.nPins - q.l.length} for Snake`);
