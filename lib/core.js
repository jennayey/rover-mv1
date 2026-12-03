// Core API for the project dashboard.
// Runs on any platform with Web standard fetch/Request/Response
// (Next.js on Netlify or Vercel, Node 18+ for tests).
//
// Data lives in Trello, so no database is needed:
//   * One shared board (TRELLO_BOARD_ID).
//   * Per project: a "<Project> | General" list, plus one list per category
//     picked (for example "<Project> | Webflow", "<Project> | SEO").
//   * "Dashboard: Projects" list: one card per project. The card description
//     stores the project's details as JSON (client, team, owners, links, list ids).
//   * "Dashboard: Settings" list: plain-text cards for the team, Drive
//     subfolders and each list category's checklist ("List: Webflow" etc).
//     Edited from the Settings page, readable in Trello too.
//   * A task is "done" when its card is marked complete in Trello
//     or carries the board's "Done" label.

import { GENERAL, DEFAULT_TEAM, DEFAULT_SUBFOLDERS, DEFAULT_LISTS } from "../config/checklists.js";

const META_LIST_NAME = "Dashboard: Projects";
const SETTINGS_LIST_NAME = "Dashboard: Settings";
const TEAM_CARD = "Team";
const SUBFOLDERS_CARD = "Drive subfolders";
const LIST_CARD_PREFIX = "List: ";
const MAX_DESC = 16000;
const DONE_LABEL_NAME = "Done";
const DATA_FENCE = "dashboard-data";
const MAX_CARDS_PER_CALL = 25;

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
const isDashboardList = (name) => name === META_LIST_NAME || name === SETTINGS_LIST_NAME;

function cleanUrl(u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) throw new HttpError(400, `Links must start with http:// or https:// (got "${u}")`);
  return u;
}

function cleanText(s, max = 200) {
  return String(s || "").trim().slice(0, max);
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
    if (!res.ok) throw new HttpError(502, `Trello ${method} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  throw new HttpError(503, "Trello rate limit reached. Wait a few seconds and try again.");
}

// Trello accepts the short board id from the URL (e.g. "NbSI1IHO") for reads,
// but creating lists and labels needs the full 24-character id. Look it up once.
const fullBoardIds = new Map();
async function boardId(env) {
  const raw = String(env.TRELLO_BOARD_ID).trim();
  if (/^[a-f0-9]{24}$/i.test(raw)) return raw;
  if (!fullBoardIds.has(raw)) {
    const board = await trello(env, "GET", `/boards/${raw}`, { fields: "id" });
    fullBoardIds.set(raw, board.id);
  }
  return fullBoardIds.get(raw);
}

async function getOpenLists(env) {
  return trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/lists`, {
    filter: "open",
    cards: "open",
    card_fields: "name,dueComplete,idLabels,desc,pos",
    fields: "name,closed,pos",
  });
}

async function ensureMetaList(env, lists) {
  const found = lists.find((l) => l.name === META_LIST_NAME);
  if (found) return found;
  return trello(env, "POST", "/lists", { name: META_LIST_NAME, idBoard: await boardId(env), pos: "top" });
}

async function getDoneLabelId(env, create = false) {
  const labels = await trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/labels`, { fields: "name,color", limit: 1000 });
  const found = labels.find((l) => (l.name || "").toLowerCase() === DONE_LABEL_NAME.toLowerCase());
  if (found) return found.id;
  if (!create) return null;
  const made = await trello(env, "POST", "/labels", { name: DONE_LABEL_NAME, color: "green", idBoard: await boardId(env) });
  return made.id;
}

// ---------- settings (stored on the board) ----------

function readSettings(settingsList) {
  const cards = settingsList ? settingsList.cards || [] : [];
  const byName = (n) => cards.find((c) => c.name === n);
  const categories = cards
    .filter((c) => c.name.startsWith(LIST_CARD_PREFIX))
    .map((c) => ({ name: c.name.slice(LIST_CARD_PREFIX.length).trim(), tasks: lines(c.desc) }))
    .filter((c) => c.name);
  // General is always present and always first.
  const general = categories.find((c) => c.name === GENERAL) || { name: GENERAL, tasks: [] };
  return {
    team: lines(byName(TEAM_CARD)?.desc),
    subfolders: lines(byName(SUBFOLDERS_CARD)?.desc),
    lists: [general, ...categories.filter((c) => c.name !== GENERAL)],
  };
}

function settingsCards(settings) {
  return [
    { name: TEAM_CARD, desc: settings.team.join("\n") },
    { name: SUBFOLDERS_CARD, desc: settings.subfolders.join("\n") },
    ...settings.lists.map((l) => ({ name: LIST_CARD_PREFIX + l.name, desc: l.tasks.join("\n") })),
  ];
}

async function writeSettings(env, settingsList, settings) {
  const existing = settingsList.cards || [];
  const wanted = settingsCards(settings);
  for (let i = 0; i < wanted.length; i++) {
    const w = wanted[i];
    const pos = (i + 1) * 1024;
    const found = existing.find((c) => c.name === w.name);
    if (found) {
      if (found.desc !== w.desc || found.pos !== pos) await trello(env, "PUT", `/cards/${found.id}`, { desc: w.desc, pos });
    } else {
      await trello(env, "POST", "/cards", { idList: settingsList.id, name: w.name, desc: w.desc, pos });
    }
  }
  // Archive list categories that were removed (archived cards can be restored in Trello).
  for (const c of existing) {
    if (c.name.startsWith(LIST_CARD_PREFIX) && !wanted.some((w) => w.name === c.name)) {
      await trello(env, "PUT", `/cards/${c.id}`, { closed: true });
    }
  }
}

// Returns { lists, settings }. Creates the Settings list with defaults on first run.
async function loadBoard(env) {
  let lists = await getOpenLists(env);
  let settingsList = lists.find((l) => l.name === SETTINGS_LIST_NAME);
  if (!settingsList) {
    settingsList = await trello(env, "POST", "/lists", { name: SETTINGS_LIST_NAME, idBoard: await boardId(env), pos: "top" });
    settingsList.cards = [];
    await writeSettings(env, settingsList, { team: DEFAULT_TEAM, subfolders: DEFAULT_SUBFOLDERS, lists: DEFAULT_LISTS });
    lists = await getOpenLists(env);
    settingsList = lists.find((l) => l.name === SETTINGS_LIST_NAME);
  }
  return { lists, settings: readSettings(settingsList), settingsList };
}

function validateSettings(body) {
  const asLines = (v) => (Array.isArray(v) ? v.map((t) => cleanText(t, 300)).filter(Boolean) : lines(v));
  const team = [...new Set(asLines(body.team).map((t) => t.slice(0, 80)))];
  const subfolders = asLines(body.subfolders).map((t) => t.replace(/[\\/]/g, "-").slice(0, 80));
  const seen = new Set();
  const lists = [];
  for (const l of Array.isArray(body.lists) ? body.lists : []) {
    const name = cleanText(l && l.name, 40).replace(/\|/g, "-");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) throw new HttpError(400, `The list "${name}" appears twice.`);
    seen.add(key);
    const tasks = asLines(l.tasks);
    if (tasks.join("\n").length > MAX_DESC) throw new HttpError(400, `The "${name}" checklist is too long for one Trello card. Split it into two lists.`);
    lists.push({ name, tasks });
  }
  if (!lists.some((l) => l.name === GENERAL)) lists.unshift({ name: GENERAL, tasks: [] });
  if (team.join("\n").length > MAX_DESC) throw new HttpError(400, "Team list is too long.");
  return { team, subfolders, lists: [lists.find((l) => l.name === GENERAL), ...lists.filter((l) => l.name !== GENERAL)] };
}

// ---------- project card format ----------

function renderDesc(meta) {
  const lines = [];
  if (meta.client) lines.push(`**Client:** ${meta.client}`);
  lines.push(`**Services:** ${meta.services.map((s) => s.name).join(", ") || "None"}`);
  if (meta.team.length) lines.push(`**Team:** ${meta.team.join(", ")}`);
  for (const s of meta.services) if (s.owner) lines.push(`**${s.name} owner:** ${s.owner}`);
  if (meta.driveFolderUrl) lines.push(`**Drive folder:** ${meta.driveFolderUrl}`);
  if (meta.briefUrl) lines.push(`**Project brief:** ${meta.briefUrl}`);
  for (const l of meta.links) lines.push(`**${l.label}:** ${l.url}`);
  if (meta.notes) lines.push(`**Notes:** ${meta.notes}`);
  lines.push(`**Status:** ${meta.status}`);
  lines.push("");
  lines.push("_Managed by the project dashboard. Please edit project details in the dashboard, not here._");
  lines.push("");
  lines.push("```" + DATA_FENCE);
  lines.push(JSON.stringify(meta));
  lines.push("```");
  return lines.join("\n");
}

function parseDesc(desc) {
  const m = String(desc || "").match(new RegExp("```" + DATA_FENCE + "\\s*([\\s\\S]*?)```"));
  if (!m) return null;
  try {
    return normalizeMeta(JSON.parse(m[1]));
  } catch {
    return null;
  }
}

function normalizeMeta(m = {}) {
  return {
    v: 1,
    client: cleanText(m.client),
    services: Array.isArray(m.services)
      ? m.services.map((s) => ({ name: cleanText(s.name, 50), listId: s.listId || null, owner: cleanText(s.owner, 80) }))
      : [],
    team: Array.isArray(m.team) ? m.team.map((t) => cleanText(t, 80)).filter(Boolean) : [],
    links: Array.isArray(m.links)
      ? m.links.filter((l) => l && l.url).map((l) => ({ label: cleanText(l.label, 60) || "Link", url: String(l.url) }))
      : [],
    driveFolderUrl: m.driveFolderUrl || "",
    driveFolderId: m.driveFolderId || "",
    briefUrl: m.briefUrl || "",
    notes: cleanText(m.notes, 1000),
    status: ["active", "on hold", "done"].includes(m.status) ? m.status : "active",
    createdAt: m.createdAt || new Date().toISOString(),
  };
}

// ---------- Google Drive (via Apps Script web app) ----------

async function createDriveFolder(env, name, subfolders = []) {
  requireEnv(env, ["DRIVE_SCRIPT_URL", "DRIVE_SECRET"]);
  const res = await fetch(env.DRIVE_SCRIPT_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "content-type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret: env.DRIVE_SECRET, action: "createFolder", name, subfolders }),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(502, `Drive script did not return JSON (${res.status}). Check the Apps Script deployment URL and access setting.`);
  }
  if (!data.ok) throw new HttpError(502, `Drive folder failed: ${data.error || "unknown error"}`);
  return { id: data.id, url: data.url };
}

// ---------- read model ----------

function buildProjects(lists, doneLabelId, team) {
  const byId = new Map(lists.map((l) => [l.id, l]));
  const metaList = lists.find((l) => l.name === META_LIST_NAME);
  const projects = [];
  for (const card of metaList ? metaList.cards : []) {
    const meta = parseDesc(card.desc);
    if (!meta) continue;
    const services = meta.services.map((s) => {
      const list = s.listId ? byId.get(s.listId) : null;
      const cards = list ? list.cards : [];
      const done = cards.filter((c) => c.dueComplete || (doneLabelId && (c.idLabels || []).includes(doneLabelId))).length;
      return {
        ...s,
        listName: list ? list.name : null,
        missing: !list,
        total: cards.length,
        done,
        percent: cards.length ? Math.round((done / cards.length) * 100) : 0,
      };
    });
    const total = services.reduce((a, s) => a + s.total, 0);
    const done = services.reduce((a, s) => a + s.done, 0);
    projects.push({
      id: card.id,
      name: card.name,
      ...meta,
      services,
      total,
      done,
      percent: total ? Math.round((done / total) * 100) : 0,
    });
  }

  // Workload: everyone in the static team list, plus anyone assigned who is not in it.
  const names = new Set(team);
  for (const p of projects) {
    p.team.forEach((n) => names.add(n));
    p.services.forEach((s) => s.owner && names.add(s.owner));
  }
  const workload = [...names].map((name) => {
    const active = projects.filter((p) => p.status !== "done");
    const onProjects = active.filter((p) => p.team.includes(name) || p.services.some((s) => s.owner === name));
    const owned = active.flatMap((p) => p.services.filter((s) => s.owner === name).map((s) => ({ project: p.name, ...s })));
    return {
      name,
      activeProjects: onProjects.length,
      projectNames: onProjects.map((p) => p.name),
      ownedLists: owned.length,
      openTasks: owned.reduce((a, s) => a + (s.total - s.done), 0),
    };
  });
  workload.sort((a, b) => b.activeProjects - a.activeProjects || a.name.localeCompare(b.name));

  return { projects, workload };
}

// ---------- routes ----------

// One call for everything the dashboard shows: settings, projects, workload.
async function routeDashboard(env) {
  const [{ lists, settings }, doneLabelId, board] = await Promise.all([
    loadBoard(env),
    getDoneLabelId(env),
    trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}`, { fields: "name,url" }),
  ]);
  return json({
    settings,
    board: { name: board.name, url: board.url },
    driveEnabled: Boolean(env.DRIVE_SCRIPT_URL && env.DRIVE_SECRET),
    ...buildProjects(lists, doneLabelId, settings.team),
  });
}

async function routeSaveSettings(env, body) {
  const settings = validateSettings(body);
  const { settingsList } = await loadBoard(env);
  await writeSettings(env, settingsList, settings);
  return json({ settings });
}

async function routeCreate(env, body) {
  const name = cleanText(body.name, 100);
  if (!name) throw new HttpError(400, "Project name is required.");
  const { lists, settings } = await loadBoard(env);
  const known = settings.lists.map((l) => l.name);
  const picked = (Array.isArray(body.services) ? body.services : []).filter((s) => known.includes(s) && s !== GENERAL);
  const services = [GENERAL, ...known.filter((n) => picked.includes(n))];
  const owners = body.owners && typeof body.owners === "object" ? body.owners : {};
  // Validate everything before touching Drive or Trello.
  const briefUrl = cleanUrl(body.briefUrl);
  const links = (Array.isArray(body.links) ? body.links : [])
    .filter((l) => l && String(l.url || "").trim())
    .map((l) => ({ label: l.label, url: cleanUrl(l.url) }));

  const metaList = await ensureMetaList(env, lists);
  if ((metaList.cards || []).some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `A project named "${name}" already exists.`);
  }
  await getDoneLabelId(env, true);

  // Drive folder first, so a Drive failure does not leave half a project in Trello.
  let drive = { id: "", url: "" };
  if (body.createDrive) drive = await createDriveFolder(env, name, settings.subfolders);

  const createdServices = [];
  for (const s of services) {
    const list = await trello(env, "POST", "/lists", { name: `${name} | ${s}`, idBoard: await boardId(env), pos: "bottom" });
    createdServices.push({ name: s, listId: list.id, owner: cleanText(owners[s], 80) });
  }

  const meta = normalizeMeta({
    client: body.client,
    services: createdServices,
    team: body.team,
    links,
    driveFolderUrl: drive.url,
    driveFolderId: drive.id,
    briefUrl,
    notes: body.notes,
  });
  const card = await trello(env, "POST", "/cards", {
    idList: metaList.id,
    name,
    desc: renderDesc(meta),
    pos: "bottom",
  });

  // The browser creates the task cards in small batches (see /api/cards),
  // which keeps each server call short and inside platform limits.
  const custom = body.checklists && typeof body.checklists === "object" ? body.checklists : {};
  const tasks = createdServices.flatMap((s) => {
    const items = Array.isArray(custom[s.name]) ? custom[s.name] : settings.lists.find((l) => l.name === s.name)?.tasks || [];
    return items.map((t) => cleanText(t, 300)).filter(Boolean).map((t) => ({ listId: s.listId, name: t }));
  });

  return json({ id: card.id, name, ...meta, tasks }, 201);
}

async function routeCards(env, body) {
  const cards = Array.isArray(body.cards) ? body.cards : [];
  if (cards.length > MAX_CARDS_PER_CALL) throw new HttpError(400, `Send at most ${MAX_CARDS_PER_CALL} cards per call.`);
  // Only allow cards in lists that belong to this board.
  const lists = await trello(env, "GET", `/boards/${env.TRELLO_BOARD_ID}/lists`, { filter: "open", fields: "name" });
  const allowed = new Set(lists.filter((l) => !isDashboardList(l.name)).map((l) => l.id));
  let created = 0;
  for (const c of cards) {
    if (!allowed.has(c.listId)) throw new HttpError(400, "Unknown list.");
    const name = cleanText(c.name, 300);
    if (!name) continue;
    await trello(env, "POST", "/cards", { idList: c.listId, name, pos: "bottom" });
    created++;
  }
  return json({ created });
}

async function loadProjectCard(env, id) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, "Bad project id.");
  const card = await trello(env, "GET", `/cards/${id}`, { fields: "name,desc,idBoard,idList" });
  const meta = parseDesc(card.desc);
  if (!meta) throw new HttpError(404, "That card is not a dashboard project.");
  return { card, meta };
}

async function routeUpdate(env, id, body) {
  const { card, meta } = await loadProjectCard(env, id);
  if ("client" in body) meta.client = cleanText(body.client);
  if ("team" in body) meta.team = normalizeMeta({ team: body.team }).team;
  if ("notes" in body) meta.notes = cleanText(body.notes, 1000);
  if ("status" in body) meta.status = normalizeMeta({ status: body.status }).status;
  if ("briefUrl" in body) meta.briefUrl = cleanUrl(body.briefUrl);
  if ("driveFolderUrl" in body) meta.driveFolderUrl = cleanUrl(body.driveFolderUrl);
  if ("links" in body) {
    meta.links = (Array.isArray(body.links) ? body.links : [])
      .filter((l) => l && String(l.url || "").trim())
      .map((l) => ({ label: cleanText(l.label, 60) || "Link", url: cleanUrl(l.url) }));
  }
  if (body.owners && typeof body.owners === "object") {
    for (const s of meta.services) if (s.name in body.owners) s.owner = cleanText(body.owners[s.name], 80);
  }
  await trello(env, "PUT", `/cards/${card.id}`, { desc: renderDesc(meta) });
  return json({ id: card.id, name: card.name, ...meta });
}

async function routeDrive(env, id) {
  const { card, meta } = await loadProjectCard(env, id);
  if (meta.driveFolderUrl) return json({ id: card.id, ...meta });
  const { settings } = await loadBoard(env);
  const drive = await createDriveFolder(env, card.name, settings.subfolders);
  meta.driveFolderUrl = drive.url;
  meta.driveFolderId = drive.id;
  await trello(env, "PUT", `/cards/${card.id}`, { desc: renderDesc(meta) });
  return json({ id: card.id, name: card.name, ...meta });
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

    requireEnv(env, ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID"]);
    const method = request.method.toUpperCase();
    const body = ["POST", "PUT", "PATCH"].includes(method) ? await request.json().catch(() => ({})) : {};

    if (path === "/api/dashboard" && method === "GET") return await routeDashboard(env);
    if (path === "/api/settings" && method === "PUT") return await routeSaveSettings(env, body);
    if (path === "/api/projects" && method === "POST") return await routeCreate(env, body);
    if (path === "/api/cards" && method === "POST") return await routeCards(env, body);

    let m = path.match(/^\/api\/projects\/([^/]+)$/);
    if (m && method === "PATCH") return await routeUpdate(env, m[1], body);
    m = path.match(/^\/api\/projects\/([^/]+)\/drive$/);
    if (m && method === "POST") return await routeDrive(env, m[1]);

    return json({ error: "Not found" }, 404);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    return json({ error: err.message || "Something went wrong." }, status);
  }
}

// Exported for tests.
export const _internal = { renderDesc, parseDesc, normalizeMeta, buildProjects, readSettings, validateSettings, META_LIST_NAME, SETTINGS_LIST_NAME };
