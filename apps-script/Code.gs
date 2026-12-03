/**
 * Google Apps Script web app that creates a project folder in Google Drive.
 * It runs as YOUR Google account, so new folders are owned by you.
 *
 * Setup (once):
 * 1. Go to https://script.google.com, New project, paste this file.
 * 2. Optional: set PARENT_FOLDER_ID to the id of your "Clients" (or similar)
 *    folder. The id is the last part of the folder URL:
 *    drive.google.com/drive/folders/<ID>
 *    Leave it empty to create project folders at the top of your My Drive.
 *    You can change it any time; just deploy a new version (see README).
 * 3. Set SECRET to a long random string. Use the SAME value as DRIVE_SECRET
 *    in the dashboard's environment variables.
 * 4. Deploy > New deployment > type "Web app".
 *    Execute as: Me. Who has access: Anyone.
 * 5. Approve the permissions, then copy the Web app URL (ends in /exec).
 *    That is DRIVE_SCRIPT_URL.
 *
 * Only callers that know SECRET can create folders.
 */

const PARENT_FOLDER_ID = ''; // optional, see step 2
const SECRET = 'PASTE_A_LONG_RANDOM_SECRET_HERE';

// Subfolders come from the dashboard's Settings page.
// This list is only used if the dashboard sends none.
const FALLBACK_SUBFOLDERS = [];

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.secret !== SECRET) return reply({ ok: false, error: 'Not allowed' });
    if (body.action !== 'createFolder') return reply({ ok: false, error: 'Unknown action' });

    const name = String(body.name || '').trim().slice(0, 100);
    if (!name) return reply({ ok: false, error: 'Missing folder name' });

    const parent = PARENT_FOLDER_ID ? DriveApp.getFolderById(PARENT_FOLDER_ID) : DriveApp.getRootFolder();
    const subfolders = Array.isArray(body.subfolders) ? body.subfolders : FALLBACK_SUBFOLDERS;
    const existing = parent.getFoldersByName(name);
    const folder = existing.hasNext() ? existing.next() : parent.createFolder(name);
    subfolders.forEach(function (sub) {
      sub = String(sub || '').trim().slice(0, 80);
      if (sub && !folder.getFoldersByName(sub).hasNext()) folder.createFolder(sub);
    });
    return reply({ ok: true, id: folder.getId(), url: folder.getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return reply({ ok: true, message: 'Project folder service is running.' });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
