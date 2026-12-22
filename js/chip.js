// The whole chip, written as NAND gates. See docs/isa.md for what it has to do.
//
// Timing uses two clock phases that never overlap, as chips of the late 1970s did:
//   phase 1  the program counter moves, the instruction is fetched, the answer is worked out
//   phase 2  the answer is written back, and the next address is prepared
(function (root) {
  const NN = (root.NN = root.NN || {});

  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // Memory tiles, in gate positions. Each stored bit is a 4 x 2 tile: the four NANDs of the
  // latch on top, the read gate and its share of the collecting tree underneath.
  const BIT_W = 4, BYTE_GAP = 2;

  function buildChip(rom) {
    const nl = new NN.Netlist();
    const GND = nl.pin("GND"), VDD = nl.pin("VDD");
    const CLK = nl.pin("CLK"), RUN = nl.pin("RUN");
    const LEFT = nl.pin("LEFT"), RIGHT = nl.pin("RIGHT"), TICK = nl.pin("TICK");
    const info = { nl, GND, VDD, screen: [], work: [], regs: [], pc: [], word: [], sound: [] };

    // ---- clock -------------------------------------------------------------------------
    const { p1, p2 } = nl.in("clock", () => {
      const delay = (x, n) => { for (let i = 0; i < n; i++) x = nl.inv(x); return x; };
      const nclk = nl.inv(CLK, "clock, inverted");
      const n1 = nl.nand(CLK, -1), n2 = nl.nand(nclk, -1);
      nl.b[n1] = delay(n2, 6);      // phase 1 waits until phase 2 has been over for a while
      nl.b[n2] = delay(n1, 6);      // and the other way round
      return { p1: nl.inv(n1, "phase 1"), p2: nl.inv(n2, "phase 2") };
    });

    // ---- program counter ---------------------------------------------------------------
    // The feedback from jumps arrives later, so make the latches first and wire them up below.
    const pcHold = [], pc = [], inc = [], pcIn = [];
    nl.in("counter", () => {
      let carry = VDD;
      for (const i of range(8)) nl.at({ slice: i }, () => {
        const s = nl.nand(-1, p2), r = nl.nand(s, p2);           // master, open in phase 2
        const q = nl.nand(s, -1, `next address bit ${i}`), qn = nl.nand(r, q);
        nl.b[q] = qn; nl.latches.push([q, qn]);
        pcIn.push(s); pcHold.push(q);
        pc.push(nl.latch(q, p1, `address bit ${i}`));            // slave, open in phase 1
        if (i === 0) { inc.push(nl.inv(pc[0], "address + 1, bit 0")); carry = pc[0]; }
        else {
          const m = nl.nand(pc[i], carry);
          inc.push(nl.nand(nl.nand(pc[i], m), nl.nand(m, carry), `address + 1, bit ${i}`));
          if (i < 7) carry = nl.inv(m, `address carry ${i + 1}`);
        }
      });
    });
    info.pc = pc;

    // ---- program memory ----------------------------------------------------------------
    const words = rom.length, BANK = 64, banks = Math.ceil(words / BANK);
    const ROM_GAP = 11, ROM_BANK_W = ROM_GAP + 1 + 32;
    info.rom = { banks, bankRows: BANK, gap: ROM_GAP, bankW: ROM_BANK_W, lead: 4 };
    const ins = nl.in("program", () => {
      const lead = info.rom.lead;
      const pre = (bits, what, r0) => {
        const inv = bits.map((b, i) => nl.at({ near: [1, r0 + i * 2], cols: [0, lead - 1] }, () => nl.inv(b)));
        const pair = (x, y, nx, ny) => range(4).map((k) => nl.at({ near: [1, r0 + 8 + k * 2], cols: [0, lead - 1] },
          () => nl.and(k & 1 ? x : nx, k & 2 ? y : ny)));
        const lo = pair(bits[0], bits[1], inv[0], inv[1]), hi = pair(bits[2], bits[3], inv[2], inv[3]);
        return range(16).map((k) => nl.at({ near: [2, r0 + k * 2], cols: [0, lead - 1] },
          () => nl.and(lo[k & 3], hi[k >> 2], `${what} ${k}`)));
      };
      const lo = pre(pc.slice(0, 4), "program row group", 0), hi = pre(pc.slice(4), "program block", 32);
      const word = [];
      for (let w = 0; w < words; w++) {
        const bank = Math.floor(w / BANK), row = w % BANK;
        const c0 = lead + bank * ROM_BANK_W + ROM_GAP;
        word.push(nl.at({ c: c0, r: row }, () => nl.nand(hi[w >> 4], lo[w & 15], `program word ${w}`)));
      }
      info.word = word;
      return range(16).map((bit) => {
        const col = 15 - bit;
        const parts = range(banks).map((bank) => {
          const c0 = lead + bank * ROM_BANK_W + ROM_GAP + 1 + col * 2;
          const leaves = [];
          for (let w = bank * BANK; w < Math.min(words, (bank + 1) * BANK); w++) if ((rom[w] >> bit) & 1) leaves.push(word[w]);
          if (!leaves.length) return null;
          const rowOf = (w) => word.indexOf(w) % BANK;
          return nl.low(leaves, (kind, l) => ({
            near: [c0 + (kind === "inv" ? 1 : 0), l.reduce((s, w) => s + rowOf(w), 0) / l.length], cols: [c0, c0 + 1],
          }));
        }).filter((x) => x !== null);
        if (!parts.length) return GND;
        // collect the banks in the two spare rows at the top
        const g = nl.high(parts, (kind, l) => ({ near: [lead + ROM_BANK_W * (parts.indexOf(l[0]) + l.length / 2) + col * 2, -1.5], cols: [0, 1e9], extra: true }));
        nl.name[g] = `instruction bit ${bit}`;
        return g;
      });
    });
    info.ins = ins;

    // ---- control -----------------------------------------------------------------------
    const ctl = nl.in("control", () => {
      const i15 = ins[15], n15 = nl.inv(i15, "is arithmetic");
      const n13 = nl.inv(ins[13]), n12 = nl.inv(ins[12]);
      const isM = nl.and(i15, n13, "is memory"), isJ = nl.and(i15, ins[13], "is jump");
      const store = nl.and(isM, ins[12], "is store"), load = nl.and(isM, n12, "is load");
      const nLink = nl.nand(isJ, ins[12]), link = nl.inv(nLink, "is call");
      // which operation: one line each
      const n11 = nl.inv(ins[11]);
      const lo = [nl.and(n12, n11), nl.and(n12, ins[11]), nl.and(ins[12], n11), nl.and(ins[12], ins[11])];
      const op = (k, name) => nl.and(k & 4 ? ins[13] : n13, lo[k & 3], name);
      const mov = op(0, "do MOV"), and = op(1, "do AND"), or = op(2, "do OR"), xor = op(3, "do XOR");
      const add = op(4, "do ADD"), shr = op(6, "do SHR");
      const sub = nl.and(ins[13], ins[11], "do subtract");
      const sum = nl.or(add, sub, "use adder");
      const nCmp = nl.nand(nl.and(ins[13], ins[12]), ins[11]);
      const wAlu = nl.nand(n15, nCmp);                         // low: arithmetic that keeps its answer
      const wReg = nl.nand(nl.and(wAlu, nl.inv(load)), nLink, "write a register");
      const d = [8, 9, 10].map((k) => nl.nand(nl.inv(ins[k]), nLink, `destination bit ${k - 8}`));
      const imm = ins[14], nImm = nl.inv(imm, "operand is a register");
      return { isA: n15, isM, isJ, store, load, link, mov, and, or, xor, sum, shr, sub, add, wReg, d, imm, nImm };
    });

    // ---- registers ---------------------------------------------------------------------
    const decode3 = (a, en, name, where) => {
      const n = a.map((x, i) => nl.at(where(i), () => nl.inv(x)));
      return range(8).map((k) => nl.at(where(k), () => {
        const p = nl.and(k & 1 ? a[0] : n[0], k & 2 ? a[1] : n[1]);
        const q = en === null ? (k & 4 ? a[2] : n[2]) : nl.and(k & 4 ? a[2] : n[2], en);
        return nl.and(p, q, `${name} ${k}`);
      }));
    };
    let result = range(8).map(() => null);
    const wdata = [];                                          // filled in by the result latch
    // The result latch feeds the registers, and the registers feed the result: make its
    // outputs now, connect its inputs at the end.
    const resIn = [];
    nl.in("result", () => {
      for (const i of range(8)) nl.at({ slice: i }, () => {
        const s = nl.nand(-1, p1), r = nl.nand(s, p1);
        const q = nl.nand(s, -1, `result bit ${i}`), qn = nl.nand(r, q);
        nl.b[q] = qn; nl.latches.push([q, qn]);
        resIn.push(s); wdata.push(q);
      });
    });

    const LEAD = 8;
    const { ra, rb } = nl.in("registers", () => {
      const side = (k) => ({ near: [LEAD / 2, k * 2 + 0.5], cols: [0, LEAD - 1] });
      const we = nl.at(side(4), () => nl.and(ctl.wReg, p2, "write now"));
      const w = decode3(ctl.d, we, "write r", side);
      const sa = decode3([ins[8], ins[9], ins[10]], null, "read A from r", side);
      const sb = decode3([ins[5], ins[6], ins[7]], null, "read B from r", side);
      const q = range(8).map((r) => range(8).map((b) =>
        nl.at({ c: LEAD + (7 - b) * 5, r: r * 2, seq: true, w: 4 }, () => nl.latch(wdata[b], w[r], `r${r} bit ${b}`))));
      info.regs = q;
      const port = (sel, name, k) => range(8).map((b) => {
        const c0 = LEAD + (7 - b) * 5;
        const low = range(8).map((r) => nl.at({ c: c0 + k, r: r * 2 + 1 }, () => nl.nand(q[r][b], sel[r])));
        const g = nl.high(low, (kind, l) => ({
          near: [c0 + 2.5, l.reduce((s, x) => s + low.indexOf(x), 0) / l.length * 2 + 1], cols: [c0, c0 + 4],
        }));
        nl.name[g] = `${name} bit ${b}`;
        return g;
      });
      return { ra: port(sa, "operand A", 0), rb: port(sb, "register operand", 1) };
    });

    // ---- arithmetic --------------------------------------------------------------------
    const { alu, bus, cout } = nl.in("arithmetic", () => {
      const bus = range(8).map((i) => nl.at({ slice: i }, () => nl.mux(ctl.imm, ctl.nImm, ins[i], rb[i], `operand B bit ${i}`)));
      let c = ctl.sub;                                         // subtract = add the inverse, plus one
      const alu = range(8).map((i) => nl.at({ slice: i }, () => {
        const a = ra[i], b = nl.xor(bus[i], ctl.sub);
        const m = nl.nand(a, b);
        const h = nl.nand(nl.nand(a, m), nl.nand(m, b), `A differs from B, bit ${i}`);
        const k = nl.nand(h, c);
        const sum = nl.nand(nl.nand(h, k), nl.nand(k, c), `sum bit ${i}`);
        const or = nl.nand(nl.inv(a), nl.inv(b));
        const low = [
          nl.nand(bus[i], ctl.mov), nl.nand(nl.inv(m), ctl.and), nl.nand(or, ctl.or),
          nl.nand(h, ctl.xor), nl.nand(sum, ctl.sum), nl.nand(i < 7 ? bus[i + 1] : GND, ctl.shr),
        ];
        c = nl.nand(k, m, `carry out of bit ${i}`);
        const g = nl.high(low);
        nl.name[g] = `answer bit ${i}`;
        return g;
      }));
      return { alu, bus, cout: c };
    });
    info.carry = cout;

    // ---- flags and jumps ---------------------------------------------------------------
    const taken = nl.in("flags", () => {
      const nz = nl.high(alu.map((x) => nl.inv(x)));
      const z = nl.inv(nz, "answer is zero");
      const c = nl.nand(nl.nand(cout, ctl.sum), nl.nand(bus[0], ctl.shr), "carry");
      const we = nl.and(ctl.isA, p2, "write flags");
      const flag = (d, name) => nl.latch(nl.latch(d, p1), we, name);
      const Z = flag(z, "zero flag"), C = flag(c, "carry flag"), N = flag(alu[7], "negative flag");
      info.flags = { Z, C, N };
      const k1 = ins[9], k2 = ins[10], n1 = nl.inv(k1), n2 = nl.inv(k2);
      const t = nl.nand(
        nl.and(nl.nand(n1, n2), nl.nand(nl.and(k1, n2), Z)),
        nl.and(nl.nand(nl.and(n1, k2), C), nl.nand(nl.and(k1, k2), N)), "test passes");
      return nl.and(nl.xor(t, ins[8]), ctl.isJ, "jump");
    });
    nl.in("counter", () => {
      const nt = nl.inv(taken);
      for (const i of range(8)) nl.at({ slice: i }, () => {
        const next = nl.mux(taken, nt, bus[i], inc[i]);
        nl.a[pcIn[i]] = nl.and(next, RUN);                     // reset holds the next address at 0
      });
    });

    // ---- memory ------------------------------------------------------------------------
    // Address and data lines stay quiet unless a memory instruction needs them.
    const { ma, md, wr, mem7n } = nl.in("control", () => ({
      ma: range(7).map((i) => nl.and(bus[i], ctl.isM, `memory address bit ${i}`)),
      md: range(8).map((i) => nl.and(ra[i], ctl.store, `store data bit ${i}`)),
      wr: nl.and(ctl.store, p2, "write memory now"),
      mem7n: nl.inv(bus[7]),
    }));

    const pair = (x, y, name) => {
      const nx = nl.inv(x), ny = nl.inv(y);
      return range(4).map((k) => nl.and(k & 1 ? x : nx, k & 2 ? y : ny, name && `${name} ${k}`));
    };

    /** rows x cols bytes. Returns eight active-low read lines and the stored bits. */
    const memory = (rows, cols, rowSel, colSel, lead, label) => {
      const byteW = BYTE_GAP + 8 * BIT_W, bits = [], reads = range(8).map(() => []);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const c0 = lead + x * byteW, r0 = y * 2, addr = y * cols + x;
        const sel = nl.at({ c: c0, r: r0, seq: true, w: 2 }, () => nl.and(rowSel[y], colSel[x], `${label} byte ${addr}`));
        const we = nl.at({ c: c0, r: r0 + 1, seq: true, w: 2 }, () => nl.and(sel, wr, `write ${label} byte ${addr}`));
        bits.push(range(8).map((b) => {
          const c = c0 + BYTE_GAP + b * BIT_W;
          const q = nl.at({ c, r: r0, seq: true, w: 4 }, () => nl.latch(md[b], we, `${label} byte ${addr} bit ${b}`));
          const rd = nl.at({ c, r: r0 + 1 }, () => nl.nand(q, sel));
          reads[b].push({ rd, x, y, c });
          return q;
        }));
      }
      const out = range(8).map((b) => {
        const parts = range(cols).map((x) => {
          const col = reads[b].filter((r) => r.x === x);
          const rowOf = new Map(col.map((r) => [r.rd, r.y]));
          return nl.low(col.map((r) => r.rd), (kind, l) => ({
            near: [col[0].c + 2, l.reduce((s, g) => s + rowOf.get(g), 0) / l.length * 2 + 1], cols: [col[0].c + 1, col[0].c + 3], odd: true,
          }));
        });
        return nl.low(parts, (kind, l) => ({
          near: [lead + byteW * (parts.indexOf(l[0]) + l.length / 2), -1.5], cols: [0, 1e9], extra: true,
        }));
      });
      return { bits, out };
    };

    const side = (r, w) => ({ near: [w / 2, r], cols: [0, w - 1] });
    const scr = nl.in("picture", () => {
      const L = 4;
      const on = nl.at(side(6, L), () => nl.and(ctl.isM, mem7n, "picture selected"));
      const col = nl.at(side(2, L), () => pair(ma[0], ma[1], "picture column"));
      const lo = nl.at(side(20, L), () => pair(ma[2], ma[3]));
      const hiA = nl.at(side(36, L), () => pair(ma[4], ma[5]));
      const n6 = nl.at(side(44, L), () => nl.inv(ma[6]));
      const hi = range(8).map((k) => nl.at(side(8 + k * 6, L), () => nl.and(nl.and(hiA[k & 3], k & 4 ? ma[6] : n6), on)));
      const row = range(32).map((y) => nl.at({ near: [L - 1, y * 2 + 0.5], cols: [0, L - 1] }, () => nl.and(hi[y >> 2], lo[y & 3], `picture row ${y}`)));
      info.screenAt = { lead: L, byteW: BYTE_GAP + 8 * BIT_W, gap: BYTE_GAP, bitW: BIT_W };
      return memory(32, 4, row, col, L, "picture");
    });
    info.screen = scr.bits;

    const wrk = nl.in("scratch", () => {
      const L = 4;
      const on = nl.at(side(8, L), () => nl.and(nl.and(ctl.isM, bus[7]), nl.inv(ma[6]), "scratch selected"));
      const col = nl.at(side(2, L), () => { const n = nl.inv(ma[0]); return [nl.and(n, on), nl.and(ma[0], on)]; });
      const lo = nl.at(side(6, L), () => pair(ma[1], ma[2]));
      const n3 = nl.at(side(12, L), () => nl.inv(ma[3]));
      const row = range(8).map((y) => nl.at(side(y * 2, L), () => nl.and(lo[y & 3], y & 4 ? ma[3] : n3)));
      return memory(8, 2, row, col, L, "scratch");
    });
    info.work = wrk.bits;

    const io = nl.in("outside", () => {
      const on = nl.and(nl.and(ctl.isM, bus[7]), ma[6], "outside selected");
      const we = nl.and(on, wr, "write sound");
      info.sound = range(8).map((b) => nl.at({ slice: b }, () => nl.latch(md[b], we, `sound bit ${b}`)));
      return [LEFT, RIGHT, TICK].map((p, i) => nl.nand(p, on, ["left button read", "right button read", "frame tick read"][i]));
    });

    // ---- result ------------------------------------------------------------------------
    nl.in("result", () => {
      for (const i of range(8)) nl.at({ slice: i }, () => {
        const low = [scr.out[i], wrk.out[i]];
        if (i < 3) low.push(io[i]);
        const m = nl.high(low);
        nl.name[m] = `memory data bit ${i}`;
        const p = nl.and(nl.nand(alu[i], ctl.isA), nl.nand(m, ctl.load));
        nl.a[resIn[i]] = nl.nand(p, nl.nand(inc[i], ctl.link), `new value bit ${i}`);
      });
    });

    info.gates = nl.a.length - nl.nPins;
    return info;
  }

  NN.buildChip = buildChip;
})(typeof window !== "undefined" ? window : globalThis);
