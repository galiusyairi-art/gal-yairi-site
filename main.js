(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  /* ---------- Language ---------- */
  const EN = {};
  $$("[data-i18n]").forEach(el => (EN[el.dataset.i18n] = el.innerHTML));
  EN["hero.name"] = $(".hero-name").innerHTML;
  let lang = store.get("gy-lang", (navigator.language || "").startsWith("he") ? "he" : "en");
  const L = v => (v && typeof v === "object" ? v[lang] ?? v.en : v);
  window.GY = { L, get lang() { return lang; } };

  function applyLang() {
    const he = lang === "he";
    document.documentElement.lang = he ? "he" : "en";
    document.documentElement.dir = he ? "rtl" : "ltr";
    $$("[data-i18n]").forEach(el => {
      const k = el.dataset.i18n;
      el.innerHTML = he ? (I18N.he[k] ?? EN[k]) : EN[k];
    });
    $(".hero-name").innerHTML = he ? I18N.he["hero.name"] : EN["hero.name"];
    const b = $("#langBtn");
    b.textContent = he ? "EN" : "עב";
    b.setAttribute("aria-label", he ? "English" : "עברית");
    renderTimeline(); renderTree(); renderAch();
    document.dispatchEvent(new CustomEvent("gy:lang"));
  }
  $("#langBtn").addEventListener("click", () => { lang = lang === "he" ? "en" : "he"; store.set("gy-lang", lang); applyLang(); });

  /* ---------- Timeline ---------- */
  function renderTimeline() {
    $("#timeline").innerHTML = DATA.timeline.map(i => `
      <li class="tl${i.big ? " big" : ""}">
        <div class="tl-year">${L(i.y)}</div>
        <div class="tl-body"><h3>${L(i.t)}</h3><p class="org">${L(i.o)}</p><p>${L(i.p)}</p></div>
      </li>`).join("");
  }

  /* ---------- Skill tree ---------- */
  let lit = new Set(store.get("gy-lit", []));
  let sel = null;
  function renderTree() {
    const t = DATA.tree;
    const el = $("#tree");
    el.innerHTML = `
      <svg class="tree-lines" aria-hidden="true"></svg>
      <div class="tree-root"><div class="hexnode">${L(t.root)}</div><small>${L(t.rootSub)}</small></div>
      ${t.branches.map((b, bi) => `
        <div class="branch" data-b="${bi}">
          <div class="branch-name">${L(b.n)}</div>
          ${b.nodes.map((n, ni) => {
            const id = bi + "-" + ni;
            return `<button class="node${lit.has(id) ? " lit" : ""}${sel === id ? " sel" : ""}" data-id="${id}" aria-pressed="${sel === id}">
              <i class="pip" aria-hidden="true">${lit.has(id) ? "✓" : ""}</i><span>${L(n.t)}</span></button>`;
          }).join("")}
        </div>`).join("")}`;
    $$(".node", el).forEach(btn => btn.addEventListener("click", () => pick(btn.dataset.id)));
    renderDetail();
    requestAnimationFrame(drawLines);
  }
  function renderDetail() {
    const d = $("#treeDetail");
    if (!sel) {
      d.className = "tree-detail empty";
      d.textContent = lang === "he" ? "בחרו יכולת כדי לפתוח אותה." : "Choose a skill to unlock it.";
      return;
    }
    const [bi, ni] = sel.split("-").map(Number);
    const n = DATA.tree.branches[bi].nodes[ni];
    const stars = "★".repeat(n.l) + "☆".repeat(5 - n.l);
    d.className = "tree-detail";
    d.innerHTML = `<div><h3>${L(n.t)}</h3><div class="lvl" aria-label="${n.l} / 5">${stars}</div></div>
      <div><p>${L(n.d)}</p><p class="earned">${lang === "he" ? "נרכש ב: " : "Earned at: "}${L(n.e)}</p></div>`;
  }
  function pick(id) {
    sel = id; lit.add(id); store.set("gy-lit", [...lit]);
    renderTree();
    const b = $(`.node[data-id="${id}"]`); b && b.focus({ preventScroll: true });
    if (lit.size >= 4) unlock("tree");
  }
  function drawLines() {
    const tree = $("#tree"), svg = $(".tree-lines", tree);
    if (!svg || getComputedStyle(svg).display === "none") return;
    const r = tree.getBoundingClientRect();
    const root = $(".tree-root .hexnode", tree).getBoundingClientRect();
    const sx = root.left + root.width / 2 - r.left, sy = root.bottom - r.top;
    let paths = "";
    $$(".branch", tree).forEach(br => {
      const nodes = $$(".node", br);
      const first = $(".branch-name", br).getBoundingClientRect();
      const tx = first.left + first.width / 2 - r.left, ty = first.top - r.top - 6;
      const anyLit = nodes.some(n => n.classList.contains("lit"));
      paths += `<path d="M${sx} ${sy} C ${sx} ${sy + 40}, ${tx} ${ty - 40}, ${tx} ${ty}" stroke="${anyLit ? "#D4AF5A" : "#1B2F4B"}" stroke-width="1.5" fill="none"/>`;
    });
    svg.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
    svg.setAttribute("width", r.width); svg.setAttribute("height", r.height);
    svg.innerHTML = paths;
  }
  addEventListener("resize", () => requestAnimationFrame(drawLines));

  /* ---------- Achievements ---------- */
  let got = new Set(store.get("gy-ach", []));
  function renderAch() {
    $("#achList").innerHTML = DATA.achievements.map(a => `
      <li class="${got.has(a.id) ? "got" : ""}"><span class="ic" aria-hidden="true">${a.ic}</span>
      <div><b>${got.has(a.id) || a.id !== "konami" ? L(a.t) : "???"}</b>${L(a.d)}</div></li>`).join("");
    const total = DATA.achievements.length, n = got.size;
    $("#hudCount").textContent = `${n}/${total}`;
    $("#hudLevel").textContent = 1 + n * 2;
    $("#hudFill").style.width = (n / total) * 100 + "%";
  }
  function toast(ic, small, big) {
    const t = document.createElement("div");
    t.className = "toast";
    t.innerHTML = `<span class="ic" aria-hidden="true">${ic}</span><div><small>${small}</small><b>${big}</b></div>`;
    $("#toasts").appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }
  function unlock(id) {
    if (got.has(id)) return;
    got.add(id); store.set("gy-ach", [...got]);
    const a = DATA.achievements.find(x => x.id === id);
    renderAch();
    const hud = $("#hudBtn"); hud.classList.remove("bump"); void hud.offsetWidth; hud.classList.add("bump");
    toast(a.ic, L(DATA.toast.got), L(a.t));
    if (got.size === DATA.achievements.length) setTimeout(() => { toast("🏆", "", L(DATA.toast.all)); confetti(); }, 900);
  }
  window.GY.unlock = unlock;

  const panel = $("#achPanel");
  $("#hudBtn").addEventListener("click", () => { panel.hidden = !panel.hidden; $("#hudBtn").setAttribute("aria-expanded", !panel.hidden); });
  $("#achClose").addEventListener("click", () => { panel.hidden = true; $("#hudBtn").focus(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) panel.hidden = true; });
  document.addEventListener("click", e => { if (!panel.hidden && !panel.contains(e.target) && !$("#hudBtn").contains(e.target)) panel.hidden = true; });

  // Section-reached achievements
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const id = e.target.dataset.ach;
    if (id === "vision" || id === "contact") unlock(id);
  }), { threshold: 0.35 });
  $$("[data-ach]").forEach(s => io.observe(s));
  setTimeout(() => unlock("start"), 1600);

  // Konami code
  const seq = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
  let kp = 0;
  document.addEventListener("keydown", e => {
    if (!$("#journey").hidden) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    kp = k === seq[kp] ? kp + 1 : (k === seq[0] ? 1 : 0);
    if (kp === seq.length) { kp = 0; unlock("konami"); confetti(); }
  });

  /* ---------- Confetti (gold) ---------- */
  function confetti() {
    if (reduce) return;
    const c = document.createElement("canvas"); c.className = "confetti";
    document.body.appendChild(c);
    const x = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.scale(dpr, dpr);
    const cols = ["#D4AF5A", "#E9D3A0", "#7FD6E6", "#EEE8DA"];
    const ps = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - .5) * 14, vy: Math.random() * -12 - 4,
      r: Math.random() * 6 + 3, a: Math.random() * 6, va: (Math.random() - .5) * .3, c: cols[Math.random() * 4 | 0]
    }));
    let t = 0;
    (function f() {
      x.clearRect(0, 0, innerWidth, innerHeight);
      ps.forEach(p => { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); });
      if (++t < 170) requestAnimationFrame(f); else c.remove();
    })();
  }
  window.GY.confetti = confetti;

  /* ---------- Hero parallax (scroll + pointer) ---------- */
  const layers = $$(".scene .layer");
  let mx = 0, my = 0, tx = 0, ty = 0, sy = scrollY;
  if (!reduce) {
    addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      tx = (e.clientX / innerWidth - .5) * 2; ty = (e.clientY / innerHeight - .5) * 2;
    }, { passive: true });
    if (window.DeviceOrientationEvent && matchMedia("(hover:none)").matches) {
      addEventListener("deviceorientation", e => {
        if (e.gamma == null) return;
        tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
      }, { passive: true });
    }
    (function loop() {
      mx += (tx - mx) * .06; my += (ty - my) * .06; sy = scrollY;
      if (sy < innerHeight * 1.2) {
        layers.forEach(l => {
          const d = +l.dataset.depth, s = +l.dataset.scroll;
          l.style.transform = `translate3d(${-mx * d * 40}px, ${-my * d * 30 + sy * s}px, 0)`;
        });
        $(".hero-copy").style.transform = `translate3d(0, ${sy * 0.12}px, 0)`;
        $(".hero-copy").style.opacity = String(Math.max(0, 1 - sy / (innerHeight * .8)));
      }
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- Nav state ---------- */
  const nav = $("#nav");
  const links = $$(".nav nav a");
  const secs = links.map(a => $(a.getAttribute("href")));
  function onScroll() {
    nav.classList.toggle("solid", scrollY > 40);
    let cur = null;
    secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * .4) cur = i; });
    links.forEach((a, i) => a.classList.toggle("on", i === cur));
  }
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  $("#yr").textContent = new Date().getFullYear();
  applyLang();
})();
