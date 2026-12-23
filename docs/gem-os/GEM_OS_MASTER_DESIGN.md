# GEM OS — Master Design (Single Source of Truth: Architecture)

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06 · ตรงกับ COO Decisions 2026-12-04 (D-028–D-031), Change Requests 2026-12-06 (D-039–D-042) และ Master Design Brief "Zero Invisible Work" v0.1
> **กติกา:** เอกสารนี้ชนะเอกสารอื่นเมื่อขัดกัน · การเปลี่ยน Approved decision ต้องผ่าน change control (Brief §13.4) และบันทึกใน [Decision Log](GEM_OS_DECISION_LOG.md)
> ป้าย: **[Confirmed]** เห็นในโค้ด/ข้อมูล/เอกสารผู้ให้บริการ · **[Approved]** COO อนุมัติ · **[Proposed]** รออนุมัติ · **[Assumption]** ยังไม่ยืนยัน · **[Open]** รอเจ้าของตอบ
> ชุดเอกสารหลัก: **Master Design** (ไฟล์นี้) · [Roadmap](GEM_OS_ROADMAP.md) · [Decision Log](GEM_OS_DECISION_LOG.md) · [Feature Backlog](GEM_OS_FEATURE_BACKLOG.md) · [Project Status](GEM_OS_PROJECT_STATUS.md)

## 0. Development Rules — Existing System Awareness & Reuse [D-043]
1. Discover before design · 2. Reuse before build · 3. Extend before replace · 4. Single Business Logic · 5. Single Source of Truth · 6. Avoid duplicate workflows · 7. Preserve backward compatibility

- ก่อนเสนอ architecture/feature/implementation ใหม่ ต้องตรวจ source code + business logic ของ module ที่เกี่ยวข้อง และบันทึกใน [01 System Audit](01_SYSTEM_AUDIT.md) (ไม่สร้างเอกสารซ้ำ)
- **AI Capture เป็น input channel ของระบบเดิม ไม่ใช่ระบบจัดการงานชุดใหม่**
- เสนอ function/module ใหม่ได้เมื่ออธิบายได้ว่าของเดิมไม่พอเพราะอะไร และ reuse อะไรได้บ้าง
- ใช้กับทุก module ของ GEM OS · เปลี่ยน Approved Decision ต้องผ่าน change control

## 1. North Star, Principles, Routing Rule

**North Star:** Zero Invisible Work — งานทุกชิ้นถูกบันทึก มีเจ้าของ และมองเห็นได้ (D-001)

| หลัก (Brief §3) | ผลต่อการออกแบบ |
|---|---|
| Visibility before optimization | ทำ Capture + Visibility ก่อน Traffic/AI allocation (D-009, D-010) |
| One record, multiple views | Notion เป็น SoT; D1 เก็บเฉพาะข้อมูลเทคนิค ไม่มี task DB ซ้ำ (D-018) |
| No double entry | งานเดียวไม่ถูกบันทึกสองที่; record ที่เกี่ยวข้อง link กันได้ (D-004) |
| Capture must be easy | Web Capture ก่อน แล้วตามด้วย LINE — ใช้ intake เดียวกัน (D-039) |
| Human decision, system-supported | AI ทำ "ร่าง" เท่านั้น คนยืนยันก่อนสร้าง (D-015) |
| Individual capacity | capacity คิดต่อคน รวมทุกบทบาท (D-007) |
| Management by exception | แจ้งเฉพาะเรื่องที่ต้องทำ (assigned, due digest) ไม่เด้งทุกการเปลี่ยนแปลง |

**Routing rule [Approved, D-002/D-003/D-040]:** งานติดตาม/ความรับผิดชอบที่ไม่ใช่ชิ้นงานส่งมอบ → **Task Hub** · ชิ้นงานส่งมอบ (deliverable) → **Production Tasks DB** (จัดการใน Capacity Board, รอ PM assign) — ไม่สร้างใน Task Hub

**นิยาม [D-042]:** งานผลิต = งานใน Capacity Board / Production Tasks DB · Production Hub = หน้าใหม่ในอนาคตที่แทนชีทงานกราฟิกส่วนตัว และเชื่อมกับ Capacity Board ผ่าน Notion

## 2. System Context

| Layer | ระบบ | หน้าที่ | สถานะ |
|---|---|---|---|
| Frontend | NinaAgent Hub บน GitHub Pages (`/NinaAgent-Hub/`) | UI ทุกโมดูล, Task Hub, หน้า review, (อนาคต) `sw.js` | [Confirmed] |
| Business | Google Apps Script (Task Hub API และ API อื่น) | rules, permission, idempotency, Activity log, jobs | [Confirmed] |
| Source of Truth | Notion (Tasks DB, GEM Team Member, Production Tasks) | ข้อมูลธุรกิจทั้งหมด + master directory ของคน | [Confirmed] |
| Edge | Cloudflare Worker **`gem-edge`** + D1 | LINE gateway, intake/AI gateway, Web Push, cron — ข้อมูลเทคนิคเท่านั้น | [Approved, ยังไม่สร้าง] |
| AI | Gemini (paid tier) | ถอดเสียง, อ่านรูป/PDF, สกัดรายการงานเป็น JSON | [Approved — ภายใต้ privacy/cost review] |
| Channels | LINE OA ใหม่ (Messaging API), Web Push (VAPID) | รับ capture / ส่งแจ้งเตือน | [Approved] |
| Optional | Hermes (agent key เดิม) | ช่องทางเสริม ไม่ใช่ dependency | [Confirmed] |

```mermaid
flowchart LR
  subgraph Client["ผู้ใช้"]
    LINEAPP["LINE app"]
    HUB["NinaAgent Hub (GitHub Pages)<br/>+ sw.js (Web Push)"]
  end
  subgraph CF["Cloudflare"]
    EDGE["Worker gem-edge<br/>line/ · intake/ · push/ · taskhub/ · auth/<br/>+ Cron (2 นาที)"]
    D1[("D1<br/>bindings · jobs · devices<br/>feed cursor · logs")]
  end
  subgraph Google
    GAS["Task Hub API (GAS)<br/>TaskService · Activity log"]
    GEM["Gemini API"]
  end
  NOTION[("Notion — SoT")]
  PUSH["Browser push services"]
  LINEAPP -- "webhook (signature)" --> EDGE
  EDGE -- "reply / push" --> LINEAPP
  HUB -- "session" --> EDGE
  EDGE -- "whoami (session)" --> GAS
  EDGE -- "edge-line key + actAs<br/>createTask" --> GAS
  EDGE -- "edge-notify key (read-only)<br/>notifyFeed / dueDigest" --> GAS
  EDGE -- "media + schema" --> GEM
  EDGE --- D1
  EDGE -- "VAPID" --> PUSH --> HUB
  HUB -- "session: createTask ฯลฯ" --> GAS
  GAS <--> NOTION
```

กฎสำคัญ: **Notion API key ไม่เข้า Cloudflare** · Worker ไม่เขียน Notion โดยตรง — ทุก write ผ่าน `TaskService` ของ GAS (permission + idempotency + Activity log เดิม)

## 3. `gem-edge` — Worker เดียว [Approved, D-028]

### 3.1 Modules
| Module | หน้าที่ | Secret ที่ใช้ |
|---|---|---|
| `auth/` | ตรวจ Task Hub session ผ่าน `whoami` (cache ≤5 นาทีด้วย hash+pepper), CORS, rate limit | `SESSION_CACHE_PEPPER` |
| `line/` | ตรวจ `X-Line-Signature` ก่อน parse, dedupe `webhookEventId`, link code/binding/unlink, loading animation, reply/push | `LINE_CHANNEL_SECRET`, `LINE_ACCESS_TOKEN` |
| `intake/` | รับ text/voice/audio/image/PDF → Gemini → ร่าง → validate → job + review | `GEMINI_API_KEY` |
| `taskhub/` | client ของ Task Hub API (createTask ต่อรายการ, lookup, getRequestStatus, notifyFeed, dueDigest) | `TASKHUB_KEY_LINE`, `TASKHUB_KEY_NOTIFY` |
| `push/` | devices, VAPID send, retry, cleanup, polling cron | `VAPID_PRIVATE_KEY` |

Environment แยก: `gem-edge-staging` / `gem-edge` (secret แยกชุด) · 2FA ของ account ไม่ถือเป็น runtime security · แยกเป็นหลาย Worker ได้ภายหลังโดยย้าย module + key ของมัน

### 3.2 Route → Authentication → Authorization
| Route | ผู้เรียก | Authentication | Authorization |
|---|---|---|---|
| `POST /line/webhook` | LINE Platform | HMAC raw body (channel secret) ก่อน parse | ผู้ส่งต้องมี binding ที่ไม่ถูก revoke → GAS ตรวจ Active/สิทธิ์ทุกคำสั่ง |
| `POST /line/link/start`, `DELETE /line/link` | Hub | session → `whoami` | ของตัวเองเท่านั้น; ถอนของคนอื่น = Executive/System Admin |
| `GET/POST /intake/jobs/:id` | Hub (หน้า review) | session → `whoami` | เจ้าของ job เท่านั้น |
| `POST /push/devices`, `DELETE /push/devices/:id`, `POST /push/test` | Hub | session → `whoami` | อุปกรณ์ของตัวเองเท่านั้น |
| `scheduled` (cron) | Cloudflare | ภายใน | ใช้ scoped key ของงานนั้นเท่านั้น |
| `GET /health` | ทุกคน | — | ok/version เท่านั้น |

CORS เฉพาะ origin ของ Hub · rate limit ต่อ member/IP · **ไม่มี route ให้ browser ส่ง notification ไปหาคนอื่น**

### 3.3 Scoped keys (Task Hub agent keys — GAS เก็บเฉพาะ SHA-256 hash ใน `AGENT_KEYS`)
| Key | ชนิด | `allowedActions` | ข้อจำกัด |
|---|---|---|---|
| `edge-line` | **delegate** — ต้องส่ง `actAs` = memberId จาก binding | `createTask`, `lookup`, `getRequestStatus` | `actAs` ถูกตรวจแบบ session user (Active, pilot, Role) · source = `LINE` · [Confirmed — โค้ด A-1 เสร็จ] |
| `edge-notify` | read-only | `notifyFeed`, `dueDigest`, `lookup` | ไม่มี write · [Approved — action ยังไม่สร้าง] |
| `edge-production` (Capacity Board) | สร้างงานรอ assign เท่านั้น | `createTask` (ห้าม assignee) | ห้าม assign/edit/delete · ต้องมี auth ของ Capacity Board ก่อน [Approved, D-040] |

ปิด key ใดก็ได้ทันทีโดยลบ hash ออกจาก `AGENT_KEYS` โดยไม่กระทบอีกตัว

## 4. Identity & Access (สรุป — รายละเอียด [08](08_ACCESS_MANAGEMENT.md))
- **Login:** Google Sign-In → Ops tab `Logins` (email→memberId) → bind Google `sub` ใน tab `Identity` → session (เก็บแค่ hash) [Confirmed]
- **ทุก request:** `Principal.resolve` ตรวจ Active + `PILOT_MEMBER_IDS` + `Role` → `Config.PERMISSIONS`; System Admin = Script Property `SYSTEM_ADMIN_MEMBER_IDS` [Confirmed]
- **Master directory:** Notion **GEM Team Member** เป็นผู้ตัดสิน Active และสิทธิ์ [Approved, D-031]
- **LINE identity:** D1 `line_bindings(line_user_id PK, member_id, channel, verified_at, revoked_at, revoked_by)` ผูกด้วย one-time code จาก Hub (login แล้ว; hash, 10 นาที, ใช้ครั้งเดียว, ผิด 5 ครั้ง/ชม. ล็อก) · ไม่ใช้ display name · **ไม่แตะ LINE Identities DB และ Make flows เดิม** [Approved, D-031]
- **Access Level / Module Access:** [Proposed, D-032] — รอ COO อนุมัติ Permission Matrix (08 §3)

## 5. Intelligent Work Capture / Multimodal Intake [Approved, D-011/D-033/D-039/D-040]

> ✅ **CR-1 (D-044) อนุมัติ 2026-12-07** — Web Capture = แท็บ "ให้ AI อ่าน" ในปุ่ม + New Task ของ Task Hub, หลังบ้าน Meeting Agent · ข้อความเดิม: Deep audit พบว่า Meeting Agent มี web capture หลาย input → Review → Project/Production Task อยู่แล้ว ([01 §8.2](01_SYSTEM_AUDIT.md)) — เสนอให้ Web Capture ต่อยอด Meeting Agent แทนการสร้าง `intake/` ใหม่ใน `gem-edge` · ส่วนนี้จะถูกปรับเมื่อ COO อนุมัติ

**ความหมายของ "Universal Capture" [D-036]:** ไม่ใช่ระบบใหม่ — คือชื่อเรียกการขยาย Intelligent Work Capture / Multimodal Intake ตัวเดียวกันนี้ (`intake/`)

### 5.1 Inputs (Release 1 = เว็บ Hub; LINE ตามมาด้วย intake เดียวกัน — D-039)
| Input | ขอบเขต |
|---|---|
| ข้อความ | ≤ 8,000 ตัวอักษร |
| เสียง/voice | ≤ 3 นาที / 10 MB (M4A, AAC, MP3, WAV, OGG, WebM) — ประชุมเต็มใช้ Meeting Agent เดิม |
| รูป/screenshot | ≤ 3 ใบ / 4 MB |
| ลายมือ (Goodnotes export เป็นรูป/PDF) | ช่องทางเดียวกับรูป/PDF · ความแม่นยำลายมือไทยต้องผ่าน POC |
| PDF | ≤ 20 หน้า / 15 MB, ตรวจ magic bytes (รายละเอียด [09](09_PDF_CAPTURE.md)) |
| หลายรายการในชิ้นเดียว | แยกเป็นหลายร่าง |

### 5.2 Flow
```mermaid
sequenceDiagram
  participant U as ผู้ใช้ (Hub เว็บ / LINE)
  participant E as gem-edge
  participant AI as Gemini
  participant G as Task Hub API
  U->>E: ข้อความ / ไฟล์
  E->>E: ตรวจ signature หรือ session, binding, ขนาด/ชนิด, quota
  E->>E: สร้าง intake job (D1) + loading
  E->>AI: ไฟล์ + instruction (เนื้อหาผู้ใช้ = untrusted data)
  AI-->>E: JSON ตาม schema
  E->>E: validate, จับคู่ owner/brand แบบตรงตัวเท่านั้น (ไม่เดา)
  E-->>U: ร่างทั้งหมดในหน้า review บนเว็บ (LINE: ≤5 รายการเป็น Flex, มากกว่านั้นเปิดหน้าเว็บ)
  U->>E: ยืนยัน/แก้ทีละรายการ
  E->>G: งานติดตาม → Task Hub createTask (เว็บ: session ผู้ใช้ · LINE: edge-line + actAs)
  E->>G: งานผลิต → Capacity Board createTask แบบรอ assign (scoped key)
  G-->>E: HUB-xx / Production Task จริง → แจ้งผลตามที่ server ยืนยัน
```

### 5.3 Classification & Routing (ปัจจุบัน)
| Class | การจัดการ |
|---|---|
| `task` | สร้างใน Task Hub หลังยืนยัน |
| `production` | **ไม่สร้างใน Task Hub** (D-016) → สร้าง Production Task ใน Project ที่ตรงตัว หรือ Bot Inbox ของ PM, Status `Not started`, ไม่มี Assignee → คิว "งานรอ assign" ของ Capacity Board [Approved, D-040] |
| `info` | แสดงเป็นข้อมูล ไม่สร้างอะไร |
| `unclear` | ขอให้ผู้ใช้ระบุ |

- จับ Brand / Project / Owner / Deadline / Follow-up แบบตรงตัวเท่านั้น ไม่ชัด = ว่าง (Project ไม่ชัด → Bot Inbox ของ PM)
- Idempotency: requestId `web-<jobId>-<i>` / `line-<jobId>-<i>` (ผ่าน regex เดิม `^[A-Za-z0-9-]{8,64}$`) + duplicate check 3 ชั้น (09 §6)
- ไม่เก็บไฟล์ดิบ · ร่างอยู่ใน D1 ≤ 72 ชม. · quota ต่อคน/วัน + hard stop งบ AI (AI-Enhanced, Not AI-Dependent)
- **ไม่แจ้งสำเร็จก่อน server ยืนยัน** — ทุกรายการแสดงผลจริง (HUB-xx หรือ error)

### 5.4 Shared standards & การขยาย [D-037, D-038]
- **Data Dictionary + Routing Rules** เป็นมาตรฐานกลางที่ใช้ร่วมกันทั้ง **Company AI** และ **Personal AI** — นิยาม field/ค่า/ปลายทาง ที่เดียว ไม่แยกตาม agent
- **Routing ไปหลาย database** เป็น **ความสามารถของ Intake Service เดิม** เพิ่มทีละปลายทาง — MVP route ไป Task Hub + Production Tasks DB (D-040); ปลายทางอื่น (Content, Brain) อยู่ใน Backlog ([Backlog](GEM_OS_FEATURE_BACKLOG.md) F-01/F-02)

### 5.x Approved Business Requirements — QT & Workflow (COO Addendum 2026-12-07)
**Business requirements (Approved):** ใช้ Project/QT/Permission/Validation เดียวกับ Capacity Board · AI เสนอ Project จากข้อมูลจริง · ตรวจซ้ำ Project/Task/QT · Production Task = Not started, ไม่มี Graphic Assignee, ไม่เขียนชีทจนกว่าจะ assign · แยกงานที่ลูกค้าสั่งจริงออกจากขั้นตอนที่ AI แนะนำ · แยก Contractual Scope จาก Internal Workflow · ไม่ขยาย Scope ลูกค้าเอง · ไม่แตก Task ทุก checklist · ไม่เดา Owner/Deadline/Project/QT · คนยืนยันก่อนสร้าง · ไม่แก้ QT ต้นฉบับ · AI ใช้สิทธิ์และ rules เดียวกับผู้ใช้

**Technical implementation (Accepted D-045–D-049, 2026-12-07):** ไม่มี Bot Inbox ใน Capture · เริ่มจาก QT ใน Scope Baseline (อ่านอย่างเดียว) · เสนอ Task จาก SOP Core Steps ของ Service Type · ดู [01 §8.9](01_SYSTEM_AUDIT.md)

## 6. Notification [Approved, D-019/D-029]

### 6.1 Polling design (แทน Outbox)
| Requirement | การออกแบบ |
|---|---|
| Read-only | key `edge-notify`; `notifyFeed` อ่าน Ops tab `Activity` เขียนแค่ heartbeat |
| Persistent cursor | D1 `feed_state(name PK, cursor_row, cursor_ts, lease_until, updated_at)` · cursor ขยับ**หลัง**บันทึก deliveries สำเร็จ |
| Dedupe | `event_key = activity:<row>:<taskId>:<action>` UNIQUE · delivery UNIQUE(event_key, device_id) |
| Safe retry | 429/5xx/network → 1, 5, 30 นาที (สูงสุด 3) · 404/410 → ถอน device |
| Missed-event recovery | อ่านต่อจาก cursor เมื่อกลับมา · scan ย้อน 24 ชม. วันละครั้ง (dedupe) · event > 24 ชม. → log `expired` ไม่ส่ง |
| Concurrency | lease ใน D1 (`lease_until = now+90s`) — cron ซ้อนไม่ส่งซ้ำ |
| Failure log | D1 `job_runs` เก็บ 30 วัน |
| Completeness | ทุกช่องทาง (Hub, Hermes, LINE, API) ผ่าน `TaskService` → เขียน Activity [Confirmed] |
| Permission re-check | ผู้รับผ่าน `Principal.resolve` ตอนอ่าน; device revoke → ไม่ส่ง; deep link → Task Hub ตรวจสิทธิ์อีกครั้ง |
| Usage monitoring | GAS เก็บ `lastFeedPollAt` → watchdog เดิมแจ้ง admin ถ้าไม่ถูก poll > 15 นาที |
| Delay | **ไม่รับประกันเวลาส่ง** (รอบ 2 นาที + ความเร็ว GAS) |

**Events ใน MVP:** `task.assigned` (owner ใหม่ ≠ ผู้กระทำ) · `due digest` 08:30 (1 ข้อความ/คน/วัน, dedupe `digest:<member>:<date>`) — event อื่นอยู่ใน Backlog

### 6.2 Payload & PWA
- **Privacy-safe** (D-024): แสดง Task ID + ประเภทเหตุการณ์ ไม่มีชื่อลูกค้า/subject บน lock screen; D1 ไม่เก็บ subject
- `sw.js` + `manifest.webmanifest` ที่ root repo → scope `/NinaAgent-Hub/` · SW ทำแค่ `push`, `notificationclick` (เปิด URL ใน scope เท่านั้น), `pushsubscriptionchange` — **ไม่มี fetch handler/cache** (D-025)
- ขอ permission เมื่อผู้ใช้กดปุ่มเท่านั้น · iOS 16.4+ ต้อง Add to Home Screen · ปุ่มส่งทดสอบหาเครื่องตัวเอง
- Logout → ลบ device ก่อนล้าง session · endpoint UNIQUE (สลับบัญชี = ย้าย owner + revoke เดิม) · endpoint host allowlist (FCM, Apple, Mozilla, WNS), https, ไม่ follow redirect

## 7. D1 Data (ข้อมูลเทคนิคเท่านั้น — D-018)
| ตาราง | ใช้กับ | หมายเหตุ |
|---|---|---|
| `line_bindings`, `link_codes` | line/ | code เก็บ hash, อายุ 10 นาที |
| `webhook_events` | line/ | dedupe `webhookEventId` เก็บ 7 วัน |
| `intake_jobs`, `intake_items` | intake/ | ร่าง ≤ 72 ชม., ไม่มีไฟล์ดิบ |
| `intake_usage` | intake/ | quota/งบต่อคนต่อวัน |
| `devices` | push/ | endpoint UNIQUE, p256dh/auth, revoked_at/reason |
| `feed_state`, `events`, `deliveries` | push/ | cursor/lease, dedupe, retry |
| `job_runs`, `audit_log` | ทุก module | job 30 วัน, audit 180 วัน; ไม่มี secret/session/endpoint เต็ม |

ถ้า D1 หายทั้งหมด: เสีย binding/device/ร่าง (ผูก/ลงทะเบียนใหม่ได้) — **ไม่เสียข้อมูลธุรกิจ** · Schema SQL เขียนเป็น migration ใน A-2

## 8. Security Controls
| เรื่อง | การควบคุม |
|---|---|
| Secrets | Cloudflare Secrets เท่านั้น (staging/prod แยก) · GAS เก็บ hash ของ agent key · ห้ามอยู่ใน frontend/repo/logs · VAPID public key อยู่ frontend ได้ |
| Inbound LINE | ตรวจ signature ก่อน parse ทุกครั้ง |
| Browser → Worker | session → `whoami` เท่านั้น ไม่รับ memberId/email จาก client |
| Worker → GAS | scoped agent key + `allowedActions` + (delegate) `actAs` ที่ถูกตรวจซ้ำ |
| AI input | เนื้อหาผู้ใช้เป็น untrusted data · validate output ทุก field · ตัด field ที่ไม่รู้จัก |
| Privacy | ไม่เก็บไฟล์ดิบ/transcript ถาวร · Gemini paid tier (ไม่ใช้ข้อมูลเทรน) · payload privacy-safe |
| Logs/Audit | ไม่ log session, endpoint เต็ม, subject · audit: bind/unbind, device, admin action |
| Failure isolation | Notification ล้ม **ไม่ทำให้สร้างงานล้ม** · LINE ล่ม Task Hub ยังใช้ได้ |
| ข้อค้างที่ต้องปิดก่อนประกาศ production | Capacity Board ไม่มี auth (B-2) · Content Performance ใช้ static code · GAS URL อยู่ใน `index.html` · origin github.io แชร์กับ repo อื่น (ดู [Status](GEM_OS_PROJECT_STATUS.md)) |

## 9. Platform Limits & Cost
**Cloudflare — [Confirmed จาก developers.cloudflare.com, ตรวจ 2026-12-06]**
| บริการ | Free | Paid ($5/เดือน) | ผลต่อการออกแบบ |
|---|---|---|---|
| Workers requests | 100,000/วัน | 10 ล้าน/เดือน | ใช้จริง < 3,000/วัน |
| Workers CPU | **10 ms/invocation** | 30 s default (สูงสุด 5 นาที), 30 ล้าน CPU-ms/เดือน | เวลารอ Gemini/LINE (I/O) ไม่นับ CPU · ห้าม base64/parse ไฟล์ใหญ่ใน Worker → stream |
| `waitUntil` หลังตอบ | ≤ 30 วินาที | ≤ 30 วินาที | งาน PDF 20–60 วินาที **ไม่พอ** → ใช้ Queue consumer |
| Queues | **มีใน Free แล้ว** (ตั้งแต่ 2026-02-04): 10,000 ops/วัน (~3,300 ข้อความ), เก็บ 24 ชม. | 1 ล้าน ops/เดือน, เก็บ ≤14 วัน | consumer wall time 15 นาที · ไม่ต้องอัปเกรดเพื่อใช้ Queues |
| Subrequests | 50 ภายนอก / 1,000 ไปบริการ Cloudflare ต่อ invocation | 10,000 | push batch ≤ 40 ต่อรอบ |
| Cron | wall time 15 นาที | — | polling 2 นาที = 720 รอบ/วัน |
| D1 | 5 ล้าน rows read/วัน, 100,000 rows written/วัน, 5 GB · **เกินแล้ว query ล้ม** (บังคับตั้งแต่ 2026-09-01) | 25 พันล้าน read, 50 ล้าน write/เดือน | ใช้ index ทุก query ของ cron · ใช้จริง < 10,000 writes/วัน |

**ประมาณค่าใช้จ่าย/เดือน (14 คน)**
| รายการ | ประมาณ |
|---|---|
| Cloudflare | **0 บาท** ถ้า CPU ≤ 10 ms ต่อ invocation (วัดใน POC P-2) · ไม่งั้น ~175 บาท (Workers Paid) |
| Gemini (text/voice/image) | ~30–100 บาท [Assumption] |
| Gemini PDF | ~0.3 บาท/ไฟล์ → 200 ไฟล์ ≈ 60 บาท [Assumption] |
| LINE | reply ฟรี; push ผล PDF ภายในโควตาแพ็กเกจฟรี [Assumption] |
| **รวม** | **≈ 90–160 บาท** (กรณี Free) · สูงสุด ≈ 250–350 บาท (กรณี Paid) — ต่ำกว่า 500 บาททั้งสองกรณี |

GAS quota ของ polling (~720 calls/วัน) [Assumption — ตรวจใน POC]

## 10. Rollback
| ส่วน | วิธี |
|---|---|
| Worker | rollback version ใน Cloudflare (วินาที) · staging ก่อนทุกครั้ง |
| LINE | ปิด webhook ใน LINE console → บอทเงียบ, Task Hub ไม่กระทบ |
| Push | หยุด cron · `sw.js` kill-switch |
| GAS | เลือก deployment version เดิม · action ใหม่เป็น additive · ลบ hash ใน `AGENT_KEYS` เพื่อตัด key |

## 11. Risks & Limitations
| # | ความเสี่ยง | การจัดการ |
|---|---|---|
| R-1 | iOS ต้อง Add to Home Screen + 16.4+ | หน้าแนะนำ + ตรวจสถานะ; LINE เป็นช่องทาง capture หลักอยู่แล้ว |
| R-2 | macOS/Windows ต้องเปิด browser process | แจ้งผู้ใช้; ข้อความค้างแสดงเมื่อเปิด (TTL 24 ชม.) |
| R-3 | push service ตอบ 201 ≠ แสดงจริง | สถานะ `accepted` เท่านั้น ไม่อ้างว่า "ส่งถึงแล้ว" |
| R-4 | CPU 10 ms ของ Free | stream ไฟล์, วัดใน POC; สำรองงบ Paid (D-035) |
| R-5 | LINE reply token หมดอายุก่อน PDF เสร็จ | ตอบผลด้วย push message + loading animation |
| R-6 | origin `github.io` แชร์กับ repo อื่น | ยอมรับใน MVP (ไม่มีโดเมนบริษัท); custom domain ใน Backlog — ย้ายภายหลังต้องลงทะเบียน push ใหม่ |
| R-7 | Web Push crypto | ใช้ library ที่ทดสอบแล้ว + test vectors RFC 8291 |
| R-8 | ค่า AI เกินงบ | quota ต่อคน + hard stop + budget alert |
| R-9 | แก้ Notion โดยตรงตรวจจับช้า (~1 ชม.) | ADR-007 (Task Hub) จำกัดคนแก้ใน Notion อยู่แล้ว |
| R-10 | D1 Free เกินโควตาแล้ว query ล้ม | index ทุก query, retention cleanup, เฝ้า usage dashboard |

## 12. Supporting Specs (รายละเอียดเฉพาะเรื่อง — Master Design ชนะเมื่อขัดกัน)
| เอกสาร | ใช้เป็น |
|---|---|
| [01 System Audit](01_SYSTEM_AUDIT.md) | หลักฐานระบบเดิม, reuse map, security findings |
| [03 Evaluation & Cost](03_EVALUATION_AND_COST.md) | เหตุผลเลือก Web Push vs FCM vs OneSignal (ตัวเลข limit ใช้ §9 ของไฟล์นี้) |
| [06 Graphic Production Redesign](06_GRAPHIC_PRODUCTION_REDESIGN.md) | ข้อเสนอ Production Allocation (Proposed, รอ Q-A1) |
| [08 Access Management](08_ACCESS_MANAGEMENT.md) | Role/Access Level, Permission Matrix (Proposed), on/offboarding, LINE binding |
| [09 PDF Capture](09_PDF_CAPTURE.md) | PDF flow, schema, limits, acceptance tests |
| [13 Production Hub Design Review v3.1](13_PRODUCTION_HUB_DESIGN_REVIEW.md) | Phase 2 execution layer แทนชีทกราฟิก (Proposed) · Capacity/Brief/Integrity/Migration/Review parity/LINE/Rollback · Read-only Audit (Make.com, Meeting Agent, Content Planner) · Decision Approval Checklist §23 (19 ข้อ) |
| [14 Status Ownership & Transition Matrix](14_STATUS_OWNERSHIP_MATRIX.md) | เจ้าของสถานะ/ฟิลด์ต่อระบบ, transition ที่อนุญาต, กติกา bulk/mirror, ความหมายวันที่ (As-Is Confirmed + To-Be Proposed) — D-088 |
| [GEM Task Hub](../gem-task-hub/README.md) | สเปกและ ADR-001–015 ของโมดูล Task Hub |
