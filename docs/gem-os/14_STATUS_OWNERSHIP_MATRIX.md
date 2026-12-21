# 14 — Status Ownership & Transition Matrix

> **Supporting spec · 2026-12-20** · อ้างอิงจาก [Master Design §12](GEM_OS_MASTER_DESIGN.md) และ [Decision Log](GEM_OS_DECISION_LOG.md) D-088 · **ไม่ใช่ Master Architecture ชุดใหม่** — Master Design ชนะเมื่อขัดกัน
> ใช้ร่วมกันโดย Production Hub (Phase 2, [13](13_PRODUCTION_HUB_DESIGN_REVIEW.md)) และ PM Workspace (Phase 3, D-088)
> สถานะเอกสาร: **As-Is = Confirmed จากโค้ดใน `main`** · **To-Be = Proposed** (ยังไม่มี implementation, ไม่แก้ schema, ไม่แตะระบบจริง)
> **อัปเดต 2026-12-21:** สอดคล้องกับ [13 v3](13_PRODUCTION_HUB_DESIGN_REVIEW.md) — Execution เพิ่ม `Delivered` · ฟิลด์ `Brief Link` · ข้อเสนอเป็น D-089…D-092 (Proposed) · Checklist อนุมัติอยู่ที่ 13 §23
> ไม่มี ID / URL / อีเมล / ชื่อลูกค้า

---

## 0. สรุปสำหรับผู้บริหาร
1. **ฟิลด์ `Status` ของ Notion Production Tasks DB มีคนเขียนอย่างน้อย 6 ทาง** (Capacity Board 2 จุด, PM Task Status Board bulk, Content Planner sync อัตโนมัติ, Meeting Agent, คนแก้ใน Notion, Make.com ต้องตรวจ) — **ไม่มีเจ้าของเดียว ไม่มีกติกา transition** นี่คือความเสี่ยงหลักก่อนเพิ่ม Production Hub / PM Workspace เป็นผู้เขียนรายที่ 7–8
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
| **Meeting Agent** | สถานะงานย่อยที่สร้าง | Not started · In progress · Done | สร้างครั้งแรกเท่านั้น |
| ชีทกราฟิก 7 ไฟล์ (ช่อง Check) | สถานะ execution ปัจจุบัน | ข้อความในชีท | Graphic (กำลังจะถูกแทน — D-080) |
| **D1 Production Hub** [Proposed, 13 §7] | Execution | Queued · Active · Paused · Blocked · InReview · Revision · Approved · Delivered | Graphic (D-079) / Reviewer · Delivered = PM ยืนยันส่งมอบ |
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
| W6 | Meeting Agent | สร้างงานย่อยจากการประชุม | ค่าจาก AI หรือ Not started | — | ต่ำ (สร้างครั้งเดียว) |
| W7 | คน | แก้ใน Notion ตรง | ค่าใดก็ได้ | ไม่ | ไม่มี audit ฝั่ง GEM |
| W8 | Make.com | ต้องตรวจ (§6) | ต้องตรวจ | ต้องตรวจ | DB มี view "Make.com Edits" = มีการแก้จริง |

---

## 3. Status Ownership & Transition Matrix (To-Be, Proposed)
R = อ่าน · W = เขียน · **O = เจ้าของ (ระบบเดียวที่ตัดสินกติกา)** · M = mirror (sync เขียนอย่างเดียว) · — = ไม่เกี่ยว

| ข้อมูล | Notion | Task Hub | PM Workspace (ต่อยอด PM Task Status Board) | Capacity Board | Production Hub / D1 | Review (ดู §5.3) | Content Planner | Meeting Agent | Make.com |
|---|---|---|---|---|---|---|---|---|---|
| **Production Task Lifecycle** (`Status`) | เก็บ (SoT) | — | R + ขอเปลี่ยนผ่าน service | **O** (Production Lifecycle Service) | ขอเปลี่ยนผ่าน service (Start ครั้งแรก → In progress) | — | **R เท่านั้น** (เลิก W5) | สร้างเป็น Not started | ต้องตรวจ → ถ้าเขียน ต้องย้ายมาเรียก service |
| **Allocation** (`Graphic Assignee`, `Scheduled Date`*, `Estimated Hour`) | เก็บ (SoT) | — | R | **O** | R | — | — | — | ต้องตรวจ |
| **Delivery Deadline** (`Due Date`) | เก็บ (SoT) | — | R + แก้ผ่าน Capacity Board | **O** | R (ไม่เปลี่ยนอัตโนมัติ) | — | ห้ามใช้เป็นวันโพสต์ (§7) | ตั้งตอนสร้าง | ต้องตรวจ |
| **Execution Status** | `Production Stage`* = M | — | R (จาก API สรุป) | R (badge) | **O** (Graphic — D-079) | — | — | — | — |
| **Review Status / Round** | `Production Stage`* = M | — | R | R | เก็บใน D1 | **O** (Reviewer) | — | — | — |
| **Availability** | — | — | R | R | **O** | — | — | — | — |
| **Personal Follow-up** (Task Hub `Status`, Waiting, Completion Note) | เก็บ (SoT) | **O** (`Rules.js`) | R + เขียนผ่าน Task Hub API เท่านั้น | — | — | — | สร้างผ่าน agent key | สร้างผ่าน `createTask` | — |
| **Post Status** (Draft…Posted) | — | — | R (Phase 3 ภายหลัง) | — | — | — | **O** | — | — |
| **Lead Status** | เก็บ (SoT) | — | R | **O** (Lead Projects) | — | — | — | W ตอนสร้าง | ต้องตรวจ |

\* ฟิลด์ใหม่ — **ต้องอนุมัติ schema ก่อน** (`Scheduled Date` อยู่ใน D-081, `Production Stage` ใน D-082, `Brief Link` ใน D-089 — 13 §23.2)

### 3.1 Transition ที่อนุญาตของ Production Task Lifecycle (To-Be)
| จาก → ไป | ผู้สั่ง | เงื่อนไข |
|---|---|---|
| (สร้าง) → Not started | Capacity Board / Meeting Agent / Fast Capture | ต้องเข้า Production Tasks DB เท่านั้น (D-080) |
| Not started → In progress | Production Hub (Start ครั้งแรก) | อัตโนมัติ ผ่าน outbox |
| In progress ↔ Pending | PM (PM Workspace / Capacity Board) | **ต้องมีเหตุผล** · Pending = ความหมายเดิมของ PM ไม่ใช่ Blocked ของกราฟิก |
| In progress → Done | PM ยืนยันส่งมอบ | **Execution = Approved แล้วเท่านั้น** หรือ PM override + เหตุผล (audit) |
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
7. **ทุกการเปลี่ยนที่ไม่ใช่เจ้าของทำ (override) ต้องมีเหตุผล + audit** (D-079)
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

### 5.4 Content Planner
- **เลิก W5** (sync สถานะโพสต์ → `Status` งานผลิต) เมื่อ Production Hub Go-live · Content Planner อ่านสถานะงานผลิตแทน
- ถ้าต้องการให้ Notion เห็นสถานะโพสต์ → ใช้ comment (ทำอยู่แล้วตอน Cancelled) หรือ mirror field แยกในอนาคต — **ไม่ใช้ `Status` ร่วมกัน**
- เป็นการแก้ Content Planner → ต้องอนุมัติ + re-paste ตอน implement (ยังไม่ทำ)

### 5.5 Capacity Board
- เป็นที่ตั้ง **Production Lifecycle Service** (ถือ Notion key และ S-0 auth อยู่แล้ว) · W2/W3 ย้ายมาเรียก service
- ตรงกับ 13 §4 (Refactor ส่วนชีท) — ไม่เพิ่มขอบเขตใหม่

### 5.6 Meeting Agent
- คงการสร้างงาน · แนะนำให้สร้างเป็น Not started เสมอ (ไม่ใช้ค่าจาก AI) — งานเล็ก ทำพร้อม refactor

---

## 6. Make.com — ต้องตรวจ [Partial]
- รายการ scenario ที่ active (หน้าแรกของผลลัพธ์ — ยังมีหน้าถัดไป) ที่มีโมดูล Notion และชื่อสื่อว่าเกี่ยวกับงาน/PM:
  Telegram bot (`/task`, `/pmtasks`), LINE Update Notion (2 ตัว), GEM-PM A1 Calendar Watcher, GEM-PM A2 Full Dynamic PM, GEM-PM B Postback, GEM-PM D Morning Tracking, CORE Weekly Run Initializer, CORE Build Weekly PM Draft, Sync PM Options, GEM LINE Daily Brief / Project Health / Missing Deadline / Lead SLA (น่าจะอ่านอย่างเดียว)
- **ยังไม่ยืนยันว่าตัวไหนเขียน `Status` / `Graphic Assignee` / `Due Date` ของ Production Tasks DB**
- งานที่ต้องทำก่อน implement: เปิดแต่ละ scenario ดูโมดูล Notion "Update" → ระบุ DB + ฟิลด์ → ตัวที่เขียน `Status` ต้องเปลี่ยนให้เรียก Lifecycle Service หรือหยุดเขียน (ต้องอนุมัติทีละตัว)

---

## 7. ความหมายของวันที่ (Delivery ≠ Publishing)
| วันที่ | ฟิลด์ | เจ้าของ | ความหมาย |
|---|---|---|---|
| **Delivery Deadline** | `Due Date` (Production Tasks) | Capacity Board / PM | วันที่ต้องส่งงานผลิตเสร็จ |
| **Scheduled Date** | `Scheduled Date`* (ใหม่, D-081) | Capacity Board / Traffic | วันที่วางแผนให้กราฟิกทำ |
| **Publishing Date** | วันโพสต์ใน Content Planner | Content Planner | วันที่เผยแพร่ |

- **พบ [Confirmed]:** Calendar Import (`handleBulkCreateCalendarPlan_`) ตั้ง `Due Date` จากวันในปฏิทินคอนเทนต์ → งานจากช่องทางนี้ `Due Date` อาจเป็น **วันโพสต์** ไม่ใช่วันส่งงาน
- **ข้อเสนอ:** Calendar Import ตั้ง `Due Date` = วันโพสต์ − lead time ตาม Work Type (config) และเก็บวันโพสต์ไว้ฝั่ง Content Planner · ก่อนเปลี่ยน ต้องสำรวจข้อมูลจริงว่าใช้แบบไหนอยู่ (อ่านอย่างเดียว)
- Delivery Calendar ใน PM Workspace แสดง **Delivery Deadline** เป็นหลัก · Publishing Date แสดงเป็นชั้นเสริมเท่านั้น

---

## 8. คำถามที่ต้องตัดสิน (สรุป — Checklist เต็มใน 13 §23)
| # | คำถาม | ข้อเสนอ |
|---|---|---|
| S1 | Done ของงานผลิต | PM ยืนยันส่งมอบ (D-082) |
| S2 | Review Queue | Refactor เป็นหน้า "รอตรวจ" (D-092) |
| S3 | ฟิลด์ mirror `Production Stage` ใน Notion | เพิ่ม 1 select (sync เขียนอย่างเดียว) — ต้องอนุมัติ schema |
| S4 | Content Planner หยุดเขียน `Status` งานผลิต | ใช่ ตอน Production Hub Go-live (D-091) |
| S5 | ที่ตั้ง Production Lifecycle Service | Capacity Board (D-091) |
