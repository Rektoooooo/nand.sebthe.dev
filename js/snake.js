// Snake, for the same processor. There is no room to remember where a long snake has been: the
// scratch memory is sixteen bytes. So the picture remembers it. Each square of the board is one
// pixel, with a gap to the next, and the gap is filled in where the snake went across. To take
// a piece off the tail, look for the one filled gap next to it: that is the way to go.
//
//   r4  across, in pixels      r5  address of the row      r6  way: 0 right, 1 down, 2 left, 3 up
(function (root) {
  const NN = (root.NN = root.NN || {});
  NN.snakeSource = `
headx = 0x80
heady = 0x81
way = 0x82
tailx = 0x83
taily = 0x84
grow = 0x85       ; pieces still to come out
food = 0x86       ; where it is, counted along the loop (see below)
eaten = 0x87
clock = 0x88      ; frames until the next step
beat = 0x89       ; frame counter; bit 2 is the tick we are waiting for
held = 0x8A       ; buttons, as they were a frame ago
human = 0x8B      ; steps until the chip takes over again
hush = 0x8C       ; frames until the beep stops
here = 0x8D
limit = 0x8E
back = 0x8F
port = 0xC0       ; read: buttons and tick. write: sound

start:  MOV r0, #0
        ST r0, [port]
        ST r0, [human]
        ST r0, [eaten]
        ST r0, [hush]
        MOV r2, #127
wipe:   ST r0, [r2]
        SUB r2, #1
        JC wipe
        MOV r4, #8          ; a snake of one piece, with three more to come
        MOV r5, #64
        ST r4, [headx]
        ST r5, [heady]
        ST r4, [tailx]
        ST r5, [taily]
        ST r0, [way]
        CALL look
        ST r3, [r2]
        MOV r0, #3
        ST r0, [grow]
        ST r0, [clock]

roll:   LD r0, [food]       ; times five, plus something odd: comes past every square
        MOV r1, r0
        ADD r1, r1
        ADD r1, r1
        ADD r0, r1
        LD r1, [beat]
        OR r1, #1
        ADD r0, r1
        ST r0, [food]
        CALL fold
        MOV r4, r0
        AND r4, #15
        ADD r4, r4
        AND r0, #0xF0
        SHR r5, r0
        CALL look
        JNZ roll            ; the snake is lying there
        CALL ring
        LD r4, [headx]
        LD r5, [heady]
        LD r6, [way]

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
        LD r1, [held]
        ST r0, [held]
        XOR r1, #3
        AND r1, r0          ; pressed just now
        JZ nokey
        MOV r0, #64         ; someone is playing
        ST r0, [human]
        SHR r1, r1
        JC left
        ADD r6, #2
left:   SUB r6, #1
        AND r6, #3
        JMP step            ; and go there at once

nokey:  LD r0, [clock]
        SUB r0, #1
        ST r0, [clock]
        JNZ frame

step:   ST r4, [headx]
        ST r5, [heady]
        ST r6, [way]
        LD r0, [eaten]      ; faster as it gets longer
        SHR r0, r0
        SHR r0, r0
        SHR r0, r0
        MOV r1, #8
        SUB r1, r0
        ST r1, [clock]

        LD r0, [grow]       ; while it grows, the tail stays
        SUB r0, #1
        JNC rub
        ST r0, [grow]
        JMP think
rub:    LD r4, [tailx]
        LD r5, [taily]
        CALL look
        XOR r1, r3
        ST r1, [r2]
        MOV r6, #3
find:   LD r4, [tailx]
        LD r5, [taily]
        CALL go
        JNZ found
        SUB r6, #1
        JC find
found:  XOR r1, r3
        ST r1, [r2]
        CALL go
        ST r4, [tailx]
        ST r5, [taily]

think:  LD r0, [human]
        SUB r0, #1
        JNC auto
        ST r0, [human]
        JMP move

auto:   MOV r0, #3          ; nobody is playing. Thinking takes time, so do not wait as long
        ST r0, [clock]
        LD r4, [tailx]      ; There is a loop through all 256 squares, to and fro, one row after
        LD r5, [taily]      ; the other. Following it is always safe, and so is cutting a corner,
        CALL along          ; as long as that does not jump past the tail or past the food
        ST r0, [here]
        LD r4, [headx]
        LD r5, [heady]
        CALL along
        LD r2, [here]
        ST r0, [here]
        SUB r2, r0
        SUB r2, #20         ; how far to the tail, less some room to grow
        JC room
        MOV r2, #0
room:   ADD r2, #1
        LD r1, [food]
        SUB r1, r0
        CMP r1, r2
        JC most
        MOV r2, r1
most:   ST r2, [limit]
        MOV r0, #0          ; try all four ways for the longest jump that is allowed
        ST r0, [back]
        MOV r6, #3
try:    LD r4, [headx]
        LD r5, [heady]
        CALL go
        CALL go
        CALL along
        LD r1, [here]
        SUB r0, r1
        LD r1, [limit]
        CMP r1, r0
        JNC worse
        LD r1, [back]
        CMP r1, r0
        JC worse
        ST r0, [back]
        ST r6, [way]
worse:  SUB r6, #1
        JC try

move:   LD r4, [headx]
        LD r5, [heady]
        LD r6, [way]
        CALL go
        XOR r1, r3
        ST r1, [r2]
        CALL go
        JNZ dead            ; something is there, and it can only be the snake
        XOR r1, r3
        ST r1, [r2]
        CALL along
        LD r1, [food]
        CMP r0, r1
        JNZ frame

        ST r4, [headx]      ; eaten
        ST r5, [heady]
        CALL ring
        LD r0, [grow]
        ADD r0, #4
        ST r0, [grow]
        MOV r0, #4
        ST r0, [hush]
        LD r0, [eaten]
        ADD r0, #1
        ST r0, [eaten]
        CMP r0, #60
        JZ dead             ; the board is full
        ADD r0, #50
        ST r0, [port]
        JMP roll

dead:   MOV r0, #12
        ST r0, [port]
        MOV r3, #8
crumb:  MOV r2, #127
fade:   LD r1, [r2]
        SHR r1, r1
        ST r1, [r2]
        SUB r2, #1
        JC fade
        SUB r3, #1
        JNZ crumb
        JMP start

ring:   ST r7, [back]       ; flip the four dots around a square
        MOV r6, #0
        CALL go
        MOV r6, #1
turn:   CALL go
        XOR r1, r3
        ST r1, [r2]
        ADD r6, #1
        AND r6, #3
        CALL go
        CMP r6, #1
        JNZ turn
        LD r7, [back]
        RET

go:     SHR r0, r6          ; one pixel on, round the edge if need be
        JC upright
        ADD r4, #1
        SUB r4, r6
        AND r4, #31
        JMP look
upright: ADD r5, #4
        MOV r0, r0
        JZ down
        SUB r5, #8
down:   AND r5, #124
look:   MOV r2, r5          ; r2 address, r3 bit, r1 byte. Not zero: the pixel is lit
        MOV r3, #1
        SHR r0, r4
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
        MOV r0, r1
        AND r0, r3
        RET

along:  SHR r1, r4          ; the square's place along the loop
        MOV r0, r5
        ADD r0, r0
        ADD r0, r1
fold:   MOV r1, r0          ; every other row runs the other way
        AND r1, #16
        JZ flat
        XOR r0, #15
flat:   RET
`;
})(typeof window !== "undefined" ? window : globalThis);
