# GEM OS — Feature Backlog

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06
> **กติกา:** รายการในไฟล์นี้ **ไม่อยู่ใน MVP** จนกว่า COO อนุมัติและย้ายเข้า [Roadmap](GEM_OS_ROADMAP.md) พร้อม decision ใน [Decision Log](GEM_OS_DECISION_LOG.md) · ไม่เพิ่ม phase ใหม่ — ทุกรายการระบุ Brief phase ที่สังกัด
> ส่วน A = Proposed (มีข้อเสนอพร้อม รอตัดสิน) · ส่วน B = Future (ทิศทางที่รู้แล้ว ยังไม่ออกแบบ/ไม่ถึงเวลา)

## A. Proposed — รอ COO อนุมัติ

| ID | Feature | Phase | Decision | ทำไม/เงื่อนไข | ขนาด |
|---|---|---|---|---|---|
| P-09 | **QT → Project + โควตา ใน Capture** (D-046 แก้โดย D-050 ✅ — อยู่ใน Capture Release) | 1 | D-046 | reuse `getScopeItemsForBrand` + `createNotionProject` · ไม่สร้าง QT reader | +1.5–2 วัน |
| P-10 | **SOP → Task Suggestion ใน Capture** (D-047/D-049 ✅ อนุมัติ — อยู่ใน Capture Release) | 1 | D-047 | reuse Service Type → SOPs · คุณภาพขึ้นกับ SOP (ส่วนใหญ่ Draft) | +1.5 วัน |
| P-11 | **Company-Level SOP + Pitching ใน SOP Intelligence** (เลือก SOP ตามบริบท · งานก่อนขายไม่นับโควตา QT) — รีวิวเทคนิคใน [10](10_SOP_INTELLIGENCE_REVIEW.md) | 1 | D-068 (Accepted — design) | reuse 2 ฐาน SOP เดิม + Notion API เดิม · ไม่สร้าง DB/Workflow Engine · รอ COO ตอบ 5 ข้อ (§7) | ≈ 3–4 วัน (รวม P-10) |
| P-01 | Access Level + Module Access + Permission Matrix (U-1…U-5) | 1 | D-032 | ต้องมีก่อนเปิดโมดูลใหม่ให้หลายบทบาท | ≈ 2 วัน |
| P-03 | Cloudflare Queues สำหรับงาน PDF/เสียงยาว; Workers Paid เฉพาะเมื่อ CPU เกิน | 1 | D-035 | Queues ฟรีแล้ว; Paid ขึ้นกับผล POC P-2 | 0.5 วัน |
| P-05 | Manager triage Inbox (ปัจจุบัน COO คนเดียว) | 1 | ไปกับ D-032 / Q-U4 | ลดคอขวดที่ COO | ≈ 0.5 วัน |
| P-06 | **Production Hub** = Production Allocation DB (Task × Designer × Date, Planned/Actual Hr) + หน้าใหม่แทนชีทกราฟิกส่วนตัว 7 ไฟล์ เชื่อม Capacity Board ผ่าน Notion | 2 | D-008, D-042 (รอ Q-A1) | ข้อมูลเดียว, capacity เป็นชั่วโมงไม่ใช่จำนวนแถว ([06](06_GRAPHIC_PRODUCTION_REDESIGN.md)) · **Design Review v3.1 2026-12-21: [13](13_PRODUCTION_HUB_DESIGN_REVIEW.md) — Execution Layer แทนชีทกราฟิก (ไม่แทน Capacity Board) · รวม Status Matrix + IR-1…IR-10 + Read-only Audit · MVP PH-1…PH-13 ≈ 24 วัน (รวมเชื่อม Content Planner — D-094) · Future F-60…F-68 · อนุมัติผ่าน Checklist §23 (D-081…D-087, D-089…D-094)** | ออกแบบหลัง Q-A1 |
| P-07 | Content Performance: เปลี่ยน static Web Approval Code เป็น Task Hub session | 1 | — | ความเสี่ยงระดับกลาง (เหมือนที่ทำกับ Content Planner ใน PR #95) | ≈ 0.5 วัน |
| P-08 | ยืนยัน D-023 (rules ที่ต้นทาง, delivery ที่ engine) เป็นหลักของ notification | 1 | D-023 | ใช้เป็นกติกาเมื่อโมดูลอื่นเพิ่ม notification | — |

## B. Future — ทิศทางที่รู้แล้ว (ยังไม่อยู่ในแผน)

### Capture / Intake (ขยาย Intelligent Work Capture — ไม่ใช่ระบบใหม่, D-036)
| ID | Feature | Phase | หมายเหตุ |
|---|---|---|---|
| F-01 | **Routing หลาย database** จาก Intake Service เดิม (Content, Production Hub โดยตรง, GEM Brain/Personal Brain สำหรับความรู้ ไม่ใช่สถานะงาน) | 2–3 | D-038 · ปลายทาง Production Tasks DB เข้า MVP แล้ว (D-040) · Brain รอนิยาม Personal Brain + ที่เก็บ |
| F-02 | **Data Dictionary + Routing Rules** กลาง ใช้ร่วม Company AI + Personal AI | 1–3 | D-037 · เริ่มจากนิยาม field ของ Task Hub ที่มีอยู่ แล้วขยายตามโมดูล |
| F-03 | Word/Excel input | 2 | หลัง PDF เสถียร |
| F-04 | ไฟล์เสียงยาว/ประชุมเต็ม ผ่าน intake | 2 | ปัจจุบันใช้ Meeting Agent เดิม |
| F-05 | ประวัติ capture job ย้อนหลัง / แก้ซ้ำหลังยืนยัน | 1–2 | MVP มีหน้า review บนเว็บแล้ว (D-039) |
| F-06 | R2 เก็บ media ชั่วคราว (≤ 24 ชม.) | — | เฉพาะเมื่อ stream ตรงไม่พอ |

### Notification
| ID | Feature | Phase | หมายเหตุ |
|---|---|---|---|
| F-10 | Preferences: หมวด, quiet hours, เวลา briefing, รายละเอียดบน lock screen | 1–3 | Q-N4, Q-N5 |
| F-11 | Event เพิ่ม: reassigned, ack overdue, overdue, follow-up due, completed | 3 | ออกแบบไว้แล้วใน ADR-OS ต้นฉบับ |
| F-12 | Real-time push (Outbox) แทน polling | 4 | เฉพาะเมื่อดีเลย์ polling เป็นปัญหาจริง |
| F-13 | LINE เป็น delivery channel + Morning Briefing ทาง LINE | 3 | ระวังโควตา push ของ OA |
| F-14 | FCM fallback channel | — | เฉพาะเมื่อ POC Web Push บน iOS ไม่ผ่าน |
| F-15 | In-app notification center + displayed beacon | 3 | — |

### Platform / Identity
| ID | Feature | Phase | หมายเหตุ |
|---|---|---|---|
| F-20 | Custom domain ให้ Hub (แยก origin จาก github.io) | — | ย้ายภายหลังต้องลงทะเบียน push ใหม่ (R-6) |
| F-21 | แยก `gem-edge` เป็นหลาย Worker | — | เมื่อ boundary/ทีมโตจนจำเป็น (D-028 เปิดทางไว้) |
| F-22 | Admin panel / role builder / permission editor | 3–4 | MVP ใช้ Notion เป็นหน้า admin |
| F-23 | ย้าย GAS URL ออกจาก `index.html` สาธารณะ | 1–2 | ลดพื้นผิวการโจมตี |

### Visibility / Control / Optimization
| ID | Feature | Phase | หมายเหตุ |
|---|---|---|---|
| F-30 | Unified Work Visibility (งานทุกประเภทต่อคน/ทีม) | 3 | COO Priority 5 |
| F-30a | **PM Workspace** (ต่อยอด PM Task Status Board — **Approved Direction D-088**) · MVP: Overview/Action Required · Production View · Follow-up View (Task Hub API) · Delivery Calendar (วันส่งงาน) · Bulk Update ผ่านกติกาเจ้าของ (preview/confirm/partial/retry, ห้าม bulk approve/execution) · Shared Filters | 3 | อยู่ใต้ F-30 · กติกาสถานะ [14](14_STATUS_OWNERSHIP_MATRIX.md) · Production Hub ต้องรองรับ IR-1…IR-10 ([13](13_PRODUCTION_HUB_DESIGN_REVIEW.md) §20) · **ยังไม่ออกแบบ UI / ไม่ implement** · Design Review แยกภายหลัง |
| F-30b | PM Workspace — Future: Project 360, analytics, AI recommendation, auto allocation | 3–5 | หลัง F-30a · AI/auto ตาม D-010 (F-33) |
| F-30c | **ปิด Project ใน Notion** — เมื่องานทุกชิ้นใน Project เป็น Done ให้เตือน PM ว่า "งานครบแล้ว ปิด Project ไหม" แล้วกดปิดได้ในครั้งเดียว ไม่ปิดอัตโนมัติ เพราะ PM เป็นคนตัดสิน (อาจยังมีงานที่ยังไม่แตก หรือลูกค้าสั่งเพิ่ม) · ตอนนี้ระบบตั้ง Done ได้แค่ระดับงาน (D-082, PH-4) และ Project ที่ไม่ปิดยังโผล่ในรายการเลือก Project | 3 | COO 2026-12-24: ทำใน Phase 3 ตอนเปิดงาน PM Workspace · ถามก่อนแก้ schema Notion |
| F-30d | **บทบาท Production ตั้งเองได้ + แท็บ PM กรองตามโปรเจกต์** — (1) เพิ่มช่อง "บทบาท Production" (CD / PM-Traffic) ในหน้า `user-admin.html` ให้ COO ติ๊กเองแล้วมีผลทันที แทนการให้ Claude แก้ `prod_config` (`role.reviewer` / `role.traffic` / `line.reviewer`) ใน D1 · (2) ✅ ทำแล้วตาม D-123 (2027-01-02, รอ merge) — เดิม: แท็บ "รอ PM ยืนยัน" แสดงเฉพาะงานของโปรเจกต์ตัวเองเป็นค่าเริ่มต้น มีปุ่ม "ทั้งหมด" ให้ COO/Traffic ดูภาพรวม · ระหว่างนี้เพิ่ม/ลดคนโดยบอก Claude (ไม่ต้อง deploy) | 3 | COO 2026-12-25 · เริ่มเมื่อ PM ≥ 3 คน หรือเปลี่ยนคนเกินเดือนละครั้ง · pilot: COO = Traffic หลัก, ยู้ = สำรอง |
| F-31 | Traffic: คิวงานผลิต, urgent insertion (PM ตัดสิน — D-006) | 4 | COO Priority 6 · หลัง D-009 |
| F-32 | Executive dashboard | 3 | ใช้ข้อมูลจาก F-30 |
| F-33 | AI recommendation / auto-allocation | 5 | Deferred ตาม D-010 |
| F-40 | **Workflow Template เต็มรูป** — Task template ต่อ Service Type, ลำดับ/dependency, ตั้ง Due อัตโนมัติจาก Deadline, เรียนรู้จาก Project ที่ปิดแล้ว | 2 | หลัง D-047 ใช้จริง + SOP เป็น Active | ใหญ่ |
| F-41 | นำ QT จาก FlowAccount เข้า Scope Baseline อัตโนมัติ (ปัจจุบัน COO ทำเองผ่าน Claude connector) — ต้องใช้ FlowAccount API key แยก · ระบบ **เสนอ** ให้คนยืนยัน ไม่เขียนเอง | 2 | ทำเมื่อปริมาณ QT ทำให้การนำเข้ามือเป็นคอขวด | กลาง |
| F-42 | SOP ที่ยังไม่มี: **Client Onboarding** (+ แยก Marketplace Store Setup ถ้าใช้บ่อย) — COO/PM เขียนใน Service Type SOPs แล้ว AI ใช้ได้ทันทีไม่ต้องแก้โค้ด | — | COO | เล็ก (เนื้อหา) |
| F-43 | Relation **Scope Item ใน Tasks DB** — ให้ Task นับเข้าบรรทัด QT ที่ถูกต้องเมื่อ Project ผูกหลายบรรทัด (ตอนนี้ 4/119 Project, Deliverable ทั้งหมด) · เปลี่ยน schema ต้อง COO อนุมัติ | 2 | ทำเมื่อมี Retainer ผูกหลายบรรทัด หรือ PM ต้องการ progress ต่อบรรทัด | เล็ก–กลาง |
| F-50 | **Task Hub UX/UI Refinement V1 (UX-01…UX-05)** — Board 4 ตัวเลข, เมนู 3+เพิ่มเติม, แถวสะอาด, แผงตัวกรอง, หน้าต่างงาน Action-first (D-072) | — | Design Direction อนุมัติ · Mockup รอ Review · ไม่ Block Phase 1 · [12](12_TASK_HUB_UX_V1_REVIEW.md) |
