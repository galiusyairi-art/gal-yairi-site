(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Career timeline */
  $("#timeline").innerHTML = DATA.timeline.map(i => `
    <li class="tl${i.big ? " big" : ""}">
      <div class="tl-year">${i.y}</div>
      <div class="tl-body"><h3>${i.t}</h3><p class="org">${i.o}</p><p>${i.p}</p></div>
    </li>`).join("");

  /* Hero parallax: scroll + pointer (+ device tilt on phones) */
  const layers = [...$$(".scene .layer"), $("#meeple")];
  const copy = $(".hero-copy");
  let mx = 0, my = 0, tx = 0, ty = 0;
  if (!reduce) {
    addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      tx = (e.clientX / innerWidth - .5) * 2; ty = (e.clientY / innerHeight - .5) * 2;
    }, { passive: true });
    if (matchMedia("(hover:none)").matches) {
      addEventListener("deviceorientation", e => {
        if (e.gamma == null) return;
        tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
      }, { passive: true });
    }
    (function loop() {
      mx += (tx - mx) * .05; my += (ty - my) * .05;
      const sy = scrollY;
      if (sy < innerHeight * 1.2) {
        layers.forEach(l => {
          const d = +l.dataset.depth || 0, s = +(l.dataset.scroll || 0);
          l.style.transform = `translate3d(${-mx * d * 44}px, ${-my * d * 30 + sy * s}px, 0)`;
        });
        copy.style.transform = `translate3d(0, ${sy * .14}px, 0)`;
        copy.style.opacity = String(Math.max(0, 1 - sy / (innerHeight * .75)));
      }
      requestAnimationFrame(loop);
    })();
  }

  /* Nav */
  const nav = $("#nav"), links = $$(".nav nav a"), secs = links.map(a => $(a.getAttribute("href")));
  function onScroll() {
    nav.classList.toggle("solid", scrollY > 40);
    let cur = -1;
    secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * .4) cur = i; });
    links.forEach((a, i) => a.classList.toggle("on", i === cur));
  }
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $("#yr").textContent = new Date().getFullYear();

  /* The wink: Konami code opens the journey too */
  const seq = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
  let k = 0;
  document.addEventListener("keydown", e => {
    if (!$("#journey").hidden) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    k = key === seq[k] ? k + 1 : (key === seq[0] ? 1 : 0);
    if (k === seq.length) { k = 0; window.openJourney && window.openJourney(); }
  });
  console.log("%cGal Yairi", "font:600 20px Georgia;color:#D4AF5A", "\nThere is a meeple hiding in the hero. Or try ↑↑↓↓←→←→BA.");

  /* Gold dust, used once at the end of the journey */
  window.goldDust = function () {
    if (reduce) return;
    const c = document.createElement("canvas"); c.className = "confetti"; document.body.appendChild(c);
    const x = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.scale(dpr, dpr);
    const ps = Array.from({ length: 90 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .3,
      vx: (Math.random() - .5) * 9, vy: Math.random() * -9 - 2, r: Math.random() * 2.4 + .8, a: 1 }));
    let t = 0;
    (function f() {
      x.clearRect(0, 0, innerWidth, innerHeight);
      ps.forEach(p => { p.vy += .16; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.a = Math.max(0, 1 - t / 150);
        x.globalAlpha = p.a; x.fillStyle = "#E9D3A0"; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill(); });
      if (++t < 150) requestAnimationFrame(f); else c.remove();
    })();
  };
})();
