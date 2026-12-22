# Nothing but NAND

A working computer inside the browser. The whole chip of this handheld console is simulated live out of one part, the 2-input NAND gate, 12,989 times. The game is the program it runs. Play it at https://nand.sebthe.dev.

Zoom from the console through the circuit board, the chip, a gate and a transistor down to the silicon atoms. Slow time to a single gate delay, follow one signal from a clock beat to a pixel, or jam any gate and see what it does to the game.

## Two games, one processor

There are two programs, Bricks and Snake (https://nand.sebthe.dev/?snake). The program is wired into the chip, so switching games builds a new chip, but only the program changes: the other 10,222 gates are the same gates with the same wires, and `test/same-chip.js` checks that. Snake makes it 13,321 gates in all.

Snake fits in 249 of 256 words. There are only sixteen bytes of scratch memory, too few to remember a long snake, so the program reads its own body back from the picture.

## What is gates and what is not

The processor, the program (239 words for Bricks, 249 for Snake), the picture memory and the scratch memory are all NAND gates. The outside world is not: the clock, the reset, the two buttons, the frame tick, the display glass and the speaker. The atoms are an illustration, not a physics simulation.

## Run it

No build step and no dependencies. Serve the folder and open it:

    python3 -m http.server 4173

## Where things are

- `js/hdl.js`, `js/chip.js`: the chip, described in gates. `docs/isa.md` is its instruction set.
- `js/asm.js`, `js/game.js`, `js/snake.js`: the assembler and the two games.
- `js/sim.js`, `js/machine.js`: the gate simulator, and the clock and buttons around it.
- `js/layout.js`: places the gates and routes the wires.
- `js/stage.js`, `js/chipview.js`, `js/outer.js`, `js/gpu.js`: the WebGL 2 picture.
- `js/how.js`: the "How is that possible?" page.
- `js/twin.js`, `js/why.js`: what a broken gate does. A worker runs the chip twice from the moment of the break, with and without it, and compares them beat by beat; the box puts the result into words.
- `js/app.js`, `js/flight.js`, `js/ride.js`, `js/labels.js`, `js/words.js`: controls, camera, signal ride and text.

## Tests

Plain Node, no packages:

    node test/ref-emulator.test.js   # the reference emulator, written from docs/isa.md alone
    node test/lockstep.js            # random programs: gates against the emulator
    node test/same-chip.js           # both games run on the same processor, gate for gate
    node test/game-on-chip.js 5000 snake   # a game itself: gates against the emulator
    node test/snake.js 300000 auto   # long games of Snake, the picture checked after every step
    node test/twin.js snake 20       # what the box says about a broken gate is what happens
    node test/layout.js snake        # no shorts, every wire connected
    node test/ride.js snake          # the signal ride follows a real chain of gates
    node test/faults.js              # what random jammed gates do to the picture

Leave out `snake`, or say `bricks`, for the other game. Every push to `main` runs most of these and then deploys to GitHub Pages.
