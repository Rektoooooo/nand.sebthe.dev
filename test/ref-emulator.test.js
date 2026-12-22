'use strict';
const assert = require('node:assert/strict');
const RefMachine = require('./ref-emulator.js');

// Encoders. A number operand is an immediate, {reg} is a register.
const operand = (b) => (typeof b === 'number' ? 0x4000 | b : b.reg << 5);
const [MOV, AND, OR, XOR, ADD, SUB, SHR, CMP] = [0, 1, 2, 3, 4, 5, 6, 7];
const alu = (f, d, b) => (f << 11) | (d << 8) | operand(b);
const ld = (d, b) => 0x8000 | (d << 8) | operand(b);
const st = (d, b) => 0x9000 | (d << 8) | operand(b);
const jmp = (k, b, link = false) => 0xa000 | (link ? 0x1000 : 0) | (k << 8) | operand(b);
const R = (reg) => ({ reg });

let count = 0;
function test(name, fn) {
  try {
    fn();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
  count++;
  console.log(`ok ${name}`);
}

// Run one instruction on a machine with the given preset state.
function run(word, setup = {}) {
  const { r = [], at = 0, ...fields } = setup;
  const rom = [];
  rom[at] = word;
  const m = new RefMachine(rom);
  m.r.set(r);
  Object.assign(m, fields, { pc: at });
  m.step();
  return m;
}
const flags = (m) => [m.z, m.c, m.n];

test('raw encodings match the spec bit layout', () => {
  assert.equal(alu(ADD, 1, 0x05), 0x6105);
  assert.equal(alu(CMP, 2, R(3)), 0x3a60);
  assert.equal(ld(3, 0x80), 0xc380);
  assert.equal(st(3, R(4)), 0x9380);
  assert.equal(jmp(3, 0x10, true), 0xf310);
});

// [name, f, a, b, result, z, c, n]
const table = [
  ['MOV', MOV, 0xaa, 0x00, 0x00, 1, 0, 0],
  ['MOV', MOV, 0x00, 0x80, 0x80, 0, 0, 1],
  ['AND', AND, 0xf0, 0x3c, 0x30, 0, 0, 0],
  ['AND', AND, 0xf0, 0x0f, 0x00, 1, 0, 0],
  ['OR', OR, 0x81, 0x18, 0x99, 0, 0, 1],
  ['OR', OR, 0x00, 0x00, 0x00, 1, 0, 0],
  ['XOR', XOR, 0xff, 0x0f, 0xf0, 0, 0, 1],
  ['XOR', XOR, 0x5a, 0x5a, 0x00, 1, 0, 0],
  ['ADD', ADD, 1, 2, 3, 0, 0, 0],
  ['ADD 255+1', ADD, 255, 1, 0, 1, 1, 0],
  ['ADD 255+255', ADD, 255, 255, 254, 0, 1, 1],
  ['ADD 127+1', ADD, 127, 1, 128, 0, 0, 1],
  ['ADD 254+1', ADD, 254, 1, 255, 0, 0, 1],
  ['SUB', SUB, 5, 3, 2, 0, 1, 0],
  ['SUB 0-1', SUB, 0, 1, 255, 0, 0, 1],
  ['SUB a==b', SUB, 7, 7, 0, 1, 1, 0],
  ['SUB 0-0', SUB, 0, 0, 0, 1, 1, 0],
  ['SUB 0-255', SUB, 0, 255, 1, 0, 0, 0],
  ['SUB 200-10', SUB, 200, 10, 190, 0, 1, 1],
  ['SHR', SHR, 0xff, 0x03, 0x01, 0, 1, 0],
  ['SHR 1', SHR, 0xff, 0x01, 0x00, 1, 1, 0],
  ['SHR 0x80', SHR, 0x00, 0x80, 0x40, 0, 0, 0],
  ['SHR 0', SHR, 0xff, 0x00, 0x00, 1, 0, 0],
  ['CMP greater', CMP, 5, 3, 2, 0, 1, 0],
  ['CMP 0-1', CMP, 0, 1, 255, 0, 0, 1],
  ['CMP a==b', CMP, 9, 9, 0, 1, 1, 0],
];

for (const [name, f, a, b, result, z, c, n] of table) {
  for (const [kind, src] of [['imm', b], ['reg', R(5)]]) {
    test(`${name} a=${a} b=${b} ${kind}`, () => {
      // Flags start inverted so that each one must really be written.
      const m = run(alu(f, 2, src), { r: [0, 0, a, 0, 0, b], z: z ^ 1, c: c ^ 1, n: n ^ 1 });
      assert.equal(m.r[2], f === CMP ? a : result);
      assert.equal(m.r[5], b);
      assert.deepEqual(flags(m), [z, c, n]);
      assert.equal(m.pc, 1);
    });
  }
}

test('ALU with b = the same register as d uses the old value', () => {
  assert.equal(run(alu(ADD, 3, R(3)), { r: [0, 0, 0, 100] }).r[3], 200);
  assert.equal(run(alu(SHR, 3, R(3)), { r: [0, 0, 0, 100] }).r[3], 50);
});

test('register operand ignores bits 4..0', () => {
  assert.equal(run(alu(MOV, 0, R(5)) | 0x1f, { r: [0, 0, 0, 0, 0, 42] }).r[0], 42);
});

const state = (m) => ({
  r: [...m.r], screen: [...m.screen], work: [...m.work], sound: m.sound, flags: flags(m),
});

test('ST/LD screen, both ends', () => {
  for (const addr of [0x00, 0x7f]) {
    const s = run(st(1, addr), { r: [0, 0xab] });
    assert.equal(s.screen[addr], 0xab);
    assert.equal(s.screen.filter((v) => v).length, 1);
    assert.ok(s.work.every((v) => v === 0));
    assert.equal(s.sound, 0);
    const m = new RefMachine([ld(2, addr)]);
    m.screen[addr] = 0xcd;
    m.step();
    assert.equal(m.r[2], 0xcd);
  }
});

test('work RAM mirrors through 0x80-0xBF', () => {
  for (const [addr, cell] of [[0x80, 0], [0x8f, 15], [0x93, 3], [0xa3, 3], [0xbf, 15]]) {
    const s = run(st(1, addr), { r: [0, 0x5e] });
    assert.equal(s.work[cell], 0x5e);
    assert.equal(s.work.filter((v) => v).length, 1);
    assert.ok(s.screen.every((v) => v === 0));
    assert.equal(s.sound, 0);
  }
  const m = new RefMachine([st(1, 0x82), ld(2, 0xb2)]);
  m.r[1] = 77;
  m.step();
  m.step();
  assert.equal(m.r[2], 77);
});

test('ST to 0xC0-0xFF writes sound only', () => {
  for (const addr of [0xc0, 0xd7, 0xff]) {
    const s = run(st(1, addr), { r: [0, 0xfe] });
    assert.equal(s.sound, 0xfe);
    assert.ok(s.screen.every((v) => v === 0));
    assert.ok(s.work.every((v) => v === 0));
  }
});

test('LD from 0xC0-0xFF reads the pins', () => {
  for (const addr of [0xc0, 0xd7, 0xff]) {
    for (let bits = 0; bits < 8; bits++) {
      const pins = { left: bits & 1, right: (bits >> 1) & 1, tick: bits >> 2 };
      assert.equal(run(ld(2, addr), { r: [0, 0, 0xff], sound: 0xff, ...pins }).r[2], bits);
    }
  }
});

test('LD/ST with register address, including d == address register', () => {
  assert.equal(run(st(1, R(2)), { r: [0, 9, 0x10] }).screen[0x10], 9);
  assert.equal(run(st(2, R(2)), { r: [0, 0, 0x85] }).work[5], 0x85);
  const screen = new Uint8Array(128);
  screen[0x20] = 0x33;
  assert.equal(run(ld(2, R(2)), { r: [0, 0, 0x20], screen }).r[2], 0x33);
});

test('memory instructions ignore bit 11', () => {
  assert.equal(run(st(1, 4) | 0x0800, { r: [0, 6] }).screen[4], 6);
  assert.equal(run(ld(1, 0xc0) | 0x0800, { left: 1 }).r[1], 1);
});

test('memory instructions leave flags alone', () => {
  for (const set of [0, 1]) {
    for (const word of [ld(1, 0x00), ld(1, 0x80), ld(1, 0xc0), st(1, 0x00), st(1, 0x80), st(1, 0xc0)]) {
      const m = run(word, { z: set, c: set, n: set });
      assert.deepEqual(flags(m), [set, set, set]);
      assert.equal(m.pc, 1);
    }
  }
});

// Every condition against every flag combination; the expected column is written out per k.
const taken = [
  () => true, () => false,
  (z) => z === 1, (z) => z === 0,
  (z, c) => c === 1, (z, c) => c === 0,
  (z, c, n) => n === 1, (z, c, n) => n === 0,
];

for (let k = 0; k < 8; k++) {
  test(`jump k=${k}: all flag combinations, imm/reg, link, flags untouched`, () => {
    let yes = 0;
    for (let bits = 0; bits < 8; bits++) {
      const [z, c, n] = [bits & 1, (bits >> 1) & 1, bits >> 2];
      const jumps = taken[k](z, c, n);
      yes += jumps ? 1 : 0;
      for (const [src, link] of [[0x40, false], [R(3), false], [0x40, true], [R(3), true]]) {
        const m = run(jmp(k, src, link), { at: 9, r: [1, 2, 3, 0x40, 5, 6, 7, 8], z, c, n });
        assert.equal(m.pc, jumps ? 0x40 : 10);
        assert.deepEqual([...m.r], [1, 2, 3, 0x40, 5, 6, 7, link ? 10 : 8]);
        assert.deepEqual(flags(m), [z, c, n]);
      }
    }
    assert.equal(yes, k === 0 ? 8 : k === 1 ? 0 : 4);
  });
}

test('jumps ignore bit 11', () => {
  assert.equal(run(jmp(0, 0x22) | 0x0800).pc, 0x22);
  assert.equal(run(jmp(1, 0x22) | 0x0800).pc, 1);
});

test('non-linking jump through r7 is allowed', () => {
  assert.equal(run(jmp(0, R(7)), { r: [0, 0, 0, 0, 0, 0, 0, 0x55] }).pc, 0x55);
});

test('linking jump through r7 throws (undefined in the spec)', () => {
  assert.throws(() => run(jmp(0, R(7), true)), /undefined/);
  assert.throws(() => run(jmp(1, R(7), true)), /undefined/);
});

test('pc wraps at 255, for sequential flow and link', () => {
  assert.equal(run(alu(MOV, 0, 1), { at: 255 }).pc, 0);
  assert.equal(run(ld(0, 0), { at: 255 }).pc, 0);
  assert.equal(run(jmp(1, 0x40), { at: 255 }).pc, 0);
  for (const k of [0, 1]) {
    const m = run(jmp(k, 0x40, true), { at: 255, r: [0, 0, 0, 0, 0, 0, 0, 9] });
    assert.equal(m.r[7], 0);
    assert.equal(m.pc, k === 0 ? 0x40 : 0);
  }
});

test('missing ROM words read as 0 (MOV r0, r0)', () => {
  const m = new RefMachine([]);
  m.c = 1;
  for (let i = 0; i < 256; i++) m.step();
  assert.equal(m.pc, 0);
  assert.deepEqual([...m.r], [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(flags(m), [1, 0, 0]);
});

test('reset clears only pc', () => {
  const m = new RefMachine([alu(MOV, 1, 0x80), st(1, 0), st(1, 0x80), st(1, 0xc0)]);
  for (let i = 0; i < 4; i++) m.step();
  m.left = 1;
  const before = state(m);
  m.reset();
  assert.equal(m.pc, 0);
  assert.equal(m.left, 1);
  assert.deepEqual(state(m), before);
});

console.log(`\nPASS ${count} tests`);
