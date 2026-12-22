# ISA specification

8-bit machine, Harvard: 256 x 16-bit program words, separate 8-bit data space.

## State
- `pc`  8 bits, wraps modulo 256. Reset sets `pc = 0`; nothing else is defined at reset.
- `r0`..`r7`  8 bits each.
- Flags `z`, `c`, `n`  1 bit each.
- `screen` 128 bytes, `work` 16 bytes, `sound` 8 bits.
- Input pins `left`, `right`, `tick`  1 bit each.

One instruction executes per clock cycle. Unless a jump is taken, `pc = pc + 1`.

## Encoding (bit 15 is the most significant)
Operand `b` is used by every instruction:
- bit 14 = 1: `b` = bits 7..0 (immediate)
- bit 14 = 0: `b` = register numbered by bits 7..5 (bits 4..0 ignored)

### ALU: bit 15 = 0
`f` = bits 13..11, `d` = bits 10..8, `a` = value of register `d` before the instruction.

| f | name | result           | c                                   | writes r[d] |
|---|------|------------------|-------------------------------------|-------------|
| 0 | MOV  | b                | 0                                   | yes |
| 1 | AND  | a & b            | 0                                   | yes |
| 2 | OR   | a \| b           | 0                                   | yes |
| 3 | XOR  | a ^ b            | 0                                   | yes |
| 4 | ADD  | (a + b) mod 256  | 1 if a + b > 255                    | yes |
| 5 | SUB  | (a - b) mod 256  | 1 if a >= b (unsigned; no borrow)   | yes |
| 6 | SHR  | b >> 1 (logical) | bit 0 of b                          | yes |
| 7 | CMP  | (a - b) mod 256  | 1 if a >= b (unsigned; no borrow)   | no  |

Every ALU instruction, CMP included, sets `z` (result is 0), `n` (bit 7 of result) and `c`.
No other instruction changes the flags.

### Memory: bit 15 = 1, bit 13 = 0
`d` = bits 10..8. Bit 11 is ignored. The address is `b`.
- bit 12 = 0: LD, `r[d] = read(b)`
- bit 12 = 1: ST, `write(b, r[d])`

| address      | read                                             | write                |
|--------------|--------------------------------------------------|----------------------|
| 0x00 - 0x7F  | screen[b]                                        | screen[b]            |
| 0x80 - 0xBF  | work[b & 15]                                     | work[b & 15]         |
| 0xC0 - 0xFF  | bit 0 = left, bit 1 = right, bit 2 = tick, rest 0 | sound = value (8 bits)|

### Jump: bit 15 = 1, bit 13 = 1
Condition `k` = bits 10..8. Bit 11 is ignored. The target is `b`.
Test = [1, z, c, n][k >> 1], inverted when bit 0 of `k` is 1.
(k: 0 always, 1 never, 2 z, 3 not z, 4 c, 5 not c, 6 n, 7 not n)
If the test is true, `pc = b`; otherwise `pc = pc + 1`.
If bit 12 = 1 (link), `r7 = pc + 1` (mod 256) is written whether or not the jump is taken.
A linking jump whose `b` operand is register r7 is undefined; never generate it.
