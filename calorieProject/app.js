// Your Goals - Diet Tracker: frontend. All page changes are made with DOM methods (textContent), never innerHTML.
const NUT = ["calories", "protein", "carbs", "fat"];
const UNIT = { calories: "kcal", protein: "g", carbs: "g", fat: "g" };
const $ = (id) => document.getElementById(id);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let token = localStorage.getItem("token");
let month = today().slice(0, 7);

function show(text, ok) { $("message").textContent = text || ""; $("message").className = ok ? "ok" : ""; }

async function api(method, url, body) {
  const res = await fetch(url, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401 && token) logout(); throw new Error(data.error || "Request failed."); }
  return data;
}
const run = (fn) => fn().catch((e) => show(e.message));

function el(tag, text, cls) { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }

function logout() {
  token = null; localStorage.removeItem("token");
  $("auth").hidden = false; $("app").hidden = true; $("logout").hidden = true;
}

async function startApp() {
  $("auth").hidden = true; $("app").hidden = false; $("logout").hidden = false;
  if (!$("date").value) $("date").value = today();
  await loadGoals(); await refresh();
}

async function refresh() {
  const date = $("date").value; if (!date) return;
  const [entries, summary, cal] = await Promise.all([
    api("GET", "/api/entries?date=" + date), api("GET", "/api/summary?date=" + date), api("GET", "/api/calendar?month=" + month)]);
  renderEntries(entries); renderSummary(summary); renderCalendar(cal);
}

function renderEntries(entries) {
  const ul = $("entryList"); ul.replaceChildren();
  if (!entries.length) ul.append(el("li", "No food logged for this day."));
  for (const e of entries) {
    const li = el("li"); const info = el("span", `${e.name}: ${e.calories} kcal, ${e.protein}g protein, ${e.carbs}g carbs, ${e.fat}g fat`);
    const del = el("button", "Delete", "secondary"); del.type = "button"; del.setAttribute("aria-label", "Delete " + e.name);
    del.onclick = () => run(async () => { await api("DELETE", "/api/entries/" + e.id); show("Entry deleted.", true); await refresh(); });
    li.append(info, del); ul.append(li);
  }
}

function renderSummary(s) {
  const box = $("summary"); box.replaceChildren();
  for (const n of NUT) {
    const g = s.goals[n], pct = g.target ? Math.min(100, (s.totals[n] / g.target) * 100) : 0;
    box.append(el("div", `${n[0].toUpperCase() + n.slice(1)}: ${s.totals[n]} ${UNIT[n]}` + (g.target ? ` of ${g.target} ${UNIT[n]}` : " (not tracked)")));
    const bar = el("div", undefined, "bar"); const fill = el("div"); fill.style.width = pct + "%"; bar.append(fill); box.append(bar);
  }
  const fb = $("feedback"); fb.replaceChildren();
  const label = { met: "Goal day achieved!", partial: "Some goals met.", missed: "No goals met yet.", none: "No goals are tracked." }[s.status];
  fb.append(el("li", label)); s.feedback.forEach((t) => fb.append(el("li", t)));
}

async function loadGoals() {
  const goals = await api("GET", "/api/goals"); const f = $("goalForm"); f.replaceChildren();
  const labels = { max: "At or under", min: "At or over", around: "Within 10% of" };
  for (const n of NUT) {
    const row = el("div", undefined, "grid");
    const a = el("div"), b = el("div");
    const l1 = el("label", `${n} target (${UNIT[n]})`); l1.htmlFor = "g-" + n;
    const t = el("input"); t.id = "g-" + n; t.type = "number"; t.min = 0; t.max = 20000; t.value = goals[n].target;
    const l2 = el("label", `${n} rule`); l2.htmlFor = "r-" + n;
    const s = el("select"); s.id = "r-" + n;
    for (const k in labels) { const o = el("option", labels[k]); o.value = k; o.selected = goals[n].type === k; s.append(o); }
    a.append(l1, t); b.append(l2, s); row.append(a, b); f.append(row);
  }
  const btn = el("button", "Save goals"); btn.type = "submit"; f.append(btn);
}

function renderCalendar(cal) {
  const [y, m] = month.split("-").map(Number), grid = $("calendar"); grid.replaceChildren();
  $("monthLabel").textContent = new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
  ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].forEach((d) => grid.append(el("span", d)));
  for (let i = 0; i < new Date(y, m - 1, 1).getDay(); i++) grid.append(el("span"));
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`, info = cal.days[date];
    const b = el("button", String(d), (info && info.status !== "none" ? info.status : "") + (date === $("date").value ? " selected" : ""));
    b.type = "button"; b.title = info ? `${info.calories} kcal` : "No entries";
    b.onclick = () => { $("date").value = date; run(refresh); };
    grid.append(b);
  }
}

function shiftMonth(delta) {
  const [y, m] = month.split("-").map(Number), d = new Date(y, m - 1 + delta, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; run(refresh);
}

$("authForm").addEventListener("submit", (ev) => { ev.preventDefault(); run(async () => {
  const mode = ev.submitter.dataset.mode, body = { username: $("username").value.trim(), password: $("password").value };
  if (mode === "register") { await api("POST", "/api/register", body); show("Account created. You can log in now.", true); return; }
  const r = await api("POST", "/api/login", body); token = r.token; localStorage.setItem("token", token);
  $("password").value = ""; show(""); await startApp(); }); });

$("entryForm").addEventListener("submit", (ev) => { ev.preventDefault(); run(async () => {
  const body = { date: $("date").value, name: $("name").value };
  NUT.forEach((n) => (body[n] = $(n).value));
  await api("POST", "/api/entries", body); ev.target.reset(); show("Food added.", true); await refresh(); }); });

$("goalForm").addEventListener("submit", (ev) => { ev.preventDefault(); run(async () => {
  const body = {}; NUT.forEach((n) => (body[n] = { target: $("g-" + n).value, type: $("r-" + n).value }));
  await api("PUT", "/api/goals", body); show("Goals saved.", true); await refresh(); }); });

$("date").addEventListener("change", () => { if ($("date").value) month = $("date").value.slice(0, 7); run(refresh); });
$("prev").onclick = () => shiftMonth(-1); $("next").onclick = () => shiftMonth(1);
$("logout").onclick = () => { logout(); show("Logged out.", true); };
if (token) run(startApp).then(() => {}); 
