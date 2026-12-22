// Draws the chip: silicon, 13,000 gates, 66,000 wires, all lit by the running simulation.
(function (root) {
  const NN = (root.NN = root.NN || {});

  // Every net's live state travels to the GPU in one small texture:
  // red = its value, green = how busy it is, blue = how far its last change has travelled,
  // alpha = 255 picked out, 128 normal, 0 broken.
  const COMMON = `
uniform mat4 u_m; uniform vec2 u_t; uniform float u_ih; uniform float u_ppu; uniform float u_dim; uniform float u_time;
uniform sampler2D u_state;
vec3 rel(vec2 p, float z) { return vec3(p.x - u_t.x, u_t.y - p.y, z) * u_ih; }
vec4 net(int i) { return texelFetch(u_state, ivec2(i & 127, i >> 7), 0); }
float loud(vec4 s) { return s.a > .75 ? 1. : s.a < .25 ? 1. : 1. - .86 * u_dim; }
const vec3 HOT = vec3(1., .80, .30), RED = vec3(1., .16, .10);
`;

  const FILM_VS = COMMON + `
layout(location=0) in vec2 a_c; layout(location=1) in vec4 a_r; layout(location=2) in vec4 a_f;
uniform vec3 u_eye;
out vec2 v_p; out vec3 v_e; flat out vec4 v_r; flat out vec4 v_f;
void main() { vec2 p = a_r.xy + a_c * a_r.zw; v_p = a_c * a_r.zw; v_r = a_r; v_f = a_f; vec3 q = rel(p, 0.); v_e = u_eye - q; gl_Position = u_m * vec4(q, 1.); }`;
  const FILM_FS = COMMON + `
in vec2 v_p; in vec3 v_e; flat in vec4 v_r; flat in vec4 v_f; out vec4 o;
uniform float u_fade;
// Light bouncing inside a glassy film a few hundred nanometres thick: the colour of a bare chip.
vec3 film(float nm, float c) {
  float s = sqrt(1. - (1. - c * c) / 2.13);
  vec3 ph = 6.2832 * 2. * 1.46 * nm * s / vec3(640., 535., 455.);
  return .5 - .5 * cos(ph);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec3 e = normalize(v_e);
  vec2 q = v_p, r = v_r.zw;
  float edge = min(min(q.x, r.x - q.x), min(q.y, r.y - q.y));
  float wob = 6. * sin((v_r.x + q.x) * .0011 + 1.3) + 5. * sin((v_r.y + q.y) * .0017);
  vec3 f = film(v_f.x + wob, mix(1., clamp(e.z, 0., 1.), .55));
  float sheen = pow(clamp(dot(reflect(-e, vec3(0., 0., 1.)), normalize(vec3(-.35, .55, .75))), 0., 1.), 14.);
  vec3 c = mix(vec3(.050, .043, .075), f * vec3(.95, .80, .92), v_f.y) * (.50 + .16 * e.z) + sheen * .10 * (f + .3);
  if (v_f.z > .5) {
    // supply rails run round every block
    float px = 1. / u_ppu;
    float a = smoothstep(px, 0., abs(edge - 5.) - 2.4), b = smoothstep(px, 0., abs(edge - 11.) - 2.4);
    c = mix(c, vec3(.42, .37, .44) * (.75 + .5 * e.z), max(a, b) * .85);
  }
  if (v_f.z < .5) {
    // bare die: saw street and seal ring
    float px = 1. / u_ppu;
    c = mix(c, vec3(.36, .32, .38), smoothstep(px, 0., abs(edge - 22.) - 5.));
    c *= edge < 10. ? .55 : 1.;
  }
  c *= 1. - .5 * u_dim;
  o = vec4(c * (.97 + .06 * hash(floor(q * 2.))), 1.);
}`;

  const LAMP_VS = COMMON + `
layout(location=0) in vec2 a_c; layout(location=1) in vec4 a_r; layout(location=2) in vec4 a_col; layout(location=3) in int a_n;
flat out vec4 v_s; flat out vec4 v_c; out vec2 v_p; flat out vec2 v_r;
void main() { v_s = net(a_n); v_c = a_col; v_p = a_c * a_r.zw; v_r = a_r.zw; gl_Position = u_m * vec4(rel(a_r.xy + a_c * a_r.zw, 0.), 1.); }`;
  const LAMP_FS = COMMON + `
flat in vec4 v_s; flat in vec4 v_c; in vec2 v_p; flat in vec2 v_r; out vec4 o;
uniform float u_lamp;
void main() {
  vec2 d = abs(v_p - v_r * .5) - v_r * .5 + 3.;
  float a = clamp(.5 - (length(max(d, 0.)) - 2.4) * u_ppu, 0., 1.);
  float on = v_c.a < 0. ? 1. - v_s.r : v_s.r, k = abs(v_c.a);
  float g = on * k + v_s.g * .5 * k;
  o = vec4(v_c.rgb * g * a * u_lamp * loud(v_s), .75 * on * a * u_lamp);
}`;

  const CELL_VS = COMMON + `
layout(location=0) in vec2 a_c; layout(location=1) in vec2 a_p; layout(location=2) in ivec4 a_n;
out vec2 v_p; flat out vec4 v_y; flat out vec4 v_a; flat out vec4 v_b; flat out int v_k; flat out float v_id;
void main() {
  v_p = a_c * vec2(10., 12.); v_y = net(a_n.x); v_a = net(a_n.y); v_b = net(a_n.z); v_k = a_n.w; v_id = float(a_n.x);
  gl_Position = u_m * vec4(rel(a_p + v_p, 0.), 1.);
}`;
  const CELL_FS = COMMON + `
in vec2 v_p; flat in vec4 v_y; flat in vec4 v_a; flat in vec4 v_b; flat in int v_k; flat in float v_id; out vec4 o;
uniform float u_near;
float px;
float bx(vec2 p, vec2 a, vec2 b) { vec2 d = abs(p - (a + b) * .5) - (b - a) * .5 + .12; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .12; }
float cov(float d) { return clamp(.5 - d / px, 0., 1.); }
void lay(inout vec3 c, float d, vec3 col, float h) {
  c *= mix(1. - .5 * h, 1., smoothstep(0., .5 * h, d));                         // it shades what lies next to it
  float rim = smoothstep(-.20, -.02, d);
  c = mix(c, col * (1. + .30 * rim * h), cov(d));
}
float arrive(vec4 s) { return s.r > .5 ? s.b : 1. - s.b; }
void main() {
  vec2 p = v_p; px = max(length(dFdx(p)), length(dFdy(p)));
  // transistors answer when the signal reaches them
  float Y = v_y.b < 1. ? arrive(v_y) : v_y.r;
  float A = step(.5, v_a.b < 1. ? step(.85, v_a.b) * v_a.r + step(v_a.b, .85) * (1. - v_a.r) : v_a.r);
  float B = step(.5, v_b.b < 1. ? step(.85, v_b.b) * v_b.r + step(v_b.b, .85) * (1. - v_b.r) : v_b.r);
  float busy = v_y.g, ld = loud(v_y), broken = v_y.a < .25 ? 1. : 0.;

  // from far away: one soft tile
  float in0 = cov(bx(p, vec2(.4, .3), vec2(9.6, 11.7)));
  vec3 far = mix(vec3(.17, .14, .22), vec3(.52, .47, .56), v_y.r) + HOT * busy * busy * 1.1;
  float fa = in0 * mix(.42, .60, v_y.r);
  float near = smoothstep(1.3, 3.4, u_ppu);
  vec3 c = vec3(0.); float a = 0.;
  if (near > 0.) {
    c = mix(vec3(.105, .085, .135), vec3(.150, .105, .130), step(p.y, 6.2));     // n-well on top
    c *= .94 + .06 * sin(p.x * 1.7 + v_id) * sin(p.y * 1.3);
    float inv = v_k == 1 ? 1. : 0.;
    // diffusion: gold where holes carry the current, green where electrons do
    vec3 PD = vec3(.80, .55, .22), ND = vec3(.16, .60, .47);
    float dp = bx(p, vec2(.9, 1.7), vec2(9.1, 4.5)), dn = bx(p, vec2(.9, 8.7), vec2(9.1, 10.6));
    float vp = p.x < 3. ? 1. : p.x < 6. ? Y : 1.;
    float vn = p.x < 3. ? 0. : p.x < 6. ? (A > .5 ? 0. : B > .5 ? Y : .25) : Y;
    lay(c, dp, PD * mix(.34, 1.05, vp), .4);
    lay(c, dn, ND * mix(.34, 1.15, vn), .4);
    // polysilicon: the gates themselves
    float ga = min(bx(p, vec2(2.6, 1.1), vec2(3.4, 11.)), min(bx(p, vec2(1.35, 5.9), vec2(2.65, 7.1)), bx(p, vec2(2., 6.15), vec2(3., 6.85))));
    float gb = bx(p, vec2(5.6, 1.1), vec2(6.4, 11.));
    if (inv > .5) gb = min(gb, bx(p, vec2(3., 6.15), vec2(6., 6.85)));
    else gb = min(gb, min(bx(p, vec2(3.7, 6.9), vec2(4.9, 8.1)), bx(p, vec2(4.4, 7.15), vec2(6., 7.85))));
    vec3 PO = vec3(.86, .22, .26);
    lay(c, ga, PO * mix(.36, 1.1, A), .8);
    lay(c, gb, PO * mix(.36, 1.1, inv > .5 ? A : B), .8);
    if (inv > .5) B = A;
    // the four channels: lit while the transistor conducts
    vec4 on = vec4(1. - A, 1. - B, A, B);
    vec4 ch = vec4(bx(p, vec2(2.75, 1.9), vec2(3.25, 4.3)), bx(p, vec2(5.75, 1.9), vec2(6.25, 4.3)), bx(p, vec2(2.75, 8.9), vec2(3.25, 10.4)), bx(p, vec2(5.75, 8.9), vec2(6.25, 10.4)));
    for (int i = 0; i < 4; i++) c = mix(c, i < 2 ? vec3(1., .86, .56) : vec3(.62, 1., .86), cov(ch[i]) * on[i] * .85);
    // close up, the charge that gathers under the strip: a restless crowd
    if (u_ppu > 40.) {
      vec2 q = p * 11., id = floor(q); float s = 0.;
      for (int k = 0; k < 9; k++) { vec2 i = id + vec2(k % 3 - 1, k / 3 - 1); float n = fract(sin(dot(i, vec2(12.99, 78.23))) * 43758.5), m = fract(n * 57.3);
        vec2 r = q - i - .5 - .45 * vec2(sin(u_time * (1.5 + 2. * n) + m * 60.), cos(u_time * (1.3 + 2. * m) + n * 60.)); s += exp(-dot(r, r) * 34.); }
      float k = smoothstep(40., 110., u_ppu);
      for (int i = 0; i < 4; i++) { vec3 e = i < 2 ? vec3(1., .80, .42) : vec3(.42, 1., .80); c = mix(c, mix(c * .52, e * 1.5, min(1., s)), cov(ch[i]) * on[i] * k); }
    }
    // first metal: supply rails, and the output that joins both halves
    vec3 M = vec3(.45, .52, .70);
    float vdd = min(bx(p, vec2(-1., -1.), vec2(11., .85)), min(bx(p, vec2(1.2, 0.), vec2(2.1, 3.6)), bx(p, vec2(7.6, 0.), vec2(8.5, 3.6))));
    float gnd = min(bx(p, vec2(-1., 11.15), vec2(11., 13.)), bx(p, vec2(1.2, 9.2), vec2(2.1, 12.)));
    float yy = min(bx(p, vec2(4.1, 2.6), vec2(4.9, 5.7)), min(bx(p, vec2(4.1, 4.85), vec2(8.5, 5.7)), bx(p, vec2(7.6, 4.85), vec2(8.5, 10.2))));
    lay(c, vdd, M * 1.12, 1.); lay(c, gnd, M * .52, 1.);
    lay(c, yy, M * mix(.55, 1.45, Y) + HOT * busy * .25, 1.);
    lay(c, bx(p, vec2(1.45, 6.), vec2(2.55, 7.)), M * mix(.55, 1.45, A), 1.);
    if (inv < .5) lay(c, bx(p, vec2(3.5, 7.), vec2(4.5, 8.)), M * mix(.55, 1.45, B), 1.);
    // contacts
    vec2 k[7] = vec2[7](vec2(1.65, 3.1), vec2(8.05, 3.1), vec2(4.5, 3.1), vec2(1.65, 9.65), vec2(8.05, 9.65), vec2(2., 6.5), vec2(4., 7.5));
    float dk = 9.;
    for (int i = 0; i < 7; i++) if (i < 6 || inv < .5) dk = min(dk, bx(p, k[i] - .26, k[i] + .26));
    c = mix(c, vec3(.09, .08, .13), cov(dk) * .8);
    // charge rushing in or out of the output just after it flips
    if (v_y.b < 1.) c += (v_y.r > .5 ? HOT : vec3(.4, .7, 1.)) * (1. - v_y.b) * (cov(yy) * .9 + .12);
    a = 1.;
  }
  o = mix(vec4(far * fa, fa), vec4(c * a, a), near);
  o.rgb *= ld;
  if (broken > .5) { float ring = cov(abs(bx(p, vec2(.3, .3), vec2(9.7, 11.7))) - .25); o.rgb = mix(o.rgb, RED * (1.6 + .5 * sin(u_time * 7.)), max(ring, near < .5 ? .9 : .28)); o.a = 1.; }
}`;

  const WIRE_VS = COMMON + `
layout(location=0) in vec3 a_c; layout(location=1) in vec4 a_s; layout(location=2) in vec2 a_d; layout(location=3) in int a_n; layout(location=4) in vec3 a_nm;
uniform vec2 u_z; uniform float u_w; uniform sampler2D u_reach;
out float v_d; flat out float v_len; flat out vec4 v_s; out vec3 v_nm; flat out float v_cov; out float v_side;
void main() {
  vec2 a = a_s.xy, b = a_s.zw, t = b - a; float L = length(t); t = L > 0. ? t / L : vec2(1., 0.);
  vec2 n = vec2(-t.y, t.x);
  float w = max(u_w, 1.15 / u_ppu); v_cov = min(1., u_w / w);
  float e = u_w * .5;
  vec2 p = mix(a - t * e, b + t * e, a_c.x) + n * a_c.y * w * .5;
  v_d = mix(a_d.x, a_d.y, a_c.x); v_len = texelFetch(u_reach, ivec2(a_n & 127, a_n >> 7), 0).r;
  v_s = net(a_n); v_side = a_c.y;
  v_nm = vec3(t * a_nm.x + n * a_nm.y, a_nm.z); v_nm.y = -v_nm.y;
  gl_Position = u_m * vec4(rel(p, mix(u_z.x, u_z.y, a_c.z)), 1.);
}`;
  const WIRE_FS = COMMON + `
in float v_d; flat in float v_len; flat in vec4 v_s; in vec3 v_nm; flat in float v_cov; in float v_side; out vec4 o;
uniform vec3 u_lo; uniform vec3 u_hi; uniform float u_alpha; uniform float u_flat;
void main() {
  float s = v_s.r, head = 0.;
  if (v_s.b < 1.) {
    float f = v_s.b * (v_len + 2.);
    s = v_d < f ? v_s.r : 1. - v_s.r;
    head = exp(-abs(v_d - f) / (1.2 + .05 * v_len));
  }
  vec3 n = normalize(v_nm);
  float li = u_flat > .5 ? 1. : .55 + .45 * n.z + .35 * max(0., dot(n, normalize(vec3(-.6, .7, .2))));
  float busy = v_s.g;
  vec3 c = mix(u_lo, u_hi, s) * li + HOT * (busy * busy * 1.5 + head * 1.7) * (s > .5 ? 1. : .7);
  if (v_s.a > .75) c = mix(c, HOT * 1.5, .55) + HOT * head * 1.6;
  if (v_s.a < .25) c = mix(c, RED * 1.4, .7);
  float a = v_cov * u_alpha * (u_flat > .5 ? .55 + .45 * max(s, busy) : 1.);
  float ld = loud(v_s);
  o = vec4(c * ld * a, a * mix(.35, 1., ld));
}`;

  const VIA_VS = COMMON + `
layout(location=0) in vec3 a_c; layout(location=1) in vec2 a_p; layout(location=2) in int a_n; layout(location=4) in vec3 a_nm;
uniform vec2 u_z; flat out vec4 v_s; out vec3 v_nm; out vec2 v_q;
void main() { v_s = net(a_n); v_q = vec2(a_c.x * 2. - 1., a_c.y); v_nm = vec3(a_nm.x, -a_nm.y, a_nm.z);
  gl_Position = u_m * vec4(rel(a_p + v_q * .31, mix(u_z.x, u_z.y, a_c.z)), 1.); }`;
  const VIA_FS = COMMON + `
flat in vec4 v_s; in vec3 v_nm; in vec2 v_q; out vec4 o; uniform float u_alpha;
void main() {
  float hole = v_nm.z > .5 ? smoothstep(.62, .42, max(abs(v_q.x), abs(v_q.y))) : 0.;
  vec3 c = mix(vec3(.30, .30, .38), vec3(.93, .90, .98), v_s.r) * (.6 + .4 * v_nm.z) * (1. - .55 * hole) + HOT * v_s.g * v_s.g;
  if (v_s.a > .75) c = mix(c, HOT * 1.4, .6);
  o = vec4(c * loud(v_s), 1.) * u_alpha;
}`;

  // unit box without its floor: along 0..1, across -1..1, up 0..1, then the normal
  const BOX = (() => {
    const v = [], q = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) v.push(...p, ...n); };
    q([0, -1, 1], [1, -1, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]);
    q([0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1], [0, 1, 0]);
    q([0, -1, 0], [1, -1, 0], [1, -1, 1], [0, -1, 1], [0, -1, 0]);
    q([1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1], [1, 0, 0]);
    q([0, -1, 0], [0, 1, 0], [0, 1, 1], [0, -1, 1], [-1, 0, 0]);
    return new Float32Array(v);
  })();

  const STRIPE = [[1, .33, .20], [1, .60, .16], [.96, .86, .30], [.42, .86, .52]];
  /** The film stuck on the screen glass: tint of a picture row. */
  NN.tint = (y) => (y >= 3 && y < 15 ? STRIPE[Math.floor((y - 3) / 3)] : [.72, .93, 1]);

  class ChipView {
    constructor(gpu, info, L) {
      const gl = (this.gl = gpu.gl);
      this.gpu = gpu; this.info = info; this.L = L;
      const nl = info.nl, n = (this.n = nl.a.length);
      this.rows = Math.ceil(n / 128);
      this.state = new Uint8Array(128 * this.rows * 4);
      this.heat = new Float32Array(n);
      this.emph = new Uint8Array(n).fill(128);
      this.tex = gpu.texture(128, this.rows, { filter: gl.NEAREST });
      const reach = new Float32Array(128 * this.rows);
      reach.set(L.reach);
      this.reachTex = gpu.texture(128, this.rows, { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, filter: gl.NEAREST, data: reach });

      const quad = gpu.buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
      // silicon and block floors
      const M = L.margin, films = [-M, -M * .8, L.W + 2 * M, L.H + M * 1.6, 246, .50, 0, 0];
      const thick = { counter: 324, control: 350, flags: 366, registers: 258, arithmetic: 377, result: 334, clock: 316, outside: 356, scratch: 230, program: 346, picture: 211 };
      for (const k in L.blocks) { const b = L.blocks[k]; films.push(b.x - 16, b.y - 16, b.w + 32, b.h + 30, thick[k], .60, 1, 0); }
      films.push(L.mark.x - 16, L.mark.y - 2, L.mark.w + 32, L.mark.h + 16, 398, .5, 1, 0);
      this.nFilm = films.length / 8;
      const fb = gpu.buffer(new Float32Array(films));
      this.film = gpu.program(FILM_VS, FILM_FS);
      this.filmV = gpu.vao([[0, quad, 2, "f", 0, 0], [1, fb, 4, "f", 32, 0, 1], [2, fb, 4, "f", 32, 16, 1]]);

      // lamps: stored bits and program words, readable from far away
      const lr = [], ln = [];
      const lamp = (x, y, w, h, net, c, k) => { lr.push(x, y, w, h, c[0], c[1], c[2], k); ln.push(net); };
      const P = L.blocks.picture;
      info.screen.forEach((bits, a) => bits.forEach((q, b) => {
        const y = a >> 2, r = P.extra + y * 2, y0 = P.y + P.rowY[r], y1 = P.y + (P.rowY[r + 2] || P.h);
        lamp(L.gx[q] - 2 * 10 + 1, y0, 38, y1 - y0 - 2, q, NN.tint(y), 1.15);
      }));
      const bitLamp = (block, bits, w, hrows) => { const B = L.blocks[block]; for (const word of bits) for (const q of word) { const r = Math.round(B.row.get(q)), y1 = B.rowY[r + hrows] === undefined ? B.h : B.rowY[r + hrows]; lamp(L.gx[q] - 19, B.y + B.rowY[r], w, y1 - B.rowY[r] - 2, q, [.95, .92, 1.], .55); } };
      bitLamp("registers", info.regs, 46, 2);
      bitLamp("scratch", info.work, 38, 2);
      const R = info.rom, G = L.blocks.program;
      info.word.forEach((q, i) => lamp(L.gx[q] - 8, L.gy[q] - 1, 33 * 10 + 10, 15, q, [1, .84, .42], -.8));
      this.nLamp = ln.length;
      const lb = gpu.buffer(new Float32Array(lr)), li = gpu.buffer(new Int32Array(ln));
      this.lamp = gpu.program(LAMP_VS, LAMP_FS);
      this.lampV = gpu.vao([[0, quad, 2, "f", 0, 0], [1, lb, 4, "f", 32, 0, 1], [2, lb, 4, "f", 32, 16, 1], [3, li, 1, "i", 0, 0, 1]]);

      // gates
      const N = n - nl.nPins, cp = new Float32Array(N * 2), cn = new Int32Array(N * 4);
      for (let i = 0; i < N; i++) { const g = i + nl.nPins; cp[i * 2] = L.gx[g]; cp[i * 2 + 1] = L.gy[g]; cn.set([g, nl.a[g], nl.b[g], nl.a[g] === nl.b[g] ? 1 : 0], i * 4); }
      this.nCell = N;
      this.cell = gpu.program(CELL_VS, CELL_FS);
      this.cellV = gpu.vao([[0, quad, 2, "f", 0, 0], [1, gpu.buffer(cp), 2, "f", 0, 0, 1], [2, gpu.buffer(cn), 4, "i", 0, 0, 1]]);

      // wires, sorted by layer and then into tiles so that only visible ones are drawn
      const S = 260, tiles = [];
      const sortInto = (count, layerOf, boxOf) => {
        const m = new Map();
        for (let i = 0; i < count; i++) {
          const [x0, y0, x1, y1] = boxOf(i), big = Math.max(x1 - x0, y1 - y0) > S * 1.5;
          const k = layerOf(i) + ":" + (big ? "all" : Math.floor((x0 + x1) / 2 / S) + "," + Math.floor((y0 + y1) / 2 / S));
          if (!m.has(k)) m.set(k, { layer: layerOf(i), list: [], x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
          const t = m.get(k);
          t.list.push(i); t.x0 = Math.min(t.x0, x0); t.y0 = Math.min(t.y0, y0); t.x1 = Math.max(t.x1, x1); t.y1 = Math.max(t.y1, y1);
        }
        const out = [...m.values()].sort((p, q) => p.layer - q.layer), order = [];
        for (const t of out) { t.at = order.length; t.count = t.list.length; for (const i of t.list) order.push(i); t.list = null; }
        return { tiles: out, order };
      };
      const s = L.seg, W = L.segNet.length;
      const ws = sortInto(W, (i) => L.segLayer[i], (i) => [Math.min(s[i * 6], s[i * 6 + 2]), Math.min(s[i * 6 + 1], s[i * 6 + 3]), Math.max(s[i * 6], s[i * 6 + 2]), Math.max(s[i * 6 + 1], s[i * 6 + 3])]);
      const wf = new Float32Array(W * 6), wn = new Int32Array(W);
      ws.order.forEach((i, k) => { wf.set(s.subarray(i * 6, i * 6 + 6), k * 6); wn[k] = L.segNet[i]; });
      const vs = sortInto(L.viaNet.length, () => 0, (i) => [L.via[i * 2], L.via[i * 2 + 1], L.via[i * 2], L.via[i * 2 + 1]]);
      const vf = new Float32Array(vs.order.length * 2), vn = new Int32Array(vs.order.length);
      vs.order.forEach((i, k) => { vf[k * 2] = L.via[i * 2]; vf[k * 2 + 1] = L.via[i * 2 + 1]; vn[k] = L.viaNet[i]; });
      const box = gpu.buffer(BOX);
      this.wire = gpu.program(WIRE_VS, WIRE_FS); this.via = gpu.program(VIA_VS, VIA_FS);
      this.wb = [gpu.buffer(wf), gpu.buffer(wn)]; this.vb = [gpu.buffer(vf), gpu.buffer(vn)];
      this.wTiles = ws.tiles; this.vTiles = vs.tiles;
      this.wireV = gpu.vao([[0, box, 3, "f", 24, 0], [4, box, 3, "f", 24, 12]]);
      this.viaV = gpu.vao([[0, box, 3, "f", 24, 0], [4, box, 3, "f", 24, 12]]);
    }

    /** Copy the simulation into the texture. now = simulated time in gate delays, with a fraction. */
    feed(sim, now, slow, dt) {
      const { state, heat, emph, n, gl } = this, { val, act, when } = sim;
      const fade = Math.exp(-dt * 7), gain = slow ? 0 : Math.min(1, .30);
      for (let i = 0, k = 0; i < n; i++, k += 4) {
        const a = act[i];
        let h = heat[i] * fade;
        if (a) { h = slow ? Math.max(h, .9) : Math.max(h, Math.min(1, gain + a * .012)); act[i] = 0; }
        heat[i] = h;
        state[k] = val[i] ? 255 : 0;
        state[k + 1] = h * 255;
        const p = slow ? now - when[i] : 1;
        state[k + 2] = p >= 1 ? 255 : p <= 0 ? 0 : p * 254;
        state[k + 3] = emph[i];
      }
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, this.rows, gl.RGBA, gl.UNSIGNED_BYTE, state);
    }

    use(prog, cam) {
      const gl = this.gl, u = prog.u;
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(u.u_m, false, cam.m);
      gl.uniform2f(u.u_t, cam.x, cam.y);
      gl.uniform1f(u.u_ih, 1 / cam.h);
      if (u.u_ppu) gl.uniform1f(u.u_ppu, cam.ppu);
      if (u.u_dim) gl.uniform1f(u.u_dim, this.dim || 0);
      if (u.u_time) gl.uniform1f(u.u_time, this.time || 0);
      if (u.u_state) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.u_state, 0); }
      return u;
    }

    draw(cam) {
      const gl = this.gl, gpu = this.gpu, ppu = cam.ppu;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);

      let u = this.use(this.film, cam);
      const { o } = cam.ray(cam.w / 2, cam.hpx / 2);
      gl.uniform3fv(u.u_eye, o);
      gl.bindVertexArray(this.filmV);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nFilm);

      const lampA = Math.min(1, Math.max(.10, 1.25 - ppu / 3.2));
      u = this.use(this.lamp, cam);
      gl.uniform1f(u.u_lamp, lampA);
      gl.bindVertexArray(this.lampV);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nLamp);

      this.use(this.cell, cam);
      gl.bindVertexArray(this.cellV);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nCell);

      // The metal thins out as you dive through it.
      const peel = Math.min(1, Math.max(0, (cam.h - 7) / 22));
      if (peel <= 0) return;
      const solid = ppu > 2.2, view = this.view(cam);
      if (solid) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); }
      const wires = (layer, z, lo, hi, alpha) => {
        u = this.use(this.wire, cam);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.reachTex); gl.uniform1i(u.u_reach, 1);
        gl.uniform2f(u.u_z, z[0], z[1]); gl.uniform1f(u.u_w, .42);
        gl.uniform3fv(u.u_lo, lo); gl.uniform3fv(u.u_hi, hi); gl.uniform1f(u.u_alpha, alpha); gl.uniform1f(u.u_flat, solid ? 0 : 1);
        gl.bindVertexArray(this.wireV);
        for (const t of this.wTiles) {
          if (t.layer !== layer || !this.seen(t, view)) continue;
          gpu.attr(1, this.wb[0], 4, "f", 24, t.at * 24, 1); gpu.attr(2, this.wb[0], 2, "f", 24, t.at * 24 + 16, 1); gpu.attr(3, this.wb[1], 1, "i", 0, t.at * 4, 1);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, solid && cam.pitch + Math.abs(cam.yaw) > .02 ? 30 : 6, t.count);
        }
      };
      wires(0, [.9, 1.5], [.20, .25, .36], [.66, .76, .98], peel);
      if (solid) {
        u = this.use(this.via, cam);
        gl.uniform2f(u.u_z, 1.5, 2.3); gl.uniform1f(u.u_alpha, peel);
        gl.bindVertexArray(this.viaV);
        for (const t of this.vTiles) if (this.seen(t, view)) {
          gpu.attr(1, this.vb[0], 2, "f", 0, t.at * 8, 1); gpu.attr(2, this.vb[1], 1, "i", 0, t.at * 4, 1);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, t.count);
        }
      }
      wires(1, [2.3, 3.0], [.34, .22, .37], [.95, .74, .96], peel * (ppu > 2.2 ? .96 : 1));
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    }

    /** Chip rectangle that could be on screen. */
    view(cam) {
      const c = [[0, 0], [cam.w, 0], [0, cam.hpx], [cam.w, cam.hpx]].map(([x, y]) => cam.pick(x, y, 0));
      if (c.some((p) => !p)) return null;
      const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), pad = 12 + cam.h * .03;
      return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
    }
    seen(t, v) { return !v || (t.x1 >= v[0] && t.x0 <= v[2] && t.y1 >= v[1] && t.y0 <= v[3]); }
  }
  NN.ChipView = ChipView;
})(typeof window !== "undefined" ? window : globalThis);
