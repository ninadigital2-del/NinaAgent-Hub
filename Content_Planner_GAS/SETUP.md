# Content Planner — Backend Setup (Phase 2)

Google Apps Script backend for the Content Planner. Do these steps from the
company owner account (the agreed owner account; ask the COO which one).

## 1. Create the Apps Script project

1. Go to https://script.google.com → New project.
2. Rename it "NinaAgent Hub - Content Planner".
3. Delete the default `Code.gs` content, paste in this folder's `Code.gs`.
4. Open Project Settings → paste this folder's `appsscript.json` content into
   the manifest (enable "Show appsscript.json" first).

## 2. Run the one-time setup

1. In the Apps Script editor, select the `setupSheets` function → Run.
   Grant the permissions it asks for. This creates a new Google Sheet
   ("NinaAgent Hub - Content Planner Data") with the `Content`, `Owners`,
   and `Brands` tabs, and stores its ID in Script Properties automatically.
2. Select `setupReminderTrigger` → Run. This installs the daily 8:15
   (Asia/Bangkok) trigger that sends the LINE reminders — see Notes below.

## 3. Set Script Properties

Project Settings → Script Properties → add:

| Key | Value |
|---|---|
| `NOTION_TOKEN` | Notion internal integration token (share the Owner database with this integration) |
| `NOTION_DATABASE_ID` | No longer used by this backend (the old `syncOwnersFromNotion` read it; it now reads `NOTION_TEAM_DATABASE_ID` instead — see below). Safe to leave set or remove. |
| `NOTION_BRAND_DATABASE_ID` | `2eb9dccd-181d-808f-b888-cdf883503df6` (the "Brand" database — same integration needs Connections access here too) |
| `NOTION_TEAM_DATABASE_ID` | `092e35e9-9742-4e4a-9b20-d7df03c31dc6` (the "GEM Team Member" database — same integration needs Connections access here too; used for PM guest-invite emails, see step 7) |
| `LINE_CHANNEL_TOKEN` | Channel access token from the LINE Official Account (Messaging API) |
| `LINE_TARGET_ID` | Who to push reminders to — see below |
| `GEMINI_API_KEY` | For the "import from calendar image" feature — can reuse the same key as `Social_Media_Assistant_GAS` if you already have one |
| `CLIENT_LINK_SECRET` | A long random string (e.g. generate one with a password manager). Signs every client link — see "Client links" below. Set once; never needs to change when onboarding a new brand. |
| `CLIENT_THEMES` | Optional. JSON object `{brand: {title, subtitle, dashboardUrl, fonts, light, dark, status}}` — see "Client brand theming" below. Omit entirely, or omit a given brand's key, to leave that brand on the page's default unthemed look. |
| `GUEST_INVITE_EXCLUDE_OWNERS` | Optional. Comma-separated Owner tags (exactly as stored on content items, e.g. `PM - Dummy,PM - ยู้`) to skip when `syncOwnerEmailsFromNotion` builds the OwnerEmails tab — for a PM who already subscribes to the shared calendar directly and doesn't want to also be added as a guest on their own events (being both shows the same event twice). They still appear normally in the Owner/Reviewer dropdowns either way. Omit to invite every active PM as usual. |

**`LINE_TARGET_ID` accepts one ID or several, comma-separated** — each one
gets its own individual push (e.g. `userIdA,userIdB` sends the same
reminder twice, once per person). Useful early on, before a shared group
chat exists: point it at each person's own LINE user ID directly. Once
there's a real team group, switch to a single group ID instead.

**Getting a personal LINE user ID:** have that person message the bot (or
add it as a friend) once, then log `source.userId` from the resulting
webhook event.

**Getting the LINE group ID:** add the bot to the team's LINE group, then
temporarily log the `source.groupId` from an incoming webhook event (or use
the LINE Official Account Manager's group chat details) — copy that ID here.

## 4. Sync owners, brands, and PM emails once

Run `syncOwnersFromNotion` and `syncBrandsFromNotion` manually the first
time to confirm each pulls the right names (`syncOwnersFromNotion` pulls
every active PM from the "GEM Team Member" database — Role contains "PM"
and Active is checked — same source and format ("PM - " + nickname) GEM
Capacity Board uses for its own PM dropdown; `syncBrandsFromNotion` only
pulls brands where "Active = Yes" is checked). Also run
`syncOwnerEmailsFromNotion` (see step 7 for what it does). Not required to
work — but if the Notion data changes often enough that manually re-running
these would get missed, select **`setupNotionSyncTriggers`** → Run once to
install a daily 7:00 trigger for all three (safe to re-run any time).

## 5. Deploy as Web App

Deploy → New deployment → type: Web app → Execute as: Me → Who has access:
Anyone. Copy the resulting `/exec` URL.

## 6. Point the frontend at it

In `content-planner.html`, paste the `/exec` URL from step 5 into the
`API_URL` constant near the top of the `<script>` block. Leave it empty to
keep using local mock data only (Phase 1 behavior).

## 7. Subscribe to the shared content calendar

The first time any content item is created or updated, the backend
auto-creates a Google Calendar named **"NinaAgent Hub - Content Planner"**
under the owner account and stores its ID in Script Properties
(`CALENDAR_ID`) — no manual setup needed to create it. Every content item
gets one event on it (30-minute block at the scheduled post time), kept in
sync on edits and removed if the item is Cancelled. **Each event's color is
picked automatically from Google Calendar's 11 built-in colors, hashed from
the Brand name** — so two clients scheduled the same day always look
visually distinct, and the same brand always gets the same color, with no
manual color mapping to maintain. Only applies going forward: existing
events keep their default color until the item is next edited (or run
`backfillCalendarEvents`, which only touches events that are missing/broken,
not ones that already work).

Sync only runs inside create/update — items that already existed before this
feature was deployed won't get an event until touched again. Run
**`backfillCalendarEvents`** once (Apps Script editor → select it → Run) to
create events for all existing rows in one pass; safe to re-run any time,
it skips rows that already have a working event. If the calendar was
already created before the Thai description text was added, run
**`setCalendarDescription`** once too to apply it retroactively.

Each PM subscribes once (for anyone NOT in `OWNER_EMAIL_MAP` below — see
guest-invite instead for the PMs who are):
1. Ask the company owner account to share the calendar:
   Google Calendar → find "NinaAgent Hub - Content Planner" under "My
   calendars" → ⋮ → Settings and sharing → "Share with specific people" →
   add each PM's Google account (View permission is enough).
2. Each PM: open the invite email → Add to my calendar. Or, once shared,
   search for the calendar under "Other calendars" → "+" → Subscribe.

**Guest-invite (real email reminders) for specific PMs** — every content
item's calendar event can add its Owner as a real guest, so Google Calendar
sends them an actual invite + reminder email, no subscribing needed. This
has two parts:

1. The Owner value is always `"PM - " + ชื่อเล่น` from the "GEM Team
   Member" database (same format GEM Capacity Board writes, e.g.
   `"PM - ยู้"`), so there is no hand-written mapping to maintain.
2. Run **`syncOwnerEmailsFromNotion`** (same caching pattern as
   `syncOwnersFromNotion`/`syncBrandsFromNotion`, writing to the
   `OwnerEmails` tab) to pull every PM's current email from "GEM Team
   Member" — only people whose Role includes PM and who are Active come
   through, so a new PM is invited as soon as they're marked PM + Active,
   and deactivating someone stops their invites on the next sync, with no
   code change. It's part of the daily trigger from step 4.

`syncCalendarEvent` reads the `OwnerEmails` tab on every create/update,
adding the matching guest if there is one and removing a previously-added
one if the item gets reassigned to someone else/unmapped.

**Important:** a PM handled this way should NOT also subscribe to the
shared calendar above — being both a guest on an event and a subscriber to
the calendar it lives on can show that event twice on their calendar.

**Do NOT try to fix this at the source by editing the "Owner for Grouping"
formula (`format(Owner)`, where "Owner" is a rollup off each Task's Project)
or the underlying "Work By"/"Owner" fields in Notion** — this looks tempting
("just make it pull from GEM Team Member directly") but it's genuinely
risky: at least 10
saved views in the Tasks database filter on an exact string match against
"Owner for Grouping" (e.g. "🔔 ต้องเริ่มเตรียมงาน (อ้อ)", "💰 งานที่ยังไม่วางบิล
(ยู้)", "📥 Inbox — งานไม่มี Due Date (อ้อ)") — changing the formula's output
format breaks all of them silently, and other tools/Make.com scenarios
touching the same field may depend on the current text too, invisibly to
whoever makes the change. The real correct fix — turning "Work By" from a
free-typed multi-select into an actual relation to GEM Team Member — is a
schema migration across a shared, heavily-used database and deserves its
own careful, dedicated project (audit every dependent view/automation
first), not a quick edit made in passing. The OwnerEmails sync above only
reads GEM Team Member, so it can't break any of that.

## 8. Client links (brand-scoped, read-mostly access)

The web UI's "โหมดลูกค้า" (client mode) button generates a link like
`.../exec?client=1&brand=AIS&t=<signature>` to hand to a client — it shows
only that brand's items, lets them move an item between Review/Revision/
Approved (nothing else) while it's still in one of those states (or Ready),
and lets them comment. Everything else (seeing other brands, editing,
deleting, changing status on a Scheduled/Posted/Cancelled item) is refused
by the backend itself, not just hidden in the UI — a client opening
DevTools and calling the API directly still can't do more than the link
allows.

`t` is an HMAC-SHA256 signature of the brand name (keyed by
`CLIENT_LINK_SECRET`), so it can't be forged or guessed without that
secret, and the base `/exec` URL with no `brand`/`t` params still works
exactly as before as the full admin view — nothing about day-to-day PM use
changes.

**Generating a link:** "โหมดลูกค้า (อ่านอย่างเดียว)" button → pick a brand →
the link (with a valid signature) is built and copied automatically. Every
brand works immediately, with no per-brand setup needed.

**Revoking a link**, from the same brand-picker screen after selecting a
brand:
- **"ปิดลิงก์ชั่วคราว" / "เปิดลิงก์กลับ"** — toggles that brand on/off without
  changing its signature. The *exact same* link works again once
  re-enabled. Good for "pause this client's access for now."
- **"ยกเลิกลิงก์เดิม + สร้างใหม่"** — permanently invalidates every link
  previously issued for that brand (bumps an internal version number) and
  immediately generates + copies a new one. Only that brand is affected;
  every other brand's links keep working untouched. Use this if a link
  leaked or a client engagement ends for good — the old link can never be
  un-revoked, unlike the temporary toggle above.

A client whose link stops working (disabled, revoked, or just malformed)
sees a plain "ลิงก์นี้ใช้ไม่ได้ — กรุณาขอลิงก์ใหม่จากทีม GEM" page, never the
mock-data fallback or a raw error.

**Known limitation:** this protects the *client* link specifically. The
bare `/exec` URL (what PMs use day to day) is still the de facto admin
credential — whoever has it has full access, same as every other action in
this backend. That's an intentional, pre-existing trade-off of this
Apps-Script-Web-App-with-no-login architecture, not something this feature
changes; locking down the PM-facing link is tracked as separate follow-up
work.

## 9. Client brand theming (optional, client mode only)

A brand with an entry in `CLIENT_THEMES` gets its own look — colors, fonts,
header title/subtitle, an optional "← กลับไป Dashboard" link, and a
checkmark on its "Posted"-equivalent status pill — whenever someone opens
that brand's **signed client link**. It never affects the admin view, a
brand with no entry (default look, unchanged), or the "ลิงก์นี้ใช้ไม่ได้"
blocked page (the brand isn't known to be legitimate yet at that point, so
there's nothing valid to theme with).

`CLIENT_THEMES` is a JSON object keyed by brand name:

```json
{
  "AIS": {
    "title": "AIS Retail Connect",
    "subtitle": "Content Calendar · ดูแลโดย GEM Digital Agency",
    "dashboardUrl": "",
    "fonts": { "display": "Anuphan:wght@500;600;700", "body": "IBM Plex Sans Thai:wght@400;500;600", "num": "IBM Plex Mono:wght@500;600" },
    "light": { "bg":"#F5F6F2", "surface":"#FFFFFF", "surface2":"#EEF0EA", "line":"#DDE1D6", "ink":"#211E1E", "ink2":"#4B4E47", "muted":"#6F7369",
               "brand":"#BDDF19", "brandInk":"#211E1E", "accent":"#4E8A16",
               "infoBg":"#E8EDF7", "infoFg":"#2F4A7A", "warnBg":"#FFF1D6", "warnFg":"#8A5300", "critBg":"#FDE2DF", "critFg":"#A3261B" },
    "dark":  { "...": "same keys as light, dark-mode values" },
    "status": { "Posted":"brand", "Scheduled":"surface2", "Approved":"surface2", "Ready":"surface2", "Review":"info", "Revision":"warn", "Draft":"surface2", "Cancelled":"surface2" }
  }
}
```

- `fonts.display/body/num` are Google Fonts `css2` family specs (the part
  after `family=`) — the frontend builds the stylesheet URL and the
  `font-family` values from these directly. `display` is used for headings,
  `body` for everything else, `num` for numbers/dates (with
  `font-variant-numeric: tabular-nums`).
- `light`/`dark` must each provide all 16 color keys shown above — `dark` is
  applied automatically under `prefers-color-scheme: dark`, independent of
  whatever color scheme the admin view happens to be in.
- `status` maps each of this brand's status names to one of four semantic
  tokens — `brand`, `info`, `warn`, `crit` — or `surface2` for a neutral/
  default look. A status left out of the map falls back to `surface2`.
- `dashboardUrl` is optional — leave it `""` to hide the "← กลับไป
  Dashboard" link entirely (shown here for AIS deliberately, since there's
  no separate client dashboard to link back to yet).

**Security:** `action=theme` lives inside `doGet`'s already-verified
client-link branch — it only ever returns the theme for the exact brand
whose signature just verified, the same way `action=list` only ever returns
that brand's items. There is no path from one brand's link to another
brand's theme, and no admin-side endpoint lists every brand's theme at
once.

A brand's theme is fetched once per page load (alongside `list`) and never
blocks the dashboard from loading — a missing theme, a malformed
`CLIENT_THEMES` value, or a lookup failure all just mean that client sees
the page's ordinary default look.

### 9a. Brand color (easy tier — no Script Properties edit needed)

For a brand that just wants its own accent color (not a full custom theme),
a teammate can set one directly from "สร้างลิงก์สำหรับลูกค้า" in the admin
view: pick the brand, upload its logo (the browser samples the logo's most
common non-white/black/gray color) or pick a color manually, preview it,
then "บันทึกสีแบรนด์". No code change, no redeploy.

This is stored per brand in its own **`BrandColors`** sheet tab (`Brand`,
`Color`, `SetAt`) — deliberately separate from the Notion-synced `Brands`
tab, which gets fully overwritten on every sync. `getClientTheme_(brand)`
checks `CLIENT_THEMES` first (full control, see 9 above); only if that
brand has no entry there does it fall back to a `BrandColors` row, derived
into a full theme (`deriveThemeFromColor_`) via HSL: the brand/accent
colors and neutral surface tint come from the seed color, while status
semantic colors (info/warn/crit) and body text stay fixed, the same way the
hand-written AIS example above keeps its info/warn/crit colors unrelated to
its own brand green. A brand with neither an entry in `CLIENT_THEMES` nor a
`BrandColors` row still gets `null` — today's default unthemed look.

`getBrandColor`/`setBrandColor` are team (admin) actions — same Task Hub
login as every other admin action, never reachable through a client link.

## 10. Editing a Notion-linked item syncs title/status back to Notion

An item created together with a GEM Capacity Board task (via its
calendar-image import) carries that task's Notion page id in the
`NotionTaskId` column. Editing such an item in Content Planner pushes two
kinds of changes to that Task in Notion too, in the same request — no
separate step needed:

- **Renaming it** (editing "หัวข้อ" and saving) updates the Task's "Name"
  property to match.
- **Changing its Status** updates the Task's "Status" property. Content
  Planner's 8 statuses don't map 1:1 onto Notion's 4 (Not started/In
  progress/Pending/Done), so they collapse:
  - `Draft` → `Not started`
  - `Review`/`Revision`/`Approved`/`Ready` → `In progress`
  - `Posted`/`Scheduled` → `Done`
  - `Cancelled` → Notion's Status is left untouched (there's no matching
    status), but a comment is posted on the Task instead ("ยกเลิกแล้วใน
    ระบบ Content Planner") so whoever's looking at it in Notion isn't left
    wondering why it's stuck wherever it was.

Both are one-way (Content Planner → Notion) and best-effort: if the Notion
API call fails (the task was deleted, the token is missing, Notion is
down), the failure is only logged — the save inside Content Planner itself
always succeeds regardless. An item made directly in Content Planner (no
`NotionTaskId`) has nothing to push to, so editing it only ever touches
Content Planner's own sheet, same as before.

No Script Property to configure — reuses `NOTION_TOKEN` from step 3.

## 11. Team login + tasks from GEM Task Hub

The team side of the planner now uses the **GEM Task Hub login**. Same site, so logging in once in Task Hub covers both pages. The backend checks every team request with Task Hub (`whoami`) and caches a valid check for 5 minutes. For now only the Task Hub pilot list can use the team side. Client links (§8) are unchanged and need no login.

The "งานค้าง" panel now shows tasks from Task Hub; Task Hub is the single source:
- **Team view:** every task of the brand.
- **Client link:** only tasks ticked **"ให้ลูกค้าเห็น"** in Task Hub, with subject, status and due date only. Clients can't tick them off.
- **"+ เพิ่ม":** opens the Task Hub new-task form with the brand already picked.
- **Old follow-ups:** open ones still show to the team under "รายการเดิม" with a "ย้ายไป Task Hub →" button. Tick one off once it has been moved.

One-time setup (in order):
1. Re-paste and deploy GEM Task Hub first (it needs `brandTasks` / `whoami`).
2. In this project, set Script Property `TASK_HUB_API_URL` to the Task Hub `/exec` URL.
3. Run `setupTaskHubLink()`. It creates this project's Task Hub key, stores it as `TASK_HUB_AGENT_KEY`, and logs **only its SHA-256 hash**.
4. In the Task Hub editor, run `registerContentPlannerKeyHash('<member id of the owner>', '<hash>')`. The key itself never leaves this project.
5. Run `setupCapacityBoardKey()`. In the Capacity Board project, create Script Property `CONTENT_PLANNER_SERVICE_KEY` and paste the value of `PLANNER_SERVICE_KEY` from this project into it. Copy it between the two Script Properties pages directly, never through chat or email. The Capacity Board's `bulkCreate` uses this key instead of a login.
6. Deploy this project (Manage deployments → Edit → New version), then re-paste and deploy the Capacity Board.

Error codes the page may show: `AUTH_REQUIRED` (not logged in), `AUTH_INVALID` (login expired or not on the pilot list), `AUTH_NOT_CONFIGURED` (`TASK_HUB_API_URL` missing), `AUTH_UNAVAILABLE` (Task Hub unreachable; try again), `TASKS_NOT_CONFIGURED` (step 3–4 not done).

Note: the old open admin `GET ?action=list|owners|brands|followups` now answers `AUTH_REQUIRED`. Anything that read it without a login must switch to POST with a session.

## Notes

- Reminders now run on two triggers, both installed by `setupReminderTrigger`:
  - `sendDailyReminders` — once a day at **8:15 (Asia/Bangkok)**. Every run
    re-scans three date buckets fresh (due in 2 days / due tomorrow — both
    only if not yet Ready/Approved — / due today regardless of status), so
    it doesn't matter when an item was created or rescheduled: whichever
    bucket it lands in next gets checked the very next morning. Each bucket
    that has items becomes **one LINE Flex ("carousel") message** bundling
    all of them as separate cards, instead of one push per item — up to
    3 messages a day, never more per item than one per bucket.
  - `checkReminders` (🚨 overdue-every-2h nag) exists in the code but its
    trigger is **not installed** — turned off on purpose, to avoid a
    repeating ping on top of the day-of card's own buttons above. Re-enable
    by uncommenting the trigger line in `setupReminderTrigger()` if the
    day-of reminder alone isn't catching overdue items in practice.
  - Items with status **Scheduled** are skipped by `sendDailyReminders` —
    use that status for anything already queued in another tool (e.g. Meta
    Business Suite) so it doesn't get nagged about here.
  - Each rule has a `Sent_*` column per row so it never fires twice for the
    same item.
- Each reminder card has buttons matching what that bucket is chasing:
  2-day/tomorrow cards get **"✅ พร้อมแล้ว"** (→ Status Ready); the day-of card
  gets **"✅ โพสแล้ว"** (→ Posted) and **"📅 ตั้งเวลาโพสไว้แล้ว"** (→ Scheduled, for
  anything already queued in another tool — picking it silences all further
  reminders on its own, since Scheduled is already skipped above). Tapping a
  button fires a LINE postback — it does NOT write to the sheet directly; it
  calls this backend's `doPost` (`action: 'updateStatus'`) so every existing
  side effect (calendar guest sync, `Sent_*` resets on reschedule, etc.)
  still runs exactly as it does from the web UI.

  The LINE OA used here already has its one allowed webhook URL pointed at
  an existing Make.com scenario (**"GEM-PM B: Postback + User ID Capture
  (v4)"**, folder "GEM-PM Meeting Trigger System") that handles unrelated
  GEM-PM automation — LINE only allows one webhook URL per channel, so this
  feature was added as a **3rd route on that same scenario's existing
  router**, not a separate scenario. The new route is gated by its own
  filter (`postback.data` contains `"updateStatus"`, a signature that never
  matches GEM-PM's own `event_id=...&action=...` postback format), so the
  two systems run side by side without touching each other's logic — no
  LINE console change was needed. It also reuses that scenario's existing
  per-OA channel token lookup (`{{10.token}}`) instead of a separate one.

  One placeholder is left to fill in before it works: open that scenario in
  Make → the new route's "Make a request" module (pointed at
  `.../REPLACE_WITH_YOUR_CONTENT_PLANNER_EXEC_URL/exec`) → replace it with
  this backend's real `/exec` URL. No activation step needed — the scenario
  was never deactivated.

  **This Make module has no Task Hub login available to it**, so its request
  must carry **`LINE_STATUS_KEY`** as `serviceKey` in the JSON body (alongside
  `action`/`id`/`status`) — a key scoped to `action=updateStatus` only (never
  bulkCreate/syncBrands/postsByTask, and never any PLANNER_SERVICE_KEY
  capability; see `teamAuth_` in Code.gs). Run `setupLineStatusKey()` once
  from the Apps Script editor, then copy the value from Script Properties
  straight into that module's JSON body — never through chat or email. A
  request with no key/session (the state this silently sat in from
  2026-12-03, when team actions first required a login, until this key was
  added) gets `AUTH_REQUIRED` and changes nothing — the LINE reply still
  shows a canned "✅ โพสแล้ว" confirmation either way, since that text is
  built from the postback data itself, not the backend's actual response, so
  a broken key here will look fine in LINE while silently not updating
  Content Planner. If the button stops updating Content Planner again,
  re-check this key first.

  A tap only sends the button-presser's own device a confirmation reply —
  there's no check that the presser is the item's actual Owner, since
  reminders currently go 1-to-1 per person (not a shared group), so the risk
  of tapping someone else's card is low. Add that check before switching to
  a real shared LINE group.
- `Sent_24h` / `Sent_1h` are retired and no longer used — kept as columns,
  not deleted (removing them would shift every column after them out of
  alignment with existing data). Re-run `setupSheets` and their headers will
  relabel to "(ไม่ใช้แล้ว)" so it's clear in the sheet they're dead; safe to
  ignore otherwise. `Sent_Prep1d` was retired the same way at first but is
  back in active use for the "due tomorrow" bucket above.
- If you already had this backend deployed before this update, just re-paste
  `Code.gs`, run `setupSheets` once more (adds the `Sent_DayOf` column and
  relabels the retired ones above, without touching existing data), and run
  **`setupReminderTrigger`** again too — it replaces the old 15-minute
  `checkReminders` trigger with the new daily 8:15 `sendDailyReminders` one
  (not installed alongside it — the 15-minute trigger is removed, per the
  overdue-nag being turned off above). The next Deploy → Manage deployments
  → New version may prompt you to re-authorize.
- **`ApprovedAt` / `PostedAt`** (last two columns) record, once each, the
  first time an item's Status ever reached "the client approved this"
  (`Approved`, `Ready`, `Scheduled`, or `Posted` — whichever it hits first,
  since an item can skip straight from Review to Ready) and the first time
  it reached `Posted`. They exist as evidence for client-facing KPI
  dashboards that read this sheet via `doGet?action=list` and filter by
  Brand (e.g. AIS Retail Connect's "Posting Execution: โพสต์ครบตามแผนที่
  อนุมัติ 100%", which needs to know the item was actually approved and
  actually posted, not just that `UpdatedAt` changed — `UpdatedAt` moves on
  every edit, so it can't answer "when was this approved" or "was this
  posted on time"). Stamped once and never overwritten — editing an item
  after it's Approved/Posted (fixing a typo, reassigning the Owner, etc.)
  does not move these times, and a client-supplied value for either column
  in a `create`/`update` payload is always ignored; only the backend itself
  sets them, exclusively on an actual Status change. Existing rows created
  before this update simply have both blank — there's no way to know a real
  past approval/post time for those, so nothing is backfilled.
- If you already had this backend deployed before `ApprovedAt`/`PostedAt`
  existed: before re-pasting `Code.gs`, open the Content sheet and confirm
  there is **no other column to the right of `Sent_DayOf`** — `setupSheets`
  always appends new columns at the current end of `COLUMNS`, so anything
  already sitting in that next column would get silently overwritten by the
  new header. If there is something there, stop and sort that out first
  instead of running `setupSheets`.
- **Any client link generated before the "Client links" feature above
  (i.e. anything shaped `?client=1&brand=X` with no `&t=...`) stops working
  the moment this version is deployed** — those links carried no signature
  at all. Set `CLIENT_LINK_SECRET` (step 3) and re-generate + re-send a
  fresh link to every client currently using the old style.
