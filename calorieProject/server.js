// Your Goals - Diet Tracker: backend (Node.js built-in modules only, no installs needed)
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const PUBLIC = path.join(__dirname, "public");
const NUTRIENTS = ["calories", "protein", "carbs", "fat"];
const TYPES = ["max", "min", "around"]; // goal rule: at/under, at/over, within +-10%
const sessions = new Map();             // login token -> username

// ---------- storage: JSON file (swap for DynamoDB when deploying to AWS) ----------
let db = { users: {}, entries: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch (e) { /* first run */ }
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));

// ---------- helpers ----------
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (msg) => new HttpError(400, msg);
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString("hex");
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s));
const num = (v, max) => (v === "" || v === null || v === undefined ? NaN : Number(v));
const inRange = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
const defaultGoals = () => ({
  calories: { target: 2000, type: "max" }, protein: { target: 100, type: "min" },
  carbs: { target: 0, type: "around" }, fat: { target: 0, type: "around" } }); // target 0 = not tracked

function totalsFor(user, date) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const e of db.entries[user] || []) if (e.date === date) NUTRIENTS.forEach((n) => (t[n] += e[n]));
  NUTRIENTS.forEach((n) => (t[n] = Math.round(t[n] * 10) / 10));
  return t;
}

// Decides whether a day is a "goal day" under the user's own rules and builds feedback text
function evaluate(totals, goals) {
  const feedback = []; let tracked = 0, met = 0;
  for (const n of NUTRIENTS) {
    const { target, type } = goals[n];
    if (!target) continue;
    tracked++;
    const v = totals[n], diff = Math.round(Math.abs(v - target));
    const ok = type === "max" ? v <= target : type === "min" ? v >= target : Math.abs(v - target) <= target * 0.1;
    if (ok) met++;
    feedback.push(ok ? `${n}: goal met (${v} of ${target}).` : v > target ? `${n}: ${diff} over your goal.` : `${n}: ${diff} short of your goal.`);
  }
  const status = tracked === 0 ? "none" : met === tracked ? "met" : met > 0 ? "partial" : "missed";
  return { status, feedback };
}

// ---------- API ----------
function api(method, p, q, body, user) {
  if (method === "POST" && (p === "/api/register" || p === "/api/login")) {
    const { username, password } = body;
    if (typeof username !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(username)) throw bad("Username must be 3-20 letters, numbers, or underscores.");
    if (typeof password !== "string" || password.length < 6 || password.length > 100) throw bad("Password must be 6-100 characters.");
    if (p === "/api/register") {
      if (db.users[username]) throw new HttpError(409, "That username is already taken.");
      const salt = crypto.randomBytes(16).toString("hex");
      db.users[username] = { salt, hash: hash(password, salt), goals: defaultGoals() };
      save(); return { ok: true };
    }
    const u = db.users[username];
    if (!u || !crypto.timingSafeEqual(Buffer.from(u.hash), Buffer.from(hash(password, u.salt)))) throw new HttpError(401, "Wrong username or password.");
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, username);
    return { token, username };
  }
  if (!user) throw new HttpError(401, "Please log in.");
  const list = (db.entries[user] = db.entries[user] || []);

  if (method === "GET" && p === "/api/goals") return db.users[user].goals;
  if (method === "PUT" && p === "/api/goals") {
    const g = {};
    for (const n of NUTRIENTS) {
      const target = num(body[n] && body[n].target), type = body[n] && body[n].type;
      if (!inRange(target, 20000) || !TYPES.includes(type)) throw bad(`Invalid goal for ${n}.`);
      g[n] = { target, type };
    }
    db.users[user].goals = g; save(); return g;
  }
  if (method === "GET" && p === "/api/entries") {
    if (!isDate(q.get("date"))) throw bad("A valid date (YYYY-MM-DD) is required.");
    return list.filter((e) => e.date === q.get("date"));
  }
  if (method === "POST" && p === "/api/entries") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 60) throw bad("Food name is required (max 60 characters).");
    if (!isDate(body.date)) throw bad("A valid date is required.");
    const e = { id: crypto.randomUUID(), date: body.date, name };
    for (const n of NUTRIENTS) {
      const v = n === "calories" || (body[n] !== "" && body[n] !== undefined) ? num(body[n]) : 0;
      if (!inRange(v, n === "calories" ? 20000 : 2000)) throw bad(`${n} must be a number from 0 to ${n === "calories" ? 20000 : 2000}.`);
      e[n] = v;
    }
    list.push(e); save(); return e;
  }
  if (method === "DELETE" && p.startsWith("/api/entries/")) {
    const i = list.findIndex((e) => e.id === p.split("/").pop());
    if (i < 0) throw new HttpError(404, "Entry not found.");
    list.splice(i, 1); save(); return { ok: true };
  }
  if (method === "GET" && p === "/api/summary") {
    if (!isDate(q.get("date"))) throw bad("A valid date is required.");
    const totals = totalsFor(user, q.get("date")), goals = db.users[user].goals;
    return { date: q.get("date"), totals, goals, ...evaluate(totals, goals) };
  }
  if (method === "GET" && p === "/api/calendar") {
    const m = q.get("month");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m || "")) throw bad("A valid month (YYYY-MM) is required.");
    const days = {};
    for (const date of new Set(list.filter((e) => e.date.startsWith(m)).map((e) => e.date))) {
      const totals = totalsFor(user, date);
      days[date] = { calories: totals.calories, status: evaluate(totals, db.users[user].goals).status };
    }
    return { month: m, days };
  }
  throw new HttpError(404, "Unknown API route.");
}

// ---------- HTTP server ----------
const TYPES_BY_EXT = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((resolve, reject) => {
  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 10000) { reject(bad("Request too large.")); req.destroy(); } });
  req.on("end", () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(bad("Invalid JSON.")); } });
});

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const body = ["POST", "PUT"].includes(req.method) ? await readBody(req) : {};
      const token = (req.headers.authorization || "").replace("Bearer ", "");
      return send(res, 200, api(req.method, url.pathname, url.searchParams, body, sessions.get(token)));
    }
    const file = path.normalize(path.join(PUBLIC, url.pathname === "/" ? "index.html" : url.pathname));
    if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: "Not found." });
    res.writeHead(200, { "Content-Type": TYPES_BY_EXT[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    send(res, e.code || 500, { error: e instanceof HttpError ? e.message : "Server error." });
  }
}).listen(PORT, () => console.log(`Your Goals - Diet Tracker running at http://localhost:${PORT}`));
