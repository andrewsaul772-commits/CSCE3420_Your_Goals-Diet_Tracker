// Automated API tests: starts the server on a temporary data file, runs each case, prints a results table.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PORT = 3999, DATA = path.join(__dirname, "api.tmp.json"), BASE = `http://localhost:${PORT}`;
try { fs.unlinkSync(DATA); } catch (e) {}
const server = spawn("node", [path.join(__dirname, "..", "server.js")], { env: { ...process.env, PORT, DATA_FILE: DATA }, stdio: "ignore" });
const call = async (method, url, body, token) => {
  const r = await fetch(BASE + url, { method, body: body && JSON.stringify(body), headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) } });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
(async () => {
  await new Promise((r) => setTimeout(r, 800));
  const rows = []; let token, id;
  const t = async (feature, input, expected, fn) => {
    let actual, pass; try { [actual, pass] = await fn(); } catch (e) { actual = "error: " + e.message; pass = false; }
    rows.push({ Feature: feature, Input: input, Expected: expected, Actual: actual, Result: pass ? "PASS" : "FAIL" });
  };
  const D = "2026-03-10", good = { username: "andrew", password: "secret1" };
  await t("Register", "valid user", "200", async () => { const r = await call("POST", "/api/register", good); return [r.status, r.status === 200]; });
  await t("Register", "duplicate username", "409", async () => { const r = await call("POST", "/api/register", good); return [r.status, r.status === 409]; });
  await t("Register", "password 'abc'", "400", async () => { const r = await call("POST", "/api/register", { username: "bob", password: "abc" }); return [r.status, r.status === 400]; });
  await t("Login", "wrong password", "401", async () => { const r = await call("POST", "/api/login", { ...good, password: "nope123" }); return [r.status, r.status === 401]; });
  await t("Login", "correct credentials", "200 + token", async () => { const r = await call("POST", "/api/login", good); token = r.data.token; return [r.status, r.status === 200 && !!token]; });
  await t("Auth", "entries without token", "401", async () => { const r = await call("GET", `/api/entries?date=${D}`); return [r.status, r.status === 401]; });
  await t("Add food", "Oatmeal 300 kcal, 10g protein", "200", async () => { const r = await call("POST", "/api/entries", { date: D, name: "Oatmeal", calories: 300, protein: 10 }, token); id = r.data.id; return [r.status, r.status === 200 && r.data.carbs === 0]; });
  await t("Add food", "negative calories", "400", async () => { const r = await call("POST", "/api/entries", { date: D, name: "X", calories: -5 }, token); return [r.status, r.status === 400]; });
  await t("Add food", "empty name", "400", async () => { const r = await call("POST", "/api/entries", { date: D, name: "  ", calories: 5 }, token); return [r.status, r.status === 400]; });
  await t("Add food", "non-numeric calories", "400", async () => { const r = await call("POST", "/api/entries", { date: D, name: "X", calories: "abc" }, token); return [r.status, r.status === 400]; });
  await t("Add food", "invalid date", "400", async () => { const r = await call("POST", "/api/entries", { date: "tomorrow", name: "X", calories: 5 }, token); return [r.status, r.status === 400]; });
  await t("Summary", "totals after 2 foods", "calories 800", async () => { await call("POST", "/api/entries", { date: D, name: "Pasta", calories: 500, protein: 20 }, token); const r = await call("GET", `/api/summary?date=${D}`, null, token); return [`calories ${r.data.totals.calories}`, r.data.totals.calories === 800 && r.data.totals.protein === 30]; });
  await t("Goal day", "default goals (<=2000 kcal, >=100g protein)", "status partial", async () => { const r = await call("GET", `/api/summary?date=${D}`, null, token); return [r.data.status, r.data.status === "partial"]; });
  await t("Goal settings", "protein goal changed to >=25g", "status met", async () => { const g = (await call("GET", "/api/goals", null, token)).data; g.protein = { target: 25, type: "min" }; const p = await call("PUT", "/api/goals", g, token); const r = await call("GET", `/api/summary?date=${D}`, null, token); return [`${p.status}, ${r.data.status}`, p.status === 200 && r.data.status === "met"]; });
  await t("Goal settings", "invalid rule type", "400", async () => { const g = (await call("GET", "/api/goals", null, token)).data; g.fat = { target: 5, type: "bogus" }; const r = await call("PUT", "/api/goals", g, token); return [r.status, r.status === 400]; });
  await t("Calendar", "month 2026-03", "day marked met", async () => { const r = await call("GET", "/api/calendar?month=2026-03", null, token); return [JSON.stringify(r.data.days[D]), r.data.days[D] && r.data.days[D].status === "met"]; });
  await t("Calendar", "bad month '2026-13'", "400", async () => { const r = await call("GET", "/api/calendar?month=2026-13", null, token); return [r.status, r.status === 400]; });
  await t("Delete food", "delete Oatmeal", "200, total 500", async () => { const d = await call("DELETE", "/api/entries/" + id, null, token); const r = await call("GET", `/api/summary?date=${D}`, null, token); return [`${d.status}, ${r.data.totals.calories}`, d.status === 200 && r.data.totals.calories === 500]; });
  await t("Delete food", "unknown id", "404", async () => { const r = await call("DELETE", "/api/entries/nope", null, token); return [r.status, r.status === 404]; });
  await t("Security", "path traversal /../server.js", "not 200", async () => { const r = await fetch(BASE + "/..%2fserver.js"); return [r.status, r.status !== 200]; });
  await t("Security", "data isolation: other user's entries", "empty list", async () => { await call("POST", "/api/register", { username: "jayden", password: "secret2" }); const l = (await call("POST", "/api/login", { username: "jayden", password: "secret2" })).data.token; const r = await call("GET", `/api/entries?date=${D}`, null, l); return [`${r.data.length} entries`, r.data.length === 0]; });
  await t("Frontend", "GET / serves the page", "200", async () => { const r = await fetch(BASE + "/"); return [r.status, r.status === 200]; });
  console.table(rows);
  const failed = rows.filter((r) => r.Result === "FAIL").length;
  console.log(failed ? `${failed} test(s) FAILED` : `All ${rows.length} tests passed`);
  server.kill(); try { fs.unlinkSync(DATA); } catch (e) {}
  process.exit(failed ? 1 : 0);
})();
