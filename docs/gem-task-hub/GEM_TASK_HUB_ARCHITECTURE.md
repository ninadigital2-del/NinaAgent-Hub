# GEM Task Hub — B. Proposed V1 Technical Architecture

**สถานะ:** Rev 2 — **Approved** (COO, 2026-12-02) · Staging build เสร็จ ดู [README](README.md) · production ต้องผ่าน acceptance บน staging และขออนุมัติอีกครั้ง
**อ้างอิง:** [SPEC](GEM_TASK_HUB_SPEC.md) · [AUDIT](GEM_TASK_HUB_AUDIT.md) · [DECISIONS](GEM_TASK_HUB_DECISIONS.md)

---

## 1. ภาพรวม

GAS โปรเจกต์ใหม่ 1 ตัว (**Task Hub API**) เป็นทางเดียวที่อ่าน/เขียน Notion DB ใหม่ (**GEM Task Hub**) · หน้า static ใหม่ `task-hub.html` ใน NinaAgent Hub · Hermes เป็น client ที่ยืนยันตัวตนแล้วอีกตัว · ไม่มี server/บริการเสียเงินเพิ่ม · ไม่แก้เครื่องมือเดิมใน V1 · Staging ก่อน Production

```
 Clients ─────────────────────────────────────────────────────────────
  task-hub.html (Hub iframe / mobile tab) ── Google Sign-In → session
  Hermes (COO MacBook; host-independent) ── agent key
                        │ HTTPS POST text/plain JSON (credentials in body only)
 Task Hub API (GAS) ──────────────────────────────────────────────────
  Router → Guard (cheap reject, global throttle)
         → Auth (JWT verify / session / agent key → Principal)
         → Principal check (Active, Role, Pilot allowlist — every request)
         → TaskService (authorize → lock → idempotency → validate → write)
         → Rules (pure: flags, transitions, business days)
         → NotionRepo (only Notion caller)   → Logs (redacted)
  Jobs: daily check · reconcile · log repair · retention · watchdog
                        │                              │
          Notion: GEM Task Hub (truth)       Sheet: Task Hub Ops (private)
          ↔ Team Member · Brands ·           Requests · Sessions-index ·
            Companies · Projects · Tasks     Identity · Logs · Config
```

## 2. Components

| Component | หน้าที่ | ขอบเขตที่ไม่ทำ |
|---|---|---|
| `task-hub.html` + `task-hub.js` + `task-hub.css` | Morning Board, Team Accountability, Views/Filters/Search, Quick Capture, Drawer · ใช้ UI เดียวทุก role | ไม่ตัดสินกฎ ไม่ถือ secret นอกจาก session ของตัวเอง |
| `Guard.js` | ตัด request ที่ไม่มี credential ก่อนทำงานหนัก + throttle ระดับ global | — |
| `Auth.js` | verify Google ID token ในเครื่อง, session store, agent key, logout/revoke | ไม่เรียก tokeninfo |
| `Principal.js` | โหลดสถานะสมาชิกปัจจุบันและสิทธิ์ (cache 5 นาที, ล้างทันทีเมื่อ admin สั่ง) | — |
| `Permissions.js` | ตาราง role → permission (อยู่ใน Config) + `canSeeTask`, `canDo` | ไม่ใช้ filter ฝั่ง client เป็นสิทธิ์ |
| `Rules.js` | pure: flags, transitions, business-day math, meaningful progress | ไม่มี I/O, ไม่ใช้ AI |
| `TaskService.js` | action handlers ทั้งหมด | — |
| `Idempotency.js` | Requests ledger (ถาวร) + cache | ไม่ใช้ queue/บริการเสียเงิน |
| `NotionRepo.js` | Notion I/O + retry + ambiguous-create lookup | — |
| `Logs.js` | log แบบ redact + fallback queue | ไม่ log raw input / credential |
| `Jobs.js` | daily check, reconcile, log repair, retention, watchdog, trigger check | V1 ไม่ส่ง LINE |
| Sheet **"GEM Task Hub — Ops"** | ledger + logs + config (private) | ไม่ใช่ master ของ task |

## 3. Database Schema — Notion "GEM Task Hub"

✱ = ระบบเขียนเอง · ★ = เพิ่มจาก SPEC (มีเหตุผลใน ADR)

| Property | Type | หมายเหตุ |
|---|---|---|
| Subject | Title | บังคับอย่างเดียวตอน capture |
| Task ID | Unique ID prefix `HUB` ✱ | `HUB-123` |
| Status | Status | To-do: Inbox, Open · In progress: In Progress, Waiting · Complete: Done, Cancelled |
| Owner | Relation → GEM Team Member (limit 1) | R02 |
| Created By | Relation → GEM Team Member ✱ | ผู้ริเริ่มที่ verify แล้ว |
| **Assigned By** ★ | Relation → GEM Team Member (limit 1) ✱ | set ทุกครั้งที่ assign/reassign (Review §5) |
| Created At | Created time ✱ | |
| Task Type | Select | 7 ค่า, ว่างได้ |
| **Company** ★ | Relation → Companies (limit 1) | Brand↔Companies เป็น many-to-many จึงใช้ Brand อย่างเดียวแทน Company ไม่ได้ (ADR-013) |
| Brand | Relation → Brands (limit 1) | ถ้าเลือก Brand ที่ผูกกับ Company เดียว ระบบเติม Company ให้ |
| Context | Text | |
| Next Action | Text | R04 |
| Priority | Select | Low / Normal (default) / High / Urgent |
| Due Date | Date | date-only หรือ datetime (§6.2) |
| Follow-up Date | Date | |
| Waiting For | Text | R05 |
| Source | Select ✱ | Hub / Hermes / Notion / Other (LINE, Meeting Agent เพิ่มใน Phase 5) |
| Source Ref ★ | URL | |
| Assigned At | Date+time ✱ | |
| Acknowledged At | Date+time ✱ | |
| Last Progress Update | Date+time ✱ | เฉพาะ meaningful progress (§6.4) |
| Related Project | Relation → Projects | |
| Related Tasks | Relation → Tasks | R10 |
| Completion Note | Text | Done = ผลลัพธ์ · Cancelled = เหตุผล |
| Request ID ★ | Text ✱ | idempotency (create) |
| Last Hub Write ★ | Date+time ✱ | reconciliation |
| Notion Flags ★ | Formula | Fallback view เท่านั้น |

**Progress notes:** append เป็นบรรทัดในเนื้อหาหน้า (page body) `YYYY-MM-DD HH:mm · ชื่อ · ข้อความ` → เห็นใน Notion โดยไม่เพิ่ม property
**ไม่เพิ่ม property อื่น** · flags ทั้งหมดคำนวณสด

## 4. Authentication (ADR-004 Rev 2)

### 4.1 Google ID token verification — ทำในเครื่อง ไม่ใช้ tokeninfo
1. **Nonce:** frontend ขอ `{action:"loginStart"}` → server สร้าง nonce สุ่ม เก็บใน CacheService 10 นาที → ส่งให้ Google Identity Services (GIS) ตอน initialize
2. GIS คืน ID token (JWT RS256) → `{action:"login", idToken}`
3. Server ตรวจ **ทั้งหมด** ก่อนเชื่อ claim ใดๆ:
   - header `alg` = `RS256` และมี `kid` · ปฏิเสธ alg อื่นทุกตัว
   - **signature:** ดึง JWKS `https://www.googleapis.com/oauth2/v3/certs` cache ตาม `Cache-Control: max-age` (ไม่เกิน 6 ชม.) ถ้า `kid` ไม่อยู่ใน cache ให้ refresh 1 ครั้ง · verify RSASSA-PKCS1-v1_5/SHA-256 ด้วย BigInt modular exponentiation (GAS V8 มี BigInt; ไม่มี RSA verify ในตัว) และเทียบ DigestInfo ของ `Utilities.computeDigest(SHA_256)` แบบ constant-time
   - `iss` ∈ {`accounts.google.com`, `https://accounts.google.com`}
   - `aud` = `GOOGLE_CLIENT_ID` (และ `azp` ถ้ามี ต้องเท่ากัน)
   - `exp` > now − 60s · `iat` ≤ now + 60s · token อายุไม่เกิน 1 ชม.
   - `nonce` ตรงกับที่ออกไป และใช้ได้ครั้งเดียว (ลบทันที)
   - `email_verified` = true
4. **Login email allowlist + binding ด้วย `sub` (Rev 2.1, 2026-12-02):** อีเมลที่ใช้ login **ไม่ใช่** `Email` ใน GEM Team Member (field นั้นมี workflow อื่นใช้อยู่ และเป็นคนละอีเมล)
   - ผู้ดูแลกรอก tab `Logins` ใน Ops sheet (private): `email | memberId | note`
   - login ครั้งแรก: verified email ต้องตรงกับแถวใน `Logins` พอดี 1 แถว และ member ต้อง Active → bind `sub` ลง tab `Identity`
   - ครั้งต่อไป: ต้องยังมีแถวใน `Logins` และ `sub` ต้องผูกกับ member เดิม → ย้ายบัญชี Google ไปเป็นคนอื่นด้วยการแก้ `Logins` ไม่ได้
   - ถอดสิทธิ์: ลบแถวใน `Logins` (login ใหม่ไม่ได้) + `revokeSessionsFor(memberId)` (ตัด session ที่ค้างอยู่ทันที)
   - **ไม่แก้ GEM Team Member DB** · Team Member ยังเป็นแหล่งจริงของชื่อ, Role และ Active
5. ผ่านแล้วตรวจ Principal (§4.3) → ออก session

### 4.2 Session
- token = 32 bytes สุ่ม (base64url) ส่งกลับให้ client ครั้งเดียว · server เก็บแค่ `SHA-256(token)` → `{memberId, createdAt, lastSeenAt, absExp, idleExp}` ใน **PropertiesService** (ถาวร, revoke ได้) และ cache ใน CacheService 5 นาที
- อายุ: absolute 12 ชม. · idle 4 ชม.
- **ส่งผ่าน:** HTTPS POST body เท่านั้น ห้ามใส่ใน URL (URL ไปโผล่ใน log/history)
- **เก็บฝั่ง client:** `sessionStorage` (ต่อแท็บ, หายเมื่อปิดแท็บ) ไม่ใช้ localStorage/cookie · `task-hub.html` มี CSP meta (`script-src 'self' https://accounts.google.com/gsi/client`, `connect-src` เฉพาะ API URL + Google) และแสดงข้อมูลด้วย `textContent` เท่านั้น เพื่อลดความเสี่ยง XSS
- **Logout:** `{action:"logout"}` ลบ session ที่ server + ล้าง sessionStorage + `google.accounts.id.disableAutoSelect()`
- **Revoke:** `revokeSessions(memberId)` (admin, ใช้ทันที) · อัตโนมัติเมื่อ Principal check พบว่า member ไม่ Active/ไม่อยู่ pilot · job ทุกคืนลบ session ที่หมดอายุ

### 4.3 Principal check — ทุก request รวมถึง session เดิม
ทุก request: โหลด `{active, roles, pilot}` ของ member จาก cache อายุ **≤ 5 นาที** (miss → Notion Team Member + Config) แล้วตรวจ:
- Active = true · role อยู่ในชุดที่อนุญาต · อยู่ใน `PILOT_MEMBER_IDS` (ช่วง pilot)
- ไม่ผ่าน → revoke session ทั้งหมดของ member นั้น → `UNAUTHENTICATED`
- **Role เปลี่ยนระหว่าง session:** สิทธิ์คำนวณจาก role ปัจจุบันทุก request ไม่ฝังไว้ใน session · ช้าสุด 5 นาที · admin บังคับทันทีได้ด้วย `invalidatePrincipal(memberId)`

### 4.4 Hermes / Agent credential (ADR-005 Rev 2)
- key สุ่ม 32 bytes ต่อ agent · server เก็บ `SHA-256(key)` → `{agentId, memberId, allowedActions[], enabled}` ใน Script Properties (`AGENT_KEYS`) · มีได้ 2 key ต่อ agent ระหว่าง rotation
- **ทุก request:** key ถูกต้อง + enabled + action อยู่ใน allowlist + **Principal check ของ member ที่ผูก (§4.3)**
- actor = member ที่ผูกเสมอ · payload ระบุตัวตนเองไม่ได้
- Pilot allowlist: `createTask`, `searchTasks`, `listTasks`, `updateProgress`, `completeTask`, `getRequestStatus` (`listTasks` ครอบคลุม view `delegated` และ `attention`)
- **Key ไม่เคยผ่าน server:** สร้างบนเครื่อง Hermes แล้วลงทะเบียนเฉพาะ hash ด้วย `registerAgentKeyHash()`
- Host-independent: Hermes เรียก HTTPS ออกไปอย่างเดียว ไม่ต้องเปิด port · key เก็บใน macOS Keychain ของเครื่องที่รัน · ย้ายเครื่อง = ติดตั้ง key ใหม่หรือ rotate
- Hermes ต้องสร้าง `requestId` 1 ตัวต่อ 1 คำสั่งผู้ใช้ และใช้ตัวเดิมเมื่อ retry

### 4.5 Endpoint protection (ข้อจำกัดของ GAS)
GAS ไม่เปิดเผย IP ของผู้เรียก จึง throttle ต่อ client ไม่ได้ ใช้แทนดังนี้:
- request ที่ไม่มี credential หรือ credential ผิด → ปฏิเสธจาก cache/memory **ก่อน** เรียก Notion หรือ Sheet
- `login` ที่ล้มเหลว นับรวมทั้งระบบใน CacheService · เกิน 30 ครั้ง/5 นาที → ปิด login ชั่วคราว 5 นาที (session ที่มีอยู่ยังใช้ได้) + Error log
- agent key ผิด เกิน 10 ครั้ง/5 นาที → แจ้ง admin
- payload ใหญ่เกิน 32 KB → ปฏิเสธทันที

### 4.6 Google Sign-In ใน iframe และ mobile
- `task-hub.html` อยู่ origin เดียวกับ Hub (GitHub Pages) → iframe เป็น same-origin ไม่ติดปัญหา third-party cookie
- ใช้ **ปุ่ม Sign in with Google (popup mode)** ไม่ใช้ One Tap เป็นทางหลัก
- Desktop = iframe ใน Hub · Mobile = แท็บแยก (`openToolAdaptive`) → **ทดสอบทั้งสองแบบ** (Acceptance §10)
- ระบบ login ใช้กับ Task Hub เท่านั้น ไม่ย้ายเครื่องมืออื่นของ Hub

## 5. Authorization — UI เดียว, สิทธิ์ตาม role ที่ server

### 5.1 Permissions (เก็บใน Config, ขยายได้โดยไม่แก้โค้ด)

| Permission | V1 Pilot | Phase 2+ (ร่าง) |
|---|---|---|
| `task.read.all` | COO, CEO, Admin | เหมือนเดิม |
| `task.read.related` (Owner / Created By / Assigned By คือตัวเอง) | ทุกคนที่ login ได้ | ทุกคน |
| `inbox.triage` (เห็น/จัด Inbox ทั้งหมด) | COO, Admin | + CEO |
| `summary.team` (เห็นตัวเลขรายคน) | COO, CEO, Admin | PM: ตัดสินใน Phase 3 |
| `task.write.related` | ทุกคน (งานที่ตนเกี่ยวข้อง) | ทุกคน |
| `task.write.all` / `task.assign.any` | COO, CEO, Admin | เหมือนเดิม |
| `task.acknowledge` | **เฉพาะ Owner ปัจจุบันที่ verify แล้ว** — ไม่มี role ใดทำแทนได้ | เหมือนเดิม |

- Inbox ของคนอื่นไม่เปิดให้ผู้ใช้ทั่วไปเห็นอัตโนมัติ · ผู้ใช้ทั่วไปเห็นเฉพาะ Inbox ที่ตนสร้าง
- `summary.team` แสดง**ตัวเลข**รายคน · การเปิดดูรายละเอียดงานยังตรวจ `canSeeTask` ทีละงาน

### 5.2 ทุกทางเข้าข้อมูลผ่าน server-side check
| ทางเข้า | การตรวจ |
|---|---|
| task actions ทุกตัว | `canDo(principal, action, task)` หลังโหลดสถานะงานล่าสุด |
| `getBoard` / Team summary | นับจากงานที่ผ่าน `canSeeTask` เท่านั้น · team summary ต้องมี `summary.team` |
| `listTasks` / `searchTasks` | กรองด้วย `canSeeTask` ก่อนตัดหน้า (pagination) |
| relation lookups (members, brands, companies, projects) | ต้องมี session · คืนเฉพาะ `id`, ชื่อที่แสดง (members: ชื่อเล่น + role, **ไม่คืน email**) |
| `getRequestStatus` | เฉพาะ requestId ของ actor คนนั้น |

### 5.3 Cache isolation
- **Cache ข้อมูลดิบ ไม่ cache response** · key ฝั่ง server: `rows:v{dbVersion}` (งานทั้งหมดที่ยังเปิด + ปิดใน 7 วัน, TTL 60s)
- ทุก response ถูกกรองด้วย principal ของ request นั้น **หลัง**อ่านจาก cache เสมอ
- ไม่มี cache key ใดที่ผูกกับ response ของผู้ใช้คนอื่น · `dbVersion` เพิ่มทุกครั้งที่เขียน (invalidate ทันที)

## 6. Business Rules (Rev 2)

### 6.1 Business-day definition
- Timezone `Asia/Bangkok` · วันทำการ = จันทร์–ศุกร์ ที่ไม่อยู่ใน `HOLIDAYS` (Config)
- **`windowExpired(t0, n, now)`** = now เลย 23:59:59 ของวันทำการที่ *n* นับจากวันของ t0 (เวลาไทย) · ถ้า t0 ไม่ใช่วันทำการ วันทำการถัดไปนับเป็นวันที่ 1
- ตัวอย่าง (n=1): สร้างจันทร์ 10:00 → ครบกำหนดสิ้นวันอังคาร → flag ตั้งแต่พุธ 00:00 · สร้างศุกร์ 16:00 → flag ตั้งแต่อังคาร 00:00

### 6.2 Date-only vs datetime deadline
| ค่า | Overdue | Due Today |
|---|---|---|
| Due Date แบบวันที่อย่างเดียว | วันนี้ (เวลาไทย) > due date → เริ่ม 00:00 ของวันถัดไป | วันนี้ = due date |
| Due Date แบบมีเวลา | now > datetime | วันเดียวกัน (เวลาไทย) และยังไม่ถึงเวลา |
| Follow-up Date | `followUpDue` เมื่อวันนี้ ≥ follow-up date | — |
Due และ Follow-up เป็นวันปฏิทิน ไม่ใช้กฎวันทำการ

### 6.3 Flags (คำนวณสดทุกครั้ง)
Active = Open, In Progress, Waiting · Closed = Done, Cancelled · Inbox แยกนับ

| Flag | เงื่อนไข |
|---|---|
| `unassigned` (R01) | Owner ว่าง และไม่ Closed |
| `staleInbox` ★ | Status = Inbox และ `windowExpired(CreatedAt, 1)` |
| `acknowledgementPending` ★ | Owner มีค่า, Owner ≠ Assigned By, Acknowledged At ว่าง, ไม่ Closed — **แสดงทันที** |
| `unacknowledged` (R03) | `acknowledgementPending` และ `windowExpired(AssignedAt, ACK_THRESHOLD_BD)` → escalation |
| `missingNextAction` (R04) | Active และ Next Action ว่าง |
| `missingFollowUp` (R05) | Waiting และ (Follow-up Date ว่าง หรือ Waiting For ว่าง) |
| `overdue` (R06) / `dueToday` | §6.2 |
| `followUpDue` (R07) | §6.2 |
| `stale` (R08) | Active และ `windowExpired(LastProgressUpdate ?? AssignedAt ?? CreatedAt, STALE_THRESHOLD_BD)` — ใช้กับ **ทุก** Active status รวม Waiting |
| `invalidClosure` ★ | Closed แต่ Completion Note ว่าง (เกิดได้จากการแก้ใน Notion) |
| `editedOutsideHub` ★ | §8.1 |

- **มอบหมายให้ตัวเอง** (Owner = Assigned By) → ระบบ set Acknowledged At = Assigned At ทันที
- **Inbox ไม่มีทางถูกลืม:** การ์ด Inbox และ `staleInbox` แสดงบน Morning Board ของผู้มี `inbox.triage` เสมอแม้เป็นศูนย์ · daily job อีเมลรายการ `staleInbox` ถึงผู้มี `inbox.triage` · Inbox ที่คนทั่วไปสร้าง ผู้ triage เห็นด้วย

### 6.4 Meaningful progress (ADR-009 Rev 2)
`Last Progress Update` ถูก set **เฉพาะ**กรณีต่อไปนี้:
| Action | Reset? |
|---|---|
| `updateProgress` พร้อม note (trim แล้ว ≥ `PROGRESS_NOTE_MIN_CHARS`, ค่าเริ่มต้น 5) และไม่ซ้ำกับ note ก่อนหน้าของงานเดียวกัน | ✓ |
| `acknowledgeTask` ครั้งแรกหลังการมอบหมายแต่ละครั้ง | ✓ |
| `setWaiting` / `reopenTask` / เปลี่ยน status **ที่แนบ progress note** ตามเงื่อนไขแถวแรก | ✓ |
| `completeTask` / `cancelTask` | ปิดงาน (timer ไม่มีผล) |
| แก้ Next Action **อย่างเดียว** | ✗ |
| เปลี่ยน status โดยไม่มี note (เช่น Open ↔ In Progress ไปมา) | ✗ |
| แก้ Priority, Brand, Company, Subject, Context, relation | ✗ |
| เลื่อน Due Date / Follow-up Date | ✗ |
| Jobs / automation / การแก้ใน Notion ตรงๆ | ✗ |

### 6.5 Validation ตอนเขียน
- R02 Owner ได้ 1 คน · R05 เปลี่ยนเป็น Waiting ต้องมี Waiting For + Follow-up Date · R09 ปิดงานต้องมี Completion Note
- Status เริ่มต้น: มี Owner และ (Due Date หรือ Next Action) → Open · นอกนั้น → Inbox · **ไม่ปฏิเสธการ capture เพราะข้อมูลไม่ครบ**
- Assign/Reassign: set Owner, Assigned By = actor, Assigned At = now, ล้าง Acknowledged At (ยกเว้น self-assign)

## 7. API Contract

`POST <API_URL>` · `Content-Type: text/plain;charset=utf-8` · body JSON · credential อยู่ใน body เท่านั้น

```json
{ "action": "updateProgress", "requestId": "uuid-v4", "session": "<token>", "data": { "taskId": "HUB-12", "note": "โทรตามแล้ว", "expectedVersion": "2026-12-02T03:15:00.000Z" } }
{ "ok": true, "data": { … }, "warnings": [] }
{ "ok": false, "error": { "code": "CONFLICT", "message": "งานนี้ถูกแก้ไปแล้ว กรุณาโหลดใหม่", "retryable": false } }
```
Hermes ใช้ `"agentKey"` แทน `"session"`

Error codes: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `CONFLICT`, `IDEMPOTENCY_MISMATCH`, `BUSY` (lock timeout, retryable), `UPSTREAM` (retryable), `UPSTREAM_UNCERTAIN` (ผลไม่แน่นอน, retry ด้วย requestId เดิมเท่านั้น), `RATE_LIMITED`, `INTERNAL`

| Action | Write | หมายเหตุ |
|---|---|---|
| `loginStart`, `login`, `logout` | — | |
| `getBoard` | — | summary cards + team summary (ถ้ามีสิทธิ์) + health banner |
| `listTasks` | — | `view`: all / my / delegated (Assigned By = ฉัน และ Owner ≠ ฉัน) / attention / inbox / waiting / completed · filters · cursor |
| `searchTasks`, `getTask` | — | |
| `lookup` | — | `type`: members / brands / companies / projects |
| `getRequestStatus` | — | ใช้กู้คืนหลัง refresh |
| `createTask`, `updateTask`, `assignTask`, `acknowledgeTask`, `updateProgress`, `setWaiting`, `changeDueDate`, `changeFollowUpDate`, `completeTask`, `cancelTask`, `reopenTask` | ✓ | ต้องมี `requestId` · ต้องมี `expectedVersion` ยกเว้น `createTask`, `updateProgress`, `acknowledgeTask` (เป็นการเพิ่มข้อมูล ไม่ทับค่าเดิม) |
| `health` | — | admin เท่านั้น |

## 8. Reliability (Rev 2)

### 8.1 Idempotency ledger (ADR-011)
- **key** = `SHA-256(actorId | action | requestId)` → requestId เดียวกันข้าม actor หรือข้าม action ไม่ชนกัน
- **payloadHash** = SHA-256 ของ `data` แบบ canonical JSON
- **ที่เก็บถาวร:** tab `Requests` ใน Ops sheet `(key, actorId, action, payloadHash, state, pageId, taskId, responseSummary, logState, createdAt, updatedAt)` · cache ใน CacheService 6 ชม. · เก็บ 30 วัน
- state: `PENDING` → `SUCCEEDED` | `FAILED_FINAL` | `UNCERTAIN`

**ขั้นตอนของทุก write action**
1. auth + principal → 2. `LockService.getScriptLock().waitLock(20s)` (ไม่ได้ → `BUSY`)
3. หา key ใน cache → ledger
   - เจอ + payloadHash ต่างกัน → `IDEMPOTENCY_MISMATCH` (ไม่เขียน)
   - เจอ + `SUCCEEDED` / `FAILED_FINAL` → คืนผลเดิม
   - เจอ + `PENDING` / `UNCERTAIN` → ไปขั้น 6 (recovery) ก่อน
4. โหลดงานล่าสุดจาก Notion → `expectedVersion` ไม่ตรง → `CONFLICT` · authorize · validate
5. เขียน ledger `PENDING` **ก่อน**เรียก Notion — ถ้าเขียน ledger ไม่ได้ → ปฏิเสธเป็น `UPSTREAM` (ไม่เขียน Notion: ไม่มี write ที่ไม่มีบันทึก)
6. เรียก Notion
   - สำเร็จ → ledger `SUCCEEDED` → log → ปล่อย lock → คืนผล
   - 4xx validation → `FAILED_FINAL`
   - timeout / 5xx / network (ผลไม่แน่นอน) → **ห้าม retry create ทันที**: query DB หา `Request ID` = requestId (รอ 0s, 2s, 4s เผื่อ index ของ Notion ช้า) · เจอ → `SUCCEEDED` · ไม่เจอ → `UNCERTAIN` และคืน `UPSTREAM_UNCERTAIN`
   - สำหรับ update: อ่านหน้ากลับมาแล้วเทียบค่าที่ตั้งใจเขียนกับ `Last Hub Write` → ตัดสินว่าเขียนไปแล้วหรือยัง
7. Retry ด้วย requestId เดิม → ทำ lookup ของขั้น 6 ก่อนเสมอ แล้วค่อยสร้างใหม่ถ้ายังไม่เจอจริง
8. **ตาข่ายสุดท้าย:** reconcile job ตรวจหน้าที่มี `Request ID` ซ้ำกัน (เกิดได้ถ้า Notion index ช้าเกิน 6 วินาที) → flag `possibleDuplicate` ให้ admin ตรวจ ไม่ลบเอง

ใช้ lock กับ**ทุก** action ที่เขียน · script lock เป็นแบบ global → ประมาณ 1–3 writes/วินาที ซึ่งพอสำหรับทีมขนาดนี้

### 8.2 Frontend recovery
- ก่อนส่ง write ทุกครั้ง: เก็บ `{requestId, action, data, createdAt}` ใน `sessionStorage` คิว `pending`
- ได้ `ok:true` หรือ error ที่ไม่ retry → ลบออกจากคิว · timeout / `UPSTREAM*` / `BUSY` → เก็บไว้
- โหลดหน้าใหม่ → เรียก `getRequestStatus` ของแต่ละรายการ → แสดงแถบ "มี N รายการรอยืนยัน" + ปุ่ม Retry (ใช้ requestId เดิม) หรือ Discard
- ไม่แสดงคำว่า "บันทึกแล้ว" จนกว่าจะได้ `ok:true` พร้อม `taskId`
- ข้อจำกัด: ปิดแท็บก่อนยืนยัน → คิวหาย (เลือก sessionStorage เพราะเนื้อหางานอาจเป็นความลับ) แต่ ledger ฝั่ง server ยังมีผล ถ้าสร้างไปแล้วงานจะอยู่ใน Notion และขึ้นใน Board

### 8.3 Partial failure และวิธีกู้

| สถานการณ์ | ผลที่ผู้ใช้เห็น | การกู้คืน |
|---|---|---|
| Notion สำเร็จ, ledger อัปเดตเป็น SUCCEEDED ไม่ได้ | `ok:true` | reconcile พบหน้าที่มี Request ID ตรงกับ ledger `PENDING` → แก้เป็น SUCCEEDED |
| Notion สำเร็จ, Activity/Intake log ไม่สำเร็จ | `ok:true` + warning `LOG_DEFERRED` | ledger `logState=MISSING` → job ซ่อม log ทุกชั่วโมงสร้าง log จาก ledger + หน้า Notion · ถ้า Sheet ล่มทั้งหมด → เก็บใน PropertiesService queue (สูงสุด 200 รายการ) + Error alert |
| Notion create ไม่แน่นอน | `UPSTREAM_UNCERTAIN` + แถบรอยืนยัน | ขั้น 6–8 ของ §8.1 |
| Ops sheet อ่าน/เขียนไม่ได้ | write ถูกปฏิเสธ (retryable) · read ยังใช้ได้ | alert admin · ไม่มี write ที่ไม่มี ledger |
| Notion ล่ม | Board แสดง "โหลดไม่สำเร็จ" ไม่แสดงตัวเลขเก่า | retry อัตโนมัติฝั่ง client แบบ backoff |

### 8.4 Notion retry
429/5xx ของการอ่าน: retry 3 ครั้ง (1s, 2s, 4s) · การเขียนใช้กฎ §8.1 ขั้น 6

## 9. Reconciliation & Monitoring (ADR-007 Rev 2)

### 9.1 `editedOutsideHub` — คำนวณสด ไม่เก็บใน Notion
- = `last_edited_by` ไม่ใช่ bot ของ integration **และ** `last_edited_time` (ละเอียดระดับนาที) > นาทีของ `Last Hub Write`
- คำนวณตอนอ่านทุกครั้ง → แสดงเป็น flag บน Board และใน Drawer ("แก้ใน Notion โดย X เมื่อ …")
- หายไปเมื่อมีการกด **"ตรวจแล้ว"** ใน Hub (action `updateTask` ที่ไม่มีการเปลี่ยนค่า + note) ซึ่งจะเขียน `Last Hub Write` ใหม่
- **กฎไม่ถูกข้าม:** flags ทั้งหมดคำนวณจากค่าใน Notion ณ ขณะนั้น ไม่ว่าค่าจะถูกเขียนจากที่ใด → การแก้นอก Hub ที่ผิดกฎจะเห็นเป็น `invalidClosure` / `missingFollowUp` / `missingNextAction` ทันที
- **Log ไม่ซ้ำ:** tab `Reconcile` เก็บ `(pageId, lastSeenEditTime)` · เขียน Activity log (actor = "Notion:<ชื่อ>") เฉพาะเมื่อ `last_edited_time` เปลี่ยนจากที่เห็นครั้งก่อน

### 9.2 Notion permissions
- เป้าหมาย: สมาชิกทั่วไป **Can view** · Admin Full access · integration แก้ได้
- ต้องใช้ Notion plan ที่ตั้งสิทธิ์รายหน้า/ราย database ได้ (**ยังไม่ทราบ plan — ดูข้อที่ต้องตัดสินใจ**)
- **ยืนยันจริงด้วย acceptance test:** login Notion ด้วยบัญชีทดสอบที่ไม่ใช่ admin แล้วลองแก้ → ต้องแก้ไม่ได้ · health job ตรวจทุกวันว่ามี `editedOutsideHub` จากคนที่ไม่ใช่ admin หรือไม่ ถ้ามี = สิทธิ์ไม่ได้บังคับจริง → alert

### 9.3 Scheduled jobs + watchdog

| Job | ตาราง (GAS เลื่อนได้ภายในชั่วโมงนั้น) | หน้าที่ |
|---|---|---|
| `dailyCheck` | 07:00–08:00 | สรุป exceptions, อีเมล `staleInbox`/`unacknowledged` ถึงผู้ triage |
| `reconcile` | ทุก 1 ชม. | §9.1 + Request ID ซ้ำ + ledger ค้าง PENDING > 10 นาที |
| `repairLogs` | ทุก 1 ชม. | §8.3 |
| `retention` | วันที่ 1 ของเดือน 02:00–03:00 | §9.5 + ลบ session หมดอายุ |
| `watchdog` | ทุก 1 ชม. | ตรวจ heartbeat + trigger ครบ |

- **Heartbeat:** ทุก job เขียน `lastStartAt`, `lastSuccessAt` ลง PropertiesService
- **ตรวจ job ที่หายหรือไม่ได้รัน** (ไม่ใช่แค่ exception): watchdog เทียบ `lastSuccessAt` กับช่วงที่ยอมรับได้ (`dailyCheck` ≤ 26 ชม., รายชั่วโมง ≤ 2 ชม. เผื่อเวลาเลื่อนของ GAS) และตรวจ `ScriptApp.getProjectTriggers()` ว่ามีครบทุก handler
- **ถ้า watchdog เองตาย:** `getBoard` ทุกครั้งตรวจ heartbeat ของ watchdog (≤ 2 ชม.) → ถ้าเกิน แสดงแถบเตือนบน Board สำหรับ admin + อีเมล (dedup วันละ 1 ครั้ง)
- **ไม่มีกฎใดขึ้นกับเวลาที่ trigger รันจริง** เพราะ flags คำนวณสดตอนอ่าน · job มีหน้าที่แค่แจ้งเตือนและซ่อมแซม

### 9.4 Ops sheet access และการ redact
- Ops sheet และไฟล์ archive เป็นของบัญชีที่ deploy อยู่ในโฟลเดอร์ Drive ที่ไม่แชร์ · `health` ตรวจ `getSharingAccess() == PRIVATE` และรายชื่อ editors ทุกวัน → ผิดจากที่ตั้งไว้ = alert
- **ห้าม log:** session token, ID token, agent key, Notion token, nonce (เก็บได้แค่ 8 ตัวแรกของ hash)
- **Intake log:** เก็บ source, payloadHash, ความยาว, จำนวน field — **ไม่เก็บข้อความดิบ** (Subject/Context อยู่ใน Notion อยู่แล้ว)
- **Error message:** ผ่าน `redact()` ก่อนเขียน: ตัด `ntn_…`, `secret_…`, `Bearer …`, JWT (`eyJ…`), email → `a***@domain`, ตัวเลข 10 หลักขึ้นไป

### 9.5 Retention
| ข้อมูล | อยู่ใน Ops sheet | Archive | ลบถาวร |
|---|---|---|---|
| Requests ledger | 30 วัน | — | 30 วัน |
| Intake / Activity / Reminder / Error | 180 วัน | ไฟล์ archive รายครึ่งปี (private) | **24 เดือน** (เสนอ — COO ยืนยัน) |
| Reconcile, Identity | ตลอด | — | เมื่อ member ถูกลบ |
| Sessions | จนหมดอายุ | — | ลบรายวัน |

## 10. Deployment

| ส่วน | วิธี |
|---|---|
| Task Hub API | GAS โปรเจกต์ใหม่ `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS` (จำเป็นสำหรับ fetch จาก GitHub Pages) — **การป้องกันอยู่ที่ credential ทุก request** |
| Script Properties | `NOTION_API_KEY`, `NOTION_BOT_ID`, `TASK_HUB_DB_ID`, `TEAM_MEMBER_DB_ID`, `GOOGLE_CLIENT_ID`, `AGENT_KEYS`, `PILOT_MEMBER_IDS`, `OPS_SHEET_ID`, `ADMIN_ALERT_EMAIL` (sessions เก็บแยก key `sess_*`) |
| Frontend | `task-hub.html` ที่ root ของ repo → GitHub Pages workflow เดิม · เมนูใน `index.html` เพิ่มตอน production เท่านั้น |
| Staging | Notion DB "GEM Task Hub (Staging)" + GAS deployment แยก + OAuth origin เดียวกัน · `task-hub.html?env=staging` ชี้ API staging |
| ค่าใช้จ่ายรายเดือน | 0 บาท |
