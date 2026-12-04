# 07 — Lean Production-Ready MVP (Implementation Plan)

> **Approved** (COO, 2026-12-04): Lean MVP + Architecture Refinement Decisions 1–4 · ไฟล์นี้เป็นแผนที่ใช้ทำงานจริง — 01–06 เป็นทิศทางระยะยาว
> Priority: 1 Task Hub pilot → 2 LINE Quick Capture (**Release 1A**) → Hub Quick Capture (**Release 1B**, ไม่ block 1A) → 3 Web Push MVP → 4 Production Hub → 5 Unified Visibility → 6 Traffic
> เอกสารที่เกี่ยวข้อง: [08 Access Management](08_ACCESS_MANAGEMENT.md) · [09 PDF Capture](09_PDF_CAPTURE.md)

## 1. COO Decisions (2026-12-04)

| # | Decision | เงื่อนไขที่ต้องรักษา → การออกแบบ |
|---|---|---|
| D1 | **Worker เดียว `gem-edge`** | module แยก (`line/`, `push/`, `intake/`, `taskhub/`, `auth/`) · auth แยกตาม route (§2) · **scoped key ต่อหน้าที่** (§3) · secrets staging/production แยก (Worker 2 environment: `gem-edge-staging`, `gem-edge`) · 2FA ไม่ถือเป็น runtime security · แยก Worker ได้ภายหลังโดยย้าย module + key ของมัน |
| D2 | **Notification polling ทุก 2 นาที** จาก Activity Log | §4 — cursor, dedupe, retry, recovery, lock, failure log, read-only, completeness, permission re-check, usage monitor · **ไม่รับประกันเวลา** ส่ง |
| D3 | **LINE-first** | 1A = LINE text / voice / audio / image / PDF + หลายรายการ + review + Task Hub · 1B = Hub Quick Capture ใช้ intake เดียวกัน |
| D4 | **D1 LINE identity binding** | Notion = master directory + ผู้ตัดสิน Active/สิทธิ์ · D1 เก็บแค่ binding ที่อ้าง memberId ที่ verified · ไม่แตะ LINE Identities/Make (รายละเอียด 08 §6) |

## 2. Route → Authentication → Authorization (`gem-edge`)

| Route | ใครเรียก | Authentication | Authorization |
|---|---|---|---|
| `POST /line/webhook` | LINE Platform | `X-Line-Signature` (HMAC raw body, channel secret) ก่อน parse | ผู้ส่งต้องมี binding ที่ไม่ถูก revoke → GAS ตรวจ Active/Module/Access ทุกคำสั่ง |
| `POST /line/link/start`, `DELETE /line/link` | Hub (browser) | Task Hub session → `whoami` | ผูก/ยกเลิกได้เฉพาะของตัวเอง; ถอนของคนอื่น = Executive/System Admin |
| `GET/POST /intake/jobs/:id` (หน้า review) | Hub | session → `whoami` | เจ้าของ job เท่านั้น |
| `POST /push/devices`, `DELETE /push/devices/:id`, `POST /push/test` | Hub | session → `whoami` | อุปกรณ์ของตัวเองเท่านั้น |
| `scheduled` (cron) | Cloudflare | — (ภายใน) | ใช้ scoped key ของงานนั้นเท่านั้น |
| `GET /health` | ทุกคน | — | ตอบแค่ ok/version ไม่มีข้อมูล |

CORS: เฉพาะ origin ของ Hub · ทุก route มี rate limit ต่อ member/IP · ไม่มี route ที่ส่ง notification ไปหาคนอื่นจาก browser

## 3. Scoped Keys & Secrets

| Secret (Cloudflare, แยก staging/production) | ใช้ใน module | ขอบเขต |
|---|---|---|
| `LINE_CHANNEL_SECRET`, `LINE_ACCESS_TOKEN` | `line/` | OA ใหม่เท่านั้น |
| `TASKHUB_KEY_LINE` (agent key `edge-line`, **delegate**) | `line/`, `intake/` | `allowedActions`: `createTask`, `lookup`, `getRequestStatus` · ต้องส่ง `actAs` = memberId จาก binding · ไม่มีสิทธิ์อ่านงานทั้งหมด/แก้/ลบ |
| `TASKHUB_KEY_NOTIFY` (agent key `edge-notify`, **read-only**) | `push/` | `allowedActions`: `notifyFeed`, `dueDigest`, `lookup` — ไม่มี write ใด ๆ |
| `GEMINI_API_KEY` (paid tier) | `intake/` | โปรเจกต์ Google Cloud ที่มี budget alert |
| `VAPID_PRIVATE_KEY` | `push/` | — |
| `SESSION_CACHE_PEPPER` | `auth/` | hash session ก่อน cache |

ฝั่ง GAS เก็บเฉพาะ **hash** ของ agent key (เหมือน Hermes) · เปลี่ยน key ได้โดยไม่กระทบอีกตัว

## 4. Notification Polling Design (Decision 2)

| Requirement | การออกแบบ |
|---|---|
| Read-only | key `edge-notify` อ่านได้อย่างเดียว; `notifyFeed` อ่าน Ops tab `Activity` ไม่เขียนอะไรนอกจาก heartbeat |
| Persistent cursor | D1 `feed_state(name PK, cursor_row, cursor_ts, updated_at)` · `notifyFeed({afterRow, limit:200})` คืน events + `nextRow` · cursor ขยับ**หลัง**บันทึก deliveries สำเร็จเท่านั้น |
| Dedupe | `event_key = activity:<row>:<taskId>:<action>` เป็น UNIQUE ใน D1 `events`; delivery UNIQUE (event_key, device_id) |
| Safe retry | push ล้มเหลว (429/5xx/network) → retry 1, 5, 30 นาที (สูงสุด 3) · 404/410 → ถอน device · cursor ไม่ถอยหลัง |
| Missed event recovery | Activity rows ที่ `repairLogs` เติมภายหลังถูก append ต่อท้าย (row ใหม่) → cursor แบบ row number เก็บได้เอง · ทุกวัน 1 ครั้ง scan ย้อน 24 ชม. แบบ dedupe (กันกรณีแถวถูกแทรก) · ถ้า Worker หยุดนาน: เมื่อกลับมาอ่านต่อจาก cursor; event เก่ากว่า 24 ชม. → **ไม่ส่ง push** แต่ log เป็น `expired` (ไม่เด้งเตือนเรื่องเก่า) |
| Concurrent protection | lease ใน D1: `UPDATE feed_state SET lease_until=now+90s WHERE name='taskhub' AND (lease_until IS NULL OR lease_until<now)` → ทำงานเฉพาะเมื่อได้ lease (cron ซ้อนกันไม่ส่งซ้ำ) |
| Failure logging | D1 `job_runs(id, job, started_at, finished_at, status, events, sent, failed, error)` เก็บ 30 วัน |
| Completeness ทุกช่องทาง | Hub, Hermes, LINE และ API อื่นสร้าง/มอบหมายผ่าน `TaskService` → เขียน Activity ทุกครั้ง [Confirmed] · acceptance test สร้างงานจากทุกช่องทางแล้วตรวจว่ามี event |
| Permission re-check | `notifyFeed` คืนผู้รับที่ผ่าน `Principal.resolve` ณ ตอนอ่าน (Active + Module Access) · Worker ไม่ส่งถ้า device ถูก revoke · payload privacy-safe (Task ID เท่านั้น) · เปิด deep link → Task Hub ตรวจสิทธิ์อีกครั้ง |
| Usage monitoring | GAS บันทึก `lastFeedPollAt` ทุกครั้งที่ถูกเรียก → **watchdog เดิม** แจ้งอีเมล admin ถ้าไม่ถูก poll > 15 นาที · GAS: ~720 calls/วัน (ตรวจ quota ใน POC) · Cloudflare: dashboard usage + Worker ตั้ง `job_runs` alert |
| Delay | ขึ้นกับรอบ polling + ความเร็ว GAS — **ไม่ใช่ guaranteed delivery time** |

Events ใน MVP: `task.assigned` (owner ใหม่ ≠ ผู้กระทำ) จาก Activity `createTask`/`assignTask` · `due digest` 08:30 จาก `dueDigest(date)` (1 ข้อความ/คน, dedupe ด้วย `digest:<member>:<date>`)

## 5. Scope ต่อ Release

### Release 1A — LINE Quick Capture
| # | งาน | ที่ | ขนาด (วันพัฒนา) |
|---|---|---|---|
| A-1 | ✅ Delegate agent key (`actAs`), source `LINE`, scoped allowedActions + tests (requestId ใช้รูปแบบ `line-<jobId>-<i>` ตาม regex เดิม) | GAS | 1 |
| A-2 | `gem-edge` skeleton: routing, auth per route, D1 migrations, staging/prod config, `whoami` client + cache | Worker | 1.5 |
| A-3 | LINE: signature, dedupe `webhookEventId`, link code + binding + unlink, loading animation, reply/push | Worker | 2 |
| A-4 | Intake: text / voice / audio / image / PDF → Gemini schema (kind/pages/quote) + validation + quota + job queue | Worker | 3 |
| A-5 | Review: ≤5 รายการใน LINE (Flex); มากกว่านั้น/PDF → หน้า review เล็กใน Hub; สร้างต่อรายการ + ผลจริง + งานติดตามงานผลิต | Worker + Hub page | 2.5 |
| A-6 | Hub: ปุ่ม "ผูก LINE / ยกเลิกการผูก" | Hub | 0.5 |
| A-7 | Tests (unit + mock LINE/Gemini/Task Hub) + staging run กับเอกสารจริง | — | 2 |
| | **รวม** | | **≈ 12.5 วัน (~3 สัปดาห์ รวมทดสอบกับผู้ใช้)** |

### Release 1B — Hub Quick Capture (หลัง/คู่ขนาน 1A)
UI capture บน Task Hub (พิมพ์, อัดเสียง, ไฟล์, วางรูป, PDF) ใช้ `intake/` + หน้า review เดียวกับ 1A → ≈ 3 วัน

### Phase 3 — Web Push MVP
sw.js + manifest + icons · enable/test · devices · `notifyFeed`/`dueDigest` (GAS read-only) · polling §4 · deep link · revoke · logs/retry → ≈ 7 วัน

### Access Management (ทำร่วมกับ 1A หลัง COO อนุมัติ Permission Matrix ใน 08)
U-2 Principal ตาม Access Level/Module Access, U-3 suspendMember, U-5 flag owner inactive → ≈ 2 วัน

## 6. Deferred
Notification preferences/quiet hours/categories · events อื่นนอกจาก assigned + due digest · Outbox / real-time push · FCM fallback · R2 · custom domain · Admin panel / role builder · Production Hub redesign (ลำดับ 4) · Word/Excel · ไฟล์เสียงยาว (ประชุมเต็ม — ใช้ Meeting Agent เดิม)

## 7. Infrastructure ที่เพิ่ม (มีเหตุผลรองรับ)
| ของ | เหตุผล (demonstrated need) |
|---|---|
| Cloudflare Workers **Paid ($5) + Queues** | งาน PDF/เสียงใช้ 20–60 วินาที เกินเวลาที่ Worker ทำงานต่อได้หลังตอบ LINE webhook (ต้องยืนยันใน POC; ถ้า Free ทำได้จะไม่อัปเกรด) |
| D1 | bindings, devices, jobs, feed cursor, logs (ข้อมูลเทคนิคเท่านั้น) |

## 8. Rollback
| ส่วน | วิธี |
|---|---|
| Worker | rollback version ใน Cloudflare (วินาที); staging ทดสอบก่อนทุกครั้ง |
| LINE | ปิด webhook ใน LINE console → บอทเงียบ, Task Hub ไม่กระทบ |
| Push | หยุด cron; ฉุกเฉิน `sw.js` kill-switch |
| GAS | เลือก deployment version ก่อนหน้า; action ใหม่เป็นแบบเพิ่ม (additive) · ปิด key `edge-line`/`edge-notify` ได้ทันทีโดยลบ hash ใน `AGENT_KEYS` |

## 9. Blockers ปัจจุบัน
| # | Blocker | ใคร | กระทบ |
|---|---|---|---|
| B-1 | Task Hub acceptance บนระบบจริงที่ค้าง 6 ข้อ (#2, #3, #15, #21, #32, #34) | COO | Priority 1 / pilot |
| B-2 | 🔴 Capacity Board ไม่มี authentication (`ANYONE_ANONYMOUS`, `doPost` แก้/ลบ Notion ได้) | อนุมัติให้แก้ | ต้องปิดก่อนประกาศ production ของ GEM OS |
| B-3 | Cloudflare account (อีเมลกลาง + 2FA) | COO | deploy staging ของ 1A |
| B-4 | LINE OA ใหม่ + Messaging API channel (staging และ production แยก) | COO | ทดสอบ 1A |
| B-5 | Gemini API key จากโปรเจกต์ที่เปิด billing (paid tier) | COO | ห้ามใช้ข้อมูลลูกค้ากับ free tier |
| B-6 | Permission Matrix (08 §3) | COO อนุมัติ | Access Management |
| B-7 | PDF ตัวอย่างจริง 10 ไฟล์จาก PM (text-based + สแกน) | PM | ทดสอบความแม่นยำ |
