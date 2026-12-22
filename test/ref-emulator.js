'use strict';
// Reference emulator, written from docs/isa.md only.

class RefMachine {
  constructor(rom) {
    this.rom = Uint16Array.from({ length: 256 }, (_, i) => rom[i] ?? 0);
    this.pc = 0;
    // The spec defines only pc at reset; everything else powers up as 0 here.
    this.r = new Uint8Array(8);
    this.z = this.c = this.n = 0;
    this.screen = new Uint8Array(128);
    this.work = new Uint8Array(16);
    this.sound = 0;
    this.left = this.right = this.tick = 0;
  }

  reset() {
    this.pc = 0;
  }

  step() {
    const ins = this.rom[this.pc];
    const b = ins & 0x4000 ? ins & 0xff : this.r[(ins >> 5) & 7];
    const d = (ins >> 8) & 7;
    let next = (this.pc + 1) & 0xff;

    if (!(ins & 0x8000)) this.#alu((ins >> 11) & 7, d, b);
    else if (!(ins & 0x2000)) {
      if (ins & 0x1000) this.#write(b, this.r[d]);
      else this.r[d] = this.#read(b);
    } else {
      const link = ins & 0x1000;
      if (link && !(ins & 0x4000) && ((ins >> 5) & 7) === 7) {
        throw new Error(`undefined: linking jump through r7 at pc=${this.pc}`);
      }
      const taken = [1, this.z, this.c, this.n][d >> 1] ^ (d & 1);
      if (link) this.r[7] = next;
      if (taken) next = b;
    }
    this.pc = next;
  }

  #alu(f, d, b) {
    const a = this.r[d];
    let result;
    let c = 0;
    switch (f) {
      case 0: result = b; break;
      case 1: result = a & b; break;
      case 2: result = a | b; break;
      case 3: result = a ^ b; break;
      case 4: result = a + b; c = result > 255 ? 1 : 0; break;
      case 6: result = b >> 1; c = b & 1; break;
      default: result = a - b; c = a >= b ? 1 : 0; // SUB, CMP
    }
    result &= 0xff;
    this.z = result === 0 ? 1 : 0;
    this.n = result >> 7;
    this.c = c;
    if (f !== 7) this.r[d] = result;
  }

  #read(addr) {
    if (addr < 0x80) return this.screen[addr];
    if (addr < 0xc0) return this.work[addr & 15];
    return (this.left & 1) | ((this.right & 1) << 1) | ((this.tick & 1) << 2);
  }

  #write(addr, value) {
    if (addr < 0x80) this.screen[addr] = value;
    else if (addr < 0xc0) this.work[addr & 15] = value;
    else this.sound = value;
  }
}

module.exports = RefMachine;
module.exports.RefMachine = RefMachine;
