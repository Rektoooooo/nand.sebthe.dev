# Nothing but NAND

A handheld brick game whose whole chip is simulated live in the browser, out of one part: the 2-input NAND gate, 12,989 times. Play it at https://nand.sebthe.dev.

Zoom from the console through the circuit board, the chip, a gate and a transistor down to the silicon atoms. Slow time to a single gate delay, follow one signal from a clock beat to a pixel, or jam any gate and see what it does to the game.

## What is gates and what is not

The processor, the program (239 words), the picture memory and the scratch memory are all NAND gates. The outside world is not: the clock, the reset, the two buttons, the frame tick, the display glass and the speaker. The atoms are an illustration, not a physics simulation.

## Run it

No build step and no dependencies. Serve the folder and open it:

    python3 -m http.server 4173

## Where things are

- `js/hdl.js`, `js/chip.js`: the chip, described in gates. `docs/isa.md` is its instruction set.
- `js/asm.js`, `js/game.js`: the assembler and the game.
- `js/sim.js`, `js/machine.js`: the gate simulator, and the clock and buttons around it.
- `js/layout.js`: places the gates and routes the wires.
- `js/stage.js`, `js/chipview.js`, `js/outer.js`, `js/gpu.js`: the WebGL 2 picture.
- `js/app.js`, `js/flight.js`, `js/ride.js`, `js/labels.js`, `js/words.js`: controls, camera, signal ride and text.

## Tests

Plain Node, no packages:

    node test/ref-emulator.test.js   # the reference emulator, written from docs/isa.md alone
    node test/lockstep.js            # random programs: gates against the emulator
    node test/game-on-chip.js        # the game itself: gates against the emulator
    node test/layout.js              # no shorts, every wire connected
    node test/ride.js                # the signal ride follows a real chain of gates
    node test/faults.js              # what random jammed gates do to the picture

Every push to `main` runs four of these and then deploys to GitHub Pages.
