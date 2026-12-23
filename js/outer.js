// Everything larger than the chip (console, circuit board, package) and everything smaller
// (electrons, the silicon crystal). Sizes here are in millimetres unless a comment says so.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const MM = 400;                                   // wiring tracks per millimetre

  // ---- a tiny mesh builder ---------------------------------------------------------------
  class Mesh {
    constructor() { this.v = []; }
    tri(a, b, c, n, col, g) { for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], g); }
    quad(a, b, c, d, n, col, g) { this.tri(a, b, c, n, col, g); this.tri(a, c, d, n, col, g); }
    /** x right, y down, z up */
    box(x, y, z, w, d, h, col, g = .2) {
      const X = x - w / 2, Y = y - d / 2, X1 = x + w / 2, Y1 = y + d / 2, Z = z, Z1 = z + h;
      this.quad([X, Y, Z1], [X1, Y, Z1], [X1, Y1, Z1], [X, Y1, Z1], [0, 0, 1], col, g);
      this.quad([X, Y1, Z], [X1, Y1, Z], [X1, Y1, Z1], [X, Y1, Z1], [0, 1, 0], col, g);
      this.quad([X, Y, Z], [X1, Y, Z], [X1, Y, Z1], [X, Y, Z1], [0, -1, 0], col, g);
      this.quad([X1, Y, Z], [X1, Y1, Z], [X1, Y1, Z1], [X1, Y, Z1], [1, 0, 0], col, g);
      this.quad([X, Y, Z], [X, Y1, Z], [X, Y1, Z1], [X, Y, Z1], [-1, 0, 0], col, g);
    }
    can(x, y, z, r, h, col, g = .5, top = col, bevel = .25) {
      const N = 40, ring = (a, R) => [x + Math.cos(a) * R, y + Math.sin(a) * R];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, m = (a + b) / 2, n = [Math.cos(m), Math.sin(m), 0];
        const [ax, ay] = ring(a, r), [bx, by] = ring(b, r), [cx, cy] = ring(a, r - bevel), [dx, dy] = ring(b, r - bevel);
        this.quad([ax, ay, z], [bx, by, z], [bx, by, z + h - bevel], [ax, ay, z + h - bevel], n, col, g);
        this.quad([ax, ay, z + h - bevel], [bx, by, z + h - bevel], [dx, dy, z + h], [cx, cy, z + h], [n[0] * .7, n[1] * .7, .7], col, g);
        this.tri([cx, cy, z + h], [dx, dy, z + h], [x, y, z + h], [0, 0, 1], top, g);
      }
    }
    /** round rod lying along x (or y) */
    rod(x, y, z, len, r, col, g = .3, alongY = false) {
      const N = 14;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, m = (a + b) / 2;
        const p = (t, a) => (alongY ? [x + Math.cos(a) * r, y + t * len / 2, z + Math.sin(a) * r] : [x + t * len / 2, y + Math.cos(a) * r, z + Math.sin(a) * r]);
        this.quad(p(-1, a), p(1, a), p(1, b), p(-1, b), alongY ? [Math.cos(m), 0, Math.sin(m)] : [0, Math.cos(m), Math.sin(m)], col, g);
      }
    }
    /** a wire that rises from a and lands on b */
    arc(a, b, lift, r, col, g = .9) {
      const S = 14, N = 6, at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + lift * 4 * t * (1 - t) * (1.25 - .5 * t)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), sx = -(b[1] - a[1]) / l, sy = (b[0] - a[0]) / l;
      for (let i = 0; i < S; i++) {
        const p = at(i / S), q = at((i + 1) / S);
        const f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], fl = Math.hypot(...f), ux = -f[2] * (b[0] - a[0]) / l / fl, uy = -f[2] * (b[1] - a[1]) / l / fl, uz = Math.hypot(f[0], f[1]) / fl;
        for (let k = 0; k < N; k++) {
          const A = (k / N) * 6.2832, B = ((k + 1) / N) * 6.2832, M = (A + B) / 2;
          const n = (w) => [sx * Math.cos(w) + ux * Math.sin(w), sy * Math.cos(w) + uy * Math.sin(w), uz * Math.sin(w)];
          const o = (P, w) => { const m = n(w); return [P[0] + m[0] * r, P[1] + m[1] * r, P[2] + m[2] * r]; };
          this.quad(o(p, A), o(q, A), o(q, B), o(p, B), n(M), col, g);
        }
      }
    }
    get count() { return this.v.length / 10; }
  }

  const MESH_VS = `
layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n; layout(location=2) in vec4 a_c;
uniform mat4 u_m; uniform vec3 u_o; uniform float u_s; out vec3 v_n; out vec4 v_c; out vec3 v_q;
void main() { v_q = u_o + vec3(a_p.x, -a_p.y, a_p.z) * u_s; v_n = vec3(a_n.x, -a_n.y, a_n.z); v_c = a_c; gl_Position = u_m * vec4(v_q, 1.); }`;
  const LIGHT = `
const vec3 L1 = vec3(-.46, .55, .70);
vec3 room(vec3 d) {                                   // a soft lamp up on the left, a warm table below
  float box = smoothstep(.55, .95, dot(d, normalize(L1)));
  return vec3(.10, .10, .12) + vec3(1.05, 1.02, .97) * box * .9 + vec3(.32, .24, .06) * smoothstep(.2, -.7, d.z);
}`;
  const MESH_FS = LIGHT + `
in vec3 v_n; in vec4 v_c; in vec3 v_q; out vec4 o; uniform vec3 u_eye;
void main() {
  vec3 n = normalize(v_n), e = normalize(u_eye - v_q); if (dot(n, e) < 0.) n = -n;
  float d = max(0., dot(n, normalize(L1)));
  vec3 r = reflect(-e, n);
  float fr = .06 + .94 * pow(1. - max(0., dot(n, e)), 5.);
  float metal = step(.6, v_c.a);
  vec3 c = metal > .5 ? v_c.rgb * v_c.rgb * (.16 + .42 * d) + v_c.rgb * room(r) * .78 * v_c.a : v_c.rgb * (.30 + .80 * d) + fr * room(r) * v_c.a;
  o = vec4(min(c, .96 + max(vec3(0.), c - .96) * .22), 1.);      // bright metal, not a lamp
}`;

  const BOARD_VS = `
layout(location=0) in vec2 a_c; uniform mat4 u_m; uniform vec3 u_o; uniform float u_s; uniform vec4 u_r; uniform float u_z; out vec2 v_u; out vec3 v_q;
void main() { v_u = a_c; vec2 p = u_r.xy + a_c * u_r.zw; v_q = u_o + vec3(p.x, -p.y, u_z) * u_s; gl_Position = u_m * vec4(v_q, 1.); }`;
  const BOARD_FS = LIGHT + `
in vec2 v_u; in vec3 v_q; out vec4 o; uniform sampler2D u_tex; uniform vec3 u_eye; uniform float u_gloss;
void main() {
  vec4 t = texture(u_tex, v_u); vec3 e = normalize(u_eye - v_q), r = reflect(-e, vec3(0., 0., 1.));
  o = vec4(t.rgb * 1.02 + room(r) * u_gloss * t.a * (.05 + pow(1. - e.z, 4.)), t.a);
}`;

  // ---- the console, as one solid described by distances -------------------------------------
  const SHELL_FS = LIGHT + `
in vec2 v_u; out vec4 o;
uniform vec3 u_ro; uniform mat3 u_back; uniform vec4 u_lens; uniform float u_iris; uniform vec2 u_press; uniform float u_px;
uniform sampler2D u_screen; uniform sampler2D u_decal; uniform float u_power;
float rr(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float slab(float d, float z, float h, float r) { vec2 w = vec2(d + r, abs(z) - h + r); return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - r; }
float body(vec3 p) { return slab(rr(p.xy, vec2(76., 43.), 17.), p.z - 2., 8., 2.8); }
vec2 map(vec3 p) {
  float b = body(p);
  float d = max(b, -(b + 2.3));                                                    // hollow
  d = max(d, -slab(rr(p.xy, vec2(30., 30.), 4.5), p.z - 10., .9, .3));             // the glass sits in a recess
  vec2 q = vec2(abs(p.x) - 53.5, p.y);
  float well = length(q);
  d = max(d, -max(well - 11.6, 8.6 - p.z));
  d += .28 * smoothstep(.30, .0, abs(p.z - 1.)) * smoothstep(-1.5, 0., b);          // seam between the two halves
  vec2 s = p.xy - vec2(53.5, -27.); s = vec2(s.x * .866 - s.y * .5, s.x * .5 + s.y * .866);
  s.y = s.y - 2.6 * clamp(floor(s.y / 2.6 + .5), -2., 2.);
  d = max(d, -max(length(vec2(max(abs(s.x) - 6.5, 0.), s.y)) - .62, 8.2 - p.z));   // speaker slots
  vec2 r = vec2(d, 1.);
  float pr = p.x < 0. ? u_press.x : u_press.y;
  float zc = 11.7 - pr * 1.5;
  float bt = slab(well - 10.7, p.z - (zc - 3.), 3., 1.3);
  bt = max(bt, -(length(vec3(q, p.z - zc - 24.)) - 24.6));                         // a dish for the thumb
  if (bt < r.x) r = vec2(bt, 2.);
  float cut = u_iris - length(p.xy);
  r.x = max(r.x, cut);
  return r;
}
vec3 norm(vec3 p) { vec2 e = vec2(.02, -.02); return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x); }
vec3 film(float row) { return FILM; }
void main() {
  vec3 rd = normalize(u_back * vec3((v_u.x - u_lens.z) * u_lens.x, (v_u.y - u_lens.w) * u_lens.y, -1.)), ro = u_ro;
  vec3 a = (vec3(-77.5, -44.5, -6.5) - ro) / rd, b = (vec3(77.5, 44.5, 13.) - ro) / rd, lo = min(a, b), hi = max(a, b);
  float t = max(max(lo.x, lo.y), max(lo.z, 0.)), te = min(hi.x, min(hi.y, hi.z)), m = 0.;
  if (t < te) for (int i = 0; i < 70; i++) { vec2 h = map(ro + rd * t); if (h.x < .012) { m = h.y; break; } t += h.x * .95; if (t > te) break; }
  vec3 L = normalize(L1);
  if (m == 0.) {
    float tg = (-6. - ro.z) / rd.z; vec3 g = ro + rd * tg;
    if (length(g.xy) < u_iris && rr(g.xy, vec2(74., 41.), 15.) < 0.) discard;
    float s1 = rr(g.xy - vec2(5.5, -6.5), vec2(74., 41.), 17.), s0 = rr(g.xy, vec2(76., 43.), 17.);
    float sh = smoothstep(-3., 17., s1), ao = smoothstep(-2., 9., s0);
    float in_ = smoothstep(0., .16, 1. - abs(v_u.y));      // the page's own yellow at the very top and bottom: a phone goes on with it behind its bars
    vec3 c = vec3(.995, .755, .09) * (1. - .00035 * length(g.xy - vec2(-50., 40.)) * in_);
    c = mix(c * vec3(.60, .47, .30), c, sh) ; c *= mix(.55, 1., ao);
    o = vec4(c, 1.); return;
  }
  vec3 p = ro + rd * t, n = norm(p), e = -rd, r = reflect(rd, n);
  float sh = 1., st = .25; for (int i = 0; i < 14; i++) { float h = map(p + n * .05 + L * st).x; sh = min(sh, 7. * h / st); st += clamp(h, .25, 1.6); if (sh < .01 || st > 14.) break; }
  sh = clamp(sh, 0., 1.);
  float ao = clamp(.35 + .65 * (map(p + n * 1.1).x / 1.1), 0., 1.) * clamp(.4 + .6 * (map(p + n * .35).x / .35), 0., 1.);
  float d = max(0., dot(n, L)) * sh, fr = .04 + .96 * pow(1. - max(0., dot(n, e)), 5.);
  vec3 bounce = vec3(1., .76, .10) * .30 * clamp(.5 - n.z * .5 + .12, 0., 1.);
  float sq = rr(p.xy, vec2(30., 30.), 4.5);
  bool sect = u_iris > 0. && abs(length(p.xy) - u_iris) < .06;
  if (m == 1. && sq < -.25 && p.z < 9.4 && n.z > .9 && !sect) {
    // the glass: thirty-two rows of thirty-two, behind strips of tinted film
    vec2 uv = p.xy / 50.; uv.y = -uv.y; uv += .5;
    vec3 c = vec3(.018, .018, .026);
    if (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) {
      vec2 g = uv * 32., f = abs(fract(g) - .5); vec2 cell = floor(g);
      float px = u_px * 32. / 50., v = texelFetch(u_screen, ivec2(cell), 0).r * u_power;
      float q = length(max(f - .30, 0.)) - .12, cov = clamp(.5 - q / px, 0., 1.);
      vec3 tint = film(cell.y);
      c += tint * .022;
      c += tint * cov * (.020 + v * 1.30);
      c += tint * v * .10 * exp(-max(q, 0.) * 3.);
    }
    vec3 rf = room(reflect(rd, vec3(0., 0., 1.)));
    c += rf * (.035 + .5 * pow(1. - e.z, 5.));
    c *= mix(.55, 1., smoothstep(-.2, -2., sq));
    o = vec4(c, 1.); return;
  }
  vec3 alb; float gl;
  if (m == 2.) { alb = vec3(.93, .21, .10); gl = .35; }
  else { alb = vec3(.955, .945, .92); gl = .16; }
  if (sect) { alb = vec3(.93, .90, .80); gl = .02; }
  if (n.z > .5 && !sect) {
    vec2 uv = vec2(p.x / 160. + .5, .5 - p.y / 90.); vec4 dc = texture(u_decal, uv);
    alb = alb * (1. - dc.a) + dc.rgb;
  }
  vec3 c = alb * (vec3(.46, .45, .47) * ao + vec3(.66, .63, .58) * d + bounce * ao) + room(r) * fr * ao * (gl * 3.) + pow(max(0., dot(r, L)), 60.) * gl * sh;
  o = vec4(min(c, .94 + max(vec3(0.), c - .94) * .3), 1.);
}`;
  const FULL_VS = `out vec2 v_u; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; v_u = p * 2. - 1.; gl_Position = vec4(v_u, 0., 1.); }`;

  // ---- down among the atoms (nanometres) ------------------------------------------------------
  const ATOM_FS = `
in vec2 v_u; out vec4 o;
uniform vec3 u_ro; uniform mat3 u_back; uniform vec4 u_lens; uniform vec2 u_cell; uniform vec2 u_grid; uniform float u_h; uniform float u_on; uniform float u_time; uniform float u_a; uniform float u_hp; uniform float u_hole;
const float A = .5431;                                // edge of a silicon cell
vec3 near4(vec3 p) {                                  // nearest point of a face-centred lattice: whole numbers with an even sum
  p *= 2.; vec3 r = round(p), e = p - r, a = abs(e), s = vec3(e.x < 0. ? -1. : 1., e.y < 0. ? -1. : 1., e.z < 0. ? -1. : 1.);
  if (mod(r.x + r.y + r.z, 2.) > .5) r += a.x >= max(a.y, a.z) ? vec3(s.x, 0., 0.) : a.y >= a.z ? vec3(0., s.y, 0.) : vec3(0., 0., s.z);
  return r * .5;
}
float arm(vec3 p) {                                   // the nearest of an atom's four bonds
  vec4 d = vec4(p.x + p.y + p.z, p.x - p.y - p.z, p.y - p.x - p.z, p.z - p.x - p.y) * .25; float m = max(max(d.x, d.y), max(d.z, d.w));
  vec3 k = (m == d.x ? vec3(1.) : m == d.y ? vec3(1., -1., -1.) : m == d.z ? vec3(-1., 1., -1.) : vec3(-1., -1., 1.)) * .25;
  return length(p - k * clamp(m / .1875, 0., 1.));
}
float bond;
float map(vec3 p) {
  vec3 a = p - near4(p), b = p - .25 - near4(p - .25);
  float s = min(length(a), length(b)) - .098, c = min(arm(a), arm(-b)) - .030;
  bond = c < s ? 1. : 0.;
  return max(min(s, c), p.z - .13);                    // the crystal ends at its surface
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 rd = normalize(u_back * vec3((v_u.x - u_lens.z) * u_lens.x, (v_u.y - u_lens.w) * u_lens.y, -1.)), ro = u_ro;
  float cells = u_h / A, vis = smoothstep(95., 26., cells);
  // electrons: about one every four nanometres when the transistor is fully on
  vec3 tint = mix(vec3(.30, 1., .80), vec3(1., .58, .20), u_hole);
  float tp = (.30 - ro.z) / rd.z; vec2 g = (ro + rd * tp).xy, org = u_grid * 4.;
  vec2 gg = g / 4. + u_grid; gg.x -= u_time * mix(.22, .11, u_hole);
  vec2 spot[10]; float lit[10];
  for (int k = 0; k < 9; k++) {
    vec2 id = floor(gg) + vec2(k % 3 - 1, k / 3 - 1); float h0 = hash(id), h1 = hash(id + 7.7);
    vec2 j = .5 + .40 * vec2(sin(u_time * (.8 + h0) + h1 * 40.), cos(u_time * (.9 + h1) + h0 * 40.));
    spot[k] = g + (id + j - gg) * 4.; lit[k] = smoothstep(.0, .08, .12 + .85 * u_on - h0);
  }
  // and one that keeps to the middle of the view, so that there is always somebody to watch
  spot[9] = u_h * vec2(.40 * sin(u_time * .43) + .10 * sin(u_time * 1.7), .22 * cos(u_time * .61) + .08 * sin(u_time * 2.3)); lit[9] = u_on * smoothstep(12., 5., u_h);
  vec3 deep = vec3(.010, .040, .052), c = mix(vec3(.10, .34, .29), deep, smoothstep(900., 45., u_h));
  if (vis > 0.) {
    vec3 q = ro / A; q.xy += u_cell; float t = max(0., (.13 - q.z) / rd.z), tm = t + 4.5 + cells * .5, hit = 0.;
    for (int i = 0; i < 80; i++) { float h = map(q + rd * t); if (h < .002 * (1. + t * .05)) { hit = 1.; break; } t += h; if (t > tm) break; }
    vec3 k = deep;
    if (hit > .5) {
      vec3 p = q + rd * t, w = ro + rd * t * A; map(p); float bd = bond; vec2 e = vec2(.004, -.004);
      vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
      float d = max(0., dot(n, normalize(vec3(-.5, .55, .75)))), rim = pow(1. - max(0., dot(n, -rd)), 3.);
      float z = clamp(-p.z / 3.2, 0., 1.);
      vec3 col = bd > .5 ? vec3(.20, .40, .46) : mix(vec3(.66, .80, .90), vec3(.16, .42, .50), z);
      k = col * (.16 + .92 * d) + rim * vec3(.35, .70, .75) * .35 * (1. - z);
      if (bd < .5) k += pow(max(0., dot(reflect(rd, n), normalize(vec3(-.5, .55, .75)))), 50.) * .6 * (1. - z);
      for (int i = 0; i < 10; i++) { vec3 l = vec3(spot[i], .30) - w; float r2 = dot(l, l); k += col * tint * lit[i] * (.15 + max(0., dot(n, normalize(l)))) * .42 / (.10 + r2 * 1.6); }
      k = mix(k, deep, clamp(1. - exp(-pow(max(0., -p.z) / 2.6, 1.4)), 0., 1.));
    }
    c = mix(c, k, vis);
  }
  float R = max(.075, 1.5 * u_hp), many = smoothstep(1800., 250., u_h), core = 0., glow = 0.;
  for (int i = 0; i < 10; i++) { float d = length(spot[i] - g); core += lit[i] * exp(-d * d / (R * R)); glow += lit[i] * (exp(-d / (R * 2.4)) * .55 + exp(-d / (R * 9.)) * .10); }
  // from far away their lights run into each other: keep the sum level, or the picture burns out to white
  float sum = 4. * R * R / .38, level = 1. / sqrt(1. + sum * sum);
  c = c * (1. - .6 * min(1., core) * level) + (mix(vec3(1.), tint, mix(1., .25, level)) * core * 2.2 + tint * glow) * mix(.35, 1., many) * level;
  o = vec4(c * u_a, u_a);
}`;

  const BOARD = { w: 140, h: 78, z: -3.1 };

  function paintBoard() {
    const S = 22, c = document.createElement("canvas"); c.width = BOARD.w * S; c.height = BOARD.h * S;
    const g = c.getContext("2d");
    g.scale(S, S); g.translate(BOARD.w / 2, BOARD.h / 2);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    rr(-BOARD.w / 2, -BOARD.h / 2, BOARD.w, BOARD.h, 13); g.fillStyle = "#0a3440"; g.fill(); g.save(); g.clip();
    // copper pour, seen through the lacquer as slightly lighter hatching
    g.strokeStyle = "rgba(40,110,120,.20)"; g.lineWidth = .16;
    for (let i = -120; i < 120; i += 1.1) { g.beginPath(); g.moveTo(i, -40); g.lineTo(i + 80, 40); g.stroke(); g.beginPath(); g.moveTo(i, 40); g.lineTo(i + 80, -40); g.stroke(); }
    const GOLD = "#d9b25c", PCOL = "#1f6b74", path = (pts, w = .42, col = PCOL) => {
      g.lineJoin = "round"; g.lineCap = "round";
      for (const [ww, cc] of [[w + .5, "#0a3440"], [w, col]]) { g.lineWidth = ww; g.strokeStyle = cc; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
    };
    const via = (x, y) => { g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, .52, 0, 7); g.fill(); g.fillStyle = "#06161b"; g.beginPath(); g.arc(x, y, .24, 0, 7); g.fill(); };
    const pinX = (i) => -16.51 + i * 2.54;
    // buttons to the chip's left and right inputs
    path([[-54, 9], [-54, 14], [-45, 23], [-25, 23], [-15.4, 13.4], [pinX(1), 12.3], [pinX(1), 9]]);
    path([[54, 9], [54, 12], [43, 23.6], [6, 23.6], [-6, 11.6], [pinX(4), 11], [pinX(4), 9]]);
    path([[-54, -9], [-54, -12], [-61, -19], [-61, -30]], .8); path([[54, -9], [54, -14], [61, -21], [61, -32], [-40, -32]], .8);
    // crystal to the clock input, sound outputs to the speaker
    path([[-32, -12], [-32, -8.5], [-26, -2.5], [-22, -2.5], [-22, 11], [-19, 14], [pinX(0) - .2, 11.6], [pinX(0), 9]]);
    path([[-37, -12], [-37, -3], [-42, 2], [-42, 9]]);
    for (let i = 0; i < 8; i++) path([[pinX(6 + i), 9], [pinX(6 + i), 11.4 + (7 - i) * .85], [pinX(6 + i) + (i ? 2 : 2), 13.4 + (7 - i) * .85], [40, 13.4 + (7 - i) * .85], [44, 17.4 + (7 - i) * .85 * .6], [48.5, 19 + (7 - i) * .9]], .32);
    // the ribbon to the screen
    for (let i = 0; i < 14; i++) { const x = -13 + i * 2; path([[x * .9, -23], [x * .9, -18.6 + Math.abs(i - 6.5) * .35], [pinX(i), -14.2 + Math.abs(i - 6.5) * .35], [pinX(i), -9]], .32); }
    path([[40, -12], [30, -12], [25, -7], [19, -7]], .8); path([[34, -26], [34, -20], [24, -14]], .8);
    for (const [x, y] of [[-45, 23], [43, 23.6], [-61, -30], [61, -32], [-40, -32], [-42, 9], [24, -14], [-22, 5], [30, -12], [34, -26], [-48, 30], [20, 30], [8, 30], [-20, 30]]) via(x, y);
    // button contacts: two gold combs that a rubber dome presses together
    for (const bx of [-54, 54]) {
      g.fillStyle = "#0b2a33"; g.beginPath(); g.arc(bx, 0, 10.4, 0, 7); g.fill();
      g.save(); g.beginPath(); g.arc(bx, 0, 9.4, 0, 7); g.clip();
      for (let i = -7; i <= 7; i++) { g.fillStyle = i & 1 ? "#e0bd6c" : "#c79a43"; const o = i & 1 ? 1.6 : -1.6; rr(bx + i * 1.35 - .42, -9 + o, .84, 18, .4); g.fill(); }
      g.fillStyle = "#e0bd6c"; g.fillRect(bx - 10, -9.6, 20, 1.5); g.fillStyle = "#c79a43"; g.fillRect(bx - 10, 8.1, 20, 1.5);
      g.restore();
    }
    // pads under the parts
    g.fillStyle = GOLD;
    for (let i = 0; i < 14; i++) for (const y of [-9, 9]) { rr(pinX(i) - .75, y - 1.1, 1.5, 2.2, .5); g.fill(); }
    for (const [x, y] of [[-37, -12], [-32, -12], [-46, 20], [-46, 25], [-34, 20], [-34, 25]]) { g.beginPath(); g.arc(x, y, .9, 0, 7); g.fill(); }
    // silkscreen
    g.strokeStyle = g.fillStyle = "#dfe9e4"; g.lineWidth = .22;
    rr(-19.4, -7, 38.8, 14, 1); g.stroke(); g.beginPath(); g.arc(-19.4, 0, 1.6, -Math.PI / 2, Math.PI / 2); g.stroke();
    for (const bx of [-54, 54]) { g.beginPath(); g.arc(bx, 0, 11.6, 0, 7); g.stroke(); }
    g.beginPath(); g.arc(54, 27, 9.4, 0, 7); g.stroke();
    const txt = (s, x, y, z, a = "center") => { g.font = `600 ${z}px "Martian Mono", ui-monospace, monospace`; g.textAlign = a; g.fillText(s, x, y); };
    txt("LEFT", -54, 15.6, 1.5); txt("RIGHT", 54, -13.4, 1.5); txt("U1", -21, -8, 1.5, "right"); txt("X1", -34.5, -21.2, 1.4); txt("SPEAKER", 54, 15.8, 1.3);
    txt("SCREEN", 0, -31.4, 1.5); txt("NOTHING BUT NAND", -14, 33.6, 2.1); txt("BOARD REV. A", 18, 33.6, 1.5);
    // mounting holes
    for (const [x, y] of [[-63, 33], [63, -33]]) { g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); g.fillStyle = "#031015"; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); }
    g.restore();
    return c;
  }

  function paintDecal() {
    const S = 16, c = document.createElement("canvas"); c.width = 160 * S; c.height = 90 * S;
    const g = c.getContext("2d"); g.scale(S, S); g.translate(80, 45);
    g.lineWidth = .5; g.strokeStyle = "#e8432a"; g.beginPath(); g.roundRect(-33.4, -33.4, 66.8, 66.8, 7); g.stroke();
    g.fillStyle = "#1b1a1c"; g.textAlign = "center";
    const cols = ["#ff5433", "#ff9a29", "#f0cf3f", "#54c97c"];
    g.font = `800 7.6px Handjet, ui-monospace, monospace`; g.textAlign = "left"; g.fillText("NAND", -66.5, -26);
    cols.forEach((k, i) => { g.fillStyle = k; g.fillRect(-66.2 + i * 4.3, -23.4, 3.5, 1.5); });
    g.fillStyle = "#1b1a1c"; g.font = `500 2.7px "Schibsted Grotesk", sans-serif`; g.textAlign = "center";
    g.fillText("Left", -53.5, 17.2); g.fillText("Right", 53.5, 17.2);
    g.fillStyle = "rgba(255,240,225,.92)";
    for (const [x, s] of [[-53.5, -1], [53.5, 1]]) { g.beginPath(); g.moveTo(x + s * 3.4, 0); g.lineTo(x - s * 2.2, -3.3); g.lineTo(x - s * 2.2, 3.3); g.closePath(); g.lineJoin = "round"; g.fill(); }
    return c;
  }

  function buildMeshes(L) {
    const board = new Mesh(), wires = new Mesh();
    const CER = [.80, .77, .74], GOLD = [.95, .72, .32], TIN = [.80, .81, .84], z0 = BOARD.z;
    // package: a ceramic frame round a gold cavity
    const PW = 37, PH = 14.6, CX = 11.4, CY = 8.6, top = .95, floor = -.42;
    board.box(0, 0, z0 + .5, PW, PH, floor - z0 - .55, CER, .05);
    board.box(0, 0, floor - .05, CX, CY, .05, [.93, .70, .33], .55);
    const zc = floor - .05, hh = top - zc;
    board.box(-(PW + CX) / 4, 0, zc, (PW - CX) / 2, PH, hh, CER, .05); board.box((PW + CX) / 4, 0, zc, (PW - CX) / 2, PH, hh, CER, .05);
    board.box(0, -(PH + CY) / 4, zc, CX, (PH - CY) / 2, hh, CER, .05); board.box(0, (PH + CY) / 4, zc, CX, (PH - CY) / 2, hh, CER, .05);
    // gold seal ring
    const SR = [.97, .76, .36];
    for (const s of [-1, 1]) { board.box(0, s * (CY / 2 + .75), top, CX + 2.4, .8, .05, SR, .7); board.box(s * (CX / 2 + .75), 0, top, .8, CY + 2.3, .05, SR, .7); }
    // legs
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) {
      const x = -16.51 + i * 2.54;
      board.box(x, s * (PH / 2 + .15), z0 + 1.3, 1.25, .3, .9, TIN, .7);
      board.box(x, s * (PH / 2 + .75), z0 + 1.9, 1.25, 1.4, .28, TIN, .7);
      board.box(x, s * (PH / 2 + 1.5), z0 + .05, .55, .3, 2.1, TIN, .7);
    }
    // the die itself
    const dw = (L.W + 2 * L.margin) / MM, dh = (L.H + 1.6 * L.margin) / MM;
    board.box(0, 0, floor, dw, dh, -floor - .003, [.23, .22, .27], .3);
    // parts
    board.box(-34.5, -15.2, z0, 10.4, 4.2, 3.2, [.78, .79, .82], .8); board.can(-39.7, -15.2, z0, 2.1, 3.2, [.78, .79, .82], .8); board.can(-29.3, -15.2, z0, 2.1, 3.2, [.78, .79, .82], .8);
    board.can(34, -18, z0, 4.2, 9.2, [.10, .13, .22], .35, [.72, .73, .76], .5); board.can(43.5, -20.5, z0, 3.1, 8, [.10, .13, .22], .35, [.72, .73, .76], .4);
    board.can(54, 27, z0, 8.8, 3, [.13, .13, .15], .4, [.18, .18, .21], .6); board.can(54, 27, z0 + 3, 4, .5, [.24, .24, .28], .5); board.can(54, 27, z0 + 3.4, 1.3, .3, [.5, .5, .55], .7);
    board.can(-52, -26, z0, 9.4, 3, [.80, .80, .82], .85, [.84, .84, .86], .5); board.box(-52, -26, z0 + 3, 4, 19.6, .35, [.83, .80, .70], .8);
    const band = [[.75, .16, .10], [.93, .55, .10], [.45, .22, .10], [.85, .68, .25]];
    [[-40, 20], [-40, 25], [24, 28.5], [-6, 29.4]].forEach(([x, y], k) => {
      board.rod(x, y, z0 + 1.3, 12, .28, TIN, .7); board.rod(x, y, z0 + 1.3, 6, 1.12, [.86, .76, .57], .15);
      band.forEach((b, i) => board.rod(x - 2 + i * 1.15 + (i === 3 ? .5 : 0), y, z0 + 1.3, .55, 1.17, band[(i + k) % 3 === i ? i : (i + k) % 4], .15));
    });
    for (const [x, y] of [[-24, -18], [-24, -13.5], [26, 3], [26, -3]]) { board.box(x, y, z0, 3.2, 1.7, 1.2, [.72, .55, .36], .15); board.box(x - 1.45, y, z0, .5, 1.75, 1.24, TIN, .7); board.box(x + 1.45, y, z0, .5, 1.75, 1.24, TIN, .7); }
    board.box(0, -25.4, z0, 30, 4.2, 2.6, [.90, .87, .78], .12); board.box(0, -25.4, z0 + 2.6, 27, 1.2, .2, [.25, .23, .22], .1);
    // lead fingers inside the package, and gold wires from the chip's pads to them
    const fz = .30, step = .30, X = CX / 2, Y = CY / 2;
    for (const s of [-1, 1]) { wires.box(s * (X - .32), 0, floor, .64, CY, fz - floor, CER, .05); wires.box(0, s * (Y - .32), floor, CX, .64, fz - floor, CER, .05); }
    const padGold = [1, .80, .42];
    const at = (px, py) => [(px - L.W / 2) / MM, (py - L.H / 2) / MM];
    const signal = L.pads.map((p) => [...at(p.x, p.y), p]);
    const power = [];
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) power.push([(i - 3) * 1.12, s * (dh / 2 - .15), null]);
    for (const [x, y, p] of [...signal, ...power]) {
      wires.box(x, y, 0, .115, .115, .006, padGold, .8);
      const side = p ? Math.sign(x) : 0;
      const b = p ? [side * (X - .34), y * 1.35, fz + .03] : [x * 1.12, Math.sign(y) * (Y - .34), fz + .03];
      if (p) wires.box(b[0], b[1], fz, .56, .13, .03, padGold, .8); else wires.box(b[0], b[1], fz, .17, .56, .03, padGold, .8);
      wires.arc([x, y, .01], b, .42, .017, [1, .78, .38]);
    }
    return { board, wires };
  }

  class Outer {
    constructor(gpu, L) {
      const gl = (this.gl = gpu.gl);
      this.gpu = gpu; this.L = L;
      this.meshP = gpu.program(MESH_VS, MESH_FS); this.boardP = gpu.program(BOARD_VS, BOARD_FS);
      this.shellP = gpu.program(FULL_VS, SHELL_FS.replace("FILM", NN.game.film)); this.atomP = gpu.program(FULL_VS, ATOM_FS);
      const m = buildMeshes(L);
      const up = (x) => { const b = gpu.buffer(new Float32Array(x.v)); return { n: x.count, v: gpu.vao([[0, b, 3, "f", 40, 0], [1, b, 3, "f", 40, 12], [2, b, 4, "f", 40, 24]]) }; };
      this.board = up(m.board); this.wires = up(m.wires);
      this.quad = gpu.vao([[0, gpu.buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])), 2, "f", 0, 0]]);
      this.screen = gpu.texture(32, 32, { internal: gl.R8, format: gl.RED, filter: gl.NEAREST });
      this.pix = new Uint8Array(1024);
      this.paint();
      this.press = [0, 0];
    }
    paint() { const gl = this.gl; if (this.boardT) { gl.deleteTexture(this.boardT); gl.deleteTexture(this.decalT); } this.boardT = this.gpu.picture(paintBoard()); this.decalT = this.gpu.picture(paintDecal()); }

    feed(glow) {
      const gl = this.gl;
      for (let i = 0; i < 1024; i++) this.pix[i] = Math.min(255, Math.pow(glow[i], .75) * 255);
      gl.bindTexture(gl.TEXTURE_2D, this.screen);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 32, gl.RED, gl.UNSIGNED_BYTE, this.pix);
    }

    place(p, cam) {
      const gl = this.gl, u = p.u, s = MM / cam.h;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(u.u_m, false, cam.m);
      gl.uniform3f(u.u_o, (this.L.W / 2 - cam.x) / cam.h, (cam.y - this.L.H / 2) / cam.h, 0); gl.uniform1f(u.u_s, s);
      gl.uniform3fv(u.u_eye, cam.ray(cam.w / 2, cam.hpx / 2).o);
      return u;
    }
    mesh(m, cam) { const gl = this.gl; this.place(this.meshP, cam); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); }

    drawBoard(cam) {
      const gl = this.gl;
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      const u = this.place(this.boardP, cam);
      gl.uniform4f(u.u_r, -BOARD.w / 2, -BOARD.h / 2, BOARD.w, BOARD.h); gl.uniform1f(u.u_z, BOARD.z); gl.uniform1f(u.u_gloss, .9);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.boardT); gl.uniform1i(u.u_tex, 0);
      gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.mesh(this.board, cam);
    }
    drawWires(cam) { this.mesh(this.wires, cam); }

    lens(u, cam) {
      const gl = this.gl, r = cam.r, T = NN.Camera.TAN;
      gl.uniformMatrix3fv(u.u_back, false, [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]]);
      gl.uniform4f(u.u_lens, T * cam.w / cam.hpx, T, cam.shiftX, cam.shiftY);
    }

    /** iris: radius of the round opening that lets you through the front, in mm */
    drawShell(cam, iris, power) {
      const gl = this.gl, u = this.shellP.u, k = cam.h / MM, o = cam.ray(cam.w / 2, cam.hpx / 2).o;
      gl.useProgram(this.shellP.p);
      this.lens(u, cam);
      gl.uniform3f(u.u_ro, o[0] * k + (cam.x - this.L.W / 2) / MM, o[1] * k - (cam.y - this.L.H / 2) / MM, o[2] * k);
      gl.uniform1f(u.u_iris, iris); gl.uniform2f(u.u_press, this.press[0], this.press[1]); gl.uniform1f(u.u_px, k / cam.hpx); gl.uniform1f(u.u_power, power);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.screen); gl.uniform1i(u.u_screen, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.decalT); gl.uniform1i(u.u_decal, 1);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.bindVertexArray(this.gpu.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** on: how strongly the transistor under the camera conducts */
    drawAtoms(cam, alpha, on, time) {
      const gl = this.gl, u = this.atomP.u, nm = cam.h * 2500, o = cam.ray(cam.w / 2, cam.hpx / 2).o, A = .5431;
      const wrap = (v, m) => v - Math.floor(v / m) * m;
      gl.useProgram(this.atomP.p);
      this.lens(u, cam);
      gl.uniform3f(u.u_ro, o[0] * nm, o[1] * nm, o[2] * nm);
      gl.uniform2f(u.u_cell, wrap(cam.x * 2500 / A, 1), -wrap(cam.y * 2500 / A, 1));
      gl.uniform2f(u.u_grid, wrap(cam.x * 625, 512), -wrap(cam.y * 625, 512));
      gl.uniform1f(u.u_h, nm); gl.uniform1f(u.u_on, on); gl.uniform1f(u.u_hole, this.holes ? 1 : 0); gl.uniform1f(u.u_time, time % 1000); gl.uniform1f(u.u_a, alpha); gl.uniform1f(u.u_hp, nm / cam.hpx);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.gpu.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  NN.Outer = Outer; NN.MM = MM; NN.FULL_VS = FULL_VS;
})(typeof window !== "undefined" ? window : globalThis);
