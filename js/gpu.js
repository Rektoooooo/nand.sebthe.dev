// Small WebGL2 helpers.
(function (root) {
  const NN = (root.NN = root.NN || {});

  class GPU {
    constructor(canvas) {
      const gl = (this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" }));
      if (!gl) throw new Error("no-webgl2");
      this.hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
      gl.getExtension("OES_texture_float_linear");
      this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      this.empty = gl.createVertexArray();
    }

    program(vs, fs) {
      const gl = this.gl, p = gl.createProgram();
      const head = "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n";
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, head + src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        p.shaders = (p.shaders || []).concat(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = p.shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p);
        throw new Error("shader: " + log);
      }
      const u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const name = gl.getActiveUniform(p, i).name;
        u[name.replace("[0]", "")] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    }

    buffer(data, usage) {
      const gl = this.gl, b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
      return b;
    }

    /** attrs: [location, buffer, size, "f"|"i", stride, offset, divisor] */
    vao(attrs) {
      const gl = this.gl, v = gl.createVertexArray();
      gl.bindVertexArray(v);
      for (const a of attrs) this.attr(...a);
      gl.bindVertexArray(null);
      return v;
    }
    attr(loc, buf, size, kind, stride, offset, div) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      if (kind === "i") gl.vertexAttribIPointer(loc, size, gl.INT, stride, offset);
      else gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(loc, div || 0);
    }

    texture(w, h, opt) {
      const gl = this.gl, t = gl.createTexture(), o = Object.assign({ internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR, data: null }, opt);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, o.internal, w, h, 0, o.format, o.type, o.data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    picture(canvas) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const af = gl.getExtension("EXT_texture_filter_anisotropic");
      if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    }

    /** Offscreen targets: a multisampled scene, its resolved copy, and a chain of halves for the glow. */
    targets(w, h) {
      const gl = this.gl;
      if (this.tw === w && this.th === h) return;
      this.tw = w; this.th = h;
      const fmt = this.hdr ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : {};
      const drop = (o) => { if (!o) return; if (o.t) gl.deleteTexture(o.t); if (o.c) gl.deleteRenderbuffer(o.c); if (o.z) gl.deleteRenderbuffer(o.z); gl.deleteFramebuffer(o.f); };
      drop(this.scene); drop(this.flat); (this.chain || []).forEach(drop);
      const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), z = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, z);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.hdr) {
        gl.deleteFramebuffer(f); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(z);
        this.scene = this.flat = null; this.chain = []; this.hdr = false; this.tw = 0;
        return this.targets(w, h);
      }
      this.scene = { f, c, z };
      const flat = (w, h) => {
        const t = this.texture(w, h, fmt), f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { f, t, w, h };
      };
      this.flat = flat(w, h);
      this.chain = [];
      for (let i = 1; i <= 6; i++) this.chain.push(flat(Math.max(2, w >> i), Math.max(2, h >> i)));
    }
  }
  NN.GPU = GPU;
})(typeof window !== "undefined" ? window : globalThis);
