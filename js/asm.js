// Assembler for the instruction set in docs/isa.md.
(function (root) {
  const NN = (root.NN = root.NN || {});

  const ALU = { MOV: 0, AND: 1, OR: 2, XOR: 3, ADD: 4, SUB: 5, SHR: 6, CMP: 7 };
  const JUMP = { JMP: 0, JZ: 2, JNZ: 3, JC: 4, JNC: 5, JN: 6, JNN: 7 };

  function assemble(src) {
    const names = {}, lines = [];
    for (const raw of src.split("\n")) {
      let t = raw.replace(/;.*/, "").trim();
      const eq = t.match(/^(\w+)\s*=\s*(\S+)$/);
      if (eq) { names[eq[1]] = Number(eq[2]); continue; }
      const lab = t.match(/^(\w+):\s*(.*)$/);
      if (lab) { names[lab[1]] = lines.length; t = lab[2]; }
      if (t) lines.push(t);
    }
    if (lines.length > 256) throw new Error(`program is ${lines.length} words, the limit is 256`);
    const labelAt = {};
    for (const k in names) if (new RegExp(`^${k}:`, "m").test(src)) labelAt[names[k]] = k;

    const words = lines.map((t, at) => {
      const fail = (m) => { throw new Error(`word ${at}: ${t}: ${m}`); };
      const [op, ...rest] = t.replace(/,/g, " ").split(/\s+/);
      const reg = (s) => (/^r[0-7]$/.test(s) ? +s[1] : fail(`${s} is not a register`));
      const operand = (s) => {
        s = s.replace(/^[[#]|\]$/g, "");
        if (/^r[0-7]$/.test(s)) return +s[1] << 5;
        const v = s in names ? names[s] : Number(s);
        if (!Number.isInteger(v)) fail(`unknown name ${s}`);
        return 0x4000 | (v & 255);
      };
      if (op in ALU) return (ALU[op] << 11) | (reg(rest[0]) << 8) | operand(rest[1]);
      if (op === "LD") return 0x8000 | (reg(rest[0]) << 8) | operand(rest[1]);
      if (op === "ST") return 0x9000 | (reg(rest[0]) << 8) | operand(rest[1]);
      if (op in JUMP) return 0xa000 | (JUMP[op] << 8) | operand(rest[0]);
      if (op === "CALL") return 0xb000 | operand(rest[0]);
      if (op === "RET") return 0xa000 | (7 << 5);
      return fail("unknown instruction");
    });
    return { words, lines, labelAt };
  }

  NN.assemble = assemble;
})(typeof window !== "undefined" ? window : globalThis);
