// Runs the API against a fake in-memory Trello and a fake Apps Script. No network needed.
// Usage: node test/test-core.mjs
import assert from "node:assert/strict";
import { handle } from "../lib/core.js";

let n = 0;
const id = () => (++n).toString(16).padStart(24, "0");
const board = {
  id: "b0a4d0000000000000000001", name: "Team Board", url: "https://trello.com/b/NbSI1IHO/team",
  lists: [{ id: "list-info", name: "Info Board" }, { id: "list-backlog", name: "Backlog" }, { id: "list-doing", name: "Doing" }],
  cards: [],
};
const calls = [];
const driveCalls = [];
let driveData = {};
let scriptVersion = 3;
let trelloDown = false;

// ---- fake Apps Script, same behavior as apps-script/Code.gs ----
function appsScript(b) {
  if (b.secret !== "s3cret") return { ok: false, error: "Not allowed" };
  const data = driveData;
  data.projects = data.projects || [];
  const find = (pid) => { const p = data.projects.find((x) => x.id === pid); if (!p) throw new Error("Project not found"); return p; };
  const change = (fn) => { try { const r = fn(); return { ok: true, project: r ? JSON.parse(JSON.stringify(r)) : null }; } catch (e) { return { ok: false, error: e.message }; } };
  switch (b.action) {
    case "createFolder": return { ok: true, id: "drive1", url: "https://drive.google.com/drive/folders/drive1" };
    case "getData": return { ok: true, version: scriptVersion, data: JSON.parse(JSON.stringify(data)) };
    case "saveSettings": return change(() => { data.settings = b.settings; });
    case "createProject": return change(() => { data.projects.push(b.project); });
    case "updateProject": return change(() => { const p = find(b.id); for (const k of Object.keys(b.fields)) if (k !== "id" && k !== "tasks") p[k] = b.fields[k]; return p; });
    case "addTasks": return change(() => { const p = find(b.id); p.tasks = (p.tasks || []).concat(b.tasks); return p; });
    case "updateTasks": return change(() => { const p = find(b.id); for (const u of b.updates) { const t = p.tasks.find((x) => x.id === u.taskId); if (t) Object.assign(t, u.fields); } return p; });
    case "deleteTask": return change(() => { const p = find(b.id); p.tasks = p.tasks.filter((x) => x.id !== b.taskId); return p; });
    default: return { ok: false, error: "Unknown action" };
  }
}

globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const m = (opts.method || "GET").toUpperCase();
  calls.push(`${m} ${u.pathname}`);
  const p = Object.fromEntries(u.searchParams);
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (u.hostname === "script.google.com") {
    const b = JSON.parse(opts.body);
    driveCalls.push(b);
    return ok(appsScript(b));
  }
  assert.equal(p.key, "k"); assert.equal(p.token, "t");
  let r;
  if (m === "GET" && u.pathname === "/1/boards/NbSI1IHO") return ok({ id: board.id, name: board.name, url: board.url });
  if (m === "GET" && u.pathname === "/1/boards/NbSI1IHO/lists") return ok(board.lists);
  if (m === "GET" && u.pathname === "/1/boards/NbSI1IHO/cards") return ok(board.cards.filter((c) => !c.closed));
  if (m === "POST" && u.pathname === "/1/lists") throw new Error("The dashboard must never create Trello lists");
  if (m === "POST" && u.pathname === "/1/cards") {
    const c = { id: id(), idList: p.idList, name: p.name, desc: p.desc, dueComplete: p.dueComplete === "true", shortUrl: `https://trello.com/c/${n}`, closed: false };
    board.cards.push(c); return ok(c);
  }
  if ((r = u.pathname.match(/^\/1\/cards\/(\w+)$/)) && m === "PUT") {
    const c = board.cards.find((x) => x.id === r[1]);
    if (p.dueComplete !== undefined) c.dueComplete = p.dueComplete === "true";
    return ok(c);
  }
  if ((r = u.pathname.match(/^\/1\/cards\/(\w+)$/)) && m === "DELETE") {
    if (trelloDown) return new Response("server error", { status: 500 });
    const i = board.cards.findIndex((x) => x.id === r[1]);
    if (i < 0) return new Response("The requested resource was not found.", { status: 404 });
    board.cards.splice(i, 1); return ok({ limits: {} });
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

// old Apps Script is caught with a clear message
scriptVersion = 1;
let r = await call("GET", "/api/dashboard");
assert.equal(r.status, 502);
assert.match(r.data.error, /out of date/);
scriptVersion = 3;

// first load: defaults
r = await call("GET", "/api/dashboard");
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.settings.team.length, 5);
assert.deepEqual(r.data.settings.lists.map((l) => l.name), ["General", "Webflow", "Design", "SEO", "GHL"]);
assert.equal(r.data.board.list, "Backlog");

// Design list has three types with the approved steps
{
  const design = r.data.settings.lists.find((l) => l.name === "Design");
  assert.deepEqual(design.types.map((t) => [t.name, t.tasks.length]), [["Website", 14], ["Web app", 11], ["Mobile app", 13]]);
  assert.equal(design.tasks.length, 14);
  assert.ok(!JSON.stringify(design).includes("[DRAFT]"));
}
// a saved, untouched [DRAFT] Design list is upgraded in the library on load
driveData.settings = { team: ["Jenna"], subfolders: [], lists: [{ name: "General", tasks: ["Kickoff"] }, { name: "Design", tasks: ["[DRAFT] Moodboard", "[DRAFT] Wireframes"] }] };
r = await call("GET", "/api/dashboard");
assert.equal(r.data.settings.lists.find((l) => l.name === "Design").types.length, 3);
// an edited Design list is left alone
driveData.settings.lists[1].tasks = ["Our own step", "[DRAFT] Wireframes"];
r = await call("GET", "/api/dashboard");
assert.deepEqual(r.data.settings.lists.find((l) => l.name === "Design").tasks, ["Our own step", "[DRAFT] Wireframes"]);
delete driveData.settings;
r = await call("GET", "/api/dashboard");

// settings
r = await call("PUT", "/api/settings", {
  team: "Jenna\nAna\nBen\nCy\nDee",
  subfolders: "01 Brief\n02 Assets\n02 Assets/Logos",
  lists: [{ name: "Webflow", tasks: "Build\nLaunch" }, { name: "general", tasks: "Kickoff\nHandover" }, { name: "SEO", tasks: "Audit\nKeywords" }, { name: "GHL", tasks: "Pipeline" }],
});
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.deepEqual(r.data.settings.lists.map((l) => l.name), ["General", "Webflow", "SEO", "GHL"]);
assert.deepEqual(r.data.settings.subfolders, ["01 Brief", "02 Assets", "02 Assets/Logos"]);
assert.equal((await call("PUT", "/api/settings", { driveParent: "not a link!" })).status, 400);
r = await call("PUT", "/api/settings", {
  team: "Jenna\nAna\nBen\nCy\nDee", subfolders: "01 Brief", driveParent: "https://drive.google.com/drive/u/0/folders/0AbCdEfGhIjKlUk9PVA",
  lists: [{ name: "Webflow", tasks: "Build\nLaunch" }, { name: "general", tasks: "Kickoff\nHandover" }, { name: "SEO", tasks: "Audit\nKeywords" }, { name: "GHL", tasks: "Pipeline" }],
});
assert.equal(r.status, 200, JSON.stringify(r.data));

// validation
assert.equal((await call("POST", "/api/projects", { name: "" })).status, 400);
assert.equal((await call("POST", "/api/projects", { name: "X", briefUrl: "javascript:alert(1)" })).status, 400);

// create: tasks stored in Drive, NOTHING created in Trello, custom subfolders used
const cardsBefore = board.cards.length;
r = await call("POST", "/api/projects", {
  name: "Acme Bakery", client: "Acme", categories: ["Webflow", "SEO", "Nonsense"], team: ["Ana", "Ben"],
  owners: { General: "Ana", Webflow: "Ana", SEO: "Ben" }, createDrive: true, subfolders: "Brief\nPhotos/Raw",
  checklists: { SEO: ["Audit", "Keywords", "Report"] },
});
assert.equal(r.status, 201, JSON.stringify(r.data));
const proj = r.data;
assert.equal(board.cards.length, cardsBefore);
assert.equal(proj.driveFolderUrl, "https://drive.google.com/drive/folders/drive1");
assert.deepEqual(driveCalls.findLast((c) => c.action === "createFolder").subfolders, ["Brief", "Photos/Raw"]);
assert.equal(driveCalls.findLast((c) => c.action === "createFolder").parentId, "0AbCdEfGhIjKlUk9PVA");
// "Nonsense" is not in the library, so it becomes a custom (empty) list
assert.deepEqual(proj.categories.map((c) => [c.name, c.owner, c.total]), [["General", "Ana", 2], ["Webflow", "Ana", 2], ["SEO", "Ben", 3], ["Nonsense", "", 0]]);
assert.deepEqual(proj.tasks.filter((t) => t.category === "SEO").map((t) => t.name), ["Audit", "Keywords", "Report"]);
assert.ok(proj.tasks.every((t) => !t.done && !t.trello));
assert.equal((await call("POST", "/api/projects", { name: "acme bakery" })).status, 409);

// mark done / not done in the dashboard
const audit = proj.tasks.find((t) => t.name === "Audit");
r = await call("PATCH", `/api/projects/${proj.id}/tasks/${audit.id}`, { done: true });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.tasks.find((t) => t.id === audit.id).done, true);
assert.deepEqual([r.data.categories.find((c) => c.name === "SEO").done, r.data.percent], [1, 14]);
r = await call("PATCH", `/api/projects/${proj.id}/tasks/${audit.id}`, { done: false });
assert.equal(r.data.tasks.find((t) => t.id === audit.id).done, false);

// add to Trello: one card per task in Backlog, titled "Project - Category | Task"; never twice
const kickoff = proj.tasks.find((t) => t.name === "Kickoff");
r = await call("POST", `/api/projects/${proj.id}/trello`, { taskIds: [kickoff.id, audit.id] });
assert.equal(r.status, 200, JSON.stringify(r.data));
const newCards = board.cards.slice(cardsBefore);
assert.deepEqual(newCards.map((c) => [c.name, c.idList]), [["Acme Bakery - General | Kickoff", "list-backlog"], ["Acme Bakery - SEO | Audit", "list-backlog"]]);
assert.match(newCards[0].desc, /drive.google.com/);
const k2 = r.data.tasks.find((t) => t.id === kickoff.id);
assert.deepEqual([k2.trello.state, k2.trello.list], ["open", "Backlog"]);
await call("POST", `/api/projects/${proj.id}/trello`, { taskIds: [kickoff.id] });
assert.equal(board.cards.length, cardsBefore + 2);

// done syncs both ways for Trello tasks
r = await call("PATCH", `/api/projects/${proj.id}/tasks/${kickoff.id}`, { done: true });
assert.equal(newCards[0].dueComplete, true);
newCards[1].dueComplete = true; // completed in Trello
newCards[1].idList = "list-doing"; // and moved
r = await call("GET", "/api/dashboard");
let p = r.data.projects[0];
const a3 = p.tasks.find((t) => t.id === audit.id);
assert.deepEqual([a3.done, a3.trello.list], [true, "Doing"]);
newCards[1].closed = true; // archived in Trello
r = await call("GET", "/api/dashboard");
assert.equal(r.data.projects[0].tasks.find((t) => t.id === audit.id).trello.state, "missing");

// missing Backlog list gives a clear error and creates nothing
board.lists = board.lists.filter((l) => l.name !== "Backlog");
const launch = proj.tasks.find((t) => t.name === "Launch");
r = await call("POST", `/api/projects/${proj.id}/trello`, { taskIds: [launch.id] });
assert.equal(r.status, 400);
assert.match(r.data.error, /Backlog/);
board.lists.push({ id: "list-backlog", name: "Backlog" });
assert.equal((await call("POST", `/api/projects/${proj.id}/trello`, { taskIds: Array(21).fill(0).map((_, i) => `x${i}`) })).status, 200);

// add, rename, delete tasks; add to a new category
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", names: "Backlinks\nSchema" });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(r.data.categories.find((c) => c.name === "SEO").total, 5);
// add a task and send it straight to Trello
const before = board.cards.length;
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", name: "Fix 404s", trello: true });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(board.cards.length, before + 1);
assert.equal(board.cards.at(-1).name, "Acme Bakery - SEO | Fix 404s");
assert.equal(r.data.tasks.find((t) => t.name === "Fix 404s").trello.list, "Backlog");
// deleting a task deletes its Trello card for good
const fix = r.data.tasks.find((t) => t.name === "Fix 404s");
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${fix.id}`);
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.ok(!r.data.tasks.some((t) => t.id === fix.id));
assert.ok(!board.cards.some((c) => c.id === fix.trelloCardId), "card should be deleted in Trello");
assert.equal(board.cards.length, before);
// card already gone in Trello: the dashboard delete still works
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", name: "Gone card", trello: true });
const gone = r.data.tasks.find((t) => t.name === "Gone card");
board.cards = board.cards.filter((c) => c.id !== gone.trelloCardId);
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${gone.id}`);
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.ok(!r.data.tasks.some((t) => t.id === gone.id));
// archived card is deleted too
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", name: "Archived card", trello: true });
const arch = r.data.tasks.find((t) => t.name === "Archived card");
board.cards.find((c) => c.id === arch.trelloCardId).closed = true;
r = await call("GET", `/api/dashboard`);
assert.equal(r.data.projects.find((x) => x.id === proj.id).tasks.find((t) => t.id === arch.id).trello.state, "missing");
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${arch.id}`);
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.ok(!board.cards.some((c) => c.id === arch.trelloCardId));
// Trello error: task is kept
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", name: "Keep me", trello: true });
const keep = r.data.tasks.find((t) => t.name === "Keep me");
trelloDown = true;
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${keep.id}`);
trelloDown = false;
assert.equal(r.status, 502);
assert.match(r.data.error, /task was kept/);
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${keep.id}`);
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.ok(!board.cards.some((c) => c.id === keep.trelloCardId));
r = await call("POST", `/api/projects/${proj.id}/tasks`, { category: "Design", name: "Moodboard" });
assert.deepEqual(r.data.categories.map((c) => c.name), ["General", "Webflow", "SEO", "Nonsense", "Design"]);
const mood = r.data.tasks.find((t) => t.name === "Moodboard");
r = await call("PATCH", `/api/projects/${proj.id}/tasks/${mood.id}`, { name: "Moodboard v2" });
assert.equal(r.data.tasks.find((t) => t.id === mood.id).name, "Moodboard v2");
assert.equal((await call("PATCH", `/api/projects/${proj.id}/tasks/${mood.id}`, { name: " " })).status, 400);
r = await call("DELETE", `/api/projects/${proj.id}/tasks/${mood.id}`);
assert.ok(!r.data.tasks.some((t) => t.id === mood.id));
assert.equal((await call("POST", `/api/projects/${proj.id}/tasks`, { category: "SEO", names: "" })).status, 400);

// project details, owners, workload
r = await call("PATCH", `/api/projects/${proj.id}`, { team: ["Ana", "Cy"], owners: { SEO: "Cy" }, links: [{ label: "Figma", url: "https://figma.com/x" }, { label: "", url: "" }], status: "on hold" });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.tasks.length, 9);
r = await call("GET", "/api/dashboard");
p = r.data.projects[0];
assert.deepEqual(p.team, ["Ana", "Cy"]);
assert.equal(p.categories.find((c) => c.name === "SEO").owner, "Cy");
assert.deepEqual(p.links, [{ label: "Figma", url: "https://figma.com/x" }]);
const cy = r.data.workload.find((w) => w.name === "Cy");
assert.deepEqual([cy.activeProjects, cy.ownedLists, cy.openTasks], [1, 1, 4]);
assert.equal(r.data.workload.find((w) => w.name === "Ben").activeProjects, 0);

// Drive folder later with its own subfolders
r = await call("POST", "/api/projects", { name: "No Drive Co", categories: ["GHL"], createDrive: false });
assert.deepEqual(r.data.categories.map((c) => c.name), ["General", "GHL"]);
assert.equal(r.data.driveFolderUrl, "");
r = await call("POST", `/api/projects/${r.data.id}/drive`, { subfolders: "Only This" });
assert.equal(r.data.driveFolderUrl, "https://drive.google.com/drive/folders/drive1");
assert.deepEqual(driveCalls.findLast((c) => c.action === "createFolder").subfolders, ["Only This"]);

// custom lists on create, then save one to the library
r = await call("POST", "/api/projects", {
  name: "Custom Co", categories: ["SEO", "Launch Party", "launch party"], checklists: { "Launch Party": "Book venue\nSend invites" },
});
assert.equal(r.status, 400);
r = await call("POST", "/api/projects", {
  name: "Custom Co", categories: ["Launch Party", "SEO"], checklists: { "Launch Party": "Book venue\nSend invites" }, owners: { "Launch Party": "Ana" },
});
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.deepEqual(r.data.categories.map((c) => [c.name, c.owner]), [["General", ""], ["SEO", ""], ["Launch Party", "Ana"]]);
assert.deepEqual(r.data.tasks.filter((t) => t.category === "Launch Party").map((t) => t.name), ["Book venue", "Send invites"]);
r = await call("POST", "/api/library", { name: "Launch Party", tasks: "Book venue\nSend invites" });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.replaced, false);
assert.deepEqual(r.data.settings.lists.at(-1), { name: "Launch Party", tasks: ["Book venue", "Send invites"] });
r = await call("POST", "/api/library", { name: "launch party", tasks: ["Book venue", "Send invites", "Thank-you notes"] });
assert.equal(r.data.replaced, true);
r = await call("GET", "/api/dashboard");
assert.equal(r.data.settings.lists.filter((l) => l.name.toLowerCase() === "launch party").length, 1);
assert.equal(r.data.settings.lists.find((l) => l.name === "Launch Party").tasks.length, 3);
assert.equal((await call("POST", "/api/library", { name: " " })).status, 400);

// design types: settings round trip, new project with a type, add Design later with a type
{
  let d = await call("GET", "/api/dashboard");
  const lists = d.data.settings.lists.filter((l) => l.name !== "Design");
  lists.push({ name: "Design", types: [{ name: "Website", tasks: "Brief\nBuild" }, { name: "Web app", tasks: "Personas\nFlows\nHandoff" }, { name: "Mobile app", tasks: "Icon" }] });
  d = await call("PUT", "/api/settings", { ...d.data.settings, lists });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  const ds = d.data.settings.lists.find((l) => l.name === "Design");
  assert.deepEqual(ds.tasks, ["Brief", "Build"]);
  assert.deepEqual(ds.types[1], { name: "Web app", tasks: ["Personas", "Flows", "Handoff"] });
  const dup = await call("PUT", "/api/settings", { ...d.data.settings, lists: [{ name: "Design", types: [{ name: "A", tasks: "x" }, { name: "a", tasks: "y" }] }] });
  assert.equal(dup.status, 400);

  let c = await call("POST", "/api/projects", { name: "Typed App", categories: ["Design"], types: { Design: "Web app" } });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal(c.data.categories.find((x) => x.name === "Design").type, "Web app");
  assert.deepEqual(c.data.tasks.filter((t) => t.category === "Design").map((t) => t.name), ["Personas", "Flows", "Handoff"]);
  c = await call("POST", "/api/projects", { name: "Typed Site", categories: ["Design"] });
  assert.equal(c.data.categories.find((x) => x.name === "Design").type, "Website");
  c = await call("POST", "/api/projects", { name: "Later Design" });
  c = await call("POST", `/api/projects/${c.data.id}/tasks`, { category: "Design", type: "Mobile app", names: "Icon" });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal(c.data.categories.find((x) => x.name === "Design").type, "Mobile app");
  // save to library updates only that type
  const lib = await call("POST", "/api/library", { name: "Design", type: "Mobile app", tasks: "Icon\nSplash" });
  const nd = lib.data.settings.lists.find((l) => l.name === "Design");
  assert.deepEqual(nd.types.map((t) => t.tasks.length), [2, 3, 2]);
  // existing projects are not rewritten by a Settings change
  const before = (await call("GET", "/api/dashboard")).data.projects.find((x) => x.name === "Typed App").tasks.length;
  const l2 = nd.types.map((t) => (t.name === "Web app" ? { ...t, tasks: [...t.tasks, "QA"] } : t));
  await call("PUT", "/api/settings", { ...lib.data.settings, lists: [...lib.data.settings.lists.filter((l) => l.name !== "Design"), { name: "Design", types: l2 }] });
  const after = (await call("GET", "/api/dashboard")).data.projects.find((x) => x.name === "Typed App").tasks.length;
  assert.equal(after, before);
}

// bad ids
assert.equal((await call("PATCH", "/api/projects/zz", {})).status, 400);
assert.equal((await call("PATCH", "/api/projects/aaaaaaaa-0000", {})).status, 404);
assert.equal((await call("PATCH", `/api/projects/${proj.id}/tasks/nope`, { done: true })).status, 404);

console.log(`All API tests passed (${calls.length} fake API calls).`);
