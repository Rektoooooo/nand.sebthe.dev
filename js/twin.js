// What does a broken gate do? Run the chip twice from the same moment, once with the break and
// once without, and compare the two beat by beat. Nothing here knows what any gate is for.
//
// In the page this file runs as a worker, on a chip of its own, so that the game never waits.
(function (root) {
  const NN = (root.NN = root.NN || {});

  /** The whole state of a chip, taken right before the break. */
  NN.snapshot = (M) => {
    const s = M.sim;
    return { val: s.val.slice(), changed: s.changed.slice(0, s.nChanged), half: s.half, held: M.held, broken: [...s.broken] };
  };
  function wake(info, snap, broken) {
    const M = new NN.Machine(info), s = M.sim;
    s.val.set(snap.val); s.changed.set(snap.changed); s.nChanged = snap.changed.length; s.half = snap.half; M.held = snap.held;
    for (const [g, v] of broken) { const p = s.pins[v ? "GND" : "VDD"]; s.a[g] = s.b[g] = p; s.broken.set(g, v); }
    return M;
  }

  /**
   * Compare for some seconds of the chip's own time, with nobody at the buttons. Yields what is
   * known so far, often; answer true to end it there. Times are in beats since the break; -1 is never.
   */
  NN.compare = function* (info, snap, gate, v, seconds) {
    const before = snap.broken.filter(([g]) => g !== gate);
    const A = wake(info, snap, before), B = wake(info, snap, before);           // A stays as it was, B breaks
    if (snap.broken.length !== before.length) for (const M of [A, B]) M.sim.poke(gate);
    if (v !== undefined) B.sim.jam(gate, v);
    const a = A.sim, b = B.sim, n = a.n, bits = A.bits, HZ = NN.Machine.HZ, total = Math.round(seconds * HZ);
    const r = { beats: 0, total, wrong: 0, spread: 0, astray: -1, address: 0, should: 0, differ: false, pixel: -1, most: 0, wander: false, restarts: 0, moved: 0, movedA: 0, lit: 0, litA: 0 };
    // A game rubs things out and draws them again, many times a second. So a glance is not enough:
    // what counts is every pixel that was lit at any time during the frame.
    const nowA = new Uint8Array(1024), nowB = new Uint8Array(1024), seenA = new Uint8Array(1024), seenB = new Uint8Array(1024);
    const a4 = new Uint32Array(a.val.buffer, 0, n >> 2), b4 = new Uint32Array(b.val.buffer, 0, n >> 2);       // four gates at a glance
    let pcB = B.address, wrong = false;
    /** Both chips are quiet, halfway through a beat or at the end of it: where do they differ? */
    const look = (t) => {
      if (v !== undefined && a.val[gate] !== v) wrong = true;
      if (r.astray >= 0) return;
      // while both run the same instructions, every difference is this gate's doing
      let d = 0; for (let k = 0; k < a4.length; k++) if (a4[k] !== b4[k]) for (let i = 4 * k; i < 4 * k + 4; i++) d += a.val[i] ^ b.val[i];
      for (let i = n & ~3; i < n; i++) d += a.val[i] ^ b.val[i];
      if (!d) return;
      r.differ = true; if (b.val[gate] !== a.val[gate]) d--;
      if (d > r.spread) r.spread = d;
      let p = 0, one = -1; for (let i = 0; i < 1024; i++) if (a.val[bits[i]] !== b.val[bits[i]]) { p++; if (one < 0) one = i; }
      if (p && r.pixel < 0) r.pixel = one; if (p && one !== r.pixel) r.wander = true; if (p > r.most) r.most = p;
    };
    if (a.half & 1) { a.phase(); b.phase(); look(0); }
    for (let t = 1; t <= r.total; t++) {
      wrong = false; a.phase(); b.phase(); look(t); a.phase(); b.phase(); look(t); if (wrong) r.wrong++;
      const pa = A.address, was = pcB; pcB = B.address;
      if (pcB === 0 && was !== 0 && pa !== 0) r.restarts++;
      if (r.astray < 0 && pa !== pcB) { r.astray = t; r.address = pcB; r.should = pa; }
      if (t % 8 === 0) for (let i = 0; i < 1024; i++) { nowA[i] |= a.val[bits[i]]; nowB[i] |= b.val[bits[i]]; }
      if (t % NN.Machine.PER_FRAME === 0) {
        for (let i = 0; i < 1024; i++) { if (nowA[i] !== seenA[i]) r.movedA = t; if (nowB[i] !== seenB[i]) r.moved = t; }
        seenA.set(nowA); seenB.set(nowB); nowA.fill(0); nowB.fill(0);
      }
      r.beats = t;
      if (r.astray > 0 && t === r.astray + 2.5 * HZ) r.total = t;              // seen enough
      if (t % 60 === 0 || t === r.total) { r.lit = seenB.reduce((s, x) => s + x, 0); r.litA = seenA.reduce((s, x) => s + x, 0); if (yield r) r.total = t; }
    }
    return r;
  };

  // the worker's side: one question at a time, and a new one ends the old one
  if (typeof importScripts === "function") {
    importScripts(...["hdl", "chip", "sim", "asm", "game", "snake", "machine"].map((f) => f + ".js" + root.location.search));
    let info = null, now = 0;
    root.onmessage = ({ data: q }) => {
      now = q.id; if (!q.snap) return;
      info = info || NN.buildChip(NN.assemble(NN[q.source]).words);
      const run = NN.compare(info, q.snap, q.gate, q.v, q.seconds);
      const born = performance.now();
      const more = () => {
        if (now !== q.id) return;
        // some breaks make the chip ring like a bell, and that takes for ever to work out
        const t0 = performance.now(), enough = t0 - born > 9000; let s, r = null;
        do { s = run.next(enough); r = s.value || r; } while (!s.done && performance.now() - t0 < 60);
        if (r) root.postMessage({ id: q.id, r }); if (!s.done) setTimeout(more, 0);
      };
      more();
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
