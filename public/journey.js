/* =====================================================================
   GAL YAIRI: THE JOURNEY
   A pixel-art side-scroller through four worlds, ending in a top-down
   boss fight against the Bureaucraken. Canvas 384x216, scaled up.
   ===================================================================== */
(() => {
  "use strict";
  const W = 384, H = 216, GROUND = 184;
  const $ = s => document.querySelector(s);
  const root = $("#journey"), stage = $("#jgStage"), cv = $("#jc"), ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Utilities ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingEnabled = false; return [c, x]; }
  function sprite(rows, pal) {
    const h = rows.length, w = Math.max(...rows.map(r => r.length)), [c, x] = makeCanvas(w, h);
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i, j, 1, 1); } }));
    return c;
  }
  function flipped(src) { const [c, x] = makeCanvas(src.width, src.height); x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0); return c; }
  function silhouette(src, col) { const [c, x] = makeCanvas(src.width, src.height); x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; }
  function mix(a, b, t) { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); return "#" + [16, 8, 0].map(s => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, t)).toString(16).padStart(2, "0")).join(""); }

  /* ---------- Audio: chiptune sound effects + background music ---------- */
  let ac = null, sfxBus = null, musBus = null, sfxOn = true, musOn = true;
  try { sfxOn = localStorage.getItem("gy-sfx") !== "0"; musOn = localStorage.getItem("gy-music") !== "0"; } catch {}
  const PULSE = {};
  function audio() {
    if (!ac) { try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      sfxBus = ac.createGain(); sfxBus.gain.value = sfxOn ? 1 : 0; sfxBus.connect(ac.destination);
      musBus = ac.createGain(); musBus.gain.value = musOn ? .55 : 0; musBus.connect(ac.destination);
      for (const d of [.125, .25, .5]) { const n = 32, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) im[k] = 2 / (k * Math.PI) * Math.sin(k * Math.PI * d); PULSE[d] = ac.createPeriodicWave(re, im); }
    } catch { ac = null; } }
    if (ac && ac.state === "suspended") ac.resume();
    return ac;
  }
  function osc(type, bus, f1, f2, t, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    if (PULSE[type]) o.setPeriodicWave(PULSE[type]); else o.type = type;
    o.frequency.setValueAtTime(f1, t); if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .005); g.gain.setValueAtTime(vol, t + Math.max(.006, dur * .7)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + .03);
  }
  let noiseBuf = null;
  function noiseHit(bus, t, dur, vol, hp = 0) {
    if (!noiseBuf) { const n = ac.sampleRate; noiseBuf = ac.createBuffer(1, n, n); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = noiseBuf;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    let node = s; if (hp) { const f = ac.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp; s.connect(f); node = f; }
    node.connect(g).connect(bus); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  }
  const tone = (f1, f2, dur, type = .5, vol = .06, delay = 0) => { if (!audio()) return; osc(type, sfxBus, f1, f2, ac.currentTime + delay, dur, vol); };
  const noise = (dur, vol = .08, hp = 0, delay = 0) => { if (!audio()) return; noiseHit(sfxBus, ac.currentTime + delay, dur, vol, hp); };
  const arp = (notes, step, type = .25, vol = .05, len = .12) => notes.forEach((f, i) => tone(f, f, len, type, vol, i * step));
  const sfx = {
    jump: () => tone(240, 660, .13, .25, .045),
    land: () => { tone(110, 60, .06, "triangle", .07); noise(.04, .03, 2000); },
    step: () => noise(.025, .018, 4000),
    gem: () => { tone(988, 988, .07, .25, .045); tone(1319, 1319, .14, .25, .045, .07); },
    card: () => { tone(659, 659, .09, "triangle", .07); tone(988, 988, .16, "triangle", .07, .09); },
    world: () => arp([392, 523, 659, 784, 1047], .07, .25, .05, .14),
    relic: () => { arp([523, 659, 784, 1047, 1319, 1568], .08, .25, .05, .18); tone(262, 262, .6, "triangle", .08, .1); },
    pod: () => { tone(70, 220, 1.5, "sawtooth", .03); noise(1.4, .025, 800); },
    liftoff: () => { tone(90, 500, 1.2, "sawtooth", .045); noise(1.2, .05, 300); },
    roar: () => { tone(160, 50, 1.2, "sawtooth", .09); tone(110, 40, 1.2, .125, .06, .1); noise(.9, .06, 200); },
    shoot: () => tone(1400, 500, .05, .125, .016),
    missile: () => { tone(300, 900, .22, "sawtooth", .03); noise(.25, .03, 1500); },
    paper: () => noise(.12, .025, 3000),
    ink: () => tone(500, 140, .12, .5, .025),
    tape: () => arp([880, 740, 620], .04, .125, .025, .06),
    bossHit: () => tone(200, 130, .045, .5, .014),
    drop: () => arp([1047, 1319, 1568], .05, .125, .03, .07),
    power: () => arp([660, 880, 1100, 1320], .05, "triangle", .08, .1),
    hurt: () => { tone(420, 90, .3, "sawtooth", .07); noise(.22, .08); },
    boom: () => { noise(.7, .15); tone(130, 35, .7, "triangle", .13); },
    pop: () => { noise(.12, .07); tone(200, 60, .15, "triangle", .06); },
    gameOver: () => arp([523, 494, 466, 440, 392, 349, 330, 262], .14, .5, .05, .18),
    victory: () => { arp([523, 523, 523, 659, 784, 659, 784, 1047], .11, .25, .055, .16); [262, 330, 392].forEach(f => tone(f, f, 1.1, "triangle", .06, .88)); },
    ui: () => tone(880, 1320, .05, .25, .03),
    djump: () => { tone(520, 1040, .1, .125, .04); noise(.06, .02, 5000); },
    crack: () => { noise(.08, .05, 2500); tone(300, 120, .08, .5, .02); },
    tick: () => tone(1800, 1800, .03, .125, .02),
    switchOn: () => { tone(200, 400, .15, "triangle", .08); arp([392, 494, 587, 784], .06, .25, .04, .1); },
    secret: () => { arp([784, 988, 1175, 1568, 1976, 2349], .06, .25, .05, .16); tone(196, 196, .8, "triangle", .07, .05); },
    flap: () => { noise(.05, .03, 3000); noise(.05, .025, 3000, .09); noise(.05, .02, 3000, .18); },
    hop: () => tone(300, 700, .08, "triangle", .04),
    meow: () => tone(700, 500, .22, .25, .03),
    phase: () => { tone(90, 50, 1, "sawtooth", .1); noise(.6, .08, 400); },
  };

  /* Music: a tiny tracker. One token per step: note, "-" hold, "." rest. Chords join notes with "+". */
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(n) { const m = /^([A-G])([#b]?)(-?\d)$/.exec(n); if (!m) return 0; const semi = NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (+m[3] + 1) * 12; return 440 * Math.pow(2, (semi - 69) / 12); }
  function voice(str, type, vol, mult = .92) {
    const tok = str.replace(/\|/g, " ").trim().split(/\s+/), ev = [];
    tok.forEach((t, i) => { if (t === "-" || t === ".") return; let len = 1; while (tok[i + len] === "-") len++; ev[i] = { f: t.split("+").map(freq), len }; });
    return { ev, n: tok.length, type, vol, mult };
  }
  const SONGS = {
    jungle: { bpm: 132, spb: 2, voices: [
      voice("E5 G5 A5 - G5 E5 D5 C5 | D5 E5 G5 - E5 - D5 - | E5 G5 A5 - C6 A5 G5 E5 | D5 - C5 - . . G4 - | E5 G5 A5 - G5 E5 D5 C5 | D5 E5 G5 - A5 - G5 - | C6 - A5 G5 E5 - D5 E5 | C5 - - - . . . .", .25, .05),
      voice("C3 . C3 G2 C3 . C3 G2 | F2 . F2 C3 F2 . G2 . | A2 . A2 E3 A2 . A2 E3 | G2 . G2 D3 G2 . G2 B2 | C3 . C3 G2 C3 . C3 G2 | F2 . F2 C3 F2 . G2 . | A2 . A2 E3 F2 . G2 . | C3 . G2 . C3 . . .", "triangle", .11, .8) ],
      drums: "k h s h k k s h" },
    glacier: { bpm: 96, spb: 2, voices: [
      voice("A4 C5 E5 A5 E5 C5 A4 C5 | F4 A4 C5 F5 C5 A4 F4 A4 | C5 E5 G5 C6 G5 E5 C5 E5 | G4 B4 D5 G5 D5 B4 G4 B4", .125, .028, .9),
      voice("E6 - - - D6 - C6 - | A5 - - - - - . . | G5 - - - C6 - B5 - | D6 - - - - - . .", "triangle", .06),
      voice("A2 - - - - - - - | F2 - - - - - - - | C3 - - - - - - - | G2 - - - - - - -", "triangle", .1) ],
      drums: "k . . . h . . . . . h . k . h ." },
    cyber: { bpm: 126, spb: 2, voices: [
      voice("B4 - E5 - G5 - F#5 E5 | . . E5 - D5 - B4 - | D5 - G5 - B5 - A5 G5 | F#5 - - - . . . . | B4 - E5 - G5 - B5 - | C6 - B5 - A5 - G5 - | A5 - G5 - F#5 - D5 - | E5 - - - . . . .", .25, .045),
      voice("E2 E3 E2 E3 E2 E3 E2 E3 | C2 C3 C2 C3 C2 C3 C2 C3 | G2 G3 G2 G3 G2 G3 G2 G3 | D2 D3 D2 D3 B1 B2 B1 B2 | E2 E3 E2 E3 E2 E3 E2 E3 | C2 C3 C2 C3 C2 C3 C2 C3 | D2 D3 D2 D3 D2 D3 D2 D3 | E2 E3 E2 E3 B1 B2 B1 B2", .5, .05, .7) ],
      drums: "k h s h k h s h k h s h k k s s" },
    // Johann Strauss II, The Blue Danube (1866, public domain). 8-bit waltz arrangement.
    vienna: { bpm: 168, spb: 1, voices: [
      voice("D4 D4 F#4 | A4 - - | A5 A5 - | F#5 F#5 - | D4 D4 F#4 | A4 - - | A5 A5 - | G5 G5 - | C#4 C#4 E4 | B4 - - | B5 B5 - | G5 G5 - | C#4 C#4 E4 | B4 - - | B5 B5 - | F#5 F#5 -", .25, .05),
      voice("D3 . . | D3 . . | D3 . . | D3 . . | D3 . . | D3 . . | A2 . . | A2 . . | A2 . . | A2 . . | A2 . . | A2 . . | A2 . . | A2 . . | D3 . . | D3 . .", "triangle", .12, .7),
      voice(". F#4+A4 F#4+A4 | . F#4+A4 F#4+A4 | . F#4+A4 F#4+A4 | . F#4+A4 F#4+A4 | . F#4+A4 F#4+A4 | . F#4+A4 F#4+A4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . C#4+G4 C#4+G4 | . F#4+A4 F#4+A4 | . F#4+A4 F#4+A4", .125, .018, .5) ],
      drums: "k h h" },
    boss: { bpm: 160, spb: 2, voices: [
      voice("D5 - F5 - A5 - G#5 A5 | Bb5 - A5 - F5 - D5 - | G5 - Bb5 - D6 - C6 Bb5 | A5 - - - C#6 - E6 - | D6 - A5 - F5 - D5 - | Bb5 - G5 - E5 - C#5 - | D5 - F5 - A5 - D6 - | C#6 - - - A5 - - -", .25, .045),
      voice("D2 D2 D3 D2 C3 D2 A2 D2 | Bb1 Bb1 Bb2 Bb1 A2 Bb1 F2 Bb1 | G1 G1 G2 G1 F2 G1 D2 G1 | A1 A1 A2 A1 C#3 A2 E2 A1 | D2 D2 D3 D2 C3 D2 A2 D2 | Bb1 Bb1 Bb2 Bb1 A2 Bb1 F2 Bb1 | G1 G1 G2 G1 A1 A1 A2 A1 | A1 A2 A1 A2 C#2 E2 G2 A2", .5, .05, .7) ],
      drums: "k h s h k k s h k h s h k s s s" },
    victory: { bpm: 120, spb: 2, voices: [
      voice("C5 E5 G5 C6 - - G5 - | A5 - F5 - C6 - - - | B5 - G5 - D6 - B5 - | C6 - - - - - . .", .25, .045),
      voice("C3 - G2 - C3 - G2 - | F2 - C3 - F2 - C3 - | G2 - D3 - G2 - D3 - | C3 - G2 - C3 - . .", "triangle", .1) ], drums: "k . h . s . h ." },
  };
  const music = { song: null, name: "", step: 0, next: 0, gain: null, timer: null };
  function playMusic(name) {
    if (!audio() || music.name === name) return;
    const old = music.gain; if (old) { old.gain.setTargetAtTime(0, ac.currentTime, .25); setTimeout(() => old.disconnect(), 1500); }
    music.name = name; music.song = SONGS[name] || null; music.step = 0; music.next = ac.currentTime + .1;
    if (!music.song) { music.gain = null; return; }
    music.gain = ac.createGain(); music.gain.gain.value = 0; music.gain.gain.setTargetAtTime(1, ac.currentTime, .3); music.gain.connect(musBus);
    if (!music.timer) music.timer = setInterval(scheduleMusic, 25);
  }
  function stopMusic() { if (music.gain) { const g = music.gain; g.gain.setTargetAtTime(0, ac.currentTime, .1); setTimeout(() => g.disconnect(), 800); } music.gain = null; music.song = null; music.name = ""; clearInterval(music.timer); music.timer = null; }
  function scheduleMusic() {
    const s = music.song; if (!s || !ac) return;
    const stepDur = 60 / s.bpm / s.spb;
    while (music.next < ac.currentTime + .15) {
      const t = music.next, i = music.step;
      for (const v of s.voices) { const e = v.ev[i % v.n]; if (e) for (const f of e.f) if (f) osc(v.type, music.gain, f, f, t, stepDur * e.len * v.mult, v.vol); }
      const d = s.drums.replace(/\s/g, ""), dc = d[i % d.length];
      if (dc === "k") osc("triangle", music.gain, 150, 40, t, .12, .16);
      if (dc === "s") noiseHit(music.gain, t, .1, .06, 1500);
      if (dc === "h") noiseHit(music.gain, t, .03, .025, 6000);
      music.next += stepDur; music.step++;
    }
  }

  /* ---------- Sprites ---------- */
  // Gal: swept-back dark hair, high forehead, light stubble, burgundy paisley shirt, grey trousers, brown oxfords.
  const GP = { K: "#140d10", H: "#2b1d17", h: "#4a3529", S: "#e9b496", s: "#c98f72", B: "#4a3428", b: "#a27a62", E: "#140d10", W: "#ffffff", m: "#9c4a44",
    R: "#8c2a3f", r: "#5f1a2c", p: "#701e34", L: "#3a2418", Y: "#c9a75a", N: "#7b8089", n: "#5b6068", O: "#6b3a1e", o: "#a0623a" };
  const head = [
    "......KKKKK.....",
    ".....KHHhHHK....",
    "....KHHHHhHHK...",
    "....KHSSSSHHK...",
    "...KHSSSSSSSHK..",
    "...KsSHHSSHHSK..",
    "...KsSWESSWESK..",
    "...KKSSSSSsSSK..",
    "....KbSSSSssbK..",
    "....KbbSmmSbbK..",
    ".....KbbbbbbK...",
    "......KSSsK.....",
  ];
  const torso = [
    "....KRRRRRRK....",
    "...KRRpRRRpRK...",
    "...KRRRRpRRRK...",
    "...KRrRpRRRrK...",
    "...KSKRRRRpKSK..",
    "....KRRRRRRK....",
    "....KLLLYLLK....",
  ];
  const legsIdle = ["....KNNnNNNK....", "....KNNKKNNK....", "....KNNK.KNNK...", "...KOoOK.KOoOK..", "...KKKKK.KKKKK.."];
  const legsRunA = ["....KNNNKNNK....", "...KNNK..KNNK...", "..KNNK....KNNK..", ".KOoOK....KOoOK.", ".KKKKK....KKKKK."];
  const legsRunB = ["....KNNNNNK.....", ".....KNNNK......", ".....KNNNK......", "....KOOoOOK.....", "....KKKKKKK....."];
  const legsJump = ["....KNNNNNNK....", "...KNNK.KNNNK...", "...KOOK..KOoOK..", "...KKK....KKKK..", "................"];
  const frame = legs => sprite([...head, ...torso, ...legs], GP);
  const GAL = { idle: frame(legsIdle), runA: frame(legsRunA), runB: frame(legsRunB), jump: frame(legsJump) };
  const GALL = Object.fromEntries(Object.entries(GAL).map(([k, v]) => [k, flipped(v)]));

  const RELIC_ART = [
    { rows: ["....YYYY....", "...YyyyyY...", "..YyGyyGyY..", "..YyyyyyyY..", "..YyyMMyyY..", "...YyyyyY...", "....YYYY....", "...YyyyyY...", "..YyyYYyyY..", "..YyyyyyyY..", ".YYYYYYYYYY.", "YYYYYYYYYYYY"],
      pal: { Y: "#b8862a", y: "#f2c94c", G: "#38d96b", M: "#6b4a12" } },
    { rows: ["..CCCCCCCC..", ".CccccccccC.", "CcWWWWWWWWcC", "CcWKWWWWKWcC", "CcWWWWWWWWcC", "CcWWWKKWWWcC", "CcWWWWWWWWcC", "CcWKWWWWKWcC", "CcWWWWWWWWcC", ".CccccccccC.", "..CCCCCCCC..", "............"],
      pal: { C: "#5fb8e0", c: "#bfeaff", W: "#f4fbff", K: "#1d3d6b" } },
    { rows: ["....MMMM....", "..MMmmmmMM..", ".MmmPPPPmmM.", ".MmPWWWWPmM.", "MmPWWPPWWPmM", "MmPWPCCPWPmM", "MmPWPCCPWPmM", "MmPWWPPWWPmM", ".MmPWWWWPmM.", ".MmmPPPPmmM.", "..MMmmmmMM..", "....MMMM...."],
      pal: { M: "#7a1fa2", m: "#c13fd6", P: "#ff4fb8", W: "#ffd1f0", C: "#2ef2ff" } },
    { rows: ["....GgGg....", "..gGgGgGgG..", ".GgYgGgYgGg.", ".gGgGgGgGgG.", "GgGgYgGgGgYg", "gGgGgGgGgGgG", ".WWWWWWWWWW.", ".WKWWWWWWKW.", ".WKWWWWWWKW.", ".WWWWDDWWWW.", ".WWWWDDWWWW.", "LLLLLLLLLLLL"],
      pal: { G: "#d4a640", g: "#f2d27a", Y: "#fff3b0", W: "#efe6d2", K: "#9a8f7a", D: "#3a2f28", L: "#8a7f6a" } },
  ];
  const RELICS = RELIC_ART.map(r => sprite(r.rows, r.pal));
  const RELIC_SIL = RELICS.map(r => silhouette(r, "#2a3a55"));

  // Top-down ship: gold hull, burgundy wings (Gal's shirt), Gal in the cockpit.
  const SHIP = sprite([
    ".......Y.......",
    "......YyY......",
    "......YyY......",
    ".....YcccY.....",
    ".....YcSHY.....",
    "....YYcBcYY....",
    "...RYyyyyyYR...",
    "..RRYyRRRyYRR..",
    ".RRrYyyyyyYrRR.",
    "RRr.YyRRRyY.rRR",
    "Rr..YYyyyYY..rR",
    "R....YKKKY....R",
    ".....K...K.....",
  ], { Y: "#b8862a", y: "#f2d27a", c: "#7fd6e6", S: "#e3a98a", H: "#2b1d17", B: "#3b2a22", R: "#8c2a3f", r: "#5f1a2c", K: "#3a3f4f" });

  const POD = sprite([
    "...........YYYYYY...........",
    ".........YYyyyyyyYY.........",
    "........YyyccccccyyY........",
    ".......YyccWcccccccyY.......",
    ".......YycccccccccccY.......",
    "....RRRYYYYYYYYYYYYYYRRR....",
    "..RRrrrrrrrrrrrrrrrrrrrrRR..",
    ".RrrYYrrYYrrYYrrYYrrYYrrrrR.",
    ".RrrrrrrrrrrrrrrrrrrrrrrrrrR",
    "..RRRRRRRRRRRRRRRRRRRRRRRR..",
    "....KK..............KK......",
    "...KK................KK.....",
    "..KK..................KK....",
  ], { Y: "#b8862a", y: "#f2d27a", c: "#7fd6e6", W: "#ffffff", R: "#8c2a3f", r: "#a63a52", K: "#3a3f4f" });

  /* Pixel icons for the questions, the compass and the summary */
  const IP = { K: "#140d10", P: "#ff8fc8", p: "#c75a96", R: "#ff4a5e", r: "#b02a3c", S: "#e3a98a", s: "#bf7f66", Y: "#f2d27a", y: "#b8862a", W: "#ffffff", C: "#7fd6e6", c: "#2a8fb0", G: "#5fd0ff", g: "#1f6f9e", B: "#2b2650" };
  const ICON_ART = {
    architect: [".....KKKK....", "...KKPPPPKK..", "..KPPpPPpPPK.", ".KPpPPPPpPPPK", ".KPPPpPPPPpPK", "KPpPPPPpPPPPK", "KPPPpPPPPpPPK", ".KPPPPpPPPPK.", ".KPpPPPPpPPK.", "..KKPPPPKKK..", "....KsK......", "....KsK......", "....KKK......"],
    mentor: ["..KK.....KK..", ".KRRK...KRRK.", "KRWRRK.KRRRRK", "KRWRRRKRRRRRK", "KRRRRRRRRRRRK", "KRRRRRRRRRRrK", ".KRRRRRRRRrK.", "..KRRRRRRrK..", "...KRRRRrK...", "....KRRrK....", ".....KrK.....", "......K......", "............."],
    pragmatist: ["..KKKK.......", ".KSSSSK......", ".KSSsSK......", ".KSSSSK......", "..KSSK...KK..", "..KSSK..KSSK.", "..KSSKKKSSSSK", "..KSSSSSSsSSK", "..KSSSSSSSSSK", "..KSSSSSSSSK.", "...KKSSSSKK..", ".....KKKK....", "............."],
    gem: [".....K.....", "....KGK....", "...KWGGK...", "..KWGGGgK..", ".KGGGGGggK.", "KGGGGGGgggK", ".KgGGGGggK.", "..KgGGggK..", "...KgggK...", "....KgK....", ".....K....."],
    relic: ["KKKKKKKKKK.", "KYYYYYYYYK.", "KYYyyyyYYKK", "KYYYYYYYYKY", ".KYYYYYYK.K", "..KYYYYK.K.", "...KYYKKK..", "....KYK....", "...KKYKK...", "..KYYYYYK..", "..KKKKKKK.."],
    clock: ["...KKKKK...", "..KWWWWWK..", ".KWWWKWWWK.", "KWWWWKWWWWK", "KWWWWKWWWWK", "KWWWWKKKWWK", "KWWWWWWWWWK", "KWWWWWWWWWK", ".KWWWWWWWK.", "..KWWWWWK..", "...KKKKK..."],
    heart: [".KK...KK.", "KRRK.KRRK", "KRWRKRRRK", "KRRRRRRRK", ".KRRRRRK.", "..KRRRK..", "...KRK...", "....K...."],
  };
  /* Theatre masks: one expression per answer, drawn on a shared base */
  const MASK_BASE = ["...KKKKKKKKK...", "..KWWWWWWWWwK..", ".KWWWWWWWWWWwK.", ".KWWWWWWWWWWwK.", "KWWWWWWWWWWWWwK", "KWWWWWWWWWWWWwK", "KWWWWWWWWWWWWwK", "KWWWWWWWWWWWwwK", ".KWWWWWWWWWWwK.", ".KWWWWWWWWWWwK.", ".KWWWWWWWWWwwK.", "..KWWWWWWWWwK..", "...KWWWWWWwK...", "....KKWWwKK....", "......KKK......"];
  const r = (y, a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, y]);
  const EYES = { open: [...r(5, 3, 5), ...r(5, 9, 11), [4, 4], [10, 4]], shut: [[4, 4], [10, 4], [3, 5], [5, 5], [9, 5], [11, 5]], wide: [...r(4, 3, 5), ...r(5, 3, 5), ...r(4, 9, 11), ...r(5, 9, 11)], narrow: [...r(5, 3, 5), ...r(5, 9, 11)] };
  const MOODS = {
    happy: { e: "shut", b: [[2, 3], [3, 2], [4, 2], [5, 3], [9, 3], [10, 2], [11, 2], [12, 3]], m: [...r(9, 4, 10), ...r(10, 5, 9), ...r(11, 6, 8)], c: { P: [[2, 7], [12, 7]] } },
    sad: { e: "open", b: [[2, 3], [3, 3], [4, 2], [5, 2], [9, 2], [10, 2], [11, 3], [12, 3]], m: [...r(9, 6, 8), ...r(10, 5, 9), ...r(11, 4, 10)], c: { C: [[4, 6], [4, 7], [3, 8]] } },
    angry: { e: "narrow", b: [[2, 2], [3, 2], [4, 3], [5, 3], [9, 3], [10, 3], [11, 2], [12, 2]], m: [...r(9, 4, 10), [4, 10], [6, 10], [8, 10], [10, 10], ...r(11, 4, 10)], c: { R: [[2, 7], [3, 7], [11, 7], [12, 7]] } },
    calm: { e: "shut", b: [...r(2, 3, 5), ...r(2, 9, 11)], m: [...r(10, 5, 9)] },
    surprised: { e: "wide", b: [[3, 2], [4, 1], [5, 2], [9, 2], [10, 1], [11, 2]], m: [...r(9, 6, 8), [5, 10], [9, 10], ...r(11, 6, 8)] },
    worried: { e: "open", b: [[2, 3], [3, 3], [4, 2], [5, 2], [9, 2], [10, 2], [11, 3], [12, 3]], m: [[4, 10], [5, 9], [6, 10], [7, 9], [8, 10], [9, 9], [10, 10]] },
    determined: { e: "narrow", b: [...r(3, 2, 5), ...r(3, 9, 12)], m: [...r(10, 4, 10), [4, 11], [10, 11]] },
    sly: { e: "narrow", b: [[2, 3], [3, 2], [4, 2], [5, 2], ...r(3, 9, 12)], m: [...r(10, 4, 8), [9, 9], [10, 8]], c: { P: [[12, 7]] } },
  };
  for (const [k, m] of Object.entries(MOODS)) {
    const g = MASK_BASE.map(row => row.split(""));
    for (const [x, y] of [...EYES[m.e], ...m.b, ...m.m]) g[y][x] = "K";
    for (const [col, pts] of Object.entries(m.c || {})) for (const [x, y] of pts) g[y][x] = col;
    ICON_ART["mask_" + k] = g.map(row => row.join(""));
  }
  const MP = Object.assign({}, IP, { W: "#f4ecd8", w: "#c9b78f", P: "#ff8fb0", C: "#7fd6e6", R: "#ff4a5e" });
  const ICON = Object.fromEntries(Object.entries(ICON_ART).map(([k, rows]) => [k, sprite(rows, k.startsWith("mask_") ? MP : IP).toDataURL()]));
  const ICON_IMG = {}; for (const [k, src] of Object.entries(ICON)) { const im = new Image(); im.src = src; ICON_IMG[k] = im; }
  const TYPE_MOOD = { architect: "determined", mentor: "happy", explorer: "surprised", pragmatist: "calm" };
  const ico = (k, cls = "px") => k === "explorer" ? `<img class="${cls}" src="${ICON.mask_surprised}" alt="">` : `<img class="${cls}" src="${ICON[k]}" alt="">`;

  /* Wildlife sprites: [idle A, idle B, move] */
  const AP = { K: "#141018", k: "#2a2433", g: "#4a4458", Y: "#f2c94c", W: "#f4f4f4", w: "#cfd6e0", O: "#f08a2a", G: "#3f9a3a", L: "#7fd06a", P: "#ff4fb8", C: "#2ef2ff", B: "#8a8f9e", b: "#6a7080", R: "#c0403a" };
  const ANIM = {
    crow: [["...KK....", "..KKYK...", ".KKKKKO..", "KKKKKK...", ".KKKKK...", "..K..K..."], [".........", "...KK....", "..KKYK...", ".KKKKKKO.", "KKKKKK...", "..K..K..."], ["K.......K", "KK..KK.KK", ".KKKKYKK.", "..KKKKO..", "...KK....", "........."]],
    frog: [["..L.L..", ".LGLGL.", "LLLLLLL", "GLLLLLG", "G.G.G.G"], ["..L.L..", ".LGLGL.", "LLYYYLL", "GLLLLLG", "G.G.G.G"], ["..L.L..", ".LGLGLL", "LLLLLL.", ".GL..LG", "G.....G"]],
    penguin: [["..KK...", ".KWYK..", ".KWWKO.", "KKWWK..", "KKWWKK.", ".KWWK..", ".O..O.."], [".KK....", "KWYK...", "KWWKO..", "KKWWK..", "KKWWKK.", ".KWWK..", "..O.O.."], ["...........", "...........", "....KKKKK..", ".KKKWWWWYKO", "OKKWWWWWWK.", "...........", "..........."]],
    hare: [[".W.W....", ".W.W....", ".WWWW...", "WWKWW...", ".WWWWWW.", ".WWWWWWW", "..W..W.."], [".W.W....", ".W.W....", ".WWWW...", "WWKWW...", ".WWWWWW.", ".WWWWWWW", ".W...W.."], ["........", "W.W.....", "WWWWWWW.", "WKWWWWWW", ".WWWWWWW", "W......W", "........"]],
    cat: [["K.K.......", "KKK.......", "KCK.....K.", "KKKKKKK.K.", ".KKKKKKKK.", ".K.K..K.K."], ["K.K.......", "KKK.......", "KCK......K", "KKKKKKK..K", ".KKKKKKKK.", ".K.K..K.K."], [".......K.K", "........KK", "KKKKKKKKCK", "KKKKKKKKK.", "K.......K.", ".........."]],
    pigeon: [["..BB...", ".BBKB..", "bBBBBO.", "bbBBB..", ".bBBB..", "..O.O.."], [".......", "..BB...", ".BBKB..", "bBBBBBO", "bbBBB..", "..O.O.."], ["B.....B", "BB.B.BB", ".BBBKB.", "..BBBO.", "...B...", "......."]],
  };
  const ANIMS = Object.fromEntries(Object.entries(ANIM).map(([k, fr]) => [k, fr.map(f => sprite(f, AP))]));
  const ANIMSL = Object.fromEntries(Object.entries(ANIMS).map(([k, fr]) => [k, fr.map(flipped)]));
  const FLEE = { crow: "fly", pigeon: "fly", frog: "hop", hare: "hop", penguin: "slide", cat: "leap" };
  // What an animal does when its escape route runs into a hazard. Three options per pair; each run picks one.
  const REACT = {
    crow: { river: ["skim", "rideCroc", "snapEscape"], thorns: ["flyup", "perch", "leap"] },
    frog: { river: ["swim", "rideCroc", "snapEscape"], thorns: ["leap", "balk", "prick"] },
    penguin: { icicle: ["bonk", "dodge", "skate"] },
    hare: { icicle: ["dodge", "bonk", "skate"] },
    cat: { laser: ["pounce", "zap", "waitOff"] },
    pigeon: { laser: ["flyup", "zap", "waitOff"], vent: ["rideSteam", "flyup", "balk"] },
  };

  /* ---------- Worlds ---------- */
  const WORLDS = [
    { key: "jungle", name: "The Jungle", years: "2012–2015", len: 1450, gem: ["#2fd06b", "#a8ffc4", "#14803d"],
      relic: { name: "Idol of Curiosity", text: "Why do people want to learn? The question behind everything since." },
      milestones: [
        { x: 260, y: "2012", t: "Ben-Gurion University", p: "B.A. in Education and Behavioral Science, with psychology and the science of learning at its core." },
        { x: 600, y: "2014", t: "Complex systems", p: "UX and data architecture for high-stakes software, including military command and control." },
        { x: 1020, y: "2015", t: "Senior UX/UI designer", p: "Gaming, finance, defence, medical and mobile products." } ],
      skills: ["Psychology", "Motivation psychology", "Learning science", "Education science", "Behavioral research", "UX design", "Data architecture", "Complex systems"] },
    { key: "glacier", name: "The Glacier", years: "2016–2018", len: 1450, gem: ["#5fd0ff", "#e6f9ff", "#1f6f9e"],
      relic: { name: "The Frozen Die", text: "Game design, preserved: the craft of making people want the next round." },
      milestones: [
        { x: 150, y: "2016", t: "Founder, WeMake", p: "First venture: gamification in education, built from concept to launch." },
        { x: 600, y: "2017", t: "Game designer", p: "Educational games, storytelling and board games. Training teachers to play with purpose." },
        { x: 1020, y: "2018", t: "Head of the UX/UI program", p: "Founded the program at IAC College and became its lead lecturer." } ],
      skills: ["Gamification", "Motivation by design", "Game design", "Digital learning", "Storytelling", "Motivation in education", "Teaching", "Curriculum design"] },
    { key: "cyber", name: "Cyber City", years: "2019–2024", len: 1450, gem: ["#ff4fb8", "#ffd1f0", "#8c1a63"],
      relic: { name: "The Neural Core", text: "Products, capital and institutions, wired together." },
      milestones: [
        { x: 150, y: "2019", t: "Founder, Edventure", p: "Second venture, backed by two investors and the Israeli Ministry of Education." },
        { x: 600, y: "2023", t: "Vice President, VIScool", p: "Education startup, Israel." },
        { x: 1020, y: "2024", t: "Deputy Director, IAC College", p: "Co-leading an academic institution: programs, people, operations." } ],
      skills: ["EdTech products", "Digital education", "Motivation through digital", "AI products", "Fundraising", "Capital markets", "Institutional management", "Operations"] },
    { key: "vienna", name: "Vienna", years: "2026", len: 1900, chase: 900, gem: ["#f2c94c", "#fff3b0", "#9c7420"],
      relic: { name: "The Golden Laurel", text: "Vienna. The next level starts here." },
      milestones: [ { x: 150, y: "2026", t: "CEO & Managing Director", p: "WIScool GmbH, an education-technology R&D company in Vienna." } ],
      skills: ["Executive leadership", "Strategy", "R&D management", "Motivating teams", "European markets"] },
  ];
  /* Questions between worlds: no right answer, four distinct directions of thought.
     Each option maps to one compass direction. */
  const QUESTIONS = [
    { q: "A student aces every test but has stopped asking questions. What worries you most?",
      o: [ { t: "The system rewards answers, not questions.", k: "architect", m: "angry" },
           { t: "No adult has noticed.", k: "mentor", m: "sad" },
           { t: "Nothing yet. Curiosity will return.", k: "pragmatist", m: "calm" },
           { t: "They learned being wrong is costly.", k: "explorer", m: "worried" } ] },
    { q: "You can change one thing about how school feels to students. What do you change?",
      o: [ { t: "They choose what to learn.", k: "explorer", m: "surprised" },
           { t: "They see their own progress.", k: "pragmatist", m: "calm" },
           { t: "No one feels invisible.", k: "mentor", m: "happy" },
           { t: "Their work solves real problems.", k: "architect", m: "determined" } ] },
    { q: "AI can now tutor every student, one to one. What becomes the teacher's main job?",
      o: [ { t: "Motivating, the human bond.", k: "mentor", m: "happy" },
           { t: "Designing what AI cannot.", k: "architect", m: "determined" },
           { t: "Asking questions that provoke.", k: "explorer", m: "sly" },
           { t: "Still teaching. AI is a tool.", k: "pragmatist", m: "calm" } ] },
    { q: "Unlimited budget, one decision for a whole school system. What do you fund?",
      o: [ { t: "Better-paid teachers, smaller classes.", k: "mentor", m: "sad" },
           { t: "Drop most tests and fixed curriculum.", k: "explorer", m: "happy" },
           { t: "Real-time data on every child.", k: "architect", m: "determined" },
           { t: "Everything before age six.", k: "pragmatist", m: "worried" } ] },
  ];
  const COMPASS = {
    architect: { name: "The Architect", line: "You see education as a system worth redesigning." },
    mentor: { name: "The Mentor", line: "You believe learning travels through relationships." },
    explorer: { name: "The Explorer", line: "You trust learners to find their own way." },
    pragmatist: { name: "The Pragmatist", line: "You build strong foundations before anything else." },
  };
  const VAULT = [
    "Curiosity is not a personality trait. It is what happens when a question is just hard enough.",
    "A good game never tells you to have fun. It gives you a reason to try once more.",
    "Technology should take the paperwork, never the relationship.",
    "Leadership in education is mostly removing what stands between good people and their students.",
  ];
  const RANKS = [ { min: 17000, r: "S", t: "Visionary" }, { min: 13000, r: "A", t: "Strategist" }, { min: 9000, r: "B", t: "Practitioner" }, { min: 0, r: "C", t: "Apprentice" } ];
  const rankOf = s => RANKS.find(x => s >= x.min);
  const fmt = n => Math.round(n).toLocaleString("en");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let LEVEL_END = 0;
  WORLDS.forEach(w => { w.x0 = LEVEL_END; LEVEL_END += w.len; w.relicX = w.x0 + w.len - 120; });
  const worldAt = x => { for (let i = 0; i < WORLDS.length; i++) if (x < WORLDS[i].x0 + WORLDS[i].len) return i; return WORLDS.length - 1; };

  const SECRETS = ["Secret: Curiosity", "Secret: Resilience", "Secret: Systems thinking", "Secret: Vision"];
  const P = (x, y, w, world, o = {}) => Object.assign({ x, y, w, world, bx: x, by: y, dx: 0, dy: 0, type: "static", ax: 0, ay: 0, sp: 1, ph: 0 }, o);
  let level_wheel = null;
  function buildLevel() {
    const gems = [], plats = [], switches = [], animals = [], hazards = [];
    const rr = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rr(a, b + 1));
    const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = ri(0, i); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    const HZ = [["river", "thorns"], ["icicle"], [], ["vent", "vent"]];
    WORLDS.forEach((w, wi) => {
      const n = w.skills.length, a = w.x0 + (wi === 0 ? 320 : 150), b = w.relicX - 330 - (w.chase || 0), slot = (b - a) / n;
      // same ingredients every run, new recipe each time: every kind appears, order and details are random
      const kinds = shuffle([0, 1, 2, 3, 4, ...Array.from({ length: Math.max(0, n - 5) }, () => [0, 1, 2, 4][ri(0, 3)])]).slice(0, n);
      if (!kinds.includes(1)) kinds[ri(0, n - 1)] = 1;
      let spiked = false;
      w.skills.forEach((s, i) => {
        const x = Math.round(a + slot * (i + .5) + rr(-slot * .16, slot * .16)), kind = kinds[i]; let gx = x, gy = GROUND - ri(48, 58);
        if (kind === 1) { const h = ri(54, 64), pl = P(x - 14, GROUND - h, 28, wi); plats.push(pl); gy = GROUND - h - 24;
          if (!spiked && (Math.random() < .5 || kinds.lastIndexOf(1) === i)) { spiked = true; pl.spike = Math.random() < .5 ? "l" : "r"; } }
        if (kind === 2) { plats.push(P(x - 16, GROUND - ri(42, 50), 32, wi, { type: "move", ax: ri(36, 54), sp: rr(.8, 1.15) + wi * .08, ph: rr(0, 6) })); gy = GROUND - ri(94, 102); }
        if (kind === 3) { const f = Math.random() < .5 ? 1 : -1, st = [[-46, -32, 16], [-16, -64, 16], [14, -96, 18]];
          st.forEach(([dx, dy, ww]) => plats.push(P(f > 0 ? x + dx : x - dx - ww, GROUND + dy + ri(-3, 3), ww, wi))); gy = GROUND - 120; gx = x + 23 * f; }
        if (kind === 4) { const h = ri(56, 64); plats.push(P(x - 14, GROUND - h, 28, wi, { type: "move", ay: ri(30, 40), sp: rr(.7, .95), ph: rr(0, 6) })); gy = GROUND - h - 62; }
        gems.push({ x: gx, y: gy, label: s, world: wi, got: false, phase: Math.random() * 6, kind, sx: x });
      });
      // two dangers per world, in the gaps between gems (never under a staircase or by the cracked sign)
      const gaps = [];
      for (let i = 0; i < n - 1; i++) { const g1 = gems[gems.length - n + i], g2 = gems[gems.length - n + i + 1], mid = (g1.sx + g2.sx) / 2;
        if (g1.kind === 3 || g2.kind === 3) continue; if (wi === 0 && Math.abs(mid - (w.x0 + 260)) < 60) continue; if (g2.sx - g1.sx < 56) continue; gaps.push(mid); }
      shuffle(gaps).slice(0, HZ[wi].length).forEach((mid, k) => {
        const type = HZ[wi][k], wdt = { river: 40, thorns: 22, crevasse: 34, icicle: 10, laser: 38, vent: 14 }[type];
        hazards.push({ type, world: wi, x: Math.round(mid - wdt / 2), w: wdt, t: rr(0, 3), st: 0, y: 0, vy: 0 });
      });
      // The secret: one gem you can always see, and a puzzle to reach it
      const sx = w.relicX - 190 - (w.chase || 0), steps = [[-40, -36], [-6, -66], [28, -96], [62, -124]];
      if (wi === 0) { // a hidden vine stair, revealed by a stone switch on a high ledge
        plats.push(P(sx - 92, GROUND - 58, 22, wi)); switches.push({ x: sx - 81, y: GROUND - 58, world: wi, t: 0 });
        steps.forEach(([dx, dy], k) => plats.push(P(sx + dx, GROUND + dy, 18, wi, { type: "hidden", sw: 0, k })));
        gems.push({ x: sx + 71, y: GROUND - 150, label: SECRETS[0], world: wi, secret: true, got: false, phase: 0 });
      }
      if (wi === 1) { // ice that cracks under your feet: keep moving
        steps.forEach(([dx, dy]) => plats.push(P(sx + dx, GROUND + dy, 18, wi, { type: "crumble", st: 0 })));
        gems.push({ x: sx + 71, y: GROUND - 150, label: SECRETS[1], world: wi, secret: true, got: false, phase: 0 });
      }
      if (wi === 2) { // neon steps that blink in sequence: find the rhythm
        steps.forEach(([dx, dy], k) => plats.push(P(sx + dx, GROUND + dy, 18, wi, { type: "blink", per: 2.4, off: k * .6 })));
        gems.push({ x: sx + 71, y: GROUND - 150, label: SECRETS[2], world: wi, secret: true, got: false, phase: 0 });
      }
      if (wi === 3) { // ride the Riesenrad gondolas to the top
        const cx = sx + 20, cy = GROUND - 82; level_wheel = { cx, cy, r: 44, world: wi, x0: cx, y0: cy, st: "idle", t: 0, rot: 0, v: 0, vy: 0 };
        // the escape run: canals, steam and spiked railings, shuffled every game
        let hx = cx + 150; const end = w.relicX - 70, types = ["canal", "vent", "fence"];
        while (hx < end - 40) { const type = types[ri(0, 2)], wd = { canal: ri(26, 34), vent: 14, fence: ri(18, 22) }[type];
          hazards.push({ type, world: wi, x: Math.round(hx), w: wd, t: rr(0, 3), st: 0, y: 0, vy: 0, chase: true }); hx += wd + ri(130, 190); }
        for (let k = 0; k < 4; k++) plats.push(P(cx, cy, 16, wi, { type: "wheel", cx, cy, r: 44, ph: k * Math.PI / 2, sp: .5 }));
        gems.push({ x: cx, y: cy - 74, label: SECRETS[3], world: wi, secret: true, got: false, phase: 0 });
      }
    });
    // Wildlife: approach and they run
    const A = (type, x, y, world, extra) => { for (const h of hazards) if (x > h.x - 20 && x < h.x + h.w + 20) x = h.x + h.w + 30; animals.push(Object.assign({ type, x, y, world, state: "idle", t: Math.random() * 3, vx: 0, vy: 0, face: -1, ground: y }, extra)); };
    A("crow", WORLDS[0].x0 + 260 + 6, GROUND - 44, 0);
    A("frog", WORLDS[0].x0 + 760, GROUND, 0);
    A("penguin", WORLDS[1].x0 + 520, GROUND, 1); A("hare", WORLDS[1].x0 + 1000, GROUND, 1);
    A("cat", WORLDS[2].x0 + 420, GROUND, 2); A("pigeon", WORLDS[2].x0 + 940, GROUND, 2);
    A("pigeon", WORLDS[3].x0 + 300, GROUND, 3); A("pigeon", WORLDS[3].x0 + 318, GROUND, 3, { face: 1 }); A("pigeon", WORLDS[3].x0 + 600, GROUND, 3);
    for (const a of animals) { a.react = {}; for (const [hz, opts] of Object.entries(REACT[a.type] || {})) a.react[hz] = opts[Math.floor(Math.random() * opts.length)]; }
    return { gems, plats, switches, animals, hazards };
  }
  function platActive(p, t) {
    if (p.type === "wheel" && level_wheel.st !== "idle") return false;
    if (p.type === "hidden") return level.switches[p.sw].t > 0;
    if (p.type === "blink") return ((t + p.off) % p.per) < p.per * .5;
    if (p.type === "crumble") return p.st < 2;
    return true;
  }
  function updatePlats(t, dt) {
    for (const p of level.plats) {
      const ox = p.x, oy = p.y;
      if (p.type === "move") { p.x = p.bx + Math.sin(t * p.sp + p.ph) * p.ax; p.y = p.by + Math.sin(t * p.sp + p.ph) * p.ay; }
      if (p.type === "wheel") { const wv = level_wheel, a = wv.st === "roll" || wv.st === "done" ? wv.rot + p.ph : t * p.sp + p.ph; p.x = wv.cx + (wv.jx || 0) + Math.cos(a) * p.r - p.w / 2; p.y = wv.cy + Math.sin(a) * p.r; }
      if (p.type === "crumble") { if (p.st === 1 && (p.tm -= dt) <= 0) { p.st = 2; p.tm = 3; p.fall = 0; sfx.crack(); } else if (p.st === 2) { p.fall += dt * 140; if ((p.tm -= dt) <= 0) { p.st = 0; p.fall = 0; } } }
      p.dx = p.x - ox; p.dy = p.y - oy;
    }
    for (const s of level.switches) if (s.t > 0) { const was = s.t; s.t -= dt; if (s.t < 2.2 && Math.floor(s.t * 4) !== Math.floor(was * 4)) sfx.tick(); }
  }


  /* ---------- Cyber City: two cyber-ninjas fight across the rooftops (background layer, parallax .5) ---------- */
  const PAR = .5;
  function newWar() {
    const w = WORLDS[2], roofs = []; let x = (w.x0 - 260) * PAR;
    while (x < (w.x0 + w.len + 300) * PAR) { const rw = 46 + Math.random() * 54, top = 82 + Math.round(Math.random() * 26);
      const win = []; for (let wy = top + 6; wy < 170; wy += 9) for (let wx = 5; wx < rw - 6; wx += 8) win.push({ x: wx, y: wy, on: Math.random() < .55, broken: 0, c: Math.random() < .5 ? "#ffd86a" : "#2ef2ff" });
      roofs.push({ x: Math.round(x), w: Math.round(rw), top, win }); x += rw + 10 + Math.random() * 14; }
    const mk = (c, x) => ({ x, y: 60, vy: 0, vx: 0, c, face: 1, cd: 1 + Math.random(), tgt: x, air: true, flip: 0, hidden: true });
    return { roofs, ninjas: [mk("#ff4fb8", w.x0 * PAR + 60), mk("#2ef2ff", w.x0 * PAR + 200)], bolts: [], booms: [], glass: [], heli: null, heliIn: 99, strays: [], strayIn: 1.5, sndCd: 0, phase: "wait", st: 0 };
  }
  const roofAt = (war, x) => war.roofs.find(r => x >= r.x && x <= r.x + r.w);
  function boom(war, x, y, big) {
    war.booms.push({ x, y, t: 0, big });
    for (const r of war.roofs) if (x > r.x - 12 && x < r.x + r.w + 12) for (const wn of r.win) if (!wn.broken && Math.abs(r.x + wn.x - x) < (big ? 16 : 10) && Math.abs(wn.y - y) < (big ? 16 : 10)) {
      wn.broken = 1; for (let i = 0; i < 4; i++) war.glass.push({ x: r.x + wn.x + 1, y: wn.y + 1, vx: (Math.random() - .5) * 50, vy: -Math.random() * 40, life: .8 }); }
    if (war.sndCd <= 0) { sfx.pop(); war.sndCd = .25; }
  }
  function updateWar(dt) {
    const war = S.war, p = S.p, w = WORLDS[2], camL = S.cam * PAR;
    if (S.cam + W < w.x0 - 40 || S.cam > w.x0 + w.len + 40) return;
    war.sndCd -= dt;
    warScript(war, dt, camL);
    const [A, B] = war.ninjas;
    if (war.phase === "fight") {
    // the fight has its own front: it trails the camera lazily and wanders on its own
    if (war.front == null) war.front = camL + W * .5;
    war.drift = (war.drift || 0) + dt; const want = camL + W * .5 + Math.sin(war.drift * .23) * 70 + Math.sin(war.drift * .61) * 25;
    war.front += (want - war.front) * Math.min(1, dt * .45);
    war.ninjas.forEach((n, i) => {
      const o = i ? A : B;
      // keep the fight on screen: each ninja picks spots in its half and keeps moving
      if (Math.abs(n.tgt - n.x) < 8 || Math.abs(n.tgt - war.front) > 150) n.tgt = war.front + (i ? 20 : -130) + Math.random() * 110;
      const dir = Math.sign(n.tgt - n.x); n.vx += (dir * (Math.abs(war.front - n.x) > 120 ? 115 : 80) - n.vx) * Math.min(1, dt * 6);
      const r = roofAt(war, n.x);
      if (!n.air && r) { const edge = dir > 0 ? r.x + r.w - n.x : n.x - r.x; if (edge < 6 && dir) { n.vy = -170 - Math.random() * 40; n.air = true; if (Math.random() < .35) n.flip = .5; } }
      if (!n.air && !r) n.air = true;
      if (n.air) { n.vy += 430 * dt; const ny = n.y + n.vy * dt, rr = roofAt(war, n.x); if (rr && n.vy > 0 && n.y <= rr.top && ny >= rr.top) { n.y = rr.top; n.vy = 0; n.air = false; } else n.y = ny;
        if (n.y > 150) { const nr = war.roofs.reduce((a, b) => Math.abs(b.x + b.w / 2 - n.x) < Math.abs(a.x + a.w / 2 - n.x) ? b : a); n.x = nr.x + nr.w / 2; n.y = nr.top - 30; n.vy = 0; } }
      n.x += n.vx * dt; n.face = Math.sign(o.x - n.x) || 1; if (n.flip > 0) n.flip -= dt;
      // shoot at each other
      if ((n.cd -= dt) <= 0) { n.cd = .9 + Math.random() * 1.1; const dx = o.x - n.x, dy = (o.y - 6) - (n.y - 6), d = Math.hypot(dx, dy) || 1, sp = 230;
        war.bolts.push({ x: n.x, y: n.y - 6, vx: dx / d * sp, vy: dy / d * sp + (Math.random() - .5) * 30, c: n.c, life: 1.6 }); if (Math.random() < .5) o.flip = .45; }
    });
    }
    for (const b of war.bolts) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const n of war.ninjas) if (!n.hidden && n.c !== b.c && Math.abs(n.x - b.x) < 5 && Math.abs(n.y - 6 - b.y) < 7) { b.life = 0; if (n.flip > 0) continue; boom(war, b.x, b.y, false); }
      for (const r of war.roofs) if (b.life > 0 && b.x > r.x && b.x < r.x + r.w && b.y > r.top + 2) { b.life = 0; boom(war, b.x, b.y, Math.random() < .3); } }
    war.bolts = war.bolts.filter(b => b.life > 0);
    for (const e of war.booms) e.t += dt; war.booms = war.booms.filter(e => e.t < .5);
    if (war.smoke) { for (const m of war.smoke) { m.x += m.vx * dt; m.y += m.vy * dt; m.life -= dt; } war.smoke = war.smoke.filter(m => m.life > 0); }
    for (const g of war.glass) { g.x += g.vx * dt; g.y += g.vy * dt; g.vy += 300 * dt; g.life -= dt; } war.glass = war.glass.filter(g => g.life > 0);
    // the helicopter: arrives, shouts, opens fire on both, leaves
    if (!war.heli && war.phase === "fight" && (war.heliIn -= dt) <= 0 && worldAt(p.x) === 2) war.heli = { x: camL + W + 40, y: 26, t: 0, cd: 1.6 };
    if (war.heli) { const h = war.heli; h.t += dt;
      const hx = camL + W * .55;
      if (h.t < 2) h.x += (hx - h.x) * Math.min(1, dt * 2);
      else if (h.t < 6) h.x = hx + Math.sin(h.t * .8) * 30;
      else { if (!h.burn) { h.burn = true; boom(war, h.x, h.y + 3, true); shake = Math.max(shake, .12); } h.fv = (h.fv || 20) + 90 * dt; h.x += h.fv * dt; h.y += Math.sin(h.t * 9) * 12 * dt - 4 * dt; }
      if (h.burn) { war.smoke = war.smoke || []; if (Math.random() < .7) war.smoke.push({ x: h.x + 14, y: h.y + 2, vx: -10 - Math.random() * 20, vy: -8 - Math.random() * 12, life: 1.2, f: Math.random() < .4 }); }
      if (h.t > 2.4 && h.t < 5.8 && (h.cd -= dt) <= 0) { h.cd = .09; const n = war.ninjas[Math.floor(h.t * 1.3) % 2]; if (n.hidden) { h.cd = .2; } else { n.flip = Math.max(n.flip, .2);
        const dx = n.x - h.x + (Math.random() - .5) * 24, dy = n.y - h.y, d = Math.hypot(dx, dy) || 1; war.bolts.push({ x: h.x - 6, y: h.y + 5, vx: dx / d * 320, vy: dy / d * 320, c: "#fff3b0", life: 1, heli: true }); } }
      if (h.t > 3.5 && h.t < 6.2 && Math.random() < dt * 3) war.ninjas.forEach(n => !n.hidden && war.bolts.push({ x: n.x, y: n.y - 6, vx: (h.x - n.x) * 1.6, vy: (h.y - n.y) * 1.6, c: n.c, life: .7 }));
      if (h.t > 12 || (h.burn && h.x > camL + W + 60)) { war.heli = null; war.heliIn = 18 + Math.random() * 8; } }
    // laser fire into the play area: most of it near you (never exactly on you), some anywhere
    if (war.phase === "fight" && worldAt(p.x) === 2 && p.x < w.relicX - 230 && war.strays.length < 3 && (war.strayIn -= dt) <= 0) {
      war.strayIn = .65 + Math.random() * .75;
      const shooters = war.ninjas.filter(n => !n.hidden), n = shooters[Math.floor(Math.random() * shooters.length)];
      if (n) { const wild = Math.random() < .3, side = Math.random() < .5 ? -1 : 1, mov = Math.abs(p.vx) > 10 ? Math.sign(p.vx) : 0;
        let tx = wild ? S.cam + 20 + Math.random() * (W - 40) : p.x + (mov && Math.random() < .6 ? mov : side) * (13 + Math.random() * 18);
        if (Math.abs(tx - p.x) < 12) tx = p.x + (tx < p.x ? -1 : 1) * 14;
        war.strays.push({ n, tx, t: 0, dur: .7 + Math.random() * .25 }); } }
    for (const st of war.strays) { st.t += dt;
      if (st.t > st.dur - .12 && !st.fired) { st.fired = true; if (war.sndCd <= 0) { sfx.shoot(); war.sndCd = .12; } }
      if (st.t > st.dur) { st.done = true; const tx = st.tx; for (let i = 0; i < 12; i++) particles.push({ x: tx, y: GROUND - 2, vx: (Math.random() - .5) * 120, vy: -Math.random() * 110, life: .45, c: i % 2 ? st.n.c : "#ffffff", g: 300 }); shake = Math.max(shake, .06);
        if (Math.abs(p.x - tx) < 9 && p.y > GROUND - 24) hazardHit({ type: "bolt" }); } }
    war.strays = war.strays.filter(st => !st.done);
  }
  /* The scripted scene: one ninja walks in, the other lands like a meteor, a stare, the fight, and a Sparta-kick ending */
  function ninjaPhys(war, n, dt, noLand) {
    if (!n.air && !roofAt(war, n.x)) n.air = true;
    if (n.air) { n.vy += 430 * dt; const ny = n.y + n.vy * dt, rr = roofAt(war, n.x); if (!noLand && rr && n.vy > 0 && n.y <= rr.top && ny >= rr.top) { n.y = rr.top; n.vy = 0; n.air = false; } else n.y = ny; }
    n.x += n.vx * dt;
  }
  function warScript(war, dt, camL) {
    const p = S.p, w = WORLDS[2], [A, B] = war.ninjas; war.st += dt;
    if (war.phase === "wait") {
      if (p.x < w.x0 + 170) return;
      const first = Math.random() < .5 ? A : B, second = first === A ? B : A;
      let i = war.roofs.findIndex(r => r.x - camL > 70 && r.w > 50); if (i < 0) i = 0;
      const R1 = war.roofs[i], R2 = war.roofs[i + 1] || R1;
      Object.assign(first, { hidden: false, x: R1.x + 4, y: R1.top, air: false, vx: 0, vy: 0, face: 1, flip: 0 });
      war.cast = { first, second, R1, R2 }; war.phase = "walk"; war.st = 0; return;
    }
    const c = war.cast, f = c && c.first, s2 = c && c.second;
    if (war.phase === "walk") {
      f.face = 1;
      if (!f.air) { const onR2 = c.R2 !== c.R1 && f.x > c.R2.x - 2;
        if (!onR2 && f.x >= c.R1.x + c.R1.w - 5) { f.air = true; f.vy = -195; f.vx = 78; sfx.hop(); }
        else if (onR2 && f.x >= c.R2.x + c.R2.w * .3) { f.vx = 0; war.phase = "meteor"; war.st = 0;
          Object.assign(s2, { hidden: false, x: c.R2.x + c.R2.w * .72, y: -24, vy: 300, vx: 0, air: true, face: -1, meteor: true }); sfx.liftoff(); }
        else f.vx = 42; }
      ninjaPhys(war, f, dt); return;
    }
    if (war.phase === "meteor") {
      war.smoke = war.smoke || []; for (let k = 0; k < 3; k++) war.smoke.push({ x: s2.x + (Math.random() - .5) * 4, y: s2.y - 6 - Math.random() * 6, vx: (Math.random() - .5) * 10, vy: -20, life: .6, f: true });
      s2.y += 420 * dt;
      if (s2.y >= c.R2.top) { s2.y = c.R2.top; s2.air = false; s2.meteor = false; s2.crouch = .5; boom(war, s2.x, s2.y - 2, true); shake = Math.max(shake, .3); sfx.boom(); war.phase = "stare"; war.st = 0; }
      return;
    }
    if (war.phase === "stare") {                     // the look: a second and a half of nothing
      f.face = Math.sign(s2.x - f.x) || 1; s2.face = -f.face; if (s2.crouch > 0) s2.crouch -= dt;
      if (war.st > 1.6) { war.phase = "fight"; war.st = 0; war.front = (f.x + s2.x) / 2; A.cd = .2; B.cd = .5; war.heliIn = 9 + Math.random() * 5; war.strayIn = 1; }
      return;
    }
    if (war.phase === "fight" && p.x > w.relicX - 420) {
      const win = Math.random() < .5 ? A : B, lose = win === A ? B : A;
      const mid = camL + W * .55, Rl = war.roofs.filter(r => r.w > 55).reduce((a, b) => Math.abs(b.x + b.w / 2 - mid) < Math.abs(a.x + a.w / 2 - mid) ? b : a);
      Object.assign(lose, { x: Rl.x + Rl.w * .6, y: Rl.top, air: false, vy: 0, vx: 0, flip: .5 }); if (!(win.x > Rl.x && win.x < Rl.x + Rl.w)) Object.assign(win, { x: Rl.x - 30, y: Rl.top - 40, air: true, vy: -60, vx: 0 });
      war.fin = { win, lose, Rl, dir: win.x < lose.x ? 1 : -1 }; war.phase = "finale"; war.st = 0; war.bolts = []; war.strays = [];
      if (war.heli) war.heli.t = Math.max(war.heli.t, 6); return;
    }
    if (war.phase === "finale") {
      const { win, lose, Rl, dir } = war.fin, edge = dir > 0 ? Rl.x + Rl.w - 2 : Rl.x + 2;
      if (!war.fin.kicked) {
        lose.face = -dir; lose.flip = 0; lose.vx = 0; if ((edge - lose.x) * dir > 0) lose.x += dir * 28 * dt; else lose.x = edge;   // backs up to the edge
        win.sword = true; win.flip = 0; win.face = dir;
        const onRl = !win.air && win.x > Rl.x - 1 && win.x < Rl.x + Rl.w + 1;
        if (!onRl && !win.air) { win.air = true; win.vy = -220; win.vx = ((lose.x - dir * 14) - win.x) / .9; sfx.hop(); }
        if (onRl) { const goal = lose.x - dir * 12; win.vx = Math.abs(goal - win.x) > 1 ? Math.sign(goal - win.x) * 36 : 0; }
        ninjaPhys(war, win, dt);
        if (onRl && Math.abs(win.x - (lose.x - dir * 12)) < 2 && lose.x === edge) { war.fin.hold = (war.fin.hold || 0) + dt;
          if (war.fin.hold > 1.1) { war.fin.kicked = true; war.st = 0; win.kick = .45; win.vx = 0; Object.assign(lose, { air: true, vx: dir * 140, vy: -120, spin: true }); sfx.hurt(); shake = Math.max(shake, .2); } }
        return;
      }
      if (win.kick > 0) win.kick -= dt;
      if (!lose.hidden) { ninjaPhys(war, lose, dt, true); if (lose.y > GROUND + 10) lose.hidden = true; }
      if (war.st > 1) win.raise = true;
      if (war.st > 2.4) { win.raise = false; win.sword = false; win.face = 1; win.vx = 120; ninjaPhys(war, win, dt); if (!win.air && roofAt(war, win.x) && roofAt(war, win.x).x + roofAt(war, win.x).w - win.x < 6) { win.air = true; win.vy = -200; } if (win.x - camL > W + 30 || win.y > GROUND) { win.hidden = true; war.phase = "done"; } }
    }
  }
  function ninjaSprite(n, x, y, t) {
    const run = !n.air && Math.abs(n.vx) > 20, f = Math.floor(t * 12) % 2, k = "#2a2340", fc = n.face;
    R(x - 4, y - 13, 9, 14, n.c + "26"); R(x - 3, y - 12, 7, 12, n.c + "22");
    if (n.hidden) return;
    if (n.meteor) { R(x - 3, y - 12, 7, 12, "#ffb34788"); R(x - 2, y - 11, 5, 4, k); R(x - 2, y - 7, 5, 6, k); R(x - 1, y - 10, 3, 1, n.c); return; }
    if (n.spin || n.flip > 0) { const a = Math.floor((n.spin ? t * 3 : n.flip) * 16) % 4; ctx.save(); ctx.translate(x, y - 6); ctx.rotate(a * Math.PI / 2 * -fc); R(-3, -5, 6, 10, k); R(-2, -4, 4, 2, n.c); ctx.restore(); return; }
    R(x - 2, y - 11, 5, 4, k); R(x - 1 + (fc > 0 ? 1 : 0), y - 10, 3, 1, n.c); if (S.war.phase === "stare" && Math.floor(t * 8) % 2) R(x - 2 + (fc > 0 ? 1 : 0), y - 11, 5, 3, n.c + "55");               // head + visor
    R(x - 2, y - 7, 5, 4, k); R(x - 3 * fc - (fc > 0 ? 1 : 0), y - 8 + f, 2, 1, n.c); R(x - 5 * fc - (fc > 0 ? 1 : 0), y - 7 + f, 2, 1, n.c + "99"); R(x - 7 * fc - (fc > 0 ? 1 : 0), y - 6 + f, 2, 1, n.c + "55"); R(x - 2, y - 11, 5, 1, n.c + "88"); // body + scarf trail
    R(x + 2 * fc, y - 6, 2, 1, k); R(x + 4 * fc - (fc < 0 ? 1 : 0), y - 6, 1, 1, n.c);       // arm + muzzle glow
    if (n.kick > 0) { R(x - 2 * fc, y - 3, 1, 3, k); R(fc > 0 ? x + 2 : x - 6, y - 5, 5, 2, k); }
    else if (n.crouch > 0) { R(x - 3, y - 2, 7, 2, k); }
    else if (run) { R(x - 2 + f * 2, y - 3, 1, 3, k); R(x + 1 - f * 2, y - 3, 1, 3, k); } else { R(x - 2, y - 3, 1, 3, k); R(x + 1, y - 3, 1, 3, k); }
    if (n.raise) { for (let i = 0; i < 9; i++) R(x + 2 * fc, y - 13 - i, 1, 1, i < 2 ? "#8a8a9a" : "#e8f6ff"); R(x + 2 * fc - 1, y - 22, 3, 3, n.c + "55"); }
    else if (n.sword) { for (let i = 0; i < 8; i++) R(x + fc * (3 + i), y - 7 - Math.floor(i / 3), 1, 1, i < 1 ? "#8a8a9a" : "#e8f6ff"); R(x + fc * 6, y - 9, 4 * fc || 1, 3, n.c + "33"); }
  }
  function drawWar(cam, t) {
    const war = S.war, w = WORLDS[2], o = cam * PAR; if (cam + W < w.x0 - 40 || cam > w.x0 + w.len + 40) return;
    const fade = clamp(Math.min((cam + W - w.x0 + 40) / 200, (w.x0 + w.len + 40 - cam) / 200), 0, 1); ctx.globalAlpha = fade;
    for (const r of war.roofs) { const x = Math.round(r.x - o); if (x > W || x + r.w < 0) continue;
      R(x, r.top, r.w, GROUND - r.top, "#120c22"); R(x, r.top, r.w, 1, "#3a2a5a"); R(x + 4, r.top - 4, 3, 4, "#120c22"); R(x + r.w - 9, r.top - 6, 1, 6, "#3a2a5a"); R(x + r.w - 9, r.top - 7, 1, 1, Math.floor(t * 2) % 2 ? "#ff3b4e" : "#5a1a2a");
      for (const wn of r.win) { const wx = x + wn.x, c = wn.broken ? "#05030a" : wn.on ? wn.c + "aa" : "#241a3a"; R(wx, wn.y, 3, 4, c); if (wn.broken) { R(wx, wn.y, 1, 1, "#8899aa"); R(wx + 2, wn.y + 3, 1, 1, "#8899aa"); } } }
    if (war.smoke) for (const m of war.smoke) { const k = m.life / 1.2, sz = Math.round(2 + (1 - k) * 4); ctx.globalAlpha = fade * k * .8; R(m.x - o, m.y, sz, sz, m.f && k > .7 ? (Math.random() < .5 ? "#ffb347" : "#ff5a2a") : "#3a3446"); } ctx.globalAlpha = fade;
    if (war.heli) { const h = war.heli, hx = Math.round(h.x - o), hy = Math.round(h.y + Math.sin(t * 3) * 1.5);
      if (!h.burn) { ctx.globalAlpha = fade * .16; ctx.fillStyle = "#fff8c0"; ctx.beginPath(); const tn = war.ninjas[Math.floor(h.t * .7) % 2]; ctx.moveTo(hx - 4, hy + 6); ctx.lineTo(tn.x - o - 14, tn.y + 4); ctx.lineTo(tn.x - o + 14, tn.y + 4); ctx.fill(); ctx.globalAlpha = fade; }
      R(hx - 10, hy, 18, 7, "#1d2433"); R(hx + 8, hy + 2, 14, 2, "#1d2433"); R(hx + 20, hy - 1, 2, 5, "#1d2433"); R(hx - 9, hy + 1, 6, 3, "#7fe8ff"); R(hx - 8, hy + 8, 14, 1, "#3a4258");
      const rw = Math.abs(Math.round(Math.sin(t * 40) * 14)); R(hx - rw, hy - 2, rw * 2 + 1, 1, "#aab4c8"); R(hx - 1, hy - 1, 2, 1, "#1d2433");
      R(hx + 2, hy + 2, 1, 1, Math.floor(t * 4) % 2 ? "#ff3b4e" : "#3b7bff");
      if (h.burn) { R(hx + 12, hy, 3, 2, Math.random() < .5 ? "#ffb347" : "#ff5a2a"); R(hx + 13, hy - 2, 2, 2, "#ffd86a"); R(hx - 4, hy + 2, 2, 2, "#ff5a2a"); }
      if (h.t > 1.6 && h.t < 3.6) { ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top"; const tw = 62; R(hx - tw / 2 - 2, hy - 18, tw + 4, 12, "#ffffff"); R(hx - 2, hy - 6, 3, 3, "#ffffff"); ctx.fillStyle = "#c01530"; ctx.fillText("FREEZE!", hx - tw / 2 + 2, hy - 16); } }
    for (const b of war.bolts) { const x = b.x - o, d = Math.hypot(b.vx, b.vy) || 1; for (let k = 0; k < 6; k++) R(x - b.vx / d * k, b.y - b.vy / d * k, 1, 1, k < 2 ? "#ffffff" : b.c + (k < 4 ? "" : "88")); R(x - 1, b.y - 1, 3, 3, b.c + "44"); }
    for (const n of war.ninjas) ninjaSprite(n, Math.round(n.x - o), Math.round(n.y), t);
    for (const e of war.booms) { const x = Math.round(e.x - o), rr = Math.round((e.big ? 14 : 8) * Math.min(1, e.t * 5)); ctx.globalAlpha = fade * (1 - e.t * 2);
      R(x - rr, e.y - rr / 2, rr * 2, rr, "#ffb347"); R(x - rr / 2, e.y - rr / 3, rr, rr * .66, "#fff3b0"); ctx.globalAlpha = fade; }
    for (const g of war.glass) R(g.x - o, g.y, 1, 1, "#cfe8ff");
    ctx.globalAlpha = 1;
    for (const st of war.strays) { if (st.n.hidden) continue; const sx = st.n.x - o, sy = st.n.y - 6, ex = st.tx - cam, ey = GROUND - 1, late = st.t > st.dur - .12, on = late || Math.floor(st.t * (8 + st.t * 16)) % 2 === 0;
      if (on) { const n = 40; for (let i = 0; i <= n; i++) { const k = i / n; R(sx + (ex - sx) * k, sy + (ey - sy) * k, 1, 1, late ? "#ffffff" : "#ff3b4ecc"); } R(ex - 3, ey, 7, 1, "#ff3b4e"); R(ex, ey - 3, 1, 7, "#ff3b4e"); } }
  }

  /* ---------- Vienna: the Riesenrad breaks loose and chases you to the end ---------- */
  function updateWheel(dt) {
    const wv = level_wheel, p = S.p; if (!wv) return; wv.t += dt;
    if (wv.st === "idle" && p.x > wv.x0 + 34 && p.x < wv.x0 + 300) { wv.st = "shake"; wv.t = 0; sfx.crack(); shake = .2; }
    if (wv.st === "shake") { wv.jx = Math.round((Math.random() - .5) * 4 * Math.min(1, wv.t)); if (Math.random() < dt * 9) { sfx.crack(); particles.push({ x: wv.cx + (Math.random() - .5) * 60, y: wv.cy + (Math.random() - .5) * 60, vx: (Math.random() - .5) * 80, vy: -Math.random() * 80, life: .6, c: "#c9a75a", g: 300 }); }
      if (wv.t > 1.4) { wv.st = "roll"; wv.t = 0; wv.jx = 0; wv.v = 40; wv.vy = 0; sfx.boom(); shake = .4; toast("Run!", "#ff3b4e", true); } }
    if (wv.st === "roll") {
      wv.v = Math.min(SPEED * .95, wv.v + dt * 22); wv.cx += wv.v * dt; wv.rot += wv.v / wv.r * dt;
      if (wv.cy < GROUND - wv.r) { wv.vy += 500 * dt; wv.cy = Math.min(GROUND - wv.r, wv.cy + wv.vy * dt); if (wv.cy === GROUND - wv.r) { shake = .3; sfx.land(); } }
      if (Math.random() < dt * 6) particles.push({ x: wv.cx - 10, y: GROUND - 1, vx: -30 - Math.random() * 30, vy: -Math.random() * 40, life: .4, c: "#b8b2c4", g: 200 });
      if (p.x < wv.cx + wv.r - 8 && p.x > wv.cx - wv.r - 30 && p.y > wv.cy - wv.r && !p.hidden && !(p.inv > 0)) {   // caught: it flings you ahead
        sfx.djump(); sfx.hurt(); shake = .35; const lost = Math.min(S.score, 150); if (lost) addScore(-lost, p.x, p.y - 30, true);
        p.x = Math.max(p.x, wv.cx + wv.r - 6); p.vy = -300; p.ground = false; p.on = null; p.kick = 190; p.inv = 1.2; p.dj = true;
        wv.v *= .35; toast("Boing!", "#ffd84a", true);
        for (let i = 0; i < 16; i++) particles.push({ x: p.x - 4, y: p.y - 10, vx: 40 + Math.random() * 120, vy: -Math.random() * 120, life: .5, c: i % 2 ? "#c9a75a" : "#ffffff", g: 250 }); }
      if (wv.cx > WORLDS[3].relicX - 60) { wv.st = "done"; sfx.boom(); shake = .6; for (let i = 0; i < 60; i++) particles.push({ x: wv.cx + (Math.random() - .5) * 80, y: wv.cy + (Math.random() - .5) * 80, vx: (Math.random() - .5) * 220, vy: -Math.random() * 200, life: 1, c: ["#c9a75a", "#8a2a3f", "#5a4a68", "#ffd88a"][i % 4], g: 400 }); }
    }
  }

  /* ---------- Hazards ---------- */
  const crocX = h => h.x + 4 + (Math.sin(S.t * .9 + h.t) * .5 + .5) * (h.w - 26), crocSnap = h => h.snap > 0 || ((S.t + h.t) % 3) < .5;
  const LASER_ON = h => ((S.t + h.t) % 2.6) < 1.3, VENT_H = h => { const k = (S.t + h.t) % 2.8; return k < 1.1 ? Math.sin(k / 1.1 * Math.PI) * 58 : 0; };
  const inPit = x => level.hazards.some(h => (h.type === "river" || h.type === "crevasse" || h.type === "canal") && x > h.x + 2 && x < h.x + h.w - 2);
  function updateHazards(dt, land) {
    const p = S.p; if (p.inv > 0) p.inv -= dt;
    if (p.y > GROUND + 6) { const h = level.hazards.find(h => p.x > h.x - 4 && p.x < h.x + h.w + 4) || {}; return hazardHit(h); } // sank / fell in
    const onFloor = p.ground && !land;
    // Icefall on the glacier: a red mark that blinks faster and faster, then the icicle lands
    const ice = S.ice;
    if (worldAt(p.x) === 1 && p.x < WORLDS[1].relicX - 220) {
      if ((ice.next -= dt) <= 0) {
        ice.next = 1.3 + Math.random() * 1.2;
        const ahead = Math.random() < .35 ? 0 : (22 + Math.random() * 70) * (Math.abs(p.vx) > 10 ? Math.sign(p.vx) : p.face);
        const x = clamp(p.x + ahead, WORLDS[1].x0 + 20, WORLDS[1].relicX - 200);
        ice.drops.push({ x, warn: 1.25, left: 1.25, ph: 0, y: -14, vy: 0 }); sfx.tick();
      }
    }
    for (const d of ice.drops) {
      if (d.left > 0) { d.left -= dt; d.ph += dt / (.05 + .22 * Math.max(0, d.left) / d.warn); if (d.left <= 0) { d.vy = 260; sfx.crack(); } continue; }
      d.vy += 900 * dt; d.y += d.vy * dt;
      if (Math.abs(p.x - d.x) < 7 && d.y + 14 > p.y - 26 && d.y < p.y) { d.done = true; hazardHit({ type: "icefall" }); }
      if (d.y > GROUND - 14) { d.done = true; shake = Math.max(shake, .08); for (let i = 0; i < 12; i++) particles.push({ x: d.x, y: GROUND - 2, vx: (Math.random() - .5) * 110, vy: -Math.random() * 100, life: .5, c: i % 2 ? "#dff4ff" : "#9fd0ea", g: 320 }); }
    }
    ice.drops = ice.drops.filter(d => !d.done);
    let danger = false;
    for (const h of level.hazards) {
      const inX = p.x > h.x + 3 && p.x < h.x + h.w - 3, near = p.x > h.x - 24 && p.x < h.x + h.w + 24;
      if (near) danger = true;
      if (h.type === "icicle") {
        if (h.st === 0 && Math.abs(p.x - (h.x + 5)) < 34 && p.x < h.x + 5) { h.st = 1; h.tm = .45; sfx.crack(); }
        else if (h.st === 1 && (h.tm -= dt) <= 0) { h.st = 2; h.vy = 0; }
        else if (h.st === 2) { h.vy += 600 * dt; h.y += h.vy * dt; if (h.y > GROUND - 12) { h.st = 3; h.tm = 3; sfx.crack(); for (let i = 0; i < 10; i++) particles.push({ x: h.x + 5, y: GROUND - 2, vx: (Math.random() - .5) * 90, vy: -Math.random() * 80, life: .5, c: "#dff4ff", g: 300 }); } }
        else if (h.st === 3 && (h.tm -= dt) <= 0) { h.st = 0; h.y = 0; }
        if (h.st === 2 && Math.abs(p.x - (h.x + 5)) < 8 && h.y + 14 > p.y - 26 && h.y < p.y) hazardHit(h);
        continue;
      }
      if (h.snap > 0) h.snap -= dt;
      if (h.type === "vent") { const v = VENT_H(h); if (v > 8 && Math.abs(p.x - (h.x + 7)) < 9 && p.y > GROUND - v) hazardHit(h); continue; }
      if (h.type === "laser" && !LASER_ON(h)) continue;
      if (h.type === "fence" && inX && p.y > GROUND - 19) { hazardHit(h); continue; }
      if (onFloor && inX) hazardHit(h);
    }
    if (land && land.spike && p.ground) { const half = land.w * .45, bad = land.spike === "l" ? p.x < land.x + half : p.x > land.x + land.w - half; if (bad) hazardHit(land); }
    if (onFloor && !danger && !inPit(p.x)) S.safeX = p.x;
  }
  function hazardHit(h) {
    const p = S.p, again = p.inv > 0;
    const wet = h.type === "river" || h.type === "crevasse" || h.type === "canal";
    if (again) { p.x = S.safeX ?? 28; p.y = GROUND; p.vx = 0; p.vy = 0; p.on = null; p.ground = true; p.kick = 0; aheadOfWheel(); return; }
    for (let i = 0; i < 14; i++) particles.push({ x: p.x, y: p.y - 4, vx: (Math.random() - .5) * 120, vy: -Math.random() * 140, life: .6, c: wet ? "#8fd3ff" : h.type === "laser" ? "#ff4fb8" : "#ffffff", g: 300 });
    sfx.hurt(); shake = .25; p.inv = 1.4;
    const lost = Math.min(S.score, 100); if (lost) addScore(-lost, p.x, p.y - 30, true);
    p.x = S.safeX ?? 28; p.y = GROUND; p.vx = 0; p.vy = 0; p.on = null; p.ground = true; p.kick = 0; aheadOfWheel();
  }
  function aheadOfWheel() {
    const wv = level_wheel, p = S.p; if (!wv || wv.st !== "roll" || p.x > wv.cx + wv.r + 24 || p.x < wv.cx - wv.r - 60) return;
    let x = wv.cx + wv.r + 30; for (let k = 0; k < 6; k++) { const h = level.hazards.find(h => x > h.x - 14 && x < h.x + h.w + 14); if (!h) break; x = h.x + h.w + 18; }
    p.x = x; S.safeX = x; p.inv = Math.max(p.inv || 0, 1);
  }
  function drawIcefall(cam) {
    for (const d of S.ice.drops) { const x = Math.round(d.x - cam);
      if (d.left > 0) { if (Math.floor(d.ph) % 2 === 0) { const c = "#ff3b4e"; R(x - 6, GROUND - 3, 13, 1, c); R(x - 9, GROUND - 2, 3, 1, c); R(x + 7, GROUND - 2, 3, 1, c); R(x - 11, GROUND - 1, 2, 3, c); R(x + 10, GROUND - 1, 2, 3, c);
          R(x - 9, GROUND + 2, 3, 1, c); R(x + 7, GROUND + 2, 3, 1, c); R(x - 6, GROUND + 3, 13, 1, c); R(x - 9, GROUND - 1, 19, 3, "#ff3b4e33"); R(x, GROUND, 1, 1, c); } }
      else { const y = Math.round(d.y); R(x - 5, y, 10, 4, "#dff4ff"); R(x - 3, y + 4, 6, 5, "#bfe3f2"); R(x - 2, y + 9, 4, 3, "#9fd0ea"); R(x - 1, y + 12, 2, 2, "#ffffff"); R(x - 4, y - 6, 1, 5, "#ffffff55"); R(x + 3, y - 8, 1, 6, "#ffffff55"); } }
  }
  const TUT = [{ x: 66, keys: ["L", "R"], word: "MOVE", at: -1 }, { x: 136, keys: ["U"], word: "JUMP", at: 72 }, { x: 206, keys: ["U", "U"], word: "TWICE", at: 142 }];
  function keycap(x, y, k) {
    R(x, y, 11, 10, "#2a1c10"); R(x + 1, y, 9, 8, "#f3e6d8"); R(x + 1, y + 8, 9, 1, "#b9a98f");
    const c = "#3a2814";
    if (k === "L") { R(x + 3, y + 4, 1, 1, c); R(x + 4, y + 3, 1, 3, c); R(x + 5, y + 2, 1, 5, c); R(x + 6, y + 4, 2, 1, c); }
    if (k === "R") { R(x + 7, y + 4, 1, 1, c); R(x + 6, y + 3, 1, 3, c); R(x + 5, y + 2, 1, 5, c); R(x + 3, y + 4, 2, 1, c); }
    if (k === "U") { R(x + 5, y + 2, 1, 1, c); R(x + 4, y + 3, 3, 1, c); R(x + 3, y + 4, 5, 1, c); R(x + 5, y + 5, 1, 2, c); }
  }
  function drawTutorial(cam, t) {
    TUT.forEach((g, i) => {
      if (!S.tut[i]) return; const k = Math.min(1, S.tut[i]), sx = Math.round(g.x - cam), rise = Math.round(Math.pow(1 - k, 3) * 40), y = GROUND + rise;
      if (sx < -40 || sx > W + 40) return;
      R(sx - 1, y - 18, 3, 18, "#4a3420"); R(sx - 22, y - 42, 45, 25, "#7a5632"); R(sx - 22, y - 42, 45, 1, "#a07848"); R(sx - 22, y - 18, 45, 1, "#3a2814"); R(sx - 22, y - 42, 1, 25, "#5a3d22"); R(sx + 22, y - 42, 1, 25, "#5a3d22");
      const kw = g.keys.length * 13 - 2, kx = sx - Math.round(kw / 2);
      g.keys.forEach((kk, j) => keycap(kx + j * 13, y - 39 + (i === 2 && j === 1 && Math.floor(t * 3) % 2 ? -1 : 0), kk));
      ctx.fillStyle = "#f3e6d8"; ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top"; ctx.textAlign = "center"; ctx.fillText(g.word, sx + 1, y - 27); ctx.textAlign = "left";
    });
  }
  function drawHazards(cam, t) {
    drawIcefall(cam);
    for (const h of level.hazards) {
      const x = Math.round(h.x - cam); if (x < -60 || x > W + 60) continue;
      if (h.type === "river") {
        R(x, GROUND, h.w, H - GROUND, "#1d5f80"); R(x, GROUND, h.w, 2, "#3fa3c8");
        for (let i = 0; i < h.w; i += 6) R(x + ((i + Math.floor(t * 12)) % h.w), GROUND + 4 + (i % 3) * 4, 3, 1, "#8fd3ff");
        R(x - 2, GROUND - 1, 2, 4, "#5a3d22"); R(x + h.w, GROUND - 1, 2, 4, "#5a3d22");
        const cx = Math.round(crocX(h) - cam), snap = crocSnap(h);
        R(cx, GROUND + 1, 14, 3, "#2f6b33"); for (let i = 1; i < 12; i += 3) R(cx + i, GROUND, 2, 1, "#3f8a3f");
        R(cx + 14, GROUND + 1, 6, 2, "#2f6b33"); R(cx + 19, GROUND + 1, 1, 1, "#1d4a22");
        R(cx + 11, GROUND - 1, 3, 2, "#2f6b33"); R(cx + 12, GROUND - 1, 1, 1, "#ffd84a");
        if (snap) { R(cx + 14, GROUND - 1, 2, 2, "#2f6b33"); R(cx + 16, GROUND - 2, 2, 2, "#2f6b33"); R(cx + 18, GROUND - 3, 2, 2, "#2f6b33");
          R(cx + 15, GROUND, 1, 1, "#ffffff"); R(cx + 17, GROUND - 1, 1, 1, "#ffffff"); R(cx + 15, GROUND + 1, 1, 1, "#ffffff"); R(cx + 18, GROUND + 1, 1, 1, "#ffffff"); R(cx + 16, GROUND, 2, 1, "#a8343f"); }
      }
      if (h.type === "canal") { R(x, GROUND, h.w, H - GROUND, "#2c4a63"); R(x, GROUND + 3, h.w, 1, "#5f88a8"); for (let i = 0; i < h.w; i += 7) R(x + ((i + Math.floor(t * 8)) % h.w), GROUND + 7 + (i % 2) * 5, 3, 1, "#8fb6d6");
        R(x - 3, GROUND - 1, 3, H - GROUND, "#8a8496"); R(x + h.w, GROUND - 1, 3, H - GROUND, "#8a8496"); R(x - 3, GROUND - 1, 3, 1, "#b8b2c4"); R(x + h.w, GROUND - 1, 3, 1, "#b8b2c4"); }
      if (h.type === "fence") { R(x + 1, GROUND - 18, 2, 18, "#3a3446"); R(x + h.w - 3, GROUND - 18, 2, 18, "#3a3446"); R(x - 1, GROUND - 2, 6, 2, "#3a3446"); R(x + h.w - 5, GROUND - 2, 6, 2, "#3a3446");
        for (const by of [GROUND - 17, GROUND - 9]) { R(x - 1, by, h.w + 2, 5, "#ffffff"); for (let i = -4; i < h.w + 2; i += 6) for (let k = 0; k < 3; k++) R(x - 1 + Math.max(0, i + k), by + k + 1, 3, 1, "#e0262e"); R(x - 1, by + 5, h.w + 2, 1, "#00000055"); }
        if (Math.floor(t * 3 + h.t) % 2) { R(x + 1, GROUND - 21, 3, 3, "#ffd84a"); R(x, GROUND - 22, 5, 5, "#ffd84a44"); } }
      if (h.type === "thorns") for (let i = 0; i < h.w; i += 4) { R(x + i, GROUND - 2, 4, 2, "#4a3a1c"); R(x + i + 1, GROUND - 5, 2, 3, "#6b5a2a"); R(x + i + 2, GROUND - 7, 1, 2, "#d8d0a0"); }
      if (h.type === "crevasse") { R(x, GROUND, h.w, H - GROUND, "#0b1830"); R(x, GROUND, 2, H - GROUND, "#bfe3f2"); R(x + h.w - 2, GROUND, 2, H - GROUND, "#8fbcd6");
        for (let i = 3; i < h.w - 3; i += 5) { R(x + i, GROUND + 18, 3, 4, "#dff4ff"); R(x + i + 1, GROUND + 15, 1, 3, "#dff4ff"); } }
      if (h.type === "icicle") { const sh = h.st === 1 ? Math.round(Math.sin(t * 60)) : 0, y = Math.round(h.y);
        if (h.st !== 3) { R(x + sh, y, 10, 4, "#dff4ff"); R(x + 2 + sh, y + 4, 6, 5, "#bfe3f2"); R(x + 3 + sh, y + 9, 4, 3, "#9fd0ea"); R(x + 4 + sh, y + 12, 2, 2, "#ffffff"); }
        if (h.st === 0) R(x - 2, 0, 14, 1, "#ffffff55"); }
      if (h.type === "laser") { const on = LASER_ON(h), k = (S.t + h.t) % 2.6, warn = !on && k > 2.2;
        R(x - 3, GROUND - 8, 3, 8, "#3a4a66"); R(x + h.w, GROUND - 8, 3, 8, "#3a4a66"); R(x - 3, GROUND - 9, 3, 1, on ? "#ff4fb8" : "#2ef2ff"); R(x + h.w, GROUND - 9, 3, 1, on ? "#ff4fb8" : "#2ef2ff");
        if (on) { R(x, GROUND - 5, h.w, 1, "#ffffff"); R(x, GROUND - 6, h.w, 1, "#ff4fb8"); R(x, GROUND - 4, h.w, 1, "#ff4fb8"); R(x, GROUND - 8, h.w, 6, "#ff4fb822"); }
        else if (warn && Math.floor(t * 16) % 2) R(x, GROUND - 5, h.w, 1, "#ff4fb877"); }
      if (h.type === "vent") { const v = VENT_H(h);
        R(x, GROUND - 1, h.w, 2, "#2c2038"); R(x + 2, GROUND - 2, h.w - 4, 1, "#5a4a68");
        if (v > 2) for (let yy = 0; yy < v; yy += 4) { const wob = Math.round(Math.sin(yy * .3 + t * 20) * 2), ww = 6 + yy / 8; ctx.globalAlpha = .85 - yy / v * .6; R(x + 7 - ww / 2 + wob, GROUND - 4 - yy, ww, 4, "#f2f2f2"); ctx.globalAlpha = 1; }
        else if (((S.t + h.t) % 2.8) > 2.3) R(x + 5, GROUND - 4, 4, 2, "#f2f2f288"); }
    }
  }

  /* ---------- Backgrounds ---------- */
  const BGW = 768, BG = {};
  function skyBands(x, stops) {
    const n = stops.length - 1, steps = n * 5, bh = Math.ceil(H / steps);
    for (let i = 0; i < steps; i++) { const t = i / steps, k = Math.min(n - 1, Math.floor(t * n)), f = t * n - k; x.fillStyle = mix(stops[k], stops[k + 1], Math.round(f * 4) / 4); x.fillRect(0, i * bh, BGW, bh + 1); }
  }
  function ridge(x, r, base, amp, step, col) {
    x.fillStyle = col; let y = base;
    for (let i = 0; i < BGW; i += step) { y = clamp(y + (r() - .5) * amp, base - amp, base + amp * .4); const yy = Math.round(y + Math.sin(i / 90 * Math.PI * 2 / 8.53) * amp * .5); x.fillRect(i, yy, step, H - yy); }
  }
  function blob(x, cx, cy, rr) { for (let yy = -rr; yy < rr; yy += 2) { const ww = Math.round(Math.sqrt(rr * rr - yy * yy)); x.fillRect(Math.round(cx - ww), Math.round(cy + yy), ww * 2, 2); } }
  function buildBackgrounds() {
    { // JUNGLE
      const [sky, s] = makeCanvas(BGW, H); skyBands(s, ["#0d2420", "#1b4637", "#3e7a50", "#86b065"]);
      s.fillStyle = "#f6e7a633"; s.fillRect(550, 30, 34, 34); s.fillStyle = "#f6e7a6"; s.fillRect(560, 40, 14, 14);
      const [far, f] = makeCanvas(BGW, H), r = rnd(3); ridge(f, r, 118, 30, 6, "#24523b"); ridge(f, r, 140, 18, 4, "#1d4431");
      const [mid, m] = makeCanvas(BGW, H), r2 = rnd(9);
      for (let i = 0; i < 16; i++) { const tx = Math.floor(r2() * BGW), th = 60 + r2() * 60; m.fillStyle = "#3a2a1c"; m.fillRect(tx, GROUND - th, 5, th);
        for (let k = 0; k < 6; k++) { m.fillStyle = k % 2 ? "#1f5a33" : "#2b7a40"; blob(m, tx + (r2() - .5) * 40, GROUND - th + (r2() - .3) * 18, 10 + r2() * 12); } }
      for (let i = 0; i < 40; i++) { m.fillStyle = "#14402a"; m.fillRect(r2() * BGW, GROUND - 6 - r2() * 8, 3 + r2() * 6, 14); }
      BG.jungle = { sky, far, mid, ground: ["#58b04a", "#3c8a34", "#5b3a22", "#4a2e1a"] };
    }
    { // GLACIER
      const [sky, s] = makeCanvas(BGW, H); skyBands(s, ["#070f24", "#14305a", "#2c5d8f", "#7fb6d8"]);
      const r = rnd(5); for (let i = 0; i < 60; i++) { s.fillStyle = r() > .5 ? "#ffffffcc" : "#ffffff66"; s.fillRect(r() * BGW, r() * 110, 1, 1); }
      const [far, f] = makeCanvas(BGW, H);
      for (let i = 0; i < 7; i++) { const cx = 60 + i * 110 + r() * 30, top = 60 + r() * 40, base = 170;
        for (let y = top; y < base; y++) { const w = (y - top) * .9; f.fillStyle = "#dfeffa"; f.fillRect(cx - w, y, w, 1); f.fillStyle = "#9cc3df"; f.fillRect(cx, y, w, 1); } }
      const [mid, m] = makeCanvas(BGW, H), r2 = rnd(12);
      for (let i = 0; i < 22; i++) { const px = r2() * BGW, ph = 26 + r2() * 30;
        for (let k = 0; k < ph; k += 3) { const w = Math.round((k / ph) * 10) + 1; m.fillStyle = "#1d4d5c"; m.fillRect(px - w, GROUND - ph + k, w * 2, 3); m.fillStyle = "#e8f6ff"; m.fillRect(px - w, GROUND - ph + k, w, 1); } }
      BG.glacier = { sky, far, mid, ground: ["#e6f7ff", "#a8d8ef", "#5c97c2", "#3d78a6"] };
    }
    { // CYBER CITY
      const [sky, s] = makeCanvas(BGW, H); skyBands(s, ["#0a0418", "#1d0a3c", "#3a0f5c", "#6a1a6e"]);
      const r = rnd(21); for (let i = 0; i < 40; i++) { s.fillStyle = "#ffffff88"; s.fillRect(r() * BGW, r() * 90, 1, 1); }
      s.fillStyle = "#ff4fb855"; blob(s, 520, 60, 16);
      const [far, f] = makeCanvas(BGW, H);
      for (let x = 0; x < BGW; x += 18 + Math.floor(r() * 14)) { const bh = 60 + r() * 90, bw = 14 + r() * 16; f.fillStyle = "#170a33"; f.fillRect(x, GROUND - bh, bw, bh);
        for (let wy = GROUND - bh + 4; wy < GROUND - 6; wy += 6) for (let wx = x + 3; wx < x + bw - 3; wx += 4) if (r() > .7) { f.fillStyle = r() > .5 ? "#2ef2ff66" : "#ff4fb866"; f.fillRect(wx, wy, 1, 2); } }
      const [mid, m] = makeCanvas(BGW, H), r2 = rnd(33); BG.signs = [];
      for (let x = 0; x < BGW; x += 40 + Math.floor(r2() * 30)) { const bh = 40 + r2() * 70, bw = 26 + r2() * 20; m.fillStyle = "#24104d"; m.fillRect(x, GROUND - bh, bw, bh); m.fillStyle = "#3a1a70"; m.fillRect(x, GROUND - bh, 2, bh);
        for (let wy = GROUND - bh + 5; wy < GROUND - 8; wy += 7) for (let wx = x + 5; wx < x + bw - 4; wx += 6) { m.fillStyle = r2() > .6 ? "#ffe08a" : "#2a1660"; m.fillRect(wx, wy, 3, 3); }
        if (r2() > .45) BG.signs.push({ x: x + 4, y: GROUND - bh + 8 + r2() * 20, w: Math.floor(bw - 8), c: r2() > .5 ? "#ff4fb8" : "#2ef2ff", ph: r2() * 9 }); }
      BG.cyber = { sky, far, mid, ground: ["#2ef2ff", "#2a2a48", "#1c1c34", "#14142a"] };
    }
    { // VIENNA
      const [sky, s] = makeCanvas(BGW, H); skyBands(s, ["#141632", "#3a2c5a", "#9a5a6a", "#f0a868"]);
      const [far, f] = makeCanvas(BGW, H), r = rnd(44);
      f.fillStyle = "#3a2c4a"; for (let x = 0; x < BGW; x += 6) { const h = 30 + Math.round(r() * 10); f.fillRect(x, GROUND - 10 - h, 6, h + 10); }
      // Stephansdom: nave, steep tiled roof, south tower spire
      f.fillStyle = "#2c2038"; f.fillRect(100, GROUND - 60, 70, 60);
      for (let k = 0; k < 26; k++) f.fillRect(100 + k, GROUND - 60 - k, 70 - 2 * k > 0 ? 70 - 2 * k : 1, 1);
      for (let k = 0; k < 90; k++) { const w = Math.max(1, Math.round(9 - k / 10)); f.fillRect(176 - w, GROUND - 60 - k, w * 2, 1); } f.fillRect(167, GROUND - 60, 18, 60);
      f.fillStyle = "#c9a75a"; for (let y = GROUND - 80; y < GROUND - 62; y += 4) for (let x = 112; x < 160; x += 6) if ((x + y) % 12 === 0) f.fillRect(x, y, 2, 1);
      // Karlskirche
      f.fillStyle = "#2c2038"; f.fillRect(560, GROUND - 46, 60, 46); blob(f, 590, GROUND - 50, 16); f.fillRect(588, GROUND - 76, 4, 12); f.fillRect(552, GROUND - 74, 7, 74); f.fillRect(621, GROUND - 74, 7, 74);
      const [mid, m] = makeCanvas(BGW, H), G = GROUND, F = (x, y, w, h, c) => { m.fillStyle = c; m.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
      const lit = (x, y) => ((x * 7 + y * 3) % 5) < 2;
      const statue = (x, y, c = "#4a5a52") => { F(x, y - 5, 2, 5, c); F(x - 1, y - 3, 1, 2, c); F(x + 2, y - 4, 1, 2, c); F(x, y - 6, 2, 1, c); };
      const win = (x, y, w, h, deco) => { F(x, y, w, h, "#5a4a3a"); if (lit(x, y)) F(x + 1, y + 1, w - 2, h - 2, "#ffd88a"); if (deco === "ped") { F(x - 1, y - 2, w + 2, 1, "#fff8e8"); F(x + 1, y - 3, w - 2, 1, "#fff8e8"); } if (deco === "arch") F(x + 1, y - 1, w - 2, 1, "#5a4a3a"); };
      const pediment = (x, y, w, h, c) => { for (let k = 0; k < h; k++) F(x + k * w / (2 * h), y - k, w - k * w / h, 1, c); };
      // Gründerzeit houses in different colours, some with roof statues and corner domes
      const house = (x, w, h, c, trim, roof, opt = {}) => {
        F(x, G - h, w, h, c); F(x, G - h - 3, w, 3, trim); F(x, G - h + 8, w, 1, trim);
        for (let k = 0; k < 6; k++) F(x + k, G - h - 3 - k, w - 2 * k, 1, roof);
        for (let wy = G - h + 12; wy < G - 16; wy += 12) for (let wx = x + 5; wx < x + w - 6; wx += 10) win(wx, wy, 5, 8, wy < G - h + 20 ? "ped" : "");
        if (opt.balcony) for (let wy = G - h + 22; wy < G - 16; wy += 24) F(x + 3, wy, w - 6, 1, "#3a2f28");
        if (opt.statues) for (let sx = x + 4; sx < x + w - 2; sx += 14) statue(sx, G - h - 3, opt.statues);
        if (opt.dome) { for (let k = 0; k < 8; k++) F(x + w - 13 + Math.round(k / 2), G - h - 3 - k - 1, 12 - k, 1, "#5f9e8a"); F(x + w - 8, G - h - 14, 2, 3, "#c9a75a"); }
        F(x + w / 2 - 4, G - 14, 8, 14, "#3a2f28"); F(x + w / 2 - 3, G - 15, 6, 1, "#3a2f28");
      };
      let x = 0;
      // Burgtheater: curved central bay with arcade, green copper roof, statues, pedimented wings
      { const bx = 2, cream = "#efe6d2";
        F(bx, G - 50, 50, 50, cream); F(bx + 120, G - 50, 50, 50, cream); F(bx + 50, G - 58, 70, 58, cream);
        pediment(bx + 5, G - 50, 40, 10, "#e3d6bc"); pediment(bx + 125, G - 50, 40, 10, "#e3d6bc");
        for (let k = 0; k < 11; k++) F(bx + 50 + k, G - 58 - k, 70 - 2 * k, 1, k % 3 ? "#5f9e8a" : "#4e8a76");
        F(bx + 81, G - 75, 8, 6, "#5f9e8a"); F(bx + 83, G - 80, 4, 5, "#4e8a76"); F(bx + 84, G - 83, 2, 3, "#c9a75a");
        for (let i = 0; i < 6; i++) { const ax = bx + 54 + i * 11; win(ax, G - 46, 7, 11, "arch"); F(ax - 2, G - 52, 1, 40, "#fffaf0"); }
        F(bx + 120, G - 52, 1, 40, "#fffaf0"); F(bx + 50, G - 30, 70, 2, "#e3d6bc");
        for (let i = 0; i < 6; i++) win(bx + 56 + i * 11, G - 24, 6, 8, "");
        F(bx + 78, G - 14, 14, 14, "#3a2f28"); F(bx + 80, G - 16, 10, 2, "#3a2f28"); F(bx + 80, G - 12, 10, 12, "#ffd88a55");
        for (const wx of [bx, bx + 120]) for (let wy = G - 36; wy < G - 12; wy += 13) for (let k = 0; k < 3; k++) win(wx + 8 + k * 14, wy, 6, 9, wy < G - 30 ? "ped" : "");
        for (const sx of [bx + 50, bx + 64, bx + 104, bx + 118, bx + 2, bx + 46, bx + 122, bx + 166]) statue(sx, sx > bx + 48 && sx < bx + 120 ? G - 58 : G - 50);
        statue(bx + 23, G - 60, "#c9a75a"); statue(bx + 143, G - 60, "#c9a75a");
        x = bx + 174; }
      house(x, 58, 60, "#e8c4b4", "#d4a898", "#4a3a48", { balcony: true, dome: true }); x += 62;
      // Parliament: Greek temple front, chariots on the wings, golden Athena fountain
      { const px = x, c = "#efe6d2";
        F(px, G - 40, 22, 40, c); F(px + 98, G - 40, 22, 40, c); F(px + 18, G - 52, 84, 52, "#e3d9c6");
        F(px + 18, G - 8, 84, 8, "#d8cfbf"); F(px + 24, G - 4, 72, 4, "#cfc5b3");
        F(px + 20, G - 52, 80, 4, "#fffaf0"); pediment(px + 20, G - 53, 80, 13, c); F(px + 52, G - 60, 16, 3, "#d8cfbf");
        for (let i = 0; i < 8; i++) F(px + 24 + i * 10, G - 48, 3, 40, "#fffaf0");
        for (const qx of [px + 3, px + 101]) { F(qx, G - 45, 14, 3, "#2c3a34"); F(qx + 1, G - 48, 2, 3, "#2c3a34"); F(qx + 5, G - 49, 2, 4, "#2c3a34"); F(qx + 9, G - 48, 2, 3, "#2c3a34"); F(qx + 12, G - 51, 2, 6, "#2c3a34"); }
        for (const wx of [px + 4, px + 102]) for (let wy = G - 32; wy < G - 8; wy += 12) win(wx + 3, wy, 9, 7, "ped");
        F(px + 46, G - 6, 28, 6, "#c9c0b0"); F(px + 50, G - 8, 20, 2, "#7fb6d6"); F(px + 58, G - 30, 4, 22, "#d4a640"); F(px + 58, G - 33, 4, 3, "#e8c060"); F(px + 63, G - 38, 1, 28, "#d4a640"); F(px + 55, G - 22, 3, 6, "#d4a640");
        x = px + 124; }
      house(x, 56, 56, "#f0c84a", "#d4a640", "#3f5a3a", { statues: "#4a5a52" }); x += 60;
      // Rathaus: neo-gothic, tall central tower with the Rathausmann on top
      { const rx = x, c = "#d9cdb4";
        F(rx, G - 48, 100, 48, c); F(rx, G - 50, 100, 2, "#c4b69a");
        for (let i = 0; i < 9; i++) { const wx = rx + 5 + i * 10; F(wx, G - 40, 5, 12, "#5a4a3a"); F(wx + 1, G - 42, 3, 2, "#5a4a3a"); F(wx + 2, G - 43, 1, 1, "#5a4a3a"); if (lit(wx, 1)) F(wx + 1, G - 38, 3, 9, "#ffd88a"); }
        for (let i = 0; i < 9; i++) { const ax = rx + 5 + i * 10; F(ax, G - 18, 6, 18, "#4a3f36"); F(ax + 1, G - 20, 4, 2, "#4a3f36"); }
        F(rx + 42, G - 100, 16, 52, c); for (let y = G - 96; y < G - 54; y += 12) { F(rx + 47, y, 6, 8, "#5a4a3a"); F(rx + 48, y - 1, 4, 1, "#5a4a3a"); }
        for (let k = 0; k < 22; k++) { const w = Math.max(1, Math.round(8 - k / 3)); F(rx + 50 - w, G - 100 - k, w * 2, 1, k % 4 ? "#8a8496" : "#6a6478"); }
        statue(rx + 49, G - 122, "#2c3a34");
        for (const tx of [rx + 3, rx + 91]) { F(tx, G - 64, 6, 16, c); for (let k = 0; k < 8; k++) F(tx + Math.floor(k / 3), G - 64 - k, 6 - 2 * Math.floor(k / 3), 1, "#8a8496"); }
        x = rx + 104; }
      house(x, 60, 64, "#c9dbe8", "#a9bfcf", "#3a4458", { balcony: true, statues: "#e8e2d4" }); x += 64;
      // Secession: the golden cabbage dome
      { const sx = x; F(sx, G - 46, 70, 46, "#efe6d2"); F(sx + 29, G - 20, 12, 20, "#3a2f28"); F(sx + 4, G - 46, 6, 46, "#e3d6bc"); F(sx + 60, G - 46, 6, 46, "#e3d6bc");
        m.fillStyle = "#d4a640"; for (let y = 0; y < 22; y++) { const w = Math.round(Math.sqrt(484 - (22 - y) ** 2)); m.fillRect(sx + 35 - w, G - 68 + y, w * 2, 1); }
        m.fillStyle = "#fff3b0"; for (let i = 0; i < 26; i++) m.fillRect(sx + 20 + (i * 7) % 30, G - 64 + (i * 5) % 18, 1, 1); x = sx + 74; }
      house(x, BGW - x - 2, 58, "#d8d2c8", "#bdb5a8", "#4a3a48", { dome: true });
      BG.vienna = { sky, far, mid, ground: ["#8a7f96", "#6a6078", "#4e4660", "#3c3550"] };
    }
  }
  function drawExtras(key, cam, t, alpha, back) {
    ctx.globalAlpha = alpha;
    if (back) { if (key === "glacier") drawAurora(t); if (key === "vienna") drawWheel(cam, t); ctx.globalAlpha = 1; return; }
    if (key === "jungle") {
      for (let i = 0; i < 18; i++) { const x = ((i * 97 - cam * .6) % (W + 20) + W + 20) % (W + 20) - 10, y = 70 + (i * 37) % 100 + Math.sin(t * 1.5 + i) * 6; if (Math.sin(t * 3 + i * 2) > 0) R(x, y, 1, 1, "#f6ff8a"); }
      for (let i = 0; i < 9; i++) { const x = ((i * 53 - cam * 1.25) % (W + 60) + W + 60) % (W + 60) - 30, len = 20 + (i * 13) % 40, sw = Math.sin(t * 1.2 + i) * 3;
        for (let k = 0; k < len; k += 2) R(x + Math.sin(k / 8) * sw, k, 2, 2, k % 6 ? "#1f5a33" : "#2b7a40"); R(x + sw, len, 3, 2, "#3fae52"); }
    } else if (key === "glacier") {
      for (let i = 0; i < 50; i++) { const x = ((i * 71 + t * 12 - cam * .8) % W + W) % W, y = (i * 43 + t * (18 + i % 5 * 4)) % H; R(x, y, i % 3 ? 1 : 2, i % 3 ? 1 : 2, "#ffffffcc"); }
    } else if (key === "cyber") {
      for (const s of BG.signs) { if (Math.sin(t * 6 + s.ph) < -.7) continue; const x = ((s.x - cam * .45) % BGW + BGW) % BGW; for (const xx of [x, x - BGW]) { R(xx, s.y, s.w, 3, s.c); R(xx, s.y + 3, s.w, 1, s.c + "55"); } }
      const ga = ctx.globalAlpha; ctx.globalAlpha = ga * .6; for (let i = 0; i < 2; i++) { const x = ((t * (22 + i * 9) + i * 230) % (W + 60)) - 30, y = 30 + i * 16; R(x, y, 10, 3, "#2a2a48"); R(x + 2, y - 2, 5, 2, "#2ef2ff"); R(x - 3, y + 1, 3, 1, "#ff4fb8"); } ctx.globalAlpha = ga;
      for (let i = 0; i < 70; i++) { const x = ((i * 53 - t * 30 - cam * .9) % W + W) % W, y = ((i * 37 + t * 220) % (H + 20)) - 10; R(x, y, 1, 4, "#7fd6e655"); }
    } else if (key === "vienna") {
      for (let i = 0; i < 26; i++) { const x = ((i * 89 + Math.sin(t + i) * 10 - cam * .7 + t * 8) % W + W) % W, y = (i * 47 + t * (10 + i % 4 * 3)) % H; R(x, y, 2, 1, i % 2 ? "#f2c94c" : "#d4a640"); }
    }
    ctx.globalAlpha = 1;
  }
  function drawAurora(t) { for (let b = 0; b < 3; b++) for (let x = 0; x < W; x += 3) { const y = 26 + b * 9 + Math.sin(x / 40 + t * .7 + b) * 8 + Math.sin(x / 13 + t * 1.3) * 2; R(x, y, 3, 2, b === 1 ? "#5fffc455" : "#2ef2ff33"); } }
  function drawWheel(cam, t) {
    const cx = ((560 - cam * .3) % BGW + BGW) % BGW - 60, cy = GROUND - 84, rr = 40;
    for (const ox of [cx, cx - BGW, cx + BGW]) { if (ox < -60 || ox > W + 60) continue;
      for (let k = 0; k < 84; k++) { R(ox - k * .42, cy + k, 2, 1, "#2c2038"); R(ox + k * .42, cy + k, 2, 1, "#2c2038"); }
      for (let a = 0; a < 110; a++) { const an = a / 110 * Math.PI * 2; R(ox + Math.cos(an) * rr, cy + Math.sin(an) * rr, 1, 1, "#2c2038"); }
      for (let a = 0; a < 15; a++) { const an = a / 15 * Math.PI * 2 + t * .15; for (let k = 4; k < rr; k += 3) R(ox + Math.cos(an) * k, cy + Math.sin(an) * k, 1, 1, "#2c2038"); R(ox + Math.cos(an) * rr - 2, cy + Math.sin(an) * rr - 1, 4, 3, "#c9a75a"); }
      R(ox - 3, cy - 3, 6, 6, "#2c2038"); }
  }
  function drawWorldBackground(cam, t) {
    const cx = cam + W / 2, wi = worldAt(cx), w = WORLDS[wi], next = WORLDS[wi + 1], prev = WORLDS[wi - 1];
    const fadeNext = next ? clamp((cx - (w.x0 + w.len - 120)) / 240, 0, 1) : 0, fadePrev = prev ? clamp(((w.x0 + 120) - cx) / 240, 0, 1) : 0;
    const layer = (key, a) => {
      const b = BG[key]; ctx.globalAlpha = a; ctx.drawImage(b.sky, 0, 0);
      const o1 = Math.round(-((cam * .2) % BGW)); ctx.drawImage(b.far, o1, 0); ctx.drawImage(b.far, o1 + BGW, 0);
      ctx.globalAlpha = 1; drawExtras(key, cam, t, a, true); ctx.globalAlpha = a;
      const o2 = Math.round(-((cam * .45) % BGW)); ctx.drawImage(b.mid, o2, 0); ctx.drawImage(b.mid, o2 + BGW, 0);
      ctx.globalAlpha = 1; drawExtras(key, cam, t, a, false);
    };
    layer(w.key, 1); if (fadeNext > 0) layer(next.key, fadeNext); if (fadePrev > 0) layer(prev.key, fadePrev);
  }
  function drawGround(cam) {
    const start = Math.floor(cam / 16) * 16;
    for (let x = start; x < cam + W + 16; x += 16) {
      const wk = WORLDS[worldAt(x)].key, g = BG[wk].ground, sx = Math.round(x - cam), n = x / 16;
      R(sx, GROUND, 16, H - GROUND, g[2]); R(sx, GROUND, 16, 3, g[0]); R(sx, GROUND + 3, 16, 2, g[1]);
      R(sx + (n % 2 ? 3 : 9), GROUND + 9, 4, 3, g[3]); R(sx + (n % 3 ? 11 : 1), GROUND + 20, 3, 2, g[3]);
      if (wk === "cyber" && n % 4 === 0) R(sx, GROUND + 3, 16, 1, "#ff4fb8");
      if (wk === "jungle" && n % 3 === 0) { R(sx + 4, GROUND - 3, 1, 3, "#58b04a"); R(sx + 6, GROUND - 2, 1, 2, "#3c8a34"); }
      if (wk === "vienna" && n % 9 === 0) { R(sx + 7, GROUND - 34, 2, 34, "#2c2038"); R(sx + 4, GROUND - 38, 8, 5, "#2c2038"); R(sx + 5, GROUND - 37, 6, 3, "#ffd88a"); }
    }
  }
  function drawPlatform(p, cam, t) {
    const g = BG[WORLDS[p.world].key].ground, x = Math.round(p.x - cam), y = Math.round(p.y);
    if (p.type === "hidden") {
      const sw = level.switches[p.sw];
      if (sw.t <= 0) { if (Math.sin(t * 3 + p.k) > .9) R(x + p.w / 2, y - 2, 1, 1, "#7fd06a88"); return; }
      if (sw.t < 2.2 && Math.floor(sw.t * 8) % 2) return;
      R(x, y, p.w, 4, "#2b7a40"); R(x, y, p.w, 1, "#7fd06a"); for (let i = 1; i < p.w; i += 5) R(x + i, y + 4, 1, 3, "#1f5a33"); return;
    }
    if (p.type === "blink") {
      const on = platActive(p, t), ph = ((t + p.off) % p.per) / (p.per * .5), warn = on && ph > .78;
      if (!on) { for (let i = 0; i < p.w; i += 3) R(x + i, y, 1, 1, "#ff4fb855"); return; }
      R(x, y, p.w, 4, warn && Math.floor(t * 16) % 2 ? "#ff4fb8" : "#2ef2ff"); R(x, y + 4, p.w, 2, "#2ef2ff44"); return;
    }
    if (p.type === "crumble") {
      if (p.st === 2) { if (p.fall < 60) { ctx.globalAlpha = Math.max(0, 1 - p.fall / 60); R(x, y + p.fall, p.w, 5, "#bfe3f2"); ctx.globalAlpha = 1; } else if (p.tm < .6) { ctx.globalAlpha = .4; R(x, y, p.w, 5, "#bfe3f2"); ctx.globalAlpha = 1; } return; }
      const sh = p.st === 1 ? Math.round(Math.sin(t * 60)) : 0;
      R(x + sh, y, p.w, 5, "#bfe3f2"); R(x + sh, y, p.w, 1, "#ffffff"); R(x + sh + 4, y + 1, 1, 3, "#6fa3c7"); R(x + sh + 11, y + 2, 1, 3, "#6fa3c7"); return;
    }
    if (p.type === "wheel") { if (level_wheel.st === "done") return; R(x, y, p.w, 3, "#c9a75a"); R(x + 2, y + 3, p.w - 4, 6, "#8a2a3f"); R(x + 4, y + 4, 3, 3, "#ffd88a"); R(x + 9, y + 4, 3, 3, "#ffd88a"); return; }
    R(x, y, p.w, 6, g[2]); R(x, y, p.w, 2, g[0]); R(x, y + 6, p.w, 1, "#00000055");
    if (p.spike) { const sw = Math.round(p.w * .45), sx = p.spike === "l" ? x : x + p.w - sw; for (let i = 0; i < sw; i += 3) { R(sx + i, y - 2, 3, 2, "#9aa3b0"); R(sx + i + 1, y - 4, 1, 2, "#e8edf3"); } }
    for (let i = 4; i < p.w - 2; i += 8) R(x + i, y + 3, 2, 2, g[3]);
    if (p.type === "move") { R(x + p.w / 2 - 1, y + 6, 2, 2, "#ffd88a"); }
  }
  function drawSwitch(s, cam, t) {
    const x = Math.round(s.x - cam), y = s.y, on = s.t > 0;
    R(x - 6, y - 3, 12, 3, "#5a5068"); R(x - 4, y - (on ? 4 : 6), 8, on ? 1 : 3, on ? "#2fd06b" : "#8a2a3f");
    if (!on && Math.sin(t * 4) > 0) R(x - 1, y - 9, 2, 2, "#2fd06b");
  }
  function drawCrackedSign(x, cam) {
    const sx = Math.round(x - cam), y = GROUND;
    R(sx, y - 30, 3, 30, "#4a3420"); R(sx - 1, y - 30, 1, 30, "#2a1c10");
    R(sx - 16, y - 44, 36, 15, "#7a5632"); R(sx - 16, y - 44, 36, 1, "#a07848"); R(sx - 16, y - 30, 36, 1, "#3a2814");
    R(sx - 9, y - 44, 1, 4, "#2a1c10"); R(sx - 8, y - 40, 1, 3, "#2a1c10"); R(sx - 7, y - 37, 1, 2, "#2a1c10"); R(sx + 12, y - 43, 1, 3, "#2a1c10"); R(sx + 11, y - 40, 1, 4, "#2a1c10"); R(sx + 17, y - 44, 3, 2, "#0d2420");
    ctx.fillStyle = "#f3e6d8"; ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top"; ctx.fillText("2012", sx - 14, y - 40);
  }
  function drawSign(m, cam, hit, wkey) {
    const x = Math.round(m.x - cam), y = GROUND;
    R(x, y - 30, 2, 30, "#3a2a1c");
    const col = { jungle: "#6b4a2a", glacier: "#2d5f82", cyber: "#3a1a70", vienna: "#8a6a2a" }[wkey];
    R(x - 15, y - 41, 32, 13, hit ? "#c9a75a" : col); R(x - 15, y - 41, 32, 1, "#ffffff44"); R(x - 15, y - 29, 32, 1, "#00000066");
    ctx.fillStyle = hit ? "#0e1a2b" : "#f3e6d8"; ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top"; ctx.fillText(m.y, x - 15 + Math.round((32 - ctx.measureText(m.y).width) / 2), y - 38);
  }
  function drawGem(g, cam, t, cols) {
    const s = Math.max(.18, Math.abs(Math.cos(t * 3 + g.phase))), bob = Math.round(Math.sin(t * 2.5 + g.phase) * 2);
    const cx = Math.round(g.x - cam), cy = Math.round(g.y + bob);
    for (let r = 0; r < 9; r++) { const hw = r < 4 ? r + 1 : 8 - r, w = Math.max(1, Math.round(hw * s));
      R(cx - w, cy - 4 + r, w, 1, r < 3 ? cols[1] : cols[0]); R(cx, cy - 4 + r, w, 1, r < 3 ? cols[0] : cols[2]); }
    if (Math.sin(t * 4 + g.phase * 3) > .85) { R(cx - 1, cy - 8, 3, 1, "#ffffff"); R(cx, cy - 9, 1, 3, "#ffffff"); }
  }

  /* ---------- HUD + overlays ---------- */
  const hud = { gems: $("#jgGems"), gemsT: $("#jgGemsT"), relics: $("#jgRelics"), hearts: $("#jgHearts"), boss: $("#jgBoss"), bossBar: $("#jgBossBar"),
    toasts: $("#jgToasts"), card: $("#jgCard"), center: $("#jgCenter"), banner: $("#jgBanner"), score: $("#jgScore") };
  const relicImgs = RELICS.map((r, i) => { const [a, ax] = makeCanvas(24, 24); ax.drawImage(r, 0, 0, 24, 24); const [b, bx] = makeCanvas(24, 24); bx.drawImage(RELIC_SIL[i], 0, 0, 24, 24); return { on: a.toDataURL(), off: b.toDataURL() }; });
  function renderRelics() {
    hud.relics.innerHTML = WORLDS.map((w, i) => `<span class="slot${S.relics[i] ? " got" : ""}"><img src="${S.relics[i] ? relicImgs[i].on : relicImgs[i].off}" alt="${S.relics[i] ? w.relic.name : "Relic not found yet"}"></span>`).join("");
  }
  function renderHearts() {
    const show = S.ship && ["boss", "bossIntro", "dead"].includes(S.mode);
    hud.hearts.innerHTML = show ? Array.from({ length: 2 }, (_, i) => `<i class="${i < S.ship.hp ? "on" : ""}"></i>`).join("") : "";
  }
  function toast(text, color, plain) {
    const d = document.createElement("div"); d.className = "jg-toast"; d.innerHTML = `<i style="background:${color}"></i><span>${plain ? "" : "+ "}${text}</span>`;
    hud.toasts.prepend(d); while (hud.toasts.children.length > 4) hud.toasts.lastChild.remove();
    setTimeout(() => d.classList.add("out"), 3600); setTimeout(() => d.remove(), 4100);
  }
  let cardTimer = 0, bannerTimer = 0;
  let yearTimer = 0;
  function showYear(m, w) {
    const el = $("#jgYear"); el.classList.remove("show", "out"); void el.offsetWidth;
    el.innerHTML = `<b>${m.y}</b><strong>${m.t}</strong><span>${m.p}</span>`; el.classList.add("show"); yearTimer = 5.2;
  }
  function showCard(m, w) { hud.card.innerHTML = `<p class="yr">${m.y}<span>${w.name}</span></p><h3>${m.t}</h3><p>${m.p}</p>`; hud.card.classList.add("show"); cardTimer = 7.5; }
  function banner(top, big, sub, secs = 2.8) { hud.banner.innerHTML = `<small>${top}</small><b>${big}</b>${sub ? `<em>${sub}</em>` : ""}`; hud.banner.classList.add("show"); bannerTimer = secs; }
  function centerPanel(html) { hud.center.innerHTML = html; hud.center.hidden = !html; }

  /* ---------- State ---------- */
  let S, level, keys = {}, pressed = {}, open = false, raf, last, shake = 0, particles = [], floaters = [], lastFocus, shownScore = 0;
  const touch = { l: 0, r: 0, j: 0, drag: false, tx: 0, ty: 0 };
  function reset() {
    level = buildLevel();
    S = { mode: "platform", t: 0, cam: 0, war: newWar(), ice: { next: 2.5, drops: [] }, tut: [1, 0, 0], p: { x: 28, y: GROUND, vx: 0, vy: 0, ground: true, face: 1, anim: 0, coyote: 0, buffer: 0, hidden: false },
      relics: [false, false, false, false], gems: 0, score: 0, playTime: 0, answers: [], runId: (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)), sent: false, worldSeen: -1, signs: new Set(), cut: null, ship: null, boss: null, shots: [], enemyShots: [], drops: [], startTime: performance.now() };
    hud.gemsT.textContent = level.gems.length; hud.gems.textContent = "0"; particles = []; floaters = []; cardTimer = 0; shownScore = 0; hud.score.textContent = "0";
    hud.boss.hidden = true; centerPanel(""); hud.card.classList.remove("show"); hud.toasts.innerHTML = "";
    renderRelics(); renderHearts(); root.classList.remove("boss-mode"); music.name = "~";
  }

  function addScore(n, x, y, world) { S.score += n; floaters.push({ x, y, text: (n < 0 ? "" : "+") + n, life: 1, world }); }

  /* ---------- Platform mode ---------- */
  const SPEED = 92, JUMP = 238, G = 720;
  const jumpHeld = () => keys[" "] || keys.ArrowUp || keys.w || keys.W || touch.j;
  function updatePlatform(dt) {
    const p = S.p, left = keys.ArrowLeft || keys.a || keys.A || touch.l, right = keys.ArrowRight || keys.d || keys.D || touch.r;
    updatePlats(S.t, dt);
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    p.vx += (dir * SPEED - p.vx) * Math.min(1, dt * 14); if (dir) p.face = dir;
    // ride moving platforms
    if (p.on) { const pl = p.on; if (platActive(pl, S.t) && p.x + 5 > pl.x && p.x - 5 < pl.x + pl.w && p.vy >= 0) { p.x += pl.dx; p.y = pl.y; } else p.on = null; }
    if (pressed.jump) p.buffer = .14;
    p.buffer -= dt; p.coyote -= dt;
    if (p.buffer > 0 && (p.ground || p.coyote > 0)) { p.vy = -JUMP; p.ground = false; p.on = null; p.coyote = 0; p.buffer = 0; p.dj = true; sfx.jump(); dust(p.x, p.y, 5); }
    else if (pressed.jump && !p.ground && p.dj) { p.vy = -JUMP * .96; p.dj = false; p.buffer = 0; sfx.djump(); for (let i = 0; i < 8; i++) particles.push({ x: p.x, y: p.y - 2, vx: (i - 3.5) * 18, vy: 30 + Math.random() * 20, life: .3, c: "#fff3b0", g: 0 }); }
    p.vy += G * dt * (p.vy < 0 && !jumpHeld() ? 2.2 : 1);
    let ny = p.y + p.vy * dt; const was = p.ground; p.ground = false; let land = null;
    if (p.vy >= 0) {
      for (const pl of level.plats) { if (!platActive(pl, S.t)) continue;
        if (p.x + 5 > pl.x && p.x - 5 < pl.x + pl.w && p.y <= pl.y + 3 + Math.max(0, -pl.dy) && ny >= pl.y) { ny = pl.y; p.vy = 0; p.ground = true; land = pl; } }
      if (ny >= GROUND && !inPit(p.x)) { ny = GROUND; p.vy = 0; p.ground = true; land = null; }
    }
    p.on = land; if (p.ground) p.dj = false;
    if (land && land.type === "crumble" && land.st === 0) { land.st = 1; land.tm = .45; sfx.crack(); }
    if (!was && p.ground) { dust(p.x, ny, 4); sfx.land(); }
    if (was && !p.ground && p.vy >= 0) { p.coyote = .1; p.dj = true; }
    p.y = ny; p.x = clamp(p.x + p.vx * dt + (p.kick > 0 ? p.kick * dt : 0), 8, LEVEL_END - 20); if (p.kick > 0) p.kick = Math.max(0, p.kick - 240 * dt);
    const prevStep = Math.floor(p.anim / 14); p.anim += Math.abs(p.vx) * dt;
    if (p.ground && Math.abs(p.vx) > 20 && Math.floor(p.anim / 14) !== prevStep) sfx.step();
    S.cam = lerp(S.cam, clamp(p.x - W * .4, 0, LEVEL_END - W), Math.min(1, dt * 6));
    updateHazards(dt, land); updateWar(dt); updateWheel(dt);
    TUT.forEach((g, i) => { if (S.tut[i] === 0 && g.at >= 0 && p.x > g.at) { S.tut[i] = .001; sfx.card(); for (let k = 0; k < 8; k++) particles.push({ x: g.x + (Math.random() - .5) * 40, y: GROUND - 1, vx: (Math.random() - .5) * 40, vy: -Math.random() * 30, life: .4, c: "#ffffff88", g: 60 }); } if (S.tut[i] > 0 && S.tut[i] < 1) S.tut[i] = Math.min(1, S.tut[i] + dt * 3); });
    // switches
    for (const s of level.switches) if (p.ground && p.on && Math.abs(p.x - s.x) < 9 && Math.abs(p.y - s.y) < 2 && s.t < 8.5) { if (s.t <= 0) { sfx.switchOn(); toast("Something appeared", "#2fd06b", true); } s.t = 9; }
    updateAnimals(dt);

    const wi = worldAt(p.x);
    if (wi !== S.worldSeen) { S.worldSeen = wi; const w = WORLDS[wi]; banner(`World ${wi + 1}`, w.name, w.years); sfx.world(); playMusic(w.key); }
    WORLDS.forEach((w, i) => w.milestones.forEach((m, j) => { const id = i + "-" + j; if (!S.signs.has(id) && p.x > w.x0 + m.x - 12) { S.signs.add(id); showYear(m, w); sfx.card(); } }));
    for (const g of level.gems) if (!g.got && Math.abs(g.x - p.x) < 11 && g.y > p.y - 30 && g.y < p.y + 6) {
      g.got = true; S.gems++; hud.gems.textContent = S.gems; const cols = WORLDS[g.world].gem;
      if (g.secret) { addScore(500, g.x, g.y - 8, true); toast(g.label, "#fff3b0"); sfx.secret(); shake = .2; } else { addScore(100, g.x, g.y - 8, true); toast(g.label, cols[0]); sfx.gem(); }
      hud.gems.parentElement.classList.remove("bump"); void hud.gems.offsetWidth; hud.gems.parentElement.classList.add("bump");
      for (let i = 0; i < (g.secret ? 40 : 16); i++) particles.push({ x: g.x, y: g.y, vx: (Math.random() - .5) * 140, vy: (Math.random() - .8) * 140, life: .7, c: g.secret ? ["#fff3b0", "#ffffff", cols[0]][i % 3] : cols[i % 2], g: 200 });
    }
    WORLDS.forEach((w, i) => { if (!S.relics[i] && Math.abs(w.relicX - p.x) < 12 && p.y > GROUND - 30) collectRelic(i); });
    if (S.qTimer > 0 && (S.qTimer -= dt) <= 0) askQuestion(S.qIndex);
  }
  function updateAnimals(dt) {
    const p = S.p;
    for (const a of level.animals) {
      a.t += dt; if (a.gone) continue;
      const k = FLEE[a.type], near = Math.abs(p.x - a.x) < 38 && Math.abs(p.y - a.y) < 60;
      if (a.state === "idle" || a.state === "wary") {
        if (a.state === "wary") { a.face = p.x < a.x ? -1 : 1; a.wt -= dt; }               // watch the player
        else if (a.type === "penguin") { a.x += Math.sin(a.t * 1.3) * 6 * dt; a.face = Math.cos(a.t * 1.3) > 0 ? 1 : -1; }
        else if (a.type === "pigeon" && Math.sin(a.t * .7) > .95) a.face *= -1;
        if (near && (a.state === "idle" || a.wt < 0)) {
          a.n = (a.n || 0) + 1; a.dir = p.x < a.x ? 1 : -1; a.face = a.dir;
          if (a.n >= 3) {                                                                     // third time: gone for good
            a.state = "flee"; const fast = Math.max(Math.abs(p.vx), SPEED) * 1.45;
            if (k === "fly") { a.vx = a.dir * fast; a.vy = -80; sfx.flap(); }
            if (k === "hop") { a.vx = a.dir * fast; a.vy = -150; sfx.hop(); }
            if (k === "slide") { a.vx = a.dir * fast * 1.2; sfx.hop(); }
            if (k === "leap") { a.vx = a.dir * fast; a.vy = -230; sfx.meow(); }
          } else {                                                                            // back off a little
            a.state = "back"; a.tx = a.x + a.dir * (30 + Math.random() * 12);
            if (a.ground < GROUND) a.ground = GROUND;
            a.vx = a.dir * (k === "slide" ? 110 : 85); a.vy = k === "fly" ? -110 : k === "slide" ? 0 : -120;
            k === "fly" ? sfx.flap() : k === "leap" && a.n === 2 ? sfx.meow() : sfx.hop();
          }
        }
        continue;
      }
      if (a.state === "ev") { updateEvent(a, dt); continue; }
      if ((a.state === "back" || a.state === "flee") && hazardAhead(a)) continue;
      if (a.air > 0) a.air -= dt;
      if (a.state === "back") {
        a.vy += (k === "fly" ? 380 : 520) * dt; a.x += a.vx * dt; a.y += a.vy * dt;
        if (a.y >= a.ground && pitAt(a.x)) { a.vy = Math.min(a.vy, -160); a.vx = a.dir * Math.max(Math.abs(a.vx), 70); }
        else if (a.y >= a.ground) { a.y = a.ground; a.vy = 0; if (k === "hop" && (a.tx - a.x) * a.dir > 4) { a.vy = -110; sfx.hop(); } }
        if ((a.tx - a.x) * a.dir <= 0 && a.y >= a.ground) { a.state = "wary"; a.wt = .55; a.vx = 0; }
        if (near && a.n < 3 && Math.abs(p.x - a.x) < 14) a.vx = a.dir * Math.max(Math.abs(a.vx), Math.abs(p.vx) * 1.3);
        continue;
      }
      if (k === "fly") { a.vy -= 60 * dt; a.vx += a.dir * 40 * dt; }
      else { a.vy += 520 * dt; }
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (k !== "fly" && a.y >= a.ground && pitAt(a.x)) { a.vy = -180; }
      else if (k !== "fly" && a.y >= a.ground) { a.y = a.ground; if (k === "hop") { a.vy = -150; sfx.hop(); } else if (k === "leap") { a.vy = -200; } else a.vy = 0; }
      if (a.x < S.cam - 60 || a.x > S.cam + W + 60 || a.y < -40) a.gone = true;
    }
  }
  const pitAt = x => level.hazards.some(h => (h.type === "river" || h.type === "crevasse" || h.type === "canal") && x > h.x - 1 && x < h.x + h.w + 1);
  function hazardAhead(a) {
    if (a.y < GROUND - 14 || a.air > 0) return false;                 // airborne: nothing to react to
    for (const h of level.hazards) {
      if (h.world !== a.world || !a.react[h.type] || (a.seen && a.seen.has(h))) continue;
      const hit = a.dir > 0 ? a.x >= h.x - 6 && a.x < h.x + h.w : a.x <= h.x + h.w + 6 && a.x > h.x;
      if (!hit) continue;
      (a.seen = a.seen || new Set()).add(h);
      a.ev = { k: a.react[h.type], h, t: 0, prev: a.state, step: 0 }; a.state = "ev";
      a.x = a.dir > 0 ? Math.min(a.x, h.x - 4) : Math.max(a.x, h.x + h.w + 4); a.y = a.ground = GROUND;
      return true;
    }
    return false;
  }
  function endEvent(a, vx, vy, opts = {}) {
    const h = a.ev.h, far = a.dir > 0 ? h.x + h.w + 10 : h.x - 10;
    a.state = opts.flee || a.ev.prev === "flee" ? "flee" : "back"; a.ev = null; a.sub = a.hidden = false;
    a.vx = vx; a.vy = vy || 0; a.ground = GROUND; if (a.state === "back") a.tx = far + a.dir * 18;
    if (opts.air) a.air = opts.air;
  }
  function updateEvent(a, dt) {
    const e = a.ev, h = e.h, d = a.dir, far = d > 0 ? h.x + h.w + 6 : h.x - 6, past = () => (a.x - far) * d >= 0;
    e.t += dt; a.face = d;
    const sp = Math.max(70, Math.abs(a.vx));
    const leap = (vy = -215) => { sfx.hop(); endEvent(a, d * Math.max(sp, 75), vy); };
    const splash = n => { for (let i = 0; i < n; i++) particles.push({ x: a.x, y: GROUND, vx: (Math.random() - .5) * 70, vy: -Math.random() * 90, life: .5, c: "#8fd3ff", g: 300 }); };
    switch (e.k) {
      case "leap": return leap();
      case "flyup": sfx.flap(); return endEvent(a, d * 80, -190, { air: 1.4 });
      case "balk":                                                         // freeze at the edge, glare back, then jump
        a.vx = 0; a.face = -d; a.bang = .2; if (e.t > 1) leap(); return;
      case "prick":                                                        // steps in, regrets it
        if (e.step === 0) { e.step = 1; a.x += d * 6; a.bang = .7; sfx.pop(); for (let i = 0; i < 8; i++) particles.push({ x: a.x, y: GROUND - 4, vx: (Math.random() - .5) * 60, vy: -Math.random() * 60, life: .4, c: "#d8d0a0", g: 200 }); }
        if (e.t > .25) leap(-260); return;
      case "perch":                                                        // sits on the thorns, unimpressed
        if (e.step === 0) { e.step = 1; a.x = h.x + h.w / 2; a.y = GROUND - 7; sfx.flap(); }
        a.y = GROUND - 7; if (e.t > 1.1) { a.y = GROUND - 7; sfx.flap(); endEvent(a, d * 80, -150, { air: 1 }); } return;
      case "skim":                                                         // low over the water, a sip on the way
        a.y = GROUND - 3; a.x += d * 55 * dt; if (Math.random() < .2) splash(1); if (past()) { sfx.flap(); endEvent(a, d * 70, -130, { air: 1 }); } return;
      case "swim":                                                         // into the water and across, head above the surface
        if (e.step === 0) { e.step = 1; splash(8); sfx.pop(); }
        a.sub = true; a.y = GROUND + 4; a.x += d * 26 * dt; if (Math.random() < .05) splash(1);
        if (past()) { a.sub = false; a.y = GROUND; splash(6); leap(-140); } return;
      case "rideCroc":                                                     // hops onto the crocodile and rides it across
        if (e.step === 0) { if (e.t < .3) { a.x += d * 30 * dt; a.y = GROUND - 8 * Math.sin(e.t / .3 * Math.PI); return; } e.step = 1; sfx.hop(); }
        a.x = crocX(h) + 7; a.y = GROUND - 1;
        if (e.t > 1.9) { a.x = d > 0 ? Math.max(a.x, h.x + h.w - 14) : Math.min(a.x, h.x + 14); leap(-230); } return;
      case "snapEscape":                                                   // the crocodile lunges, it gets away by a feather
        if (e.step === 0) { e.step = 1; h.snap = .6; a.bang = .6; sfx.roar && sfx.pop(); a.vy = -300; a.vx = d * 95; for (let i = 0; i < 10; i++) particles.push({ x: a.x, y: GROUND - 3, vx: (Math.random() - .5) * 80, vy: -Math.random() * 80, life: .6, c: a.type === "crow" ? "#222" : "#4aa84a", g: 120 }); }
        return endEvent(a, d * 95, -300, { air: .8 });
      case "slide":                                                        // belly-slides straight over the gap
        a.y = GROUND; a.x += d * 170 * dt; if (Math.random() < .4) particles.push({ x: a.x - d * 4, y: GROUND - 1, vx: -d * 30, vy: -20, life: .3, c: "#ffffff", g: 0 });
        if (past()) endEvent(a, d * 120, 0); return;
      case "dive":                                                         // falls in, climbs out the other side
        if (e.t < .3) { a.x += d * 40 * dt; a.y += 120 * dt; return; }
        if (e.step === 0) { e.step = 1; a.hidden = true; sfx.pop(); for (let i = 0; i < 8; i++) particles.push({ x: h.x + h.w / 2, y: GROUND, vx: (Math.random() - .5) * 60, vy: -Math.random() * 70, life: .5, c: "#ffffff", g: 300 }); }
        if (e.t > 1.4) { a.hidden = false; a.x = far; a.y = GROUND; a.bang = .5; leap(-160); } return;
      case "bonk":                                                         // walks under the icicle. Ouch.
        a.vx = 0; if (e.step === 0) { a.x = h.x + 5; if (h.st === 0) { h.st = 1; h.tm = .35; sfx.crack(); } e.step = 1; }
        if (h.st === 2 && h.y + 14 > GROUND - 10 && !a.dizzy) { a.dizzy = 1.4; h.st = 3; h.tm = 3; sfx.pop(); }
        if (a.dizzy > 0) { a.dizzy -= dt; if (a.dizzy <= 0) { a.dizzy = 0; endEvent(a, d * 80, 0); } }
        else if (e.t > 3) endEvent(a, d * 80, 0); return;
      case "dodge":                                                        // hears the crack, hops back, then jumps the shards
        if (e.step === 0) { e.step = 1; if (h.st === 0) { h.st = 1; h.tm = .3; sfx.crack(); } a.bang = .5; }
        if (e.t < .25) { a.x -= d * 50 * dt; a.y = GROUND - 6 * Math.sin(e.t / .25 * Math.PI); return; }
        a.y = GROUND; if (h.st === 3 || e.t > 2.2) leap(-230); return;
      case "skate":                                                        // dashes under; the icicle crashes behind it
        if (e.step === 0) { e.step = 1; if (h.st === 0) { h.st = 1; h.tm = .12; sfx.crack(); } }
        a.x += d * 175 * dt; if (past()) endEvent(a, d * 150, 0); return;
      case "pounce":                                                       // the cat plays with the beam
        a.vx = 0; if (e.t % .45 < dt) { a.vy = -95; sfx.meow && Math.random() < .3 && sfx.meow(); }
        a.vy += 520 * dt; a.y = Math.min(GROUND, a.y + a.vy * dt); if (e.t > 1.6) leap(-240); return;
      case "zap":                                                          // touches the beam: sparks, fur on end, then bolts
        if (e.step === 0) { if (!LASER_ON(h)) return endEvent(a, d * 90, 0); e.step = 1; a.zap = .7; a.x = h.x + (d > 0 ? 4 : h.w - 4); sfx.hurt(); }
        a.vx = 0; if (Math.random() < .6) particles.push({ x: a.x + (Math.random() - .5) * 8, y: GROUND - 4 - Math.random() * 8, vx: (Math.random() - .5) * 90, vy: -Math.random() * 90, life: .3, c: Math.random() < .5 ? "#ff4fb8" : "#ffffff", g: 0 });
        a.zap -= dt; if (a.zap <= 0) { a.zap = 0; endEvent(a, d * 190, a.type === "pigeon" ? -160 : 0, { air: a.type === "pigeon" ? 1.2 : 0 }); } return;
      case "waitOff":                                                      // waits politely for the beam to switch off
        a.vx = 0; a.face = d; if (!LASER_ON(h) && (S.t + h.t) % 2.6 < 2.0) { a.x += d * 120 * dt; if (past()) endEvent(a, d * 100, 0); } else if (e.t > 4) leap(-240); return;
      case "rideSteam":                                                    // stands on the manhole and takes the elevator up
        if (e.step === 0) { a.x += (h.x + 7 - a.x) * Math.min(1, dt * 8); if (VENT_H(h) > 18 || e.t > 3.2) { e.step = 1; sfx.flap(); a.bang = .5; } return; }
        return endEvent(a, d * 40, -340, { flee: true, air: 2 });
    }
  }
  function drawAnimals(cam, t) {
    for (const a of level.animals) { if (a.gone || a.hidden || a.x < cam - 20 || a.x > cam + W + 20) continue;
      if (a.bang > 0) a.bang -= 1 / 60;
      const set = a.face > 0 ? ANIMSL : ANIMS, fr = set[a.type];
      let img = fr[0];
      if (a.state === "back") img = FLEE[a.type] === "slide" ? fr[2] : a.y < a.ground - 1 ? fr[2] : fr[0];
      else if (a.state === "flee") img = (FLEE[a.type] === "fly" ? (Math.floor(a.t * 12) % 2 ? fr[2] : fr[0]) : FLEE[a.type] === "slide" ? fr[2] : (a.y < a.ground - 1 ? fr[2] : fr[0]));
      else img = (a.type === "crow" || a.type === "pigeon") ? (Math.sin(a.t * 5 + a.x) > .6 ? fr[1] : fr[0]) : (Math.sin(a.t * 2 + a.x) > .7 ? fr[1] : fr[0]);
      const ax = Math.round(a.x - cam - img.width / 2), ay = Math.round(a.y - img.height);
      if (a.sub) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, GROUND + 1); ctx.clip(); }
      if (!(a.zap > 0 && Math.floor(t * 20) % 2)) ctx.drawImage(img, ax, ay);
      if (a.sub) ctx.restore();
      if (a.zap > 0) for (let i = 0; i < 4; i++) R(ax + Math.random() * img.width, ay + Math.random() * img.height, 1, 1, "#ffffff");
      if (a.bang > 0) { const bx = Math.round(a.x - cam), by = ay - 9; R(bx, by, 1, 4, "#ffd84a"); R(bx, by + 5, 1, 1, "#ffd84a"); }
      if (a.dizzy > 0) for (let k = 0; k < 3; k++) { const an = t * 6 + k * 2.1; R(Math.round(a.x - cam + Math.cos(an) * 6), Math.round(ay - 3 + Math.sin(an) * 2), 1, 1, k % 2 ? "#ffd84a" : "#ffffff"); }
      if (a.state === "wary") { const qx = Math.round(a.x - cam) - 1, qy = ay - 9 + (Math.floor(a.t * 3) % 2);
        ctx.fillStyle = "#fff";
        ctx.fillRect(qx, qy, 3, 1); ctx.fillRect(qx + 2, qy + 1, 1, 2); ctx.fillRect(qx + 1, qy + 3, 1, 2); ctx.fillRect(qx + 1, qy + 6, 1, 1); }
    }
  }
  function collectRelic(i) {
    S.relics[i] = true; renderRelics(); sfx.relic(); shake = .25; addScore(1000, WORLDS[i].relicX, GROUND - 50, true);
    const w = WORLDS[i];
    for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; particles.push({ x: w.relicX, y: GROUND - 34, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, life: .9, c: w.gem[k % 3], g: 0 }); }
    const slot = hud.relics.children[i]; slot.classList.add("pop"); setTimeout(() => slot.classList.remove("pop"), 900);
    banner("Relic found", w.relic.name, w.relic.text, 3.6);
    S.qTimer = 1.5; S.qIndex = i;
  }
  function dust(x, y, n) { for (let i = 0; i < n; i++) particles.push({ x, y: y - 1, vx: (Math.random() - .5) * 60, vy: -Math.random() * 30, life: .35, c: "#ffffff88", g: 60 }); }
  function drawLevel(t) {
    const cam = S.cam; drawWorldBackground(cam, t);
    if (WORLDS[0].x0 + 260 < cam + W + 30) drawCrackedSign(WORLDS[0].x0 + 260, cam);
    if (cam < 260) drawTutorial(cam, t);
    if (level_wheel && level_wheel.st !== "done") { const wv = level_wheel, ox = Math.round(wv.cx + (wv.jx || 0) - cam), lx = Math.round(wv.x0 - cam), ly = wv.y0, rolling = wv.st === "roll";
      if (lx > -90 && lx < W + 90) { if (!rolling) for (let k = 0; k < 82; k++) { R(lx - k * .5 + (wv.jx || 0), ly + k, 2, 1, "#3a2f48"); R(lx + k * .5 + (wv.jx || 0), ly + k, 2, 1, "#3a2f48"); }
        else for (let k = 40; k < 82; k++) { R(lx - k * .5, ly + k, 2, 1, "#3a2f48"); R(lx + k * .5, ly + k, 2, 1, "#3a2f48"); } }
      if (ox > -80 && ox < W + 80) { const base = rolling ? wv.rot : t * .5;
        for (let a = 0; a < 120; a++) { const an = a / 120 * Math.PI * 2; R(ox + Math.cos(an) * wv.r, wv.cy + Math.sin(an) * wv.r, 1, 1, "#5a4a68"); }
        for (let k = 0; k < 8; k++) { const an = base + k * Math.PI / 4; for (let d = 3; d < wv.r; d += 2) R(ox + Math.cos(an) * d, wv.cy + Math.sin(an) * d, 1, 1, "#5a4a68"); }
        R(ox - 3, wv.cy - 3, 6, 6, "#c9a75a"); } }
    drawWar(cam, t);
    level.plats.forEach(p => { if (p.x + p.w > cam - 10 && p.x < cam + W + 10) drawPlatform(p, cam, t); });
    level.switches.forEach(s => drawSwitch(s, cam, t));
    drawGround(cam);
    drawHazards(cam, t);
    WORLDS.forEach((w, i) => { const x = Math.round(w.relicX - cam); if (x < -30 || x > W + 30) return;
      R(x - 10, GROUND - 14, 20, 14, "#3a3346"); R(x - 12, GROUND - 16, 24, 3, "#5a5068"); R(x - 8, GROUND - 10, 16, 1, "#2a2436");
      if (!S.relics[i]) { const bob = Math.round(Math.sin(t * 2.4) * 3);
        ctx.globalAlpha = .3 + Math.sin(t * 4) * .1; for (let r = 14; r > 6; r -= 2) R(x - r, GROUND - 34 + bob - r, r * 2, r * 2, w.gem[0] + "33"); ctx.globalAlpha = 1;
        ctx.drawImage(RELICS[i], x - 6, GROUND - 40 + bob);
        for (let k = 0; k < 3; k++) { const a = t * 2 + k * 2.1; R(x + Math.cos(a) * 14, GROUND - 34 + bob + Math.sin(a) * 8, 1, 1, "#ffffff"); } } });
    level.gems.forEach(g => { if (!g.got && g.x > cam - 20 && g.x < cam + W + 20) { if (g.secret) { const r = 9 + Math.sin(t * 3) * 2; ctx.globalAlpha = .25 + Math.sin(t * 3) * .1; for (let k = r; k > 3; k -= 2) R(g.x - cam - k, g.y - k, k * 2, k * 2, "#fff3b022"); ctx.globalAlpha = 1; } drawGem(g, cam, t, g.secret ? ["#fff3b0", "#ffffff", "#c9a75a"] : WORLDS[g.world].gem); } });
    drawAnimals(cam, t);
    drawGal(S.p, cam);
  }
  function drawGal(p, cam) {
    if (p.hidden) return;
    if (p.inv > 0 && Math.floor(p.inv * 12) % 2) return;
    const set = p.face < 0 ? GALL : GAL; let img = set.idle;
    if (!p.ground) img = set.jump; else if (Math.abs(p.vx) > 20) img = Math.floor(p.anim / 14) % 2 ? set.runA : set.runB;
    R(p.x - cam - 6, GROUND + 1, 12, 2, "#00000044");
    ctx.drawImage(img, Math.round(p.x - cam - 8), Math.round(p.y - 24));
  }

  /* ---------- Questions between worlds ---------- */
  function askQuestion(i) {
    if (S.answers[i]) return;
    S.mode = "question"; keys = {}; hud.card.classList.remove("show"); hud.banner.classList.remove("show"); sfx.card();
    const Q = QUESTIONS[i];
    centerPanel(`<div class="jg-panel jg-q" role="dialog" aria-label="A question from Gal"><small>${WORLDS[i].name} complete</small>
      <h2>${Q.q}</h2><div class="jg-opts">${Q.o.map((o, k) => `<button class="jg-opt" data-k="${k}" >${ico(o.k === "explorer" ? "mask_" + o.m : o.k, "px q-ico")}<span>${o.t}</span></button>`).join("")}</div>
      <p class="hint">No right answer. +250 for thinking.</p></div>`);
    hud.center.querySelectorAll(".jg-opt").forEach(b => b.addEventListener("click", () => answer(i, +b.dataset.k)));
    hud.center.querySelector(".jg-opt").focus();
  }
  function answer(i, k) {
    if (S.mode !== "question") return;
    const Q = QUESTIONS[i], o = Q.o[k];
    S.answers[i] = { q: Q.q, a: o.t, letter: "ABCD"[k], k: o.k };
    sfx.power(); centerPanel(""); keys = {};
    addScore(250, S.p.x, S.p.y - 34, true); toast("250 for thinking", "#f2d27a", true);
    if (i === WORLDS.length - 1) startCutscene(); else { S.mode = "platform"; }
  }
  function compass() {
    const list = S.answers.filter(Boolean); if (!list.length) return null;
    const c = {}; let best = null;
    list.forEach(a => { c[a.k] = (c[a.k] || 0) + 1; if (!best || c[a.k] >= c[best]) best = a.k; });
    return Object.assign({ key: best }, COMPASS[best]);
  }

  /* ---------- Cut-scene: the pod lands, Gal boards, lift-off ---------- */
  function startCutscene() { S.mode = "cutscene"; S.cut = { t: 0, x: WORLDS[3].relicX + 54, y: -30, lift: false }; sfx.pod(); playMusic(""); hud.card.classList.remove("show"); }
  function updateCutscene(dt) {
    const c = S.cut, p = S.p; c.t += dt;
    if (c.t < 1) c.y = lerp(-30, GROUND - 13, 1 - Math.pow(1 - c.t, 3));
    else if (c.t < 1.8) { c.y = GROUND - 13; if (Math.abs(p.x - c.x) > 2) { p.vx = Math.sign(c.x - p.x) * 120; p.x += p.vx * dt; p.face = Math.sign(p.vx); p.anim += 60 * dt; } else { p.vx = 0; p.hidden = true; } }
    else { p.hidden = true; if (!c.lift) { c.lift = true; sfx.liftoff(); } c.y -= Math.pow(c.t - 1.8, 2) * 900 * dt + 20 * dt; }
    S.cam = lerp(S.cam, clamp(c.x - W * .5, 0, LEVEL_END - W), dt * 3);
    if (c.t > 1.8) for (let i = 0; i < 3; i++) particles.push({ x: c.x + (Math.random() - .5) * 10, y: c.y + 10, vx: (Math.random() - .5) * 40, vy: 60 + Math.random() * 60, life: .4, c: i ? "#ffb347" : "#fff3b0", g: 0 });
    if (c.t > 2.8) startBoss();
  }
  function drawCutscene(t) {
    drawLevel(t); const c = S.cut;
    if (c.t > 1.2 && c.t < 2.9) { ctx.globalAlpha = .3; R(c.x - S.cam - 22, GROUND - 3, 44, 3, "#ffd88a"); ctx.globalAlpha = 1; }
    ctx.drawImage(POD, Math.round(c.x - S.cam - 14), Math.round(c.y - 6));
    if (c.t > 3.6) { ctx.globalAlpha = clamp((c.t - 3.6) / .6, 0, 1); R(0, 0, W, H, "#ffffff"); ctx.globalAlpha = 1; }
  }

  /* ---------- Boss: THE BUREAUCRAKEN ---------- */
  const BOSS_HP = 240;
  const PHASES = [null, { name: "" }, { top: "Phase 2", name: "Red tape", sub: "It is getting organised." }, { top: "Phase 3", name: "The final audit", sub: "Everything must be signed. Twice." }];
  const stars = Array.from({ length: 90 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, z: 1 + (i % 3) }));
  function startBoss() {
    S.mode = "bossIntro"; S.introT = 0; root.classList.add("boss-mode"); hud.card.classList.remove("show");
    S.ship = { x: W / 2, y: H - 30, hp: 2, inv: 0, cd: 0, rapid: 0, dbl: 0, missiles: 0, mcd: 3, alive: true };
    S.boss = { x: W / 2, y: -70, hp: BOSS_HP, t: 0, fan: 2, ink: 3.2, ring: 5, flash: 0, drop: 5, dead: false, deadT: 0, blink: 0, phase: 1, spiral: 0, spA: 0, spOn: 0, dive: 7, diveT: 0 };
    S.shots = []; S.enemyShots = []; S.drops = []; particles = [];
    hud.boss.hidden = false; hud.bossBar.style.width = "100%"; renderHearts();
    banner("Final boss", "The Bureaucraken", "It feeds on teachers' time. Hold Space to fire.", 3.4); sfx.roar(); setTimeout(() => open && S.mode.startsWith("boss") && playMusic("boss"), 900);
  }
  function stepStars(dt) { for (const st of stars) { st.y += st.z * 22 * dt; if (st.y > H) { st.y = 0; st.x = Math.random() * W; } } }
  function updateBoss(dt) {
    const s = S.ship, b = S.boss; stepStars(dt);
    if (S.mode === "bossIntro") { S.introT += dt; b.y = lerp(-70, 56, 1 - Math.pow(1 - clamp(S.introT / 1.3, 0, 1), 3)); moveShip(dt); if (S.introT > 1.6) S.mode = "boss"; return; }
    b.t += dt;
    if (!b.dead) {
      const sp = [0, .55, .8, 1][b.phase];
      if (b.diveT > 0) { b.diveT -= dt; const k = b.diveT > 1.6 ? 0 : b.diveT > .9 ? (1.6 - b.diveT) / .7 : b.diveT / .9; b.y = 56 + Math.sin(k * Math.PI / 2) * 72; if (b.diveT > 1.6) b.x += (b.diveX - b.x) * Math.min(1, dt * 4); }
      else if (b.trans > 0) { b.trans -= dt; b.jx = (Math.random() - .5) * 2.4 * Math.min(1, b.trans * 2); b.y += (56 - b.y) * Math.min(1, dt * 4); } // phase change: hold, tremble
      else { b.jx = 0; b.ramp = Math.min(1, (b.ramp ?? 1) + dt * .8); b.ph = (b.ph ?? 0) + dt * sp * b.ramp;
        const tx = W / 2 + Math.sin(b.ph) * 120, ty = 56 + Math.sin(b.t * 1.3) * 7, k = Math.min(1, dt * 5);
        b.x += (tx - b.x) * k; b.y += (ty - b.y) * k; }
    }
    moveShip(dt);
    const fire = keys[" "] || keys.Enter || touch.drag;
    s.cd -= dt; s.rapid = Math.max(0, s.rapid - dt); s.dbl = Math.max(0, s.dbl - dt);
    if (s.alive && fire && s.cd <= 0) { s.cd = s.rapid > 0 ? .085 : .2; sfx.shoot();
      if (s.dbl > 0) { S.shots.push({ x: s.x - 4, y: s.y - 8, vy: -270 }, { x: s.x + 4, y: s.y - 8, vy: -270 }); } else S.shots.push({ x: s.x, y: s.y - 9, vy: -270 }); }
    if (s.alive && s.missiles > 0 && !b.dead) { s.mcd -= dt; if (s.mcd <= 0) { s.mcd = 3; sfx.missile(); for (let i = 0; i < s.missiles; i++) { const o = i - (s.missiles - 1) / 2; S.shots.push({ x: s.x + o * 6, y: s.y - 4, vx: o * 70, vy: -80, missile: true, life: 3 }); } } }
    for (const sh of S.shots) {
      if (sh.missile) { const dx = b.x - sh.x, dy = b.y + 10 - sh.y, d = Math.hypot(dx, dy) || 1; sh.vx = lerp(sh.vx, dx / d * 180, dt * 3); sh.vy = lerp(sh.vy, dy / d * 180, dt * 3); sh.x += sh.vx * dt; sh.life -= dt;
        if (Math.random() < .6) particles.push({ x: sh.x, y: sh.y + 3, vx: 0, vy: 20, life: .3, c: "#cfcfcf88", g: 0 }); }
      sh.y += sh.vy * dt;
      if (!b.dead && sh.x > b.x - 36 && sh.x < b.x + 36 && sh.y > b.y - 26 && sh.y < b.y + 42) { sh.dead = true; b.hp -= sh.missile ? 6 : 1; b.flash = .06; sfx.bossHit(); S.score += sh.missile ? 60 : 10;
        for (let i = 0; i < (sh.missile ? 14 : 3); i++) particles.push({ x: sh.x, y: sh.y, vx: (Math.random() - .5) * 90, vy: (Math.random() - .5) * 90, life: .3, c: sh.missile ? "#ffb347" : "#f2d27a", g: 0 });
        if (sh.missile) { sfx.pop(); shake = .12; } }
    }
    S.shots = S.shots.filter(sh => !sh.dead && sh.y > -10 && sh.y < H + 10 && (!sh.missile || sh.life > 0));
    b.flash -= dt; b.blink -= dt;
    if (!b.dead && s.alive) {
      const ph = b.hp > BOSS_HP * 2 / 3 ? 1 : b.hp > BOSS_HP / 3 ? 2 : 3;
      if (ph !== b.phase) { b.phase = ph; b.trans = 1.1; b.ramp = 0; b.ph = Math.asin(clamp((b.x - W / 2) / 120, -1, 1)); b.diveT = 0; S.enemyShots = []; s.inv = Math.max(s.inv, 1.2); shake = .5; sfx.phase(); b.flash = .3; const P_ = PHASES[ph]; banner(P_.top, P_.name, P_.sub, 2.6); b.fan = 1.6; b.ink = 2; b.spiral = 1.5; b.dive = 4; }
      if (b.trans > 0) { b.fan += dt; b.ink += dt; b.drop += dt; b.spiral += dt; b.dive += dt; } // attacks wait out the transition
      b.fan -= dt; b.ink -= dt; b.drop -= dt; b.spiral -= dt; b.dive -= dt;
      const paper = (n, spread, v) => { for (let i = 0; i < n; i++) { const a = Math.PI / 2 + (i - (n - 1) / 2) * spread; S.enemyShots.push({ x: b.x, y: b.y + 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, k: "paper", r: Math.random() * 6 }); } sfx.paper(); };
      const ink = (n, v) => { const a0 = Math.atan2(s.y - b.y, s.x - b.x); for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * .15; S.enemyShots.push({ x: b.x, y: b.y + 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, k: "ink" }); } sfx.ink(); };
      if (b.phase === 1) { // calm clerk: slow fans of forms
        if (b.fan <= 0) { b.fan = 1.7; paper(5, .32, 68); }
      } else if (b.phase === 2) { // red tape: wider fans, aimed ink, tape rings
        if (b.fan <= 0) { b.fan = 1.5; paper(7, .26, 78); }
        if (b.ink < .5 && b.blink <= 0) b.blink = .5;
        if (b.ink <= 0) { b.ink = 2.3; ink(3, 105); }
        if (b.spiral <= 0) { b.spiral = 4.2; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + b.t; S.enemyShots.push({ x: b.x, y: b.y, vx: Math.cos(a) * 58, vy: Math.sin(a) * 58, k: "tape" }); } sfx.tape(); }
      } else { // the final audit: spiral bursts, aimed ink, and the stamp dive
        if (b.spOn > 0) { b.spOn -= dt; if ((b.spT = (b.spT || 0) - dt) <= 0) { b.spT = .085; b.spA += .43; for (const o of [0, Math.PI]) S.enemyShots.push({ x: b.x, y: b.y + 6, vx: Math.cos(b.spA + o) * 66, vy: Math.sin(b.spA + o) * 66, k: "tape" }); } }
        else if (b.spiral <= 0) { b.spiral = 3.4; b.spOn = 1.7; sfx.tape(); }
        if (b.ink < .5 && b.blink <= 0) b.blink = .5;
        if (b.ink <= 0) { b.ink = 2.6; ink(5, 110); }
        if (b.dive <= 0 && b.spOn <= 0) { b.dive = 7.5; b.diveT = 2.6; b.diveX = clamp(s.x, 50, W - 50); sfx.roar(); }
      }
      if (b.drop <= 0) { b.drop = b.phase === 3 ? 5.5 : 6.5 + Math.random() * 2; S.drops.push({ x: b.x, y: b.y + 30, type: ["rapid", "double", "missile"][Math.floor(Math.random() * 3)], t: 0 }); sfx.drop(); }
    }
    for (const e of S.enemyShots) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.r != null) e.r += dt * 8;
      const hr = e.k === "ink" ? 5 : 4; if (!e.harmless && s.alive && s.inv <= 0 && Math.abs(e.x - s.x) < hr && Math.abs(e.y - s.y) < hr) { e.dead = true; hurt(); } }
    S.enemyShots = S.enemyShots.filter(e => !e.dead && e.x > -20 && e.x < W + 20 && e.y > -20 && e.y < H + 20);
    if (s.alive && !b.dead && s.inv <= 0 && Math.abs(s.x - b.x) < 30 && s.y < b.y + 40) hurt();
    for (const d of S.drops) { d.t += dt; d.y += 30 * dt; d.x += Math.sin(d.t * 3) * 20 * dt;
      if (s.alive && Math.abs(d.x - s.x) < 10 && Math.abs(d.y - s.y) < 10) { d.dead = true; sfx.power();
        if (d.type === "rapid") { s.rapid = 5; toast("Rapid fire for 5 seconds", "#ffb347"); }
        if (d.type === "double") { s.dbl = 5; toast("Double shot for 5 seconds", "#7fd6e6"); }
        if (d.type === "missile") { s.missiles = Math.min(6, s.missiles + 1); toast(`Missile: ${s.missiles} every 3 seconds`, "#ff4fb8"); }
        for (let i = 0; i < 16; i++) particles.push({ x: d.x, y: d.y, vx: (Math.random() - .5) * 100, vy: (Math.random() - .5) * 100, life: .4, c: "#fff3b0", g: 0 }); } }
    S.drops = S.drops.filter(d => !d.dead && d.y < H + 10);
    s.inv -= dt;
    hud.bossBar.style.width = Math.max(0, b.hp / BOSS_HP * 100) + "%";
    if (!b.dead && b.hp <= 0) { b.dead = true; b.deadT = 0; S.enemyShots = []; S.drops = []; sfx.boom(); playMusic(""); addScore(3000, b.x, b.y, false); }
    if (b.dead) { b.deadT += dt; shake = .15;
      if (Math.random() < .25) { sfx.pop(); for (let i = 0; i < 10; i++) particles.push({ x: b.x + (Math.random() - .5) * 60, y: b.y + (Math.random() - .5) * 50, vx: (Math.random() - .5) * 140, vy: (Math.random() - .5) * 140, life: .6, c: ["#ffb347", "#fff3b0", "#ffffff", "#c13fd6"][i % 4], g: 0 }); }
      if (b.deadT > 1.8 && b.deadT < 1.85) for (let i = 0; i < 30; i++) S.enemyShots.push({ x: b.x, y: b.y, vx: (Math.random() - .5) * 160, vy: (Math.random() - .5) * 160, k: "paper", r: Math.random() * 6, harmless: true });
      if (b.deadT > 2.6 && S.mode === "boss") victory(); }
  }
  function moveShip(dt) {
    const s = S.ship; if (!s.alive) return;
    const dx = ((keys.ArrowRight || keys.d || keys.D) ? 1 : 0) - ((keys.ArrowLeft || keys.a || keys.A) ? 1 : 0);
    const dy = ((keys.ArrowDown || keys.s || keys.S) ? 1 : 0) - ((keys.ArrowUp || keys.w || keys.W) ? 1 : 0);
    s.x += dx * 140 * dt; s.y += dy * 140 * dt;
    if (touch.drag) { s.x += (touch.tx - s.x) * Math.min(1, dt * 12); s.y += (touch.ty - s.y) * Math.min(1, dt * 12); }
    s.x = clamp(s.x, 10, W - 10); s.y = clamp(s.y, 100, H - 12);
    if (Math.random() < .7) particles.push({ x: s.x + (Math.random() - .5) * 3, y: s.y + 6, vx: 0, vy: 50, life: .2, c: Math.random() < .5 ? "#ffb347" : "#fff3b0", g: 0 });
  }
  function hurt() {
    const s = S.ship; if (S.boss.dead) return; s.hp--; s.inv = 1.5; shake = .3; sfx.hurt(); renderHearts();
    for (let i = 0; i < 12; i++) particles.push({ x: s.x, y: s.y, vx: (Math.random() - .5) * 120, vy: (Math.random() - .5) * 120, life: .4, c: "#ff6b6b", g: 0 });
    if (s.hp <= 0) { s.alive = false; sfx.boom(); for (let i = 0; i < 40; i++) particles.push({ x: s.x, y: s.y, vx: (Math.random() - .5) * 200, vy: (Math.random() - .5) * 200, life: .9, c: ["#ffb347", "#fff3b0", "#8c2a3f"][i % 3], g: 0 });
      setTimeout(gameOver, 1400); }
  }
  function gameOver() {
    if (!open || S.mode !== "boss") return; S.mode = "dead"; S.deadAt = performance.now(); playMusic(""); sfx.gameOver();
    endScreen(false);
  }
  function victory() {
    S.mode = "victory"; window.goldDust && window.goldDust(); sfx.victory(); setTimeout(() => open && S.mode === "victory" && playMusic("victory"), 1800);
    endScreen(true);
  }
  let best = 0; try { best = +localStorage.getItem("gy-best") || 0; } catch {}
  function endScreen(won) {
    const secs = Math.round(S.playTime), base = S.score, bonus = [];
    if (won) {
      bonus.push(["Hearts", S.ship.hp * 1000]);
      if (S.ship.hp === 2) bonus.push(["Flawless", 2000]);
      if (S.gems === level.gems.length) bonus.push(["Every gem", 1500]);
      bonus.push(["Speed", Math.max(0, 3000 - secs * 10)]);
    }
    const total = base + bonus.reduce((s, b) => s + b[1], 0); S.score = total; S.final = total;
    const rk = rankOf(total), cp = compass(), isBest = total > best;
    if (isBest) { best = total; try { localStorage.setItem("gy-best", String(total)); } catch {} }
    S.end = { won, rank: rk, compass: cp };
    postRun({ outcome: won ? "win" : "lose" });
    const tm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
    centerPanel(`<div class="jg-panel jg-end ${won ? "win" : ""}">
      <header><small>${won ? "Level complete" : "Game over"}</small><h2>${won ? "Bureaucracy defeated" : "The paperwork won"}</h2></header>
      <div class="jg-end-grid">
        <div class="jg-end-left">
          <div class="jg-rank r-${rk.r}" title="${rk.t}"><b>${rk.r}</b><span>${rk.t}</span></div>
          <div class="jg-total"><b class="count" data-to="${total}">0</b><small>${isBest ? "New best" : "Best " + fmt(best)}</small></div>
          <ul class="jg-icons">
            <li title="Gems">${ico("gem")}${S.gems}/${level.gems.length}</li>
            <li title="Relics">${ico("relic")}${S.relics.filter(Boolean).length}/4</li>
            <li title="Time">${ico("clock")}${tm}</li>
            ${won ? `<li title="Hearts left">${ico("heart")}${S.ship.hp}/2</li>` : ""}
          </ul>
          ${cp ? `<div class="jg-compass" id="jgCompass"><canvas width="64" height="64" aria-hidden="true"></canvas><div class="cp-txt"><small>Your compass</small><b>${ico(cp.key, "px c-ico")}${cp.name}</b><p>${cp.line}</p></div></div>` : ""}
        </div>
        <div class="jg-end-right" id="jgRight">
          <form class="jg-form" id="jgForm" autocomplete="off">
            <div class="jg-row"><input id="jgName" maxlength="16" required placeholder="Your name" aria-label="Your name for the leaderboard"><button class="jg-btn" type="submit">Save</button></div>
            <p class="jg-err" id="jgErr" role="alert"></p>
          </form>
          <div class="jg-lb" id="jgLb"></div>
        </div>
      </div>
      <div class="jg-actions">
        <button class="jg-btn ghost" id="jgAgain" type="button">${won ? "Play again" : "Retry"}</button>
        ${won ? `<button class="jg-btn ghost" id="jgVaultBtn" type="button">${ico("relic", "px b-ico")} Vault</button><button class="jg-btn ghost" id="jgCardBtn" type="button">My card</button>` : ""}
        <a class="jg-btn" href="#contact" id="jgTalk">Contact Gal</a>
      </div>
    </div>`);
    countUp(hud.center.querySelector(".count"));
    if (cp) spinCompass($("#jgCompass"), cp.key);
    $("#jgForm").addEventListener("submit", e => { e.preventDefault(); submitScore(); });
    $("#jgTalk").addEventListener("click", close); $("#jgAgain").addEventListener("click", reset);
    const cb = $("#jgCardBtn"); if (cb) cb.addEventListener("click", downloadCard);
    const vb = $("#jgVaultBtn"); if (vb) vb.addEventListener("click", () => { const box = $("#jgLb"); const showing = box.dataset.v === "1"; box.dataset.v = showing ? "" : "1";
      box.innerHTML = showing ? (box.dataset.lb || "") : `<ol class="jg-vault">${VAULT.map((v, i) => `<li><img class="px" src="${relicImgs[i].on}" alt="">${v}</li>`).join("")}</ol>`; });
    loadBoard(null);
    setTimeout(() => { const n = $("#jgName"); if (n) { try { n.value = localStorage.getItem("gy-name") || ""; } catch {} if (!matchMedia("(pointer:coarse)").matches) n.focus(); } }, 400);
  }
  /* The compass: the needle hunts, slows, and settles on the player's type */
  const DIRS = ["architect", "explorer", "mentor", "pragmatist"]; // N E S W
  function spinCompass(box, key) {
    const c = box.querySelector("canvas"), x = c.getContext("2d"); x.imageSmoothingEnabled = false;
    const T1 = 1.5, T2 = 3.4; let run = 0, a0 = 0, cur = 0;
    const px = (a, b, col) => { x.fillStyle = col; x.fillRect(Math.round(a), Math.round(b), 1, 1); };
    const line = (x0, y0, x1, y1, col) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, col); };
    function setText(k) { const cp = COMPASS[k]; box.querySelector(".cp-txt b").innerHTML = `${ico(k, "px c-ico")}${cp.name}`; box.querySelector(".cp-txt p").textContent = cp.line; }
    function spin(k) {
      const id = ++run, target = DIRS.indexOf(k) * Math.PI / 2, start = cur, t0 = performance.now();
      let lastSector = -1, done = false; box.classList.remove("on"); void box.offsetWidth;
      const endA = start + T1 * 9 + Math.sin(T1 * 7) * 1.8, goal = endA - (((endA % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) + Math.PI * 2 + target;
      const angleAt = t => t < T1 ? start + t * 9 + Math.sin(t * 7) * 1.8 : (k2 => endA + (goal - endA) * (1 - Math.pow(1 - k2, 3)) + Math.sin(k2 * 18) * .5 * (1 - k2) * (1 - k2))(Math.min(1, (t - T1) / (T2 - T1)));
      function draw(now) {
        if (id !== run || !open || !box.isConnected) return;
        const t = (now - t0) / 1000, a = angleAt(t), cx = 32, cy = 32; cur = a;
        x.clearRect(0, 0, 64, 64);
        for (let i = 0; i < 360; i += 2) { const r = i * Math.PI / 180; px(cx + Math.cos(r) * 30, cy + Math.sin(r) * 30, "#000"); px(cx + Math.cos(r) * 29, cy + Math.sin(r) * 29, "#f2d27a"); px(cx + Math.cos(r) * 28, cy + Math.sin(r) * 28, "#b8862a"); }
        x.fillStyle = "#0e1a2b"; x.beginPath(); x.arc(cx, cy, 27.5, 0, Math.PI * 2); x.fill();
        for (let i = 0; i < 16; i++) { const r = i * Math.PI / 8; px(cx + Math.cos(r) * 26, cy + Math.sin(r) * 26, i % 4 ? "#3a4a66" : "#f2d27a"); }
        DIRS.forEach((d, i) => { const im = ICON_IMG[d === "explorer" ? "mask_surprised" : d], r = i * Math.PI / 2 - Math.PI / 2, mx = cx + Math.cos(r) * 18, my = cy + Math.sin(r) * 18;
          const lit = done && d === k; x.globalAlpha = done && !lit ? .35 : 1;
          if (lit) { x.fillStyle = "#f2d27a55"; x.fillRect(Math.round(mx - 10), Math.round(my - 10), 20, 20); }
          if (im.complete) x.drawImage(im, Math.round(mx - im.width / 2), Math.round(my - im.height / 2)); x.globalAlpha = 1; });
        const r = a - Math.PI / 2, ex = cx + Math.cos(r) * 13, ey = cy + Math.sin(r) * 13, bx = cx - Math.cos(r) * 8, by = cy - Math.sin(r) * 8;
        line(cx, cy, bx, by, "#dfe6f0"); line(cx, cy, ex, ey, "#ff4a5e"); line(cx + Math.cos(r + 1.57), cy + Math.sin(r + 1.57), ex, ey, "#b02a3c");
        x.fillStyle = "#f2d27a"; x.fillRect(cx - 1, cy - 1, 3, 3); px(cx, cy, "#fff");
        const sector = Math.floor(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2) + .5) % 4;
        if (sector !== lastSector && !done) { lastSector = sector; sfx.tick(); }
        if (t >= T2 && !done) { done = true; setText(k); sfx.relic(); box.classList.add("on"); }
        if (!done || t < T2 + .1) requestAnimationFrame(draw);
      }
      requestAnimationFrame(draw);
    }
    c.style.cursor = "pointer"; c.title = "Spin again"; c.setAttribute("role", "button"); c.setAttribute("aria-hidden", "false"); c.setAttribute("aria-label", "Spin the compass");
    c.addEventListener("click", () => { const others = DIRS.filter(d => d !== key); key = others[Math.floor(Math.random() * others.length)]; spin(key); });
    spin(key);
  }
  async function loadBoard(myId) {
    const box = $("#jgLb"); if (!box) return;
    try {
      const d = await (await fetch("/api/leaderboard", { cache: "no-store" })).json();
      const html = d.entries.length ? `<ol>${d.entries.slice(0, 5).map((e, i) => `<li class="${e.id === myId ? "me" : ""}"><span class="pos">${i + 1}</span><span class="nm">${esc(e.name)}</span><span class="rk r-${esc(e.rank || "C")}">${esc(e.rank || "")}</span><span class="sc">${fmt(e.score)}</span></li>`).join("")}</ol>` : `<p class="jg-empty">No scores yet. Be the first.</p>`;
      box.dataset.lb = html; if (box.dataset.v !== "1") box.innerHTML = html;
    } catch { box.innerHTML = ""; }
  }
  function countUp(el) { if (!el) return; const to = +el.dataset.to, t0 = performance.now(); (function f(now) { const k = Math.min(1, (now - t0) / 1200); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && open) requestAnimationFrame(f); })(t0); }
  function payload(extra) {
    const cp = compass();
    return Object.assign({ runId: S.runId, score: S.final != null ? S.final : S.score, rank: S.end ? S.end.rank.r : "", compass: cp ? cp.name : "", gems: S.gems, gemsTotal: level.gems.length,
      relics: S.relics.filter(Boolean).length, time: Math.round(S.playTime), answers: S.answers.filter(Boolean).map(a => ({ q: a.q, a: a.a, letter: a.letter })) }, extra);
  }
  function postRun(extra) { S.sent = true; fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload(extra)) }).catch(() => {}); }
  async function submitScore() {
    const name = $("#jgName").value.trim(), err = $("#jgErr"); err.textContent = "";
    if (!name) { err.textContent = "Type a name."; return; }
    const btn = $("#jgForm button[type=submit]"); btn.disabled = true; btn.textContent = "...";
    try {
      const r = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload({ outcome: S.end.won ? "win" : "lose", name, final: true })) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not save. Try again.");
      try { localStorage.setItem("gy-name", name); } catch {}
      S.playerName = name; sfx.relic();
      $("#jgForm").innerHTML = `<p class="jg-saved">Saved${d.place ? `. You are #${d.place}` : ""}.</p>`;
      $("#jgLb").dataset.v = ""; await loadBoard(d.id);
    } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = "Save"; }
  }
  async function downloadCard() {
    const c = document.createElement("canvas"); c.width = 1200; c.height = 630; const x = c.getContext("2d"); x.imageSmoothingEnabled = false;
    x.fillStyle = "#0e1a2b"; x.fillRect(0, 0, 1200, 630);
    for (let i = 0; i < 140; i++) { x.fillStyle = i % 3 ? "#ffffff33" : "#f2d27a66"; x.fillRect((i * 397) % 1200, (i * 211) % 630, 4, 4); }
    x.fillStyle = "#f2d27a"; x.fillRect(24, 24, 1152, 8); x.fillRect(24, 598, 1152, 8); x.fillRect(24, 24, 8, 582); x.fillRect(1168, 24, 8, 582);
    const img = new Image(); img.src = "/assets/gal-pixel.png?v=16"; await img.decode().catch(() => {});
    x.fillStyle = "#f2d27a"; x.fillRect(84, 150, 296, 296); x.drawImage(img, 92, 158, 280, 280);
    const cp = compass(), rk = S.end.rank;
    x.textBaseline = "top"; x.fillStyle = "#f2d27a"; x.font = "24px 'Press Start 2P'"; x.fillText("THE JOURNEY: LEVEL COMPLETE", 440, 120);
    x.fillStyle = "#ffffff"; x.font = "44px 'Press Start 2P'"; x.fillText((S.playerName || "A player").slice(0, 16), 440, 190);
    x.font = "22px 'Press Start 2P'"; x.fillStyle = "#dfe6f0"; x.fillText("defeated the Bureaucraken", 440, 266);
    x.fillStyle = "#fff3b0"; x.font = "30px 'Press Start 2P'"; x.fillText(`${fmt(S.final)} pts`, 440, 330);
    x.fillStyle = "#ff4fb8"; x.fillText(`Rank ${rk.r}: ${rk.t}`, 440, 380);
    if (cp) { x.fillStyle = "#7fd6e6"; x.font = "20px 'Press Start 2P'"; x.fillText(`Compass: ${cp.name}`, 440, 436); }
    x.fillStyle = "#98a4b5"; x.font = "16px 'Press Start 2P'"; x.fillText("Play Gal Yairi's journey: " + location.host, 84, 530);
    const a = document.createElement("a"); a.download = "victory-card.png"; a.href = c.toDataURL("image/png"); a.click(); sfx.ui();
  }

  function drawKraken(b, t) {
    const x = Math.round(b.x + (b.jx || 0)), y = Math.round(b.y), white = b.flash > 0, wob = b.dead ? Math.round((Math.random() - .5) * 4) : 0;
    const PC = [null, ["#7b2d8e", "#5a1f6b", "#b45cc8", "#6a2580"], ["#9a2a6e", "#6b1d4d", "#e05aa0", "#82235c"], ["#b0262e", "#7a1a20", "#ff6a5a", "#8e1f28"]][b.phase || 1];
    const body = white ? "#ffffff" : PC[0], shade = white ? "#ffffff" : PC[1], spot = white ? "#ffffff" : PC[2], tent = white ? "#ffffff" : PC[3];
    if (b.diveT > 1.6) { ctx.globalAlpha = .25 + Math.sin(b.t * 30) * .15; R(b.diveX - 30, 0, 60, H, "#ff2a2a"); ctx.globalAlpha = 1; }
    for (let i = 0; i < 8; i++) { const bx = x - 28 + i * 8;
      for (let k = 0; k < 13; k++) { const sx = bx + Math.sin(t * 2.2 + i * .9 + k * .45) * k * .9 + wob, sy = y + 16 + k * 4, sz = Math.max(2, 7 - Math.floor(k / 2.2));
        R(sx - sz / 2, sy, sz, 4, tent); if (k % 2 === 0 && sz > 3) R(sx - 1, sy + 1, 2, 2, spot); }
      const tipx = bx + Math.sin(t * 2.2 + i * .9 + 12 * .45) * 10.8 + wob, tipy = y + 16 + 52;
      if (i === 1) { R(tipx - 4, tipy - 2, 8, 4, "#a02828"); R(tipx - 1, tipy - 8, 2, 6, "#6b4a2a"); R(tipx - 3, tipy - 11, 6, 3, "#6b4a2a"); }
      if (i === 6) { R(tipx - 4, tipy - 5, 8, 10, "#f4efe4"); for (let l = 0; l < 4; l++) R(tipx - 3, tipy - 3 + l * 2, 6, 1, "#9a9a9a"); }
    }
    for (let yy = -28; yy <= 18; yy++) { const ry = yy < 0 ? 28 : 18, w = Math.round(36 * Math.sqrt(Math.max(0, 1 - (yy * yy) / (ry * ry)))); R(x - w + wob, y + yy, w * 2, 1, yy > 8 ? shade : body); }
    for (const [sx, sy, r] of [[-18, -14, 3], [10, -20, 4], [20, -6, 2], [-6, -22, 2], [-24, 2, 2]]) R(x + sx - r + wob, y + sy - r, r * 2, r * 2, spot);
    const s = S.ship, ang = Math.atan2(s.y - y, s.x - x), px = Math.round(Math.cos(ang) * 2), py = Math.round(Math.sin(ang) * 2);
    for (const ex of [-13, 13]) { const shut = b.dead || (b.blink > 0 && Math.floor(b.blink * 20) % 2);
      R(x + ex - 7 + wob, y - 4, 14, shut ? 2 : 11, "#fff8e6");
      if (!shut) { R(x + ex - 3 + px + wob, y + 1 + py, 6, 6, b.blink > 0 ? "#ff2a2a" : "#1a0f1f"); R(x + ex - 2 + px + wob, y + 2 + py, 2, 2, "#ffffff"); }
      R(x + ex - 8 + wob, y - 7, 16, 2, shade); }
    R(x - 21 + wob, y - 5, 16, 1, "#c9a75a"); R(x + 5 + wob, y - 5, 16, 1, "#c9a75a"); R(x - 5 + wob, y - 3, 10, 1, "#c9a75a"); // a clerk's spectacles
  }
  function drawBoss(t) {
    R(0, 0, W, H, "#060a18");
    for (let yy = -26; yy < 26; yy++) { const w = Math.round(Math.sqrt(676 - yy * yy)); R(318 - w, 150 + yy, w * 2, 1, yy < -12 ? "#3a2c5a" : yy < 6 ? "#2a2046" : "#211a3a"); }
    R(282, 148, 72, 2, "#c9a75a55");
    for (const st of stars) R(st.x, st.y, st.z > 2 ? 2 : 1, st.z > 2 ? 2 : 1, st.z === 1 ? "#ffffff55" : st.z === 2 ? "#ffffffaa" : "#ffffff");
    const b = S.boss, s = S.ship;
    if (!(b.dead && b.deadT > 1.8)) drawKraken(b, t);
    for (const d of S.drops) { const c = { rapid: "#ffb347", double: "#7fd6e6", missile: "#ff4fb8" }[d.type], L = { rapid: "R", double: "D", missile: "M" }[d.type];
      const glow = Math.sin(t * 8) > 0; R(d.x - 7, d.y - 7, 14, 14, glow ? c + "55" : "#00000000"); R(d.x - 6, d.y - 6, 12, 12, "#0e1a2b"); R(d.x - 5, d.y - 5, 10, 10, c); R(d.x - 5, d.y - 5, 10, 1, "#ffffff88");
      ctx.fillStyle = "#0e1a2b"; ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top"; ctx.fillText(L, Math.round(d.x - 3), Math.round(d.y - 3)); }
    for (const sh of S.shots) { if (sh.missile) { R(sh.x - 1, sh.y - 3, 3, 6, "#dcdcdc"); R(sh.x - 1, sh.y - 4, 3, 1, "#ff4fb8"); R(sh.x - 1, sh.y + 3, 3, 2, "#ffb347"); } else { R(sh.x - 1, sh.y - 3, 2, 6, "#fff3b0"); R(sh.x - 1, sh.y - 3, 2, 2, "#ffffff"); } }
    for (const e of S.enemyShots) {
      if (e.k === "paper") { const w = Math.max(1, Math.round(Math.abs(Math.cos(e.r)) * 5)); R(e.x - w / 2, e.y - 3, w, 7, "#f4efe4"); if (w > 2) { R(e.x - w / 2 + 1, e.y - 1, w - 2, 1, "#9a9a9a"); R(e.x - w / 2 + 1, e.y + 1, w - 2, 1, "#9a9a9a"); } }
      else if (e.k === "ink") { R(e.x - 2, e.y - 3, 4, 6, "#c13fd6"); R(e.x - 3, e.y - 2, 6, 4, "#c13fd6"); R(e.x - 2, e.y - 2, 4, 4, "#2a0f33"); R(e.x - 1, e.y - 2, 1, 1, "#ffd1f0"); }
      else { R(e.x - 3, e.y - 1, 6, 3, "#e03a3a"); R(e.x - 3, e.y - 1, 6, 1, "#ff8a8a"); }
    }
    if (s.alive && !(s.inv > 0 && Math.floor(s.inv * 12) % 2)) ctx.drawImage(SHIP, Math.round(s.x - 7), Math.round(s.y - 7));
    let px = 6; ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top";
    const pi = (c, L, v) => { R(px, H - 13, 9, 9, c); ctx.fillStyle = "#0e1a2b"; ctx.fillText(L, px + 1, H - 12); ctx.fillStyle = "#ffffff"; ctx.fillText(v, px + 12, H - 12); px += 40; };
    if (s.rapid > 0) pi("#ffb347", "R", Math.ceil(s.rapid) + "s"); if (s.dbl > 0) pi("#7fd6e6", "D", Math.ceil(s.dbl) + "s"); if (s.missiles) pi("#ff4fb8", "M", "x" + s.missiles);
  }

  /* ---------- Loop ---------- */
  let paused = false, pauseSnap = null;
  function setPause(on) {
    if (on === paused) return; paused = on; keys = {}; pressed = {};
    if (on) { pauseSnap = pauseSnap || document.createElement("canvas"); pauseSnap.width = W; pauseSnap.height = H; pauseSnap.getContext("2d").drawImage(cv, 0, 0); }
    if (ac && musBus) musBus.gain.setTargetAtTime(on || !musOn ? 0 : .55, ac.currentTime, .08); sfx.ui();
  }
  function tick(now) {
    if (!open) return;
    if (paused) {
      last = now; ctx.drawImage(pauseSnap, 0, 0); R(0, 0, W, H, "#05070dAA");
      if (Math.floor(now / 450) % 2 === 0) { const cx = W / 2, cy = H / 2; R(cx - 13, cy - 15, 26, 30, "#00000066"); R(cx - 10, cy - 13, 8, 26, "#f2c94c"); R(cx + 2, cy - 13, 8, 26, "#f2c94c"); R(cx - 10, cy - 13, 8, 2, "#fff3b0"); R(cx + 2, cy - 13, 8, 2, "#fff3b0"); }
      raf = requestAnimationFrame(tick); return;
    }
    const dt = Math.min(.033, (now - last) / 1000); last = now; S.t += dt; const t = S.t;
    if (["platform", "cutscene", "boss", "bossIntro"].includes(S.mode)) S.playTime += dt;
    if (S.mode === "platform") updatePlatform(dt);
    else if (S.mode === "cutscene") updateCutscene(dt);
    else if (S.mode === "boss" || S.mode === "bossIntro") updateBoss(dt);
    else stepStars(dt);
    pressed = {};
    if (cardTimer > 0 && (cardTimer -= dt) <= 0) hud.card.classList.remove("show");
    if (yearTimer > 0 && (yearTimer -= dt) <= 0) { $("#jgYear").classList.add("out"); }
    if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) hud.banner.classList.remove("show");
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 0) * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    ctx.save();
    if (shake > 0) { shake -= dt; if (!reduce) ctx.translate(Math.round((Math.random() - .5) * 4), Math.round((Math.random() - .5) * 4)); }
    if (S.mode === "platform" || S.mode === "question") drawLevel(t); else if (S.mode === "cutscene") drawCutscene(t); else drawBoss(t);
    const camX = ["platform", "cutscene", "question"].includes(S.mode) ? S.cam : 0;
    for (const p of particles) { const sz = p.life > .3 ? 2 : 1; R(p.x - camX, p.y, sz, sz, p.c); }
    ctx.font = "8px 'Press Start 2P'"; ctx.textBaseline = "top";
    for (const f of floaters) { f.life -= dt; f.y -= 18 * dt; const fx = Math.round(f.x - (f.world ? camX : 0) - ctx.measureText(f.text).width / 2), fy = Math.round(f.y);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 2)); ctx.fillStyle = "#000"; ctx.fillText(f.text, fx + 1, fy + 1); ctx.fillStyle = "#fff3b0"; ctx.fillText(f.text, fx, fy); ctx.globalAlpha = 1; }
    floaters = floaters.filter(f => f.life > 0);
    if (shownScore !== S.score) { shownScore += Math.ceil((S.score - shownScore) * Math.min(1, dt * 10)) || (S.score - shownScore); if (Math.abs(S.score - shownScore) < 2) shownScore = S.score; hud.score.textContent = fmt(shownScore); }
    ctx.restore();
    raf = requestAnimationFrame(tick);
  }

  /* ---------- Input ---------- */
  document.addEventListener("keydown", e => {
    if (!open) return;
    if (e.key === "Escape" || ((e.key === "p" || e.key === "P") && !(e.target.matches && e.target.matches("input")))) { if (["platform", "cutscene", "boss", "bossIntro"].includes(S.mode) || paused) { e.preventDefault(); setPause(!paused); } else if (e.key === "Escape") close(); return; }
    if (paused) return;
    if (e.target.matches && e.target.matches("input,textarea")) return;
    if (S.mode === "question") { const k = "1234".indexOf(e.key) >= 0 ? "1234".indexOf(e.key) : "abcd".indexOf(e.key.toLowerCase()); if (k >= 0 && e.key.length === 1) { e.preventDefault(); answer(S.qIndex, k); } return; }
    const onButton = e.target.closest && e.target.closest("button,a");
    if (S.mode === "dead" && e.key === " " && !onButtonEl(e)) { e.preventDefault(); if (!e.repeat && performance.now() - S.deadAt > 800) reset(); return; }
    if (onButton && (e.key === " " || e.key === "Enter") && (S.mode === "victory" || e.target.id !== "jgClose")) return;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    if (!keys[e.key] && [" ", "ArrowUp", "w", "W"].includes(e.key)) pressed.jump = true;
    keys[e.key] = true;
    if (e.key === "Tab") { const f = [...root.querySelectorAll("button,a[href]")].filter(x => x.offsetParent && !x.hidden); if (f.length) { const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && i === f.length - 1) { f[0].focus(); e.preventDefault(); } } }
  });
  document.addEventListener("keyup", e => { keys[e.key] = false; if (e.key.length === 1) { keys[e.key.toLowerCase()] = false; keys[e.key.toUpperCase()] = false; } });
  addEventListener("blur", () => { keys = {}; });
  document.addEventListener("visibilitychange", () => { if (document.hidden && open && S && ["platform", "cutscene", "boss", "bossIntro"].includes(S.mode)) setPause(true); });
  cv.addEventListener("pointerdown", () => { if (paused) setPause(false); });
  function onButtonEl(e) { return !!(e.target.closest && e.target.closest("button,a,input,textarea")); }
  const hold = (el, k) => { const on = e => { e.preventDefault(); audio(); touch[k] = 1; if (k === "j") pressed.jump = true; }, off = () => (touch[k] = 0);
    el.addEventListener("pointerdown", on); ["pointerup", "pointerleave", "pointercancel"].forEach(ev => el.addEventListener(ev, off)); };
  hold($("#jgL"), "l"); hold($("#jgR"), "r"); hold($("#jgJ"), "j");
  const toGame = e => {
    if (!rotated) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
    // container is rotated 90deg clockwise: local x = screen y, local y = viewport width - screen x
    const lx = e.clientY, ly = innerWidth - e.clientX, sr = stage.getBoundingClientRect();
    const left = sr.top, top = innerWidth - sr.right, w = sr.height, h = sr.width;
    return [(lx - left) / w * W, (ly - top) / h * H];
  };
  let dragOff = [0, 0];
  stage.addEventListener("pointerdown", e => { if (!S || !S.ship || !["boss", "bossIntro"].includes(S.mode) || e.target.closest("button,a")) return;
    const [x, y] = toGame(e); dragOff = [S.ship.x - x, S.ship.y - y]; touch.drag = true; touch.tx = S.ship.x; touch.ty = S.ship.y; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", e => { if (!touch.drag) return; const [x, y] = toGame(e); touch.tx = x + dragOff[0]; touch.ty = y + dragOff[1]; });
  ["pointerup", "pointercancel"].forEach(ev => stage.addEventListener(ev, () => (touch.drag = false)));

  /* ---------- Layout ---------- */
  let rotated = false;
  function fit() {
    let vw = innerWidth, vh = innerHeight;
    rotated = vh > vw && matchMedia("(pointer:coarse)").matches;
    root.classList.toggle("rotated", rotated);
    const rot = $("#jgRot");
    if (rotated) { [vw, vh] = [vh, vw]; rot.style.width = vw + "px"; rot.style.height = vh + "px"; } else { rot.style.width = ""; rot.style.height = ""; }
    const touchUI = matchMedia("(pointer:coarse)").matches;
    let s = Math.min(vw / W, vh / H); if (s >= 2) s = Math.floor(s * 2) / 2;
    stage.style.width = Math.floor(W * s) + "px"; stage.style.height = Math.floor(H * s) + "px"; stage.style.setProperty("--s", s);
    root.classList.toggle("touch", touchUI);
  }
  addEventListener("resize", () => open && fit());
  if (screen.orientation) screen.orientation.addEventListener("change", () => open && setTimeout(fit, 120));

  /* ---------- Open / close ---------- */
  let built = false;
  async function openGame() {
    lastFocus = document.activeElement;
    root.hidden = false; open = true; document.body.style.overflow = "hidden"; audio();
    if (matchMedia("(pointer:coarse)").matches) { try { if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: "hide" }); if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape"); } catch {} }
    fit();
    try { await Promise.race([document.fonts.load("8px 'Press Start 2P'"), new Promise(r => setTimeout(r, 250))]); } catch {}
    if (!built) { buildBackgrounds(); built = true; }
    paused = false; reset(); last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    $("#jgClose").focus();
    fetch("/api/leaderboard", { cache: "no-store" }).then(r => r.json()).then(d => { const e = d.entries && d.entries[0]; if (e && open) setTimeout(() => toast(`Top score: ${esc(e.name)}, ${fmt(e.score)}. Beat it.`, "#ff4fb8", true), 3200); }).catch(() => {});
  }
  function close() { paused = false; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (S && !S.sent && S.answers.some(Boolean)) { try { navigator.sendBeacon("/api/run", new Blob([JSON.stringify(payload({ outcome: "left" }))], { type: "application/json" })); } catch {} S.sent = true; } open = false; stopMusic(); root.hidden = true; document.body.style.overflow = ""; cancelAnimationFrame(raf); keys = {}; touch.drag = false; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $("#jgClose").addEventListener("click", close);
  const sndBtn = $("#jgSound");
  const setBtns = () => { const on = sfxOn || musOn; sndBtn.classList.toggle("off", !on); sndBtn.setAttribute("aria-pressed", String(on)); sndBtn.setAttribute("aria-label", on ? "Mute sound and music" : "Turn sound and music on"); };
  sndBtn.addEventListener("click", () => { const on = !(sfxOn || musOn); sfxOn = musOn = on; try { localStorage.setItem("gy-sfx", on ? "1" : "0"); localStorage.setItem("gy-music", on ? "1" : "0"); } catch {}
    if (audio()) { sfxBus.gain.value = on ? 1 : 0; musBus.gain.setTargetAtTime(on ? .55 : 0, ac.currentTime, .05); } setBtns(); if (on) sfx.ui(); sndBtn.blur(); });
  setBtns();
  root.addEventListener("click", e => { if (e.target.closest(".jg-btn")) sfx.ui(); });
  $("#playBtn").addEventListener("click", openGame);
  $("#meeple").addEventListener("click", openGame);
  window.openJourney = openGame;
  if (/[?&]debug/.test(location.search)) window.__journey = { get S() { return S; }, get level() { return level; }, skipToBoss() { S.relics = [true, true, true, false]; renderRelics(); S.p.x = WORLDS[3].relicX - 2; }, keys: () => keys };
})();
