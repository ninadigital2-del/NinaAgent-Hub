# 02 — Recommended Architecture: GEM OS Edge (Cloudflare) + Central Notification + Multimodal Intake

> สถานะ: **Proposed** — ยังไม่ใช่ Final Technology Decision จนกว่าจะผ่าน POC (ดู [04_PLAN.md](04_PLAN.md))
> หลัก: One Notification Engine. Multiple Systems. · One Infrastructure. Multiple Delivery Channels. · Notion = Single Source of Truth

## 1. สรุปข้อเสนอ (Executive)
1. **ใช้ Cloudflare เป็น "Edge layer" ของ GEM OS** — รับงานที่ GAS ทำไม่ได้หรือทำได้ไม่ดี: อ่าน header (LINE signature), รับไฟล์ขนาดใหญ่ (เสียง/รูป), ถือ secret ที่ไม่ควรอยู่ใน GAS (VAPID private key), ส่ง Web Push, cron ระดับนาที
2. **GAS + Notion ยังเป็น Business layer เดิมทั้งหมด** — Task, owner, rule, permission อยู่ที่เดิม; D1 เก็บเฉพาะ infrastructure data (device, preference, delivery log, LINE mapping) **ไม่มี task database ซ้ำ**
3. **แยกเป็น 3 Worker ตาม service boundary** (deploy แยก, secret แยก, D1 แยก) เชื่อมกันด้วย Service Binding
4. **ลำดับที่ใช้งานได้เร็วที่สุด:** Multimodal Capture บนเว็บ (ไม่แตะ GAS) → Web Push POC → Notification Engine + Task Hub events → LINE

## 2. Architecture Diagram

```mermaid
flowchart LR
  subgraph Client["ผู้ใช้ (Browser / PWA บน macOS, Windows, iOS, Android)"]
    HUB["NinaAgent Hub<br/>GitHub Pages<br/>+ manifest + sw.js"]
  end
  subgraph CF["Cloudflare (account: GEM OS)"]
    INTAKE["Worker: gem-intake<br/>AI Processing Gateway"]
    NOTIFY["Worker: gem-notify<br/>Notification Engine<br/>+ Cron"]
    LINEW["Worker: gem-line (Future)<br/>Webhook gateway"]
    D1N[("D1: gem_notify<br/>devices, prefs,<br/>events, deliveries, audit")]
    D1L[("D1: gem_line<br/>line identity, dedupe")]
    R2[("R2 (Future)<br/>temp media ≤24h")]
  end
  subgraph Google["Google"]
    GAS["Task Hub API (GAS)<br/>business rules + Outbox"]
    GEM["Gemini API"]
  end
  NOTION[("Notion<br/>Single Source of Truth")]
  PUSH["Browser Push Services<br/>FCM / APNs(web) / Mozilla / WNS"]
  LINE["LINE Platform"]

  HUB -- "session token<br/>(media → draft)" --> INTAKE
  INTAKE -- "whoami" --> GAS
  INTAKE -- "transcribe / extract" --> GEM
  HUB -- "createTask (session)<br/>หลังคนยืนยัน" --> GAS
  GAS <--> NOTION
  HUB -- "subscribe / prefs (session)" --> NOTIFY
  NOTIFY -- "whoami" --> GAS
  GAS -- "HMAC-signed events<br/>(Outbox)" --> NOTIFY
  NOTIFY --- D1N
  NOTIFY -- "VAPID Web Push" --> PUSH --> HUB
  LINE -- "webhook + signature" --> LINEW
  LINEW --- D1L
  LINEW -. "service binding" .-> INTAKE
  LINEW -. "agent key (on behalf)" .-> GAS
  NOTIFY -. "channel: LINE (Future)" .-> LINEW
  INTAKE -. "Future" .- R2
```

## 3. Service Boundaries & Permissions

| Worker | ทำอะไร | ถือ secret อะไร | เข้าถึงอะไรได้ | เข้าถึง**ไม่ได้** |
|---|---|---|---|---|
| `gem-notify` | รับ event, หา device, quiet hours, ส่ง Web Push, retry, cleanup, settings API | `VAPID_PRIVATE_KEY`, `GAS_EVENT_SECRET` | D1 `gem_notify`, push endpoints (allowlist) | Notion, Gemini, LINE token |
| `gem-intake` | รับ text/เสียง/รูป → Gemini → **ร่าง** task (ไม่สร้าง task เอง) | `GEMINI_API_KEY` | Gemini, `whoami` ของ Task Hub, D1 quota (ตาราง `intake_usage` ใน `gem_notify` หรือ D1 แยก) | Notion, createTask |
| `gem-line` (Future) | verify signature, dedupe `webhookEventId`, map LINE user → member, reply/push LINE | `LINE_CHANNEL_SECRET`, `LINE_ACCESS_TOKEN`, `TASKHUB_LINE_AGENT_KEY` | D1 `gem_line`, service binding → `gem-intake`, Task Hub API (agent key, allowlist เฉพาะ action ที่จำเป็น) | VAPID, Gemini key |

- Notion API key **ไม่เข้า Cloudflare เลย** → ไม่ขยายสิทธิ์ Notion [Proposed]
- Cloudflare Agents SDK / Durable Objects / framework เพิ่ม: **ไม่ใช้** — Workers + D1 + Cron เพียงพอสำหรับ 15–50 คน [Proposed]
- Queues: **ไม่ใช้ใน Phase แรก** — ใช้ตาราง `deliveries` ใน D1 เป็น durable queue + Cron retry (ลด dependency) และค่อยเพิ่มถ้า volume โต [Proposed]

## 4. Multimodal Intake — Fast Path (ใช้งานได้เร็วที่สุด)

```mermaid
sequenceDiagram
  participant U as ผู้ใช้ (Task Hub)
  participant I as gem-intake
  participant G as Task Hub API (GAS)
  participant AI as Gemini
  U->>I: POST /intake/draft (session, text | audio | images)
  I->>G: whoami(session)
  G-->>I: memberId, role, active
  I->>I: ตรวจขนาด/ชนิดไฟล์, quota ต่อคน/วัน, งบรวม
  I->>AI: ไฟล์ + instruction (ข้อมูลผู้ใช้ = untrusted data)
  AI-->>I: JSON ตาม responseSchema
  I->>I: validate ทุก field, ตัด field ที่ไม่รู้จัก
  I-->>U: drafts[] (ไม่เก็บไฟล์, ไม่เก็บ transcript)
  U->>U: คนตรวจ/แก้ owner, due, workType
  U->>G: createTask × n (session, requestId = intake:<draftId>:<i>)
  G-->>U: HUB-xx (ผ่าน permission + idempotency เดิม)
```

- **ไม่แก้ GAS ใน Phase นี้** — task ถูกสร้างด้วยสิทธิ์ของผู้ใช้เองผ่าน API เดิม [Proposed]
- Schema ร่าง: `{isActionable, transcript, tasks:[{workType: followup|production|none, subject, ownerHint, dueDate, followUpDate, nextAction, brandHint, context, confidence, evidence}]}`
- Owner/Brand: frontend จับคู่ hint กับรายชื่อที่ผู้ใช้มีสิทธิ์เห็น; จับคู่ได้ **ตัวเดียวแบบตรงตัว** เท่านั้น ไม่งั้นเว้นว่าง — **ห้ามเดา** [Proposed]
- `workType = production` → การ์ดเตือนและ **กดสร้างใน Task Hub ไม่ได้** (ตาม Master Brief, Q-A1) [Proposed]
- ไฟล์: เสียง ≤ 3 นาที / 10 MB (MP3, M4A, AAC, WAV, OGG, WebM), รูป ≤ 3 ใบ / 4 MB (JPEG, PNG, WebP, HEIC → browser แปลงเป็น JPEG ≤1600px), text ≤ 8,000 ตัวอักษร [Proposed]
- ส่งไฟล์ให้ Gemini แบบ stream ผ่าน Files API (ไม่ base64 ใน Worker เพื่อประหยัด CPU) แล้วลบไฟล์ทันทีหลังได้ผล; ไม่ใช้ R2 ใน Phase นี้ [Proposed — POC ต้องวัด CPU]
- Guard งบ: 30 ครั้ง/คน/วัน, เตือนที่ 400 บาท/เดือน, หยุด AI ที่ 500 บาท (ยังพิมพ์สร้าง task เองได้ = AI-Enhanced, Not AI-Dependent) [Proposed]

## 5. Central Notification Engine

### 5.1 หลักการแยกหน้าที่
| ชั้น | อยู่ที่ | ตัดสินอะไร |
|---|---|---|
| **Business rules** | ระบบต้นทาง (Task Hub GAS, ในอนาคต Production Hub ฯลฯ) | เกิดอะไรขึ้น, ใครควรรู้ (recipient memberIds), ระดับ `mandatory` หรือไม่, deep link |
| **Notification Engine** | `gem-notify` | ผู้รับยัง active ไหม, preference/quiet hours, device ไหน, dedupe, flood control, template, retry, log |
| **Delivery channel** | adapter ใน `gem-notify` | Web Push (Phase 1), LINE (Future, ผ่าน `gem-line`), In-App (Future, อ่านจาก `deliveries`) |

ระบบอื่นเรียก interface เดียว: `POST /v1/events` (HMAC) — ไม่มีระบบไหน implement การส่งเอง

### 5.2 Event contract (`POST /v1/events`)
```json
{
  "eventId": "taskhub:assigned:HUB-128:v2026-12-04T03:10:22Z",
  "source": "taskhub",
  "type": "task.assigned",
  "occurredAt": "2026-12-04T03:10:22Z",
  "recipients": ["<memberId>"],
  "mandatory": true,
  "notBefore": null,
  "data": { "taskId": "HUB-128", "url": "/NinaAgent-Hub/task-hub.html#task=HUB-128" },
  "sensitive": { "subject": "…" }
}
```
- `eventId` สร้าง deterministic จากต้นทาง → ส่งซ้ำกี่ครั้งก็ dedupe ได้ (`UNIQUE`)
- `sensitive.*` **ไม่ถูกเก็บลง D1 และไม่ถูกใส่ใน payload โดย default** — ใช้เฉพาะเมื่อผู้ใช้เปิด "แสดงรายละเอียดบน notification" เอง [Proposed]
- Header: `X-GEM-Timestamp`, `X-GEM-Signature = HMAC-SHA256(secret, timestamp + "." + body)`; ปฏิเสธถ้าเวลาเพี้ยน > 5 นาที
  (GAS ส่ง header ได้ — ข้อจำกัดของ GAS คืออ่าน header ขาเข้าไม่ได้)

### 5.3 Initial Task Hub events

| Event | type | Recipient | Timing | mandatory | สร้างโดย |
|---|---|---|---|---|---|
| Task Assigned | `task.assigned` | Owner ใหม่ (ไม่แจ้งถ้าสร้างให้ตัวเอง) | ทันทีหลังบันทึกสำเร็จ | ✔ | GAS write path → Outbox |
| Task Reassigned | `task.reassigned` | Owner ใหม่ + Owner เดิม | ทันที | ✔ | GAS write path |
| Awaiting Acknowledgement | `task.ack_overdue` | Owner | ตาม `ACK_THRESHOLD_BD` (ตรวจทุกชั่วโมง, แจ้ง ≤1 ครั้ง/วัน/งาน) | ✔ | GAS job |
| Task Due Today | `task.due_today` | Owner | ตามเวลา Morning ของผู้ใช้ (default 08:30) | — | GAS daily job (`notBefore`) |
| Follow-up Due | `task.followup_due` | Owner | เช่นเดียวกัน | — | GAS daily job |
| Task Overdue | `task.overdue` | Owner | วันละครั้ง | ✔ | GAS daily job |
| Task Completed | `task.completed` | Assigned By (ถ้าไม่ใช่คนปิดเอง) | ทันที | — | GAS write path |

- Task จาก Hub / Hermes / LINE / API อื่น วิ่งผ่าน `TaskService` เดียวกัน → ได้ notification ครบทุกช่องทางโดยอัตโนมัติ [Confirmed: ทุกช่องทางผ่าน Router → TaskService]
- **การแก้ใน Notion โดยตรง:** ADR-007 กำหนดให้คนทั่วไป read-only อยู่แล้ว; ที่เหลือ (admin) ตรวจจับโดย `Jobs.reconcile` รายชั่วโมง → ถ้า Owner เปลี่ยน ส่ง `task.reassigned` (ช้าสุด ~1 ชม.) [Proposed]
- Morning Briefing (สรุปรวมเช้า แทนการเด้งทีละงาน) → Phase 4

### 5.4 Event Processing Flow & Reliability

```mermaid
sequenceDiagram
  participant TS as TaskService (GAS)
  participant N as Notion
  participant OB as Ops sheet: Outbox
  participant W as gem-notify
  participant D as D1
  participant P as Push Service
  TS->>N: write task
  N-->>TS: ok (persisted)
  TS->>OB: append event (PENDING) — ภายใน lock เดียวกับ ledger
  TS-->>TS: ตอบผู้ใช้ทันที (notification ไม่บล็อก task)
  Note over OB,W: job ทุก 1 นาที: drain Outbox
  OB->>W: POST /v1/events (HMAC)
  W->>D: INSERT event (UNIQUE eventId) + deliveries(pending)
  W-->>OB: 202 accepted → Outbox = SENT
  W->>P: send (waitUntil)
  P-->>W: 201 → deliveries = accepted
  P-->>W: 404/410 → device = expired
  P-->>W: 429/5xx → retry (backoff 1m,5m,30m,2h; max 5)
  Note over W: Cron */5: ส่ง pending ที่ถึงเวลา + retry + cleanup
```

- **Outbox pattern บน Ops sheet** (มี ledger/lock อยู่แล้ว ADR-011): เขียน event หลัง Notion สำเร็จเท่านั้น → "ห้ามแจ้งก่อนบันทึก" ✔
- Outbox append ล้มเหลว → **ไม่ทำให้ createTask ล้ม** (catch + log); `Jobs.reconcile` ตรวจ ledger `SUCCEEDED` ที่ไม่มี outbox row แล้วสร้างให้ → ลดความเสี่ยง "บันทึกสำเร็จแต่ event หาย" [Proposed]
- Latency "ทันที" = ภายใน ~1–2 นาที (GAS time trigger ขั้นต่ำ 1 นาที) [Assumption — ยอมรับได้ไหม: **Q-N3**]; ทางเลือกส่ง inline ทันทีหลังตอบ ทำไม่ได้ใน GAS (ไม่มี background หลัง response) และ inline ก่อนตอบจะทำให้ createTask ช้าเมื่อ Worker ช้า
- สถานะ delivery: `pending → processing → accepted | failed | expired | suppressed` — **`accepted` = push service รับแล้ว ไม่ได้แปลว่าแสดงบนเครื่องจริง**; ถ้าต้องการยืนยันการแสดง SW ส่ง `displayed` beacon กลับ (best-effort, Phase 2) [Proposed]
- Flood control: ≤ 20 push/คน/ชั่วโมง, ใช้ `tag` = taskId (แจ้งซ้ำงานเดิมจะแทนที่ของเก่าบนเครื่อง) และ `Topic` header ให้ push service ยุบข้อความค้าง

### 5.5 Notification Data Model (D1 `gem_notify`)

```sql
CREATE TABLE members (            -- mirror สิทธิ์จาก GAS (ไม่ใช่ข้อมูลธุรกิจ)
  member_id TEXT PRIMARY KEY, active INTEGER NOT NULL, role TEXT, synced_at TEXT NOT NULL);

CREATE TABLE devices (
  device_id TEXT PRIMARY KEY,               -- random uuid
  member_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,            -- ผ่าน allowlist host แล้วเท่านั้น
  p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  label TEXT, platform TEXT,                -- "iPhone · Safari (Home Screen)"
  created_at TEXT NOT NULL, last_seen_at TEXT, last_success_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT, revoke_reason TEXT);     -- user|logout|expired|inactive|admin
CREATE INDEX devices_member ON devices(member_id) WHERE revoked_at IS NULL;

CREATE TABLE preferences (
  member_id TEXT PRIMARY KEY,
  push_enabled INTEGER NOT NULL DEFAULT 1,
  categories TEXT NOT NULL DEFAULT '{}',    -- {"task.due_today":true,...} (mandatory ปิดไม่ได้)
  quiet_start TEXT DEFAULT '20:00', quiet_end TEXT DEFAULT '08:00',
  briefing_time TEXT DEFAULT '08:30',
  show_details INTEGER NOT NULL DEFAULT 0,  -- privacy-safe เป็นค่าเริ่มต้น
  preferred_channel TEXT DEFAULT 'webpush', -- Future
  updated_at TEXT NOT NULL);

CREATE TABLE events (
  event_id TEXT PRIMARY KEY, source TEXT NOT NULL, type TEXT NOT NULL,
  mandatory INTEGER NOT NULL, data TEXT NOT NULL,   -- ไม่มีชื่อลูกค้า/subject
  recipients TEXT NOT NULL, not_before TEXT, received_at TEXT NOT NULL);

CREATE TABLE deliveries (
  delivery_id TEXT PRIMARY KEY, event_id TEXT NOT NULL, member_id TEXT NOT NULL,
  device_id TEXT, channel TEXT NOT NULL,
  status TEXT NOT NULL,          -- pending|processing|accepted|failed|expired|suppressed
  attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT,
  http_status INTEGER, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(event_id, device_id, channel));
CREATE INDEX deliveries_due ON deliveries(status, next_attempt_at);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL,
  actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT);   -- ไม่มี secret/endpoint เต็ม

CREATE TABLE intake_usage (       -- งบ AI
  member_id TEXT NOT NULL, day TEXT NOT NULL, calls INTEGER NOT NULL,
  est_cost_thb REAL NOT NULL, PRIMARY KEY(member_id, day));
```
Retention: events/deliveries 90 วัน, audit 180 วัน (ตรงกับ `LOG_RETENTION_DAYS`), ล้างโดย Cron รายวัน [Proposed]

### 5.6 Templates (privacy-safe default)
| type | Title | Body (default) | Body (show_details) |
|---|---|---|---|
| task.assigned | งานใหม่ถึงคุณ | HUB-128 · กดเพื่อดูรายละเอียด | HUB-128 · {subject} |
| task.due_today | งานครบกำหนดวันนี้ | คุณมี 3 งานที่ครบกำหนดวันนี้ | … |
| task.overdue | งานเลยกำหนด | HUB-128 เลยกำหนด 2 วัน | … |
| task.completed | งานเสร็จแล้ว | HUB-128 ถูกปิดแล้ว | … |

ห้ามใส่ชื่อลูกค้า/แบรนด์/subject บน lock screen เป็นค่าเริ่มต้น [Proposed]

## 6. Authentication & Security Design

| ข้อกำหนด | การออกแบบ |
|---|---|
| ผูก subscription กับ verified user | `POST /v1/devices` ต้องมี session → Worker เรียก Task Hub `whoami` → ได้ `memberId` จาก server เท่านั้น; **ไม่รับ memberId/email จาก frontend** |
| Cache การตรวจ session | Cache API key = SHA-256(session) อายุ ≤ 5 นาที (เท่ากับ cache ของ Principal) |
| หลายอุปกรณ์ | 1 member : N devices; ตั้งชื่ออุปกรณ์อัตโนมัติจาก UA |
| Logout | frontend เรียก `DELETE /v1/devices/current` ก่อนล้าง session + `pushManager.unsubscribe()` |
| Account switching | endpoint เป็น UNIQUE → ลงทะเบียนใหม่ด้วยคนอื่น = ย้าย owner + revoke ของเดิม + audit |
| Inactive member | GAS ส่ง `members.sync` รายวัน (และทันทีเมื่อเปลี่ยน) → Worker revoke devices; ตอนส่งตรวจ `members.active` อีกครั้ง |
| Device revocation | หน้า Settings แสดงรายการอุปกรณ์ → revoke ได้; COO revoke ของใครก็ได้ (role check) |
| ตรวจสิทธิ์ก่อนส่ง | ส่งเฉพาะ recipient ที่ต้นทาง (GAS) ระบุใน event ที่ลายเซ็นถูกต้อง; ไม่มี endpoint ให้ user ส่งหาคนอื่น (ยกเว้น test ไปหาตัวเอง) |
| ตรวจสิทธิ์ตอนเปิด deep link | deep link เป็นแค่ URL; ข้อมูลโหลดผ่าน Task Hub API ซึ่งตรวจ session + permission ทุกครั้ง [Confirmed มีแล้ว] |
| Unauthorized subscription | ต้องมี session ที่ valid + rate limit 10 registrations/คน/วัน |
| Unauthorized notification request | `/v1/events` รับเฉพาะ HMAC ถูกต้อง + timestamp ≤5 นาที + eventId ไม่ซ้ำ |
| SSRF / push endpoint | https เท่านั้น, ความยาว ≤ 1024, host ต้องลงท้ายด้วย allowlist: `fcm.googleapis.com`, `web.push.apple.com`, `updates.push.services.mozilla.com`, `push.services.mozilla.com`, `notify.windows.com`; ไม่ follow redirect |
| Rate limiting | ต่อ member (D1 counter) + Cloudflare WAF rate-limit rule พื้นฐาน |
| CORS | อนุญาตเฉพาะ origin ของ Hub |
| API-to-API | GAS→Worker: HMAC; Worker→GAS: session ของผู้ใช้ หรือ agent key ที่มี `allowedActions` จำกัด |
| Secrets | VAPID private key, HMAC secret, Gemini key, LINE secrets อยู่ใน **Cloudflare Secrets** เท่านั้น; ฝั่ง GAS เก็บ HMAC secret ใน Script Properties; VAPID **public** key อยู่ใน frontend ได้ |
| Logs | ไม่ log session, endpoint เต็ม (เก็บ hash), p256dh/auth, subject |
| Audit | device register/revoke, preference change, event accepted, test send, admin action → `audit_log` |

## 7. GAS Integration Plan (Task Hub)
| # | การเปลี่ยนแปลง | Phase | Re-paste Apps Script? |
|---|---|---|---|
| G-1 | ไม่มี — Intake ใช้ `whoami` + `createTask` เดิม | Intake fast path | **ไม่ต้อง** |
| G-2 | Ops sheet tab ใหม่ `Outbox` (eventId, type, payload, state, attempts, createdAt, sentAt) | Notification | ต้อง |
| G-3 | `TaskService`: หลัง write สำเร็จ → `Outbox.enqueue()` สำหรับ assigned/reassigned/completed (try/catch, ไม่ทำให้ write ล้ม) | Notification | ต้อง |
| G-4 | `Jobs.notifyDrain` ทุก 1 นาที: ส่ง PENDING ไป Worker (HMAC), mark SENT/FAILED, backoff | Notification | ต้อง |
| G-5 | `Jobs.notifyDaily` (08:00 ก่อน briefing) + `notifyAckHourly`: ใช้ `Rules.computeFlags` สร้าง due_today / followup_due / overdue / ack_overdue พร้อม `notBefore` | Notification | ต้อง |
| G-6 | `Jobs.reconcile`: ledger SUCCEEDED ไม่มี outbox → สร้าง; external Owner change → reassigned event | Notification | ต้อง |
| G-7 | `members.sync` event (active/role) | Notification | ต้อง |
| G-8 | `source = 'Intake'` / `'LINE'` แยก capture rate | Intake/LINE | ต้อง |
| G-9 | action `createTaskOnBehalf` สำหรับ `gem-line` (agent key + verified LINE mapping) | LINE | ต้อง |

Script Properties ใหม่: `NOTIFY_URL`, `NOTIFY_EVENT_SECRET` · Watchdog เดิมครอบคลุม job ใหม่ (เพิ่มใน `JOB_SPECS`)

## 8. PWA & Service Worker Strategy

| เรื่อง | การออกแบบ |
|---|---|
| Origin / scope | Hub อยู่ที่ `https://ninadigital2-del.github.io/NinaAgent-Hub/` → วาง `sw.js` และ `manifest.webmanifest` ที่ root ของ repo → scope `/NinaAgent-Hub/` (ไม่กระทบ repo อื่นบน origin เดียวกัน แต่ **origin ยังแชร์กัน** → Q-N1) |
| Manifest | `name: "GEM OS"`, `short_name: "GEM"`, `start_url: "./index.html?source=pwa"`, `scope: "./"`, `display: "standalone"`, icons 192/512 + maskable + `apple-touch-icon` 180 |
| Service Worker | ทำแค่ `push`, `notificationclick`, `pushsubscriptionchange` — **ไม่มี fetch handler / ไม่ cache API, ข้อมูลลูกค้า หรือ credential** ใน Phase 1 เพื่อไม่กระทบ module เดิม |
| Notification click | เปิด/โฟกัสหน้าต่างที่มีอยู่แล้วไปที่ `data.url` (ต้องอยู่ใน scope เท่านั้น — กัน open redirect) |
| Permission | ขอเฉพาะเมื่อผู้ใช้กดปุ่ม "เปิดการแจ้งเตือน" (user gesture) — ไม่ขอทันทีที่เปิดหน้า |
| iOS | ต้อง iOS/iPadOS 16.4+ และ **Add to Home Screen ก่อน** แล้วเปิดจากไอคอน → หน้าแนะนำ 3 ขั้นตอนพร้อมรูป; ตรวจ `navigator.standalone` เพื่อบอกผู้ใช้ว่ายังไม่ได้ติดตั้ง |
| Test notification | ปุ่ม "ส่งทดสอบ" → `POST /v1/devices/:id/test` ส่งหาเครื่องตัวเองเท่านั้น |
| Custom domain ในอนาคต | ถ้าย้าย domain subscription ทั้งหมดต้องลงทะเบียนใหม่ → ตัดสินใจ domain ก่อน rollout ทั้งทีม (Q-N1) |

## 9. Notification Settings (หน้าใหม่ใน Hub)
- เปิด/ปิด Web Push บนอุปกรณ์นี้ + สถานะ permission ของ browser/OS (แสดงวิธีแก้ถ้า denied)
- ปุ่มส่งทดสอบ
- หมวดแจ้งเตือน: **บังคับโดยบริษัท** (assigned, reassigned, ack overdue, overdue — ปิดไม่ได้) / **เลือกได้** (due today, follow-up due, completed)
- อุปกรณ์ที่ลงทะเบียน + ปุ่มเพิกถอน
- Quiet hours (default 20:00–08:00; mandatory ถูกเลื่อนไปส่งตอนจบ quiet hours) [Proposed — Q-N4]
- เวลา Morning Briefing
- แสดงรายละเอียดงานบน notification (default ปิด)
- ช่องทางที่ต้องการ (Future: Web Push / LINE)

## 10. LINE Integration Gateway (Future — ออกแบบไว้ให้ต่อได้)
- `gem-line` ตรวจ `X-Line-Signature` (HMAC-SHA256 ของ raw body ด้วย channel secret) **ก่อน parse ทุกครั้ง**, dedupe `webhookEventId` ใน D1 (เก็บ 7 วัน)
- LINE identity: ผูกด้วย one-time code 6 หลักที่ออกจาก Hub (login แล้ว) → เก็บ hash, หมดอายุ 10 นาที, ใช้ครั้งเดียว, ผิด 5 ครั้ง/ชม. → ล็อก 1 ชม.; **ไม่ใช้ display name** เป็นหลักฐาน
- ข้อความ/เสียง/รูปจาก LINE → service binding ไป `gem-intake` → ตอบกลับเป็นร่าง + ปุ่มยืนยัน → `createTaskOnBehalf` (G-9)
- LINE เป็น delivery channel ของ `gem-notify` ผ่าน adapter (reply ฟรี, push มีโควตา — ดู 03)
