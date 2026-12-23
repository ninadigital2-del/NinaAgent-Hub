# 14 — Status Ownership & Transition Matrix

> **Supporting spec · 2026-12-20** · อ้างอิงจาก [Master Design §12](GEM_OS_MASTER_DESIGN.md) และ [Decision Log](GEM_OS_DECISION_LOG.md) D-088 · **ไม่ใช่ Master Architecture ชุดใหม่** — Master Design ชนะเมื่อขัดกัน
> ใช้ร่วมกันโดย Production Hub (Phase 2, [13](13_PRODUCTION_HUB_DESIGN_REVIEW.md)) และ PM Workspace (Phase 3, D-088)
> สถานะเอกสาร: **As-Is = Confirmed จากโค้ดใน `main`** · **To-Be = Proposed** (ยังไม่มี implementation, ไม่แก้ schema, ไม่แตะระบบจริง)
> **อัปเดต 2026-12-21:** สอดคล้องกับ [13 v3](13_PRODUCTION_HUB_DESIGN_REVIEW.md) — Execution เพิ่ม `Delivered` · ฟิลด์ `Brief Link` · ข้อเสนอเป็น D-089…D-092 (Proposed) · Checklist อนุมัติอยู่ที่ 13 §23
> **อัปเดต v3.1 · 2026-12-21:** ผล Read-only Audit — ผู้เขียน `Status` ครบ **10 ทาง** (เพิ่ม Meeting Agent แก้งานเดิม และ Make.com 4 scenario — 1 ตัวใช้งานจริง: ปุ่ม "ยืนยันงาน" ใน LINE Morning Brief ของ PM) · Content Planner เปลี่ยนจาก "เลิก W5" เป็น "ขอปิดผ่าน service เมื่อมีหลักฐานส่งมอบ" (13 §7.7) · Checklist ที่ 13 §23
> **D-095 (COO 2026-12-22):** การเชื่อมสถานะข้ามระบบต้องเร็วและถูกต้อง — หลักการและเป้าเวลาอยู่ที่ [13 §6.3](13_PRODUCTION_HUB_DESIGN_REVIEW.md) · ตาราง §3 คือ "ใครเป็นเจ้าของ" ส่วน 13 §6.3 คือ "ส่งต่อเร็วแค่ไหน ถูกต้องด้วยกลไกอะไร"
> ไม่มี ID / URL / อีเมล / ชื่อลูกค้า

---

## 0. สรุปสำหรับผู้บริหาร
1. **ฟิลด์ `Status` ของ Notion Production Tasks DB มีคนเขียน 10 ทาง** (Capacity Board 3 จุด, PM Task Status Board bulk, Content Planner sync อัตโนมัติ, Meeting Agent สร้าง + **แก้งานเดิม**, คนแก้ใน Notion, Make.com 4 scenario — ตรวจครบแล้ว §6) — **ไม่มีเจ้าของเดียว ไม่มีกติกา transition** นี่คือความเสี่ยงหลักก่อนเพิ่ม Production Hub / PM Workspace เป็นผู้เขียนรายที่ 7–8
2. **พบความขัดแย้งจริงแล้ว 1 จุด:** Content Planner เปลี่ยน `Status` งานผลิตตามสถานะโพสต์ (Draft → Not started, Scheduled/Posted → Done) → ถ้าใช้คู่กับ Production Hub งานที่กราฟิกกำลังทำอาจถูกดีดกลับเป็น Not started หรือถูกปิด Done ก่อนส่งมอบ
3. **ข้อเสนอเดียว:** ทุกการเปลี่ยน `Status` งานผลิตต้องผ่าน **Production Lifecycle Service จุดเดียว** (อยู่ใน Capacity Board ซึ่งถือ Notion key อยู่แล้ว) ที่ตรวจ transition + บันทึก audit · ระบบอื่นเรียก service นี้ ไม่ PATCH Notion ตรง · สถานะ execution/review ที่ต้องเห็นใน Notion ใช้ **ฟิลด์ mirror ที่ sync เขียนอย่างเดียว** (`Production Stage` — ต้องอนุมัติ schema)
4. **Approved ≠ Done:** เพื่อรองรับมุมมอง "อนุมัติแล้วรอส่งมอบ" ของ PM Workspace → `Status` = Done เมื่อ **PM ยืนยันส่งมอบ** ไม่ใช่เมื่อ Reviewer อนุมัติ (เปลี่ยนข้อเสนอ Q4 ใน 13 — รอ COO)

---

## 1. คำศัพท์สถานะต่อระบบ [As-Is Confirmed]
| ระบบ / ที่เก็บ | ฟิลด์ | ค่า | ใครเป็นเจ้าของความหมาย |
|---|---|---|---|
| Notion **Production Tasks DB** | `Status` | Not started · In progress · Pending · Done (ไม่มี Cancelled) | ยังไม่มี — **ต้องกำหนด (§4)** |
| Notion **Task Hub DB** | `Status` | Inbox · Open · In Progress · Waiting · Done · Cancelled + ธง Waiting On Client (D-070) | Task Hub API (`Rules.js`: Waiting ต้องมี Waiting For + Follow-up Date, ปิดงานต้องมี Completion Note) |
| Notion **Projects** | `Lead Status` | ค่าของ Lead pipeline | Capacity Board (Lead Projects) + Meeting Agent |
| **Content Planner** (Sheet) | `Status` โพสต์ | Draft · Review · Revision · Approved · Ready · Scheduled · Posted · Cancelled | Content Planner (ลิงก์ลูกค้าตั้งได้เฉพาะ Review/Revision/Approved) |
| **Meeting Agent** | สถานะงานย่อย | Not started · In progress · Done (UI ค่าเริ่มต้น Not started) | **สร้าง และแก้งานเดิม** (งานย่อยที่มี page id ถูกส่ง Status/Due Date/Work Type ทับ) |
| ชีทกราฟิก 7 ไฟล์ (ช่อง Check) | สถานะ execution ปัจจุบัน | ข้อความในชีท | Graphic (กำลังจะถูกแทน — D-080) |
| **D1 Production Hub** [Proposed, 13 §7] | Execution | Queued · Active · Paused · Blocked · InReview · Revision · Approved · Delivered | Graphic (D-104) / Reviewer · Delivered = PM ยืนยันส่งมอบ |
| **D1** [Proposed] | Availability ต่อคนต่อวัน | 7 สถานะ (13 §7.3) | Graphic / Traffic |

---

## 2. ใครเขียน `Status` ของ Production Tasks DB ตอนนี้ [As-Is Confirmed]
| # | ระบบ | จุดในโค้ด | ค่าที่เขียน | ตรวจ transition? | ความเสี่ยง |
|---|---|---|---|---|---|
| W1 | Capacity Board | `handleCreateTask_` / Calendar Import | Not started (ตอนสร้าง) | — | ต่ำ |
| W2 | Capacity Board | `handleMarkDone_` (ชีท Done → หา page จากชื่อ+Job No. → Done) | Done | ไม่ | หา page ด้วยชื่อ — ผิดงานได้ |
| W3 | Capacity Board | `handleEditNotionTask_` → `updateNotionTaskDetails_` | ค่าใดก็ได้ | ไม่ | ข้ามกติกาทั้งหมด |
| W4 | PM Task Status Board | `bulkUpdateStatus_` (PM/COO/CEO) | ค่าใดก็ได้ หลายงานพร้อมกัน | ไม่ (มีรายงาน partial failure) | ปิด Done งานที่ยังไม่ส่งมอบได้ |
| W5 | Content Planner | `syncNotionTaskStatusSafely_` (เมื่อสถานะโพสต์เปลี่ยน + มีงานที่ลิงก์) | Not started / In progress / Done | ไม่ (best-effort, ล้มแล้วแค่ log) | **ขัดกับ execution จริง** (§0 ข้อ 2) |
| W6 | Meeting Agent | สร้างงานย่อยจากการประชุม | ค่าจาก AI หรือ Not started | — | ต่ำ |
| **W6a** | Meeting Agent | **แก้งานเดิม** (งานย่อยที่มี page id) — ส่ง Name, Project, `Status`, Work Type, `Due Date` ทับ | `Status` ที่เลือกในหน้าจอ (ค่าเริ่มต้น **Not started**) | ไม่ | **สูง** — งานที่กราฟิกทำอยู่ถูกดีดกลับ Not started ได้ (v3 ประเมินผิดว่าต่ำ) |
| W7 | คน | แก้ใน Notion ตรง | ค่าใดก็ได้ | ไม่ | ไม่มี audit ฝั่ง GEM |
| **W8a** | Make.com M1 | ปุ่ม "✅ ยืนยันงาน" ใน LINE Morning Brief ของ PM (จ–ศ 07:30) | **Done** | ไม่ (ไม่ตรวจผู้กด ไม่ตรวจว่าผ่านตรวจ) | **สูง · ใช้งานจริงทุกวัน** |
| W8b | Make.com M2/M3 | Telegram bot ปุ่ม task done | Done | ไม่ | กลาง · ไม่มีการใช้ใน 30 วัน |
| W8c | Make.com M4/M5 | webhook สร้างงาน (Status จาก payload) · LINE Update ตัวเก่า | ค่าใดก็ได้ / Done | ไม่ | กลาง · ไม่มีการใช้ใน 30 วัน (ค้างเปิด) |

---

## 3. Status Ownership & Transition Matrix (To-Be, Proposed)
R = อ่าน · W = เขียน · **O = เจ้าของ (ระบบเดียวที่ตัดสินกติกา)** · M = mirror (sync เขียนอย่างเดียว) · — = ไม่เกี่ยว

| ข้อมูล | Notion | Task Hub | PM Workspace (ต่อยอด PM Task Status Board) | Capacity Board | Production Hub / D1 | Review (ดู §5.3) | Content Planner | Meeting Agent | Make.com |
|---|---|---|---|---|---|---|---|---|---|
| **Production Task Lifecycle** (`Status`) | เก็บ (SoT) | — | R + ขอเปลี่ยนผ่าน service | **O** (Production Lifecycle Service) | ขอเปลี่ยนผ่าน service (Start ครั้งแรก → In progress) | — | ขอปิดผ่าน service (`confirmDelivery`) เมื่อ Posted/Scheduled เท่านั้น | สร้างเป็น Not started · **แก้งานเดิมไม่แตะ `Status`** | M1 ขอปิดผ่าน service · M2–M5 ปิด |
| **Allocation** (`Graphic Assignee`, `Scheduled Date`*, `Estimated Hour`) | เก็บ (SoT) | — | R | **O** | R | — | — | — | — (ไม่มี scenario เขียน — ตรวจแล้ว) |
| **Delivery Deadline** (`Due Date`) | เก็บ (SoT) | — | R + แก้ผ่าน Capacity Board | **O** | R (ไม่เปลี่ยนอัตโนมัติ) | — | ห้ามใช้เป็นวันโพสต์ (§7) | ตั้งตอนสร้าง · แก้งานเดิมได้ (PM) + audit | ตั้งตอนสร้างเท่านั้น (M2, M4 — จะปิด) |
| **Execution Status** | `Production Stage`* = M | — | R (จาก API สรุป) | R (badge) | **O** (Graphic — D-104) | — | — | — | — |
| **Review Status / Round** | `Production Stage`* = M | — | R | R | เก็บใน D1 | **O** (Reviewer) | — | — | — |
| **Availability** | — | — | R | R | **O** | — | — | — | — |
| **Personal Follow-up** (Task Hub `Status`, Waiting, Completion Note) | เก็บ (SoT) | **O** (`Rules.js`) | R + เขียนผ่าน Task Hub API เท่านั้น | — | — | — | สร้างผ่าน agent key | สร้างผ่าน `createTask` | — |
| **Post Status** (Draft…Posted) | — | — | R (Phase 3 ภายหลัง) | — | — | — | **O** | — | — |
| **Lead Status** | เก็บ (SoT) | — | R | **O** (Lead Projects) | — | — | — | W ตอนสร้าง | W ตอนสร้าง Project (M4 — จะปิด) |

\* ฟิลด์ใหม่ — **ต้องอนุมัติ schema ก่อน** (`Scheduled Date` อยู่ใน D-081, `Production Stage` ใน D-082, `Brief Link` ใน D-089 — 13 §23.1 Schema)

### 3.1 Transition ที่อนุญาตของ Production Task Lifecycle (To-Be)
| จาก → ไป | ผู้สั่ง | เงื่อนไข |
|---|---|---|
| (สร้าง) → Not started | Capacity Board / Meeting Agent / Fast Capture | ต้องเข้า Production Tasks DB เท่านั้น (D-080) · Meeting Agent แก้งานเดิมไม่เปลี่ยน `Status` |
| Not started → In progress | Production Hub (Start ครั้งแรก) | อัตโนมัติ ผ่าน outbox |
| In progress ↔ Pending | PM (PM Workspace / Capacity Board) | **ต้องมีเหตุผล** · Pending = ความหมายเดิมของ PM ไม่ใช่ Blocked ของกราฟิก |
| In progress → Done | PM ยืนยันส่งมอบ (`confirmDelivery` จาก PM Board / Capacity Board / ปุ่ม LINE ของ PM / Content Planner) | **Execution = Approved/Delivered** · หรือไม่มี execution และ Review Policy ของ Work Type = ไม่ต้องตรวจ (13 §7.2a) · หรือ PM override + เหตุผล บนหน้าเว็บเท่านั้น (audit) |
| Not started → Done | PM | งานที่ไม่ต้องผลิต/ยกเลิก + เหตุผล (ยังไม่มี Cancelled — ไม่เพิ่มค่าโดยไม่อนุมัติ) |
| Done → In progress | PM / COO | เปิดงานใหม่ + เหตุผล (audit) |
| อื่น ๆ | — | ปฏิเสธ (คืน error ชัดเจน) |

---

## 4. กติกาความขัดแย้ง (ใช้ทุกหน้าจอ — "Service Layer ชุดเดียว")
1. **1 ข้อมูล = 1 เจ้าของ** ตาม §3 · ระบบอื่นอ่านหรือขอผ่าน service ของเจ้าของ · ห้าม PATCH Notion ตรงข้ามกติกา
2. **Mirror field (`Production Stage`) เขียนโดย sync เท่านั้น** · คนแก้ใน Notion จะถูกเขียนทับรอบถัดไป (แสดงคำเตือนใน description ของฟิลด์)
3. **Bulk Update = วนเรียก service เดียวกับการแก้ทีละงาน** — ไม่มี bulk path แยกที่ข้ามกติกา · Preview → Confirm → Partial success → Retry เฉพาะที่ล้ม
4. **ห้าม bulk:** อนุมัติงานครีเอทีฟ, Start/Submit execution (ต้องเป็นของคนทำ/คนตรวจทีละงาน)
5. **Task Hub ทุกการเปลี่ยนผ่าน Task Hub API** → Completion Note / Waiting For / Follow-up Date ยังบังคับเหมือนเดิม (bulk ที่ขาดข้อมูล = รายการนั้นล้ม ไม่ใช่ข้าม)
6. **ไม่เปลี่ยนความหมาย Lifecycle เดิมโดยไม่อนุมัติ** — ไม่เพิ่มค่า `Status`, ไม่เปลี่ยนความหมาย Pending
7. **ทุกการเปลี่ยนที่ไม่ใช่เจ้าของทำ (override) ต้องมีเหตุผล + audit** (D-104)
8. **Sync ล้ม ต้องเห็นได้** — outbox ที่ retry ไม่ผ่านต้องโผล่ใน PM Workspace "Sync failed" ไม่ใช่แค่ log

---

## 5. ผลต่อแต่ละระบบ
### 5.1 PM Task Status Board → PM Workspace (Reuse map)
| ของเดิม | ตัดสิน | เหตุผล |
|---|---|---|
| `getTasksForStatusBoard_` (อ่านงาน Status ≠ Done ทุก Work Type) | **Reuse** | เป็นแกน Production View · เพิ่มฟิลด์ Scheduled Date / Production Stage เมื่อมี |
| `bulkUpdateStatus_` | **Refactor** | ให้เรียก Production Lifecycle Service ทีละงาน (กติกา §3.1) แทน PATCH ตรง · คง partial-failure report |
| Auth S-0 + bulk = PM/COO/CEO | **Reuse** | |
| Lead Projects tab | **Keep** | |

### 5.2 Task Hub API (Follow-up View)
**Reuse ทั้งหมด** — PM Workspace อ่าน/เขียนผ่าน endpoint เดิม (session + สิทธิ์) · ไม่สร้างกติกาซ้ำ · ไม่รวม DB (D-088)

### 5.3 Review Queue vs Production Hub — ต้องตัดสิน
- D-088 ระบุ Review Queue = Creative Review & Approval เป็นระบบหนึ่ง · แต่ 13 v2 เสนอ **Retire** Review Queue GAS (ผูกกับชีท)
- **ข้อเสนอ:** "Review Queue" คงเป็น **บทบาท/หน้าจอ** (คิวตรวจงานครีเอทีฟ) แต่ **ย้ายแหล่งข้อมูลจากชีทมาที่ D1** (`prod_reviews`) = **Refactor ไม่ใช่ Retire** · GAS เดิม + LINE แจ้งกลุ่ม retire หลัง cutover
- รอ COO ยืนยัน (D-092) · ตาราง parity 14 ความสามารถ: 13 §11

### 5.4 Content Planner (v3.1 — ดูผลกระทบเต็มที่ 13 §7.7)
- **ไม่หยุด W5 เฉย ๆ** — ถ้าหยุด งานที่โพสต์แล้วค้าง In progress → capacity เพี้ยน · PM Board รก · Morning Brief แจ้งงานที่จบแล้ว
- To-Be: Scheduled/Posted → `confirmDelivery` ผ่าน Lifecycle Service · ปิด Done ได้เฉพาะมีหลักฐานส่งมอบ · ไม่ผ่าน = รายการ "โพสต์แล้วแต่ยังไม่ผ่านตรวจ" ให้ PM · **Draft ไม่ย้อน `Status`** · Cancelled = comment (คงเดิม)
- เป็นการแก้ Content Planner → ต้องอนุมัติ (D-091) + re-paste ตอน implement (ยังไม่ทำ)

### 5.5 Capacity Board
- เป็นที่ตั้ง **Production Lifecycle Service** (ถือ Notion key และ S-0 auth อยู่แล้ว) · W2/W3 ย้ายมาเรียก service
- ตรงกับ 13 §4 (Refactor ส่วนชีท) — ไม่เพิ่มขอบเขตใหม่

### 5.6 Meeting Agent (v3.1)
- คงการสร้างงาน (Not started) · **ทางแก้งานเดิมต้องไม่ส่ง `Status`** — เปลี่ยนสถานะผ่าน Lifecycle Service เท่านั้น · `Due Date`/Work Type แก้ได้ (PM เป็นเจ้าของ) + บันทึก audit · ต้องอนุมัติ (D-091) + re-paste ตอน implement

---

## 6. Make.com — ตรวจครบแล้ว [Confirmed 2026-12-21, อ่านอย่างเดียว]
รายละเอียดต่อ scenario: [13 §4.1](13_PRODUCTION_HUB_DESIGN_REVIEW.md) · ไม่บันทึก ID/URL
| กลุ่ม | ผลต่อ Production Tasks DB | ใช้จริง | To-Be (ต้องอนุมัติ D-091) |
|---|---|---|---|
| M1 LINE Morning Brief ของ PM + ปุ่ม "ยืนยันงาน" | ตั้ง `Status` = Done ตรง | **ใช่ ทุกวัน** | ปุ่มเรียก Lifecycle Service (`confirmDelivery`) · Brief คงเดิม |
| M2/M3 Telegram bot (ตัวจริง + ตัวทดสอบ) | สร้างงาน · ปุ่ม Done | ไม่ (30 วัน) | ปิด |
| M4 webhook สร้าง Project/งาน ×2 | สร้างงานพร้อม `Status`/`Due Date` จาก payload | ไม่ (30 วัน) | ปิด (ช่องสร้างงานนอก D-080) |
| M5 LINE Update Notion ตัวเก่า | ตั้ง `Status` = Done | ไม่ (30 วัน) | ปิด |
| GEM-PM A1/A2/B/D, CORE ×2 | เขียนฐานอื่น (ติดตามประชุม / รายงาน) · B ส่งปุ่มสถานะโพสต์ไป Content Planner | ใช่ | คงเดิม (B ครอบคลุมด้วย §5.4) |
| Missing Deadline / Project Health / Lead SLA / Sync PM Options | อ่านอย่างเดียว | ใช่ | คงเดิม |
**ไม่มี scenario ใดเขียน `Graphic Assignee` หรือ `Scheduled Date`** · ปิด M2–M5 ทำได้ก่อน Pilot (ไม่มีผู้ใช้) · การแก้ Make ทุกตัว = ตอน implement หลัง COO อนุมัติ

---

## 7. ความหมายของวันที่ (Delivery ≠ Publishing)
| วันที่ | ฟิลด์ | เจ้าของ | ความหมาย |
|---|---|---|---|
| **Delivery Deadline** | `Due Date` (Production Tasks) | Capacity Board / PM | วันที่ต้องส่งงานผลิตเสร็จ |
| **Scheduled Date** | `Scheduled Date`* (ใหม่, D-081) | Capacity Board / Traffic | วันที่วางแผนให้กราฟิกทำ |
| **Publishing Date** | วันโพสต์ใน Content Planner | Content Planner | วันที่เผยแพร่ |

- **พบ [Confirmed]:** Calendar Import (`handleBulkCreateCalendarPlan_`) ตั้ง `Due Date` จากวันในปฏิทินคอนเทนต์ → งานจากช่องทางนี้ `Due Date` อาจเป็น **วันโพสต์** ไม่ใช่วันส่งงาน
- **ยืนยันจากโค้ด (v3.1):** Calendar Import ใช้ค่าเดียวกันเป็นทั้ง `Due Date` และวันโพสต์ใน Content Planner
- **กติกา MVP (13 §7.6):** ไม่เปลี่ยนความหมาย `Due Date` · Calendar Import ตั้ง `Scheduled Date` = วันโพสต์ − lead time (ค่าเริ่มต้นเสนอ 2 วันทำการ — Q9) · capacity/คิวใช้ `Scheduled Date` · การเปลี่ยน `Due Date` เป็นวันส่งงานจริง (F-68) = เลื่อนได้
- Delivery Calendar ใน PM Workspace แสดง **Delivery Deadline** เป็นหลัก · Publishing Date แสดงเป็นชั้นเสริมเท่านั้น

---

## 8. คำถามที่ต้องตัดสิน (สรุป — Checklist เต็มใน 13 §23)
| # | คำถาม | ข้อเสนอ |
|---|---|---|
| S1 | Done ของงานผลิต | PM ยืนยันส่งมอบ (D-082) |
| S2 | Review Queue | Refactor เป็นหน้า "รอตรวจ" (D-092) |
| S3 | ฟิลด์ mirror `Production Stage` ใน Notion | เพิ่ม 1 select (sync เขียนอย่างเดียว) — ต้องอนุมัติ schema |
| S4 | Content Planner เขียน `Status` งานผลิต | ขอปิดผ่าน service เมื่อมีหลักฐานส่งมอบ · Draft ไม่ย้อน (D-091 ปรับ v3.1) |
| S6 | ปุ่ม "ยืนยันงาน" ใน LINE ของ PM (Make M1) | เรียก Lifecycle Service แทนเขียน Notion ตรง (D-091) |
| S7 | Meeting Agent แก้งานเดิม | ไม่ส่ง `Status` (D-091) |
| S8 | Review Policy ต่อ Work Type | ตารางค่าเริ่มต้น (D-093) |
| S5 | ที่ตั้ง Production Lifecycle Service | Capacity Board (D-091) |
