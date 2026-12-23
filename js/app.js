// The page itself: input, time, the words on screen, and the three things to try.
(function () {
  const NN = window.NN, MM = NN.MM || 400, $ = (id) => document.getElementById(id);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), num = (n) => Math.round(n).toLocaleString("en-US");
  const later = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const paint = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 120); });
  const app = $("app"), view = $("view"), over = $("labels");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const version = new URL(document.currentScript.src).search;      // the worker has to be the same one

  async function start() {
    await paint();
    const game = NN.choose(/^\?snake\b/.test(location.search) ? "snake" : "bricks"), program = NN.assemble(NN[game.source]), info = NN.buildChip(program.words);
    $("count").textContent = num(info.gates);
    $("swap").addEventListener("click", NN.swap);
    $("swap").textContent = $("how-swap").textContent = `Play ${game === NN.games.snake ? "Bricks" : "Snake"}`;
    $("boottext").textContent = `Placing ${num(info.gates)} gates`;
    await paint();
    const L = NN.layout(info);
    $("boottext").textContent = "Switching on";
    await paint();
    const M = new NN.Machine(info);
    let S;
    try { S = new NN.Stage(view, info, L); } catch (e) { console.warn(e); return flatGame(M, info); }
    run(program, info, L, M, S);
  }

  /** The other program. It is wired into the chip, so a new one means a new chip. */
  NN.swap = () => { location.href = location.pathname + (NN.game === NN.games.snake ? "" : "?snake") + location.hash; };

  /** Without WebGL 2 there is no inside to show, but the chip still runs. */
  function flatGame(M, info) {
    app.dataset.ready = "flat"; app.dataset.place = "outside";
    $("lead").textContent = "This browser can't draw the inside of the chip, because WebGL 2 is missing or switched off. The game still runs, one gate at a time. Play it with the left and right arrow keys.";
    const g = $("screen").getContext("2d"), img = g.createImageData(32, 32); let last = performance.now();
    NN.how(M, info);
    const key = (v) => (e) => { if (v && $("how").open) return; if (e.key === "ArrowLeft") M.left = v; else if (e.key === "ArrowRight") M.right = v; else return; e.preventDefault(); };
    addEventListener("keydown", key(1)); addEventListener("keyup", key(0));
    (function tick() { const t = performance.now(); M.run(Math.min(.05, (t - last) / 1000), 0, true, 12); last = t; mini(g, img, M.glow); requestAnimationFrame(tick); })();
  }

  function mini(g, img, glow) {
    for (let i = 0; i < 1024; i++) { const c = NN.tint(i >> 5), v = .07 + .93 * Math.min(1, Math.pow(glow[i], .75)); img.data[i * 4] = c[0] * v * 255; img.data[i * 4 + 1] = c[1] * v * 255; img.data[i * 4 + 2] = c[2] * v * 255; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
  }

  function run(program, info, L, M, S) {
    const nl = info.nl, sim = M.sim, V = S.chip, cam = new NN.Camera(), F = new NN.Flight(cam, info, L), rides = new NN.Ride(M, L);
    const labels = new NN.Labels(over, info, L, program);
    F.calm = calm.matches; calm.addEventListener("change", () => { F.calm = calm.matches; });

    // ---- the window ------------------------------------------------------------------------

    let W = 1, H = 1, regime = 0, room = { top: 0, bottom: 1 };
    const quality = [1, 1, .85];
    function resize() {
      W = Math.max(1, app.clientWidth); H = Math.max(1, app.clientHeight);
      const dpr = Math.min(devicePixelRatio || 1, 2.5), cap = Math.sqrt(4.4e6 / (W * H * dpr * dpr)), k = dpr * Math.min(1, cap) * quality[regime];
      const w = Math.round(W * k), h = Math.round(H * k);
      if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
      const lk = Math.min(dpr, 2), lw = Math.round(W * lk), lh = Math.round(H * lk);
      if (over.width !== lw || over.height !== lh) { over.width = lw; over.height = lh; }
      cam.size(w, h);
    }
    /** Find the part of the window that the title and the buttons leave free. */
    function measure() {
      const top = $("intro").getBoundingClientRect().bottom, low = Math.min($("acts").getBoundingClientRect().top, $("say").offsetHeight ? $("say").getBoundingClientRect().top + 60 : 1e9);
      if (H <= 480 && W >= 560) {              // on its side: the console goes between the two columns
        const side = Math.max($("intro").getBoundingClientRect().right, W - $("acts").getBoundingClientRect().left) + 8, tall = clamp((W - 2 * side) / (1.62 * H), .3, .96);
        room = { top: .5 - tall / 2, bottom: .5 + tall / 2 }; return;
      }
      room = W < 720 ? { top: top / H, bottom: Math.max(top + 120, Math.min($("say").getBoundingClientRect().top, low)) / H } : { top: (top + 2) / H, bottom: Math.max(top + 160, $("acts").getBoundingClientRect().top + 14) / H };
    }
    const settle = () => { Object.assign(F.free, room); if (F.atRest && !F.leg) Object.assign(cam, F.stop(0)); };
    new ResizeObserver(() => { resize(); measure(); settle(); }).observe(app);

    const outside = () => cam.e > 108 * MM;      // from here on the front of the console opens
    // labels share the camera but not its resolution
    const lcam = new NN.Camera();
    const scaled = (px) => (px * view.width) / W;

    // ---- time --------------------------------------------------------------------------------

    const FULL = 633600, PACE = [[1500, FULL], [900, 2600], [330, 42], [34, 9], [6.4, 11], [1.2, 22], [.001, 22]];
    const pace = (h) => {
      if (h >= PACE[0][0]) return FULL;
      for (let i = 1; i < PACE.length; i++) if (h > PACE[i][0]) { const t = Math.log(PACE[i - 1][0] / h) / Math.log(PACE[i - 1][0] / PACE[i][0]); return PACE[i - 1][1] * Math.pow(PACE[i][1] / PACE[i - 1][1], t); }
      return PACE[PACE.length - 1][1];
    };
    let auto = true, hand = FULL, forced = null, speed = FULL;
    const slider = $("speed"), toDial = (v) => (v <= 0 ? 0 : clamp(4 + (96 * Math.log(v / 1.5)) / Math.log(FULL / 1.5), 4, 100)), fromDial = (d) => (d < 3 ? 0 : 1.5 * Math.pow(FULL / 1.5, clamp((d - 4) / 96, 0, 1)));
    slider.addEventListener("input", () => { auto = false; hand = fromDial(+slider.value); });
    $("auto").addEventListener("click", () => { auto = !auto; if (!auto) hand = speed; });
    const round2 = (x) => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 1)); return Math.round(x / p) * p; };
    const timeText = () => (show && show.slower && (show.stage === "a" || show.stage === "b") ? `${num(round2(show.slower))}× slower` : speed <= 0 ? "Time stopped" : speed > FULL * .8 ? "Real time" : `${num(round2(FULL / speed))}× slower`);

    // ---- sound -------------------------------------------------------------------------------

    let ac = null, osc = null, vol = null, soundOn = false, asked = false;
    // Browsers start sound only on a gesture, and a finger going down is not one yet: lifting it is.
    const wake = () => { if (soundOn && ac && ac.state !== "running") ac.resume().catch(() => {}); };
    for (const t of ["pointerup", "keydown", "click"]) addEventListener(t, wake, true);
    function setSound(on) {
      soundOn = on;
      if (on && !ac) {
        try { ac = new (window.AudioContext || window.webkitAudioContext)(); osc = ac.createOscillator(); osc.type = "square"; vol = ac.createGain(); vol.gain.value = 0; osc.connect(vol).connect(ac.destination); osc.start(); } catch (e) { soundOn = false; }
      }
      if (on) wake(); else if (ac) setTimeout(() => { if (!soundOn) ac.suspend().catch(() => {}); }, 80);      // and the phone sees that it is quiet
      $("sound").setAttribute("aria-pressed", soundOn); $("sound").textContent = soundOn ? "Sound on" : "Sound off";
    }
    $("sound").addEventListener("click", () => { asked = true; setSound(!soundOn); });
    function beep() {
      if (!ac) return;
      const v = M.sound, on = soundOn && v && speed > FULL * .8 && !document.hidden;
      vol.gain.setTargetAtTime(on ? .035 : 0, ac.currentTime, .004);
      if (on) osc.frequency.setTargetAtTime(40 + v * 9, ac.currentTime, .002);
    }

    // ---- playing -----------------------------------------------------------------------------

    const keys = new Set(), thumbs = new Map(), SIDE = { arrowleft: "l", a: "l", arrowright: "r", d: "r" };
    let played = false;
    // The program only looks at its buttons now and then, and a finger can be quicker than that. So
    // a press stays down, and a gap stays open, until the program has seen it: Snake keeps a note
    // of the buttons in its scratch memory. Bricks looks every frame. Time is the chip's own time.
    const buttons = { left: { bit: 1, on: false, since: 0, next: [] }, right: { bit: 2, on: false, since: 0, next: [] } };
    function pass() {
      const HZ = NN.Machine.HZ, now = sim.half >> 1, note = NN.game.note === undefined ? null : M.byte(info.work[NN.game.note]);
      for (const side in buttons) {
        const b = buttons[side], held = now - b.since, seen = note === null ? held > HZ / 50 : !!(note & b.bit) === b.on;
        if (b.next.length && (seen || held > HZ * .4 || held < 0)) { b.on = b.next.shift(); b.since = now; }
        M[side] = b.on ? 1 : 0;
      }
    }
    function hands() {
      const down = [...keys].map((k) => SIDE[k]).concat(...thumbs.values()), l = down.includes("l"), r = down.includes("r");
      for (const [b, on] of [[buttons.left, l], [buttons.right, r]]) if ((b.next.length ? b.next.at(-1) : b.on) !== on) { b.next.push(on); if (b.next.length > 4) b.next.splice(0, 2); }
      pass();
      if ((l || r) && !played) { played = true; if (!asked) setSound(true); }
    }
    /** What part of the console is under a window point? */
    function part(x, y, thumb) {
      if (cam.e < 74 * MM) return null;
      const p = cam.pick(scaled(x), scaled(y), 10.5 * MM); if (!p) return null;
      const X = (p[0] - L.W / 2) / MM, Y = (p[1] - L.H / 2) / MM;
      const near = thumb ? 22 : 13;            // a thumb covers the button it is looking for
      if (Math.hypot(X + 53.5, Y) < near) return "l"; if (Math.hypot(X - 53.5, Y) < near) return "r";
      if (Math.abs(X) < 30 && Math.abs(Y) < 30) return "screen";
      return Math.abs(X) < 76 && Math.abs(Y) < 43 ? "body" : null;
    }

    // ---- choosing a gate ---------------------------------------------------------------------

    let pick = -1, hover = -1, near = F.home;
    const title = (g) => { const n = nl.name[g]; return n ? n[0].toUpperCase() + n.slice(1) : `Gate ${num(g)}`; };
    const choose = (g) => { pick = g; if (g < 0) roomy = -1; };
    let roomy = -1;                           // the chosen gate that already has a clear view
    /** Slide the view if the chosen gate has ended up behind one of the panels. */
    function clearView(g) {
      roomy = g; if (outside() || cam.h < 9) return;
      const o = view.getBoundingClientRect(), k = scaled(1), at = [[0, 0], [10, 0], [0, 12], [10, 12]].map(([x, y]) => cam.project(L.gx[g] + x, L.gy[g] + y, 0));
      const x0 = Math.min(...at.map((p) => p[0])) / k, x1 = Math.max(...at.map((p) => p[0])) / k, y0 = Math.min(...at.map((p) => p[1])) / k, y1 = Math.max(...at.map((p) => p[1])) / k;
      const behind = ["say", "live", "acts"].map((id) => $(id).getBoundingClientRect()).some((b) => b.width && x0 < b.right - o.left && x1 > b.left - o.left && y0 < b.bottom - o.top && y1 > b.top - o.top);
      if (!behind) return;
      const say = $("say").getBoundingClientRect(), live = $("live").getBoundingClientRect();
      const q = W < 720 ? ground((live.left - o.left) / 2, (say.top - o.top) / 2) : ground(W * .5, H * .4); if (!q) return;
      F.to({ x: cam.x + L.gx[g] + 5 - q[0], y: cam.y + L.gy[g] + 6 - q[1], h: cam.h }, .7);
    }

    // ---- pointers ----------------------------------------------------------------------------

    const down = new Map(); let grab = null, moved = 0, lastTap = 0, mouse = null, twin = null;
    const spot = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const ground = (x, y) => cam.pick(scaled(x), scaled(y), 0);
    view.addEventListener("pointerdown", (e) => {
      const [x, y] = spot(e); mouse = [x, y];
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      const thumb = e.pointerType === "touch", b = down.size ? null : part(x, y, thumb);
      try { view.setPointerCapture(e.pointerId); } catch (_) {}
      if (b === "l" || b === "r") { thumbs.set(e.pointerId, b); hands(); return; }
      if (thumbs.size) { const c = part(x, y, thumb); if (c === "l" || c === "r") { thumbs.set(e.pointerId, c); hands(); return; } }
      stopShow(); if (!show) F.halt();
      down.set(e.pointerId, { x, y, x0: x, y0: y, turn: e.button === 2 || e.shiftKey });
      moved = 0; twin = null; grab = ground(x, y);
    });
    view.addEventListener("pointermove", (e) => {
      const [x, y] = spot(e); if (e.pointerType === "mouse") mouse = [x, y];
      if (thumbs.has(e.pointerId)) { const b = part(x, y, e.pointerType === "touch"); if ((b === "l" || b === "r") && b !== thumbs.get(e.pointerId)) { thumbs.set(e.pointerId, b); hands(); } return; }      // a thumb may slide from one to the other
      const p = down.get(e.pointerId);
      if (!p) { if (e.pointerType === "mouse" && !thumbs.size) aim(x, y); return; }
      const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; moved = Math.max(moved, Math.hypot(x - p.x0, y - p.y0));
      if (down.size === 2) {
        const [a, b] = [...down.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        if (twin && !show) { const q = ground(...twin.m); if (q) { F.zoomAbout(q[0], q[1], twin.d / Math.max(20, d)); } const u = ground(...twin.m), v = ground(...m); if (u && v && !outside()) F.pan(u[0] - v[0], u[1] - v[1]); F.squeeze = twin.d > d ? 0 : 1; }
        twin = { d: Math.max(20, d), m }; moved = 99; return;
      }
      if (down.size > 2 || show) return;
      if (p.turn || cam.e > 60 * MM) { F.tiltY = clamp(F.tiltY + (dx / W) * 2.2, -1.1, 1.1); F.tiltP = clamp(F.tiltP + (dy / H) * 1.8, -.55, .8); return; }
      if (moved < 5) return;
      const q = ground(x, y);
      if (grab && q) { const px = grab[0] - q[0], py = grab[1] - q[1]; F.pan(px, py); const k = .35; F.vx += (px * 60 - F.vx) * k; F.vy += (py * 60 - F.vy) * k; }
    });
    const up = (e) => {
      if (thumbs.delete(e.pointerId)) { hands(); return; }
      const p = down.get(e.pointerId); if (!p) return;
      down.delete(e.pointerId); twin = null; grab = null;
      if (down.size) { const o = [...down.values()][0]; grab = ground(o.x, o.y); F.vx = F.vy = 0; return; }
      if (e.type === "pointercancel" || moved > 6 || show || e.button === 2) return;
      F.vx = F.vy = 0;
      tap(p.x, p.y, performance.now() - lastTap < 320); lastTap = performance.now();
    };
    view.addEventListener("pointerup", up); view.addEventListener("pointercancel", up);
    view.addEventListener("pointerleave", () => { hover = -1; mouse = null; });
    view.addEventListener("contextmenu", (e) => e.preventDefault());
    app.addEventListener("wheel", (e) => {
      e.preventDefault(); stopShow();
      const [x, y] = spot(e), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1;
      F.zoom(clamp(e.deltaY * unit, -160, 160) * (e.ctrlKey ? .011 : .0034), scaled(x), scaled(y));
    }, { passive: false });

    let pinch = 1;                            // Safari reports trackpad pinches its own way
    app.addEventListener("gesturestart", (e) => { e.preventDefault(); pinch = 1; });
    app.addEventListener("gesturechange", (e) => { e.preventDefault(); if (down.size) return; stopShow(); const [x, y] = spot(e); F.zoom(-1.6 * Math.log(e.scale / pinch), scaled(x), scaled(y)); pinch = e.scale; });

    function aim(x, y) {
      const b = part(x, y); let c = "grab"; hover = -1;
      if (b === "l" || b === "r" || b === "screen") c = "pointer";
      else if (!outside() && cam.e < 1100) { const q = ground(x, y), g = q ? F.gateAt(q[0], q[1]) : -1; if (g >= 0 && cam.h > 9) { hover = g; c = "pointer"; } }
      else if (!outside()) { const q = ground(x, y); if (q && q[0] > -190 && q[1] > -190 && q[0] < L.W + 190 && q[1] < L.H + 190) c = "zoom-in"; }
      view.style.cursor = c;
    }
    function tap(x, y, twice) {
      const b = part(x, y), q = ground(x, y);
      if (b === "screen") return go(2);
      if (b || outside() || !q) return;
      if (cam.h > 3400) return go(2);
      if (cam.e >= 1000) { const k = F.blockAt(q[0], q[1]); if (!k) return; const B = L.blocks[k], big = B.w > 900 || B.h > 500; F.to({ x: big ? q[0] : B.x + B.w / 2, y: big ? q[1] : B.y + B.h / 2, h: big ? 420 : F.heights()[3] }); return; }
      const g = F.gateAt(q[0], q[1]);
      if (g >= 0 && twice) { choose(g); F.to({ x: L.gx[g] + 5, y: L.gy[g] + 6, h: F.heights()[4] }); return; }
      if (g >= 0 && cam.h > 9) { choose(g === pick ? -1 : g); return; }
      choose(-1);
    }

    addEventListener("keydown", (e) => {
      if ($("how").open) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key, slide = e.target && e.target.type === "range";
      if (!slide && SIDE[k.toLowerCase()]) { keys.add(k.toLowerCase()); e.preventDefault(); return hands(); }
      const mid = [view.width / 2, view.height / 2];
      if (k === "+" || k === "=" || (!slide && k === "ArrowUp")) { stopShow(); F.zoom(-.55, ...mid); e.preventDefault(); }
      else if (k === "-" || k === "_" || (!slide && k === "ArrowDown")) { stopShow(); F.zoom(.55, ...mid); e.preventDefault(); }
      else if (k === "Escape") { if (show) stopShow(); else if (pick >= 0) choose(-1); else if (!outside() || !F.atRest) go(0); }
    });
    addEventListener("keyup", (e) => { if (keys.delete(String(e.key).toLowerCase())) hands(); });
    addEventListener("blur", () => { keys.clear(); thumbs.clear(); hands(); });

    // ---- the ruler ---------------------------------------------------------------------------

    const depth = $("depth"), stops = NN.levels.map((l, i) => {
      const b = document.createElement("button"); b.type = "button"; b.id = "stop-" + l.id; b.textContent = l.name; b.style.setProperty("--at", i / 6); b.addEventListener("click", () => { stopShow(); go(i); });
      $("stops").append(b); return b;
    });
    depth.addEventListener("input", () => { stopShow(); F.glide(+depth.value); });
    // one press of an arrow key is a step that can be seen
    const step = (el, by, set) => el.addEventListener("keydown", (e) => {
      const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!way || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); el.value = clamp(+el.value + way * by, +el.min, +el.max); set();
    });
    step(depth, .125, () => { stopShow(); F.glide(+depth.value); }); step(slider, 2.5, () => slider.dispatchEvent(new Event("input")));
    const letGo = (el) => el.addEventListener("pointerup", () => setTimeout(() => el.blur(), 0)); letGo(depth); letGo(slider);
    function go(i, s) { if (i < 4) choose(-1); if (i === 0) Object.assign(F.free, room); const p = F.to(F.stop(i), s); if (i === 0) p.then((ok) => { if (ok) F.atRest = true; }); return p; }

    // ---- things to try -------------------------------------------------------------------------

    let show = null;                          // a tour or a ride in progress
    let fault = null, faultNo = -1;
    function stopShow() { if (!show) return; const s = show; show = null; forced = null; V.emph.fill(128); F.halt(); if (s.end) s.end(); }

    async function tour() {
      stopShow(); choose(-1);
      const me = (show = { kind: "tour" });
      const live = () => show === me, wait = async (s) => { const t = performance.now(); while (live() && performance.now() - t < s * 1000) await later(.1); return live(); };
      for (const [i, fly, stay] of [[1, 3.2, 5], [2, 3.2, 6.5], [3, 3, 6.5], [4, 2.6, 6.5], [5, 2.2, 6.5], [6, 4.2, 7]]) { if (!live()) return; await go(i, fly); if (!(await wait(stay))) return; }
      await go(0, 7.5); if (live()) { show = null; tourDone = true; }
    }
    let tourDone = false;

    async function ride() {
      stopShow(); choose(-1);
      if (sim.broken.size) mend();
      const r = rides.find();
      if (!r) { note = ["Nothing to follow yet", "The chip has to be running and drawing. Give it a second, then try again."]; return; }
      const me = (show = { kind: "ride", r, stage: "fly", at: 0, t: 0, note: ["Follow a signal", "Going to where every beat begins. From here to one pixel on the screen, gate by gate."] });
      forced = 0;
      const plan = (nodes) => {
        const wires = [], T = [0]; let i = 0;
        for (i = 0; i + 1 < nodes.length; i++) { const w = rides.wire(nodes[i], nodes[i + 1]); w.reach = L.reach[nodes[i]] + 2; wires.push(w); T.push(T[i] + .23 + Math.min(w.reach, w.len * 1.5) / 1250); }
        const spot = (t) => { let k = 0; while (k < wires.length - 1 && t > T[k + 1]) k++; const f = clamp((t - T[k]) / (T[k + 1] - T[k]), 0, 1), w = wires[k]; return w.len ? NN.Ride.along(w, Math.min(1, (f * w.reach) / w.len)) : w.pts[0]; };
        // the camera's own route: the same one, with the corners taken out of it
        const dt = 1 / 30, n = Math.ceil(T[T.length - 1] / dt) + 2, raw = [], a = Math.min(1, F.aspect); for (let k = 0; k < n; k++) raw.push(spot(k * dt));
        const blur = (g, r) => { const out = []; for (let k = 0; k < n; k++) { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = Math.exp((-4.5 * j * j) / (r * r)); s += q * g(clamp(k + j, 0, n - 1)); w += q; } out.push(s / w); } return out; };
        const X = blur((k) => raw[k][0], 22), Y = blur((k) => raw[k][1], 22), pace = (k) => { const p = raw[Math.max(0, k - 1)], q = raw[Math.min(n - 1, k + 1)]; return Math.hypot((p[0] - q[0]) / a, p[1] - q[1]) / (2 * dt); }, Z = blur(pace, 40);
        return { nodes, wires, T, cam: (t) => { const u = clamp(t / dt, 0, n - 1.001), k = Math.floor(u), f = u - k, m = (q) => q[k] + (q[k + 1] - q[k]) * f; return { x: m(X), y: m(Y), h: 150 / a + .85 * m(Z) }; } };
      };
      me.a = plan(r.choose); me.b = plan(r.write); me.slower = (FULL * me.a.T[me.a.T.length - 1]) / r.choose.length;
      const live = () => show === me, until = async (f) => { while (live() && !f()) await later(.03); return live(); };
      const wide = { x: F.cx, y: F.cy, h: F.heights()[2] };
      await F.to(F.calm ? wide : me.a.cam(0), 3.4); if (!live()) return;
      await later(F.calm ? .5 : .9); if (!live()) return;
      me.stage = "a"; me.from = r.start;
      if (!(await until(() => me.at >= r.choose.length - 1))) return;
      me.stage = "wait"; me.at = 0; me.note = ["Second half of the beat", `${r.choose.length - 1} gates, one after another, just to select the right byte. Now the clock falls, and that means: write it down.`]; forced = 0;
      if (!(await until(() => false || performance.now() > (me.w = me.w || performance.now() + 3600)))) return;
      const first = r.write[0], mark = r.start + r.choose.length; forced = 34;
      if (!(await until(() => sim.when[first] > mark))) return;
      me.stage = "b"; me.from = sim.when[first]; me.note = ["One latch, four gates", "The byte opens and the new value rushes in. The four gates hold each other in place from now on."];
      if (!(await until(() => me.at >= r.write.length - 1))) return;
      me.stage = "end"; forced = 0; me.note = ["Pixel lit", `${r.choose.length + r.write.length - 1} gates passed it on, and all of it happened within one beat of the clock. The chip gets through 7,200 beats a second.`];
      await later(1.6); if (!live()) return;
      const P = L.blocks.picture; await F.to({ x: P.x + P.w / 2, y: P.y + P.h / 2, h: Math.max(P.h * 1.28, (P.w * 1.15) / F.aspect) }, 3); if (!live()) return;
      forced = 14; await until(() => false || performance.now() > (me.z = me.z || performance.now() + 5200)); if (!live()) return;
      stopShow(); note = ["That was one pixel", "Back at full speed. Everything you see on the screen gets there this way."];
    }
    /** Keep the camera and the lit trail in step with the signal. */
    function rideFrame() {
      const s = show, k = s.stage; if (k !== "a" && k !== "b") return;
      const p = s[k], u = clamp(M.now - s.from, 0, p.nodes.length - 1), i = Math.min(p.nodes.length - 2, Math.floor(u));
      s.at = u; forced = u >= p.nodes.length - 1 ? 0 : 1 / Math.max(.05, p.T[i + 1] - p.T[i]) * (k === "b" ? .55 : 1);
      const t = p.T[i] + (u - i) * (p.T[i + 1] - p.T[i]);
      if (!F.calm) Object.assign(cam, p.cam(t));
      if (k === "a") { const b = nl.block[p.nodes[Math.min(p.nodes.length - 1, i + 1)]] || "clock"; if (b !== s.block || !s.said) { s.block = b; s.said = true; s.note = [(NN.blockNames[b] || ["The way in"])[0], NN.rideWords[b] || ""]; } s.count = `Gate ${i + 1} of ${p.nodes.length + s.r.write.length - 1}`; }
      else s.count = `Gate ${s.r.choose.length + i + 1} of ${s.r.choose.length + p.nodes.length - 1}`;
    }

    function mend() { sim.repairAll(); fault = null; still = 0; test = null; M.reset(); }

    // What a break does is found out by a worker, on two more copies of the chip (see twin.js).
    const why = new NN.Why(info, sim), TRIAL = 6;      // seconds of the chip's time to compare
    let lab = null, test = null, trials = 0;
    function examine(snap, g, v) {
      test = null; if (lab === false) return;
      try {
        if (!lab) {
          lab = new Worker("js/twin.js" + version);
          lab.onerror = () => { lab = false; test = null; };
          lab.onmessage = ({ data }) => { if (!test || data.id !== test.id) return; test.r = data.r; if (data.r.beats === data.r.total) test.text = why.effect(data.r, test.v); };
        }
        lab.postMessage({ id: ++trials, source: NN.game.source, snap, gate: g, v, seconds: TRIAL }); test = { id: trials, g, v, r: null, text: "" };
      } catch (_) { lab = false; }
    }
    function breakGate(g, v) { const snap = NN.snapshot(M); sim.jam(g, v); still = 0; examine(snap, g, v); }
    async function breakOne(quick) {
      stopShow(); choose(-1);
      sim.repairAll(); test = null;
      faultNo = (faultNo + 1) % NN.faults.length;
      const f = NN.faults[faultNo], g = nl.name.indexOf(f.net), back = outside() || cam.e > 9000 ? 0 : 2;
      const snap = () => { if (f.fresh) M.reset(); breakGate(g, f.v); fault = { ...f, gate: g }; F.jolt = 1; };
      const intro = ["Break a gate", "Picking one gate out of " + num(info.gates) + ". From now on its output is stuck."];
      if (quick || F.calm) {
        // a clean game first, so that the damage on screen is all this gate's doing
        const me = (show = { kind: "again", note: quick ? ["As good as new", "All gates repaired. Now for a different one."] : intro });
        M.reset(); if (F.calm && !quick) go(back);
        await later(1.7); if (show !== me) return;
        show = null; snap(); return;
      }
      const me = (show = { kind: "break", note: intro });
      await F.to({ x: L.gx[g] + 5, y: L.gy[g] + 6, h: 70 / Math.min(1, F.aspect) }, 2.6); if (show !== me) return;
      forced = 30; await later(.5); if (show !== me) return;
      snap(); await later(1.5); if (show !== me) return;
      forced = null; show = null; go(back, 3);
    }

    $("dive").addEventListener("click", () => { if (show && show.kind === "tour") { stopShow(); return; } if (outside()) tour(); else { stopShow(); go(0); } });
    $("ride").addEventListener("click", () => { if (show && show.kind === "ride") stopShow(); else ride(); });
    $("break").addEventListener("click", () => { if (sim.broken.size) { stopShow(); mend(); } else breakOne(); });
    $("restart").addEventListener("click", () => { still = 0; M.reset(); if (test) examine(NN.snapshot(M), test.g, test.v); });
    NN.how(M, info, { still: () => { keys.clear(); thumbs.clear(); hands(); }, breakOne: () => breakOne(), dive: () => tour() });
    $("mini").addEventListener("click", () => { stopShow(); go(0); });

    // ---- the words ------------------------------------------------------------------------------

    let note = null, noteH = 0, said = "", still = 0, seen = "";
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const act = (id, text, fn, cls) => { const b = el("button", cls || "", text); b.type = "button"; b.id = id; b.addEventListener("click", fn); return b; };
    let lamps = null, counter = null, finding = null;
    const stuck = (g, v) => ({ t: `${title(g)}, stuck ${v ? "on" : "off"}`, p: why.job(g) });
    const found = () => { const box = el("div", "finding"); finding = [el("p", "state"), el("p")]; finding[0].setAttribute("aria-live", "off"); box.append(...finding); return box; };
    const visit = (g) => act("where", "Show me the gate", () => { choose(g); F.to({ x: L.gx[g] + 5, y: L.gy[g] + 6, h: 90 / Math.min(1, F.aspect) }); });

    /** Decide what the panel should say, as a key and a way to fill it. */
    function words() {
      const h = cam.e;
      if (show && show.note) return { key: "show" + show.note[0], t: show.note[0], p: show.note[1], count: show.kind === "ride" };
      if (pick >= 0) return card(pick);
      if (fault && h > 1050 && !(show && show.kind === "tour")) {
        const stuck = still > 260;
        return { key: "fault" + faultNo + stuck, t: fault.title, p: fault.text + (stuck ? " Now the program has lost its way and stopped." : ""), acts: () => [act("another", "Break another", () => breakOne(true)), visit(fault.gate)] };
      }
      if (test && h > 1050 && !show) { const { g, v } = test; return { key: "test" + test.id, ...stuck(g, v), extra: found, acts: () => [visit(g)] }; }
      if (sim.broken.size && h > 1050 && !show) return { key: "mine" + sim.broken.size + (still > 260), t: sim.broken.size === 1 ? "One broken gate" : `${sim.broken.size} broken gates`, p: still > 260 ? "The game has stopped. Not every gate can be missed." : "And the game still runs, more or less." };
      if (note) return { key: "note" + note[0], t: note[0], p: note[1] };
      if (outside()) return played ? { key: "playing", t: "", p: "" } : { key: "idle" + tourDone, t: tourDone ? "And that is one pixel" : "It is playing itself", p: matchMedia("(pointer: coarse)").matches ? `Press the red buttons ${NN.game.hint}.` : `Press ← and → or the red buttons ${NN.game.hint}.` };
      if (h > 4600) return { key: "board", t: NN.levels[1].title, p: NN.levels[1].text };
      if (h > 1050) return { key: "chip", t: NN.levels[2].title, p: NN.levels[2].text };
      if (h > 75) { const b = F.blockAt(cam.x, cam.y); return b ? { key: "block" + b, t: NN.blockNames[b][0], p: NN.blockNames[b][1] } : { key: "between", t: "Wires", p: "Five metres of metal in two layers. Bright wires carry a one, dark wires a zero." }; }
      if (h > 12) return { key: "gate", t: NN.levels[4].title, p: NN.levels[4].text };
      const c = F.channelNear(cam.x, cam.y), p = c && c.i < 2, on = c && conducts(c);
      if (h > 1.1) return { key: "tran" + p + on, t: "A transistor", p: p ? "A switch with no moving parts. This kind lets current through when the red strip across it is off." : "A switch with no moving parts. This kind lets current through when the red strip across it is on.", state: on ? "Open to current right now" : "Shut right now" };
      return { key: "atoms" + p + on, state: on ? "Transistor on, they are crossing" : "Transistor off, hardly any now", t: NN.levels[6].title, p: p ? "A perfect crystal, each atom held by four others. The warm sparks are holes, places where an electron is missing. They carry the current here." : NN.levels[6].text };
    }
    const conducts = (c) => { const g = c.gate, A = sim.val[sim.a[g]], B = sim.val[sim.b[g]]; return !!(c.i === 0 ? !A : c.i === 1 ? !B : c.i === 2 ? A : B); };

    function card(g) {
      const inv = nl.a[g] === nl.b[g], jam = sim.broken.get(g), mine = test && test.g === g;
      return {
        key: "card" + g + jam + (mine ? test.id : ""), t: title(g), p: inv ? `Both inputs are tied together, so it turns a one into a zero and back. ${why.job(g)}` : `${why.job(g)} Its output goes to ${sim.first[g + 1] - sim.first[g]} other gate${sim.first[g + 1] - sim.first[g] === 1 ? "" : "s"}.`,
        ...(jam === undefined ? {} : stuck(g, jam)),
        extra: () => {
          const t = el("table"), head = el("tr"); for (const s of inv ? ["In", "Out"] : ["A", "B", "Out"]) head.append(el("th", "", s)); t.append(head); lamps = [];
          for (const [a, b] of inv ? [[0, 0], [1, 1]] : [[0, 0], [0, 1], [1, 0], [1, 1]]) { const tr = el("tr"); const out = jam ?? 1 - (a & b); for (const v of inv ? [a, out] : [a, b, out]) tr.append(el("td", v ? "one" : "", v)); t.append(tr); lamps.push([tr, a, b, g]); }
          if (!mine) return t;
          const both = el("div"); both.append(t, found()); return both;
        },
        acts: () => [...[1, 0].filter((v) => v !== jam).map((v) => act("jam" + v, v ? "Jam it on" : "Jam it off", () => { breakGate(g, v); fault = null; })), ...(jam !== undefined ? [act("mend", "Repair", () => mend(), "main")] : []), act("close", "Close", () => choose(-1), "small")],
      };
    }

    function say() {
      const w = words();
      if (w.key !== said) {
        said = w.key; lamps = null; counter = null; finding = null;
        $("saytitle").textContent = w.t; $("saytext").textContent = w.p; $("say").hidden = !w.t;
        const x = $("sayextra"), a = $("sayacts"); x.replaceChildren(); a.replaceChildren();
        if (w.extra) x.append(w.extra());
        if (w.state) x.append(el("p", "state", w.state));
        if (w.count) x.append((counter = el("p", "state", "")));
        if (w.acts) a.append(...w.acts());
        $("say").classList.toggle("card", !!(sim.broken.size || w.acts));
        if (outside()) measure();
      }
      if (finding && test) {
        const { r, text } = test, s = r ? r.beats / NN.Machine.HZ : 0, later = text && still > 260 && r.moved > r.beats - 1.5 * NN.Machine.HZ ? " By now it has stopped." : "";
        const copy = sim.broken.size > 1 ? "a copy without it" : "a healthy copy";
        const a = `${s.toFixed(1)} s next to ${copy}`, b = text ? text + later : "Comparing them, gate by gate.";
        if (finding[0].textContent !== a) finding[0].textContent = a; if (finding[1].textContent !== b) finding[1].textContent = b;
      }
      if (counter && show) { const t = show.count || ""; if (counter.textContent !== t) counter.textContent = t; }
      if (lamps) for (const [tr, a, b, g] of lamps) { const on = sim.val[nl.a[g]] === a && sim.val[nl.b[g]] === b; if (tr.classList.contains("now") !== on) tr.classList.toggle("now", on); }
    }

    const SIZES = [[.055, "about the size of a matchbox"], [.0065, "about the size of a ladybird"], [.0009, "about the size of a grain of sand"], [.000085, "about the width of a hair"], [.0000125, "a little more than a red blood cell"], [.0000012, "about the size of a bacterium"], [1e-7, "about the size of a virus"], [2.6e-9, "a little more than the width of DNA"]];
    const metres = (m) => { const [u, k] = m >= .001 ? ["mm", 1e3] : m >= 1e-6 ? ["µm", 1e6] : ["nm", 1e9], v = m * k; return `${v >= 100 ? round2(v) : v >= 10 ? Math.round(v) : v.toFixed(1)} ${u}`; };
    let headSeen = 1;
    const put = (id, text) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
    function hud() {
      const d = F.depth(), place = outside() ? "outside" : "inside";
      if (app.dataset.place !== place) { app.dataset.place = place; document.querySelector('meta[name="theme-color"]').content = place === "outside" ? "#f5c117" : "#0c0a13"; if (place === "outside") { auto = true; measure(); } }
      if (document.activeElement !== depth || !F.pull) depth.value = d;
      const seen = place === "outside" ? clamp(1.25 - d * 7, 0, 1) : 0, head = $("intro").style;      // the title goes as soon as the console comes closer
      if (seen !== headSeen) { headSeen = seen; head.opacity = seen < 1 ? seen : ""; head.visibility = seen > 0 ? "" : "hidden"; }
      const n = cam.e > 1.1 ? Math.round(d) : 6; stops.forEach((b, i) => { const on = i === n; if ((b.getAttribute("aria-current") === "step") !== on) on ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current"); });
      const m = cam.h / MM / 1000, like = SIZES.find(([s]) => m / s < 1.5 && m / s > .6);
      const size = place === "outside" ? "Scroll or pinch to go inside" : `${metres(m)} from top to bottom` + (like ? `, ${like[1]}` : "");
      put("size", size); depth.setAttribute("aria-valuetext", `${NN.levels[n].name}, ${size}`);
      const tt = timeText(); put("speedtext", tt); slider.setAttribute("aria-valuetext", tt);
      if (document.activeElement !== slider) slider.value = toDial(speed);
      const pressed = String(auto && forced === null); if ($("auto").getAttribute("aria-pressed") !== pressed) $("auto").setAttribute("aria-pressed", pressed);
      put("dive", show && show.kind === "tour" ? "Stop the tour" : place === "outside" ? "Take me inside" : "Back to the game");
      put("ride", show && show.kind === "ride" ? "Stop following" : "Follow a signal");
      put("break", sim.broken.size ? "Repair the chip" : "Break a gate"); $("break").classList.toggle("alarm", sim.broken.size > 0);
    }

    // ---- the loop ----------------------------------------------------------------------------------

    const born = performance.now();
    let last = performance.now(), slowFor = 0, dim = 0, dead = false, frame = 0, hashOld = 0;
    const g2 = $("screen").getContext("2d"), img = g2.createImageData(32, 32), st = { sim, pick: -1, hover: -1, near: -1, dim: 0, time: 0 };
    view.addEventListener("webglcontextlost", (e) => { e.preventDefault(); dead = true; app.dataset.ready = "lost"; $("boottext").textContent = "The graphics stopped. One moment."; setTimeout(() => { $("boottext").textContent = "The graphics stopped. Reload the page to start again."; }, 8000); });
    view.addEventListener("webglcontextrestored", () => location.reload());

    function tick() {
      if (dead) return;
      requestAnimationFrame(tick);
      const t = performance.now(), gap = t - last, dt = Math.min(.05, gap / 1000), time = t / 1000; last = t; frame++;

      // time
      if (show && show.kind === "ride") rideFrame();
      const was = speed; speed = forced !== null ? forced : auto ? pace(cam.e) : hand;
      const full = speed > FULL * .8;
      if (!full && was > FULL * .8) M.frac = 0;
      pass();
      M.run(dt, speed, full, 9);
      if (full && sim.broken.size && !(frame % 6)) { let x = 7; for (let i = 0; i < 1024; i++) x = (Math.imul(x, 31) + M.lit[i]) | 0; M.lit.fill(0); if (x === hashOld) still += 6; else still = 0; hashOld = x; }
      beep();

      // camera
      const fit = 1 - Math.exp(-dt * 7); F.free.top += (room.top - F.free.top) * fit; F.free.bottom += (room.bottom - F.free.bottom) * fit;
      if (F.atRest && !F.leg) cam.h += (F.stop(0).h - cam.h) * (F.calm ? 1 : fit);
      if (outside() && !down.size && !F.leg) { const k = Math.exp(-dt * 1.6); F.tiltP *= k; F.tiltY *= k; }
      S.power += ((M.hold && t - born < 250 ? 0 : 1) - S.power) * (1 - Math.exp(-dt * 7));
      const sway = F.calm ? 0 : NN.Stage.ease(60, 100, cam.e / MM), idle = mouse && !show ? [mouse[0] / W - .5, mouse[1] / H - .5] : [0, 0], ease = 1 - Math.exp(-dt * 4);
      F.wobbleY += ((idle[0] * .22 + Math.sin(time * .5) * .035) * sway - F.wobbleY) * ease; F.wobbleP += ((idle[1] * .16 + Math.sin(time * .37) * .02) * sway - F.wobbleP) * ease;
      const riding = show && show.kind === "ride" && (show.stage === "a" || show.stage === "b") && !F.calm;
      if (riding) { F.tiltP *= 1 - ease; F.tiltY *= 1 - ease; F.lean(); } else F.update(dt, down.size > 0);
      const out = NN.Stage.ease(30, 80, cam.e / MM), mid = 1 - (F.free.top + F.free.bottom), inside = W < 720 ? .26 : .07;
      cam.shiftY = mid * out + inside * (1 - out); cam.shiftX = 0;
      if (F.jolt) { F.jolt *= Math.exp(-dt * 6); if (F.jolt < .02) F.jolt = 0; if (!F.calm) { cam.shiftX += Math.sin(time * 71) * .012 * F.jolt; cam.shiftY += Math.sin(time * 83) * .012 * F.jolt; } }
      const r = cam.e > 56 * MM ? 0 : cam.h > 1.6 ? 1 : 2; if (r !== regime) { regime = r; slowFor = -20; resize(); }
      cam.update();

      if (pick >= 0 && pick !== roomy && said.startsWith("card" + pick) && !F.leg && !down.size && !show) clearView(pick);

      // the picture
      near = cam.h < 60 ? F.gateAt(cam.x, cam.y, true) : -1;
      const c = cam.h < 14 ? F.channelNear(cam.x, cam.y) : null;
      if (c) { S.outer.holes = c.i < 2; S.on += ((conducts(c) ? 1 : 0) - S.on) * (1 - Math.exp(-dt * 9)); }
      const E = V.emph; let want = 0;
      if (show && show.kind === "ride" && show.stage !== "fly") { want = show.stage === "end" ? .45 : .72; E.fill(128); const a = show.r.choose, b = show.r.write, n = show.stage === "a" ? show.at : a.length; for (let i = 0; i <= n && i < a.length; i++) E[a[i]] = 255; if (show.stage === "b" || show.stage === "end") for (let i = 0; i < b.length && (show.stage === "end" || i <= show.at); i++) E[b[i]] = 255; }
      else { E.fill(128); if (pick >= 0) { want = .55; E[pick] = 255; E[nl.a[pick]] = 255; E[nl.b[pick]] = 255; E[0] = E[1] = 128; } }
      for (const b of sim.broken.keys()) E[b] = 0;
      dim += (want - dim) * (1 - Math.exp(-dt * 6)); V.dim = dim < .003 ? 0 : dim;
      V.feed(sim, M.now, !full && speed < 2000, dt);
      S.outer.feed(M.glow); if (!outside() || !(frame & 7)) mini(g2, img, M.glow);
      const press = S.outer.press, pk = 1 - Math.exp(-dt * 30); press[0] += (M.left - press[0]) * pk; press[1] += (M.right - press[1]) * pk;
      S.draw(cam, time);
      Object.assign(lcam, { x: cam.x, y: cam.y, h: cam.h, pitch: cam.pitch, yaw: cam.yaw, shiftX: cam.shiftX, shiftY: cam.shiftY }); lcam.size(over.width, over.height); lcam.dpr = over.width / W; lcam.update();
      st.trail = null;
      if (show && show.kind === "ride" && show.stage !== "fly") {
        const line = [], add = (p, u) => { p.wires.forEach((w, i) => { if (u >= i + 1) line.push(...w.pts); else if (u > i) { const d = Math.min(w.len, (u - i) * w.reach); w.pts.forEach((q, j) => { if (w.at[j] < d) line.push(q); }); line.push(w.len ? NN.Ride.along(w, d / w.len) : w.pts[0]); } }); };
        add(show.a, show.stage === "a" ? show.at : 1e9);
        const lines = [line.slice()]; line.length = 0;
        if (show.stage === "b" || show.stage === "end") { add(show.b, show.stage === "b" ? show.at : 1e9); lines.push(line); }
        st.trail = { lines, done: show.stage === "end" };
      }
      Object.assign(st, { pick, hover, near, dim, time, channel: c }); labels.draw(lcam, st);
      if (note && !noteH) noteH = cam.h; if (note && Math.abs(Math.log(cam.h / noteH)) > .9) { note = null; noteH = 0; }
      if (!(frame & 1)) { say(); hud(); }

      // if the graphics card is struggling, draw fewer pixels
      if (gap < 90 && !document.hidden) { slowFor += gap > 23 ? 1 : slowFor > 0 ? -.5 : 0; if (slowFor > 45 && quality[regime] > .45) { quality[regime] *= .8; slowFor = 0; resize(); } }
    }

    resize(); measure(); settle(); F.lean();
    // Memory wakes up full of noise. Hold the reset for a moment so that it can be seen.
    M.hold = true; S.power = 0; setTimeout(() => { M.hold = false; }, F.calm ? 0 : 1100);
    if (document.fonts && document.fonts.load) Promise.all(['800 20px Handjet', '600 20px Handjet', '500 20px "Martian Mono"', '500 20px "Schibsted Grotesk"'].map((f) => document.fonts.load(f).catch(() => 0))).then(() => { S.outer.paint(); measure(); settle(); });
    if (window.NN_DEBUG || /[#&]debug/.test(location.hash)) window.nand = { cam, F, M, S, L, info, sim, quality, go, tour, ride, breakOne, mend, get show() { return show; }, get speed() { return speed; }, get pick() { return pick; } };
    app.dataset.ready = "yes";
    tick();
  }

  start().catch((e) => { console.error(e); app.dataset.ready = "lost"; $("boottext").textContent = "Something went wrong while switching on. Reload the page to try again."; });
})();
