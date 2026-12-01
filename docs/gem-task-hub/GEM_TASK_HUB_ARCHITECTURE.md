# GEM Task Hub — B. Proposed V1 Technical Architecture

**สถานะ:** Draft รออนุมัติ (ยังไม่สร้าง Database / ไม่แก้ production code / ไม่ deploy)
**อ้างอิง:** Development Brief "GEM Task Hub — Zero Lost Tasks" และ `GEM_TASK_HUB_AUDIT.md`

---

## 1. ภาพรวม (1 ประโยค)

เพิ่ม **GAS โปรเจกต์ใหม่ 1 ตัว (Task Hub API)** ที่เป็นทางเดียวในการอ่านและเขียน **Notion DB ใหม่ 1 ตัว (GEM Task Hub)** และเพิ่ม **หน้า static ใหม่ 1 หน้า (`task-hub.html`)** ใน NinaAgent Hub ส่วน Hermes เป็น client อีกตัวที่เรียก API เดียวกัน ไม่มี server, framework หรือค่าใช้จ่ายรายเดือนเพิ่ม

```
 ┌──────────────── Clients ────────────────┐
 │  NinaAgent Hub (GitHub Pages)            │
 │   └ task-hub.html  ── Google Sign-In ─┐  │
 │  Hermes (COO) ── per-agent API key ──┐│  │
 │  [Phase 5] LINE / Meeting Agent ─────┤│  │
 └──────────────────────────────────────┼┼──┘
                                        ▼▼  POST text/plain JSON
 ┌───────────── Task Hub API (GAS, new project) ─────────────┐
 │ Router ─► Auth (verify identity, map → Team Member)        │
 │        ─► TaskService (actions) ─► Rules (pure, flags)      │
 │        ─► NotionRepo (only code that calls Notion)          │
 │        ─► Logs (Intake / Activity / Reminder / Error)       │
 │ Jobs (time triggers): 08:15 daily check · nightly reconcile │
 └───────────┬───────────────────────────────┬────────────────┘
             ▼                               ▼
   Notion: GEM Task Hub DB           Google Sheet: Task Hub Logs
   (Single Source of Truth)          (logs + config, ไม่ใช่ master)
   ↔ relations: GEM Team Member, Brands, Projects, Tasks
```

## 2. Components

| Component | เทคโนโลยี | หน้าที่ | ไม่ทำ |
|---|---|---|---|
| `task-hub.html` (+ `task-hub.js`, `task-hub.css`) | Static HTML/JS แบบเดียวกับ Content Planner | Morning Board, Team Accountability, Task Views, Quick Capture, Task Detail drawer | ไม่เก็บ secret, ไม่ตัดสิน business rule, ไม่แสดงผลสำเร็จก่อน API ตอบ |
| Task Hub API | GAS web app ใหม่ (`GEM_Task_Hub_API/`) timezone `Asia/Bangkok` | Service Layer ตาม brief §5 ทุก action | ไม่แตะ Tasks DB นอกจากอ่าน/ผูก relation |
| Rules engine (`Rules.js`) | ฟังก์ชัน pure ไม่มี I/O | คำนวณ Attention Flags และ validate การเปลี่ยนสถานะ (R01–R10) | ไม่ใช้ AI |
| Jobs (`Jobs.js`) | GAS time-driven triggers | 08:15 daily exception check + alert · 02:00 reconciliation · health check | V1 ยังไม่ส่ง LINE |
| Notion DB "GEM Task Hub" | Notion | สถานะ Commitment ทั้งหมด | ไม่เก็บ log |
| Log Sheet "GEM Task Hub — Logs" | Google Sheet ของบัญชีที่ deploy | 4 tabs log + tab `Config` | ไม่ใช่ master ของ task |
| Hermes adapter | ขึ้นกับ B1 | แปลงภาษาธรรมชาติ → structured payload → API | ไม่เขียน Notion ตรง |

**ทำไมเป็นโปรเจกต์ GAS ใหม่ ไม่ใส่ใน Capacity Board:** แยก failure domain, แยก permission (Capacity Board เปิดแบบ anonymous), และ Capacity Board `Code.js` ใหญ่และเปราะอยู่แล้ว (Audit §6) → บันทึกเป็น ADR-002

## 3. Data Flow หลัก

**Quick Capture (Hub)**
1. ผู้ใช้กรอก Subject → frontend สร้าง `requestId` (UUID) ก่อนส่ง และเก็บไว้ใน memory จนกว่าจะได้คำตอบ
2. `POST {action:"createTask", requestId, session, data}`
3. API: verify session → map เป็น Team Member → lock → เช็ก `requestId` ซ้ำ (cache → Notion `Request ID`) → validate → สร้าง page → เขียน Intake + Activity log → คืน `{ok:true, task:{taskId:"HUB-123", …}}`
4. Frontend แสดง "บันทึกแล้ว HUB-123" **จาก response จริงเท่านั้น** ถ้า timeout ให้ retry ด้วย `requestId` เดิม (ไม่เกิดงานซ้ำ)

**Morning Board**
1. `POST {action:"getBoard"}` → API query Task Hub DB เฉพาะงานที่ยังไม่ปิด (paginate) + Done/Cancelled 7 วันล่าสุด
2. `Rules.computeFlags(task, now, config)` ต่อทุกงาน → นับ summary ต่อ card และต่อ Owner
3. Cache ผลลัพธ์ 60 วินาที (CacheService) cache ล้างทันทีเมื่อมีการเขียน
4. ถ้า Notion error → คืน `{ok:false, error}` และหน้า Board แสดง "โหลดไม่สำเร็จ" **ไม่แสดงตัวเลขเก่าเป็นตัวเลขปัจจุบัน**

**Hermes:** เหมือน Quick Capture แต่ auth ด้วย API key ที่ผูกกับ Team Member 1 คน และใช้ action ได้เฉพาะที่ allowlist ไว้

## 4. Database Schema — Notion "GEM Task Hub"

ปรับจาก brief §8 ตามที่พบใน Audit · ✱ = ระบบเขียนเอง ผู้ใช้ไม่ต้องกรอก · ★ = เพิ่มจาก brief

| Property | Type | หมายเหตุ |
|---|---|---|
| Subject | Title | บังคับอย่างเดียวตอน capture |
| Task ID | Unique ID prefix `HUB` ✱ | แสดงเป็น `HUB-123` ไม่ชนกับ Task ID ของ Tasks DB |
| Status | Status | To-do: **Inbox**, **Open** · In progress: **In Progress**, **Waiting** · Complete: **Done**, **Cancelled** |
| Owner | Relation → GEM Team Member (limit 1) | R02: 1 คนเท่านั้น — ไม่ใช้ Person เพราะทีมบางคนอาจไม่มี Notion seat และระบบเดิม map คนผ่าน DB นี้ |
| Created By | Relation → GEM Team Member ✱ | มาจาก identity ที่ verify แล้ว ไม่ใช่ integration bot |
| Created At | Created time ✱ | |
| Task Type | Select | 7 ค่าตาม brief, ว่างได้ |
| Company / Brand | Relation → Brands | Company ดูผ่าน rollup (ตรวจ schema ตาม B4 ก่อนสร้าง) |
| Context | Text | |
| Next Action | Text | R04 |
| Priority | Select | Low / **Normal** (default) / High / Urgent |
| Due Date | Date | |
| Follow-up Date | Date | |
| Waiting For | Text | R05 |
| Source | Select ✱ | Hub / Hermes / Meeting Agent / LINE / Notion / Other |
| Source Ref ★ | URL | ลิงก์ meeting note, แชท ฯลฯ |
| Assigned At | Date+time ✱ | set ทุกครั้งที่ Owner เปลี่ยน |
| Acknowledged At | Date+time ✱ | ล้างทุกครั้งที่ Reassign (R03) |
| Last Progress Update | Date+time ✱ | set เฉพาะ meaningful progress (§6 R08) |
| Related Project | Relation → Projects | |
| Related Tasks | Relation → Tasks | R10: ไม่ปิด commitment อัตโนมัติ |
| Completion Note | Text | Done = ผลลัพธ์ · Cancelled = เหตุผล (R09) |
| Request ID ★ | Text ✱ | idempotency key (R11) |
| Last Hub Write ★ | Date+time ✱ | ใช้ reconciliation (§8) |
| Notion Flags ★ | Formula | **Fallback เท่านั้น** แสดง Overdue / No Next Action / Waiting ไม่มี Follow-up ให้คนเปิดใน Notion เห็น ตัวตัดสินจริงคือ Rules engine |

**ไม่เก็บเป็น property:** Overdue, Stale, Unacknowledged ฯลฯ — คำนวณสดทุกครั้ง (brief §9: flags ไม่ใช่ status)

**Notion views (Fallback View, Should Have):** Needs Attention · Inbox/Unassigned · Waiting · By Owner

## 5. Identity Mapping & Authentication

**ปัญหา:** GAS ที่รันเป็นเจ้าของ (จำเป็นเพื่อใช้ Notion token) จะไม่รู้ email ของผู้ใช้ gmail ทั่วไป (Audit §6) และ URL ลับไม่ใช่ access control

**ข้อเสนอ (ADR-004): Google Sign-In + session token ที่ server ลงลายเซ็น**
1. `task-hub.html` แสดงปุ่ม Google Sign-In (Google Identity Services) → ได้ ID token
2. ส่ง `{action:"login", idToken}` → API ตรวจกับ Google tokeninfo endpoint: `aud` = Client ID ของเรา, `email_verified` = true, ยังไม่หมดอายุ
3. หา email ใน GEM Team Member ที่ `Active` = true → ได้ `memberId` + `Role`
4. API ออก session token = HMAC-SHA256(`memberId|role|expiry`, `SESSION_SECRET` ใน Script Properties) อายุ 12 ชม.
5. ทุก request ต่อจากนั้นส่ง session → API ตรวจลายเซ็นและวันหมดอายุ **ทุก request** และไม่เชื่อ `actor`/`createdBy` ที่ client ส่งมา

ใช้ได้ทั้ง gmail และ Workspace ไม่มีระบบ password ใหม่ ไม่มีค่าใช้จ่าย ต้องมี OAuth Client ID 1 ตัว (Blocker B6)

**Pilot allowlist:** Script Property `PILOT_MEMBER_IDS` — ช่วง COO Pilot ให้ login ได้เฉพาะคนในรายการ คนอื่นได้ `forbidden` แม้อยู่ใน Team Member

**Hermes (ADR-005):** API key แยกต่อ agent เก็บเฉพาะ hash ใน Script Property `AGENT_KEYS = {sha256(key): {memberId, allowedActions[]}}` → Hermes ทำงานในนาม member ที่ผูกไว้เท่านั้น เปลี่ยน owner ได้ แต่ `Created By` = COO เสมอ และหมุนเวียนหรือยกเลิก key ได้โดยไม่แก้โค้ด

**Authorization (server-side, V1):**

| Role | อ่าน | เขียน |
|---|---|---|
| CEO, COO | ทุกงาน | ทุกงาน |
| PM, Team Member (Phase 3+) | งานที่ตนเป็น Owner หรือ Created By + Inbox | งานที่ตนเป็น Owner หรือ Created By; Acknowledge ได้เฉพาะ Owner |
| System Admin | ทุกงาน + Config | ทุกงาน |

Owner filter บนหน้าจอเป็นแค่มุมมอง ไม่ใช่สิทธิ์

## 6. Business Rules (deterministic — `Rules.js`)

Config (tab `Config` ใน Log Sheet, อ่านครั้งเดียวต่อ request): `ACK_THRESHOLD_BD=1`, `STALE_THRESHOLD_BD=3`, `TIMEZONE=Asia/Bangkok`, `BRIEFING_TIME=08:30`, `HOLIDAYS=[...]` · วันทำการ = จันทร์–ศุกร์ ลบวันหยุดในรายการ

Active = สถานะ Open, In Progress, Waiting · Closed = Done, Cancelled · Inbox แยกนับ (brief §17)

| Rule | เงื่อนไข (คำนวณที่ `now` เวลาไทย) | ผล |
|---|---|---|
| R01 Unassigned | Owner ว่าง และไม่ Closed | flag `unassigned` + แสดงใน Inbox view |
| R02 One owner | relation limit 1 + API ปฏิเสธ owner > 1 | validation error |
| R03 Unacknowledged | Owner ≠ Created By, `Acknowledged At` ว่าง, ผ่านไป ≥ ACK_THRESHOLD วันทำการนับจาก `Assigned At` | flag `unacknowledged` · Reassign = ล้าง Ack + set Assigned At ใหม่ |
| R04 Missing Next Action | Active และ Next Action ว่าง | flag `missingNextAction` |
| R05 Waiting incomplete | Status = Waiting และ (Follow-up Date ว่าง หรือ Waiting For ว่าง) | API **ปฏิเสธ** การเปลี่ยนเป็น Waiting ถ้าไม่มี 2 ค่านี้ + flag `missingFollowUp` สำหรับงานที่ถูกแก้จาก Notion |
| R06 Overdue | Due Date < วันนี้ และไม่ Closed | flag `overdue` |
| R07 Follow-up due | Follow-up Date ≤ วันนี้ และไม่ Closed | flag `followUpDue` |
| R08 Stale | Active และวันทำการนับจาก `Last Progress Update` (หรือ Created At) > STALE_THRESHOLD | flag `stale` |
| R09 Valid closure | Done/Cancelled ต้องมี Completion Note ≥ 1 ตัวอักษรที่ไม่ใช่ช่องว่าง | API ปฏิเสธ |
| R10 Production | ไม่มีโค้ดใดเปลี่ยน Status ของ Task Hub เพราะ Tasks DB เปลี่ยน | — |
| R11 Duplicate | `requestId` ซ้ำ → คืนงานเดิม · Subject คล้ายกัน (normalize แล้วตรงกัน + Brand เดียวกัน + เปิดอยู่) → สร้างได้แต่คืน `warnings:[possibleDuplicate:HUB-x]` | ไม่ลบ/merge อัตโนมัติ |
| R12 Health | ทุก exception ใน Jobs/API → Error log; error ใน Jobs หรือ error ซ้ำ ≥ 3 ครั้ง/ชม. → อีเมลถึง System Admin (MailApp) | — |

**Meaningful progress (R08)** = actions `acknowledge`, `updateProgress` (ต้องมี note), `setWaiting`, การเปลี่ยน Status ไป In Progress/Waiting/Done/Cancelled, `reopen`, การแก้ Next Action
**ไม่นับ:** แก้ Priority, Brand, Due/Follow-up Date, Subject, Context, relation, งานของ Jobs/automation และ `last_edited_time` ของ Notion

## 7. API Contract

Endpoint เดียว: `POST <TASK_HUB_API_URL>` · `Content-Type: text/plain;charset=utf-8` · body เป็น JSON

```json
// request
{ "action": "createTask", "requestId": "uuid-v4", "session": "<token>", "data": { … } }
// success
{ "ok": true, "data": { … }, "warnings": [] }
// failure
{ "ok": false, "error": { "code": "VALIDATION", "message": "ข้อความภาษาไทยที่แสดงผู้ใช้ได้", "retryable": false } }
```

Error codes: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `CONFLICT` (สถานะเปลี่ยนไปแล้ว), `UPSTREAM` (Notion error, retryable), `RATE_LIMITED` (retryable), `INTERNAL`

| Action | data (สำคัญ) | Write? | requestId |
|---|---|---|---|
| `login` | `idToken` | — | — |
| `getBoard` | `ownerId?` | — | — |
| `listTasks` | `view` (all/my/delegated/attention/inbox/waiting/completed), filters, `cursor?` | — | — |
| `searchTasks` | `q` (Task ID หรือคำใน Subject/Context) | — | — |
| `getTask` | `taskId` | — | — |
| `createTask` | `subject` (บังคับ), `ownerId?`, `dueDate?`, `followUpDate?`, `context?`, `brandId?`, `priority?`, `taskType?`, `projectId?`, `nextAction?`, `sourceRef?` | ✓ | บังคับ |
| `updateTask` | `taskId`, `expectedVersion`, fields ที่แก้ | ✓ | บังคับ |
| `assignTask` | `taskId`, `ownerId` | ✓ | บังคับ |
| `acknowledgeTask` | `taskId` (ต้องเป็น Owner) | ✓ | บังคับ |
| `updateProgress` | `taskId`, `note`, `nextAction?` | ✓ | บังคับ |
| `setWaiting` | `taskId`, `waitingFor`, `followUpDate` | ✓ | บังคับ |
| `changeDueDate` / `changeFollowUpDate` | `taskId`, `date`, `reason?` | ✓ | บังคับ |
| `completeTask` | `taskId`, `completionNote` | ✓ | บังคับ |
| `cancelTask` | `taskId`, `reason` | ✓ | บังคับ |
| `reopenTask` | `taskId`, `reason` | ✓ | บังคับ |
| `health` | — | — | — |

Status เริ่มต้นตอนสร้าง: มี Owner และ (Due Date หรือ Next Action) → **Open** · นอกนั้น → **Inbox**
`expectedVersion` = `last_edited_time` ที่ client อ่านมา ถ้าไม่ตรงคืน `CONFLICT` กันการเขียนทับ

## 8. Error Handling & Reliability

- **Idempotency:** `LockService.getScriptLock()` รอบ write ทุกครั้ง → เช็ก `requestId` ใน CacheService (6 ชม.) → ถ้าไม่เจอและเป็น create ให้ query Notion `Request ID` → เจอ = คืนผลเดิม
- **Notion retry:** 429/5xx retry 3 ครั้ง (backoff 1s, 2s, 4s) ถ้ายังไม่ได้ → `UPSTREAM` + Error log
- **Partial failure:** เขียน Notion สำเร็จแต่เขียน log ไม่สำเร็จ → ยังคืน `ok:true` (Notion คือความจริง) และส่ง log ลง `console.error` เพื่อตามเก็บ
- **ไม่มี false success:** frontend และ Hermes แสดงผลสำเร็จเฉพาะเมื่อ `ok:true` และมี `taskId`
- **Reconciliation (กันการแก้ตรงใน Notion ข้ามกฎ):** ข้อเสนอหลักคือตั้ง Notion DB ให้คนทั่วไป **อ่านได้อย่างเดียว** แก้ได้เฉพาะ integration และ System Admin · ทุกคืน 02:00 job อ่านงานที่ `last_edited_time` > `Last Hub Write` แล้ว run validation → ผิดกฎให้ flag `editedOutsideHub` และเขียน Activity log (actor = "Notion")
- **Cache ไม่ใช่ master:** cache อายุ 60 วินาทีสำหรับ board เท่านั้น ล้างทุกครั้งที่ write

**Logs (Google Sheet แยก 1 ไฟล์ — ADR-006)**

| Tab | Columns |
|---|---|
| Intake | ts, source, requestId, actorId, rawInputRef (ไม่เก็บข้อความเต็มจาก Hermes เกิน 500 ตัวอักษร), status, taskId, errorCode |
| Activity | ts, taskId, actorId, action, changedFields, before (เฉพาะ field ที่เปลี่ยน), after |
| Reminder | ts, taskId, type, recipientId, channel, deliveryStatus (V1 ว่าง เตรียมไว้ Phase 5) |
| Error | ts, component, action, code, message (ตัด token/secret ทิ้งก่อนเขียน), retryCount, resolution |
| Config | key, value, note |

เก็บ 180 วัน หลังจากนั้น job รายเดือนย้ายไปไฟล์ archive

## 9. Deployment Approach

| ส่วน | วิธี |
|---|---|
| Task Hub API | GAS โปรเจกต์ใหม่ (clasp เหมือนโปรเจกต์อื่น) `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS` (จำเป็นสำหรับ `fetch` จาก GitHub Pages) **การป้องกันจริงอยู่ที่ session/API key ทุก request** ไม่ใช่การซ่อน URL |
| Script Properties | `NOTION_API_KEY`, `TASK_HUB_DB_ID`, `TEAM_MEMBER_DB_ID`, `GOOGLE_CLIENT_ID`, `SESSION_SECRET`, `AGENT_KEYS`, `PILOT_MEMBER_IDS`, `LOG_SHEET_ID`, `ADMIN_ALERT_EMAIL` |
| Frontend | `task-hub.html` ที่ root ของ repo → deploy อัตโนมัติด้วย GitHub Pages workflow เดิม · เมนูใหม่ใน `index.html` เพิ่ม 1 บรรทัด |
| Environments | **Staging ก่อน:** Notion DB สำเนา "GEM Task Hub (Staging)" + GAS deployment แยก → ทดสอบครบ §19 แล้วค่อยสลับ ID เป็น production |
| ค่าใช้จ่ายรายเดือน | **0 บาท** (GAS, GitHub Pages, Notion plan เดิม, Google Sign-In ฟรี) |
