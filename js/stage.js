// Puts one frame together: picks what is worth drawing at this depth, then adds the glow.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const MM = 400, ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const DOWN_FS = `in vec2 v_u; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_d; uniform float u_first;
void main() { vec2 p = v_u * .5 + .5; vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) { vec3 s = texture(u_tex, p + u_d * vec2(i & 1, i >> 1) * 2. - u_d).rgb; if (u_first > .5) { float m = max(s.r, max(s.g, s.b)); s *= smoothstep(1., 1.5, m); s = min(s, vec3(3.)); } c += s; }
  o = vec4(c * .25, 1.); }`;
  const UP_FS = `in vec2 v_u; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_d;
void main() { vec2 p = v_u * .5 + .5; vec3 c = texture(u_tex, p).rgb * 4.;
  for (int i = 0; i < 4; i++) { vec2 k = vec2(i & 1, i >> 1) * 2. - 1.; c += texture(u_tex, p + u_d * k).rgb * 1. + texture(u_tex, p + u_d * (i < 2 ? vec2(k.x * 1.4, 0.) : vec2(0., (float(i) - 2.5) * 2.8))).rgb * 2.; }
  o = vec4(c / 16., 1.); }`;
  const OUT_FS = `in vec2 v_u; out vec4 o; uniform sampler2D u_tex; uniform sampler2D u_glow; uniform float u_k; uniform float u_vig;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec2 p = v_u * .5 + .5; vec3 c = texture(u_tex, p).rgb + texture(u_glow, p).rgb * u_k;
  c = mix(c, 1. - exp(-(c - .9) * 10.) * .1, step(.9, c));
  c *= 1. - u_vig * .38 * dot(v_u, v_u) * .5;
  o = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255. * 1.5, 1.); }`;

  class Stage {
    constructor(canvas, info, L) {
      this.canvas = canvas;
      this.gpu = new NN.GPU(canvas);
      this.chip = new NN.ChipView(this.gpu, info, L);
      this.outer = new NN.Outer(this.gpu, L);
      this.down = this.gpu.program(NN.FULL_VS, DOWN_FS); this.up = this.gpu.program(NN.FULL_VS, UP_FS); this.out = this.gpu.program(NN.FULL_VS, OUT_FS);
      this.power = 1; this.on = 1;
      this.info = info; this.L = L;
    }

    /** The round opening in the front: closed from afar, wider than the view when you get close. */
    static iris(h) { return 78 * ease(106, 64, h / MM); }

    pass(prog, tex, target, w, h, set) {
      const gl = this.gpu.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h);
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u.u_tex, 0);
      set(prog.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    draw(cam, time) {
      const gl = this.gpu.gl, g = this.gpu, w = this.canvas.width, h = this.canvas.height, mm = cam.e / MM;
      g.targets(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, g.scene.f); gl.viewport(0, 0, w, h);
      gl.depthMask(true); gl.clearColor(.045, .035, .07, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const iris = Stage.iris(cam.e), outside = mm > 58, chip = this.chip;
      chip.time = time;
      if (mm > 2.2 && iris > 0) this.outer.drawBoard(cam);
      if (iris > 0 && cam.h > .12) chip.draw(cam);
      if (mm > .5 && iris > 0) this.outer.drawWires(cam);
      if (outside) this.outer.drawShell(cam, iris, this.power);
      const atoms = ease(1.5, .42, cam.h);
      if (atoms > 0) this.outer.drawAtoms(cam, atoms, this.on, time);

      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, g.scene.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.flat.f);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindVertexArray(g.empty);
      let from = g.flat;
      g.chain.forEach((c, i) => { const f = from; this.pass(this.down, f.t, c.f, c.w, c.h, (u) => { gl.uniform2f(u.u_d, .5 / f.w, .5 / f.h); gl.uniform1f(u.u_first, i ? 0 : 1); }); from = c; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = g.chain.length - 1; i > 0; i--) { const a = g.chain[i], b = g.chain[i - 1]; this.pass(this.up, a.t, b.f, b.w, b.h, (u) => gl.uniform2f(u.u_d, 1 / a.w, 1 / a.h)); }
      gl.disable(gl.BLEND);
      this.pass(this.out, g.flat.t, null, w, h, (u) => {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g.chain[0].t); gl.uniform1i(u.u_glow, 1);
        gl.uniform1f(u.u_k, outside ? .30 : .34); gl.uniform1f(u.u_vig, 1 - ease(50, 90, mm));
      });
    }
  }
  Stage.ease = ease;
  NN.Stage = Stage;
})(typeof window !== "undefined" ? window : globalThis);
