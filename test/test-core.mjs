// Runs the API against a fake in-memory Trello and Drive. No network needed.
// Usage: node test/test-core.mjs
import assert from "node:assert/strict";
import { handle } from "../lib/core.js";

let n = 0;
const id = () => (++n).toString(16).padStart(24, "0");
const board = { id: "b0a4d0000000000000000001", short: "NbSI1IHO", name: "Team Board", url: "https://trello.com/b/x/team", lists: [], cards: [], labels: [] };
const calls = [];
const driveCalls = [];

globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const m = (opts.method || "GET").toUpperCase();
  calls.push(`${m} ${u.pathname}`);
  const p = Object.fromEntries(u.searchParams);
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (u.hostname === "script.google.com") {
    const b = JSON.parse(opts.body);
    driveCalls.push(b);
    if (b.secret !== "s3cret") return ok({ ok: false, error: "Not allowed" });
    return ok({ ok: true, id: "drive1", url: `https://drive.google.com/drive/folders/drive1` });
  }
  assert.equal(p.key, "k"); assert.equal(p.token, "t");
  let r;
  if (m === "GET" && (r = u.pathname.match(/^\/1\/boards\/NbSI1IHO\/lists$/)))
    return ok(board.lists.map((l) => ({ ...l, cards: p.cards ? board.cards.filter((c) => c.idList === l.id && !c.closed).sort((a, b) => a.pos - b.pos) : undefined })));
  if (m === "GET" && u.pathname === "/1/boards/NbSI1IHO/labels") return ok(board.labels);
  if (m === "GET" && u.pathname === "/1/boards/NbSI1IHO") return ok({ id: board.id, name: board.name, url: board.url });
  if (m === "POST" && u.pathname === "/1/labels") { const l = { id: id(), name: p.name, color: p.color }; board.labels.push(l); return ok(l); }
  if (m === "POST" && ["/1/lists", "/1/labels"].includes(u.pathname) && p.idBoard !== board.id) return new Response("invalid value for idBoard", { status: 400 });
  if (m === "POST" && u.pathname === "/1/lists") { const l = { id: id(), name: p.name }; board.lists.push(l); return ok(l); }
  if (m === "POST" && u.pathname === "/1/cards") { const c = { id: id(), idList: p.idList, name: p.name, desc: p.desc || "", pos: Number(p.pos) || board.cards.length * 10000, dueComplete: false, idLabels: [], closed: false }; board.cards.push(c); return ok(c); }
  if ((r = u.pathname.match(/^\/1\/cards\/(\w+)$/))) {
    const c = board.cards.find((x) => x.id === r[1]);
    if (!c) return new Response("not found", { status: 404 });
    if (m === "PUT") Object.assign(c, { desc: p.desc ?? c.desc, pos: p.pos ? Number(p.pos) : c.pos, closed: p.closed === "true" ? true : c.closed });
    return ok(c);
  }
  return new Response(`unhandled ${m} ${u.pathname}`, { status: 500 });
};

const env = { PASSCODE: "pw", TRELLO_KEY: "k", TRELLO_TOKEN: "t", TRELLO_BOARD_ID: "NbSI1IHO", DRIVE_SCRIPT_URL: "https://script.google.com/macros/s/x/exec", DRIVE_SECRET: "s3cret" };
const call = async (method, path, body, pass = "pw") => {
  const res = await handle(new Request(`http://localhost${path}`, { method, headers: { "x-passcode": pass, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
  return { status: res.status, data: await res.json() };
};

// passcode
assert.equal((await call("GET", "/api/dashboard", null, "nope")).status, 401);
assert.equal((await call("GET", "/api/check")).status, 200);

// first load seeds settings on the board
let r = await call("GET", "/api/dashboard");
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.settings.team.length, 5);
assert.deepEqual(r.data.settings.lists.map((l) => l.name), ["General", "Webflow", "Design", "SEO", "GHL"]);
assert.ok(r.data.settings.lists[1].tasks.length > 10);
assert.equal(r.data.driveEnabled, true);
assert.ok(board.lists.some((l) => l.name === "Dashboard: Settings"));

// save settings: team, rename/add/remove lists, reorder, subfolders
r = await call("PUT", "/api/settings", {
  team: "Jenna\nAna\nBen\nCy\nDee\n\n",
  subfolders: "Brief\nAssets",
  lists: [
    { name: "Webflow", tasks: "Build\nLaunch" },
    { name: "General", tasks: "Kickoff\nHandover" },
    { name: "SEO", tasks: "Audit\nKeywords" },
    { name: "GHL", tasks: "Pipeline" },
    { name: "Design", tasks: "Wireframes" },
  ],
});
assert.equal(r.status, 200, JSON.stringify(r.data));
r = await call("GET", "/api/dashboard");
assert.deepEqual(r.data.settings.team, ["Jenna", "Ana", "Ben", "Cy", "Dee"]);
assert.deepEqual(r.data.settings.subfolders, ["Brief", "Assets"]);
assert.deepEqual(r.data.settings.lists.map((l) => l.name), ["General", "Webflow", "SEO", "GHL", "Design"]);
assert.deepEqual(r.data.settings.lists[0].tasks, ["Kickoff", "Handover"]);
// remove a list
r = await call("PUT", "/api/settings", { team: ["Jenna", "Ana", "Ben", "Cy", "Dee"], subfolders: ["Brief", "Assets"], lists: [{ name: "General", tasks: ["Kickoff", "Handover"] }, { name: "Webflow", tasks: ["Build", "Launch"] }, { name: "SEO", tasks: ["Audit", "Keywords"] }, { name: "GHL", tasks: ["Pipeline"] }] });
r = await call("GET", "/api/dashboard");
assert.deepEqual(r.data.settings.lists.map((l) => l.name), ["General", "Webflow", "SEO", "GHL"]);
assert.equal((await call("PUT", "/api/settings", { lists: [{ name: "SEO" }, { name: "seo" }] })).status, 400);
// General is kept even if left out
r = await call("PUT", "/api/settings", { team: "Jenna\nAna\nBen\nCy\nDee", subfolders: "Brief\nAssets", lists: [{ name: "Webflow", tasks: "Build\nLaunch" }, { name: "SEO", tasks: "Audit\nKeywords" }, { name: "GHL", tasks: "Pipeline" }] });
r = await call("GET", "/api/dashboard");
assert.equal(r.data.settings.lists[0].name, "General");
await call("PUT", "/api/settings", { team: "Jenna\nAna\nBen\nCy\nDee", subfolders: "Brief\nAssets", lists: [{ name: "General", tasks: "Kickoff\nHandover" }, { name: "Webflow", tasks: "Build\nLaunch" }, { name: "SEO", tasks: "Audit\nKeywords" }, { name: "GHL", tasks: "Pipeline" }] });

// validation
assert.equal((await call("POST", "/api/projects", { name: "", services: ["SEO"] })).status, 400);
assert.equal((await call("POST", "/api/projects", { name: "X", services: ["SEO"], briefUrl: "javascript:alert(1)" })).status, 400);

// create
r = await call("POST", "/api/projects", {
  name: "Acme Bakery", client: "Acme", services: ["Webflow", "SEO", "Nonsense"], team: ["Ana", "Ben"],
  owners: { General: "Ana", Webflow: "Ana", SEO: "Ben" }, createDrive: true, briefUrl: "https://docs.google.com/document/d/abc",
  checklists: { SEO: ["Audit", "Keywords", "Report"] },
});
assert.equal(r.status, 201, JSON.stringify(r.data));
const proj = r.data;
assert.equal(proj.driveFolderUrl, "https://drive.google.com/drive/folders/drive1");
assert.deepEqual(board.lists.map((l) => l.name).filter((n) => n.startsWith("Acme")), ["Acme Bakery | General", "Acme Bakery | Webflow", "Acme Bakery | SEO"]);
assert.deepEqual(driveCalls.at(-1).subfolders, ["Brief", "Assets"]);
assert.ok(board.labels.some((l) => l.name === "Done"));
const listId = (n) => proj.services.find((s) => s.name === n).listId;
assert.deepEqual(proj.tasks.filter((t) => t.listId === listId("SEO")).map((t) => t.name), ["Audit", "Keywords", "Report"]);
assert.deepEqual(proj.tasks.filter((t) => t.listId === listId("General")).map((t) => t.name), ["Kickoff", "Handover"]);
assert.deepEqual(proj.tasks.filter((t) => t.listId === listId("Webflow")).map((t) => t.name), ["Build", "Launch"]);

// duplicate name
assert.equal((await call("POST", "/api/projects", { name: "acme bakery", services: ["SEO"] })).status, 409);

// cards in batches
for (let i = 0; i < proj.tasks.length; i += 20) {
  const b = await call("POST", "/api/cards", { cards: proj.tasks.slice(i, i + 20) });
  assert.equal(b.status, 200, JSON.stringify(b.data));
}
assert.equal((await call("POST", "/api/cards", { cards: Array(26).fill(proj.tasks[0]) })).status, 400);
for (const n of ["Dashboard: Projects", "Dashboard: Settings"])
  assert.equal((await call("POST", "/api/cards", { cards: [{ listId: board.lists.find((l) => l.name === n).id, name: "sneaky" }] })).status, 400);

// mark some done: one via complete, one via Done label
const seoCards = board.cards.filter((c) => c.idList === listId("SEO"));
seoCards[0].dueComplete = true;
const webCards = board.cards.filter((c) => c.idList === listId("Webflow"));
webCards[0].idLabels = [board.labels.find((l) => l.name === "Done").id];

r = await call("GET", "/api/dashboard");
assert.equal(r.status, 200);
const p = r.data.projects[0];
assert.equal(p.name, "Acme Bakery");
const seo = p.services.find((s) => s.name === "SEO");
assert.deepEqual([seo.done, seo.total, seo.percent], [1, 3, 33]);
const web = p.services.find((s) => s.name === "Webflow");
assert.equal(web.done, 1);
assert.equal(web.total, webCards.length);
const ana = r.data.workload.find((w) => w.name === "Ana");
assert.deepEqual([ana.activeProjects, ana.ownedLists, ana.openTasks], [1, 2, webCards.length - 1 + 2]);
assert.equal(r.data.workload.find((w) => w.name === "Dee").activeProjects, 0);

// update
r = await call("PATCH", `/api/projects/${p.id}`, { team: ["Ana", "Cy"], owners: { SEO: "Cy" }, links: [{ label: "Figma", url: "https://figma.com/x" }, { label: "", url: "" }], status: "on hold" });
assert.equal(r.status, 200, JSON.stringify(r.data));
r = await call("GET", "/api/dashboard");
const p2 = r.data.projects[0];
assert.deepEqual(p2.team, ["Ana", "Cy"]);
assert.equal(p2.services.find((s) => s.name === "SEO").owner, "Cy");
assert.deepEqual(p2.links, [{ label: "Figma", url: "https://figma.com/x" }]);
assert.equal(p2.status, "on hold");
assert.equal(r.data.workload.find((w) => w.name === "Ben").activeProjects, 0);

// meta card description is readable in Trello too
const metaCard = board.cards.find((c) => c.id === p.id);
assert.match(metaCard.desc, /\*\*Client:\*\* Acme/);

// Drive on an existing project without one
r = await call("POST", "/api/projects", { name: "No Drive Co", services: ["GHL"], createDrive: false });
assert.deepEqual(r.data.services.map((s) => s.name), ["General", "GHL"]);
assert.equal(r.data.driveFolderUrl, "");
r = await call("POST", `/api/projects/${r.data.id}/drive`);
assert.equal(r.data.driveFolderUrl, "https://drive.google.com/drive/folders/drive1");

// bad id
assert.equal((await call("PATCH", "/api/projects/../../x", {})).status, 404);
assert.equal((await call("PATCH", "/api/projects/zzz", {})).status, 400);

console.log(`All API tests passed (${calls.length} fake API calls).`);
