# Project Dashboard

A small Next.js app for the Web Marketing team.

- **New project:** name, client, team, and which lists it needs. Every project gets a **General** list, plus any of **Webflow, Design, SEO, GHL** (or lists you add in Settings). Each list can have an owner, and you can edit its to-do list before you create the project.
- **Google Drive:** one button creates the project folder (with subfolders) and saves its link. You can also create it later from the project card.
- **Trello:** one shared board. Each project gets one list per category, for example `Acme Bakery | General`, `Acme Bakery | Webflow`, `Acme Bakery | SEO`, with one card per task.
- **Progress:** per list, read live from Trello (done cards out of total).
- **Workload:** per person, the number of active projects, lists owned and open tasks.
- **Settings page:** edit the team, the list categories and their checklists, and the Drive subfolders. No code changes needed.
- **Links:** Drive folder, Project Brief doc, Trello and any other links, kept together.
- **Access:** one shared team passcode. No accounts.

There is no database. Everything is stored on your Trello board:
- `Dashboard: Projects`: one card per project with its details.
- `Dashboard: Settings`: the team, Drive subfolders and one card per list category (`List: Webflow` etc., one task per line).

You can drag these two lists to the far right of the board, but please don't rename them or edit the project cards by hand. Editing the Settings cards in Trello is fine.

![Projects](docs/projects.png)

## Cost

Everything here can run free:
- **Trello API:** included with Trello, including the Free plan. Limits are 100 requests per 10 seconds per token, which this app stays under. See [Trello rate limits](https://developer.atlassian.com/cloud/trello/guides/rest-api/rate-limits/).
- **Google Apps Script:** free with any Google account.
- **Hosting on Netlify Free:** Netlify says the Free plan can be used for commercial projects ([Netlify Free plan](https://www.netlify.com/blog/introducing-netlify-free-plan/)). It includes 125,000 function calls a month, far more than a 5-person team needs.
- **Vercel:** works too, but the free Hobby plan is for personal, non-commercial use ([Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)), so a business tool would need Vercel Pro.

## How "done" works in Trello

A task card counts as done when **either**:
- it is marked complete in Trello (the checkbox on the card), **or**
- it has the green **Done** label (the dashboard creates this label for you).

Keep cards in their project list. Moving a card to another list moves it out of that list's progress.

## Setup (about 30 minutes, once)

### 1. Trello API key and token (free)
1. Go to the Trello Power-Up admin portal: https://trello.com/power-ups/admin
2. Create a new Power-Up or integration (any name, e.g. "Project Dashboard") in your workspace.
3. Open it, go to **Authorization > Trello Auth**, and click **Generate a new Trello Auth API key for this app**. Copy it: this is `TRELLO_KEY`. (Skip OAuth 2.0; this app uses one key and token for the whole team.)
4. On the same page, click the **Token** link to authorize your account, then copy the token: this is `TRELLO_TOKEN`.
5. Board id: open your shared board. The URL looks like `https://trello.com/b/AbC123xY/board-name`. The part after `/b/` (here `AbC123xY`) is `TRELLO_BOARD_ID`.

The token acts as your Trello account, so keep it secret. Put it only in `.env.local` on your computer and in your host's environment variables. Never in the code or in chat.

### 2. Google Drive folder service (Apps Script, free)
This creates folders as your own Google account. No Google Cloud setup is needed.
1. Go to https://script.google.com, click **New project**, and paste in `apps-script/Code.gs`.
2. Set `SECRET` at the top to a long random string.
3. Optional: set `PARENT_FOLDER_ID` to the folder new project folders should go in (the id is the end of the folder URL: `drive.google.com/drive/folders/<ID>`). Leave it empty to use the top of your My Drive. You can change it later.
4. Click **Deploy > New deployment**, choose type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then **Deploy** and approve the permissions.
5. Copy the **Web app URL** (ends in `/exec`): this is `DRIVE_SCRIPT_URL`. The secret you set is `DRIVE_SECRET`.

If you change the script later, use **Deploy > Manage deployments > Edit > Version: New version** so the URL stays the same.

Drive is optional. Without it, the dashboard still works and you can paste folder links by hand.

### 3. Run it on your computer
Needs [Node.js](https://nodejs.org) 20 or newer.
```
cd project-dashboard
npm install
cp .env.example .env.local     # then fill in the values
npm run dev                    # open http://localhost:3000
```
The first time it loads, it adds the `Dashboard: Settings` and `Dashboard: Projects` lists and the green `Done` label to your board.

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
| `DRIVE_SCRIPT_URL` | From step 2 (optional) |
| `DRIVE_SECRET` | From step 2 (optional) |

Vercel works the same way (**Add New > Project**, import the repo, add the same variables).

## Settings page

- **Team:** one name per line.
- **Lists and checklists:** General is on every project. Add, rename, reorder or remove the other lists. Each line in a checklist becomes a Trello card. Changes apply to new projects only.
- **Drive subfolders:** created inside each new project folder.

The starting checklists are examples: Webflow tasks are marked `[SAMPLE]`, and Design, SEO and GHL tasks are marked `[DRAFT]` for the team to refine. `config/checklists.js` only holds these first-run defaults.

## Project Brief

`templates/project-brief.md` is the brief format (project info and client, scope, tasks, logins, links, assets; nothing financial). Paste it into a Google Doc in the project's `01 Brief` folder, then add the Doc link in the dashboard (Edit on the project card).

## Tests

```
npm test    # API tests with a fake Trello and Drive, no keys needed
```

## Limits worth knowing

- The passcode is shared, so anyone with it can add and edit projects. Change it in your host's settings if someone leaves.
- Renaming a project in Trello does not rename the Drive folder.
- Each checklist can hold about 16,000 characters (one Trello card description), which is a few hundred tasks.
