# GEM Capacity Board — login (S-0)

From this version the Capacity Board and the PM Task Status Board need the **GEM Task Hub login**.
Nobody can read or change anything with the URL alone any more.

## Who can do what

| Person | Can do |
|---|---|
| Anyone who can log in to Task Hub (Active + on the pilot list) | View, create tasks, assign, move, return to pool, mark done, import from calendar image |
| Role **PM / COO / CEO** in GEM Team Member (or Task Hub system admin) | All of the above, plus edit, delete, bulk status change (PM Task Status Board), add brand/work type options |

The page shows "เข้าสู่ระบบเป็น …" in the bottom-right corner. Turning someone off in Notion (`Active`) stops them within 5 minutes.

## How the page gets the login

The board runs on Google's domain, so it cannot read the Task Hub login saved on the Hub site. It asks NinaAgent Hub for it (postMessage). The Hub answers only frames it opened itself. In practice:

- Open the board **from NinaAgent Hub** after logging in to Task Hub (desktop: inside the Hub; mobile: the new tab the Hub opens).
- Opening the `/exec` URL directly (bookmark) shows "กรุณาเปิดผ่าน NinaAgent Hub".

## Deploy (COO, ~10 minutes)

1. **Before deploying**, make sure every Capacity Board user can log in to Task Hub: a row in the Ops sheet `Logins` tab and their member id in `PILOT_MEMBER_IDS`. Anyone missing will see "ต้องเข้าสู่ระบบใหม่".
2. Merge the Hub change (`app.js`) so GitHub Pages serves it. It is harmless before step 3.
3. In the Capacity Board Apps Script project:
   - **Add** a script file `Auth` (paste `Auth.js`) and an HTML file `AuthClient` (paste `AuthClient.html`).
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
