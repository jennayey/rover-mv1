# Project Dashboard

A small Next.js app for the Web Marketing team.

- **New project:** name, client, team, and which task categories it needs. Every project gets **General**, plus any of **Webflow, Design, SEO, GHL** (or categories you add in Settings). Each category has an owner, and you can edit its to-do list before you create the project. Click **Add a custom list** for a one-off list, and tick **Save to library** to reuse it on future projects.
- **Google Drive:** creates the project folder with the subfolders you choose for that project, in My Drive or a shared drive (set in Settings). Use `/` for a folder inside a folder, e.g. `02 Assets/Logos`.
- **Project view:** click a project to see all its tasks grouped by category. Tick a task to mark it done, rename, delete or add tasks. **Add a list to this project** adds a library list or a new custom list later. **Save to library** on a list makes it reusable (or updates the library copy).
- **Project brief:** on a project, click **Create project brief**. It opens a page with a short form built from the brief template (`config/brief.js`). Details the dashboard already knows (name, client, services, team, Drive folder) are filled in. Your answers go under the template headings exactly as typed. Click **Copy brief** and paste into a new Google Doc in the project's 01 Brief folder; headings and tables paste as real Google Docs formatting. Nothing is saved on the server; the draft stays in your browser until you click **Start over**. To change the template, edit `config/brief.js`.
- **Trello:** nothing goes to Trello until you click **Add to Trello** on a task (or **Add all** for a category). The card goes into the board's **Backlog** list, titled `Project - Category | Task`. Ticking a task also completes its Trello card, and completing the card in Trello marks the task done here. Deleting a task here also deletes its Trello card for good. Cards archived in Trello show as "Archived in Trello" and are not changed.
- **Progress:** per category and per project, from the ticked tasks.
- **Workload:** per person, active projects, categories owned and open tasks.
- **Settings page:** team, task categories and checklists, Drive location and default subfolders.
- **Access:** one shared team passcode. No accounts.

There is no database. The dashboard's data (settings, projects and tasks) lives in one private file in your Google Drive, `Rover Dashboard Data (do not delete).json`, managed by your Apps Script. The Trello board only gets the cards you send.

![Projects](docs/projects.png)

## Cost

Everything here can run free:
- **Trello API:** included with Trello, including the Free plan. Limits are 100 requests per 10 seconds per token, which this app stays under. See [Trello rate limits](https://developer.atlassian.com/cloud/trello/guides/rest-api/rate-limits/).
- **Google Apps Script:** free with any Google account.
- **Hosting on Netlify Free:** Netlify says the Free plan can be used for commercial projects ([Netlify Free plan](https://www.netlify.com/blog/introducing-netlify-free-plan/)). It includes 125,000 function calls a month, far more than a 5-person team needs.
- **Vercel:** works too, but the free Hobby plan is for personal, non-commercial use ([Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)), so a business tool would need Vercel Pro.

## Trello Backlog list

Your board needs an open list called **Backlog** (set `TRELLO_LIST_NAME` to use another name). Cards can be moved to any list afterwards; the project view shows which list each card is in now.

## Setup (about 30 minutes, once)

### 1. Trello API key and token (free)
1. Go to the Trello Power-Up admin portal: https://trello.com/power-ups/admin
2. Create a new Power-Up or integration (any name, e.g. "Project Dashboard") in your workspace.
3. Open it, go to **Authorization > Trello Auth**, and click **Generate a new Trello Auth API key for this app**. Copy it: this is `TRELLO_KEY`. (Skip OAuth 2.0; this app uses one key and token for the whole team.)
4. On the same page, click the **Token** link to authorize your account, then copy the token: this is `TRELLO_TOKEN`.
5. Board id: open your shared board. The URL looks like `https://trello.com/b/AbC123xY/board-name`. The part after `/b/` (here `AbC123xY`) is `TRELLO_BOARD_ID`.

The token acts as your Trello account, so keep it secret. Put it only in `.env.local` on your computer and in your host's environment variables. Never in the code or in chat.

### 2. Google Apps Script (free, required)
This creates project folders and stores the dashboard's settings and project details in a private file in your Drive, all as your own Google account. No Google Cloud setup is needed.
1. Go to https://script.google.com, click **New project**, and paste in `apps-script/Code.gs`.
2. Set `SECRET` at the top to a long random string.
3. Where project folders go is set on the dashboard's **Settings** page (paste a shared drive or folder link). Your Google account needs permission to add files there.
4. Click **Deploy > New deployment**, choose type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then **Deploy** and approve the permissions.
5. Copy the **Web app URL** (ends in `/exec`): this is `DRIVE_SCRIPT_URL`. The secret you set is `DRIVE_SECRET`.

If you change the script later, use **Deploy > Manage deployments > Edit > Version: New version** so the URL stays the same.


### 3. Run it on your computer
Needs [Node.js](https://nodejs.org) 20 or newer.
```
cd project-dashboard
npm install
cp .env.example .env.local     # then fill in the values
npm run dev                    # open http://localhost:3000
```
The first time you save Settings or create a project, the Apps Script creates its data file in your Drive.

### 4. Put it online (free, Netlify)
1. Put this folder in a private GitHub repo.
2. Sign in at https://app.netlify.com, click **Add new project > Import an existing project**, and pick the repo. Netlify detects Next.js automatically.
3. Under **Site configuration > Environment variables**, add the values below, then deploy.
4. Share the site URL and passcode with the team.

| Name | Value |
|---|---|
| `PASSCODE` | The shared team passcode |
| `TRELLO_KEY` | From step 1 |
| `TRELLO_TOKEN` | From step 1 |
| `TRELLO_BOARD_ID` | From step 1 |
| `DRIVE_SCRIPT_URL` | From step 2 |
| `DRIVE_SECRET` | From step 2 |
| `TRELLO_LIST_NAME` | Optional, defaults to `Backlog` |

Vercel works the same way (**Add New > Project**, import the repo, add the same variables).

## Settings page

- **Team:** one name per line.
- **Task categories and checklists:** General is on every project. Add, rename, reorder or remove the others. Each line is one task. This includes lists saved to the library from a project. Changes apply to new projects only: existing projects keep their lists and ticks. If you add steps to a list, after **Save settings** a panel lists the existing projects using that list. Pick projects (or **Select all** / **Deselect all**) and click **Add to selected**, or **Skip**. Only the missing steps are added, at the end of the list.
- **Google Drive:** where project folders go (shared drive or folder link) and the default subfolders.

**Design** has three types: Website (14 steps), Web app (11) and Mobile app (13), from the approved design process. When Design is added to a project (New project or the project page), pick the type and its steps load. Each type's steps are edited in Settings, and you can add more types there. If your saved Design list was still the old `[DRAFT]` one, the dashboard swaps in the three types automatically (existing projects are not touched).

The other starting checklists are examples: Webflow tasks are marked `[SAMPLE]`, and SEO and GHL tasks are marked `[DRAFT]` for the team to refine.

## Project Brief

`templates/project-brief.md` is the brief format (project info and client, scope, tasks, logins, links, assets; nothing financial). Paste it into a Google Doc in the project's `01 Brief` folder, then add the Doc link in the dashboard (Edit on the project card).

## Tests

```
npm test    # API tests with a fake Trello and Drive, no keys needed
```

## Limits worth knowing

- The passcode is shared, so anyone with it can add and edit projects. Change it in your host's settings if someone leaves.
- Renaming a project in Trello does not rename the Drive folder.
