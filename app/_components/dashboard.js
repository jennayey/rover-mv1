"use client";

import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useParams, useRouter } from "next/navigation";

const PASS_KEY = "dashboard-passcode";
const TRELLO_BATCH = 20;

function readPass() {
  try { return localStorage.getItem(PASS_KEY) || ""; } catch { return ""; }
}
function savePass(v) {
  try { v ? localStorage.setItem(PASS_KEY, v) : localStorage.removeItem(PASS_KEY); } catch {}
}

async function api(path, { method = "GET", body, pass } = {}) {
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json", "x-passcode": pass ?? readPass() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Flattens the server's settings into what the screens use.
function toConfig(d) {
  const lists = d.settings.lists;
  return {
    board: d.board,
    settings: d.settings,
    team: d.settings.team,
    general: lists[0]?.name || "General",
    categories: lists.slice(1).map((l) => l.name),
    checklists: Object.fromEntries(lists.map((l) => [l.name, l.tasks])),
    // Lists with types (e.g. Design: Website, Web app, Mobile app).
    types: Object.fromEntries(lists.filter((l) => l.types?.length).map((l) => [l.name, l.types])),
  };
}

// Steps for a list, or for one of its types when it has them.
function stepsFor(config, list, type) {
  const types = config.types[list];
  if (types) return toText((types.find((t) => t.name === type) || types[0]).tasks);
  return toText(config.checklists[list]);
}

function TypePicker({ config, list, value, onChange }) {
  const types = config.types[list];
  if (!types) return null;
  return (
    <label className="field"><span>{list} type (loads that type's steps)</span>
      <select value={value || types[0].name} onChange={(e) => onChange(e.target.value)} aria-label={`${list} type`}>
        {types.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.tasks.length} steps)</option>)}
      </select>
    </label>
  );
}

const toText = (a) => (a || []).join("\n");
const countLines = (t) => String(t || "").split("\n").filter((x) => x.trim()).length;

// ---------- small pieces ----------

function Bar({ percent }) {
  return (
    <div className={`bar ${percent === 100 ? "complete" : ""}`} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

function Chips({ options, value, onChange }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="chips">
      {options.map((o) => (
        <span key={o} className={`chip ${value.includes(o) ? "on" : ""}`} onClick={() => toggle(o)} role="checkbox" aria-checked={value.includes(o)} tabIndex={0}
          onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), toggle(o))}>
          {o}
        </span>
      ))}
      {!options.length && <span className="muted small">None set up yet.</span>}
    </div>
  );
}

function StatusPill({ status }) {
  const cls = status === "done" ? "done" : status === "on hold" ? "hold" : "";
  return <span className={`pill ${cls}`}>{status}</span>;
}

function LinksEditor({ links, onChange }) {
  const set = (i, k, v) => onChange(links.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div>
      {links.map((l, i) => (
        <div className="row" key={i} style={{ marginBottom: 6 }}>
          <input type="text" placeholder="Label (e.g. Figma, Staging site)" value={l.label} onChange={(e) => set(i, "label", e.target.value)} style={{ flex: "1 1 140px" }} />
          <input type="url" placeholder="https://" value={l.url} onChange={(e) => set(i, "url", e.target.value)} style={{ flex: "2 1 220px" }} />
          <button type="button" className="btn small" onClick={() => onChange(links.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => onChange([...links, { label: "", url: "" }])}>Add link</button>
    </div>
  );
}

// ---------- passcode gate ----------

function Gate({ onOk }) {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api("/api/check", { pass });
      savePass(pass);
      onOk();
    } catch (e2) {
      setErr(e2.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="wrap">
      <form className="panel gate" onSubmit={submit}>
        <h1 style={{ fontSize: 20, marginTop: 0 }}>Project Dashboard</h1>
        {err && <div className="error">{err}</div>}
        <label className="field"><span>Team passcode</span>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
        </label>
        <button className="btn primary" disabled={busy || !pass}>{busy ? "Checking..." : "Enter"}</button>
      </form>
    </div>
  );
}

// ---------- project card (grid) ----------

function ProjectCard({ p, onOpen, general }) {
  const services = p.categories.filter((c) => c.name !== general);
  return (
    <button type="button" className="panel card clickable" onClick={onOpen} aria-label={`Open ${p.name}`}>
      <div className="spread">
        <h3>{p.name}</h3>
        {p.status !== "active" && <StatusPill status={p.status} />}
      </div>
      <div className="muted small">{p.client || "No client set"}</div>
      <div className="badges">
        {services.length ? services.map((c) => <span key={c.name} className="pill">{c.name}</span>) : <span className="muted small">General only</span>}
      </div>
    </button>
  );
}

// ---------- project view ----------

function TaskRow({ task, busy, onToggle, onTrello, onDelete, onRename }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(task.name);
  const save = () => { setEditing(false); if (name.trim() && name.trim() !== task.name) onRename(name.trim()); else setName(task.name); };
  return (
    <li className={`task ${task.done ? "is-done" : ""}`}>
      <input type="checkbox" checked={task.done} disabled={busy} onChange={(e) => onToggle(e.target.checked)} aria-label={`Mark "${task.name}" ${task.done ? "not done" : "done"}`} />
      {editing ? (
        <input type="text" className="task-edit" value={name} autoFocus onChange={(e) => setName(e.target.value)} onBlur={save}
          onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setName(task.name); setEditing(false); } }} />
      ) : (
        <span className="task-name" onDoubleClick={() => setEditing(true)} title="Double-click to rename">{task.name}</span>
      )}
      <span className="task-actions">
        {task.trello ? (
          task.trello.state === "open" ? (
            <a className="small" href={task.trello.url} target="_blank" rel="noreferrer">In Trello{task.trello.list ? `: ${task.trello.list}` : ""}</a>
          ) : (
            <a className="small muted" href={task.trello.url || undefined} target="_blank" rel="noreferrer">{task.trello.state === "missing" ? "Archived in Trello" : "In Trello"}</a>
          )
        ) : (
          <button type="button" className="btn small" disabled={busy} onClick={onTrello}>Add to Trello</button>
        )}
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => setEditing(true)} aria-label={`Rename "${task.name}"`}>Edit</button>
        <button type="button" className="btn small ghost" disabled={busy} onClick={onDelete} aria-label={`Delete "${task.name}"`}>Delete</button>
      </span>
    </li>
  );
}

const SYNC_KEY = "dashboard-add-to-trello";
function readSync() {
  try { return localStorage.getItem(SYNC_KEY) !== "no"; } catch { return true; }
}

function AddTask({ onAdd, disabled }) {
  const [v, setV] = useState("");
  const [sync, setSync] = useState(true);
  useEffect(() => { setSync(readSync()); }, []);
  const toggleSync = (on) => { setSync(on); try { localStorage.setItem(SYNC_KEY, on ? "yes" : "no"); } catch {} };
  const submit = (e) => { e.preventDefault(); if (v.trim()) { onAdd(v.trim(), sync); setV(""); } };
  return (
    <form className="row add-task" onSubmit={submit}>
      <input type="text" placeholder="Add a task" value={v} onChange={(e) => setV(e.target.value)} style={{ flex: "1 1 200px" }} />
      <label className="row small" style={{ gap: 4 }}>
        <input type="checkbox" checked={sync} onChange={(e) => toggleSync(e.target.checked)} /> Also add to Trello
      </label>
      <button className="btn small primary" disabled={disabled || !v.trim()}>{disabled ? "Adding..." : "Add task"}</button>
    </form>
  );
}

function ProjectView({ project: p, config, onBack, onChange, onLibrary }) {
  const [busy, setBusy] = useState({}); // taskId or key -> true
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(false);
  const [subfolders, setSubfolders] = useState(toText(config.settings.subfolders));

  const run = async (key, fn) => {
    setBusy((b) => ({ ...b, [key]: true })); setErr("");
    try { onChange(await fn()); } catch (e) { setErr(e.message); } finally { setBusy((b) => { const n = { ...b }; delete n[key]; return n; }); }
  };
  const base = `/api/projects/${p.id}`;
  const toggle = (t, done) => run(t.id, () => api(`${base}/tasks/${t.id}`, { method: "PATCH", body: { done } }));
  const rename = (t, name) => run(t.id, () => api(`${base}/tasks/${t.id}`, { method: "PATCH", body: { name } }));
  const remove = (t) => run(t.id, () => api(`${base}/tasks/${t.id}`, { method: "DELETE" }));
  const addTask = (category, name, trello) => run(`add-${category}`, () => api(`${base}/tasks`, { method: "POST", body: { category, name, trello } }));
  const sendToTrello = (key, ids) => run(key, async () => {
    let last = p;
    for (let i = 0; i < ids.length; i += TRELLO_BATCH) {
      last = await api(`${base}/trello`, { method: "POST", body: { taskIds: ids.slice(i, i + TRELLO_BATCH) } });
    }
    return last;
  });
  const makeDrive = () => run("drive", () => api(`${base}/drive`, { method: "POST", body: { subfolders } }));

  const unusedCats = config.categories.filter((c) => !p.categories.some((x) => x.name === c));
  const [info, setInfo] = useState("");
  const saveToLibrary = (c, tasks) => run(`lib-${c.name}`, async () => {
    const r = await api("/api/library", { method: "POST", body: { name: c.name, type: c.type, tasks: tasks.map((t) => t.name) } });
    setInfo(r.replaced ? `Updated "${c.name}${c.type ? ` (${c.type})` : ""}" in the library with these ${tasks.length} tasks.` : `Saved "${c.name}" to the library. It can now be picked for new projects.`);
    onLibrary();
    return p;
  });

  return (
    <div>
      <div className="toolbar"><button className="btn" onClick={onBack}>Back to projects</button></div>
      {err && <div className="error">{err}</div>}
      {info && <div className="panel ok" style={{ marginBottom: 14 }}>{info}</div>}

      <div className="panel" style={{ marginBottom: 14 }}>
        <div className="spread">
          <h2 style={{ margin: 0, fontSize: 20 }}>{p.name}</h2>
          <div className="row">
            <Link href={`/projects/${p.id}/brief`} className="btn small">Create project brief</Link>
            <StatusPill status={p.status} />
          </div>
        </div>
        <div className="svc">
          <div className="spread small"><strong>Overall</strong><span>{p.done}/{p.total} tasks, {p.percent}%</span></div>
          <Bar percent={p.percent} />
        </div>
        <dl className="details">
          <dt>Client</dt><dd>{p.client || <span className="muted">Not set</span>}</dd>
          <dt>Team</dt><dd>{p.team.length ? p.team.join(", ") : <span className="muted">No one assigned</span>}</dd>
          {p.categories.map((c) => (
            <Fragment key={c.name}>
              <dt>{c.name === config.general ? "Project lead" : `${c.name} owner`}</dt>
              <dd>{c.owner || <span className="muted">Unassigned</span>}</dd>
            </Fragment>
          ))}
          <dt>Links</dt>
          <dd className="links" style={{ marginTop: 0 }}>
            {p.driveFolderUrl ? <a href={p.driveFolderUrl} target="_blank" rel="noreferrer">Drive folder</a> : <span className="muted">No Drive folder yet</span>}
            {p.briefUrl ? <a href={p.briefUrl} target="_blank" rel="noreferrer">Project brief</a> : <span className="muted">No brief yet</span>}
            {config.board?.url && <a href={config.board.url} target="_blank" rel="noreferrer">Trello board</a>}
            {p.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}
          </dd>
          {p.notes && (<><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.notes}</dd></>)}
        </dl>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setEditing((v) => !v)}>{editing ? "Close project settings" : "Edit project settings"}</button>
        {editing && <EditProject p={p} config={config} onSaved={(x) => { setEditing(false); onChange(x); }} />}

        {!p.driveFolderUrl && (
          <div className="panel inset" style={{ marginTop: 14 }}>
            <strong>Create the Google Drive folder</strong>
            <label className="field" style={{ marginTop: 8 }}><span>Subfolders inside "{p.name}" (one per line, use / for a folder inside a folder)</span>
              <textarea style={{ minHeight: 100 }} value={subfolders} onChange={(e) => setSubfolders(e.target.value)} />
            </label>
            <button className="btn primary" onClick={makeDrive} disabled={busy.drive}>{busy.drive ? "Creating..." : "Create Drive folder"}</button>
          </div>
        )}
      </div>

      {p.categories.map((c) => {
        const tasks = p.tasks.filter((t) => t.category === c.name);
        const notSent = tasks.filter((t) => !t.trello);
        const key = `trello-${c.name}`;
        return (
          <section className="panel category" key={c.name}>
            <div className="spread">
              <h3 style={{ margin: 0 }}>{c.name}{c.type ? `: ${c.type}` : ""} {c.owner && <span className="muted small">({c.owner})</span>}</h3>
              <span className="small">{c.done}/{c.total}, {c.percent}%</span>
            </div>
            <div style={{ margin: "8px 0 10px" }}><Bar percent={c.percent} /></div>
            <div className="row" style={{ marginBottom: 8 }}>
              {notSent.length > 1 && (
                <button className="btn small" disabled={busy[key]} onClick={() => sendToTrello(key, notSent.map((t) => t.id))}>
                  {busy[key] ? "Adding..." : `Add all ${notSent.length} to Trello`}
                </button>
              )}
              {c.name !== config.general && tasks.length > 0 && (
                <button className="btn small ghost" disabled={busy[`lib-${c.name}`]} onClick={() => saveToLibrary(c, tasks)}
                  title={config.checklists[c.name] ? "Replace the library version of this list with these tasks" : "Make this list available for future projects"}>
                  {busy[`lib-${c.name}`] ? "Saving..." : config.checklists[c.name] ? "Update library list" : "Save to library"}
                </button>
              )}
            </div>
            <ul className="tasks">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} busy={busy[t.id] || busy[key]}
                  onToggle={(d) => toggle(t, d)} onRename={(n) => rename(t, n)} onDelete={() => remove(t)}
                  onTrello={() => sendToTrello(t.id, [t.id])} />
              ))}
              {!tasks.length && <li className="muted small">No tasks yet.</li>}
            </ul>
            <AddTask disabled={busy[`add-${c.name}`]} onAdd={(name, trello) => addTask(c.name, name, trello)} />
          </section>
        );
      })}

      <AddList config={config} unused={unusedCats} busy={busy.list}
        onAdd={(body, save) => run("list", async () => {
          // Add the tasks first, then send them to Trello in small batches.
          let r = await api(`${base}/tasks`, { method: "POST", body: { ...body, trello: false } });
          if (body.trello) {
            const before = new Set(p.tasks.map((t) => t.id));
            const ids = r.tasks.filter((t) => !before.has(t.id)).map((t) => t.id);
            for (let i = 0; i < ids.length; i += TRELLO_BATCH) {
              r = await api(`${base}/trello`, { method: "POST", body: { taskIds: ids.slice(i, i + TRELLO_BATCH) } });
            }
          }
          if (save) {
            await api("/api/library", { method: "POST", body: { name: body.category, tasks: body.names } });
            setInfo(`Added "${body.category}" and saved it to the library.`);
            onLibrary();
          }
          return r;
        })} />
      <p className="muted small">Tick a task to mark it done. "Add to Trello" puts it in the {config.board?.list || "Backlog"} list as "{p.name} - Category | Task". Ticking a task that's on Trello also completes the card.</p>
    </div>
  );
}

// Adds a list to an existing project: a library list (steps prefilled, editable) or a brand new custom one.
const CUSTOM = "__custom__";
function AddList({ config, unused, busy, onAdd }) {
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [steps, setSteps] = useState("");
  const [type, setType] = useState("");
  const [save, setSave] = useState(true);
  const [trello, setTrello] = useState(true);
  useEffect(() => { setTrello(readSync()); }, []);
  const choose = (v) => {
    const t = config.types[v]?.[0]?.name || "";
    setPick(v); setName(""); setType(t); setSteps(v && v !== CUSTOM ? stepsFor(config, v, t) : "");
  };
  const chooseType = (t) => { setType(t); setSteps(stepsFor(config, pick, t)); };
  const isCustom = pick === CUSTOM;
  const category = isCustom ? name.trim() : pick;
  const submit = (e) => {
    e.preventDefault();
    if (!category || !countLines(steps)) return;
    onAdd({ category, names: steps, trello, type: isCustom ? "" : type }, isCustom && save);
    setPick(""); setName(""); setSteps(""); setType("");
  };
  return (
    <form className="panel" onSubmit={submit} style={{ marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>Add a list to this project</h3>
      <label className="field"><span>List</span>
        <select value={pick} onChange={(e) => choose(e.target.value)}>
          <option value="">Pick a list</option>
          {unused.length > 0 && <optgroup label="From the library">{unused.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>}
          <option value={CUSTOM}>New custom list...</option>
        </select>
      </label>
      {pick && (
        <>
          {isCustom && (
            <label className="field"><span>List name</span>
              <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Launch, Content, Maintenance" />
            </label>
          )}
          {!isCustom && <TypePicker config={config} list={pick} value={type} onChange={chooseType} />}
          <label className="field"><span>Steps (one task per line{isCustom ? "" : ", edit for this project"})</span>
            <textarea value={steps} onChange={(e) => setSteps(e.target.value)} />
          </label>
          <div className="row" style={{ marginBottom: 12 }}>
            {isCustom && (
              <label className="row small"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save to library for future projects</label>
            )}
            <label className="row small"><input type="checkbox" checked={trello} onChange={(e) => setTrello(e.target.checked)} /> Also add these tasks to Trello</label>
          </div>
          <button className="btn primary" disabled={busy || !category || !countLines(steps)}>{busy ? "Adding..." : `Add list (${countLines(steps)} tasks)`}</button>
        </>
      )}
    </form>
  );
}

function EditProject({ p, config, onSaved }) {
  const teamOptions = useMemo(() => [...new Set([...config.team, ...p.team])], [config.team, p.team]);
  const [f, setF] = useState({
    client: p.client, status: p.status, team: p.team, notes: p.notes,
    briefUrl: p.briefUrl, driveFolderUrl: p.driveFolderUrl,
    owners: Object.fromEntries(p.categories.map((c) => [c.name, c.owner || ""])),
    links: p.links.length ? p.links : [],
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true); setErr("");
    try {
      onSaved(await api(`/api/projects/${p.id}`, { method: "PATCH", body: { ...f, links: f.links.filter((l) => l.url.trim()) } }));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div>
      <hr className="sep" />
      {err && <div className="error">{err}</div>}
      <label className="field"><span>Client</span><input type="text" value={f.client} onChange={(e) => set("client", e.target.value)} /></label>
      <label className="field"><span>Status</span>
        <select value={f.status} onChange={(e) => set("status", e.target.value)}>
          <option value="active">active</option><option value="on hold">on hold</option><option value="done">done</option>
        </select>
      </label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Team</span><Chips options={teamOptions} value={f.team} onChange={(v) => set("team", v)} /></div>
      {p.categories.map((c) => (
        <label className="field" key={c.name}><span>{c.name === config.general ? "Project lead (General)" : `${c.name} owner`}</span>
          <select value={f.owners[c.name]} onChange={(e) => set("owners", { ...f.owners, [c.name]: e.target.value })}>
            <option value="">Unassigned</option>
            {teamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      ))}
      <label className="field"><span>Project brief (Google Doc link)</span><input type="url" value={f.briefUrl} onChange={(e) => set("briefUrl", e.target.value)} placeholder="https://docs.google.com/..." /></label>
      <label className="field"><span>Drive folder link</span><input type="url" value={f.driveFolderUrl} onChange={(e) => set("driveFolderUrl", e.target.value)} placeholder="https://drive.google.com/..." /></label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Other links (logins doc, Figma, staging, GHL sub-account...)</span><LinksEditor links={f.links} onChange={(v) => set("links", v)} /></div>
      <label className="field"><span>Notes</span><textarea style={{ minHeight: 70 }} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save project settings"}</button>
    </div>
  );
}

// ---------- new project ----------

function NewProject({ config, onCreated }) {
  const [f, setF] = useState({ name: "", client: "", categories: [], team: [], owners: {}, briefUrl: "", createDrive: true, links: [] });
  // Custom lists made just for this project: { key, name, tasks, save }
  const [custom, setCustom] = useState([]);
  const setCustomField = (key, k, v) => setCustom((cs) => cs.map((c) => (c.key === key ? { ...c, [k]: v } : c)));
  const [lists, setLists] = useState({ [config.general]: toText(config.checklists[config.general]) });
  const [types, setTypes] = useState({}); // list -> chosen type, for lists that have types
  const chooseType = (c, t) => { setTypes({ ...types, [c]: t }); setLists({ ...lists, [c]: stepsFor(config, c, t) }); };
  const [subfolders, setSubfolders] = useState(toText(config.settings.subfolders));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const shown = [config.general, ...config.categories.filter((c) => f.categories.includes(c))];

  const setCategories = (v) => {
    set("categories", v);
    setLists((cur) => {
      const next = { ...cur };
      for (const c of v) if (next[c] === undefined) next[c] = stepsFor(config, c, types[c]);
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const customs = custom.map((c) => ({ ...c, name: c.name.trim() })).filter((c) => c.name);
      const checklists = Object.fromEntries(shown.map((c) => [c, lists[c] || ""]));
      const owners = { ...f.owners };
      for (const c of customs) { checklists[c.name] = c.tasks; owners[c.name] = c.owner || ""; }
      const created = await api("/api/projects", {
        method: "POST",
        body: { ...f, owners, types, categories: [...f.categories, ...customs.map((c) => c.name)], links: f.links.filter((l) => l.url.trim()), checklists, subfolders },
      });
      // Save the custom lists that were ticked for reuse.
      for (const c of customs.filter((x) => x.save)) {
        await api("/api/library", { method: "POST", body: { name: c.name, tasks: c.tasks } });
      }
      onCreated(created, customs.some((x) => x.save));
    } catch (e2) {
      setErr(e2.message);
    } finally { setBusy(false); }
  };

  return (
    <form className="panel" onSubmit={submit} style={{ maxWidth: 760 }}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>New project</h2>
      {err && <div className="error">{err}</div>}
      <label className="field"><span>Project name (used for the Drive folder and Trello card titles)</span>
        <input type="text" value={f.name} onChange={(e) => set("name", e.target.value)} required maxLength={100} />
      </label>
      <label className="field"><span>Client</span><input type="text" value={f.client} onChange={(e) => set("client", e.target.value)} /></label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Task categories (General is always added)</span><Chips options={config.categories} value={f.categories} onChange={setCategories} /></div>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Team on this project</span><Chips options={config.team} value={f.team} onChange={(v) => set("team", v)} /></div>

      {shown.map((c) => (
        <div key={c} className="panel inset" style={{ marginBottom: 12 }}>
          <div className="spread"><strong>{c}</strong><span className="muted small">{countLines(lists[c])} tasks</span></div>
          <label className="field" style={{ marginTop: 8 }}><span>{c === config.general ? "Project lead" : "Owner"}</span>
            <select value={f.owners[c] || ""} onChange={(e) => set("owners", { ...f.owners, [c]: e.target.value })}>
              <option value="">Unassigned</option>
              {config.team.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <TypePicker config={config} list={c} value={types[c]} onChange={(t) => chooseType(c, t)} />
          <label className="field" style={{ marginBottom: 0 }}><span>To-do list (one task per line, edit for this project)</span>
            <textarea value={lists[c] || ""} onChange={(e) => setLists({ ...lists, [c]: e.target.value })} />
          </label>
        </div>
      ))}

      {custom.map((c) => (
        <div key={c.key} className="panel inset" style={{ marginBottom: 12 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <input type="text" placeholder="List name, e.g. Launch, Content, Maintenance" value={c.name} maxLength={40}
              onChange={(e) => setCustomField(c.key, "name", e.target.value)} style={{ flex: "1 1 200px" }} aria-label="Custom list name" />
            <span className="muted small">{countLines(c.tasks)} tasks</span>
            <button type="button" className="btn small" onClick={() => setCustom((cs) => cs.filter((x) => x.key !== c.key))}>Remove</button>
          </div>
          <label className="field"><span>Owner</span>
            <select value={c.owner || ""} onChange={(e) => setCustomField(c.key, "owner", e.target.value)}>
              <option value="">Unassigned</option>
              {config.team.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="field"><span>Steps (one task per line)</span>
            <textarea value={c.tasks} onChange={(e) => setCustomField(c.key, "tasks", e.target.value)} aria-label="Custom list steps" />
          </label>
          <label className="row small">
            <input type="checkbox" checked={c.save} onChange={(e) => setCustomField(c.key, "save", e.target.checked)} />
            Save to library, so it can be picked for future projects
          </label>
        </div>
      ))}
      <button type="button" className="btn" style={{ marginBottom: 14 }}
        onClick={() => setCustom((cs) => [...cs, { key: `${Date.now()}-${cs.length}`, name: "", tasks: "", owner: "", save: true }])}>
        Add a custom list
      </button>

      <label className="field"><span>Project brief (Google Doc link, optional, can add later)</span>
        <input type="url" value={f.briefUrl} onChange={(e) => set("briefUrl", e.target.value)} placeholder="https://docs.google.com/..." />
      </label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Other links (optional)</span><LinksEditor links={f.links} onChange={(v) => set("links", v)} /></div>

      <div className="panel inset" style={{ marginBottom: 14 }}>
        <label className="row">
          <input type="checkbox" checked={f.createDrive} onChange={(e) => set("createDrive", e.target.checked)} />
          <strong>Create a Google Drive folder named after the project</strong>
        </label>
        {f.createDrive && (
          <label className="field" style={{ marginTop: 10, marginBottom: 0 }}>
            <span>Subfolders inside it (one per line, use / for a folder inside a folder, e.g. 02 Assets/Logos)</span>
            <textarea style={{ minHeight: 100 }} value={subfolders} onChange={(e) => setSubfolders(e.target.value)} />
          </label>
        )}
      </div>
      <div className="row">
        <button className="btn primary" disabled={busy || !f.name.trim()}>{busy ? "Creating..." : f.createDrive ? "Create project and Drive folder" : "Create project"}</button>
        <span className="muted small">Nothing is added to Trello until you click "Add to Trello" on a task.</span>
      </div>
    </form>
  );
}

// ---------- settings ----------

function Settings({ config, onSaved }) {
  const [team, setTeam] = useState(toText(config.settings.team));
  const [subfolders, setSubfolders] = useState(toText(config.settings.subfolders));
  const [driveParent, setDriveParent] = useState(config.settings.driveParent || "");
  const [lists, setLists] = useState(config.settings.lists.map((l) => ({
    name: l.name, tasks: toText(l.tasks),
    ...(l.types?.length ? { types: l.types.map((t) => ({ name: t.name, tasks: toText(t.tasks) })) } : {}),
  })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const update = (i, k, v) => setLists(lists.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const updateType = (i, ti, k, v) => update(i, "types", lists[i].types.map((t, j) => (j === ti ? { ...t, [k]: v } : t)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 1 || j >= lists.length) return;
    const next = [...lists];
    [next[i], next[j]] = [next[j], next[i]];
    setLists(next);
  };
  // Nothing is saved until "Save settings", so no confirm step is needed.
  const remove = (i) => setLists(lists.filter((_, j) => j !== i));

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api("/api/settings", { method: "PUT", body: { team, subfolders, driveParent, lists } });
      // Steps that are new in a list that already existed. Existing projects are never
      // changed here; the team picks which projects (if any) get these as extra tasks.
      const low = (x) => x.trim().toLowerCase();
      // One entry per list, or per type for lists that have types.
      const parts = (ls) => ls.flatMap((l) => (l.types?.length ? l.types.map((t) => ({ list: l.name, type: t.name, tasks: t.tasks })) : [{ list: l.name, type: "", tasks: l.tasks }]));
      const keyOf = (x) => `${low(x.list)}|${low(x.type)}`;
      const before = new Map(parts(config.settings.lists).map((x) => [keyOf(x), new Set(x.tasks.map(low))]));
      const added = parts(r.settings.lists)
        .filter((x) => before.has(keyOf(x)))
        .map((x) => ({ list: x.list, type: x.type, steps: x.tasks.filter((t) => !before.get(keyOf(x)).has(low(t))) }))
        .filter((a) => a.steps.length);
      onSaved(added);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 820 }}>
      {err && <div className="error">{err}</div>}
      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Team</h2>
        <label className="field" style={{ marginBottom: 0 }}><span>One name per line. Used for assigning people and the Workload page.</span>
          <textarea style={{ minHeight: 120 }} value={team} onChange={(e) => setTeam(e.target.value)} />
        </label>
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Task categories and checklists</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          Each line is one task. These are the starting to-do lists for new projects, including lists saved to the library from a project.
          General is added to every project. Editing a list here never changes existing projects or their ticks. If you add steps
          to a list, after saving you can pick which existing projects get them as extra tasks, or skip. Design has types (Website, Web app, Mobile app): the type is picked when Design is added to a project.
        </p>
        {lists.map((l, i) => (
          <div key={i} className="panel inset" style={{ marginBottom: 12 }}>
            <div className="row" style={{ marginBottom: 8 }}>
              {i === 0 ? (
                <strong style={{ flex: 1 }}>{l.name} <span className="muted small">(every project)</span></strong>
              ) : (
                <input type="text" value={l.name} onChange={(e) => update(i, "name", e.target.value)} style={{ flex: "1 1 160px" }} aria-label="Category name" maxLength={40} />
              )}
              <span className="muted small">{l.types ? `${l.types.length} types` : `${countLines(l.tasks)} tasks`}</span>
              {i > 0 && (
                <>
                  <button type="button" className="btn small" onClick={() => move(i, -1)} disabled={i === 1}>Up</button>
                  <button type="button" className="btn small" onClick={() => move(i, 1)} disabled={i === lists.length - 1}>Down</button>
                  <button type="button" className="btn small" onClick={() => remove(i)}>Remove</button>
                </>
              )}
            </div>
            {l.types ? (
              <>
                {l.types.map((t, ti) => (
                  <div key={ti} style={{ marginBottom: 10 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <input type="text" value={t.name} maxLength={40} onChange={(e) => updateType(i, ti, "name", e.target.value)} style={{ flex: "1 1 160px" }} aria-label={`${l.name} type name`} />
                      <span className="muted small">{countLines(t.tasks)} tasks</span>
                      <button type="button" className="btn small" disabled={l.types.length < 2}
                        onClick={() => update(i, "types", l.types.filter((_, j) => j !== ti))}>Remove type</button>
                    </div>
                    <textarea value={t.tasks} onChange={(e) => updateType(i, ti, "tasks", e.target.value)} aria-label={`${l.name} ${t.name} tasks`} />
                  </div>
                ))}
                <button type="button" className="btn small" onClick={() => update(i, "types", [...l.types, { name: "", tasks: "" }])}>Add a type</button>
              </>
            ) : (
              <textarea value={l.tasks} onChange={(e) => update(i, "tasks", e.target.value)} aria-label={`${l.name} tasks`} />
            )}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setLists([...lists, { name: "", tasks: "" }])}>Add a category</button>
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Google Drive</h2>
        <label className="field"><span>Where new project folders go: paste a link to a shared drive, or a folder inside one (or in My Drive). Leave empty for the top of My Drive.</span>
          <input type="url" value={driveParent} onChange={(e) => setDriveParent(e.target.value)} placeholder="https://drive.google.com/drive/folders/..." />
        </label>
        <label className="field" style={{ marginBottom: 0 }}><span>Default subfolders (one per line, use / for a folder inside a folder). You can change them per project.</span>
          <textarea style={{ minHeight: 100 }} value={subfolders} onChange={(e) => setSubfolders(e.target.value)} />
        </label>
      </div>

      <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
      <p className="muted small">Settings are saved in a private file in your Google Drive, not on the Trello board.</p>
    </div>
  );
}

// ---------- workload ----------

function Workload({ workload }) {
  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Team workload</h2>
      <p className="muted small" style={{ marginTop: 0 }}>Counts active and on hold projects. Open tasks are counted in the categories the person owns.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Projects</th><th>Categories owned</th><th>Open tasks</th><th>On</th></tr></thead>
          <tbody>
            {workload.map((w) => (
              <tr key={w.name}>
                <td>{w.name}</td>
                <td><span className="load">{w.activeProjects}</span></td>
                <td><span className="load">{w.ownedLists}</span></td>
                <td><span className="load">{w.openTasks}</span></td>
                <td className="small">{w.projectNames.join(", ") || <span className="muted">Nothing assigned</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- app shell: passcode gate, top nav, shared data ----------

const DashboardContext = createContext(null);
export const useDashboard = () => useContext(DashboardContext);

const NAV = [["/", "Projects"], ["/workload", "Workload"], ["/new", "New project"], ["/settings", "Settings"]];

export function Shell({ children }) {
  const pathname = usePathname();
  const [authed, setAuthed] = useState(null);
  const [config, setConfig] = useState(null);
  const [data, setData] = useState({ projects: [], workload: [] });
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try {
      const d = await api("/api/dashboard");
      setConfig(toConfig(d)); setData({ projects: d.projects, workload: d.workload });
    } catch (e) {
      if (e.status === 401) { savePass(""); setAuthed(false); }
      setErr(e.message);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { setAuthed(Boolean(readPass())); }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);
  // Clear the green note when moving to another page, except right after it was set.
  useEffect(() => { setNote((n) => (n && n.path === pathname ? n : "")); }, [pathname]);

  const replaceProject = useCallback((p) => setData((d) => {
    const has = d.projects.some((x) => x.id === p.id);
    return { ...d, projects: has ? d.projects.map((x) => (x.id === p.id ? p : x)) : [...d.projects, p] };
  }), []);
  const flash = useCallback((text, path) => setNote({ text, path }), []);

  if (authed === null) return null;
  if (!authed) return <Gate onOk={() => setAuthed(true)} />;

  const isActive = (href) => (href === "/" ? pathname === "/" || pathname.startsWith("/projects/") : pathname.startsWith(href));

  return (
    <DashboardContext.Provider value={{ config, data, load, loading, replaceProject, flash }}>
      <div className="wrap">
        <div className="top">
          <h1><Link href="/" className="home-link">Project Dashboard</Link></h1>
          <nav className="tabs">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={`tab ${isActive(href) ? "on" : ""}`}>{label}</Link>
            ))}
            <button className="btn" onClick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button>
            <button className="btn" onClick={() => { savePass(""); setAuthed(false); }}>Lock</button>
          </nav>
        </div>
        {err && <div className="error">{err}</div>}
        {note && <div className="panel ok" style={{ marginBottom: 14 }}>{note.text}</div>}
        {!config && !err ? <p className="muted">Loading...</p> : config ? children : null}
      </div>
    </DashboardContext.Provider>
  );
}

// ---------- pages ----------

export function ProjectsPage() {
  const { config, data } = useDashboard();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("open");
  const [person, setPerson] = useState("");
  const shown = useMemo(() => data.projects.filter((p) => {
    if (status === "open" && p.status === "done") return false;
    if (status !== "open" && status !== "all" && p.status !== status) return false;
    if (person && !p.team.includes(person) && !p.categories.some((c) => c.owner === person)) return false;
    const hay = `${p.name} ${p.client}`.toLowerCase();
    return !q || hay.includes(q.toLowerCase());
  }), [data.projects, q, status, person]);

  return (
    <>
      <div className="toolbar">
        <input type="text" placeholder="Search projects or clients" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Active and on hold</option><option value="active">Active</option>
          <option value="on hold">On hold</option><option value="done">Done</option><option value="all">All</option>
        </select>
        <select value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Everyone</option>
          {data.workload.map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
        </select>
        <span className="muted small">{shown.length} shown</span>
      </div>
      {shown.length ? (
        <div className="grid">{shown.map((p) => <ProjectCard key={p.id} p={p} general={config.general} onOpen={() => router.push(`/projects/${p.id}`)} />)}</div>
      ) : (
        <p className="muted">{data.projects.length ? "No projects match." : <>No projects yet. <Link href="/new">Create one</Link>.</>}</p>
      )}
    </>
  );
}

export function ProjectPage() {
  const { config, data, replaceProject, load } = useDashboard();
  const { id } = useParams();
  const router = useRouter();
  const project = data.projects.find((p) => p.id === id);
  if (!project) return <div className="panel"><p>That project wasn't found. It may have been removed.</p><Link href="/">Back to projects</Link></div>;
  return <ProjectView key={project.id} project={project} config={config} onBack={() => { load(); router.push("/"); }} onChange={replaceProject} onLibrary={load} />;
}

export function NewProjectPage() {
  const { config, replaceProject, flash, load } = useDashboard();
  const router = useRouter();
  return (
    <NewProject config={config} onCreated={(p, librarySaved) => {
      replaceProject(p);
      if (librarySaved) load();
      flash(`Created "${p.name}".`, `/projects/${p.id}`);
      router.push(`/projects/${p.id}`);
    }} />
  );
}

// After Settings are saved with new steps in a list, lets the team pick which existing
// projects get them. Only missing steps are added; nothing else in a project changes.
function NewStepsOffer({ added, projects, onUpdated, onDone }) {
  const low = (x) => x.trim().toLowerCase();
  const rows = added.map((a) => ({
    ...a,
    projects: projects
      .filter((p) => p.categories.some((c) => low(c.name) === low(a.list) && (!a.type || low(c.type || "") === low(a.type))))
      .map((p) => {
        const cat = p.categories.find((c) => low(c.name) === low(a.list)).name;
        const have = new Set(p.tasks.filter((t) => t.category === cat).map((t) => low(t.name)));
        return { p, cat, missing: a.steps.filter((s) => !have.has(low(s))) };
      })
      .filter((x) => x.missing.length),
  })).filter((a) => a.projects.length);
  const rk = (a) => `${a.list}|${a.type}`;
  const keys = rows.flatMap((a) => a.projects.map((x) => `${rk(a)}|${x.p.id}`));
  const [picked, setPicked] = useState([]);
  const [sync, setSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setSync(readSync()); }, []);
  if (!rows.length) return null;
  const flip = (k) => setPicked(picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k]);

  const apply = async () => {
    setBusy(true); setErr("");
    let count = 0;
    try {
      for (const a of rows) for (const x of a.projects) {
        if (!picked.includes(`${rk(a)}|${x.p.id}`)) continue;
        const base = `/api/projects/${x.p.id}`;
        let r = await api(`${base}/tasks`, { method: "POST", body: { category: x.cat, names: x.missing, trello: false } });
        if (sync) {
          const old = new Set(x.p.tasks.map((t) => t.id));
          const ids = r.tasks.filter((t) => !old.has(t.id)).map((t) => t.id);
          for (let i = 0; i < ids.length; i += TRELLO_BATCH) r = await api(`${base}/trello`, { method: "POST", body: { taskIds: ids.slice(i, i + TRELLO_BATCH) } });
        }
        onUpdated(r); count++;
      }
      onDone(count);
    } catch (e) { setErr(`${e.message} Projects already updated keep their new tasks.`); } finally { setBusy(false); }
  };

  return (
    <div className="panel" style={{ maxWidth: 820, marginBottom: 14 }}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Add the new steps to existing projects?</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Pick the projects that should get them. Only the missing steps are added at the end of the list. Existing tasks and ticks stay as they are.
      </p>
      {err && <div className="error">{err}</div>}
      {rows.map((a) => (
        <div key={rk(a)} className="panel inset" style={{ marginBottom: 10 }}>
          <strong>{a.list}{a.type ? `: ${a.type}` : ""}</strong> <span className="muted small">new: {a.steps.join(", ")}</span>
          {a.projects.map((x) => {
            const k = `${rk(a)}|${x.p.id}`;
            return (
              <label key={k} className="row small" style={{ gap: 6, marginTop: 6 }}>
                <input type="checkbox" checked={picked.includes(k)} onChange={() => flip(k)} aria-label={`Add to ${x.p.name}`} />
                {x.p.name}{x.p.client ? ` (${x.p.client})` : ""} <span className="muted">{x.p.status}, gets {x.missing.length}</span>
              </label>
            );
          })}
        </div>
      ))}
      <div className="row">
        <button className="btn small" onClick={() => setPicked(keys)} disabled={busy}>Select all</button>
        <button className="btn small" onClick={() => setPicked([])} disabled={busy}>Deselect all</button>
        <label className="row small" style={{ gap: 4 }}>
          <input type="checkbox" checked={sync} onChange={(e) => setSync(e.target.checked)} /> Also add to Trello
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn small" onClick={() => onDone(0)} disabled={busy}>Skip</button>
        <button className="btn small primary" onClick={apply} disabled={busy || !picked.length}>
          {busy ? "Adding..." : `Add to ${picked.length} selected`}
        </button>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { config, data, load, flash, replaceProject } = useDashboard();
  const [added, setAdded] = useState(null);
  return (
    <>
      {added && (
        <NewStepsOffer added={added} projects={data.projects} onUpdated={replaceProject}
          onDone={(n) => { setAdded(null); if (n) flash(`Added the new steps to ${n} project list${n > 1 ? "s" : ""}.`, "/settings"); }} />
      )}
      <Settings key={JSON.stringify(config.settings)} config={config}
        onSaved={(a) => { flash("Settings saved. New projects will use them.", "/settings"); setAdded(a.length ? a : null); load(); window.scrollTo(0, 0); }} />
    </>
  );
}

export function WorkloadPage() {
  const { data } = useDashboard();
  return <Workload workload={data.workload} />;
}
