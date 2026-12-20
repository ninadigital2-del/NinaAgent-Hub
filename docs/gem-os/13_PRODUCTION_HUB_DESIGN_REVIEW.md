# 13 — Production Hub: Design Review & Impact Assessment (v2)

> **v2 · 2026-12-20** · ใช้ **Production Hub Consolidated Requirements** ของ COO แทน requirement ฉบับก่อน · v1 (เช้าวันเดียวกัน) ถูกแทนทั้งฉบับ — ส่วนที่เกินขอบเขตสรุปไว้ใน §2
> **Supporting spec** ของ Phase 2 · Priority 4 (Roadmap §1) · **Proposed ทั้งเอกสาร** ยกเว้น D-079/D-080 (Accepted) · **ยังไม่มี implementation ใด ๆ** (ไม่มีโค้ด ไม่แก้ Notion schema ไม่แตะระบบจริง) → ไม่มีอะไรต้องหยุดหรือ revert
> **อัปเดต 2026-12-20 (PM Workspace, D-088):** เพิ่ม §20 Integration Requirements IR-1…IR-10 · ปรับ Q4 (Done = PM ยืนยันส่งมอบ) และ Review Queue (Retire → Refactor) — รอ COO ยืนยัน · กติกาสถานะดู [14](14_STATUS_OWNERSHIP_MATRIX.md)
> ข้อมูลตัวอย่างทั้งหมดเป็นข้อมูลสมมติ · ไม่มี ID/อีเมล/ชื่อลูกค้าจริง

---

## 0. สรุปสำหรับผู้บริหาร

**ทิศทาง (ตาม Final Architecture Direction ของ COO):**
| ส่วน | บทบาท | การตัดสิน |
|---|---|---|
| Notion Production Tasks DB | SoT ของ "งาน" | **KEEP** |
| Capacity Board (GAS) | วางแผน · จัดสรร · Priority · Capacity | **KEEP** — แก้เฉพาะจุดที่ผูกกับชีท |
| ชีทกราฟิก 7 ไฟล์ (หน้าที่ Graphic ใช้ทำงาน) | — | **REPLACE** ด้วย Production Hub |
| Production Hub (หน้าใหม่บน Hub) | Execution Layer ของ Graphic | **NEW** |
| Cloudflare D1 (ใน `gem-edge` เดิม) | Production Execution Data Store | **NEW tables ใน DB เดิม** |
| `gem-edge` Worker | API ของ Production Hub + ตัวตรวจ exception + push | **REUSE** |

**สิ่งที่ผมต้องรายงานก่อน (ขัด Approved Decision → ต้องอนุมัติ):**
1. **D-018 (Accepted):** "D1 เก็บเฉพาะข้อมูลเทคนิค" — การเก็บ Execution Status / Availability / Audit ใน D1 **ขัดข้อความนี้** → ต้องอนุมัติ **D-081** ที่ supersede D-018 บางส่วน (เฉพาะข้อมูล execution · ห้ามเก็บข้อมูลงานซ้ำกับ Notion) — **ผมเห็นด้วยกับทิศทางนี้** เมื่อขอบเขตถูกแก้แล้ว (เหตุผล §5)
2. **D-060 (Accepted):** Web Push มีแค่ "ถูกมอบหมาย + สรุปเช้า" → event งานผลิตใหม่ต้องอนุมัติ **D-087**
3. **D-005/D-006:** ยังไม่มี Role "Traffic" — ถ้า Traffic ไม่ใช่ PM ต้อง supersede (**D-086**, Q1)
4. **S-1 ไม่มี staging:** D1 มีแต่ production — ข้อมูล execution จะเป็นข้อมูลธุรกิจตัวแรกใน D1 → แนะนำตัดสิน staging ก่อน Go-live (ไม่ใช่ก่อน Mockup)

**ผลจาก Legacy Dependency Audit (สำคัญ):** Capacity Board **ยังพึ่งชีทกราฟิกเป็น backend** — มุมมอง Capacity ต่อคนอ่านแถวจาก 7 ชีท และ assign/ย้าย/แก้/ลบ/Done เขียนลงชีท (6 ฟังก์ชัน) · Review Queue + LINE แจ้งรีวิวอ่านจากชีท Master → **ต้องย้ายแหล่งข้อมูลของ Capacity Board มาอ่าน Notion + D1 ก่อน** จึงจะปิดชีทได้ (ตามข้อ 15 ของ requirement) — โดย **คงกติกา capacity เดิม** (นับงานเปิด >3 เหลือง, >8 แดง) ไม่สร้างสูตรใหม่ใน MVP

**ขนาด MVP (ประมาณการ ไม่ใช่ค่าวัด):** ≈ 14–16 วันทำงานของ Claude + pilot 2 สัปดาห์ + ทั้งทีม 1 สัปดาห์ (สองระบบคู่ขนาน ≤ 3 สัปดาห์)

---

## 1. ตรวจกับ Approved Decisions
| Decision | ผลต่อ Production Hub | สถานะ |
|---|---|---|
| D-001/D-004 Zero Invisible Work · ไม่บันทึกซ้ำ | ทุกงานอยู่ใน Notion · D1 อ้างด้วย Task ID เท่านั้น | ✅ สอดคล้อง |
| D-002/D-003/D-040 งานผลิตอยู่ Production Tasks DB · Capture → รอ assign | Fast Capture ใช้เส้นทางเดียวกัน | ✅ |
| D-005/D-006 CEO ตั้ง Creative owner · PM คุมคิว/งานด่วน | Capacity Board ยังเป็นที่จัดสรร · Traffic = ? | ⚠ Q1 / D-086 |
| D-007 capacity ต่อคนรวมทุกบทบาท | Availability ต่อคน (ไม่ใช่ต่อบทบาท) | ✅ |
| D-008 central DB + personal views | Notion = central · Production Hub = personal view · ชีทเลิก | ✅ **ตอบ Q-A1** |
| D-009/D-010 Visibility ก่อน · ไม่ใช้ AI จัดสรร | กฎ deterministic · ไม่มี auto-allocation | ✅ |
| **D-018 D1 = infra data เท่านั้น** | D1 เก็บ execution data | ❌ **ต้อง supersede บางส่วน (D-081)** |
| D-021 identity = Task Hub session ผ่าน `whoami` | Production Hub ใช้ `auth/` ของ `gem-edge` เดิม | ✅ |
| D-023 rules ที่ต้นทาง (Proposed) | ต้นทางของ execution = D1/Worker → กฎอยู่ที่ Worker | ✅ (แนะนำอนุมัติ D-023 พร้อมกัน) |
| D-028 Worker เดียว module แยก | เพิ่ม module `production/` ใน `gem-edge` | ✅ |
| D-029 polling + lease/dedupe | Worker ↔ Capacity Board ใช้รูปแบบเดียวกัน | ✅ |
| **D-060/D-061 ขอบเขต push** | event ใหม่ 5 ชนิด | ⚠ ต้องอนุมัติ D-087 |
| D-032/D-069 Access Level · deny-by-default | เพิ่มหน้า `production` ใน `TOOLS` | ✅ (เพิ่ม 1 บรรทัด) |
| D-079/D-080 (Accepted วันนี้) | Graphic เป็นเจ้าของ execution · เลิกสร้างงานลงชีท | ✅ คงไว้ |

---

## 2. Scope Expansion Review — สิ่งที่ v1 เกินขอบเขต (ถอนแล้ว)
| v1 เสนอ | ทำไมเกิน | v2 |
|---|---|---|
| Production Hub **แทน Capacity Board** (Traffic Board, assign, เรียงคิวในหน้าใหม่) | ขัด Scope Correction ข้อ 1 · สร้าง Capacity system ซ้ำ | Traffic ทำงานใน **Capacity Board เดิม** · Production Hub ไม่มีหน้าจัดสรร |
| **สูตร capacity ใหม่เป็นชั่วโมง** ใน MVP | เปลี่ยน business logic ของ Capacity Board | **คงกติกาเดิม** (นับงานเปิด) แค่เปลี่ยนแหล่งข้อมูล · ชั่วโมง = Future refinement (D-084) |
| Notion **+13 property** (Production Status, Started At, Blocker …) | ข้อมูล execution ควรอยู่ D1 ตาม Direction | Notion **+1 property** (`Scheduled Date`) เท่านั้น |
| Production Log ใน Ops sheet + Notion เป็น execution store | ขัด Direction (D1) | D1 |
| Operational Dashboard ใหม่ใน Production Hub | Dashboard ซ้ำ | แบ่งมุมมองไปที่ที่มีอยู่ (§12) |
| D-081 "Notion ไม่ใช้ D1" · D-084 "ชั่วโมงวางแผน" | ทิศทางเปลี่ยน | แก้ข้อความ Proposed ใน Decision Log แล้ว (ยังไม่เคย Accepted) |
**ไม่มีโค้ดที่เริ่มทำไปแล้ว** → ไม่มีอะไรต้องหยุด/รื้อ

---

## 3. Legacy Dependency Audit [Confirmed จากโค้ดใน `main`]

| # | สิ่งที่พึ่งชีทกราฟิก | ใช้ทำอะไร | ถ้าปิดชีทโดยไม่แก้ | ต้องทำ |
|---|---|---|---|---|
| L1 | Capacity Board `getCapacityData_` | อ่านแถวจาก 7 ชีท → การ์ดคน (วันนี้, -14…+7 วัน) + นับงานเปิด → สีเขียว/เหลือง/แดง | **มุมมอง Capacity ว่างทั้งหมด** | อ่าน Notion (งานที่มี assignee ยังไม่ Done) + สถานะจาก D1 · คงกติกานับเดิม |
| L2 | `handleAssign_` → `writeToPersonSheet_` | assign = ตั้ง `Graphic Assignee` + เขียนแถวในชีท (วันที่ = Due Date) | ชีทหยุดได้งาน (ตั้งใจ) | ปิดการเขียนชีทด้วย flag (rollback ได้) |
| L3 | `handleRelocate_`, `handleUnassignTask_`, `handleEditTask_`, `handleMarkDone_`, `handleDeleteTaskPermanently_` | แก้ทั้ง Notion + แถวชีท (อ้างด้วย rowIndex) | error เมื่อหาแถวไม่เจอ | ทำงานกับ Notion อย่างเดียว · อ้างงานด้วย Notion page id/Task ID แทน rowIndex |
| L4 | `SHEET_IDS` / `NAMES` ฮาร์ดโค้ด 7 คน | รายชื่อคนบนบอร์ด | — | รายชื่อจาก option ของ `Graphic Assignee` (ช่วงแรก) → Team Member (Future) |
| L5 | `getHeaders_` (`getHeaders.js`) | ฟังก์ชัน debug | ไม่มีผล | ลบตอน cleanup |
| L6 | ชีท Master (IMPORTRANGE ~7.8k แถว) + VIEW/SUMMARY | รวมข้อมูล/รายงาน/ประวัติ 2024–2026 | รายงานหยุดอัปเดต | **archive อ่านอย่างเดียว** (benchmark) · รายงานใหม่ = Future |
| L7 | Review Queue GAS (`NinaAgent_Hub/GEM_Review_Queue`) | อ่าน Check "Sent to …/มีปรับแก้" จาก Master → Review Status, Round, **LINE แจ้งกลุ่ม** · มีหน้าเว็บ (เมนู Hub "GEM คิวงาน") | แจ้งรีวิวหาย | แทนด้วย Submit/Review ใน Production Hub + Web Push · ปิด trigger + ซ่อนเมนูตอน cutover |
| L8 | คอลัมน์ `Check` ในชีท (Not Start / In progress / Done / Sent to … / มีปรับแก้ / Cancelled) | **= Execution Status ปัจจุบัน** (Graphic/PM ติ๊ก) | — | ย้ายไป D1 (นี่คือสิ่งที่ Production Hub แทน) |
| L9 | คอลัมน์ `Hr` / `Actual` / `ช่วงเวลา` | ชั่วโมงวางแผน/จริงรายแถว | — | `Estimated Hour` (Notion มีแล้ว) · Actual = ไม่ทำ timesheet (ตาม constraint) |
| L10 | PM/Graphic **พิมพ์งานลงชีทตรง** | ช่องทางสร้างงานนอก Notion | — | ห้ามตาม D-080 · Inventory เก็บตกก่อน cutover |
ตรวจแล้ว **ไม่พึ่งชีทกราฟิก:** Task Hub, Meeting Agent, Content Planner, Graphic Brief Creator, Social Media Assistant (ใช้ชีทของตัวเอง — ตรวจด้วยการเทียบ ID ในโค้ด), PM Task Status Board (อ่าน Notion)

---

## 4. Keep / Reuse / Refactor / Replace / Retire Matrix
| องค์ประกอบ | ตัดสิน | หมายเหตุ |
|---|---|---|
| Notion Production Tasks DB (`Task ID`, `Due Date`, `Estimated Hour`, `Priority`, `Graphic Assignee`, `Status`) | **Keep** | + `Scheduled Date` 1 ช่อง (ต้องอนุมัติ schema) |
| Capacity Board: สร้างงาน/Project/Bot Inbox/Calendar Import, คิวรอ assign, Lead Projects, auth (S-0), activity log | **Keep** | ไม่แตะ |
| Capacity Board: `handleAssign_`, relocate, unassign, edit, markDone, delete | **Refactor** | ตัดส่วนชีท (L2–L3) |
| Capacity Board: `getCapacityData_` + การ์ดคน | **Refactor** | แหล่งข้อมูลใหม่ + badge สถานะ execution + แถบ "ต้องจัดการ" |
| Capacity Board: scoped key `edge-production` (มีโค้ด+test แต่ปิดอยู่) | **Reuse + ขยาย** | เพิ่ม action `prodQueue` (อ่าน) + `prodLifecycle` (เขียน Status เฉพาะงานผลิต) — **เปลี่ยนสิทธิ์ ต้องอนุมัติ** |
| `gem-edge`: routing, `auth/` (whoami+cache), CORS, D1, cron 2 นาที, Web Push, dedupe/quiet hours | **Reuse** | เพิ่ม module `production/` + migration `0002` |
| `Access.js` `TOOLS` | **Reuse** | +1 บรรทัด `production` |
| Hub UI pattern + `ninaagent-ui-rules` + `hub-auth.js` | **Reuse** | หน้าใหม่ `production.html` ใน `site-files.txt` |
| ชีทส่วนตัว 7 ไฟล์ (ส่วนที่ Graphic ใช้ทำงาน) | **Replace** | → Production Hub |
| ชีท Master | **Retire → Archive** | อ่านอย่างเดียว |
| Review Queue GAS + LINE แจ้งกลุ่ม + เมนู "GEM คิวงาน" | **Refactor** (ปรับตาม D-088 — รอยืนยัน §20 IR-6) | หน้าจอ/บทบาท Review Queue คงอยู่ · ข้อมูลย้ายจากชีทมา D1 `prod_reviews` · GAS เดิม + LINE แจ้งกลุ่ม retire หลัง cutover |
| `getHeaders_` | **Retire** | debug |

---

## 5. Revised Architecture

```mermaid
flowchart LR
  subgraph Planning["Planning — Capacity Board (GAS, KEEP)"]
    CB["สร้างงาน · Assign · Priority · Scheduled Date<br/>มุมมอง Capacity (กติกาเดิม)"]
  end
  NT[("Notion Production Tasks DB<br/>SoT ของงาน")]
  subgraph Edge["gem-edge Worker (REUSE)"]
    API["production/ API<br/>auth/ whoami"]
    CRON["cron: sync คิว · ตรวจ exception · outbox"]
    D1[("D1: execution data<br/>sessions · events · availability<br/>exceptions · audit")]
  end
  PH["Production Hub (Hub page)<br/>My Production · รอตรวจ"]
  CB <--> NT
  CRON -- "prodQueue (scoped key)" --> CB
  CRON -- "prodLifecycle: In progress / Done (outbox + retry)" --> CB
  CB -- "อ่านสรุป execution (scoped key)" --> API
  PH <--> API
  API <--> D1
  CRON <--> D1
  CRON -- "push events" --> PUSH["Web Push (เดิม)"]
```

**ทำไม D1 เหมาะเมื่อขอบเขตเป็น Execution Layer (เหตุผลที่ผมเห็นด้วย):**
- ข้อมูล execution เป็น **event ถี่** (≈ 70–180 ครั้ง/วัน) ต้อง **atomic** (Single Active) และ **เร็วต่อคลิก** — D1 + Worker < 0.3 วินาที vs GAS + Notion ≈ 1.5–3 วินาที (ประมาณการ)
- ตัวตรวจ exception ต้อง query ข้ามคน/เวลา — SQL ตรงกว่า Notion (~3 req/s)
- **ไม่ซ้ำ Notion** เพราะ D1 ไม่เก็บชื่องาน/บรีฟ/วันส่ง/ผู้รับงาน (อ้าง Task ID) · Capacity Board/Notion ไม่ต้องแบก event รายนาที
- Worker, auth, D1, cron, push **มีอยู่แล้ว** — ไม่เพิ่ม service/เทคโนโลยีใหม่

**ความเสี่ยงที่ยอมรับ:** D1 กลายเป็นที่เก็บข้อมูลธุรกิจ (ประวัติ execution) → ต้องมี backup/restore (D1 Time Travel 30 วัน) + export รายเดือน + ทบทวน staging (S-1)

### 5.1 Data Ownership Matrix (ระดับ field)
| ข้อมูล | เจ้าของ (เขียน) | เก็บที่ | ใครอ่าน |
|---|---|---|---|
| Task ID, ชื่องาน, Project, Brand, Work Type, Brief link | PM / Capacity Board / Capture | Notion | ทุกระบบ |
| Due Date (Deadline) | PM | Notion | ทุกระบบ — **execution ไม่แก้** |
| Estimated Hour (Effort) | PM/Traffic | Notion | Capacity Board, Production Hub |
| Priority | Traffic/PM | Notion | ทุกระบบ |
| `Graphic Assignee` (allocation) | Traffic ผ่าน Capacity Board | Notion | Production Hub (คิว) |
| `Scheduled Date` (ใหม่) | Traffic ผ่าน Capacity Board | Notion | Production Hub, Capacity |
| `Status` (Task Lifecycle) | **Capacity Board** (รับสัญญาณจาก Worker: In progress เมื่อ Start ครั้งแรก · Done เมื่ออนุมัติ) + PM | Notion | ทุกระบบ, Make.com |
| Execution Status, Active Task, Sessions, Switch | **Graphic** (ผ่าน Production Hub) | D1 | Capacity Board (สรุป), Reviewer |
| Submission (เวลา, Deliverable link) | Graphic | D1 | Reviewer, Capacity Board |
| Review decision, Round, feedback | **Reviewer** | D1 | Graphic, PM |
| Blocker (เหตุผล, เจ้าของ, เปิด/ปิด) | Graphic เปิด · Blocker Owner/PM/Traffic ปิด | D1 | Capacity Board, PM |
| Resource Availability, Check-in/out, ลา | Graphic (ลา: Traffic ตั้งแทนได้) | D1 | Capacity Board |
| Exception + Escalation | ระบบ (Worker) | D1 | ทุก Role ตามสิทธิ์ |
| Audit trail (ทุก transition + override) | ระบบ | D1 | COO/CEO, Admin |
| วันหยุดบริษัท, เวลาทำงาน, เกณฑ์ exception | COO/Admin | D1 `config` | Worker |

กติกาความขัดแย้ง: **field มีเจ้าของคนเดียว** · ถ้า Capacity Board ย้าย assignee ระหว่างที่งาน Active → Worker เห็นในรอบ sync → ปิด session (`reassigned`) และแจ้งทั้งสองคน · ถ้างานถูกลบ/Done ใน Notion → execution ปิดตาม (`closed_by_planning`)

---

## 6. D1 Data Model & Integration Design

### 6.1 ตาราง (migration `0002_production.sql` — ไม่แตะตารางเดิม)
| ตาราง | คีย์/ฟิลด์หลัก | หมายเหตุ |
|---|---|---|
| `prod_task_cache` | `task_id` PK, `notion_page_id`, `assignee_key`, `priority`, `due_date`, `scheduled_date`, `estimated_hr`, `brief_ready`, `lifecycle_status`, `title_cache`, `synced_at` | **แคช ไม่ใช่ SoT** · TTL/ทับทุกรอบ sync · ใช้แสดงคิว + ตัวตรวจ exception · ลบเมื่องานปิด 30 วัน |
| `prod_execution` | `task_id` PK, `member_id`, `state`, `version`, `first_started_at`, `last_submitted_at`, `review_round`, `updated_at` | สถานะปัจจุบันต่องาน · `version` กันเขียนชน |
| `prod_active` | `member_id` PK, `task_id`, `session_id`, `since` | **Active ≤ 1 ต่อคน โดยโครงสร้าง (PK)** |
| `prod_sessions` | `id`, `task_id`, `member_id`, `started_at`, `ended_at`, `end_reason` (pause/switch/submit/block/eod/auto/reassigned) | ไม่มีช่วงซ้อน: ปิด session เก่าใน batch เดียวกับเปิดใหม่ |
| `prod_events` | `id`, `request_id` UNIQUE, `task_id`, `member_id`, `actor_id`, `type`, `from_state`, `to_state`, `reason`, `payload_json`, `at` | append-only · = Audit Trail · `request_id` กันกดซ้ำ |
| `prod_blockers` | `id`, `task_id`, `reason_code`, `owner_member_id`, `note`, `opened_by`, `opened_at`, `resolved_by`, `resolved_at` | ประวัติ Blocker |
| `prod_reviews` | `id`, `task_id`, `round`, `reviewer_id`, `deliverable_url`, `submitted_at`, `decision` (approved/revise), `feedback`, `decided_at` | |
| `prod_member_day` | (`member_id`, `day`) PK, `checkin_at`, `checkout_at`, `availability`, `available_since`, `on_leave`, `unconfirmed` | Resource Availability |
| `prod_exceptions` | `id`, `rule`, `subject_key`, `day`, `level`, `opened_at`, `notified_at`, `escalated_at`, `resolved_at` · UNIQUE(`rule`,`subject_key`,`day`) | dedupe การแจ้ง |
| `prod_outbox` | `id`, `kind` (lifecycle/notify), `task_id`, `payload_json`, `attempts`, `next_at`, `done_at`, `error` | ส่งกลับ Notion/Capacity Board แบบ retry |
| `prod_config` | `key`, `value` | เวลาทำงาน, พัก, วันหยุด, เกณฑ์ E1–E8 |
**ไม่เก็บ:** ชื่องานถาวร (มีแค่แคช), บรีฟ, ไฟล์, ข้อมูลลูกค้า, อีเมล, session token

### 6.2 Integration
| เส้นทาง | วิธี | ความถูกต้อง |
|---|---|---|
| คิวงาน Notion → D1 | cron ทุก 2 นาที (cron เดิม) เรียก Capacity Board `prodQueue` ด้วย scoped key → upsert `prod_task_cache` · เปิดหน้า My Production = อ่านแคช + ปุ่ม "รีเฟรช" ดึงสด | ใช้ business logic ของ Capacity Board (ไม่ให้ Worker อ่าน Notion เอง → ไม่มี Notion key ที่ 2) |
| Graphic กดปุ่ม → D1 | `POST /prod/transition` (session → whoami) · ตรวจว่างานเป็นของคนนี้ใน `prod_task_cache` · D1 `batch` (ปิด session เก่า + เปิดใหม่ + event + `prod_active`) · เช็ก `version` | **ตอบ "บันทึกแล้ว" หลัง D1 commit เท่านั้น** · `request_id` ซ้ำ = คืนผลเดิม |
| D1 → Notion `Status` | เขียน `prod_outbox` ใน batch เดียวกัน → cron ส่ง `prodLifecycle` (In progress / Done) · retry backoff · ล้มเหลว > 30 นาที → exception `sync_failed` | UI แสดง "ซิงก์กับแผนงานแล้ว / กำลังซิงก์" แยกจาก "บันทึกแล้ว" — ไม่บอกสำเร็จเกินจริง |
| Capacity Board อ่านสถานะ | GAS เรียก `GET /prod/summary` (scoped key ฝั่ง Worker) ตอนโหลดบอร์ด · cache 60 วินาที | Worker ล่ม → บอร์ดยังใช้ได้ แสดง "สถานะ execution ไม่พร้อม" (Unknown) |
| Fast Capture | Production Hub → Worker → Capacity Board `createTask` (key เดิม: **สร้างได้เฉพาะงานไม่มี assignee**) + ธง "Graphic ขอรับเอง" → Traffic กด assign 1 คลิก | ไม่เปลี่ยนอำนาจจัดสรร · ใช้ตัวตรวจงานคล้ายก่อนสร้าง |
| Task Hub / Capture production item | ไม่เปลี่ยน (D-040) — งานเข้า Notion แล้วขึ้นคิวรอ assign ตามเดิม | ✅ |
| Push | event → ตาราง `events` เดิม → ส่งด้วยกลไกเดิม | dedupe/quiet hours เดิม |

**Recovery:** Worker ล่ม → Graphic ทำงานต่อได้ (ไม่มีอะไรบล็อกงานจริง) ปุ่มแจ้ง error ตรง ๆ · Capacity Board ล่ม → outbox ค้างแล้วส่งเมื่อกลับมา (idempotent ด้วย event id) · Notion ถูกแก้มือ → รอบ sync ถัดไปชนะสำหรับ field ของ Notion

---

## 7. State Model — 3 ชั้นแยกกัน

### 7.1 Task Lifecycle (Notion `Status` — คงค่าเดิม ห้ามเพิ่ม/เปลี่ยน)
`Not started` → `In progress` (Start ครั้งแรก) → `Done` (**PM ยืนยันส่งมอบ** หลัง Execution = Approved หรือ PM override + เหตุผล — ปรับตาม §20 IR-1) · `Pending` คงความหมายเดิมของ PM (execution ไม่เขียน)

### 7.2 Execution Status (D1 — Graphic เป็นเจ้าของ)
```mermaid
stateDiagram-v2
  [*] --> Queued: Assign ใน Capacity Board
  Queued --> Active: Start
  Active --> Paused: Pause / Start งานอื่น (อัตโนมัติ) / End Day / 23:00
  Paused --> Active: Resume
  Queued --> Blocked: Blocked
  Active --> Blocked: Blocked
  Paused --> Blocked: Blocked
  Blocked --> Queued: ปิด Blocker (ยังไม่เคยเริ่ม)
  Blocked --> Paused: ปิด Blocker (เคยเริ่มแล้ว)
  Active --> InReview: Submit
  Paused --> InReview: Submit
  InReview --> Revision: Reviewer ขอแก้ (Round+1)
  Revision --> Active: Start
  InReview --> Approved: Reviewer อนุมัติ
  Approved --> [*]
```
- **Ready-to-work Queue = มุมมอง** (Queued/Paused/Revision ที่ Brief พร้อม ไม่ Blocked เรียงตาม Priority → Scheduled Date → Due Date ของ Capacity Board) ไม่ใช่สถานะ
- **Background (render/export/upload):** ไม่มีสถานะใหม่ — Pause + เหตุผล "⏳ รอ render" · ไม่นับเป็นว่าง · เริ่มงานอื่นได้
- "เสี่ยงไม่ทัน" = ธงบนงาน (ไม่ใช่สถานะ) → แจ้ง PM/Traffic · **ไม่เปลี่ยน Deadline อัตโนมัติ**

### 7.3 Resource Availability (D1 ต่อคนต่อวัน)
| สถานะ | เงื่อนไข |
|---|---|
| ยังไม่เริ่มวัน | ยังไม่ check-in หลังเวลาเริ่มงาน |
| กำลังทำ | มี Active |
| ว่าง (แจ้งแล้ว) | กด Available หรือไม่มีงานพร้อมทำ — นาฬิกา accountability เดินที่ Traffic |
| **Unknown / Unconfirmed** | check-in แล้ว ไม่มี Active ไม่ได้แจ้งว่าง เกินเกณฑ์ **หรือ sync ล้มเหลว / Worker ไม่ได้ข้อมูล** |
| ติดทุกงาน | งานที่เหลือ Blocked หมด |
| พัก / ลา / วันหยุด | ช่วงพักกลางวันตาม config · ลา (Graphic/Traffic ตั้ง) · วันหยุดบริษัท → ไม่ประเมิน exception |
| ปิดวันแล้ว | End Day |

### 7.4 Single Active Task, Multiple Open Tasks (D-083)
งานเปิดไม่จำกัด · **Active ≤ 1/คน บังคับด้วย PK ของ `prod_active`** · Start B ขณะ A Active = ใน batch เดียว: ปิด session A (`switch`), A → Paused, เปิด session B, B → Active, event 2 รายการ · Resume = ปุ่มเดียว · ไม่ต้องกดอะไรเมื่อสลับหน้าจอ · เริ่มงานที่ไม่ใช่อันดับแรกของคิวได้ แต่เลือกเหตุผลสั้น → Traffic เห็น (เคารพ Priority ของ Capacity Board โดยไม่บล็อก)

---

## 8. End-to-end Workflow
```mermaid
sequenceDiagram
  participant PM
  participant CB as Capacity Board (Traffic)
  participant G as Graphic (Production Hub)
  participant W as gem-edge + D1
  participant RV as Reviewer
  PM->>CB: สร้างงาน (Due, Estimated, Priority, Brief)
  CB->>CB: Traffic assign + Scheduled Date (Notion)
  W->>CB: sync คิว (2 นาที) · push "ได้งานใหม่"
  G->>W: เริ่มวัน → Start
  W->>CB: outbox: Status = In progress
  G->>W: Start งาน B → A พักอัตโนมัติ
  G->>W: Blocked (รอไฟล์ลูกค้า) → Blocker Owner = PM
  W-->>PM: push · Capacity Board แสดง "จัดสรรใหม่ได้"
  PM->>W: ปิด Blocker → งานกลับคิว
  G->>W: Submit + Deliverable link
  W-->>RV: push "มีงานรอตรวจ" · Capacity Board เห็นว่างานออกจากมือ Graphic
  W-->>G: เสนองานถัดไป / ถาม "ว่างรับงาน?"
  RV->>W: ขอแก้ (Round+1 → คิวคนเดิม) หรือ อนุมัติ
  W->>CB: outbox: Status = Done (เมื่ออนุมัติ)
  G->>W: End Day (ยืนยันงานค้าง + Blocker)
```
**วันของ Graphic:** เริ่มวัน (สรุปงานค้าง/คิว/Brief พร้อมไหม → "พร้อมทำงาน" หรือ "เริ่มไม่ได้เพราะ…") → การ์ด Active ใหญ่บนสุด (Pause · Blocked · **ส่งตรวจ**) → คิวพร้อมทำ (Start) → งานพัก/ติด/รอตรวจ → ไม่มีงาน: ปุ่ม **ว่างรับงาน** → สิ้นวัน: สรุปอัตโนมัติ + ยืนยันงานค้าง → **End Day** · ทุก action 1 คลิก (Blocked/Submit มีช่องเหตุผล/ลิงก์ 1 ช่อง)

---

## 9. Immediate Submission & Capacity Integration
| ขั้น | ระบบทำ |
|---|---|
| Submit (ลิงก์ไฟล์ตาม workflow เดิม — Drive/Brief link) | D1: InReview, `last_submitted_at`, review round · ตอบ "ส่งตรวจแล้ว" หลัง commit |
| ทันที | push Reviewer · การ์ด "งานถัดไป" ให้ Graphic · Capacity Board (รอบโหลดถัดไป) แสดงงานนี้เป็น "ส่งตรวจแล้ว — จัดสรรใหม่ได้" |
| Revision | Round+1 → Revision ในคิวคนเดิม **บนสุดของ Priority เดียวกัน** (Q5) · push Graphic |
| Approved | outbox → `Status` = Done ใน Notion · push PM |

**Capacity (คงกติกาเดิม — D-084):**
- **MVP:** Capacity Board นับ "งานเปิด" แบบเดิม (>3 เหลือง, >8 แดง) แต่จาก Notion (งานที่มี `Graphic Assignee` และยังไม่ Done ในช่วง -14…+7 วันของ `Scheduled Date` หรือ `Due Date`) · **เพิ่มแค่ข้อมูลประกอบ** ต่อคน: Active อะไร, กี่งานส่งตรวจ/ติด/พัก, สถานะคน, "จัดสรรใหม่ได้" (งาน Blocked/InReview ที่ยังถูกนับ) → Traffic ตัดสินเอง
- **ไม่คืน capacity อัตโนมัติในสูตร** (เพราะจะเปลี่ยน business logic) — ระบบ "แสดง" ว่าคืนได้ ให้ Traffic ตัดสิน · ไม่เลื่อน Deadline อัตโนมัติ · กัน double booking: งาน Blocked ยังผูกคนเดิมจนกว่า Traffic ย้าย
- **Future refinement (ต้องอนุมัติแยก):** capacity เป็นชั่วโมงจาก `Estimated Hour` ÷ ชั่วโมงทำงาน และหักงาน InReview/Blocked อัตโนมัติ

---

## 10. Exception Detection (ใน cron ของ `gem-edge` — ประเมินทุก 10 นาทีในเวลางาน)
| # | กรณี | เกณฑ์เริ่มต้น (ปรับได้ใน `prod_config`) | แจ้ง → Escalate | MVP |
|---|---|---|---|:-:|
| E1 | ถึงเวลาเริ่มงานแล้วไม่ check-in | เริ่มงาน + 30 นาที | Graphic → +30 นาที Traffic | ✅ |
| E2 | check-in แล้ว ไม่มี Active ไม่แจ้งว่าง (Unconfirmed) | 45 นาที | Graphic → +30 นาที Traffic | ✅ |
| E3 | แจ้งว่าง/ส่งตรวจแล้ว ไม่มีงานถัดไป | 30 นาที | **Traffic** → +60 นาที COO | ✅ |
| E4 | Active เกินแผน ไม่มีอัปเดต | > Estimated × 1.5 หรือ > 3 ชม.ต่อเนื่อง (หักพัก) | Graphic "ยังทำอยู่ไหม / เสี่ยงไม่ทัน?" | ✅ |
| E5 | Blocker ไม่มีเจ้าของ / ค้างนาน | ไม่มีเจ้าของ = ทันที · > 4 ชม.งาน | Blocker Owner → +4 ชม. COO | ✅ |
| E6 | รอตรวจนาน | > 4 ชม.งาน | Reviewer → +4 ชม. COO | ✅ |
| E7 | ไม่ปิดวัน | เลิกงาน + 30 นาที เตือน · 23:00 ระบบปิด: Active → Paused (`auto`) + ธง Unconfirmed | Graphic → สรุปเช้าของ Traffic | ✅ |
| E8 | ตารางเต็มแต่ไม่มีงานพร้อมทำ | งานเปิด ≥ 4 แต่พร้อมทำ = 0 | Traffic + PM | ◐ แสดงบนบอร์ด ไม่ push |
| E9 | sync ล้มเหลว | outbox ค้าง > 30 นาที / cron ไม่ได้คิว > 15 นาที | Admin (อีเมล watchdog แบบเดิม) | ✅ |
**กัน False Alert:** ไม่ประเมินช่วงพัก/ลา/วันหยุด/นอกเวลางาน · ถ้าข้อมูลคิวเก่ากว่า 15 นาที → ทุกกฎที่พึ่งคิวหยุดและแสดง Unknown (ไม่โทษคน) · แจ้งซ้ำไม่เกิน 1 ครั้งต่อขั้น (UNIQUE ใน `prod_exceptions`) · quiet hours 20:00–08:00 + เสาร์–อาทิตย์ (D-060) · เกณฑ์ทั้งหมดปรับหลัง pilot

---

## 11. ผลกระทบ: API · Notification · Capacity · Permission
| ส่วน | เปลี่ยน | ประเภท |
|---|---|---|
| `gem-edge` API ใหม่ | `GET /prod/me` (คิว+สถานะ+วันนี้) · `POST /prod/transition` (start/pause/resume/block/submit/available/checkin/checkout) · `POST /prod/review` · `POST /prod/blocker/resolve` · `POST /prod/override` · `POST /prod/capture` · `GET /prod/summary` (scoped key สำหรับ Capacity Board) · `GET /prod/reviews` | N |
| Capacity Board GAS | action ใหม่สำหรับ key: `prodQueue`, `prodLifecycle` · refactor L1–L4 · การ์ดคนแสดงสถานะ execution + แถบ "ต้องจัดการ" | R (ต้อง re-paste Capacity Board เมื่อ implement) |
| Notification | event ใหม่: `prod_assigned`, `prod_review_requested`, `prod_revision`, `prod_blocked`, `prod_exception` ผ่านกลไก push เดิม | R — **ขยาย D-060 ต้องอนุมัติ (D-087)** |
| Capacity calculation | กติกาเดิม แหล่งข้อมูลใหม่ (§9) | R |
| Permission Matrix | `TOOLS` + `production` · สิทธิ์ตามตารางล่าง · scoped key `edge-production` ขยาย 2 action (**เปลี่ยนสิทธิ์ — ต้องอนุมัติ**) | R |

| การกระทำ | Graphic | Traffic | PM | Reviewer | COO/CEO |
|---|:-:|:-:|:-:|:-:|:-:|
| Execution actions (งานตัวเอง) | ✅ | — | — | — | — |
| Fast Capture (สร้างงานไม่ assign + ธงขอรับเอง) | ✅ | ✅ | ✅ | — | ✅ |
| Assign / Priority / Scheduled (Capacity Board) | — | ✅ | ◐ งานด่วน Project ตัวเอง (D-006) | — | ✅ |
| ปิด Blocker | — | ✅ | ✅ | — | ✅ |
| อนุมัติ / ขอแก้ | — | — | — | ✅ | ✅ |
| แก้ execution แทน (override) | — | ✅ + เหตุผล | ✅ + เหตุผล | — | ✅ + เหตุผล |
| ดูสถานะทีม | ◐ ใครว่าง | ✅ | ✅ | ✅ | ✅ |
Override ทุกครั้ง = event `override` (actor ≠ owner + เหตุผล) · Capacity Board แสดง "แก้แทน N ครั้ง/สัปดาห์" เป็นตัวชี้วัดว่า Graphic-owned ใช้ได้จริง

---

## 12. Operational Visibility — วางแต่ละคำถามไว้ที่จอเดิม (ไม่สร้าง Dashboard ใหม่)
| คำถาม | ตอบที่ไหน |
|---|---|
| Graphic แต่ละคนทำอะไร · งานพัก · งานติด · ใครว่าง · ใครยังไม่ยืนยัน · capacity ส่วนไหนจัดสรรใหม่ได้ | **Capacity Board** (การ์ดคนเดิม + badge จาก D1) |
| ใครต้องแก้ Exception | Capacity Board แถบ "ต้องจัดการ" + push ถึงคนนั้น |
| งานไหนส่งตรวจแล้ว · รอตรวจนานเกิน | **Production Hub** แท็บ "รอตรวจ" (Reviewer — แทนเว็บ Review Queue เดิม) + Capacity Board badge |
| งานของฉันวันนี้ | **Production Hub** My Production |
| ภาพรวมสำหรับ COO/CEO | **สรุปเช้า Web Push เดิม** เพิ่ม 1 บรรทัด exception ที่ค้าง (ขยาย D-060 — รวมใน D-087) · Executive dashboard = F-32 เดิม (Phase 3) |

---

## 13. Acceptance Criteria & Test Scenarios
| # | Scenario | ผลที่ต้องได้ | ระดับ |
|---|---|---|---|
| T1 | Start B ขณะ A Active | A Paused (`switch`), B Active, session ไม่ซ้อน, event 2 | unit (D1 shim) + e2e |
| T2 | Start พร้อมกัน 2 แท็บ/2 งาน | Active เดียว (PK) · อีกคำขอได้ข้อความตามจริง | unit |
| T3 | `request_id` ซ้ำ | คืนผลเดิม ไม่มี event ซ้ำ | unit |
| T4 | Submit ก่อน Scheduled | InReview · push Reviewer · การ์ดงานถัดไป · `/prod/summary` แสดง "จัดสรรใหม่ได้" | unit + e2e |
| T5 | Blocked ไม่มีเหตุผล | ถูกปฏิเสธ | unit |
| T6 | Blocked "Brief ไม่ครบ" | Owner = PM ของ Project · push · Deadline ใน Notion **ไม่เปลี่ยน** | unit |
| T7 | ปิด Blocker | กลับ Queued/Paused ตามประวัติ · ไม่ถูกนับซ้ำ | unit |
| T8 | ขอแก้ | Round+1 · บนสุดของ Priority เดียวกัน | unit |
| T9 | Notion/Capacity Board ล่มตอน Start | D1 บันทึก + UI "บันทึกแล้ว · กำลังซิงก์" · outbox retry สำเร็จเมื่อกลับมา · ไม่มี Status ซ้ำ | unit |
| T10 | Worker ล่ม | Capacity Board ยังใช้ได้ · แสดง Unknown | GAS test |
| T11 | Traffic ย้าย assignee ขณะ Active | session ปิด `reassigned` · แจ้งสองคน | unit |
| T12 | E1/E2/E3 ตามเวลา (เวลาจำลอง) + ช่วงพัก/ลา/วันหยุด | ยิงถูกคน · ไม่ยิงในช่วงยกเว้น · ไม่ซ้ำ | unit |
| T13 | คิวเก่า > 15 นาที | ระงับกฎที่พึ่งคิว · Unknown | unit |
| T14 | ไม่ End Day | 23:00 Active → Paused (`auto`) + Unconfirmed | unit |
| T15 | Graphic เปลี่ยนงานคนอื่น / ไม่มีติ๊ก `production` | ปฏิเสธที่ server | unit (auth) |
| T16 | Override ไม่ใส่เหตุผล | ปฏิเสธ · มีเหตุผล = event override | unit |
| T17 | Capacity Board หลัง refactor | การ์ดคน + สีตรงกับกติกาเดิม (เทียบชุดข้อมูลสมมติ) · assign ไม่เขียนชีท · auth.test 15/15 ยังผ่าน | GAS test |
| T18 | Fast Capture ชื่อคล้ายงานเดิม | เตือนก่อนสร้าง · สร้างแบบไม่ assign + ธง | e2e |
| T19 | `Status` ใน Notion | Start ครั้งแรก → In progress · อนุมัติ → Done · ไม่แตะ Pending | unit |
| POC-PH1 | ความเร็ว `/prod/transition` บน production Worker | p90 ≤ 1 วินาที ใน 30 ครั้ง | วัดจริง |
ชุดเดิมต้องผ่าน: `gem-edge` test · Capacity Board `auth.test.js` / `leadprojects.test.js` / `statusboard.browser.js` · Task Hub `run-all.sh` (+ `TEST_BUNDLE=1`) · `hub.browser.js` · `check-site-files`

---

## 14. Migration · Cutover · Rollback
| ขั้น | ทำอะไร | ออกจากขั้นเมื่อ |
|---|---|---|
| 0 | อนุมัติ D-081…D-087 + schema `Scheduled Date` + scoped key + Q1–Q6 · ตัดสิน staging (S-1) | อนุมัติครบ |
| 1 Inventory (อ่านอย่างเดียว) | สคริปต์อ่านแถวที่ยังไม่ Done ใน 7 ชีท → จับคู่ Notion (Job No./ชื่อ/assignee) → 3 กลุ่ม: ตรงกัน · **มีในชีทไม่มีใน Notion** · มีใน Notion ไม่มีในชีท · รายงานเป็นตัวเลข (ไม่ commit ข้อมูลจริง) | PM ยืนยันรายการ |
| 2 Backfill | สร้างงานที่ขาดใน Notion (dry-run ก่อน) · ตั้ง `Graphic Assignee`/`Scheduled Date` ให้งานเปิดทุกงาน · seed `prod_execution` จากคอลัมน์ Check (Not Start→Queued, In progress→Paused, Sent to…→InReview, มีปรับแก้→Revision) | นับงานเปิดชีท = Notion |
| 3 Build | `gem-edge` module + migration · Capacity Board refactor (flag `SHEET_WRITE_ENABLED` คงเป็น true ระหว่างนี้) · Production Hub UI · tests | test ผ่าน + COO ดู Mockup แล้ว |
| 4 Pilot 2 สัปดาห์ | Graphic 2 คนใช้ Production Hub อย่างเดียว · ชีท 2 คนนี้ล็อกอ่านอย่างเดียว · Capacity Board อ่าน Notion+D1 สำหรับ 2 คนนี้ และชีทสำหรับคนที่เหลือ (ต่อคน) | Acceptance §13 + Go-live checklist กับ 2 คน |
| 5 ทั้งทีม 1 สัปดาห์ | ทุกคนเข้า · `SHEET_WRITE_ENABLED=false` · ห้ามสร้างงานลงชีท (D-080) | checklist ครบ |
| 6 Cutover (≤ 3 สัปดาห์จากวันเริ่ม pilot) | 7 ชีท + Master → Protected/อ่านอย่างเดียว · ปิด trigger Review Queue + ซ่อนเมนู "GEM คิวงาน" · ประกาศ SOP | COO ยืนยัน |
| Rollback | เปิด `SHEET_WRITE_ENABLED` + สคริปต์ export งานเปิด/สถานะจาก D1 ลงชีท · ปลดล็อกชีท · Notion ไม่ถูกลบอะไร · D1 เก็บต่อ (ไม่เสียประวัติ) | ใช้ได้ทุกขั้น 4–6 |
**ประวัติ 2024–2026:** ไม่ย้าย — ชีท Master เป็น archive อ่านอย่างเดียว

**Go-live checklist (ตาม requirement §15):** งานเปิดเชื่อม Task ID ครบ (0 ค้างในรายงานจับคู่) · ไม่มีงานซ้ำ · Graphic ทุกคนเข้า My Production + เปิด 🔔 · PM สร้างงาน (ปกติ/ด่วน) ผ่านช่องทางอนุมัติ · Capacity Board ทำงานเท่าเดิม (T17) · คิวใน Production Hub ตรงกับ Notion (สุ่ม 20) · สถานะ/Availability ขึ้นใน Capacity Board · Start/Switch/Blocked/Submit/End Day ผ่าน UAT · Permission + Audit ผ่าน test · SOP + training (กติกา 9 ข้อ) · Cutover + Rollback plan ซ้อมแล้ว 1 ครั้ง

---

## 15. MVP vs Future · ประเภทการเปลี่ยนแปลง
| ID | รายการ | ประเภท | MVP | ประมาณ (วัน) |
|---|---|---|:-:|:-:|
| PH-1 | D1 migration `0002` + module `production/` (transition, Single Active, events/audit, idempotency) | **A** (D-018) + N | ✅ | 3 |
| PH-2 | Integration: `prodQueue`/`prodLifecycle` (scoped key), sync cron, outbox/retry, `/prod/summary` | R + N | ✅ | 2 |
| PH-3 | My Production (เริ่มวัน, Active, คิวพร้อมทำ, Pause/Resume/Switch, Blocked, Submit, Available, End Day, Fast Capture) | N | ✅ | 3 |
| PH-4 | รอตรวจ (Reviewer: อนุมัติ/ขอแก้, Round) — แทน Review Queue | R | ✅ | 1 |
| PH-5 | Capacity Board refactor L1–L4 + badge execution + แถบ "ต้องจัดการ" (กติกาเดิม) | R | ✅ | 2.5 |
| PH-6 | Exception E1–E7, E9 + config + กัน false alert | N | ✅ | 1.5 |
| PH-7 | Push event ใหม่ + บรรทัด exception ในสรุปเช้า | R | ✅ | 0.5 |
| PH-8 | Inventory + backfill + seed + lock ชีท + ปิด Review Queue + rollback script | R | ✅ | 1.5 |
| PH-9 | Override + ตัวชี้วัดแก้แทน + `TOOLS` | R | ✅ | 0.5 |
| | **รวม** | | | **≈ 15.5** |
| F-60 | Capacity เป็นชั่วโมง + หัก InReview/Blocked อัตโนมัติ | R | Future | |
| F-61 | Analytics: Submission pattern, Estimated vs Reported, Review wait, Rework, Bottleneck (อ่านร่วมคุณภาพ ไม่จัดอันดับคน) | N | Future | |
| F-62 | Operational Discipline Score | N | Future (ต้องออกแบบไม่ลงโทษคนทำเร็ว) | |
| F-63 | ปฏิทินลาเชื่อมระบบ HR | N | Future | |
| F-64 | `Graphic Assignee` → relation Team Member · Role อื่น (Video Editor) | R | Future | |
| F-65 | LINE เป็นช่องแจ้งเตือน (F-13) | N | Future | |
| F-66 | AI-assisted allocation (F-33, D-010) | N | Future | |
ขอบเขตอยู่ใน Phase 2 Priority 4 เดิม · ไม่เพิ่ม Phase

---

## 16. Business / Technical Impact & Dependencies
**Business:** PM เลิกอัปเดตแทน Graphic · Traffic เห็นสถานะจริงในจอเดิม (Capacity Board) ไม่ต้องเรียนจอใหม่ · งานล่องหนจากชีทถูกนับครั้งแรกในขั้น Inventory · ส่งตรวจทันที + accountability ทุก Role (Graphic / Traffic / PM / Reviewer) · **ต้นทุน:** เปลี่ยนนิสัยจากชีท 5–6 ปี → SOP + training + pilot มีวันจบ
**Technical:** D1 +11 ตาราง (ข้อมูลน้อย — ≈ หลักพันแถว/เดือน อยู่ใน Free plan) · `gem-edge` +1 module · Capacity Board refactor 6 ฟังก์ชัน + 2 action · Notion +1 property · หน้าเว็บ +1 · ปิด Review Queue GAS
**Dependencies:**
| ขึ้นกับ | ทำไม | สถานะ |
|---|---|---|
| Phase 1 Gate (Status §10.1) | Implementation NO-GO จนผ่าน | ⬜ |
| พิสูจน์ assigned push + ทีมเปิด 🔔 | exception ไร้ผลถ้า push ไม่ถึง (ตอนนี้ 1 เครื่อง) | ⬜ |
| D-081 (supersede D-018 บางส่วน) | ใช้ D1 เก็บ execution | ⬜ รออนุมัติ |
| Staging/backup ของ D1 (S-1) | ข้อมูลธุรกิจใน D1 | ⬜ ตัดสินก่อน Go-live |
| หน้า user-admin | ตั้ง Role Traffic/Reviewer + ติ๊ก `production` | ⬜ |
| schema `Scheduled Date` + ขยายสิทธิ์ scoped key | CLAUDE.md: ถามก่อน | ⬜ |
| Q1–Q6 | กติกาและสิทธิ์ | ⬜ |

---

## 17. ข้อเสนอแก้เอกสารหลัก (รออนุมัติ)
**Decision Log** (D-079/D-080 Accepted คงเดิม · Proposed แก้ข้อความแล้วตาม v2):
| ID | สาระ |
|---|---|
| D-081 | Architecture: Notion = SoT งาน · Capacity Board = Planning · Production Hub = Execution · **D1 (ใน `gem-edge`) = Execution Data Store** — **supersede D-018 บางส่วน**: D1 เก็บข้อมูล execution ได้ แต่ห้ามเก็บข้อมูลงานซ้ำ Notion (แคชได้ ไม่ใช่ SoT) · ตอบ Q-A1/D-008 |
| D-082 | State 3 ชั้น: Task Lifecycle (Notion `Status` เดิม) · Execution Status (D1) · Resource Availability (D1) · background = Pause + เหตุผล |
| D-083 | Single Active Task, Multiple Open Tasks (บังคับด้วยโครงสร้าง D1) |
| D-084 | Capacity: **คงกติกา Capacity Board เดิม** · เปลี่ยนแหล่งข้อมูลจากชีทเป็น Notion + D1 · แสดง "จัดสรรใหม่ได้" ให้ Traffic ตัดสิน · ไม่เลื่อน Deadline อัตโนมัติ · ชั่วโมง = Future |
| D-085 | Exception E1–E9 + เกณฑ์ใน config + กติกากัน false alert · Check-in/out เพื่อ workflow ไม่ใช่ลงเวลา |
| D-086 | Role Traffic (Q1) |
| D-087 | ขยาย Web Push (D-060): event งานผลิต 5 ชนิด + บรรทัด exception ในสรุปเช้า · ขยาย scoped key `edge-production`: `prodQueue`, `prodLifecycle` |
**Master Design:** §1 นิยาม D-042 แก้เป็น "Production Hub = Execution Layer แทนชีทกราฟิก (ไม่แทน Capacity Board)" · §3.1 เพิ่ม module `production/` · §6 event ใหม่ · §7 D1 tables ของ production + หมายเหตุ D-081 · §12 เพิ่มไฟล์นี้
**Feature Backlog:** P-06 ชี้มา v2 (PH-1…PH-9) · F-60…F-66
**Roadmap:** ไม่เปลี่ยน Phase/Gate

---

## 18. คำถามที่ต้องตัดสิน
| # | คำถาม | ข้อเสนอ |
|---|---|---|
| Q1 | ใครคือ Traffic | Role ใหม่ใน GEM Team Member ให้ 1 คน (ทำใน Capacity Board) · PM ยังแทรกงานด่วน Project ตัวเอง (คง D-006) |
| Q2 (Q-P1) | ชั่วโมงทำงาน/พัก | 09:00–18:00 พัก 12:00–13:00 จันทร์–ศุกร์ ตั้งรายคนได้ |
| Q3 (Q-P2) | ชั้นรีวิว | ภายในชั้นเดียว (AD/CD) · ลูกค้ารีวิวอยู่ฝั่ง PM |
| Q4 | Done ของงานผลิต | ~~อนุมัติภายใน → Done~~ → **PM ยืนยันส่งมอบ → `Status` = Done** · อนุมัติภายใน = Execution `Approved` (D1) — ปรับตาม PM Workspace (§20 IR-1) |
| Q5 | Revision กลับคิวตรงไหน | บนสุดของ Priority เดียวกัน |
| Q6 | Staging D1 ก่อน Go-live | แนะนำ **ใช่** (D1 + Worker staging แยก ฟรี) |

## 19. ขั้นถัดไป (ยังไม่ implement)
1. COO อนุมัติ D-081…D-087 + ตอบ Q1–Q6
2. Mockup: **My Production** · **รอตรวจ** · **การ์ดคนใน Capacity Board ที่มี badge execution** (ข้อมูลสมมติ, Artifact ส่วนตัว + ภาพหน้าจอ)
3. หลัง Phase 1 Gate: POC-PH1 → Inventory ชีท (อ่านอย่างเดียว) → Implementation ตาม §15

---

## 20. Integration Requirements สำหรับ PM Workspace (เพิ่ม 2026-12-20 ตาม D-088)
> PM Workspace = Approved Business Direction ของ Phase 3 (D-088) · ยังไม่ออกแบบ UI / ไม่ implement · ส่วนนี้คือสิ่งที่ Production Hub **ต้องรองรับ** เพื่อไม่ต้องรื้อภายหลัง · กติกาความเป็นเจ้าของสถานะทั้งหมดอยู่ใน [14 Status Ownership Matrix](14_STATUS_OWNERSHIP_MATRIX.md)

| # | Requirement | ผลต่อ design นี้ | ต้องอนุมัติ |
|---|---|---|---|
| **IR-1** | **Approved ≠ Done** — PM Workspace มีมุมมอง "อนุมัติแล้วรอส่งมอบ" | `Status` = Done เมื่อ PM ยืนยันส่งมอบ (ไม่ใช่เมื่อ Reviewer อนุมัติ) · แก้ §7.1, Q4 | COO (เปลี่ยนข้อเสนอ Q4) |
| **IR-2** | Execution/Review ที่สำคัญต้อง **เห็นใน Notion** | ฟิลด์ mirror `Production Stage` (select: Queued / Active / Paused / Blocked / In Review / Revision / Approved) เขียนโดย outbox sync เท่านั้น · Lifecycle `Status` ไม่เปลี่ยนความหมาย | **schema +1** (ถามก่อนแก้ Notion) |
| **IR-3** | **Production Lifecycle Service จุดเดียว** — ทุกหน้าจอ (Production Hub, PM Workspace bulk, Capacity Board, Content Planner) เปลี่ยน `Status` ผ่าน service ที่ตรวจ transition (14 §3.1) | `prodLifecycle` ใน Capacity Board = service นี้ · `bulkUpdateStatus_` ของ PM Task Status Board ย้ายมาเรียก service · ปิด W5 (Content Planner) ตอน Go-live | COO (ขยายขอบเขต refactor ไป PM Board + Content Planner) |
| **IR-4** | **Summary API** สำหรับ PM Workspace: execution/review/availability กรองได้ตาม Brand / Project / PM / Assignee / ช่วงวันที่ | ขยาย `/prod/summary` (§6) ให้รับ filter + คืนรายการงาน "ต้องจัดการ" (Blocked, Revision, รอตรวจ, เสี่ยงไม่ทัน, Approved รอส่งมอบ) | ไม่ (อยู่ในขอบเขต D-081) |
| **IR-5** | **Sync failed ต้องมองเห็น** | endpoint อ่าน `prod_outbox` ที่ retry ไม่ผ่าน + `prod_exceptions` ประเภท sync · แสดงใน PM Workspace "ต้องจัดการ" | ไม่ |
| **IR-6** | **Review Queue = ระบบ Creative Review & Approval** (ตาม D-088) | เปลี่ยน §4 จาก Retire → **Refactor**: หน้าจอ/บทบาทคงอยู่ ข้อมูลจาก D1 `prod_reviews` · ห้าม bulk approve | **COO ยืนยัน** |
| **IR-7** | Blocker "รอไฟล์/คำตอบลูกค้า" สอดคล้องกับ Task Hub **Waiting On Client** (D-070) | ใช้ชื่อเหตุผลเดียวกัน + ส่งใน Summary API ให้ PM Workspace รวมกับ Follow-up View ได้ · ไม่สร้าง Task Hub task อัตโนมัติ | ไม่ |
| **IR-8** | **Delivery Deadline ≠ Publishing Date** | Ready Queue / exception "เสี่ยงไม่ทัน" ใช้ `Due Date` = วันส่งงาน · แก้ Calendar Import ไม่ให้ใช้วันโพสต์เป็น `Due Date` (14 §7) — ต้องสำรวจข้อมูลจริงก่อน | COO (เปลี่ยนพฤติกรรม Calendar Import) |
| **IR-9** | Filter ใช้ร่วม (Brand / Project / PM / Assignee / Work Type) | ใช้คีย์เดียวกับ Notion (relation/select เดิม) ใน `prod_task_cache` | ไม่ |
| **IR-10** | Make.com ที่เขียน Production Tasks DB | ตรวจทีละ scenario ก่อน Go-live (14 §6) · ตัวที่เขียน `Status` ต้องเปลี่ยนมาเรียก service หรือหยุด | COO ทีละตัว |

**ผลต่อ Proposed decisions:** D-082 (State 3 ชั้น) เพิ่ม "Done = PM ยืนยันส่งมอบ + mirror `Production Stage`" · D-081 เพิ่ม schema `Production Stage` · ไม่เพิ่ม Phase · MVP เพิ่มประมาณ **+2 วัน** (IR-2, IR-3 ส่วน PM Board, IR-5) → PH-1…PH-9 ≈ 17.5 วัน — ยืนยันเมื่อ COO ตอบ IR-1/2/3/6

