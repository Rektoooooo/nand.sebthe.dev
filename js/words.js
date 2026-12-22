// What the page says. Everything here is about this chip and can be checked against it.
(function (root) {
  const NN = (root.NN = root.NN || {});

  NN.blockNames = {
    counter: ["Address counter", "Holds the number of the instruction to run and adds one to it, unless a jump says otherwise."],
    control: ["Control", "Reads the sixteen bits of an instruction and tells every other part what to do."],
    flags: ["Flags", "Remembers if the last answer was zero, negative or too big. Jumps depend on it."],
    registers: ["Registers", "The eight numbers the chip is working with right now. A lit square is a one."],
    arithmetic: ["Arithmetic", "Adds, subtracts and compares, one bit after another. The carry runs from gate to gate."],
    result: ["Result", "Catches each answer and holds it still while it is written back."],
    clock: ["Clock", "The beat comes in from the crystal outside. This splits it in two that never overlap: work it out, then write it down."],
    outside: ["Outside world", "Two buttons and a frame tick come in. The sound goes out."],
    scratch: ["Scratch memory", "Sixteen bytes: the ball's speed, the bricks left, who is playing."],
    program: ["Program", "The game itself, wired in for good. The lit row is the instruction running now."],
    picture: ["Picture memory", "One latch of four gates for each pixel. What you see here is the picture, not a copy of it."],
  };

  NN.levels = [
    { id: "console", name: "Console" },
    { id: "board", name: "Board", title: "The board", text: "The long socket at the top leads to the screen, and the silver can keeps the beat. All the thinking happens in one chip. Its lid is off." },
    { id: "chip", name: "Chip", title: "The chip", text: "On the right is the picture memory, with the game in it. On the left is the program. The row of blocks along the top does the work." },
    { id: "logic", name: "Logic" },
    { id: "gate", name: "Gate", title: "A NAND gate", text: "Two signals come in. The output goes off only when both of them are on. The whole console is this one rule, over and over." },
    { id: "transistor", name: "Transistor" },
    { id: "atoms", name: "Atoms", title: "Silicon", text: "A perfect crystal, each atom held by four others. The bright sparks are electrons, slowed down much further than the rest, or you would never see them. When enough of them cross, a pixel changes." },
  ];

  // Single jammed gates, found by trying them on the running game.
  NN.faults = [
    { net: "store data bit 4", v: 1, title: "A data line, jammed on", text: "Whatever the chip draws, it now draws this column too. Watch the ball burn a line down the screen." },
    { net: "memory address bit 5", v: 0, title: "An address line, jammed off", text: "The chip can only reach half of the rows. The paddle floats in mid-air, eight rows too high." },
    { net: "store data bit 1", v: 0, fresh: true, title: "A data line, jammed off", text: "One column in every eight can no longer be lit, and the ball gets lost in the gaps." },
    { net: "picture row 30", v: 1, title: "A memory row that never lets go", text: "The paddle's row listens to everything, so every drawing lands there as well." },
    { net: "memory address bit 4", v: 0, fresh: true, title: "Another address line, jammed off", text: "Every second group of four rows is drawn on top of the one above it." },
    { net: "store data bit 3", v: 0, title: "One missing bit", text: "The game loses its place whenever it needs an eight. The ball leaves pieces of itself behind." },
    { net: "memory address bit 3", v: 1, title: "An address line, jammed on", text: "Two rows in every four are out of reach. The ball hops over them." },
    { net: "store data bit 6", v: 1, title: "Another data line, jammed on", text: "Two beams this time, because the ball crosses from one byte to the next." },
  ];

  NN.rideWords = {
    clock: "The beat arrives from the crystal. Everything starts here.",
    counter: "The address counter lets its new number out.",
    program: "The number picks one row of the program, and the row says what to do.",
    control: "Control reads the instruction.",
    registers: "The instruction asks a register where to draw.",
    arithmetic: "The answer passes through on its way to memory.",
    picture: "The address narrows it down to one row, then one byte.",
    flags: "Past the flags.", result: "The answer is caught.", outside: "Past the outside world.", scratch: "Past the scratch memory.",
  };
})(typeof window !== "undefined" ? window : globalThis);
