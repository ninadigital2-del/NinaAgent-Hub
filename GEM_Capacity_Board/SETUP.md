# GEM Capacity Board — login (S-0)

From this version the Capacity Board and the PM Task Status Board need the **GEM Task Hub login**.
Nobody can read or change anything with the URL alone any more.

## Who can do what

| Person | Can do |
|---|---|
| Anyone who can log in to Task Hub (Active + on the pilot list) | View, create tasks, assign, move, return to pool, mark done, import from calendar image |
| Role **PM / COO / CEO** in GEM Team Member (or Task Hub system admin) | All of the above, plus edit, delete, bulk status change (PM Task Status Board), add brand/work type options |

The signed-in name shows in the Hub sidebar (bottom-left). Turning someone off in Notion (`Active`) stops them within 5 minutes.

## Activity log (who did what)

Every change is written as one row in the **Activity** tab of the spreadsheet **"GEM Capacity Board — Activity Log"**:
create, assign, move, return to pool, mark done, edit, delete, bulk status, add option, calendar import, push to Content Planner.
Refused edits (a non-PM trying to delete) are logged too. Opening or viewing the board is not.

| Column | Example |
|---|---|
| time | 2026-12-08 10:15 |
| memberId / ชื่อ | the GEM Team Member who did it |
| ทางเข้า | `session` (the page) · `api` (doPost) · `edge-production` |
| action | `assign`, `delete`, `bulkStatus`, … |
| ผล | `ok` · `failed: …` · `denied: not PM/COO/CEO` |
| งาน | task name (Job No.) |
| รายละเอียด | assignee, due date, status, … (brief links are not logged) |

The spreadsheet is created automatically by the first change after deploy (owner = the account that deployed the script). Its id is saved in Script Property `ACTIVITY_LOG_SHEET_ID`; to use a spreadsheet of your own, put its id there before deploying. If the log ever fails, the person's action still goes through.

## "Created By (Hub)" in Notion

Notion's own `Created by` always shows the integration bot for tasks made by this board.
So the Tasks database has a column **`Created By (Hub)`** (relation → GEM Team Member, added 2026-12-07).
Every task created from the board (Create Task and calendar import) gets the person who pressed the button, taken from their login, never from the page.
Tasks from the `edge-production` key, tasks made by hand in Notion, and older tasks leave it empty.
If the column is renamed or deleted, tasks are still created, just without it. Don't rename it without changing `CREATED_BY_HUB_PROP` in `Code.js`.

## How the page gets the login

The board runs on Google's domain, so it cannot read the Task Hub login saved on the Hub site. It asks NinaAgent Hub for it (postMessage). The Hub answers only frames it opened itself. In practice:

- Open the board **from NinaAgent Hub** after logging in to Task Hub (desktop: inside the Hub; mobile: the new tab the Hub opens).
- Opening the `/exec` URL directly (bookmark) shows "กรุณาเปิดผ่าน NinaAgent Hub".

## Deploy (COO, ~10 minutes)

1. **Before deploying**, make sure every Capacity Board user can log in to Task Hub: a row in the Ops sheet `Logins` tab and their member id in `PILOT_MEMBER_IDS`. Anyone missing will see "ต้องเข้าสู่ระบบใหม่".
2. Merge the Hub change (`app.js`) so GitHub Pages serves it. It is harmless before step 3.
3. In the Capacity Board Apps Script project:
   - **Add** script files `Auth` (paste `Auth.js`) and `ActivityLog` (paste `ActivityLog.js`), and an HTML file `AuthClient` (paste `AuthClient.html`).
   - **Replace** `Code`, `Router`, `getHeaders` and the HTML file `PMTaskStatusBoard` with the new versions.
   - Script Properties → add `TASK_HUB_API_URL` = the Task Hub API `/exec` URL (the same value the Content Planner uses).
   - Deploy → Manage deployments → edit the current deployment → Version: **New version** → Deploy. The URL stays the same.
4. Open the board from the Hub and check that the bottom-right shows your name.

## doPost (JSON API)

Every action needs `session` (a Task Hub session) in the body, with the same role rules as the page.
The `edge-production` key (for the future `gem-edge` Worker) may only call `createTask` **without** `assignee`.
It is off until Script Property `EDGE_PRODUCTION_KEY_HASH` holds the SHA-256 (hex) of that key. The key itself never goes into this project.

The old open GET reads (`?action=getAll|getTasks|getCapacity|getBrands`) now answer `AUTH_REQUIRED`.

## For whoever edits this project next

- Functions the pages call live in `Auth.js` and check the login first.
- **Every other function must end with `_`.** Apps Script lets anyone with the URL call any function without `_`.
- Pages call the server with `cbRun()` instead of `google.script.run`.
- Test: `node GEM_Capacity_Board/test/auth.test.js`
- Test the read cache: `node GEM_Capacity_Board/test/cache.test.js`

## Read cache (QW-7, 2026-12-22)

Script file **`CbCache`** (paste `CbCache.js`) keeps the board's main read (`getAllData`) for 60 seconds.

- Every change made through the board goes through `cbDo_` (`ActivityLog.js`), which drops the cache, so the read after a change is always fresh. **A new write path must go through `cbDo_`**, or the board can show old data for up to 60 s.
- An edit made straight in a Graphic Sheet or in Notion shows within 60 s (as the auto-refresh did before).
- A hidden browser tab no longer auto-refreshes; it catches up when shown again.

## Hub keeps the board open (2026-12-23)

The Hub keeps Capacity Board and PM Task Status Board loaded but hidden while another menu is open, so going back shows them at once.

- The board cannot ask the Hub whether it is hidden, because it runs on Google's domain. Instead it checks whether it is on screen (`IntersectionObserver`, `shownOnScreen` in `Code.js`). While it is hidden the 60-second auto-refresh does nothing. When it is shown again it refreshes once, if the data is older than 60 s.
- PM Task Status Board has no timer, so it does not change while hidden. Use the Hub's refresh button to load it fresh.
- Signing out, or a different login, drops the kept pages.

## Bulk status (QW-8, 2026-12-23)

`bulkUpdateStatus_` (`Router.js`) sends the Notion PATCH calls 3 at a time with `UrlFetchApp.fetchAll`, at most one batch per second (Notion allows about 3 requests per second).

- A 429 or 5xx is tried once more after a pause. Notion's `Retry-After` is used when sent, capped at 10 s.
- The answer is the same as before: `{ ok, updated, failed: [{ pageId, error }] }`. A partial success still reports which tasks failed.
- About 20 tasks now take about 7 s, down from 10–20 s.
