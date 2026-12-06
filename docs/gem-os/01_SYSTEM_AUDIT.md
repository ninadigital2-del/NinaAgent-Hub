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
| Meeting → Notion Agent | `คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/` | ถอดเสียง/รูป/PDF ด้วย Gemini 2.5 Flash → สรุปเข้า Notion | มี logic MIME, inline vs File API (>10 MB), retry [Confirmed] |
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
| ถอดเสียงภาษาไทย | prompt + MIME rules ใน `MeetingInputs.js` | ย้ายไปอยู่ใน Worker (JS เหมือนกัน) | — |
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
| # | เรื่อง | ความรุนแรง | ข้อเสนอ |
|---|---|---|---|
| S-1 | Capacity Board `doPost` (assign, markDone, deletePermanent, createTask ฯลฯ) **ไม่มีการตรวจตัวตนในระดับ action** — ใครก็ตามที่มี URL และบัญชี Google ใดก็ได้ เรียกลบ/แก้งานได้ (deployment "Anyone with Google Account") [Confirmed จากโค้ด; การตั้งค่า deploy จริงเป็น Assumption] | สูง | ย้ายมาใช้ Task Hub session หรือจำกัด deploy เป็น domain; อยู่ใน backlog security เดิม (Task Hub Audit §7) |
| S-2 | GitHub Pages origin `ninadigital2-del.github.io` ใช้ร่วมกับ **ทุก repo** ของบัญชีนี้ → `localStorage.th_session` และ Service Worker ในอนาคตแชร์ origin กับ repo อื่น | กลาง | [Open Q-N1] พิจารณา custom domain ก่อน rollout Web Push |
| S-3 | รายชื่อ/Sheet ID ดีไซเนอร์ hardcode ใน 2 โปรเจกต์ | ต่ำ (maintenance) | แก้ไปพร้อม redesign งานผลิต |
