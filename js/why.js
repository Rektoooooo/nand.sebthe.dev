// What to say about a gate: the job it has, and what happened when it broke. The job comes from
// the wiring: follow the output until it reaches a wire with a name. What happened is measured,
// by running a healthy copy of the chip next to the broken one (see twin.js).
(function (root) {
  const NN = (root.NN = root.NN || {});

  /** Each kind of named wire, and what it is there for: "Its job is to help ..." */
  const JOBS = [
    [/^(next )?address (bit|carry|\+)/, () => "keep count of which instruction comes next"],
    [/^program word (\d+)/, (n) => `pick instruction ${n} of the program when its turn comes`],
    [/^program (row group|block)/, () => "find the right instruction in the program"],
    [/^instruction bit/, () => "read the next instruction out of the program"],
    [/^r(\d) bit/, (n) => `remember the number in register ${n}`],
    [/^write r (\d)/, (n) => `put a new number into register ${n}`],
    [/^read [AB] from r (\d)/, (n) => `read the number in register ${n}`],
    [/^(operand A bit|register operand bit)/, () => "bring numbers from the registers to the arithmetic"],
    [/^operand B bit/, () => "bring in the second number of a calculation"],
    [/^write now/, () => "say when a register may change"],
    [/^A differs from B/, () => "compare two numbers, one bit at a time"],
    [/^sum bit/, () => "add two numbers"],
    [/^carry out of bit/, () => "carry the one when two numbers are added"],
    [/^(answer|result) bit/, () => "bring out the answer of a calculation"],
    [/^memory data bit/, (_, block) => (block === "picture" ? "tell the program whether a pixel is lit" : block === "scratch" ? "read a number back from the scratch memory" : "bring in what was read from memory")],
    [/^new value bit/, () => "choose what a register gets: an answer, or something from memory"],
    [/^do (MOV|AND|OR|XOR|ADD|SHR)/, (n) => `recognise the instruction ${n}`],
    [/^(do subtract|use adder)/, () => "choose between adding and subtracting"],
    [/^(is |operand is)/, () => "work out what kind of instruction this is"],
    [/^(destination bit|write a register)/, () => "choose which register gets the answer"],
    [/^store data bit/, () => "carry the number that is written to memory"],
    [/^memory address bit/, () => "say which place in memory is meant"],
    [/^write memory now/, () => "say when to write to memory"],
    [/^picture selected/, () => "notice that the program means the picture"],
    [/^scratch selected/, () => "notice that the program means the scratch memory"],
    [/^outside selected/, () => "notice that the program means the buttons or the speaker"],
    [/^(answer is zero|zero flag)/, () => "remember whether the last answer was zero"],
    [/^(carry|carry flag)$/, () => "remember whether the last answer was too big"],
    [/^negative flag/, () => "remember whether the last answer was below zero"],
    [/^write flags/, () => "say when the flags may change"],
    [/^(test passes|jump)/, () => "decide whether the program jumps"],
    [/^(phase|clock)/, () => "make the beat that everything follows"],
    [/^(sound bit|write sound)/, () => "hold the note for the speaker"],
    [/^(left|right) button read/, (n) => `let the program see the ${n} button`],
    [/^frame tick read/, () => "tell the program when a new frame begins"],
    [/^scratch byte (\d+) bit/, (n) => remember(n)],
    [/^write scratch byte (\d+)/, (n) => remember(n)],
    [/^scratch byte (\d+)/, (n) => remember(n)],
    [/^picture row (\d+)/, (n) => `pick row ${+n + 1} of the picture`],
    [/^picture column (\d+)/, (n) => `pick columns ${n * 8 + 1} to ${n * 8 + 8} of the picture`],
  ];
  const remember = (n) => { const b = NN.game.bytes[n]; return b ? `remember ${b}` : "hold a number that this game never uses"; };

  NN.Why = class {
    constructor(info, sim) {
      this.info = info; this.nl = info.nl; this.sim = sim;
      this.pixel = new Map(info.screen.flat().map((q, i) => [this.nl.name[q], [i % 32, i >> 5]]));
    }

    /** The nearest wire with a name, at or after this gate. */
    named(g) {
      const { first, fan } = this.sim, name = this.nl.name, seen = new Set([g]);
      for (let at = [g]; at.length; ) {
        const next = [];
        for (const x of at) { if (name[x]) return name[x]; for (let j = first[x]; j < first[x + 1]; j++) if (!seen.has(fan[j])) { seen.add(fan[j]); next.push(fan[j]); } }
        at = next;
      }
      return "";
    }

    job(g) {
      const n = this.named(g), at = this.pixel.get(n); let m;
      if (at) return `Its job is to help remember one pixel: column ${at[0] + 1}, row ${at[1] + 1}.`;
      if ((m = /^(write )?picture byte (\d+)$/.exec(n))) { const [x, y] = this.pixel.get(`picture byte ${m[2]} bit 0`), [z] = this.pixel.get(`picture byte ${m[2]} bit 7`); return `Its job is to help open row ${y + 1}, columns ${Math.min(x, z) + 1} to ${Math.max(x, z) + 1} of the picture${m[1] ? " when something is drawn there" : ""}.`; }
      for (const [is, say] of JOBS) if ((m = is.exec(n))) return `Its job is to help ${say(m[1], this.nl.block[g])}.`;
      return "";
    }

    /** What twin.js measured, in words. r is a finished comparison; v is where the gate is stuck. */
    effect(r, v) {
      const HZ = NN.Machine.HZ, late = r.beats - 1.5 * HZ, sure = r.beats >= 2 * HZ, some = (n, what) => `${n.toLocaleString("en")} ${what}${n === 1 ? "" : "s"}`;
      if (sure && r.movedA < late) return "The game had already stopped before this one broke, so there is nothing to compare. Repair the chip and try again.";
      if (!r.wrong && !r.differ && r.astray < 0) return `Nothing changes. For these ${Math.round(r.beats / HZ)} seconds the gate should be ${v ? "on" : "off"} anyway, so nobody notices.`;
      const share = r.wrong / r.beats, often = !share ? "for a moment" : share > .995 ? "all the time" : share > .6 ? "most of the time" : share > .4 ? "about half the time" : `in 1 of ${Math.round(1 / share).toLocaleString("en")} clock beats`;
      if (r.astray < 0) {
        if (!r.most) return r.spread ? `It is wrong ${often} and pulls up to ${some(r.spread, "other gate")} along. None of that reaches the program or the picture, so the game goes on.` : `It is wrong ${often}, but never when it matters. No other gate goes wrong, so the game goes on.`;
        return r.most === 1 && !r.wander ? `One pixel goes wrong: column ${(r.pixel % 32) + 1}, row ${(r.pixel >> 5) + 1}. The program doesn't notice and the game goes on.` : `Up to ${some(r.most, "pixel")} at a time ${r.most === 1 ? "goes" : "go"} wrong on the screen. The program doesn't notice and the game goes on.`;
      }
      const when = r.astray < HZ / 10 ? some(r.astray, "clock beat") : `${(r.astray / HZ).toFixed(1)} seconds`;
      const then = !sure ? "" : r.moved < late ? (r.lit ? "Then the picture freezes." : "Then the screen goes dark.") : r.restarts > 1 ? "The game keeps starting over." : r.lit > 2 * r.litA ? "The screen fills up with junk." : "The game goes on, but not the way it should.";
      return `After ${when} the program takes a wrong turn, to instruction ${r.address} instead of ${r.should}. By then ${some(r.spread, "other gate")} ${r.spread === 1 ? "is" : "are"} wrong too. ${then}`.trim();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
