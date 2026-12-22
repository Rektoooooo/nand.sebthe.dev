// "How is that possible?": the page that explains the page. It has a switch to try, and one
// live dot for every gate in the chip.
(function (root) {
  const NN = (root.NN = root.NN || {});

  /** act: { still, breakOne, dive }, missing when there is no picture of the inside to go to. */
  NN.how = function (M, info, act) {
    const $ = (id) => document.getElementById(id), box = $("how"), nl = info.nl, val = M.sim.val;

    const say = { gates: nl.a.length - nl.nPins, words: info.word.length, same: 0, game: NN.game.name === "Snake" ? "snake game" : "brick game", other: NN.game.name === "Snake" ? "Bricks" : "Snake", thing: NN.game.name === "Snake" ? "snake" : "ball" };
    for (let g = nl.nPins; g < nl.a.length; g++) if (nl.block[g] !== "program") say.same++;
    for (const e of box.querySelectorAll("[data-say]")) { const v = say[e.dataset.say]; e.textContent = typeof v === "number" ? v.toLocaleString("en") : v; }

    // one switch, by hand
    const a = $("try-a"), b = $("try-b"), on = (x) => x.getAttribute("aria-pressed") === "true";
    const show = () => {
      const A = on(a), B = on(b), out = !(A && B);
      $("try").classList.toggle("a", A); $("try").classList.toggle("b", B); $("try").classList.toggle("out", out);
      $("try-says").textContent = out ? (A || B ? `Only ${A ? "A" : "B"} is on, so the light is on.` : "Both are off, so the light is on.") : "Both are on, so the light is off.";
    };
    for (const x of [a, b]) x.addEventListener("click", () => { x.setAttribute("aria-pressed", !on(x)); show(); });
    show();

    // all of them: processor first, then the program, then the picture memory
    const kind = (g) => (nl.block[g] === "program" ? 1 : nl.block[g] === "picture" ? 2 : 0), ink = [[255, 210, 87], [255, 96, 120], [92, 176, 255]];
    const order = [[], [], []]; for (let g = nl.nPins; g < nl.a.length; g++) order[kind(g)].push(g);
    const gates = order.flat(), glow = new Float32Array(gates.length), c = $("dots"), g2 = c.getContext("2d");
    c.height = Math.ceil(gates.length / c.width); c.style.setProperty("--rows", c.height);      // room for every one
    const img = g2.createImageData(c.width, c.height);
    function dots() {
      if (!box.open) return;
      for (let i = 0; i < gates.length; i++) {
        glow[i] += (val[gates[i]] - glow[i]) * .22;
        const v = .16 + .84 * glow[i], k = ink[kind(gates[i])], o = i * 4;
        img.data[o] = k[0] * v; img.data[o + 1] = k[1] * v; img.data[o + 2] = k[2] * v; img.data[o + 3] = 255;
      }
      g2.putImageData(img, 0, 0); requestAnimationFrame(dots);
    }

    $("how-open").addEventListener("click", () => { if (act) act.still(); box.showModal(); box.scrollTop = 0; dots(); });
    $("how-close").addEventListener("click", () => box.close());
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    $("how-swap").addEventListener("click", NN.swap);
    if (!act) { $("how-break").hidden = $("how-dive").hidden = true; return; }
    $("how-break").addEventListener("click", () => { box.close(); act.breakOne(); });
    $("how-dive").addEventListener("click", () => { box.close(); act.dive(); });
  };
})(window);
