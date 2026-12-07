# 01 — Existing System Audit (Phase 0)

> **Supporting spec** — หลักฐานจากการตรวจระบบ (2026-12-04) · การออกแบบปัจจุบันอยู่ที่ [Master Design](GEM_OS_MASTER_DESIGN.md) ซึ่งชนะเมื่อขัดกัน

> สถานะ: **ร่างเพื่ออนุมัติ** · ตรวจจาก source code ใน repo + Notion schema + Google Sheets จริง (2026-12-04)
> ป้าย: **[Confirmed]** = เห็นในโค้ด/ข้อมูลจริง · **[Assumption]** = ยังไม่ได้ยืนยัน · **[Open]** = รอเจ้าของตอบ

## 1. ภาพรวมระบบที่มีอยู่

| ระบบ | ที่อยู่ | บทบาท | ข้อสังเกต |
|---|---|---|---|
| NinaAgent Hub frontend | `index.html`, `app.js`, `task-hub.*`, `content-planner.html` | GitHub Pages, origin `https://ninadigital2-del.github.io`, path `/NinaAgent-Hub/` [Confirmed] | **ไม่มี** manifest / Service Worker / PWA ใด ๆ [Confirmed] |
| GEM Task Hub API | `GEM_Task_Hub_API/` → `dist/TaskHubAPI.gs` | GAS, POST เดียว `{action,data,session\|agentKey,requestId}` | มี session login (Google Sign-In → server session), agent key, idempotency ledger, Activity log, reconcile, jobs [Confirmed] |
| Notion — GEM Task Hub DB | `TASK_HUB_DB_ID` | งาน non-deliverable (Task Hub) | Source ของ task = `Hub` หรือ `Hermes` [Confirmed `TaskService.js:511`] |
| Notion — Tasks DB (Projects Manager) | `2e69dccd181d81df8919fbacf921c7d5` | งานผลิต/deliverable ของ PM | มี `Graphic Assignee`, `Estimated Hour`, `Job Number`, `Work Type`, `Work By`, `Reminder Date` [Confirmed] |
| GEM Team Member | Notion `092e35e9…` | identity กลาง | Task Hub ตรวจ `Active` ทุก request (cache 5 นาที) [Confirmed `Principal.js:75`] |
| GEM Capacity Board | `GEM_Capacity_Board/` | GAS web app: มอบงานกราฟิก, capacity, PM Status Board, **import ปฏิทินจากรูปด้วย Gemini** | เขียนทั้ง Notion Tasks **และ** ชีทส่วนตัวของดีไซเนอร์ [Confirmed `writeToPersonSheet`] |
| GEM Review Queue | `NinaAgent_Hub/GEM_Review_Queue/` | GAS sync สถานะรีวิว Master Sheet ↔ ชีทส่วนตัว | hardcode รายชื่อ + Sheet ID ซ้ำกับ Capacity Board [Confirmed] |
| Meeting → Notion Agent | `คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/` | **Web capture หลาย input ครบ flow อยู่แล้ว**: เสียง/รูป-ลายมือ/PDF/Word/GDoc/ข้อความ-แชท LINE → Gemini → จับคู่ Project (exact/uncertain/new) → Review/Edit → สร้าง Project + Production Task (ไม่ assign) — ดู §8.2 | ใช้กติกา Project/Task เดียวกับ Capacity Board (`CapacityStandards.js` mirror) [Confirmed] |
| Content Planner / Social Media Assistant | `Content_Planner_GAS/`, `Social_Media_Assistant_GAS/` | GAS + Gemini (`callGeminiUniversal`) | — |
| LINE (ปัจจุบัน) | Make blueprints ใน `Agent แจ้งเตือน/` | Make: Notion → Gemini → LINE | OA เดิมผูก Make; ยังไม่มี LINE identity ที่ verify แล้ว |
| Hermes | `tools/hermes-taskhub/` | optional personal assistant ผ่าน agent key | ไม่ใช่ dependency |
| Cloudflare | — | **ยังไม่มีการตั้งค่าใด ๆ ใน repo** [Confirmed: ไม่พบ wrangler.toml / worker] | — |

## 2. Authentication ที่มีอยู่ [Confirmed]
- ผู้ใช้: Google Sign-In → `login` → Task Hub ออก **session token** (เก็บเฉพาะ SHA-256 ฝั่ง server, idle 4 ชม. / absolute 12 ชม.) → frontend เก็บใน `localStorage.th_session` และใช้ร่วมกันทุกหน้า (Task Hub, Content Planner)
- `whoami` (session only) คืน `{memberId, name, role…}` → **ใช้เป็นจุดยืนยันตัวตนให้ Cloudflare Worker ได้ทันที ไม่ต้องแก้ GAS**
- Agent: `agentKey` (เก็บ hash ใน `AGENT_KEYS`) + `allowedActions` + ผูก member
- ข้อจำกัด: `MAX_PAYLOAD_BYTES = 32768` → **ส่งไฟล์เสียง/รูปผ่าน Task Hub API ไม่ได้** ต้องมี gateway แยกสำหรับ media [Confirmed `Config.js`]
- GAS `doPost` อ่าน HTTP header ไม่ได้ → ตรวจ `X-Line-Signature` เองไม่ได้ [Confirmed, platform limit]

## 3. Notification logic ที่มีอยู่ [Confirmed]
| ที่ | ทำอะไร | ช่องทาง |
|---|---|---|
| `Jobs.dailyCheck` | Inbox ค้าง / ยังไม่รับทราบ → ส่ง **ID เท่านั้น** (ไม่ส่ง subject เพราะอาจเป็นความลับ) | Email (`TRIAGE_ALERT_EMAILS`) |
| `Jobs.watchdog` / `alert` | job หยุด / trigger หาย | Email admin |
| `Jobs.reconcile` (รายชั่วโมง) | ตรวจ **การแก้ใน Notion โดยตรง** (`editedOutsideHub`), ledger ค้าง, duplicate | log + email |
| Review Queue / Make | แจ้งงานรอรีวิว (`LINE Alert Sent`) | LINE ผ่าน Make |
| Rules.computeFlags | `unacknowledged`, `staleInbox`, overdue ฯลฯ คำนวณสด | — (ใช้บน board) |

**ข้อสรุป:** business rules ของการเตือน (ใครควรถูกเตือนเมื่อไร) **มีอยู่แล้วใน GAS** — สิ่งที่ขาดคือ "ช่องทางส่ง" ที่ไม่ใช่อีเมล → Notification Engine ควรรับ event ที่ GAS ตัดสินแล้ว ไม่ต้องคำนวณ rule ซ้ำ

## 4. Reuse Map — Multimodal Task Capture (เป้าหมายใช้งานเร็วที่สุด)

| ส่วน | นำมาใช้ต่อได้เลย | ต้องปรับ | สร้างใหม่ |
|---|---|---|---|
| สร้าง task + idempotency + permission | `createTask` ของ Task Hub (requestId, ledger, lock) | — | — |
| ยืนยันตัวตนผู้ใช้ | session + `whoami` | — | Worker เรียก `whoami` |
| ฟอร์มยืนยัน/แก้ร่าง | drawer/form ของ `task-hub.js` (owner/brand/due dropdown) | ทำเป็น "การ์ดร่าง" หลายใบ | UI capture (อัดเสียง, เลือกไฟล์, วาง screenshot) |
| ถอดเสียงภาษาไทย | prompt + MIME rules ใน `MeetingInputs.js` | ~~ย้ายไปอยู่ใน Worker~~ → **แก้ไข 2026-12-06: ทั้ง flow capture บนเว็บมีอยู่แล้วใน Meeting Agent — ดู §8.2 และ CR-1** | — |
| รูป → รายการงาน (structured) | `analyzeCalendarImage` + `normalizeCalendarImport_` + retry/fallback model ใน Capacity Board | เปลี่ยน schema เป็น task draft + `workType` | — |
| ย่อรูปฝั่ง browser | `prepareCalendarImage` (Capacity Board client) | copy มาใช้ | — |
| Gemini API key | มีใช้อยู่แล้วใน GAS หลายตัว | ออก key ใหม่สำหรับ Worker (แยกสิทธิ์/แยกงบ) | — |
| เรียก Gemini | — | — | Worker `gem-intake` |

**ผลสำคัญ:** Phase แรกของ Multimodal Capture **ไม่ต้องแก้ GAS / ไม่ต้อง re-paste Apps Script** — Worker ทำแค่ "แปลงเป็นร่าง" แล้ว browser เรียก `createTask` เดิมด้วย session ของผู้ใช้เอง (สิทธิ์และ audit เหมือนสร้างเองทุกอย่าง)
ข้อเสียเดียว: Source ใน Notion จะเป็น `Hub` (แยก capture rate ไม่ได้) → แก้ด้วย GAS change เล็ก ๆ ภายหลัง (`source = 'Intake'`) — [Proposed, Phase 3]

## 5. Reuse Map — Notification

| ส่วน | สถานะ |
|---|---|
| Event source (task assigned/completed ฯลฯ) | GAS `TaskService` write paths + Activity log — **ต้องเพิ่ม Outbox** (GAS change) |
| Scheduled rules (due today, overdue, ack SLA) | `Rules.computeFlags` + `Jobs` — ใช้ต่อ, เพิ่มการส่ง event |
| ตรวจการแก้ใน Notion โดยตรง | `Jobs.reconcile` มีอยู่แล้ว (ช้าสุด ~1 ชม.) |
| Deep link ไปที่ task | `task-hub.html#task=HUB-xx` มีแล้ว + server ตรวจสิทธิ์ทุกครั้งที่เปิด |
| PWA / Service Worker / Push | **ไม่มี — สร้างใหม่** |

## 6. งานผลิตกราฟิก (ชีทงานกราฟิก) — สิ่งที่พบ [Confirmed]
รายละเอียดและข้อเสนอออกแบบใหม่อยู่ใน [06_GRAPHIC_PRODUCTION_REDESIGN.md](06_GRAPHIC_PRODUCTION_REDESIGN.md)

- ชีทส่วนตัว 7 ไฟล์ (จ๊ะเอ๋, อุ้ม, กิ๊บ, เป้, โชกุล, ท้อป, โอม) ใช้มาตั้งแต่ ≥ ม.ค. 2024 — **1 แถว = ดีไซเนอร์ × วัน × ชิ้นงาน** (เป็นทั้งตารางงานและ timesheet: `Hr`, `Check`, `Actual`) และมีคำเตือน "ห้ามแทรกบรรทัด เพราะสูตรจะเพี้ยน"
- `GEM_Graphic_Master` รวมด้วย IMPORTRANGE (RAW DATA ~7,800 แถว) + VIEW/SUMMARY + `AD_REVIEW_QUEUE` (สถานะรีวิว, รอบแก้, LINE alert)
- งานเดียวกันถูกบันทึก **3 ที่**: Notion Tasks (Job) → ชีทส่วนตัว (แถวรายวัน) → Master/Review Queue → ขัดหลัก "No double entry"
- Capacity Board ตัดสี capacity จาก **จำนวนแถวงานที่เปิดอยู่** (>3 เหลือง, >8 แดง) → ขัดหลัก Master Brief "ห้ามใช้จำนวน task เป็น capacity" ทั้งที่ข้อมูลชั่วโมง (`Hr`, `Estimated Hour`) มีอยู่แล้ว

## 7. Security findings ที่เจอระหว่างตรวจ (นอก scope แต่ต้องรายงาน)
> รหัส **SEC-x** = ช่องโหว่ (ไม่เกี่ยวกับงาน S-0/S-1 ใน Roadmap)

| # | เรื่อง | ความรุนแรง | ข้อเสนอ |
|---|---|---|---|
| SEC-1 | Capacity Board ไม่มีการตรวจตัวตนเลย: `appsscript.json` = `ANYONE_ANONYMOUS` + `USER_DEPLOYING` [Confirmed] · ช่องทางเรียกมี 2 ทาง: `doPost` (10 action) **และ `google.script.run`** ที่หน้าเว็บใช้จริง (handleCreateTask, handleAssign, handleDeleteTaskPermanently, handleDeleteNotionTask, bulkUpdateStatus ฯลฯ — ทุก function ที่ไม่ลงท้าย `_` เรียกได้) · URL อยู่ใน `index.html` สาธารณะ | สูง | S-0: ต้องตรวจทั้งสองทาง ไม่ใช่แค่ `doPost` → **แก้ในโค้ดแล้ว 2026-12-07** (ทุก endpoint ตรวจ session, function อื่นเป็น private `_`, GET JSON ปิด) — **re-paste + ทดสอบผ่าน 2026-12-07 ✅** |
| SEC-2 | GitHub Pages origin `ninadigital2-del.github.io` ใช้ร่วมกับ **ทุก repo** ของบัญชีนี้ → `localStorage.th_session` และ Service Worker ในอนาคตแชร์ origin กับ repo อื่น | กลาง | [Open Q-N1] พิจารณา custom domain ก่อน rollout Web Push |
| SEC-3 | รายชื่อ/Sheet ID ดีไซเนอร์ hardcode ใน 2 โปรเจกต์ | ต่ำ (maintenance) | แก้ไปพร้อม redesign งานผลิต |
| SEC-4 | Meeting Agent `ANYONE_ANONYMOUS` + `USER_DEPLOYING` [Confirmed] → ใครมี URL เรียก `meetingCreate` (สร้าง Project/Task) และ `meetingUploadFile` (เขียน Drive) ได้ · URL อยู่ใน `index.html` | สูง | ใช้วิธีเดียวกับ S-0 (Task Hub session) |

## 8. Deep Audit — Module ที่กำลังพัฒนา (2026-12-06, ตาม Existing System Awareness & Reuse Policy)

ตรวจเชิงลึกเฉพาะ module ที่ Workstream Capture / Web Push จะต่อยอด — ไม่ทำ audit ใหม่ทั้งระบบ

### 8.1 Coverage ของเอกสาร Audit เดิม
| หัวข้อที่ต้องครอบคลุม | ก่อน (§1–7) | เพิ่มใน §8 |
|---|---|---|
| Existing Applications & Modules | ✅ §1 | แก้บทบาท Meeting Agent |
| Functional Capabilities | ⚠️ บางส่วน — **พลาด capture flow ของ Meeting Agent และ Calendar Import ของ Capacity Board** | §8.2–8.3 |
| Business Logic & Validation | ⚠️ Task Hub เท่านั้น | §8.2–8.3 |
| Existing User Workflows | ❌ | §8.2–8.3 |
| Database Schema & Relationships | ⚠️ Tasks DB บางส่วน | §8.4 |
| APIs & Reusable Functions | ⚠️ | §8.5 |
| Authentication & Permissions | ✅ Task Hub · ⚠️ GAS อื่น | §8.6 + SEC-1 (แก้), SEC-4 (ใหม่) |
| Dependencies between Modules | ❌ | §8.7 |
| Known Limitations | ⚠️ | §8.8 |

### 8.2 Meeting → Notion Agent (GAS แยกโปรเจกต์ — เจ้าของกำหนด 2026-11-17 ว่าไม่รวมกับ Capacity Board)
**Workflow ผู้ใช้ [Confirmed `Index.html`, `MeetingAnalyze.js`, `MeetingInputs.js`]**
1. ใส่ข้อมูลหลายแหล่งพร้อมกัน: ลากไฟล์ (≤ 8 MB ผ่าน `google.script.run`) หรือวางลิงก์ Google Drive (≤ 48 MB) · ชนิด: เสียง (m4a/mp3/wav/aac/ogg/flac), **รูป / โน้ตลายมือ / screenshot**, PDF, Word, Google Doc, ข้อความ/แชท LINE
2. Gemini 2.5 Flash ถอดเป็นข้อความ (inline ≤ 10 MB, ใหญ่กว่านั้นใช้ Files API แล้วลบไฟล์) — prompt ห้ามเดา ใส่ `[ฟังไม่ชัด]` / `[อ่านไม่ออก]`
3. วิเคราะห์เป็น **Projects + Sub Tasks** โดยส่งรายชื่อ Project ที่เปิดอยู่, Brand, PM Owner, Work Type ให้ AI · คำบอกเวลาสัมพัทธ์นับจากวันที่ประชุม
4. `meetingNormalize_` ตรวจซ้ำฝั่ง server: Project ต้องชื่อตรงเป๊ะจึงเป็น `exact` (ไม่งั้นลดเป็น `uncertain`), Brand/Owner ต้องอยู่ในรายการ, Work Type ไม่รู้จัก → `General`, วันที่ต้อง valid
5. หน้า Review: แก้ทุกช่อง · `uncertain` ต้องเลือก Project หรือ "สร้างโปรเจกต์ใหม่" ก่อนส่ง · ฟอร์ม Project ใหม่ (Brand, PM Owner, Service Type, Contacts, Scope Items) เหมือน Capacity Board
6. `meetingCreate`: สร้าง Project ด้วย `createNotionProject` (กติกาเดียวกับ Capacity Board) + Production Task ใน Tasks DB `2e69dccd…` พร้อม `applyWorkTypeDefaults_` · **ไม่ assign Graphic และไม่เขียนชีท โดยตั้งใจ — PM assign ที่ Capacity Board** · ส่งซ้ำไม่สร้างซ้ำ (`_syncId` / `notion_page_id` → PATCH)
7. เก็บ transcript ใน Drive โฟลเดอร์ `Meeting Agent Uploads/<วันที่ ชื่อ>`

**ข้อสรุปสำคัญ:** Web Capture หลาย input → งานผลิตรอ assign **มีอยู่แล้ว** · สิ่งที่ยังไม่มี: แยกงานติดตาม → Task Hub, ตรวจงานซ้ำกับงานที่เปิดอยู่, authentication, โหมดบันทึกสั้น (ไม่ใช่ประชุม), อัดเสียงในเบราว์เซอร์

### 8.3 GEM Capacity Board
| Workflow | การทำงานจริง [Confirmed `Code.js`] |
|---|---|
| Create Task | ชื่อ, Work Type, Due, Brief link (ต้อง http/https), **Project: เลือกเดิม / สร้างใหม่ / เว้นว่าง → Bot Inbox ของ PM ที่เลือก** · Graphic Assignee ไม่บังคับ (ว่าง = คิว "งานรอ assign") · Status `Not started` |
| Select Existing Project | `getNotionProjects`: Projects DB ที่ไม่ Done/Archived และไม่ใช่ Service Type "Brand Management" |
| Create New Project | `createNotionProject`: Brand → relation + Contacts (เลือกเอง) → Company rollup · Scope Items จาก Scope Baseline ของแบรนด์ · Service Type (default Content/Graphic) · Owner = `PM - <ชื่อเล่น>` จาก GEM Team Member (Role PM + Active) · ใช้ Notion template |
| Assignment | `handleAssign`: ตั้ง `Graphic Assignee` ใน Notion + เขียนแถวในชีทส่วนตัว (`writeToPersonSheet`) · relocate/unassign/markDone/edit/delete ทำทั้งสองที่ |
| Bot Inbox | Project ต่อ PM (relation `Bot Inbox Project` ใน GEM Team Member) สร้างอัตโนมัติครั้งแรก — ใช้เฉพาะเมื่อไม่เลือก Project |
| Calendar Import (AI) | รูปปฏิทินคอนเทนต์ → Gemini (3.1 flash-lite, fallback 2.5) → แถวงาน → เลือก/สร้าง Project → สร้าง Task หลายรายการ (ไม่ assign) + ส่งโพสต์เข้า Content Planner (`bulkCreate` + service key) · กันซ้ำ: Project ชื่อตรงใช้ของเดิม, retry ไม่สร้าง Task ซ้ำ |
| Defaults | `WORK_TYPE_DEFAULTS_`: Work Type → Work By / Task Type / Financial Risk (ไม่เดาถ้าไม่อยู่ในตาราง) |
| Capacity | นับจำนวนแถวงานเปิด (>3 เหลือง, >8 แดง) |

### 8.4 Schema & Relationships (ที่ Capture ใช้)
| DB | ID | Relation สำคัญ |
|---|---|---|
| Production Tasks | `2e69dccd181d81df8919fbacf921c7d5` | Project → Projects · Owner / Brand Name = rollup จาก Project · Job Number = formula |
| Projects | `2e69dccd181d81fabee1e65a00e86e72` (data source `2e69dccd-181d-81d0-83af-000b1fd9260b`) | Brand, Contacts, Scope Item, Service Type · Owner = multi-select `PM - <ชื่อเล่น>` |
| GEM Team Member | `092e35e997424e4a9b20d7df03c31dc6` | Role, Active, ชื่อเล่น, Bot Inbox Project, LINE_Identities |
| Scope Baseline | `0e9b74ddce4747078198a3a9d9228459` | ต่อ Brand |
| GEM Task Hub | `TASK_HUB_DB_ID` (Script Property) | Owner/Brand/Activity ผ่าน Task Hub API เท่านั้น |

### 8.5 Reusable Functions (ห้ามเขียนซ้ำ)
| ความสามารถ | ใช้ของเดิม |
|---|---|
| ถอดเสียง/รูป/PDF/Word เป็นข้อความ | `meetingGeminiTranscribe_`, `meetingGeminiUpload_`, `meetingKindFromMime_` |
| AI แยก Project/Task + normalize | `meetingBuildSystemPrompt_`, `meetingNormalize_` |
| สร้าง Project / Task ตามกติกาบอร์ด | `createNotionProject`, `applyWorkTypeDefaults_`, `handleCreateTask`, `meetingCreate` |
| รายการ Project/Brand/PM/Scope/Contacts | `getNotionProjects`, `getNotionBrands`, `getProjectOwnerOptions`, `getScopeItemsForBrand`, `getContactsForBrand` |
| สร้างงานติดตาม | Task Hub `createTask` (session หรือ agent key; delegate `actAs` จาก A-1) |
| ย่อรูปฝั่ง browser | `prepareCalendarImage` |
| ส่งโพสต์เข้า Content Planner | `pushPostsToContentPlanner` |

### 8.6 Authentication & Permissions
| Module | ปัจจุบัน |
|---|---|
| Task Hub API | Google Sign-In → session (hash) · Principal ตรวจ Active/pilot/Role ทุก request · agent keys + delegate |
| Content Planner | ทีมใช้ Task Hub session (PR #95) · ลูกค้าใช้ลิงก์ · import ใช้ service key |
| Capacity Board | Task Hub session ผ่าน Hub (S-0, 2026-12-07) · แก้/ลบ = PM/COO/CEO · log การกระทำ |
| Meeting Agent | ไม่มี (SEC-4) |
| Content Performance | static Web Approval Code |

### 8.7 Dependencies ระหว่าง Module
- `CapacityStandards.js` (Meeting Agent) = **สำเนา** ของกติกา Capacity Board — แก้ที่หนึ่งต้องแก้อีกที่ (ความเสี่ยง Single Business Logic)
- Capacity Board → Content Planner (`CONTENT_PLANNER_API_URL` + service key)
- Capacity Board / Review Queue → ชีทส่วนตัว 7 ไฟล์ (Sheet ID hardcode ทั้งสองที่)
- ทุกตัว → Notion โดยตรงด้วย `NOTION_API_KEY` ของตัวเอง · Task Hub → Notion ผ่าน `TaskService` เท่านั้น
- Hub `index.html` → URL ของ GAS ทุกตัว

### 8.9 QT Intelligence & Workflow Templates (ตรวจ 2026-12-07 ตาม Requirements Addendum)

**QT (ใบเสนอราคา) — มีอยู่แล้ว [Confirmed]**
| ส่วน | อยู่ที่ไหน | ใช้ซ้ำได้ |
|---|---|---|
| ข้อมูล QT แยกบรรทัด | Notion **Scope Baseline** (`0e9b74dd…`) — คำอธิบาย DB: "รายการงานที่สัญญากับลูกค้าตามใบเสนอราคา (FlowAccount)" · ฟิลด์: Item, Item Type (Deliverable/Retainer/Service/Ads), QT No., Line No., Quote Name, Quote Date, Client PO, Period, Target Month, Target / เดือน, Target รวม, Platform Target, งานเพิ่ม, Source (Quotation/Manual), Closed (Override), Status/Progress/Alert (formula) | ✅ อ่านอย่างเดียว |
| อ่าน QT ตามแบรนด์ | Capacity Board `getScopeItemsForBrand(brandId)` — กรอง Service/Ads, ปิดแล้ว, Retainer นอกช่วง; เรียง Retainer ก่อน → QT No. ใหม่→เก่า · Meeting Agent `meetingBrandOptions` ใช้แบบเดียวกัน | ✅ |
| ผูก QT กับ Project | `createNotionProject(..., scopeItemIds, ...)` → Projects.`Scope Item` relation · UI เลือกได้หลายบรรทัด + "ไม่อยู่ในใบเสนอราคา / ยังไม่มี QT" · ถ้าไม่ผูก → confirm "งานจะไม่ถูกนับเข้าเป้าลูกค้า" | ✅ |
| ติดตามเป้าเทียบส่งจริง | Scope Baseline views: Retainer Tracker, Scope Gap, งานนอก Scope, Ads Tracker | ✅ (ไม่แตะ) |
| **ตัวนำ QT จาก FlowAccount เข้า Scope Baseline** | **COO นำเข้าเองผ่าน Claude + FlowAccount connector** (ยืนยัน 2026-12-07) — ไม่มีระบบอัตโนมัติ · GAS เข้าถึง connector ไม่ได้ | ✅ Capture อ่านจาก Scope Baseline อย่างเดียว · QT ที่ยังไม่นำเข้า → แสดง "ยังไม่มี QT ในระบบ" ให้เลือก "ไม่มี QT" หรือแจ้ง COO นำเข้า |
| อ่านไฟล์ QT (PDF) โดยตรง | ไม่พบ — แต่ Capture อ่าน PDF ได้อยู่แล้ว (Gemini) | ใช้เป็นบริบทเท่านั้น ห้ามเขียน Scope Baseline |

**Workflow Templates / SOP — มีอยู่แล้ว [Confirmed]**
| ส่วน | อยู่ที่ไหน | สถานะ |
|---|---|---|
| Service Type DB (`2e89dccd…`) | 11 ประเภท (Campaign Execution, Influencer & KOL, Content / Graphic Design Production, Ads & Performance, Branding & Strategy Planning, Event & Roadshow, Website & Digital Asset, Brand Management, Media Support, E-Commerce Management, Affiliate) — relation `SOPs` | ✅ |
| Service Type SOPs (`collection://2e69dccd-181d-811f-…`) | 1 SOP ต่อ Service Type · มีหัวข้อ "Core Steps" เป็นขั้นตอนเลขข้อ + "Critical Points" checklist | ⚠️ ส่วนใหญ่ **Draft** (Review 2: Influencer & KOL, Ads & Performance) |
| Project template ใน Notion | Default "Brand - Project - Descriptor - (Year)" (Client Brief + Graphic Brief + checklist + Tasks view) · "(Clients) - Brand Management (yyyy)" · `createNotionProject` ใช้ `template: default` อยู่แล้ว | ✅ |
| Project Management Master SOP | GEM SOP Library — Standard Workflow 10 ขั้นตอน "แตก Task ครบทุกขั้นตอน" | ✅ อ้างอิง |
| Work Type defaults | `WORK_TYPE_DEFAULTS_` (Work By / Task Type / Financial Risk) | ✅ |
| Task template / dependency engine | **ไม่มี** | — |

**Project ที่ผูก QT หลายบรรทัด (ตรวจ 2026-12-07):** Projects ทั้งหมด 119 · ผูก QT 28 (เปิดอยู่ 16) · **ผูกหลายบรรทัด 4 (เปิดอยู่ 2: BI Stop Rabies 5 บรรทัด, SPM BeautyPro×VPN 2 บรรทัด)** — ทั้งหมดเป็น **Deliverable** ไม่มี Retainer → ตอนนี้ **โควตารายเดือนไม่นับซ้ำ** แต่ Task Count/Progress ของแต่ละบรรทัดนับ Task ทั้ง Project (ไม่แยกต่อบรรทัด) · ข้อสังเกต: ผูก QT แค่ 24% ของ Project
→ ไม่แก้ schema ตอนนี้ · Capture เตือนเมื่อจะผูก **Retainer** กับ Project ที่ผูกบรรทัดอื่นอยู่แล้ว (กันปัญหานับซ้ำเกิดใหม่) · Backlog F-43

**ตรวจคุณภาพ SOP ทั้ง 11 ตัว (2026-12-07) — ใช้ได้ทั้งหมด** (โครงเดียวกัน: Core Steps 5–7 ข้อ + Critical Points) ข้อสังเกต:
| SOP | ข้อสังเกต | ผลต่อ AI |
|---|---|---|
| ทุกตัว | เป็นขั้นตอนระดับ Project ไม่ใช่ระดับชิ้นงาน — ถ้าใช้กับโพสต์ชิ้นเดียวจะได้ 6 Task (เกินจริง) | กฎ D-049 (1) |
| Content Production (2.4), Brand Management (2.3), Campaign Execution (4.1–4.3) | มี meta-step "Assign งานให้ทีม Creative" / "เปิด Project ตาม Template" / "แตก Task" — ซ้ำกับสิ่งที่ Capture/Capacity Board ทำ และ Assign ต้องทำใน Capacity Board | ตัดออก D-049 (2) |
| Brand Management (4), E-Commerce (4), Ads (5), Affiliate (3) | ขั้นตอนต่อเนื่อง (Monitoring / ตอบแชท / Optimize) ไม่ใช่งานครั้งเดียว | checklist D-049 (3) |
| Media Support (2.4) | "Confirm และออกใบเสนอราคา" — ไม่ชัดว่าเป็น QT ลูกค้า (งานขาย/บัญชี ควรมีก่อนเปิด Project) หรือ QT จาก Media | ⚠️ ไม่เสนอเป็น Task จนกว่า COO แก้ถ้อยคำ |
| Influencer & KOL (4 → 5) | "ส่งสินค้า" มาก่อน "แนบบรีฟ/สรรพคุณ" — ควรส่งบรีฟก่อนหรือพร้อมสินค้า | เสนอลำดับ 5 ก่อน 4 |
| Ads & Performance | Owner = Ads Specialist แต่เนื้อหาบอกผู้รับผิดชอบ = PM | ไม่กระทบ (AI ไม่เดา Owner) |
| Event & Roadshow | Criticality = Low ทั้งที่งาน Event เสี่ยงสูง (หน้างาน, supplier, งบ) | แนะนำ COO ปรับเป็น High |
| E-Commerce Management | รวม Store Setup + Management ใน SOP เดียว | D-049 (4) — ไม่ต้องแยก SOP ตอนนี้ |
| **ไม่มี SOP** | **Client Onboarding**, Monthly Reporting แยก (อยู่ในขั้นสุดท้ายของหลาย SOP), Video Production (อยู่ใน Content Production) | Client Onboarding = gap → AI ไม่เสนอ (Backlog F-42) |

**ข้อสรุป:** ไม่ต้องสร้าง QT Reader, Template DB หรือ Workflow Engine ใหม่ — Capture อ่าน Scope Baseline + SOP Core Steps ของ Service Type ที่เลือก แล้วให้ AI เสนอ (ดู D-046/D-047 Proposed)

### 8.8 Known Limitations
- `google.script.run` ส่งไฟล์ใหญ่ไม่เสถียร (Meeting Agent จำกัด 8 MB, ใหญ่กว่านั้นใช้ Drive) · GAS ทำงานได้ ≤ 6 นาทีต่อครั้ง
- Meeting Agent สร้างทุก sub task ลง Production Tasks DB รวมถึง Work Type `General` / `Operation` / `Project Management` ซึ่งอาจเป็นงานติดตาม (ขัด D-002/D-003 — ดู Status C-19)
- ไม่มีการตรวจงานซ้ำกับงานที่เปิดอยู่แล้ว (กันซ้ำเฉพาะการกดส่งซ้ำในรอบเดียว)
- Capacity คิดจากจำนวนแถว ไม่ใช่ชั่วโมง
- Gemini key ของ GAS เดิมยังไม่ยืนยันว่าเป็น paid tier [Open — B-5]
