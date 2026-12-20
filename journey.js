/* The journey: a short side-scroller through Gal's career, opt-in from the hero. */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const J = $("#journey"), world = $("#jWorld"), far = $("#jFar"), mid = $("#jMid"), track = $("#jTrack");
  const card = $("#jCard"), help = $("#jHelp"), prog = $("#jProg"), coinsEl = $("#jCoins");
  const L = v => window.GY.L(v);
  const D = window.DATA.journey;

  const GROUND = () => (innerHeight < 600 ? 90 : 130);
  const START = 520, SP = 760, GATE_GAP = 640;
  const SPEED = 380, JUMP = 680, G = 1900;
  let W, flags, coins, gateX, p, cam, keys, last, raf, open = false, stage = -1, ended = false, collected, lastFocus;

  const meeple = `<svg viewBox="0 0 46 62" aria-hidden="true"><path d="M23 3a9 9 0 0 1 6 15.7l13 6.8-3.6 8-9-3.2L36 59H10l6.6-28.7-9 3.2L4 25.5l13-6.8A9 9 0 0 1 23 3z" fill="currentColor" stroke="#0E1A2B" stroke-width="1.5" stroke-linejoin="round"/><circle cx="20" cy="11" r="1.6" fill="#0E1A2B"/><circle cx="27" cy="11" r="1.6" fill="#0E1A2B"/></svg>`;

  function rnd(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

  function buildFar(width, h) {
    const r = rnd(7); let d = `M0 ${h}`;
    for (let x = 0; x <= width; x += 40) d += ` L${x} ${h * 0.45 + Math.sin(x / 260) * h * 0.12 + Math.sin(x / 97) * h * 0.04 + r() * 6}`;
    d += ` L${width} ${h} Z`;
    return `<svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}"><path d="${d}" fill="#18293F"/></svg>`;
  }
  function buildMid(width, h, viennaFrom) {
    const r = rnd(42); let s = "";
    for (let x = 0; x < width; x += 70 + r() * 60) {
      if (x > viennaFrom - 200 && x < viennaFrom + 900) continue;
      const bw = 50 + r() * 70, bh = 60 + r() * h * 0.38;
      s += `<rect x="${x}" y="${h - bh}" width="${bw}" height="${bh}" fill="#132339"/>`;
      for (let wy = h - bh + 14; wy < h - 14; wy += 22) for (let wx = x + 10; wx < x + bw - 10; wx += 16)
        if (r() > .62) s += `<rect x="${wx}" y="${wy}" width="5" height="8" fill="#D4AF5A" opacity=".35"/>`;
    }
    // Vienna: Riesenrad and Stephansdom
    const v = viennaFrom, wy = h - 230;
    s += `<g stroke="#2A4166" stroke-width="3" fill="none"><circle cx="${v + 120}" cy="${wy}" r="110"/><circle cx="${v + 120}" cy="${wy}" r="12" fill="#2A4166"/>`;
    for (let a = 0; a < 15; a++) { const t = a / 15 * Math.PI * 2; s += `<line x1="${v + 120}" y1="${wy}" x2="${v + 120 + Math.cos(t) * 110}" y2="${wy + Math.sin(t) * 110}" stroke-width="1.5"/><rect x="${v + 112 + Math.cos(t) * 110}" y="${wy - 6 + Math.sin(t) * 110}" width="16" height="12" fill="#2A4166"/>`; }
    s += `<path d="M${v + 40} ${h} L${v + 120} ${wy} L${v + 200} ${h}"/></g>`;
    s += `<path d="M${v + 420} ${h} V${h - 160} L${v + 470} ${h - 230} L${v + 520} ${h - 160} V${h} Z M${v + 470} ${h - 230} L${v + 470} ${h - 400} L${v + 452} ${h - 230} M${v + 520} ${h - 160} L${v + 640} ${h - 210} V${h}" fill="#1E3352"/>`;
    s += `<path d="M${v + 452} ${h - 230} L${v + 470} ${h - 420} L${v + 488} ${h - 230} Z" fill="#1E3352"/>`;
    return `<svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">${s}</svg>`;
  }
  // Secession building with the golden dome: the finish line
  const gateSvg = `<svg width="260" height="230" viewBox="0 0 260 230" aria-hidden="true">
    <rect x="20" y="110" width="220" height="120" fill="#EEE8DA"/><rect x="95" y="150" width="70" height="80" fill="#0E1A2B"/>
    <rect x="34" y="80" width="40" height="150" fill="#E2DBCB"/><rect x="186" y="80" width="40" height="150" fill="#E2DBCB"/>
    <circle cx="130" cy="78" r="58" fill="#D4AF5A"/><g fill="#F3DE9E" opacity=".9">${Array.from({ length: 34 }, (_, i) => { const a = i * 2.4, rr = 8 + (i % 7) * 7; return `<circle cx="${130 + Math.cos(a) * rr}" cy="${78 + Math.sin(a) * rr * .8}" r="3.4"/>`; }).join("")}</g>
    <rect x="40" y="104" width="180" height="10" fill="#D4AF5A"/></svg>`;

  function build() {
    const g = GROUND(); J.style.setProperty("--ground", g + "px");
    const n = D.stages.length;
    gateX = START + (n - 1) * SP + GATE_GAP;
    W = gateX + 520;
    const vh = innerHeight - g;
    far.style.width = W * 0.25 + innerWidth + "px"; far.innerHTML = buildFar(Math.ceil(W * 0.25 + innerWidth), Math.round(vh * 0.75));
    far.firstElementChild.style.bottom = g + "px";
    const midW = Math.ceil(W * 0.55 + innerWidth);
    mid.style.width = midW + "px"; mid.innerHTML = buildMid(midW, Math.round(vh * 0.8), Math.round(gateX * 0.55 - 160));
    mid.firstElementChild.style.bottom = g + "px";
    track.style.width = W + "px";
    let h = `<div class="j-ground" style="width:${W}px"></div>`;
    flags = D.stages.map((s, i) => ({ x: START + i * SP, s }));
    coins = [];
    flags.forEach((f, i) => {
      h += `<div class="j-flag" style="left:${f.x}px"><span class="cloth">${L(f.s.y)}</span></div>`;
      f.s.coins.forEach((c, k) => {
        const cx = f.x + 230 + k * 220, cy = g + (k === 1 ? 150 : 26);
        coins.push({ x: cx, y: cy, label: c, got: false, i: coins.length });
      });
    });
    coins.forEach(c => (h += `<div class="j-coin" data-c="${c.i}" style="left:${c.x}px;bottom:${c.y}px"></div>`));
    h += `<div class="j-gate" style="left:${gateX - 40}px">${gateSvg}</div>`;
    h += `<div class="j-player" id="jPlayer">${meeple}</div>`;
    track.innerHTML = h;
  }

  function show(html) { card.innerHTML = html; card.classList.add("show"); }
  function hide() { card.classList.remove("show"); }

  function startGame() {
    lastFocus = document.activeElement;
    J.hidden = false; open = true; document.body.style.overflow = "hidden";
    build();
    p = { x: 160, y: 0, vy: 0, face: 1 }; cam = 0; keys = { l: 0, r: 0 }; stage = -1; ended = false; collected = 0;
    coinsEl.textContent = "0"; help.classList.remove("gone"); hide();
    last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    $("#jClose").focus();
  }
  function close() {
    open = false; J.hidden = true; document.body.style.overflow = ""; cancelAnimationFrame(raf);
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  function finish() {
    if (ended) return; ended = true;
    const e = D.end;
    show(`<p class="yr">🏁 ${collected}/${coins.length} ${L({ en: "skills", he: "יכולות" })}</p><h3>${L(e.t)}</h3><p>${L(e.p)}</p>
      <div class="end-actions"><a class="btn btn-play" href="#contact" id="jEndContact">${L(e.a)}</a><button class="btn btn-ghost" id="jEndBack">${L(e.b)}</button></div>`);
    $("#jEndContact").addEventListener("click", () => close());
    $("#jEndBack").addEventListener("click", close);
    window.GY.unlock("journey"); window.GY.confetti();
  }

  function tick(now) {
    if (!open) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const dir = keys.r - keys.l;
    if (dir) { p.x += dir * SPEED * dt; p.face = dir; help.classList.add("gone"); }
    if (wheelBuf) { const m = Math.max(-SPEED * 1.8 * dt, Math.min(SPEED * 1.8 * dt, wheelBuf)); p.x += m; wheelBuf -= m; if (Math.abs(wheelBuf) < 1) wheelBuf = 0; p.face = m >= 0 ? 1 : -1; help.classList.add("gone"); }
    p.x = Math.max(40, Math.min(gateX + 60, p.x));
    p.vy -= G * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y === 0) p.vy = 0;

    const vw = innerWidth;
    cam += (Math.max(0, Math.min(W - vw, p.x - vw * 0.38)) - cam) * Math.min(1, dt * 8);
    track.style.transform = `translate3d(${-cam}px,0,0)`;
    mid.style.transform = `translate3d(${-cam * 0.55}px,0,0)`;
    far.style.transform = `translate3d(${-cam * 0.25}px,0,0)`;

    const pl = $("#jPlayer");
    pl.style.transform = `translate3d(${p.x - 23}px, ${-p.y}px, 0)`;
    pl.classList.toggle("run", !!(dir || wheelBuf) && p.y === 0);
    pl.classList.toggle("flip", p.face < 0);

    // coins
    const g = GROUND();
    coins.forEach(c => {
      if (c.got) return;
      const py = g + p.y + 30;
      if (Math.abs(c.x + 14 - p.x) < 30 && Math.abs(c.y + 14 - py) < 46) {
        c.got = true; collected++; coinsEl.textContent = collected;
        const el = track.querySelector(`[data-c="${c.i}"]`); el.classList.add("got");
        const pop = document.createElement("div"); pop.className = "j-pop"; pop.textContent = "+ " + L(c.label);
        pop.style.left = c.x - 10 + "px"; pop.style.bottom = c.y + 40 + "px"; track.appendChild(pop);
        setTimeout(() => pop.remove(), 1300);
      }
    });

    // stages
    let s = -1; flags.forEach((f, i) => { if (p.x >= f.x - 30) s = i; });
    if (s !== stage && !ended) {
      stage = s;
      track.querySelectorAll(".j-flag").forEach((f, i) => f.classList.toggle("hit", i <= s));
      if (s >= 0) { const st = flags[s].s; show(`<p class="yr">${L(st.y)}</p><h3>${L(st.t)}</h3><p>${L(st.p)}</p>`); } else hide();
    }
    prog.style.width = Math.min(100, (p.x / gateX) * 100) + "%";
    if (p.x >= gateX - 20) finish();
    raf = requestAnimationFrame(tick);
  }

  function jump() { if (p && p.y === 0) p.vy = JUMP; help.classList.add("gone"); }
  let wheelBuf = 0;
  J.addEventListener("wheel", e => { e.preventDefault(); wheelBuf += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 0.9; }, { passive: false });

  document.addEventListener("keydown", e => {
    if (!open) return;
    if (e.key === "Escape") { close(); return; }
    if (["ArrowRight", "d", "D"].includes(e.key)) { keys.r = 1; e.preventDefault(); }
    if (["ArrowLeft", "a", "A"].includes(e.key)) { keys.l = 1; e.preventDefault(); }
    if ([" ", "ArrowUp", "w", "W"].includes(e.key) && !(e.target.closest && e.target.closest("button,a"))) { jump(); e.preventDefault(); }
    if (e.key === "Tab") { // keep focus inside the dialog
      const f = [...J.querySelectorAll("button,a[href]")].filter(x => x.offsetParent);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); }
      else if (!e.shiftKey && i === f.length - 1) { f[0].focus(); e.preventDefault(); }
    }
  });
  document.addEventListener("keyup", e => {
    if (["ArrowRight", "d", "D"].includes(e.key)) keys && (keys.r = 0);
    if (["ArrowLeft", "a", "A"].includes(e.key)) keys && (keys.l = 0);
  });
  const hold = (btn, k) => {
    const on = e => { e.preventDefault(); keys[k] = 1; }, off = () => keys && (keys[k] = 0);
    btn.addEventListener("pointerdown", on); ["pointerup", "pointerleave", "pointercancel"].forEach(t => btn.addEventListener(t, off));
  };
  hold($("#jLeft"), "l"); hold($("#jRight"), "r");
  $("#jJump").addEventListener("pointerdown", e => { e.preventDefault(); jump(); });
  // Tap the world to walk toward that side
  world.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") return; const k = e.clientX > innerWidth / 2 ? "r" : "l"; keys[k] = 1; const up = () => { keys[k] = 0; removeEventListener("pointerup", up); }; addEventListener("pointerup", up); });

  $("#jClose").addEventListener("click", close);
  $("#jSkip").addEventListener("click", () => { p.x = gateX - 10; });
  $("#playBtn").addEventListener("click", startGame);
  $("#playBtn2").addEventListener("click", startGame);
  addEventListener("resize", () => { if (open) { const x = p.x; build(); p.x = x; stage = -1; } });
  document.addEventListener("gy:lang", () => { if (open) { build(); stage = -1; ended = false; collected = 0; coinsEl.textContent = "0"; } });
})();
