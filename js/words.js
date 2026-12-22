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

  // The two programs. Everything outside the program is the same chip, gate for gate.
  // faults: single jammed gates, found by trying them on the running game.
  NN.games = {
    bricks: {
      name: "Bricks", source: "gameSource", hint: "to take over",
      scratch: "Sixteen bytes: the ball's speed, the bricks left, who is playing.",
      bytes: ["where the ball was drawn last", "where the ball was drawn last", "how fast the ball moves sideways", "how fast the ball moves up or down", "who is playing", "how many bricks are left", "where on the paddle to catch the ball", "how long the beep lasts", "which frame this is", "the last roll of the dice", "how fast this game goes"],
      // the film stuck on the screen glass: coloured strips over the wall
      tint: (y) => (y >= 3 && y < 15 ? [[1, .33, .20], [1, .60, .16], [.96, .86, .30], [.42, .86, .52]][Math.floor((y - 3) / 3)] : [.72, .93, 1]),
      film: "row < 3. || row >= 15. ? vec3(.62, .88, 1.) : row < 6. ? vec3(1., .30, .17) : row < 9. ? vec3(1., .56, .12) : row < 12. ? vec3(.98, .88, .28) : vec3(.38, .92, .55)",
      faults: [
        { net: "store data bit 4", v: 1, title: "A data line, jammed on", text: "Whatever the chip draws, it now draws this column too. Watch the ball burn a line down the screen." },
        { net: "memory address bit 5", v: 0, title: "An address line, jammed off", text: "The chip can only reach half of the rows. The paddle is drawn in mid-air, eight rows too high, and its old picture stays behind at the bottom." },
        { net: "store data bit 1", v: 0, fresh: true, title: "A data line, jammed off", text: "One column in every eight can no longer be lit, and the ball gets lost in the gaps." },
        { net: "picture row 30", v: 1, fresh: true, title: "A memory row that never lets go", text: "The paddle's row joins in whenever the chip reads or writes any other row. They get mixed up until the picture falls apart." },
        { net: "memory address bit 4", v: 0, fresh: true, title: "Another address line, jammed off", text: "Every second group of four rows is drawn on top of the one above it." },
        { net: "store data bit 3", v: 0, title: "One missing bit", text: "The game loses its place whenever it needs an eight. The ball leaves pieces of itself behind." },
        { net: "memory address bit 3", v: 1, title: "An address line, jammed on", text: "Two rows in every four are out of reach. The ball hops over them." },
        { net: "store data bit 6", v: 1, title: "Another data line, jammed on", text: "Two beams this time, because the ball crosses from one byte to the next." },
      ],
    },
    snake: {
      name: "Snake", source: "snakeSource", hint: "to turn the snake", note: 10,       // note: where it keeps the buttons it saw last
      scratch: "Sixteen bytes: where the head and the tail are, where the food is, who is playing. The rest of the snake is remembered by the picture.",
      bytes: ["where the head is", "where the head is", "which way the snake is going", "where the tail is", "where the tail is", "how much the snake still has to grow", "where the food is", "how much the snake has eaten", "when the next step is due", "which frame this is", "which buttons were down", "who is playing", "how long the beep lasts", "how far along its path the snake is", "how far it is safe to jump", "the best jump so far"],
      tint: () => [.66, 1, .46],
      film: "vec3(.55, 1., .34)",
      faults: [
        { net: "read B from r 1", v: 0, title: "A register nobody can hear", text: "One of the eight registers can no longer be read. The snake forgets about corners and runs off at a slant." },
        { net: "register operand bit 0", v: 1, title: "One bit, jammed on", text: "Every number that comes out of a register is odd now. Watch whole blocks of the screen fill up." },
        { net: "picture column 3", v: 1, title: "A column that never lets go", text: "A quarter of the picture memory listens to everything, so the snake turns up in several places at once." },
        { net: "carry out of bit 7", v: 0, title: "The last carry, lost", text: "The chip can't tell anymore which of two numbers is bigger. The snake ties itself in a knot and food turns up everywhere." },
        { net: "picture row 17", v: 0, title: "One row out of reach", text: "Wait until the snake crosses the middle of the screen. It loses its footing there and leaves a ragged trail." },
        { net: "sum bit 7", v: 0, title: "The top of every sum, jammed off", text: "The snake breaks up and leaves pieces of itself behind." },
      ],
    },
  };
  NN.choose = (id) => {
    const g = (NN.game = NN.games[id]);
    NN.faults = g.faults; NN.tint = g.tint; NN.blockNames.scratch[1] = g.scratch;
    return g;
  };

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
