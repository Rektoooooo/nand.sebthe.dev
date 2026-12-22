// The game, in the chip's own machine language. The picture is drawn by flipping pixels: if
// flipping one turns it off, something was already there, and that is how a hit is noticed.
//
//   r4, r5  ball position, in eighths of a pixel      r6  left end of the paddle, in pixels
(function (root) {
  const NN = (root.NN = root.NN || {});
  NN.gameSource = `
oldat = 0x80      ; where the ball was last drawn: address
oldbit = 0x81     ; and bit
dx = 0x82
dy = 0x83
human = 0x84      ; 0: the chip plays by itself
bricks = 0x85
aim = 0x86        ; which part of the paddle to hit with
hush = 0x87       ; frames until the beep stops
beat = 0x88       ; frame counter; bit 2 is the tick we are waiting for
dice = 0x89
pace = 0x8A
port = 0xC0       ; read: buttons and tick. write: sound
paddle = 120      ; address of the paddle's row
lives = 124       ; the row of dots under it

start:  MOV r0, #0
        ST r0, [port]
        ST r0, [human]
        ST r0, [hush]
        MOV r2, #127
wipe:   ST r0, [r2]
        SUB r2, #1
        JC wipe
        MOV r0, #0x15       ; three dots
        ST r0, [lives]
        MOV r0, #-3
        ST r0, [pace]

wall:   LD r0, [pace]       ; every wall is a little faster, up to a point
        CMP r0, #-7
        JZ lay0
        SUB r0, #1
        ST r0, [pace]
lay0:   MOV r0, #0x77       ; two bricks per byte
        MOV r2, #12
lay:    ST r0, [r2]
        ADD r2, #4
        ST r0, [r2]
        SUB r2, #3
        MOV r1, r2
        AND r1, #3
        JNZ lay
        ADD r2, #8
        CMP r2, #60
        JNC lay
        MOV r0, #32
        ST r0, [bricks]

serve:  MOV r6, #13         ; a fresh paddle, six pixels wide
        MOV r0, #0xE0
        ST r0, [121]
        MOV r0, #0x07
        ST r0, [122]
        MOV r4, #132        ; and the ball just above it
        MOV r5, #0xE4
        LD r0, [pace]
        ST r0, [dy]
        MOV r0, #3
        ST r0, [dx]
        ST r0, [aim]
        MOV r0, #0
        ST r0, [120]
        ST r0, [123]
        ST r0, [oldbit]

frame:  LD r1, [beat]
        ADD r1, #4
        ST r1, [beat]
wait:   LD r0, [port]
        XOR r0, r1
        AND r0, #4
        JNZ wait

        LD r0, [hush]
        SUB r0, #1
        JNC keys
        ST r0, [hush]
        JNZ keys
        ST r0, [port]

keys:   LD r0, [port]
        AND r0, #3
        JZ nokey
        MOV r1, #4          ; someone is playing
        ST r1, [human]
        JMP slide
nokey:  LD r1, [human]
        MOV r1, r1
        JNZ ball
        SHR r0, r4          ; nobody is: follow the ball
        SHR r0, r0
        SHR r0, r0
        LD r1, [aim]
        ADD r1, r6
        CMP r0, r1
        JZ ball
        JC right
        MOV r0, #1
        JMP slide
right:  MOV r0, #2

slide:  SHR r0, r0
        JC left
        CMP r6, #26
        JZ ball
        CALL shift
        ADD r6, #1
        JMP ball
left:   MOV r6, r6
        JZ ball
        SUB r6, #1
        CALL shift

ball:   LD r2, [oldat]      ; rub it out
        LD r3, [oldbit]
        LD r1, [r2]
        XOR r1, r3
        ST r1, [r2]
        LD r0, [dx]
        ADD r4, r0
        JC over
        MOV r0, r0
        JN side
        JMP fall
over:   MOV r0, r0
        JN fall
side:   SUB r4, r0          ; side wall
        XOR r0, #255
        ADD r0, #1
        ST r0, [dx]
fall:   LD r0, [dy]
        ADD r5, r0
        JC floor
        MOV r0, r0
        JN back             ; ceiling
floor:  CMP r5, #0xF8
        JC lost

draw:   MOV r2, r5          ; address of the ball's row
        AND r2, #0xF8
        SHR r2, r2
        SHR r0, r4
        SHR r0, r0
        SHR r0, r0
        CALL flip
        AND r1, r3
        JZ hit
        ST r2, [oldat]
        ST r3, [oldbit]
        JMP frame

hit:    CMP r2, #paddle
        JC bat
        MOV r0, #0xF0       ; a brick: clear its half of the byte,
        AND r3, #0x0F       ; on this row and the ones next to it
        JNZ half
        MOV r0, #0x0F
half:   SUB r2, #4
        LD r1, [r2]
        AND r1, r0
        ST r1, [r2]
        ADD r2, #4
        LD r1, [r2]
        AND r1, r0
        ST r1, [r2]
        ADD r2, #4
        LD r1, [r2]
        AND r1, r0
        ST r1, [r2]
        MOV r0, #100
        SUB r0, r2
        ST r0, [port]
        MOV r0, #4
        ST r0, [hush]
        LD r0, [bricks]
        SUB r0, #1
        ST r0, [bricks]
        JZ wall
back:   LD r0, [dy]
        SUB r5, r0
        XOR r0, #255
        ADD r0, #1
        ST r0, [dy]
        JMP draw

bat:    LD r1, [r2]         ; put the paddle's pixel back
        XOR r1, r3
        ST r1, [r2]
        MOV r1, r6
        ADD r1, r1
        ADD r1, r1
        ADD r1, r1
        MOV r0, r4
        SUB r0, r1          ; how far along the paddle
        LD r1, [dice]
        ADD r1, r0
        LD r3, [beat]
        ADD r1, r3
        ST r1, [dice]
        SHR r1, r1
        SHR r1, r1
        SHR r1, r1
        MOV r3, r1          ; a little spin, so no two rallies are alike
        AND r3, #7
        ADD r0, r3
        SHR r0, r0
        SHR r0, r0
        SUB r0, #6
        ST r0, [dx]
        AND r1, #3
        ADD r1, #1
        ST r1, [aim]
        MOV r0, #28
        ST r0, [port]
        MOV r0, #3
        ST r0, [hush]
        LD r0, [pace]       ; always leave upwards, from just above the paddle
        ST r0, [dy]
        MOV r5, #0xEC
        LD r0, [human]
        SUB r0, #1
        JNC draw
        ST r0, [human]
        JMP draw

lost:   MOV r0, #12
        ST r0, [port]
        MOV r0, #20
        ST r0, [hush]
        LD r0, [lives]
        SHR r0, r0
        SHR r0, r0
        ST r0, [lives]
        JNZ serve
        JMP start

shift:  MOV r1, r7          ; flip the pixels at both ends of the paddle
        ST r1, [0x8F]
        MOV r2, #paddle
        MOV r0, r6
        CALL flip
        MOV r2, #paddle
        MOV r0, r6
        ADD r0, #6
        CALL flip
        LD r7, [0x8F]
        RET

flip:   MOV r3, #1          ; pixel r0 of row r2
        SHR r0, r0
        JNC two
        MOV r3, #2
two:    SHR r0, r0
        JNC four
        ADD r3, r3
        ADD r3, r3
four:   SHR r0, r0
        JNC done
        ADD r3, r3
        ADD r3, r3
        ADD r3, r3
        ADD r3, r3
done:   ADD r2, r0
        LD r1, [r2]
        XOR r1, r3
        ST r1, [r2]
        RET
`;
})(typeof window !== "undefined" ? window : globalThis);
