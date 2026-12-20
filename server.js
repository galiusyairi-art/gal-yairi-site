/* galyairi.com: static site + small API for the journey game.
   Leaderboard and answers live in Redis (REDIS_URL, Upstash on Fly). Without it,
   an in-memory store keeps the site working (data resets on restart).
   New answers are emailed to Gal through FormSubmit. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const PORT = +process.env.PORT || 8080;
const PUBLIC = path.join(__dirname, "public");
const MAIL_TO = process.env.MAIL_TO || "galiusyairi@gmail.com";
const SITE = process.env.SITE_URL || "https://gal-yairi-site.fly.dev";
const MAX_SCORE = 26000;

/* ---------- Storage ---------- */
let store;
function memoryStore() {
  const entries = new Map(), runs = [];
  return {
    kind: "memory",
    async saveEntry(e) { entries.set(e.id, e); },
    async top(n) { return [...entries.values()].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, n); },
    async rankOf(id) { const all = await this.top(1e6); return all.findIndex(e => e.id === id) + 1; },
    async addRun(r) { runs.unshift(r); runs.length = Math.min(runs.length, 5000); },
    async selfTest() { return true; },
  };
}
function redisStore(url) {
  const Redis = require("ioredis");
  const r = new Redis(url, { family: 6, maxRetriesPerRequest: 2, enableOfflineQueue: true });
  r.on("error", e => console.error("redis:", e.message));
  return {
    kind: "redis",
    async saveEntry(e) { await r.multi().set("entry:" + e.id, JSON.stringify(e)).zadd("lb", e.score, e.id).exec(); },
    async top(n) {
      const ids = await r.zrevrange("lb", 0, n - 1); if (!ids.length) return [];
      const vals = await r.mget(ids.map(i => "entry:" + i));
      return vals.filter(Boolean).map(v => JSON.parse(v));
    },
    async rankOf(id) { const x = await r.zrevrank("lb", id); return x == null ? 0 : x + 1; },
    async addRun(run) { await r.multi().lpush("runs", JSON.stringify(run)).ltrim("runs", 0, 9999).exec(); },
    async selfTest() { const v = String(Date.now()); await r.multi().zadd("lb:selftest", 1, v).set("health", v).exec(); const got = await r.get("health"); const z = await r.zscore("lb:selftest", v); await r.zremrangebyrank("lb:selftest", 0, -2); return got === v && z === "1"; },
  };
}
try { store = process.env.REDIS_URL ? redisStore(process.env.REDIS_URL) : memoryStore(); }
catch (e) { console.error("store init failed, using memory:", e.message); store = memoryStore(); }
console.log("store:", store.kind);

/* ---------- Validation ---------- */
const BAD = ["fuck", "shit", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "whore", "slut", "dick", "pussy", "bitch", "kike", "retard"];
function cleanName(s) {
  s = String(s || "").normalize("NFC").replace(/[^\p{L}\p{N} ._'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
  if (!s) return { error: "Please type a name." };
  const flat = s.toLowerCase().replace(/[^a-z]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a");
  if (BAD.some(w => flat.includes(w))) return { error: "Please choose another name." };
  return { value: s };
}
const text = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const int = (v, a, b) => { v = Math.round(+v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a; };

/* ---------- Rate limit ---------- */
const hits = new Map();
function limited(ip) {
  const now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 3600e3); h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 30;
}

/* ---------- Email (FormSubmit) ---------- */
const pending = new Map(); // runId -> { run, timer }
let lastMail = { at: null, status: "none yet" };
async function sendMail(run) {
  const subject = run.name ? `Journey: ${run.name} scored ${run.score.toLocaleString("en")} (${run.outcome})` : `Journey: new answers (${run.outcome}, ${run.score.toLocaleString("en")} points)`;
  const body = {
    _subject: subject, _template: "table", _captcha: "false",
    Player: run.name || "(no name given)",
    Outcome: run.outcome, Score: run.score, Rank: run.rank || "", Compass: run.compass || "",
    "Skills collected": `${run.gems}/${run.gemsTotal}`, Relics: `${run.relics}/4`, "Play time (s)": run.time,
    "Fix in education": run.idea || "(none)",
  };
  (run.answers || []).forEach((a, i) => { body[`Q${i + 1}: ${a.q}`] = `${a.letter}. ${a.a}`; });
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(MAIL_TO)}`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Origin: SITE, Referer: SITE + "/" }, body: JSON.stringify(body),
    });
    const txt = (await res.text()).slice(0, 300); console.log("mail:", res.status, txt);
    lastMail = { at: new Date().toISOString(), status: res.status, body: txt };
  } catch (e) { console.error("mail failed:", e.message, e.cause && e.cause.message); lastMail = { at: new Date().toISOString(), status: "failed", body: String(e.cause && e.cause.message || e.message) }; }
}
function queueMail(run, immediate) {
  const p = pending.get(run.id);
  if (p) { clearTimeout(p.timer); pending.delete(run.id); }
  if (immediate) return sendMail(run);
  // Wait a little: if the player adds a name, one combined email goes out.
  pending.set(run.id, { timer: setTimeout(() => { pending.delete(run.id); sendMail(run); }, 150e3) });
}

/* ---------- API ---------- */
async function readJSON(req) {
  return new Promise((ok, bad) => { let d = ""; req.on("data", c => { d += c; if (d.length > 20000) { bad(new Error("too large")); req.destroy(); } }); req.on("end", () => { try { ok(JSON.parse(d || "{}")); } catch (e) { bad(e); } }); });
}
const files = new Map(); // the site is static inside the image, so files are read once
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(b); }

async function api(req, res, url) {
  const ip = (req.headers["fly-client-ip"] || req.socket.remoteAddress || "").toString();
  if (req.method === "GET" && url.pathname === "/api/leaderboard") {
    const top = await store.top(10).catch(() => []);
    return json(res, 200, { entries: top.map(e => ({ id: e.id, name: e.name, score: e.score, rank: e.rank, compass: e.compass, won: e.won })) });
  }
  if (req.method === "GET" && url.pathname === "/api/health") {
    let write = null; if (url.searchParams.has("write")) write = await store.selfTest().catch(e => "error: " + e.message);
    return json(res, 200, { ok: true, store: store.kind, write, mail: lastMail, machine: process.env.FLY_MACHINE_ID || "local" });
  }
  if (req.method === "POST" && url.pathname === "/api/run") {
    if (limited(ip)) return json(res, 429, { error: "Too many submissions. Try again later." });
    let b; try { b = await readJSON(req); } catch { return json(res, 400, { error: "Bad request." }); }
    const id = text(b.runId, 40).replace(/[^a-z0-9-]/gi, "") || crypto.randomUUID();
    const outcome = ["win", "lose", "left"].includes(b.outcome) ? b.outcome : "left";
    const run = {
      id, outcome, at: Date.now(),
      score: int(b.score, 0, MAX_SCORE), rank: text(b.rank, 2), compass: text(b.compass, 30),
      gems: int(b.gems, 0, 99), gemsTotal: int(b.gemsTotal, 0, 99), relics: int(b.relics, 0, 4), time: int(b.time, 0, 36000),
      idea: text(b.idea, 300),
      answers: (Array.isArray(b.answers) ? b.answers : []).slice(0, 4).map(a => ({ q: text(a && a.q, 200), a: text(a && a.a, 200), letter: text(a && a.letter, 1) })),
    };
    if (outcome === "win" && run.time < 40) run.score = Math.min(run.score, 3000); // too fast to be real
    let entryRank = 0;
    if (b.name != null && b.name !== "") {
      const n = cleanName(b.name); if (n.error) return json(res, 400, { error: n.error });
      run.name = n.value;
      await store.saveEntry({ id, name: run.name, score: run.score, rank: run.rank, compass: run.compass, won: outcome === "win", at: run.at }).catch(e => console.error(e.message));
      entryRank = await store.rankOf(id).catch(() => 0);
    }
    await store.addRun({ ...run, ip: crypto.createHash("sha256").update(ip).digest("hex").slice(0, 12) }).catch(e => console.error(e.message));
    console.log("run:", run.id, run.outcome, run.score, run.name ? "named" : "anon", run.answers.length + " answers");
    // Email immediately (machines can auto-stop, so nothing waits in memory). A named save sends a second, complete email.
    if (run.answers.length || run.name || run.idea) sendMail(run); // not awaited: the player never waits for email
    return json(res, 200, { ok: true, id, place: entryRank });
  }
  return json(res, 404, { error: "Not found." });
}

/* ---------- Static files ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".pdf": "application/pdf", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };
const cache = new Map();
function serve(req, res, url) {
  let p = decodeURIComponent(url.pathname); if (p.endsWith("/")) p += "index.html";
  const file = path.join(PUBLIC, path.normalize(p).replace(/^(\.\.[\/\\])+/, ""));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  const hit = files.get(file);
  (hit ? (f, cb) => cb(null, hit) : fs.readFile)(file, (err, buf) => {
    if (!err && !hit) files.set(file, buf);
    if (err) { // unknown paths fall back to the home page
      if (path.extname(p)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
      return serve(req, res, new URL("/", url));
    }
    const ext = path.extname(file), type = MIME[ext] || "application/octet-stream";
    const headers = { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": ext === ".html" ? "no-cache" : (url.search.includes("v=") || p.startsWith("/assets/fonts/")) ? "public, max-age=31536000, immutable" : "public, max-age=86400" };
    if (/text|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
      const key = file + ":" + crypto.createHash("md5").update(buf).digest("hex"); let gz = cache.get(key); if (!gz) { gz = zlib.gzipSync(buf); cache.set(key, gz); }
      headers["Content-Encoding"] = "gzip"; headers.Vary = "Accept-Encoding"; res.writeHead(200, headers); return res.end(req.method === "HEAD" ? undefined : gz);
    }
    res.writeHead(200, headers); res.end(req.method === "HEAD" ? undefined : buf);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    serve(req, res, url);
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: "Server error." }); }
}).listen(PORT, () => console.log("listening on", PORT));
