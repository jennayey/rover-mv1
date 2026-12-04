// Core API for the project dashboard.
// Runs on any platform with Web standard fetch/Request/Response
// (Next.js on Netlify or Vercel, Node 18+ for tests).
//
// Where things live:
//   * Google Drive (through your Apps Script, DRIVE_SCRIPT_URL): one private
//     JSON file with the settings, projects and every project's task list.
//     The Apps Script also creates project folders.
//   * Trello: nothing is created until you click "Add to Trello" on a task.
//     Then one card goes into the board's "Backlog" list (TRELLO_LIST_NAME),
//     titled "<Project> - <Category> | <Task>".
//   * Done: tick a task in the dashboard. If the task is on Trello, ticking it
//     also marks the Trello card complete, and completing the card in Trello
//     shows the task as done here.

import { GENERAL, DEFAULT_TEAM, DEFAULT_SUBFOLDERS, DEFAULT_LISTS } from "../config/checklists.js";

const DEFAULT_TRELLO_LIST = "Backlog";
const MAX_TRELLO_PER_CALL = 20;
const MAX_TASK_CHARS = 20000;
const NEEDED_SCRIPT_VERSION = 3;

// ---------- helpers ----------

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireEnv(env, keys) {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new HttpError(500, `Server is missing settings: ${missing.join(", ")}`);
}

function safeEqual(a, b) {
  a = String(a || "");
  b = String(b || "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

const lines = (text) => String(text || "").split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
const asLines = (v, max = 300) => (Array.isArray(v) ? v.map((t) => cleanText(t, max)).filter(Boolean) : lines(v).map((t) => t.slice(0, max)));

function cleanUrl(u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) throw new HttpError(400, `Links must start with http:// or https:// (got "${u}")`);
  return u;
}

function cleanText(s, max = 200) {
  return String(s ?? "").trim().slice(0, max);
}

function cleanSubfolders(v) {
  return asLines(v, 200)
    .map((t) => t.split("/").map((part) => part.replace(/\\/g, "-").trim().slice(0, 80)).filter(Boolean).join("/"))
    .filter(Boolean);
}

// Accepts a Drive folder link (My Drive or shared drive) or a bare folder id.
function driveFolderId(v) {
  v = String(v || "").trim();
  if (!v) return "";
  const m = v.match(/\/folders\/([A-Za-z0-9_-]{10,})/) || v.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(v)) return v;
  throw new HttpError(400, "The Drive parent folder must be a Google Drive folder link or folder id.");
}

function cleanCategory(v) {
  return cleanText(v, 40).replace(/[|]/g, "-");
}

function newId() {
  return globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `id${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Trello ----------

async function trello(env, method, path, params = {}) {
  const url = new URL(`https://api.trello.com/1${path}`);
  url.searchParams.set("key", env.TRELLO_KEY);
  url.searchParams.set("token", env.TRELLO_TOKEN);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url.toString(), { method, headers: { accept: "application/json" } });
    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      const err = new HttpError(502, `Trello ${method} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
      err.trelloStatus = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }
  throw new HttpError(503, "Trello rate limit reached. Wait a few seconds and try again.");
}

// Open lists and open cards on the board, used to show where each sent task is now.
async function trelloSnapshot(env) {
  const [board, lists, cards] = await Promise.all([
    trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}`, { fields: "name,url" }),
    trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/lists`, { filter: "open", fields: "name" }),
    trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/cards`, { filter: "open", fields: "dueComplete,idList,shortUrl" }),
  ]);
  return { board, lists, cards: new Map(cards.map((c) => [c.id, c])) };
}

function trelloListName(env) {
  return cleanText(env.TRELLO_LIST_NAME, 100) || DEFAULT_TRELLO_LIST;
}

async function findBacklogList(env) {
  const want = trelloListName(env);
  const lists = await trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/lists`, { filter: "open", fields: "name" });
  const found = lists.find((l) => l.name.trim().toLowerCase() === want.toLowerCase());
  if (!found) throw new HttpError(400, `There is no open list called "${want}" on the Trello board. Add one, or set TRELLO_LIST_NAME.`);
  return found;
}

function cardTitle(project, task) {
  return `${project.name} - ${task.category} | ${task.name}`.slice(0, 500);
}

function cardDescription(project) {
  const out = [];
  if (project.client) out.push(`**Client:** ${project.client}`);
  if (project.driveFolderUrl) out.push(`**Drive folder:** ${project.driveFolderUrl}`);
  if (project.briefUrl) out.push(`**Project brief:** ${project.briefUrl}`);
  out.push("", "_Added from the project dashboard._");
  return out.join("\n");
}

// ---------- Google Drive storage (through the Apps Script web app) ----------

async function driveCall(env, action, payload = {}) {
  requireEnv(env, ["DRIVE_SCRIPT_URL", "DRIVE_SECRET"]);
  let res;
  try {
    res = await fetch(env.DRIVE_SCRIPT_URL, {
      method: "POST",
      redirect: "follow",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret: env.DRIVE_SECRET, action, ...payload }),
    });
  } catch (e) {
    throw new HttpError(502, `Could not reach the Google Apps Script: ${e.message}`);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(502, `The Google Apps Script did not answer correctly (${res.status}). Check DRIVE_SCRIPT_URL and that the web app is deployed with access "Anyone".`);
  }
  if (!data.ok) {
    const hint = data.error === "Unknown action" ? " Paste the latest apps-script/Code.gs into Apps Script and deploy a new version." : "";
    throw new HttpError(502, `Google Drive: ${data.error || "unknown error"}.${hint}`);
  }
  return data;
}

function copyList(l) {
  const types = (l.types || []).map((t) => ({ name: t.name, tasks: [...t.tasks] }));
  return types.length ? { name: l.name, tasks: [...types[0].tasks], types } : { name: l.name, tasks: [...(l.tasks || [])] };
}

// The first Design list was a [DRAFT] placeholder. If it was never edited, swap in the
// approved Design types. Only the library changes; existing projects are untouched.
function upgradeDesignDraft(settings) {
  const i = settings.lists.findIndex((l) => l.name.toLowerCase() === "design");
  const l = settings.lists[i];
  if (l && !l.types && l.tasks.length && l.tasks.every((t) => t.startsWith("[DRAFT]"))) {
    settings.lists[i] = copyList(DEFAULT_LISTS.find((d) => d.name === "Design"));
  }
  return settings;
}

function defaultSettings() {
  return {
    team: [...DEFAULT_TEAM],
    subfolders: [...DEFAULT_SUBFOLDERS],
    driveParent: "",
    lists: DEFAULT_LISTS.map(copyList),
  };
}

async function loadData(env) {
  const d = await driveCall(env, "getData");
  if ((d.version || 0) < NEEDED_SCRIPT_VERSION) {
    throw new HttpError(502, "Your Google Apps Script is out of date. Paste the latest apps-script/Code.gs into Apps Script and deploy a new version.");
  }
  const stored = d.data || {};
  const settings = stored.settings ? upgradeDesignDraft(validateSettings(stored.settings)) : defaultSettings();
  const projects = (Array.isArray(stored.projects) ? stored.projects : [])
    .map(normalizeProject)
    .filter((p) => p.id && p.name);
  return { settings, projects };
}

// ---------- settings ----------

function validateSettings(body) {
  const team = [...new Set(asLines(body.team, 80))];
  const subfolders = cleanSubfolders(body.subfolders);
  const driveParent = String(body.driveParent || "").trim().slice(0, 300);
  driveFolderId(driveParent); // validates
  const seen = new Set();
  const lists = [];
  for (const l of Array.isArray(body.lists) ? body.lists : []) {
    const name = cleanText(l && l.name, 40).replace(/[|]/g, "-");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) throw new HttpError(400, `The category "${name}" appears twice.`);
    seen.add(key);
    // Optional types (e.g. Design: Website, Web app, Mobile app), each with its own steps.
    const types = [];
    for (const t of Array.isArray(l.types) ? l.types : []) {
      const tn = cleanText(t && t.name, 40).replace(/[|]/g, "-");
      if (!tn) continue;
      if (types.some((x) => x.name.toLowerCase() === tn.toLowerCase())) throw new HttpError(400, `The type "${tn}" appears twice in ${name}.`);
      types.push({ name: tn, tasks: asLines(t.tasks) });
    }
    const tasks = types.length ? [...types[0].tasks] : asLines(l.tasks);
    const size = types.length ? types.flatMap((t) => t.tasks).join("\n").length : tasks.join("\n").length;
    if (size > MAX_TASK_CHARS) throw new HttpError(400, `The "${name}" checklist is too long.`);
    lists.push(types.length ? { name, tasks, types } : { name, tasks });
  }
  const general = lists.find((l) => l.name.toLowerCase() === GENERAL.toLowerCase()) || { name: GENERAL, tasks: [] };
  general.name = GENERAL;
  return { team, subfolders, driveParent, lists: [general, ...lists.filter((l) => l !== general)] };
}

// ---------- projects and tasks ----------

function normalizeTask(t = {}) {
  return {
    id: cleanText(t.id, 64),
    category: cleanText(t.category, 40),
    name: cleanText(t.name, 300),
    done: Boolean(t.done),
    trelloCardId: t.trelloCardId || "",
    trelloUrl: t.trelloUrl || "",
  };
}

function normalizeProject(m = {}) {
  return {
    id: cleanText(m.id, 64),
    name: cleanText(m.name, 100),
    client: cleanText(m.client),
    categories: Array.isArray(m.categories)
      ? m.categories.map((c) => ({ name: cleanText(c.name, 40), owner: cleanText(c.owner, 80), type: cleanText(c.type, 40) })).filter((c) => c.name)
      : [],
    tasks: Array.isArray(m.tasks) ? m.tasks.map(normalizeTask).filter((t) => t.id && t.name) : [],
    team: Array.isArray(m.team) ? m.team.map((t) => cleanText(t, 80)).filter(Boolean) : [],
    links: Array.isArray(m.links)
      ? m.links.filter((l) => l && l.url).map((l) => ({ label: cleanText(l.label, 60) || "Link", url: String(l.url) }))
      : [],
    driveFolderUrl: m.driveFolderUrl || "",
    driveFolderId: m.driveFolderId || "",
    briefUrl: m.briefUrl || "",
    notes: cleanText(m.notes, 2000),
    status: ["active", "on hold", "done"].includes(m.status) ? m.status : "active",
    createdAt: m.createdAt || new Date().toISOString(),
  };
}

function makeTasks(category, names) {
  return asLines(names).map((name) => ({ id: newId(), category, name, done: false, trelloCardId: "", trelloUrl: "" }));
}

// Adds Trello status and progress to each project, and builds the workload table.
function buildView(projects, snapshot, team) {
  const listNames = new Map((snapshot?.lists || []).map((l) => [l.id, l.name]));
  const view = projects.map((p) => {
    const tasks = p.tasks.map((t) => {
      const card = t.trelloCardId ? snapshot?.cards.get(t.trelloCardId) : null;
      return {
        ...t,
        // Done if ticked here, or completed in Trello.
        done: t.done || Boolean(card && card.dueComplete),
        trello: t.trelloCardId
          ? card
            ? { state: "open", list: listNames.get(card.idList) || "", url: card.shortUrl || t.trelloUrl }
            : { state: snapshot ? "missing" : "unknown", list: "", url: t.trelloUrl }
          : null,
      };
    });
    const names = [...p.categories.map((c) => c.name)];
    for (const t of tasks) if (!names.includes(t.category)) names.push(t.category);
    const categories = names.map((name) => {
      const ct = tasks.filter((t) => t.category === name);
      const done = ct.filter((t) => t.done).length;
      return {
        name,
        owner: p.categories.find((c) => c.name === name)?.owner || "",
        type: p.categories.find((c) => c.name === name)?.type || "",
        total: ct.length,
        done,
        percent: ct.length ? Math.round((done / ct.length) * 100) : 0,
      };
    });
    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    return { ...p, tasks, categories, total, done, percent: total ? Math.round((done / total) * 100) : 0 };
  });

  const names = new Set(team);
  for (const p of view) {
    p.team.forEach((n) => names.add(n));
    p.categories.forEach((c) => c.owner && names.add(c.owner));
  }
  const active = view.filter((p) => p.status !== "done");
  const workload = [...names].map((name) => {
    const onProjects = active.filter((p) => p.team.includes(name) || p.categories.some((c) => c.owner === name));
    const owned = active.flatMap((p) => p.categories.filter((c) => c.owner === name));
    return {
      name,
      activeProjects: onProjects.length,
      projectNames: onProjects.map((p) => p.name),
      ownedLists: owned.length,
      openTasks: owned.reduce((a, c) => a + (c.total - c.done), 0),
    };
  });
  workload.sort((a, b) => b.activeProjects - a.activeProjects || a.name.localeCompare(b.name));
  return { projects: view, workload };
}

// Cards completed in Trello are saved as done here, so the task stays done
// even after the card is archived in Trello.
async function saveTrelloCompletions(env, projects, snapshot) {
  if (!snapshot) return;
  for (const p of projects) {
    const updates = p.tasks
      .filter((t) => !t.done && t.trelloCardId && snapshot.cards.get(t.trelloCardId)?.dueComplete)
      .map((t) => ({ taskId: t.id, fields: { done: true } }));
    if (!updates.length) continue;
    await driveCall(env, "updateTasks", { id: p.id, updates });
    for (const u of updates) p.tasks.find((t) => t.id === u.taskId).done = true;
  }
}

async function viewOne(env, project) {
  project = normalizeProject(project);
  let snapshot = null;
  if (project.tasks.some((t) => t.trelloCardId)) snapshot = await trelloSnapshot(env).catch(() => null);
  await saveTrelloCompletions(env, [project], snapshot);
  return buildView([project], snapshot, []).projects[0];
}

// ---------- routes ----------

async function routeDashboard(env) {
  const [{ settings, projects }, snapshot] = await Promise.all([loadData(env), trelloSnapshot(env)]);
  await saveTrelloCompletions(env, projects, snapshot);
  return json({
    settings,
    board: { name: snapshot.board.name, url: snapshot.board.url, list: trelloListName(env) },
    ...buildView(projects, snapshot, settings.team),
  });
}

async function routeSaveSettings(env, body) {
  const settings = validateSettings(body);
  await driveCall(env, "saveSettings", { settings });
  return json({ settings });
}

async function routeCreate(env, body) {
  const name = cleanText(body.name, 100).replace(/[|]/g, "-");
  if (!name) throw new HttpError(400, "Project name is required.");
  const owners = body.owners && typeof body.owners === "object" ? body.owners : {};
  const briefUrl = cleanUrl(body.briefUrl);
  const links = (Array.isArray(body.links) ? body.links : [])
    .filter((l) => l && String(l.url || "").trim())
    .map((l) => ({ label: cleanText(l.label, 60) || "Link", url: cleanUrl(l.url) }));

  const { settings, projects } = await loadData(env);
  if (projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `A project named "${name}" already exists.`);
  }
  // Library categories keep their Settings order; custom ones follow in the order given.
  const known = settings.lists.map((l) => l.name);
  const picked = [];
  for (const raw of Array.isArray(body.categories) ? body.categories : []) {
    const c = cleanCategory(raw);
    if (!c || c.toLowerCase() === GENERAL.toLowerCase()) continue;
    if (picked.some((x) => x.toLowerCase() === c.toLowerCase())) throw new HttpError(400, `The list "${c}" appears twice.`);
    picked.push(c);
  }
  const categoryNames = [GENERAL, ...known.filter((n) => picked.includes(n)), ...picked.filter((c) => !known.includes(c))];
  const custom = body.checklists && typeof body.checklists === "object" ? body.checklists : {};
  const typeOf = Object.fromEntries(categoryNames.map((c) => [c, pickType(settings, c, body.types && body.types[c])]));
  const tasks = categoryNames.flatMap((c) =>
    makeTasks(c, custom[c] !== undefined ? custom[c] : typeOf[c]?.tasks || settings.lists.find((l) => l.name === c)?.tasks || [])
  );

  let drive = { id: "", url: "" };
  if (body.createDrive) {
    const subfolders = body.subfolders !== undefined ? cleanSubfolders(body.subfolders) : settings.subfolders;
    drive = await driveCall(env, "createFolder", { name, subfolders, parentId: driveFolderId(settings.driveParent) });
  }

  const project = normalizeProject({
    id: newId(),
    name,
    client: body.client,
    categories: categoryNames.map((c) => ({ name: c, owner: owners[c], type: typeOf[c]?.name || "" })),
    tasks,
    team: body.team,
    links,
    driveFolderUrl: drive.url,
    driveFolderId: drive.id,
    briefUrl,
    notes: body.notes,
  });
  await driveCall(env, "createProject", { project });
  return json(await viewOne(env, project), 201);
}

// For a library list with types, the chosen type (or the first one). Null otherwise.
function pickType(settings, category, wanted) {
  const list = settings.lists.find((l) => l.name.toLowerCase() === String(category).toLowerCase());
  if (!list || !list.types || !list.types.length) return null;
  const w = cleanText(wanted, 40).toLowerCase();
  return list.types.find((t) => t.name.toLowerCase() === w) || list.types[0];
}

async function getProject(env, id) {
  if (!/^[A-Za-z0-9-]{6,64}$/.test(id)) throw new HttpError(400, "Bad project id.");
  const data = await loadData(env);
  const project = data.projects.find((p) => p.id === id);
  if (!project) throw new HttpError(404, "Project not found.");
  return { ...data, project };
}

async function routeUpdate(env, id, body) {
  const { project } = await getProject(env, id);
  const fields = {};
  if ("client" in body) fields.client = cleanText(body.client);
  if ("team" in body) fields.team = normalizeProject({ team: body.team }).team;
  if ("notes" in body) fields.notes = cleanText(body.notes, 2000);
  if ("status" in body) fields.status = normalizeProject({ status: body.status }).status;
  if ("briefUrl" in body) fields.briefUrl = cleanUrl(body.briefUrl);
  if ("driveFolderUrl" in body) fields.driveFolderUrl = cleanUrl(body.driveFolderUrl);
  if ("links" in body) {
    fields.links = (Array.isArray(body.links) ? body.links : [])
      .filter((l) => l && String(l.url || "").trim())
      .map((l) => ({ label: cleanText(l.label, 60) || "Link", url: cleanUrl(l.url) }));
  }
  if (body.owners && typeof body.owners === "object") {
    fields.categories = project.categories.map((c) => (c.name in body.owners ? { ...c, owner: cleanText(body.owners[c.name], 80) } : c));
  }
  const r = await driveCall(env, "updateProject", { id, fields });
  return json(await viewOne(env, r.project));
}

async function routeDrive(env, id, body) {
  const { project, settings } = await getProject(env, id);
  if (project.driveFolderUrl) return json(await viewOne(env, project));
  const subfolders = body.subfolders !== undefined ? cleanSubfolders(body.subfolders) : settings.subfolders;
  const drive = await driveCall(env, "createFolder", { name: project.name, subfolders, parentId: driveFolderId(settings.driveParent) });
  const r = await driveCall(env, "updateProject", { id, fields: { driveFolderUrl: drive.url, driveFolderId: drive.id } });
  return json(await viewOne(env, r.project));
}

// Saves a list (name + steps) to the Settings library so new projects can use it.
// A library list with the same name gets its steps replaced.
async function routeSaveToLibrary(env, body) {
  const name = cleanCategory(body.name);
  if (!name) throw new HttpError(400, "Give the list a name.");
  const tasks = asLines(body.tasks);
  const { settings } = await loadData(env);
  const lists = settings.lists.map((l) => ({ ...l }));
  const existing = lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
  const type = cleanText(body.type, 40);
  if (existing && existing.types && existing.types.length) {
    // A list with types: update only the type this project uses (or add it).
    const types = existing.types.map((t) => ({ ...t }));
    const t = types.find((x) => x.name.toLowerCase() === (type || types[0].name).toLowerCase());
    if (t) t.tasks = tasks; else types.push({ name: type, tasks });
    existing.types = types;
  } else if (existing) existing.tasks = tasks;
  else lists.push({ name, tasks });
  const next = validateSettings({ ...settings, lists });
  await driveCall(env, "saveSettings", { settings: next });
  return json({ settings: next, replaced: Boolean(existing) });
}

async function routeAddTasks(env, id, body) {
  const { project, settings } = await getProject(env, id);
  const category = cleanCategory(body.category);
  if (!category) throw new HttpError(400, "Pick a category.");
  const tasks = makeTasks(category, body.names ?? body.name);
  if (!tasks.length) throw new HttpError(400, "Type a task first.");
  if (!project.categories.some((c) => c.name === category)) {
    const type = body.type ? pickType(settings, category, body.type)?.name || "" : "";
    await driveCall(env, "updateProject", { id, fields: { categories: [...project.categories, { name: category, owner: "", type }] } });
  }
  const r = await driveCall(env, "addTasks", { id, tasks });
  if (body.trello) {
    await sendTasks(env, normalizeProject(r.project), tasks);
    const fresh = await getProject(env, id);
    return json(await viewOne(env, fresh.project), 201);
  }
  return json(await viewOne(env, r.project), 201);
}

async function routeUpdateTask(env, id, taskId, body) {
  const { project } = await getProject(env, id);
  const task = project.tasks.find((t) => t.id === taskId);
  if (!task) throw new HttpError(404, "Task not found.");
  const fields = {};
  if ("name" in body) {
    fields.name = cleanText(body.name, 300);
    if (!fields.name) throw new HttpError(400, "Task name can't be empty.");
  }
  if ("done" in body) {
    fields.done = Boolean(body.done);
    // Keep the Trello card in step with the dashboard.
    if (task.trelloCardId) {
      await trello(env, "PUT", `/cards/${task.trelloCardId}`, { dueComplete: fields.done }).catch(() => null);
    }
  }
  const r = await driveCall(env, "updateTasks", { id, updates: [{ taskId, fields }] });
  return json(await viewOne(env, r.project));
}

async function routeDeleteTask(env, id, taskId) {
  const { project } = await getProject(env, id);
  const task = project.tasks.find((t) => t.id === taskId);
  // Deleting a task also deletes its Trello card for good. A card that is already
  // gone from Trello is fine; any other Trello error stops here so the task is kept
  // and the delete can be tried again.
  if (task?.trelloCardId) {
    try {
      await trello(env, "DELETE", `/cards/${task.trelloCardId}`);
    } catch (e) {
      if (e.trelloStatus !== 404) throw new HttpError(502, `Couldn't delete the Trello card, so the task was kept. ${e.message}`);
    }
  }
  const r = await driveCall(env, "deleteTask", { id, taskId });
  return json(await viewOne(env, r.project));
}

async function routeSendToTrello(env, id, body) {
  const { project } = await getProject(env, id);
  const wanted = new Set(Array.isArray(body.taskIds) ? body.taskIds : []);
  const tasks = project.tasks.filter((t) => wanted.has(t.id) && !t.trelloCardId);
  if (tasks.length > MAX_TRELLO_PER_CALL) throw new HttpError(400, `Send at most ${MAX_TRELLO_PER_CALL} tasks at a time.`);
  if (!tasks.length) return json(await viewOne(env, project));

  await sendTasks(env, project, tasks);
  const fresh = await getProject(env, id);
  return json(await viewOne(env, fresh.project));
}

// Creates one Backlog card per task and remembers the card on the task.
async function sendTasks(env, project, tasks) {
  const list = await findBacklogList(env);
  const desc = cardDescription(project);
  const updates = [];
  try {
    for (const t of tasks) {
      const card = await trello(env, "POST", "/cards", { idList: list.id, name: cardTitle(project, t), desc, pos: "bottom", dueComplete: t.done || undefined });
      updates.push({ taskId: t.id, fields: { trelloCardId: card.id, trelloUrl: card.shortUrl || card.url || "" } });
    }
  } finally {
    // Save whatever was created, even if a later card failed, so nothing is sent twice.
    if (updates.length) await driveCall(env, "updateTasks", { id: project.id, updates });
  }
}

export async function handle(request, env) {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    if (!path.startsWith("/api")) return json({ error: "Not found" }, 404);

    requireEnv(env, ["PASSCODE"]);
    if (!safeEqual(request.headers.get("x-passcode"), env.PASSCODE)) {
      return json({ error: "Wrong passcode." }, 401);
    }
    if (path === "/api/check") return json({ ok: true });

    requireEnv(env, ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID", "DRIVE_SCRIPT_URL", "DRIVE_SECRET"]);
    const method = request.method.toUpperCase();
    const body = ["POST", "PUT", "PATCH"].includes(method) ? await request.json().catch(() => ({})) : {};

    if (path === "/api/dashboard" && method === "GET") return await routeDashboard(env);
    if (path === "/api/settings" && method === "PUT") return await routeSaveSettings(env, body);
    if (path === "/api/projects" && method === "POST") return await routeCreate(env, body);
    if (path === "/api/library" && method === "POST") return await routeSaveToLibrary(env, body);

    let m = path.match(/^\/api\/projects\/([^/]+)$/);
    if (m && method === "PATCH") return await routeUpdate(env, m[1], body);
    m = path.match(/^\/api\/projects\/([^/]+)\/drive$/);
    if (m && method === "POST") return await routeDrive(env, m[1], body);
    m = path.match(/^\/api\/projects\/([^/]+)\/tasks$/);
    if (m && method === "POST") return await routeAddTasks(env, m[1], body);
    m = path.match(/^\/api\/projects\/([^/]+)\/trello$/);
    if (m && method === "POST") return await routeSendToTrello(env, m[1], body);
    m = path.match(/^\/api\/projects\/([^/]+)\/tasks\/([^/]+)$/);
    if (m && method === "PATCH") return await routeUpdateTask(env, m[1], m[2], body);
    if (m && method === "DELETE") return await routeDeleteTask(env, m[1], m[2]);

    return json({ error: "Not found" }, 404);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    return json({ error: err.message || "Something went wrong." }, status);
  }
}

// Exported for tests.
export const _internal = { validateSettings, normalizeProject, buildView, defaultSettings, cardTitle };
