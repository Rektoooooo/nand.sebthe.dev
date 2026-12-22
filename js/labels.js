// Lettering: names engraved on the chip, the program listing, and marks round a picked gate.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const MONO = '"Martian Mono", ui-monospace, monospace', PIXEL = 'Handjet, ui-monospace, monospace';
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  class Labels {
    constructor(canvas, info, L, program) {
      this.c = canvas; this.g = canvas.getContext("2d");
      this.info = info; this.L = L; this.program = program;
    }

    /** Lettering that lies flat on the chip. size is in wiring tracks. */
    flat(cam, x, y, text, size, color, align, font, weight, z) {
      const p = cam.project(x, y, z), px = cam.project(x + size, y, z), py = cam.project(x, y + size, z);
      if (!p || !px || !py) return;
      const k = 1 / size, h = Math.hypot(py[0] - p[0], py[1] - p[1]);
      if (h < 5 || p[0] < -cam.w || p[0] > cam.w * 2 || p[1] < -h || p[1] > cam.hpx + h) return;
      const g = this.g, S = 40;                      // set at 40 px, then scale: keeps shapes true
      g.setTransform((px[0] - p[0]) * k * size / S, (px[1] - p[1]) * k * size / S, (py[0] - p[0]) * k * size / S, (py[1] - p[1]) * k * size / S, p[0], p[1]);
      g.font = `${weight || 500} ${S}px ${font || MONO}`; g.textAlign = align || "left"; g.fillStyle = color;
      g.fillText(text, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }

    /** An outline that lies flat on the chip. */
    box(cam, x, y, w, h, color, width) {
      const g = this.g, q = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => cam.project(a, b, 0));
      if (q.some((p) => !p)) return;
      g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
      g.lineWidth = width; g.strokeStyle = color; g.lineJoin = "round"; g.stroke();
    }

    /** The way a signal has come, bright enough to follow from any height. */
    trail(cam, { lines, done }, k, time) {
      const g = this.g; let head = null;
      g.lineJoin = g.lineCap = "round";
      for (const l of lines) {
        if (!l.length) continue;
        const path = new Path2D(); let pen = false;
        for (const [x, y] of l) { const p = cam.project(x, y, 2.6); if (!p) { pen = false; continue; } pen ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]); pen = true; head = p; }
        g.strokeStyle = "rgba(255,190,60,.20)"; g.lineWidth = 9 * k; g.stroke(path);
        g.strokeStyle = "rgba(255,214,120,.95)"; g.lineWidth = 2.2 * k; g.stroke(path);
      }
      if (!head) return;
      const R = (done ? 30 + 5 * Math.sin(time * 5) : 26) * k, glow = g.createRadialGradient(head[0], head[1], 0, head[0], head[1], R);
      glow.addColorStop(0, "rgba(255,255,245,1)"); glow.addColorStop(.16, "rgba(255,246,205,.95)"); glow.addColorStop(.36, "rgba(255,205,90,.42)"); glow.addColorStop(1, "rgba(255,180,40,0)");
      g.fillStyle = glow; g.beginPath(); g.arc(head[0], head[1], R, 0, 7); g.fill();
    }

    draw(cam, st) {
      const g = this.g, L = this.L, ppu = cam.ppu, k = cam.dpr || 1;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.c.width, this.c.height);
      const h = cam.h;
      if (h < 1.2) return;
      const quiet = 1 - .75 * (st.dim || 0);

      // the maker's print on the chip's case
      const ca = ease(34000, 24000, cam.e) * ease(2600, 5200, h);
      if (ca > .01) for (const [x, y, t, z] of [[-12.9, -.3, "NN-" + this.info.gates, 1040], [-12.9, 2.1, "ONE PART ONLY", 560], [12.9, -.3, "NAND", 1040], [12.9, 2.1, "2026", 560]]) this.flat(cam, L.W / 2 + x * 400, L.H / 2 + y * 400, t, z, `rgba(58,52,58,${.86 * ca})`, "center", PIXEL, 600, 384);
      if (st.trail) this.trail(cam, st.trail, k, st.time);
      if (h > 9000) return;

      // block names, engraved beside each block
      const a = ease(8000, 4500, h) * ease(60, 170, h) * quiet;
      if (a > .01) {
        const ink = `rgba(233,225,240,${.86 * a})`;
        for (const name in L.blocks) {
          const b = L.blocks[name], low = name === "program" || name === "picture";
          const text = NN.blockNames[name][0], small = b.w < 200;
          const size = low ? 40 : small ? 15 : 30;
          if (small && ppu * size < 6 * k) continue;
          this.flat(cam, name === "program" ? b.x + b.w * .72 : b.x - 14, low ? b.y + b.h + 22 + size : b.y - 26, text, size, ink, "left", PIXEL, 600);
        }
        const m = L.mark;
        const metal = `rgba(205,190,222,${.9 * a})`;
        this.flat(cam, m.x + m.w / 2, m.y + m.h * .53, "NOTHING BUT NAND", 118, metal, "center", PIXEL, 700);
        this.flat(cam, m.x + m.w / 2, m.y + m.h * .74, `${this.info.gates.toLocaleString("en-US")} GATES, ${(this.info.gates * 4).toLocaleString("en-US")} TRANSISTORS`, 37, metal, "center", PIXEL, 500);
      }

      // the program, one instruction beside each word line
      const la = ease(5, 9, ppu * 9 / k) * ease(26, 60, h) * quiet;
      if (la > .01) {
        const gone = st.sim.val, words = this.info.word, P = L.blocks.program;
        for (let i = 0; i < words.length; i++) {
          const w = words[i], on = !gone[w];
          this.flat(cam, L.gx[w] - 13, L.gy[w] + 9.4, this.program.lines[i], 8.4, on ? `rgba(255,214,110,${la})` : `rgba(236,206,214,${.72 * la})`, "right");
          const lab = this.program.labelAt[i];
          if (lab) this.flat(cam, P.x + 0 + L.gx[w] - P.x - 108, L.gy[w] - 1.5, lab + ":", 6, `rgba(255,190,150,${.8 * la})`, "left");
        }
      }

      // marks round a gate
      const mark = (gate, color, width) => this.box(cam, L.gx[gate] - .5, L.gy[gate] - .5, 11, 13, color, width * k);
      if (st.hover >= 0 && st.hover !== st.pick && ppu > 1.2 * k) mark(st.hover, "rgba(255,255,255,.7)", 1.5);
      if (st.pick >= 0) {
        const r = 1 / Math.max(1, ppu * 11 / (26 * k));
        if (r > .9) { const c = cam.project(L.gx[st.pick] + 5, L.gy[st.pick] + 6, 0); if (c) { g.beginPath(); g.arc(c[0], c[1], 15 * k, 0, 7); g.lineWidth = 2.5 * k; g.strokeStyle = "#ffd257"; g.stroke(); } }
        else mark(st.pick, "#ffd257", 2.5);
      }
      for (const b of st.sim.broken.keys()) {
        const c = cam.project(L.gx[b] + 5, L.gy[b] + 6, 0);
        if (c && ppu * 11 < 40 * k) { const R = (15 + 3 * Math.sin(st.time * 6)) * k; g.beginPath(); g.arc(c[0], c[1], R, 0, 7); g.lineWidth = 3 * k; g.strokeStyle = "#ff4a2e"; g.stroke(); }
      }

      // what is what inside the gate in the middle
      const ga = ease(11, 17, ppu / k) * ease(7, 13, h) * quiet;
      if (ga > .01 && st.near >= 0) {
        const n = st.near, x = L.gx[n], y = L.gy[n], nl = this.info.nl, inv = nl.a[n] === nl.b[n], ink = (o) => `rgba(255,255,255,${o * ga})`;
        this.flat(cam, x + .25, y + .66, "supply", .62, ink(.9), "left"); this.flat(cam, x + .25, y + 11.8, "ground", .62, ink(.75), "left");
        this.flat(cam, x + (inv ? 2.75 : 2.62), y + 1.55, inv ? "in" : "A", .62, ink(.95), "left"); if (!inv) this.flat(cam, x + 5.62, y + 1.55, "B", .62, ink(.95), "left");
        this.flat(cam, x + 5.1, y + 5.5, "output", .62, st.sim.val[n] ? `rgba(20,16,30,${.9 * ga})` : ink(.95), "left", MONO, 700);
      }

      // and inside one transistor
      const ta = ease(9, 6, h) * ease(1.6, 3, h) * quiet, c = st.channel;
      if (ta > .01 && c) {
        const i = c.i, x = L.gx[c.gate], y = L.gy[c.gate], top = i < 2, ink = `rgba(255,255,255,${.92 * ta})`;
        const side = (j) => (j === 1 ? [4.5, top ? 2.25 : 9.7] : [j ? 8.05 : 1.65, top ? 4.2 : 9.02]);
        const [a, b] = i % 2 ? [side(1), side(2)] : [side(0), side(1)];
        this.flat(cam, x + a[0], y + a[1], "one side", .15, ink, "center"); this.flat(cam, x + b[0], y + b[1], "other side", .15, ink, "center");
        this.flat(cam, x + (i % 2 ? 6 : 3), y + (top ? 1.6 : 8.5), "strip", .15, ink, "center");
      }
    }
  }
  NN.Labels = Labels;
})(typeof window !== "undefined" ? window : globalThis);
