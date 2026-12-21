# 13 — Production Hub: Design Review & Impact Assessment (v3)

> **v3 · 2026-12-21** (+ Review Closure Matrix §1 — Resolved 1 · Partially 10 · Pending 3) · รวม **v2 (2026-12-20)** + **[14 Status Ownership Matrix](14_STATUS_OWNERSHIP_MATRIX.md)** + **IR-1…IR-10 (PM Workspace, D-088)** ให้เป็นเอกสารเดียวที่สอดคล้องกัน · ตอบประเด็น Capacity Logic, Brief Readiness, Data Integrity, Migration, Review Queue Feature Parity, LINE Notification และ Rollback (สถานะการปิดจริงดู §1) · มี Decision Approval Checklist (§23) และ Mockup (§24)
> **Supporting spec** ของ Phase 2 · Priority 4 (Roadmap §1) · **Proposed ทั้งเอกสาร** ยกเว้น D-079/D-080/D-088 (Accepted) · **ยังไม่มี implementation** (ไม่มีโค้ด ไม่แก้ Notion schema ไม่แตะระบบจริง ไม่เปลี่ยน Roadmap)
> กติกาความเป็นเจ้าของสถานะข้ามระบบ = [14](14_STATUS_OWNERSHIP_MATRIX.md) (ฉบับเดียว — เอกสารนี้อ้างอิง ไม่เขียนซ้ำ) · ข้อมูลตัวอย่างเป็นข้อมูลสมมติทั้งหมด · ไม่มี ID/อีเมล/ชื่อคน/ชื่อลูกค้าจริง

---

## 0. สรุปสำหรับผู้บริหาร

**ทิศทาง (คงเดิมจาก Consolidated Requirements):** Notion Production Tasks DB = SoT · Capacity Board = Planning (KEEP) · Production Hub = Execution Layer **แทนชีทกราฟิก ไม่แทน Capacity Board** · D1 ใน `gem-edge` = Execution Data Store · Review Queue = Creative Review & Approval (D-088)

**สิ่งที่ v3 เปลี่ยนจาก v2 (สำคัญ 6 ข้อ):**
1. **ลิงก์บรีฟอยู่ในชีทกราฟิกเท่านั้น — ไม่อยู่ใน Notion** [Confirmed] → ถ้าปิดชีทโดยไม่ย้าย ลิงก์บรีฟของงานเปิดหายทั้งหมด → เสนอฟิลด์ `Brief Link` + กติกา Brief Ready (§9)
2. **Capacity ปัจจุบันนับ "แถวในชีท" ไม่ใช่ "งาน"** และนับงานรอตรวจ/แก้ด้วย [Confirmed] → ย้ายมานับจาก Notion ตัวเลขจะไม่เท่าเดิม → **Shadow run เทียบคู่ 2 สัปดาห์ก่อนเปลี่ยน** เกณฑ์สีไม่เปลี่ยนจนกว่า COO อนุมัติ (§8)
3. **Review Queue มี 14 ความสามารถ** (LINE แจ้งกลุ่ม + ปุ่มอนุมัติใน LINE, สรุป 09:30/17:00, คำสั่ง `!status`/`!summary`, ตัวนับ/เรียง/สีตามอายุคิว ฯลฯ) → v3 ทำตาราง parity ครบ: **คง 11 · ปรับ 2 · เลิก 1** (§11)
4. **LINE ยังเป็นช่องที่ทีมใช้จริง แต่ Web Push ทีมเปิดแค่ 1 เครื่อง** → MVP **คง LINE กลุ่มสำหรับงานรอตรวจ + สรุปวัน** (ส่งจาก `gem-edge`) ควบคู่ Web Push · **ปุ่มอนุมัติย้ายมาใน Production Hub ที่ต้อง login** (ปิดช่องว่างเรื่องตรวจสิทธิ์ผู้กด) (§12)
5. **`Status` งานผลิตมีผู้เขียน ≥ 6 ทาง** (รวม Content Planner เขียนทับอัตโนมัติ) → **Production Lifecycle Service จุดเดียว** + Done = **PM ยืนยันส่งมอบ** (Approved ≠ Done) (§6, §7)
6. **Rollback แยก 3 ระดับ** (ต่อคน / ทั้งระบบ / ข้อมูล) มีเกณฑ์สั่งถอยที่วัดได้ + ซ้อมจริงก่อน Go-live (§19)

**ขนาด MVP (ประมาณการ):** ≈ **21 วันทำงาน** (v2 15.5 + IR 2 + v3 3.5) + pilot 2 สัปดาห์ + ทั้งทีม 1 สัปดาห์ · ไม่เพิ่ม Phase
**ต้องอนุมัติ:** 11 Decision + 3 schema + 6 คำถาม → **§23 Decision Approval Checklist** (ทำเครื่องหมายได้ทีละข้อ)

---

## 1. Review Closure Matrix — Independent Review (ChatGPT) 14 ประเด็น
> ตรวจ 2026-12-21 · เทียบ v3 + โค้ดใน `main` · แทนตารางประเมินตัวเองเดิมของ v3 (ที่ให้ ✅ ทั้ง 7 ข้อ — ประเมินสูงเกินจริง) · **Resolved 1 · Partially Resolved 10 · Pending 3**
> T-xx = Acceptance Criteria ที่มีแล้วใน §20 · **T-xx (ใหม่)** = ต้องเพิ่มตอนปิดช่องว่าง · ช่องว่างแบบ "แก้เอกสาร" ไม่ต้องอนุมัติ — จะปิดใน v3.1 · ช่องว่างแบบ "ต้องตัดสิน" ผูกกับ Checklist §23

| # | ประเด็น | สถานะ | อยู่ใน v3 | Acceptance Criteria | ช่องว่างที่เหลือ | ปิดด้วย |
|---|---|---|---|---|---|---|
| 1 | Capacity Logic ตรง Source Code เดิม | **Partially** | §8.1–§8.4 | T17, T26 | สูตรใหม่ยังไม่ระบุ 3 จุดที่โค้ดเดิมทำ: ① งานที่ **ไม่มีวันที่ ไม่ถูกนับ** (เดิมข้ามแถวไม่มีวัน/ชื่อ) ② นับเฉพาะ 7 คนในรายชื่อ (option ของ `Graphic Assignee`) ③ แยก "วันนี้" กับ "ช่วง −14…+7" บนการ์ด · ยังไม่มีชุดข้อมูลสมมติที่คำนวณผลเทียบกับ `getCapacityData_` จริง | แก้เอกสาร + **T28 (ใหม่)** golden test เทียบสองสูตรด้วยชุดข้อมูลเดียวกัน |
| 2 | แยก Planned Workload กับ Resource Availability | **Partially** | §7.3, §8.2, §17 | T12, T13 | แยกกันในข้อมูลแล้ว (Notion count vs D1 ต่อวัน) แต่ยังไม่ประกาศเป็นกติกา: **สี = Planned Workload เท่านั้น** · ลา/Unknown **ไม่เปลี่ยนสี** แต่แสดงแยก · ไม่มี AC ยืนยัน | แก้เอกสาร + **T29 (ใหม่)** คนลา/Unknown สีไม่เปลี่ยน |
| 3 | Brief Readiness และผู้รับผิดชอบ | **Partially** | §9, §15.1 | T6, T22 | "PM ของ Project" มาจาก `Owner` ของ Project (multi-select **อาจมีหลายคนหรือไม่มีเลย**) [Confirmed] → ยังไม่ระบุว่าใครรับ Blocker เมื่อมี 0 หรือ >1 คน · ยังไม่กำหนดว่าใครต้องทำให้บรีฟพร้อม **ก่อน assign** (PM) และใครตรวจ (Traffic) | **ต้องตัดสิน** (D-089) + T30 (ใหม่) Owner 0/หลายคน |
| 4 | Stale Cache · Concurrent Updates · Atomic Transition · Idempotency · Outbox Ordering | **Partially** | §6.2, §14 (DI-5, DI-7, DI-8), §15.2 | T1–T3, T9, T11, T13 | Atomic (D1 batch + PK), Idempotency (`request_id`), Concurrency ใน D1 (`version`) = มีแล้ว · **ยังขาด:** ① **Outbox ordering** — งานเดียวมีหลายรายการ (In progress → Stage → Done) retry แล้วอาจสลับลำดับ ② **แคชเก่าช่วง ≤ 2 นาที** — Graphic อาจ Start งานที่เพิ่งถูกย้ายคน ③ **Lifecycle Service ชนกับคนแก้ Notion มือ** — ยังไม่มี optimistic check | แก้เอกสาร: ลำดับต่องาน (seq + FIFO, รายการหลังรอรายการก่อน) · Start บนแคชเก่า > 2 นาที = ตรวจสด 1 ครั้ง · service เทียบ `last_edited_time` ก่อน PATCH + **T31–T33 (ใหม่)** |
| 5 | แยก Internal Approval ออกจาก Done + ตามประเภทงาน (ไม่ใช่ทุกงานผ่าน CD) | **Pending** | §7.1–§7.2 (Approved ≠ Done มีแล้ว) | T19 | v3 บังคับ **ทุกงาน** ผ่าน InReview → Approved → PM ส่งมอบ · ยังไม่มี **Review Policy ต่อ Work Type** (ต้องตรวจ / ตรวจเมื่อขอ / ไม่ต้องตรวจ) · งานไม่ต้องตรวจ: Submit = Approved ทันที → PM ส่งมอบ | **ต้องตัดสิน** (ปรับ D-082 + ตาราง Work Type) + T34 (ใหม่) |
| 6 | Migration งานหลายแถว หลายวัน และงานนอก Notion | **Partially** | §18.1–§18.2, §8.3 | — (มีแค่ exit criteria) | งานนอก Notion = มีกลุ่มในการจับคู่แล้ว · **ยังขาดกติกา consolidate**: หลายแถว → 1 งาน (คีย์จับคู่, `Scheduled Date` = แถวเปิดที่เร็วที่สุด, สถานะ = แถวล่าสุด, ลิงก์บรีฟ = แถวที่มีลิงก์) · งานหลายวัน (แผนรายวันในชีท) จะเหลือ `Scheduled Date` เดียว → ต้องยอมรับหรือเก็บช่วงวัน | **ต้องตัดสิน** (ยอมรับ 1 วันวางแผน/งานใน MVP) + T35 (ใหม่) dry-run consolidation |
| 7 | Rollback ครอบคลุม Capacity Board · Graphic Sheets · Review Queue · LINE | **Partially** | §19.1–§19.4 | T27 | มี 3 ระดับแล้ว · **ยังขาดรายองค์ประกอบ:** ① ปิด LINE จาก `gem-edge` ด้วย flag ก่อนเปิด Review Queue กลับ (กันแจ้งซ้ำ) ② export สถานะรีวิว (รอบ, รอรีวิว/มีปรับแก้) กลับคอลัมน์ของ Master ให้ Review Queue อ่านต่อได้ ③ Capacity Board สวิตช์แหล่งอ่านต่อคน (มีแล้ว) ต้องอยู่ใน AC | แก้เอกสาร: ตาราง rollback ต่อองค์ประกอบ + T27 ขยาย (ไม่มีแจ้งซ้ำ, Review Queue เห็นงานรอตรวจครบ) |
| 8 | Feature Parity ของ "GEM คิวงาน" | **Resolved** | §11 (RQ1–RQ14) | T24, T23 | เหลือคำถาม Q7 (ทีมใช้ `!status`/`!summary` จริงไหม) — ไม่กระทบ design | Checklist Q7 |
| 9 | คง LINE Notification จนกว่า Replacement ผ่าน UAT | **Partially** | §12.3, §18.1 ขั้น 4–6 | T23 | v3 ให้คน pilot ย้ายไป LINE ใหม่ทันที และ retire Review Queue ตอน cutover — **ยังไม่มี gate "ผ่าน UAT ก่อน"** · ข้อเสนอ: Review Queue LINE เดิมเดินต่อทุกคนจนกว่า T23 ผ่าน UAT + 10 วันทำการไม่มีแจ้งตก · ช่วงคู่ขนานส่ง LINE ใหม่เฉพาะ Reviewer (ไม่ส่งกลุ่ม) เพื่อกันซ้ำ | **ต้องตัดสิน** (D-090) |
| 10 | Status Ownership & Transition Matrix ครอบคลุมทุกระบบ | **Partially** | [14](14_STATUS_OWNERSHIP_MATRIX.md) §1–§4, §7 | T19, T20, T21 | ครอบคลุม 9 ระบบ · **ยังขาด:** Make.com (ข้อ 12) · ระบบเดิมช่วงเปลี่ยนผ่าน (ชีทกราฟิก, Review Queue เขียน Master/ชีทส่วนตัว) · Telegram/LINE bot ที่สร้าง/แก้งาน (ผ่าน Make) | แก้เอกสาร 14 + ผล Make audit |
| 11 | ผลกระทบของการหยุด Content Planner เขียน Status | **Pending** | 14 §5.4 (ระบุแค่ "เลิก W5") | T21 | **ยังไม่ได้วิเคราะห์ผลกระทบ** · งานที่ผูกกับ Content Planner มาจาก Calendar Import [Confirmed] → วันนี้ปิด Done อัตโนมัติเมื่อโพสต์ · ถ้าหยุดเฉย ๆ: งานค้าง In progress ↑ → **capacity สีเพี้ยน** · การ์ด PM Board รก · การแจ้งเตือนเลยกำหนด (Make) อาจยิงงานที่โพสต์แล้ว · งาน Draft จะไม่ถูกดีดกลับ (ดี) · ข้อเสนอ: **ไม่หยุด แต่เปลี่ยนเป็นเรียก Lifecycle Service** — Scheduled/Posted = ยืนยันส่งมอบ (ถ้า execution ไม่ค้างแก้) · Draft ไม่ย้อน Status | **ต้องตัดสิน** (ปรับ D-091) + T21 แก้ + T36 (ใหม่) |
| 12 | Make.com Scenario Audit | **Pending** | 14 §6 | — | มีแค่รายชื่อ scenario ที่มีโมดูล Notion · ยังไม่ได้เปิดดูว่าตัวไหนเขียน `Status`/`Graphic Assignee`/`Due Date` | งานอ่านอย่างเดียว ทำได้ทันทีหลัง COO อนุญาต (Checklist §23.4) |
| 13 | Permission · Audit Trail · Staging ก่อน Pilot | **Partially** | §16, §15.1 `prod_events`, §14 DI-10, §18.1 | T15, T16 | Permission/Audit มีแล้ว · **ยังขาด:** ① Q6/§22 เขียนว่า staging "ก่อน Go-live" — ต้องเป็น **ก่อน Pilot** ② ใครอ่าน audit ได้ + เก็บนานเท่าไร ③ การตั้ง Role Reviewer/Traffic ใน user-admin เป็น entry criteria ของ pilot | แก้เอกสาร + **ต้องตัดสิน** Q6 (ก่อน Pilot) · retention audit |
| 14 | Delivery Deadline แยกจาก Publishing Date | **Partially** | §7.6, 14 §7, F-68 | — | นิยามแยกแล้ว · แต่ข้อมูลจริงยังปนอยู่ (Calendar Import ใช้วันโพสต์เป็น `Due Date`) → กระทบ capacity window (ข้อ 1) และ exception เสี่ยงไม่ทัน · ยังไม่ได้สำรวจข้อมูล · ยังไม่มี AC | **ต้องตัดสิน**: ทำ F-68 ใน MVP หรือไม่ + สำรวจข้อมูล (อ่านอย่างเดียว) + T37 (ใหม่) |

**สรุปสิ่งที่ต้องทำต่อ (ยังไม่ implement):**
- **แก้เอกสาร (v3.1 ไม่ต้องอนุมัติ):** ข้อ 1, 2, 4, 7, 10, 13 (ส่วน audit/entry criteria) + เพิ่ม AC T28–T37
- **ต้องตัดสินใน Checklist §23:** ข้อ 3 (D-089), 5 (D-082), 6 (D-084/migration), 9 (D-090), 11 (D-091), 13 (Q6), 14 (F-68)
- **งานอ่านอย่างเดียวที่ขออนุญาต:** ข้อ 12 Make.com audit · ข้อ 14 สำรวจ Due Date ของงานจาก Calendar Import

## 2. ตรวจกับ Approved Decisions
| Decision | ผลต่อ Production Hub | สถานะ |
|---|---|---|
| D-001/D-004 Zero Invisible Work · ไม่บันทึกซ้ำ | ทุกงานอยู่ Notion · D1 อ้าง Task ID | ✅ |
| D-002/D-003/D-040 งานผลิตเข้า Production Tasks DB · Capture → รอ assign | Fast Capture ใช้เส้นทางเดียว | ✅ |
| D-005/D-006 PM คุมคิว/งานด่วน | Traffic = ? | ⚠ Q1 / D-086 |
| D-007 capacity ต่อคนรวมทุกบทบาท | Availability ต่อคน | ✅ |
| D-008 central DB + personal views | ตอบ Q-A1 ด้วย D-081 | ✅ |
| D-009/D-010 Visibility ก่อน · ไม่ใช้ AI จัดสรร | กฎ deterministic | ✅ |
| **D-018 D1 = ข้อมูลเทคนิคเท่านั้น** | D1 เก็บ execution | ❌ **supersede บางส่วน (D-081)** |
| D-021 identity = Task Hub session | ใช้ `auth/` ของ `gem-edge` | ✅ |
| D-023 rules ที่ต้นทาง (Proposed) | Lifecycle rules อยู่ที่ Capacity Board · execution rules อยู่ที่ Worker | ✅ (แนะนำอนุมัติพร้อมกัน) |
| D-028/D-029 Worker เดียว module แยก · polling + dedupe | module `production/` | ✅ |
| **D-060/D-061 ขอบเขต push** | event งานผลิต + LINE กลุ่ม | ⚠ D-087 + D-090 |
| D-070 Waiting On Client (Task Hub) | Blocker "รอลูกค้า" ใช้ความหมายเดียวกัน | ✅ |
| D-032/D-069 deny-by-default | `TOOLS` + `production` | ✅ |
| D-079/D-080 Graphic เป็นเจ้าของ execution · เลิกสร้างงานลงชีท | คงไว้ | ✅ |
| D-088 PM Workspace (Phase 3) | Production Hub ต้องรองรับ IR-1…IR-10 (ภาคผนวก A) | ✅ |

---

## 3. ขอบเขตระบบ (ตาม D-088) และสิ่งที่ไม่ทำ
| ระบบ | หน้าที่ | Production Hub เกี่ยวอย่างไร |
|---|---|---|
| Task Hub | ความรับผิดชอบรายบุคคล | ไม่แตะ · Blocker "รอลูกค้า" ใช้ความหมาย Waiting On Client |
| PM Workspace (Phase 3) | บริหารงาน/โปรเจกต์ | อ่าน Summary API (§15.3) · bulk ผ่าน Lifecycle Service |
| Capacity Board | วางแผน/จัดสรร/Priority/Capacity | **เจ้าของ allocation + lifecycle** · อ่านสถานะ execution |
| **Production Hub** | Execution ของกราฟิก | หน้าใหม่: My Production · รอตรวจ |
| Review Queue | Creative Review & Approval | **หน้าจอ "รอตรวจ" ใน Production Hub = Review Queue ฉบับใหม่** (§11) |
| Content Planner | เผยแพร่ | เลิกเขียน `Status` งานผลิต (W5) ตอน Go-live |
| Notion | SoT | +3 ฟิลด์ (ต้องอนุมัติ) |

**ไม่ทำใน MVP (ถอนจาก v1 แล้ว):** แทน Capacity Board · สูตร capacity ชั่วโมง · Notion +13 property · Dashboard ใหม่ · คะแนนวินัย · timesheet ระดับนาที · AI จัดสรร

---

## 4. Legacy Dependency Audit [Confirmed จากโค้ดใน `main`]
| # | สิ่งที่พึ่งชีทกราฟิก | ใช้ทำอะไร | ถ้าปิดชีทโดยไม่แก้ | v3 ทำ |
|---|---|---|---|---|
| L1 | Capacity Board `getCapacityData_` | อ่านแถว 7 ชีท → การ์ดคน + นับงานเปิด → สี | มุมมอง Capacity ว่าง | §8 |
| L2 | `handleAssign_` → `writeToPersonSheet_` | assign = `Graphic Assignee` + เขียนแถว (วันที่ = Due Date, ลิงก์บรีฟคอลัมน์ N) | ชีทหยุดได้งาน (ตั้งใจ) **+ ลิงก์บรีฟหาย** | flag ปิดเขียนชีท + `Brief Link` (§9) |
| L3 | relocate / unassign / edit / markDone / delete | แก้ Notion + แถวชีท (อ้าง rowIndex) · markDone หา Notion page **ด้วยชื่องาน + Job No.** | error / แก้ผิดงาน | อ้าง page id/Task ID อย่างเดียว (§14 DI-1/DI-2) |
| L4 | `SHEET_IDS` / `NAMES` ฮาร์ดโค้ด | รายชื่อคน | — | ทะเบียนตัวตน (§14 DI-6) |
| L5 | `getHeaders_` | debug | — | ลบตอน cleanup |
| L6 | ชีท Master (IMPORTRANGE) | รายงาน/ประวัติ 2024–2026 | รายงานหยุด | archive อ่านอย่างเดียว |
| L7 | Review Queue GAS | คิวรีวิว + LINE (14 ความสามารถ) | แจ้งรีวิวหาย | §11, §12 |
| L8 | คอลัมน์ `Check` | = Execution Status ปัจจุบัน | — | ย้ายไป D1 (§18.2) |
| L9 | `Hr` / `Actual` / `ช่วงเวลา` | ชั่วโมงรายแถว | — | `Estimated Hour` · ไม่ทำ timesheet |
| L10 | พิมพ์งานลงชีทตรง | สร้างงานนอก Notion | — | ห้าม (D-080) · Inventory เก็บตก |
| **L11** | **ลิงก์บรีฟ (คอลัมน์ N)** | **ที่เดียวที่เก็บลิงก์บรีฟของงาน** — Capacity Board รับลิงก์ตอนสร้างแต่ไม่เขียน Notion | **Graphic หาบรีฟไม่เจอ** | `Brief Link` ใน Notion + ย้ายลิงก์เดิม (§9, §18) |
| **L12** | Review Queue อ้างงานด้วย "เลขแถวของ Master" | ID งานในคิวรีวิว + ปุ่มใน LINE | ID เลื่อนเมื่อแถวเปลี่ยน | อ้าง Task ID (§11) |
| **L13** | หน่วยนับ capacity = แถว | ตัวเลข/สีบนการ์ด | ตัวเลขเปลี่ยนเมื่อนับจาก Notion | Shadow run (§8) |

ตรวจแล้ว **ไม่พึ่งชีทกราฟิก:** Task Hub, Meeting Agent, Content Planner, Graphic Brief Creator (มีชีท/Slide ของตัวเอง ไม่ผูกกับงานใน Notion), Social Media Assistant, PM Task Status Board

**ข้อสังเกตด้านความปลอดภัย (ระบบเดิม ไม่ใช่ส่วนที่เสนอ):** endpoint ของ Review Queue ที่รับเหตุการณ์จาก LINE ยังไม่ตรวจว่ามาจาก LINE จริง และปุ่มอนุมัติใน LINE ไม่ตรวจว่าผู้กดมีสิทธิ์ · มีตัวระบุกลุ่ม LINE อยู่ในโค้ดใน repo สาธารณะ → v3 ปิดด้วยการย้ายการอนุมัติเข้า Production Hub (ต้อง login) และย้ายตัวระบุไป Secret ตอน implement · **ระหว่างนี้แนะนำย้ายตัวระบุกลุ่มไป Script Properties** (งานเล็ก แยกจาก Production Hub — ต้องอนุมัติ + re-paste Review Queue)

---

## 5. Keep / Reuse / Refactor / Replace / Retire Matrix
| องค์ประกอบ | ตัดสิน | หมายเหตุ |
|---|---|---|
| Notion Production Tasks DB | **Keep** | + `Scheduled Date`, `Brief Link`, `Production Stage` (ต้องอนุมัติ schema ทั้ง 3) |
| Capacity Board: สร้างงาน/Project/Bot Inbox/Calendar Import, คิวรอ assign, Lead Projects, auth (S-0), activity log | **Keep** | Calendar Import แก้ความหมาย Due Date ภายหลัง (IR-8, §7.5) |
| Capacity Board: assign/relocate/unassign/edit/markDone/delete | **Refactor** | ตัดส่วนชีท · อ้าง page id · เขียน `Brief Link` |
| Capacity Board: `getCapacityData_` + การ์ดคน | **Refactor** | สูตรตาม §8 + badge execution + แถบ "ต้องจัดการ" |
| Capacity Board: **Production Lifecycle Service** (ใหม่ ภายใน) | **New (ใน GAS เดิม)** | จุดเดียวที่เปลี่ยน `Status` งานผลิต (§6.2) |
| Capacity Board: scoped key `edge-production` | **Reuse + ขยาย** | `prodQueue` (อ่าน) + `prodLifecycle` (เรียก service) — เปลี่ยนสิทธิ์ ต้องอนุมัติ |
| PM Task Status Board: `getTasksForStatusBoard_` | **Reuse** | |
| PM Task Status Board: `bulkUpdateStatus_` | **Refactor** | วนเรียก Lifecycle Service (IR-3) |
| Content Planner: sync สถานะโพสต์ → `Status` งานผลิต | **Retire (ตอน Go-live)** | อ่านอย่างเดียว (IR-3) |
| `gem-edge`: routing, auth, CORS, D1, cron, Web Push, dedupe/quiet hours | **Reuse** | + module `production/` + migration `0002` + ช่อง LINE push (§12) |
| `Access.js` `TOOLS` | **Reuse** | + `production` |
| Hub UI pattern + `ninaagent-ui-rules` + `hub-auth.js` | **Reuse** | หน้าใหม่ `production.html` (เพิ่มใน `site-files.txt` ตอน implement) |
| ชีทส่วนตัว 7 ไฟล์ | **Replace** | → Production Hub |
| ชีท Master | **Retire → Archive** | อ่านอย่างเดียว |
| Review Queue (หน้าจอ/บทบาท) | **Refactor → "รอตรวจ" ใน Production Hub** | ข้อมูลจาก D1 · parity §11 |
| Review Queue GAS + trigger 1 นาที + webhook LINE | **Retire (หลัง cutover)** | ความสามารถย้ายตาม §11/§12 |
| `getHeaders_` | **Retire** | |

---

## 6. Architecture & Data Ownership

```mermaid
flowchart LR
  subgraph Planning["Capacity Board (GAS, KEEP)"]
    CB["สร้างงาน · Assign · Priority · Scheduled Date · Brief Link<br/>มุมมอง Capacity"]
    LS["Production Lifecycle Service<br/>(ตัวเดียวที่เขียน Status งานผลิต)"]
  end
  NT[("Notion Production Tasks DB<br/>SoT")]
  subgraph Edge["gem-edge Worker (REUSE)"]
    API["production/ API · auth whoami"]
    CRON["cron: sync คิว · exception · outbox · reconcile"]
    D1[("D1: execution · review · availability · audit")]
  end
  PH["Production Hub<br/>My Production · รอตรวจ"]
  PMW["PM Board → PM Workspace (Phase 3)"]
  CP["Content Planner"]
  CB --> NT
  LS --> NT
  CRON -- "prodQueue" --> CB
  CRON -- "prodLifecycle (outbox)" --> LS
  PMW -- "bulk ผ่าน service" --> LS
  CP -. "อ่านอย่างเดียว" .-> NT
  CB -- "/prod/summary" --> API
  PMW -- "/prod/summary" --> API
  PH <--> API
  API <--> D1
  CRON <--> D1
  CRON --> PUSH["Web Push (เดิม)"]
  CRON --> LINE["LINE กลุ่ม (รอตรวจ · สรุปวัน)"]
```

**ทำไม D1:** execution เป็น event ถี่ (≈ 70–180 ครั้ง/วัน) ต้อง atomic (Single Active) และเร็วต่อคลิก · exception ต้อง query ข้ามคน/เวลา · Worker/auth/D1/cron/push มีอยู่แล้ว · **ไม่ซ้ำ Notion** (D1 ไม่เก็บชื่องาน/บรีฟ/วันส่ง/ผู้รับงานเป็น SoT)

### 6.1 Data Ownership (ฉบับเดียวกับ [14 §3](14_STATUS_OWNERSHIP_MATRIX.md))
| ข้อมูล | เจ้าของ | เก็บที่ | ผู้อ่าน |
|---|---|---|---|
| Task ID, ชื่องาน, Project, Brand, Work Type | PM / Capacity Board / Capture | Notion | ทุกระบบ |
| `Brief Link` (ใหม่) | PM ผ่าน Capacity Board | Notion | Production Hub |
| `Due Date` = **Delivery Deadline** | PM/Capacity Board | Notion | ทุกระบบ — execution ไม่แก้ |
| `Estimated Hour`, `Priority` | PM/Traffic | Notion | Capacity, Production Hub |
| `Graphic Assignee`, `Scheduled Date` (ใหม่) | Traffic ผ่าน Capacity Board | Notion | Production Hub |
| `Status` (Lifecycle) | **Production Lifecycle Service** | Notion | ทุกระบบ |
| `Production Stage` (ใหม่, mirror) | **sync จาก D1 เท่านั้น** | Notion | PM, Notion views, PM Workspace |
| Execution, sessions, submission | Graphic | D1 | Capacity Board, Reviewer, PM |
| Review decision, round, feedback | Reviewer | D1 | Graphic, PM |
| Blocker | Graphic เปิด · Owner/PM/Traffic ปิด | D1 | Capacity Board, PM |
| Availability, check-in/out, ลา | Graphic (ลา: Traffic แทนได้) | D1 | Capacity Board |
| Exception, audit, outbox | ระบบ | D1 | ตามสิทธิ์ |
| เวลางาน/วันหยุด/เกณฑ์ | COO/Admin | D1 `prod_config` | Worker |

### 6.2 Production Lifecycle Service (IR-3)
- อยู่ใน Capacity Board (ถือ Notion key + S-0 auth อยู่แล้ว ไม่มี key ที่ 2) · ทุกช่องทางเรียกจุดนี้: Production Hub (ผ่าน outbox), Capacity Board UI, PM Board bulk, Content Planner (ถ้าจำเป็น), Make.com (ถ้าพบว่าเขียน)
- ตรวจ transition ตาม §7.1 · บันทึก audit (ใคร/จากไหน/เหตุผล) · คืน error ชัดเจนเมื่อผิดกติกา
- **Performance:** ตรวจกติกาจากสถานะล่าสุดที่ service อ่านจาก Notion ในคำขอเดียวกัน (1 GET + 1 PATCH) · Graphic ไม่รอ service (ตอบจาก D1 ก่อน, outbox ตามหลัง) · bulk = preview จากข้อมูลที่โหลดแล้ว → ทำเป็นชุด รายงานความคืบหน้า + retry เฉพาะที่ล้ม (ผู้ใช้ไม่รอทีละงาน)

---

## 7. Status Model — 3 ชั้น + mirror

### 7.1 Task Lifecycle (Notion `Status` — ไม่เพิ่มค่า ไม่เปลี่ยนความหมาย)
| จาก → ไป | ผู้สั่ง | เงื่อนไข |
|---|---|---|
| (สร้าง) → Not started | Capacity Board / Meeting Agent / Fast Capture | เข้า Production Tasks DB เท่านั้น (D-080) |
| Not started → In progress | Production Hub (Start ครั้งแรก) | อัตโนมัติผ่าน outbox |
| In progress ↔ Pending | PM | ต้องมีเหตุผล · Pending = ความหมายเดิมของ PM (ไม่ใช่ Blocked) |
| In progress → Done | **PM ยืนยันส่งมอบ** | Execution = Approved หรือ PM override + เหตุผล (IR-1) |
| Not started → Done | PM | งานยกเลิก/ไม่ต้องผลิต + เหตุผล "ยกเลิก" (ไม่มีค่า Cancelled — ไม่เพิ่ม) · execution ปิด `closed_by_planning` |
| Done → In progress | PM / COO | เปิดงานใหม่ + เหตุผล |
| อื่น ๆ | — | ปฏิเสธ |

### 7.2 Execution Status (D1 — Graphic เป็นเจ้าของ, D-079)
```mermaid
stateDiagram-v2
  [*] --> Queued: Assign
  Queued --> Active: Start
  Active --> Paused: Pause / Start งานอื่น / End Day / 23:00
  Paused --> Active: Resume
  Queued --> Blocked: Blocked
  Active --> Blocked: Blocked
  Paused --> Blocked: Blocked
  Blocked --> Queued: ปิด Blocker (ยังไม่เคยเริ่ม)
  Blocked --> Paused: ปิด Blocker (เคยเริ่มแล้ว)
  Active --> InReview: Submit
  Paused --> InReview: Submit
  InReview --> Revision: ขอแก้ (Round+1)
  Revision --> Active: Start
  InReview --> Approved: อนุมัติ
  Approved --> Delivered: PM ยืนยันส่งมอบ (Status = Done)
  Approved --> Revision: PM/ลูกค้าขอแก้หลังอนุมัติ (Round+1)
  Delivered --> [*]
```
- **Approved ≠ Done:** Approved = ผ่านตรวจภายใน · Delivered = PM ส่งมอบแล้ว (Notion Done) → PM Workspace มีมุมมอง "อนุมัติแล้วรอส่งมอบ"
- Ready Queue = **มุมมอง** (Queued/Paused/Revision ที่ **Brief Ready** และไม่ Blocked เรียง Priority → Scheduled Date → Due Date)
- งานรอ render/export = Pause + เหตุผล "⏳ รอ render" (ไม่มีสถานะใหม่ ไม่นับว่าง)
- "เสี่ยงไม่ทัน" = ธง ไม่ใช่สถานะ · ไม่เปลี่ยน Deadline อัตโนมัติ

### 7.3 Resource Availability (D1 ต่อคนต่อวัน)
ยังไม่เริ่มวัน · กำลังทำ · ว่าง (แจ้งแล้ว) · **Unknown/Unconfirmed** (รวมกรณี sync ล้ม — ไม่โทษคน) · ติดทุกงาน · พัก/ลา/วันหยุด · ปิดวันแล้ว

### 7.4 Single Active, Multiple Open (D-083)
Active ≤ 1/คน บังคับด้วย PK · Start B ขณะ A Active = batch เดียว (A → Paused `switch`) · Resume ปุ่มเดียว · เริ่มงานนอกลำดับได้ + เหตุผลสั้น (ไม่บล็อก) · **ข้อยกเว้นลดแรงต้าน:** render = Pause + เหตุผล · ไม่ต้องกดอะไรเมื่อสลับหน้าจอ · ไม่มีนาฬิกาเดินบนหน้าจอ

### 7.5 `Production Stage` (mirror ใน Notion — IR-2)
select: Queued · Active · Paused · Blocked · In Review · Revision · Approved · Delivered — **sync เขียนอย่างเดียว** (คนแก้จะถูกทับรอบถัดไป, ระบุใน description ของฟิลด์) · ไม่มี Make.com/ระบบอื่นเขียน · ใช้ใน Notion views และรายงาน PM

### 7.6 ความหมายวันที่ (IR-8)
Delivery Deadline = `Due Date` · แผนทำงาน = `Scheduled Date` · วันเผยแพร่ = Content Planner · **Calendar Import ตั้ง `Due Date` จากวันโพสต์** [Confirmed] → ช่วง MVP: exception "เสี่ยงไม่ทัน" ของงานจาก Calendar Import ใช้ `Scheduled Date` ถ้ามี · แก้ Calendar Import ให้ `Due Date` = วันโพสต์ − lead time = รายการแยก ต้องสำรวจข้อมูลก่อน (อ่านอย่างเดียว)

---

## 8. Capacity Logic (Review #1, #2)

### 8.1 กติกาปัจจุบัน [Confirmed จาก `getCapacityData_`]
| องค์ประกอบ | ค่าในโค้ดปัจจุบัน |
|---|---|
| หน่วยนับ | **แถวในชีทของคนนั้น** (1 งานอาจมีหลายแถวถ้ากราฟิกแตกรายวันเอง) |
| แถวที่นับ | ช่อง Check ≠ Done และ ≠ Cancelled → **รวม Not Start / In progress / Sent to… / มีปรับแก้** |
| ช่วงวันที่ | วันที่ในแถว (= Due Date ตอน assign) **≥ วันนี้ − 14 วัน** · **ไม่มีเพดานอนาคต** (นับทั้งหมด) |
| การแสดงรายการ | −14 … +7 วัน แยก "วันนี้" / "ช่วงนี้" |
| สี | ≤ 3 เขียว · 4–8 เหลือง · > 8 แดง |

### 8.2 สูตรใหม่ (MVP) — ความหมายเดิม แหล่งข้อมูลใหม่
`open(คน)` = จำนวน **งาน** ใน Notion ที่ `Graphic Assignee` = คนนั้น · `Status` ≠ Done · `(Scheduled Date ถ้ามี มิฉะนั้น Due Date)` ≥ วันนี้ − 14 · **ไม่มีเพดานอนาคต** · นับทุก execution state (รวม InReview/Revision/Blocked — **เหมือนเดิม**) · สีใช้เกณฑ์เดิม
**ข้อมูลประกอบใหม่ (ไม่เข้าสูตร):** Active อะไร · รอตรวจ n · ติด n · พัก n · บรีฟไม่พร้อม n · สถานะคน · "จัดสรรใหม่ได้" = งาน InReview/Blocked ที่ยังถูกนับ → Traffic ตัดสินเอง

### 8.3 ทำไมตัวเลขจะไม่เท่าเดิม และจัดการอย่างไร
| สาเหตุความต่าง | ทิศทาง | จัดการ |
|---|---|---|
| ชีทนับแถว Notion นับงาน | ใหม่ ≤ เดิม | วัดใน Shadow run |
| งานที่พิมพ์ลงชีทตรง (ไม่มีใน Notion) | ใหม่ < เดิม | Inventory + backfill ก่อน (§18) |
| งานที่ Cancelled ในชีทแต่ใน Notion ยังไม่ Done | ใหม่ > เดิม | PM ปิดใน Inventory |
| วันที่ในชีทถูกแก้เองไม่ตรง Due Date | ต่างได้ทั้งสองทาง | ใช้ `Scheduled Date` |

### 8.4 Shadow run (ก่อนเปลี่ยนการ์ดจริง)
- ช่วงสร้าง + pilot: Capacity Board คำนวณ **ทั้งสองแบบ** ทุกครั้งที่โหลด · เก็บผลรายวันต่อคน (ตัวเลข + สี) ใน log · แสดงแบบใหม่เป็นตัวเลขเล็ก "(ใหม่: n)" ให้ Traffic เห็นอย่างเดียว
- **เกณฑ์ยอมรับ:** สีตรงกัน ≥ 90% ของ (คน × วัน) ใน 10 วันทำการ · ทุกความต่างอธิบายได้ด้วยตาราง §8.3 · ส่วนที่เหลือเป็น backlog ให้ PM แก้
- **การเปลี่ยนเกณฑ์สี** (เช่น ถ้าการนับเป็นงานทำให้ตัวเลขต่ำลงทั้งระบบ) = **ต้องอนุมัติแยก** ไม่ปรับเองระหว่าง implement
- Future (F-60): capacity เป็นชั่วโมง + หัก InReview/Blocked อัตโนมัติ

---

## 9. Brief Readiness (Review #3)

### 9.1 สภาพปัจจุบัน [Confirmed]
- Capacity Board ฟอร์มสร้างงานรับ "ลิงก์บรีฟ / ตัวอย่าง" แต่ **เขียนลงคอลัมน์ N ของชีทกราฟิกเท่านั้น ไม่เขียน Notion**
- Graphic Brief Creator เก็บบรีฟในชีท/Slide ของตัวเอง ไม่ผูกกับงานใน Notion
- ⇒ ตอนนี้ **ไม่มีข้อมูลในระบบใดบอกได้ว่างานไหนบรีฟพร้อม** และปิดชีท = ลิงก์หาย

### 9.2 ข้อเสนอ
| ส่วน | รายละเอียด |
|---|---|
| ฟิลด์ใหม่ | `Brief Link` (url) ใน Production Tasks DB — **schema ต้องอนุมัติ (D-089)** · Capacity Board เขียนตอนสร้าง/แก้/assign (ใช้ `normalizeBriefLink_` เดิม) |
| **Brief Ready** (คำนวณ ไม่เก็บเป็นฟิลด์) | ครบ 4 ข้อ: ① มี `Brief Link` ② มี `Due Date` ③ มี `Work Type` ④ มี `Project` และ **ไม่มี Blocker "บรีฟไม่ครบ" ที่เปิดอยู่** |
| ใน Production Hub | งานบรีฟไม่พร้อมแสดงในคิวแบบจาง "รอบรีฟ — ขาด: ลิงก์บรีฟ" · Start ได้ (ไม่บล็อก งานบางชิ้นไม่ต้องมีบรีฟ) แต่ไม่ถูกเสนอเป็น "งานถัดไป" |
| Graphic พบบรีฟไม่ครบหลังเปิดดู | กด **Blocked → "บรีฟไม่ครบ"** + ช่องสิ่งที่ขาด → Owner = PM ของ Project · push/LINE ถึง PM · Deadline ไม่เปลี่ยน |
| ใน Capacity Board | badge "บรีฟไม่พร้อม n" ต่อคน · Traffic เห็นก่อน assign · E8 (ตารางเต็มแต่ไม่มีงานพร้อมทำ) แสดงบนบอร์ด |
| Migration | คัดลอกลิงก์จากคอลัมน์ N ของงานเปิดทุกงานเข้า `Brief Link` (dry-run + PM ยืนยัน) (§18) |
| Future | Graphic Brief Creator ส่งลิงก์ Slide เข้า `Brief Link` อัตโนมัติ · checklist บรีฟต่อ Work Type |

---

## 10. End-to-end Workflow & Immediate Submission
```mermaid
sequenceDiagram
  participant PM
  participant CB as Capacity Board (Traffic)
  participant G as Graphic (Production Hub)
  participant W as gem-edge + D1
  participant RV as Reviewer
  PM->>CB: สร้างงาน (Due, Estimated, Priority, Brief Link)
  CB->>CB: Traffic assign + Scheduled Date
  W->>CB: sync คิว 2 นาที · แจ้ง "ได้งานใหม่"
  G->>W: เริ่มวัน → Start
  W->>CB: outbox → Lifecycle Service: In progress
  G->>W: Blocked "บรีฟไม่ครบ" → Owner = PM
  W-->>PM: แจ้ง · Capacity Board "จัดสรรใหม่ได้"
  PM->>W: ปิด Blocker → งานกลับคิว
  G->>W: Submit + ลิงก์งาน
  W-->>RV: แจ้ง Web Push + LINE กลุ่ม "รอตรวจ"
  W-->>G: เสนองานถัดไป / "ว่างรับงาน?"
  RV->>W: ขอแก้ (Round+1) หรือ อนุมัติ (ใน Production Hub)
  W-->>PM: "อนุมัติแล้ว รอส่งมอบ"
  PM->>CB: ยืนยันส่งมอบ → Lifecycle Service: Done
  G->>W: End Day
```
| ขั้น | ระบบทำ |
|---|---|
| Submit | D1 InReview · ตอบ "ส่งตรวจแล้ว" หลัง commit · แจ้ง Reviewer ทันที · Capacity Board แสดง "ส่งตรวจแล้ว — จัดสรรใหม่ได้" |
| Revision | Round+1 → คิวคนเดิม **บนสุดของ Priority เดียวกัน** · แจ้ง Graphic |
| Approved | แจ้ง PM "รอส่งมอบ" · `Production Stage` = Approved · **`Status` ยังไม่ Done** |
| ส่งมอบ | PM กดใน Capacity Board (MVP) / PM Workspace (Phase 3) → Lifecycle Service → Done · `Production Stage` = Delivered |

---

## 11. Review Queue Feature Parity (Review #8)
ความสามารถของ Review Queue เดิม [Confirmed จากโค้ด] → ที่อยู่ใหม่
| # | ความสามารถเดิม | ตัดสิน | ที่อยู่ใหม่ / เหตุผล |
|---|---|---|---|
| RQ1 | ตรวจจับงานส่งตรวจจากช่อง Check ทุก 1 นาที | **ปรับ** | ไม่ต้องสแกน — Submit ใน Production Hub สร้างคิวทันที |
| RQ2 | การ์ด LINE กลุ่ม "งานรอตรวจ" (ชิ้นงาน, คนทำ, รอบ, เวลาส่ง) | **คง** | ส่งจาก `gem-edge` (§12) ข้อมูลเท่าเดิม + ลิงก์เปิดหน้า "รอตรวจ" |
| RQ3 | ปุ่ม "อนุมัติ / มีปรับแก้" ใน LINE | **ปรับ** | ปุ่มเดียว **"เปิดตรวจ"** → Production Hub (ต้อง login + ตรวจสิทธิ์ Reviewer) · เหตุผล: ระบบเดิมไม่ตรวจว่าผู้กดมีสิทธิ์ และการขอแก้ต้องมี feedback |
| RQ4 | ตอบกลับผลตรวจพร้อมเวลาที่ใช้ตรวจ | **คง** | LINE กลุ่มได้ข้อความผล (อนุมัติ/ขอแก้ + เวลารอตรวจ) · Graphic ได้ push |
| RQ5 | นับรอบแก้ (Round) | **คง** | `prod_reviews.round` |
| RQ6 | กันกดซ้ำ ("งานไม่สามารถกดซ้ำ") | **คง** | `request_id` + `version` (§14) |
| RQ7 | sync สถานะกลับชีทส่วนตัว | **เลิก** | ไม่มีชีทแล้ว — D1 คือข้อมูลเดียว |
| RQ8 | หน้าเว็บคิว: แท็บ รอรีวิว / มีปรับแก้ / อนุมัติแล้ว | **คง** | แท็บ "รอตรวจ" ใน Production Hub · + แท็บ "อนุมัติแล้ว รอส่งมอบ" |
| RQ9 | ตัวนับ: รอ · มีปรับแก้ · อนุมัติวันนี้ · ค้างนาน · งานเก่าที่สุด | **คง** | แถบตัวเลขบนหน้า "รอตรวจ" |
| RQ10 | เรียง "งานเก่าก่อน / งานเร่งก่อน" + สีตามอายุคิว | **คง** | เรียงเดิม + สีอายุคิวเดิม (เกณฑ์ใน config) |
| RQ11 | สรุปงานรอตรวจลง LINE กลุ่ม 09:30 และ 17:00 (จ–ศ) | **คง** | cron `gem-edge` เวลาเดิม |
| RQ12 | คำสั่ง LINE `!status <รหัส>` | **คง (Phase ถัดไปใน MVP+1)** | ต้องมี webhook LINE ที่ตรวจลายเซ็น — ช่วงเปลี่ยนผ่านใช้หน้าเว็บ (ค้นด้วย Task ID) · **ต้องยืนยัน: ทีมใช้คำสั่งนี้จริงไหม** |
| RQ13 | คำสั่ง LINE `!summary` | **คง (MVP+1)** | เหมือน RQ12 · สรุป 09:30/17:00 ครอบคลุมกรณีส่วนใหญ่ |
| RQ14 | ช่องความเห็นบนหน้าเว็บ (โค้ดเดิมรับแต่ไม่บันทึก) | **ปรับ → ทำจริง** | ขอแก้ต้องมี feedback (บันทึกใน `prod_reviews.feedback`) |
**ห้าม bulk approve** (D-088) · Reviewer เห็นเฉพาะงานที่ตนมีสิทธิ์ · ผลการตรวจทุกครั้งเข้า audit

---

## 12. Notification — Web Push + LINE (Review #9)

### 12.1 สภาพจริง
- ทีมรับแจ้งรีวิวและสรุปวันทาง **LINE กลุ่ม** (จาก Review Queue) — ใช้ทุกวัน
- Web Push (D-060/D-078) **มีผู้เปิดรับ 1 เครื่อง** (Status §10.1) → ยังพึ่งเป็นช่องเดียวไม่ได้
- LINE OA มีโควตาจำกัด (มี scenario ตรวจโควตาอยู่แล้ว) → **ห้ามเพิ่มปริมาณเกินเดิมโดยไม่อนุมัติ**

### 12.2 ช่องทางต่อเหตุการณ์ (MVP)
| เหตุการณ์ | Web Push (รายคน) | LINE กลุ่ม | หมายเหตุ |
|---|:-:|:-:|---|
| ได้งานใหม่ (assign) | ✅ Graphic | — | push เดิม (D-060) |
| งานรอตรวจ (Submit) | ✅ Reviewer | ✅ | แทน RQ2 · ปริมาณเท่าเดิม |
| ผลตรวจ (อนุมัติ/ขอแก้) | ✅ Graphic | ✅ | แทน RQ4 |
| Blocked (มี Owner) | ✅ Owner | — | ใหม่ |
| อนุมัติแล้ว รอส่งมอบ | ✅ PM | — | ใหม่ (IR-1) |
| Exception E1–E7 | ✅ ตามตาราง §13 | — | ไม่ประจานในกลุ่ม |
| สรุปรอตรวจ 09:30 / 17:00 | — | ✅ | แทน RQ11 |
| สรุปเช้า (เดิม) + 1 บรรทัด exception | ✅ COO/CEO/Traffic | — | ขยาย D-060 |
| Sync ล้ม (E9) | อีเมล watchdog เดิม (Admin) | — | |

### 12.3 การส่ง LINE จาก `gem-edge`
- ใช้ LINE OA เดิม · token เก็บเป็น **Cloudflare Secret** · ตัวระบุกลุ่มเก็บเป็น Secret (ไม่อยู่ใน repo)
- ส่งผ่าน outbox (`kind=line`) → retry + dedupe ต่อเหตุการณ์ · quiet hours ไม่ใช้กับข้อความกลุ่มในเวลางาน
- ปริมาณ ≈ เท่าระบบเดิม (1 ข้อความต่อการส่งตรวจ + 1 ต่อผลตรวจ + 2 สรุป/วัน) — **ไม่เพิ่มโควตา**
- นี่คือการดึง **ส่วนเล็กของ F-13** (LINE เป็น delivery channel) มาใช้เพื่อ parity → **ต้องอนุมัติ D-090**
- ช่วง pilot: LINE ของ Review Queue เดิมยังทำงานกับคนที่ยังใช้ชีท · คน pilot ส่งจาก `gem-edge` → ไม่ซ้ำเพราะแหล่งต่างกัน (ชีท vs D1)

---

## 13. Exception Detection (cron `gem-edge` ทุก 10 นาทีในเวลางาน)
| # | กรณี | เกณฑ์เริ่มต้น (config) | แจ้ง → Escalate | Pilot สัปดาห์ 1 (สังเกตการณ์) |
|---|---|---|---|---|
| E1 | ไม่ check-in | เริ่มงาน + 30 นาที | Graphic → +30 นาที Traffic | Graphic เท่านั้น |
| E2 | check-in แล้วไม่มี Active ไม่แจ้งว่าง | 45 นาที | Graphic → +30 นาที Traffic | Graphic เท่านั้น |
| E3 | ว่าง/ส่งตรวจแล้ว ไม่มีงานถัดไป | 30 นาที | **Traffic** → +60 นาที COO | เต็ม |
| E4 | Active เกินแผน | > Estimated × 1.5 หรือ > 3 ชม. (หักพัก) | Graphic "ยังทำอยู่ไหม / เสี่ยงไม่ทัน?" | Graphic เท่านั้น |
| E5 | Blocker ไม่มีเจ้าของ / ค้าง | ทันที / > 4 ชม.งาน | Owner → +4 ชม. COO | เต็ม |
| E6 | รอตรวจนาน | > 4 ชม.งาน | Reviewer → +4 ชม. COO | เต็ม |
| E7 | ไม่ปิดวัน | เลิกงาน + 30 นาที · 23:00 ระบบพัก + Unconfirmed | Graphic → สรุปเช้า Traffic | เต็ม |
| E8 | ตารางเต็มแต่ไม่มีงานพร้อมทำ (รวมบรีฟไม่พร้อม) | งานเปิด ≥ 4 พร้อมทำ = 0 | แสดงบนบอร์ด ไม่ push | — |
| E9 | sync ล้ม / reconciliation พบความต่าง | outbox > 30 นาที · คิวเก่า > 15 นาที | Admin | เต็ม |
**กัน false alert:** ไม่ประเมินช่วงพัก/ลา/วันหยุด/นอกเวลา · คิวเก่า > 15 นาที → ระงับกฎที่พึ่งคิว แสดง Unknown · แจ้งซ้ำไม่เกิน 1 ครั้งต่อขั้น · ทบทวนเกณฑ์ทุกศุกร์ช่วง pilot · ไม่มีคะแนน/อันดับคน

---

## 14. Data Integrity (Review #4)

### 14.1 ทะเบียนความเสี่ยง (จากโค้ดจริง)
| # | ความเสี่ยง | ที่มา [Confirmed] | v3 ป้องกัน |
|---|---|---|---|
| DI-1 | หางานใน Notion ด้วย **ชื่องาน + Job No.** → แก้ผิดงานเมื่อชื่อซ้ำ | `handleMarkDone_` → `findNotionPageId_` | อ้าง Notion page id / Task ID เท่านั้น · ไม่มีการค้นด้วยชื่อในเส้นทางเขียน |
| DI-2 | อ้างแถวชีทด้วย rowIndex / เลขแถว Master | relocate/edit/delete · Review Queue | ไม่มี rowIndex ในระบบใหม่ · D1 อ้าง Task ID |
| DI-3 | `Status` มีผู้เขียน ≥ 6 ทาง ไม่ตรวจ transition | [14 §2](14_STATUS_OWNERSHIP_MATRIX.md) | Lifecycle Service จุดเดียว (§6.2) · ปิด W5 · ตรวจ Make.com ทีละตัว |
| DI-4 | ลิงก์บรีฟอยู่ในชีทเท่านั้น | `writeToPersonSheet_` | `Brief Link` + ย้ายข้อมูล (§9) |
| DI-5 | กดซ้ำ / สองแท็บ / เน็ตหลุดแล้วส่งซ้ำ | — | `request_id` UNIQUE · `version` ต่องาน · PK `prod_active` |
| DI-6 | ตัวตนคนไม่ตรงกัน: ชื่อใน `Graphic Assignee` (select) ≠ ชื่อชีท ≠ บัญชี login | `NAMES` ฮาร์ดโค้ด | ตาราง `prod_member_map` (assignee option ↔ member id ของ Task Hub) ตั้งใน Inventory · งานที่ assignee ไม่อยู่ในตาราง → E9 ไม่ถูกเงียบ |
| DI-7 | Notion ถูกแก้มือ (ย้ายคน, ลบ, Done) ขณะงาน Active | Notion เปิดให้แก้ | sync ทุก 2 นาที: ย้ายคน → ปิด session `reassigned` + แจ้งสองคน · ลบ/Done → `closed_by_planning` |
| DI-8 | D1 กับ Notion ต่างกันเงียบ ๆ | — | **Reconciliation รายวัน 07:30**: งานเปิดใน Notion ↔ `prod_execution` (ขาด/เกิน/สถานะขัด เช่น Notion Done แต่ D1 Active) → รายการใน "ต้องจัดการ" ของ Admin + สรุปเช้า |
| DI-9 | `Production Stage` ถูกแก้มือ / ล้าหลัง | — | sync เขียนทับ · reconciliation ตรวจ · outbox ล้ม → E9 |
| DI-10 | ข้อมูล D1 หาย/เสีย | D1 เป็นที่เก็บธุรกิจครั้งแรก | D1 Time Travel (ย้อนได้ 30 วัน) + export รายเดือนเป็นไฟล์ส่วนตัว (ไม่ commit) + **staging แยก (Q6)** · migration ทดสอบบน staging ก่อน |

### 14.2 กติกาเขียนข้อมูล
1 ฟิลด์ = 1 เจ้าของ ([14 §4](14_STATUS_OWNERSHIP_MATRIX.md)) · ตอบ "บันทึกแล้ว" หลัง D1 commit เท่านั้น · แยกข้อความ "บันทึกแล้ว" กับ "ซิงก์กับแผนงานแล้ว" · outbox idempotent ด้วย event id · ทุก override มีเหตุผล + audit · bulk = วนเรียก service เดียวกับทีละงาน

---

## 15. D1 Data Model · Integration · API

### 15.1 ตาราง (migration `0002_production.sql` — ไม่แตะตารางเดิม)
| ตาราง | หลัก | หมายเหตุ |
|---|---|---|
| `prod_task_cache` | `task_id` PK, `notion_page_id`, `assignee_key`, `priority`, `due_date`, `scheduled_date`, `estimated_hr`, `brief_link_present`, `work_type`, `project_key`, `brand_key`, `pm_key`, `lifecycle_status`, `title_cache`, `synced_at` | แคช ไม่ใช่ SoT · ใช้ filter ร่วม (IR-9) |
| `prod_execution` | `task_id` PK, `member_id`, `state`, `version`, `first_started_at`, `last_submitted_at`, `review_round`, `updated_at` | |
| `prod_active` | `member_id` PK, `task_id`, `session_id`, `since` | Single Active |
| `prod_sessions` | `id`, `task_id`, `member_id`, `started_at`, `ended_at`, `end_reason` | ไม่ซ้อน |
| `prod_events` | `id`, `request_id` UNIQUE, `task_id`, `actor_id`, `type`, `from_state`, `to_state`, `reason`, `payload_json`, `at` | audit append-only |
| `prod_blockers` | `id`, `task_id`, `reason_code` (รวม `brief_incomplete`, `waiting_client`), `owner_member_id`, `note`, เปิด/ปิด | `waiting_client` = ความหมาย Waiting On Client (IR-7) |
| `prod_reviews` | `id`, `task_id`, `round`, `reviewer_id`, `deliverable_url`, `submitted_at`, `decision`, `feedback`, `decided_at` | |
| `prod_member_day` | (`member_id`,`day`) PK, check-in/out, availability, ลา, unconfirmed | |
| `prod_member_map` | `assignee_option` PK, `member_id`, `active` | ใหม่ v3 (DI-6) |
| `prod_exceptions` | UNIQUE(`rule`,`subject_key`,`day`) | dedupe |
| `prod_outbox` | `id`, `kind` (lifecycle/stage/notify/line), `task_id`, `payload_json`, `attempts`, `next_at`, `done_at`, `error` | |
| `prod_reconcile` | `run_at`, `kind`, `task_id`, `detail`, `resolved_at` | ใหม่ v3 (DI-8) |
| `prod_config` | `key`, `value` | เวลางาน, วันหยุด, เกณฑ์, สีอายุคิว |
**ไม่เก็บ:** ชื่องานถาวร · บรีฟ · ไฟล์ · ข้อมูลลูกค้า · อีเมล · session token

### 15.2 Integration
| เส้นทาง | วิธี |
|---|---|
| Notion → D1 | cron 2 นาทีเรียก `prodQueue` (scoped key) → upsert แคช · ปุ่มรีเฟรชดึงสด |
| Graphic → D1 | `POST /prod/transition` · whoami · ตรวจเจ้าของงาน · D1 batch · version |
| D1 → Notion | outbox → `prodLifecycle` (Lifecycle Service) + อัปเดต `Production Stage` · retry · > 30 นาที → E9 |
| Capacity Board / PM Workspace อ่าน | `GET /prod/summary` (scoped key) · cache 60 วินาที · Worker ล่ม → แสดง Unknown บอร์ดยังใช้ได้ |
| Fast Capture | → Capacity Board `createTask` (ไม่มี assignee) + ธง "ขอรับเอง" |
| แจ้งเตือน | `events` เดิม (Web Push) + outbox `line` (§12) |

### 15.3 API
`GET /prod/me` · `POST /prod/transition` (start/pause/resume/block/submit/available/checkin/checkout) · `POST /prod/review` · `GET /prod/reviews` (แท็บ/ตัวนับ/เรียง — RQ8–RQ10) · `POST /prod/blocker/resolve` · `POST /prod/override` · `POST /prod/capture` · `GET /prod/summary?brand&project&pm&assignee&from&to` (IR-4: + รายการ "ต้องจัดการ": Blocked, Revision, รอตรวจ, เสี่ยงไม่ทัน, อนุมัติรอส่งมอบ, บรีฟไม่พร้อม) · `GET /prod/sync-health` (IR-5: outbox ล้ม + reconciliation ค้าง)

### 15.4 Performance Requirements
| จุด | เป้าหมาย |
|---|---|
| ปุ่มของ Graphic (`/prod/transition`) | p90 ≤ 1 วินาที (POC-PH1) · UI ตอบจาก D1 ไม่รอ Notion |
| เปิด My Production | ≤ 2 วินาที จากแคช |
| Notion อัปเดตหลังกดปุ่ม | ≤ 3 นาที (รอบ outbox) |
| Bulk 50 งาน | preview ทันที · ทำเบื้องหลังเป็นชุด แสดงความคืบหน้า · ไม่ช้ากว่าระบบเดิมเกิน 20% |

---

## 16. Permissions
| การกระทำ | Graphic | Traffic | PM | Reviewer | COO/CEO |
|---|:-:|:-:|:-:|:-:|:-:|
| Execution (งานตัวเอง) | ✅ | — | — | — | — |
| Fast Capture | ✅ | ✅ | ✅ | — | ✅ |
| Assign / Priority / Scheduled (Capacity Board) | — | ✅ | ◐ งานด่วน Project ตัวเอง | — | ✅ |
| ปิด Blocker | — | ✅ | ✅ | — | ✅ |
| อนุมัติ / ขอแก้ (ไม่มี bulk) | — | — | — | ✅ | ✅ |
| ยืนยันส่งมอบ (Done) | — | — | ✅ | — | ✅ |
| Override execution | — | ✅ + เหตุผล | ✅ + เหตุผล | — | ✅ + เหตุผล |
| ดูสถานะทีม | ◐ ใครว่าง | ✅ | ✅ | ✅ | ✅ |
Override = event `override` · Capacity Board แสดง "แก้แทน n ครั้ง/สัปดาห์" (ตัวชี้วัดว่า D-079 ใช้ได้จริง)

---

## 17. Operational Visibility — ใช้จอเดิม
| คำถาม | ตอบที่ไหน |
|---|---|
| ใครทำอะไร · พัก · ติด · ว่าง · ไม่ยืนยัน · จัดสรรใหม่ได้ · บรีฟไม่พร้อม | Capacity Board (การ์ดเดิม + badge) |
| ใครต้องแก้ exception | Capacity Board "ต้องจัดการ" + แจ้งรายคน |
| รอตรวจ / ค้างนาน / อนุมัติรอส่งมอบ | Production Hub "รอตรวจ" + LINE กลุ่ม |
| งานของฉันวันนี้ | Production Hub My Production |
| ภาพรวมผู้บริหาร | สรุปเช้า Web Push + F-32 (Phase 3) |
| ภาพรวมของ PM ทุกประเภทงาน | PM Workspace (Phase 3, D-088) ผ่าน `/prod/summary` |

---

## 18. Migration (Review #6)

### 18.1 ขั้นตอน
| ขั้น | ทำอะไร | เข้าได้เมื่อ | ออกได้เมื่อ |
|---|---|---|---|
| 0 อนุมัติ | §23 ครบ · staging พร้อม | — | COO อนุมัติ |
| 1 Inventory (อ่านอย่างเดียว) | อ่านแถวที่ยังไม่ Done/Cancelled ใน 7 ชีท → จับคู่ Notion (Job No. + ชื่อ + assignee — **ใช้จับคู่เพื่อรายงานเท่านั้น**) → 4 กลุ่ม: ตรงกัน · มีในชีทไม่มีใน Notion · มีใน Notion ไม่มีในชีท · ชีท Cancelled แต่ Notion ยังเปิด · นับแถวต่องาน (วัดผล §8.3) · รายงานเป็นตัวเลข ไม่ commit ข้อมูลจริง | ขั้น 0 | PM ยืนยันทุกรายการในกลุ่ม 2–4 |
| 2 Backfill (dry-run → จริง) | สร้างงานที่ขาดใน Notion · ปิดงานที่ยกเลิก · ตั้ง `Graphic Assignee`/`Scheduled Date`/`Brief Link` · สร้าง `prod_member_map` · seed `prod_execution` (§18.2) | ขั้น 1 | จำนวนงานเปิดต่อคน: ชีท (หลังหักแถวซ้ำ) = Notion · ลิงก์บรีฟย้ายครบ 100% ของงานที่มีลิงก์ |
| 3 Build | module + migration (staging ก่อน) · Capacity Board refactor (`SHEET_WRITE_ENABLED=true`) · Production Hub UI · shadow capacity · tests | อนุมัติ | §20 ผ่าน + COO ดู Mockup |
| 4 Pilot 2 สัปดาห์ | Graphic 2 คน + Reviewer ใช้ Production Hub อย่างเดียว · ชีทของ 2 คนล็อกอ่านอย่างเดียว · สัปดาห์ 1 = โหมดสังเกตการณ์ (§13) · shadow run วัดทุกวัน | Build ผ่าน · ซ้อม rollback แล้ว | ตัวชี้วัด §18.5 ผ่าน |
| 5 ทั้งทีม 1 สัปดาห์ | ทุกคน · `SHEET_WRITE_ENABLED=false` · ห้ามสร้างงานลงชีท (D-080) · LINE ส่งจาก `gem-edge` ทั้งหมด | Go จาก pilot | ตัวชี้วัด §18.5 กับทั้งทีม |
| 6 Cutover (≤ 3 สัปดาห์จากเริ่ม pilot) | 7 ชีท + Master → อ่านอย่างเดียว · ปิด trigger + webhook Review Queue · ซ่อนเมนู "GEM คิวงาน" · Content Planner หยุดเขียน `Status` · ประกาศ SOP | ขั้น 5 ผ่าน | COO ยืนยัน |

### 18.2 แปลงค่า Check → Execution (seed)
| Check ในชีท | Execution | `Production Stage` | หมายเหตุ |
|---|---|---|---|
| (ว่าง) / Not Start | Queued | Queued | |
| In progress | Paused | Paused | ให้ Graphic กด Resume เอง (ไม่สมมติว่ากำลังทำ) |
| Sent to … (ส่งตรวจ) | InReview | In Review | สร้าง `prod_reviews` round จากคอลัมน์รอบของ Master ถ้ามี |
| มีปรับแก้ | Revision | Revision | |
| Done | ไม่ seed | — | ประวัติอยู่ใน Master archive |
| Cancelled | ไม่ seed | — | PM ปิดใน Notion ในขั้น 1 |
| ค่าอื่น | ไม่ seed → รายการให้ PM ตัดสิน | — | ไม่เดา |

### 18.3 ประวัติ
ไม่ย้ายประวัติ 2024–2026 · Master archive อ่านอย่างเดียว (benchmark) · D1 เริ่มนับจากวัน pilot

### 18.4 การสื่อสาร & SOP
สารหลัก: **"เลิกกรอกชีท — กดปุ่มเดียวเมื่อเริ่ม/ติด/ส่งตรวจ"** ไม่ใช่ระบบลงเวลา · กติกา 9 ข้อใน 1 หน้า (Start/Pause อัตโนมัติ, Blocked ต้องมีเหตุผล, ส่งตรวจทันที, ว่างให้กดว่าง, ปิดวัน ฯลฯ) · สาธิต 30 นาที + ช่วยข้างโต๊ะวันแรก · ไม่มีคะแนน/อันดับใน MVP · รับ feedback ทุกศุกร์ช่วง pilot

### 18.5 ตัวชี้วัด pilot & Go/No-go
| ตัวชี้วัด | เกณฑ์ Go |
|---|---|
| งานของคน pilot ที่เริ่ม/ส่งตรวจผ่าน Production Hub | ≥ 90% |
| PM/Traffic แก้สถานะแทน (override) | ≤ 2 ครั้ง/คน/สัปดาห์ และลดลงในสัปดาห์ 2 |
| เวลารอตรวจ (มัธยฐาน) | ไม่แย่กว่าระบบเดิม (วัดจาก Master ช่วงเดียวกันก่อน pilot) |
| Shadow capacity: สีตรงกัน | ≥ 90% ของ คน×วัน (§8.4) |
| Sync/reconciliation ค้างไม่ได้แก้ > 1 วันทำการ | 0 |
**No-go = ข้อใดไม่ผ่าน** → แก้แล้ววัดใหม่ 1 สัปดาห์ หรือ rollback ระดับคน (§19)

---

## 19. Cutover & Rollback (Review #7)

### 19.1 ระดับการถอย
| ระดับ | ใช้เมื่อ | ขั้นตอน | เวลาเป้าหมาย |
|---|---|---|---|
| **R-A ต่อคน** (ช่วง pilot/ทั้งทีม) | คนใดคนหนึ่งทำงานไม่ได้ | export งานเปิด+สถานะของคนนั้นจาก D1 ลงชีท (สคริปต์) → ปลดล็อกชีทคนนั้น → Capacity Board อ่านชีทสำหรับคนนั้น (สวิตช์ต่อคน) → LINE ของคนนั้นกลับใช้ Review Queue เดิม | ≤ 30 นาที |
| **R-B ทั้งระบบ** | เกณฑ์ §19.2 | `SHEET_WRITE_ENABLED=true` · ปลดล็อกทุกชีท · export จาก D1 ลงชีท · เปิด trigger Review Queue + เมนู · Content Planner sync กลับ (ถ้าปิดไปแล้ว) · ประกาศทีม | ≤ 2 ชม. |
| **R-C ข้อมูล** | D1 เสีย/migration ผิด | D1 Time Travel ย้อนไปจุดก่อนเหตุ · replay outbox ที่ยังไม่ส่ง · reconciliation เต็มรอบ | ≤ 4 ชม. |

### 19.2 เกณฑ์สั่งถอยทั้งระบบ (COO/Admin ตัดสิน)
Production Hub ใช้งานไม่ได้ > 2 ชม.ทำงานติดกัน · หรือ sync ล้ม > 4 ชม. · หรือ reconciliation พบงานหาย/สถานะผิดที่กระทบการส่งมอบลูกค้า ≥ 1 งาน · หรือ No-go pilot 2 รอบติด

### 19.3 สิ่งที่ถอยไม่ได้ / ไม่ต้องถอย
Notion `Status` ที่เปลี่ยนแล้ว (ถูกต้องตามความหมายเดิม) · ฟิลด์ใหม่ใน Notion (ปล่อยไว้ ไม่กระทบระบบเดิม) · ประวัติใน D1 (เก็บไว้ ไม่ลบ) · Notion ไม่ถูกลบข้อมูลใดในทุกขั้น

### 19.4 ซ้อม
ซ้อม R-A กับข้อมูลสมมติบน staging ก่อน pilot · ซ้อม R-B แบบ dry-run (ไม่ประกาศทีม) ก่อนขั้น 5 · บันทึกเวลาจริงเทียบเป้า

---

## 20. Acceptance Criteria & Tests
| # | Scenario | ผลที่ต้องได้ |
|---|---|---|
| T1–T3 | Switch / สองแท็บ / `request_id` ซ้ำ | Active เดียว · ไม่ซ้อน · ไม่มี event ซ้ำ |
| T4 | Submit ก่อน Scheduled | InReview · Web Push + LINE · "จัดสรรใหม่ได้" |
| T5–T7 | Blocked ไม่มีเหตุผล / "บรีฟไม่ครบ" / ปิด Blocker | ปฏิเสธ · Owner = PM · Deadline ไม่เปลี่ยน · กลับสถานะถูก |
| T8 | ขอแก้ไม่ใส่ feedback | ปฏิเสธ · มี feedback = Round+1 บนสุดของ Priority |
| T9–T10 | Notion/Capacity Board ล่ม · Worker ล่ม | "บันทึกแล้ว · กำลังซิงก์" · retry สำเร็จ · บอร์ดแสดง Unknown |
| T11 | ย้าย assignee ขณะ Active | `reassigned` · แจ้งสองคน |
| T12–T14 | Exception ตามเวลา/ช่วงยกเว้น/คิวเก่า/ไม่ปิดวัน | ยิงถูกคน ไม่ซ้ำ · Unknown · 23:00 auto-pause |
| T15–T16 | สิทธิ์ผิด / override ไม่มีเหตุผล | ปฏิเสธที่ server |
| T17 | Capacity Board หลัง refactor | สูตร §8.2 ตรงชุดข้อมูลสมมติ · assign ไม่เขียนชีท · เขียน `Brief Link` · test เดิมผ่าน |
| T18 | Fast Capture ชื่อคล้าย | เตือน · สร้างไม่ assign + ธง |
| T19 | Lifecycle | Start → In progress · Approved ≠ Done · PM ส่งมอบ → Done · transition ผิด = ปฏิเสธ |
| **T20** | Bulk ผ่าน Lifecycle Service | preview · partial success · retry เฉพาะที่ล้ม · ไม่มี bulk approve |
| **T21** | Content Planner เปลี่ยนสถานะโพสต์หลัง Go-live | `Status` งานผลิตไม่เปลี่ยน |
| **T22** | Brief Ready | ขาดลิงก์ → "รอบรีฟ" ไม่ถูกเสนอเป็นงานถัดไป · Start ได้ |
| **T23** | LINE | Submit → 1 ข้อความกลุ่ม · ผลตรวจ → 1 ข้อความ · 09:30/17:00 · ส่งซ้ำไม่เกิด (dedupe) · ไม่มีปุ่มอนุมัติใน LINE |
| **T24** | Review parity | แท็บ/ตัวนับ/เรียง/สีอายุคิวตรง RQ8–RQ10 |
| **T25** | Reconciliation | Notion Done แต่ D1 Active → รายการใน "ต้องจัดการ" + สรุปเช้า |
| **T26** | Shadow capacity | log ทั้งสองสูตรทุกวัน · รายงานความต่างต่อคน |
| **T27** | Rollback R-A / R-B (staging) | ภายในเวลาเป้าหมาย · ไม่มีงานหาย |
| POC-PH1 | `/prod/transition` บน Worker จริง | p90 ≤ 1 วินาที ใน 30 ครั้ง |
ชุดเดิมต้องผ่าน: `gem-edge` test · Capacity Board `auth.test.js` / `leadprojects.test.js` / `statusboard.browser.js` · Task Hub `run-all.sh` (+ `TEST_BUNDLE=1`) · Content Planner tests · `hub.browser.js` · `check-site-files`

---

## 21. MVP vs Future
| ID | รายการ | ประเภท | วัน |
|---|---|---|:-:|
| PH-1 | D1 migration + module `production/` (transition, Single Active, audit, idempotency) | A (D-018) + N | 3 |
| PH-2 | Integration: `prodQueue`/`prodLifecycle`, sync, outbox, `/prod/summary` (+filter IR-4), `/prod/sync-health` | R + N | 2.5 |
| PH-3 | My Production (เริ่มวัน, Active, คิว, Brief Ready, Pause/Resume/Switch, Blocked, Submit, ว่าง, End Day, Fast Capture) | N | 3 |
| PH-4 | รอตรวจ (= Review Queue ใหม่: แท็บ, ตัวนับ, เรียง, สีอายุคิว, feedback, รอส่งมอบ) | R | 1.5 |
| PH-5 | Capacity Board refactor + สูตร §8.2 + shadow run + badge + `Brief Link` | R | 3 |
| PH-6 | Exception E1–E7, E9 + config + โหมดสังเกตการณ์ | N | 1.5 |
| PH-7 | แจ้งเตือน: push event ใหม่ + LINE กลุ่มจาก `gem-edge` (รอตรวจ, ผลตรวจ, สรุป 09:30/17:00) | R + N | 1.5 |
| PH-8 | Inventory + backfill (รวมลิงก์บรีฟ, member map) + seed + lock + rollback scripts + ซ้อม | R | 2 |
| PH-9 | Override + ตัวชี้วัด + `TOOLS` | R | 0.5 |
| PH-10 | Lifecycle Service + refactor PM Board bulk + ปิด W5 Content Planner + `Production Stage` sync | R | 1.5 |
| PH-11 | Reconciliation รายวัน | N | 1 |
| | **รวม** | | **≈ 21** |
| MVP+1 | คำสั่ง LINE `!status` / `!summary` ผ่าน webhook ที่ตรวจลายเซ็น (ถ้าทีมยืนยันว่าใช้) | N | 1 |
| F-60 | Capacity ชั่วโมง + หัก InReview/Blocked | R | |
| F-61 | Analytics (ไม่จัดอันดับคน) | N | |
| F-62 | Operational Discipline Score | N | |
| F-63 | ปฏิทินลา/HR | N | |
| F-64 | `Graphic Assignee` → relation Team Member · Role อื่น | R | |
| F-65 | LINE เต็มรูป (F-13) | N | |
| F-66 | AI-assisted allocation (D-010) | N | |
| F-67 | Brief Creator ส่ง `Brief Link` อัตโนมัติ + checklist บรีฟต่อ Work Type | N | |
| F-68 | Calendar Import: `Due Date` = วันโพสต์ − lead time (IR-8) | R | |
ขอบเขตอยู่ใน Phase 2 Priority 4 เดิม · **ไม่เพิ่ม Phase · ไม่เปลี่ยน Roadmap**

---

## 22. Impact & Dependencies
**Business:** PM เลิกอัปเดตแทน · Traffic เห็นสถานะจริงในจอเดิม · งานล่องหนถูกนับครั้งแรก · บรีฟอยู่ที่เดียว · ส่งตรวจทันที · LINE ยังทำงานแบบที่ทีมคุ้น · ต้นทุน = เปลี่ยนนิสัยจากชีท → SOP + pilot มีวันจบ
**Technical:** D1 +13 ตาราง (Free plan พอ) · `gem-edge` +1 module + LINE push · Capacity Board refactor + Lifecycle Service · PM Board bulk refactor · Content Planner ปิด 1 ฟังก์ชัน · Notion +3 ฟิลด์ · หน้าเว็บ +1 · ปิด Review Queue GAS
| ขึ้นกับ | สถานะ |
|---|---|
| Phase 1 Gate (Status §10.1) — Implementation NO-GO จนผ่าน | ⬜ |
| ทีมเปิด 🔔 Web Push (ตอนนี้ 1 เครื่อง) — ลดความเสี่ยงด้วย LINE (§12) | ⬜ |
| §23 Decision Approval Checklist | ⬜ |
| Staging D1/Worker (Q6) | ⬜ |
| หน้า user-admin: Role Traffic/Reviewer + ติ๊ก `production` | ⬜ |
| ตรวจ Make.com ทีละ scenario ([14 §6](14_STATUS_OWNERSHIP_MATRIX.md)) | ⬜ |

**Re-paste เมื่อ implement (ไม่ใช่ตอนนี้):** Capacity Board · Content Planner · Review Queue (ปิด) · deploy `gem-edge`

---

## 23. Decision Approval Checklist
> COO ทำเครื่องหมายทีละข้อ · "จำเป็นก่อน" = ถ้าไม่อนุมัติ ขั้นนั้นเริ่มไม่ได้ · ข้อเสนอเดียวต่อข้อ

### 23.1 Architecture & กติกา
| ☐ | ID | ขอให้อนุมัติ | ข้อเสนอ | ถ้าไม่อนุมัติ | จำเป็นก่อน |
|---|---|---|---|---|---|
| ☐ | D-081 | D1 = Execution Data Store (supersede D-018 บางส่วน) | อนุมัติ | ต้องเก็บ execution ใน Notion (ช้า, +10 ฟิลด์) → ออกแบบใหม่ | Build |
| ☐ | D-082 | State 3 ชั้น + **Approved ≠ Done (PM ยืนยันส่งมอบ)** + mirror `Production Stage` | อนุมัติ | PM Workspace ไม่มีมุมมองรอส่งมอบ · Notion ไม่เห็น execution | Build |
| ☐ | D-083 | Single Active, Multiple Open | อนุมัติ | สถานะคนว่าง/ไม่ว่างเชื่อไม่ได้ | Build |
| ☐ | D-084 | Capacity: สูตร §8.2 (ความหมายเดิม) + Shadow run + เกณฑ์สีเดิม | อนุมัติ | ปิดชีทไม่ได้ (บอร์ดว่าง) | Build |
| ☐ | D-085 | Exception E1–E9 + โหมดสังเกตการณ์สัปดาห์แรก | อนุมัติ | ไม่มี accountability อัตโนมัติ (ยังใช้งานได้) | Pilot |
| ☐ | D-086 | Role Traffic (Q1) | Role ใหม่ 1 คน | E3 ไม่มีผู้รับ → ใช้ AD ชั่วคราว | Pilot |
| ☐ | D-087 | Web Push event งานผลิต + scoped key `prodQueue`/`prodLifecycle` | อนุมัติ | ไม่มีแจ้งเตือนรายคน · Worker อ่านคิวไม่ได้ | Build |
| ☐ | **D-089** | **Brief Readiness** + ฟิลด์ `Brief Link` + ย้ายลิงก์จากชีท | อนุมัติ | **ปิดชีทแล้วลิงก์บรีฟหาย** | Build |
| ☐ | **D-090** | **LINE กลุ่ม** (รอตรวจ, ผลตรวจ, สรุป 09:30/17:00) ส่งจาก `gem-edge` · ปุ่มอนุมัติย้ายเข้า Production Hub · โควตาไม่เพิ่ม | อนุมัติ | ทีมพลาดงานรอตรวจ (push ยังไม่พร้อม) | Pilot |
| ☐ | **D-091** | **Production Lifecycle Service จุดเดียว** · PM Board bulk ผ่าน service · Content Planner หยุดเขียน `Status` ตอน Go-live | อนุมัติ | `Status` ถูกเขียนทับจาก ≥ 6 ทาง | Go-live |
| ☐ | **D-092** | **Review Queue = Refactor** เป็นหน้า "รอตรวจ" ตาม parity §11 · Review Queue GAS retire หลัง cutover | อนุมัติ | ต้องดูแลสองระบบรีวิว | Build |

### 23.2 Schema Notion (CLAUDE.md: ถามก่อนแก้)
| ☐ | ฟิลด์ | ชนิด | ผู้เขียน | ข้อเสนอ |
|---|---|---|---|---|
| ☐ | `Scheduled Date` | date | Capacity Board | อนุมัติ (D-081) |
| ☐ | `Brief Link` | url | Capacity Board | อนุมัติ (D-089) |
| ☐ | `Production Stage` | select 8 ค่า | sync เท่านั้น | อนุมัติ (D-082) |

### 23.3 คำถามปฏิบัติการ
| ☐ | # | คำถาม | ข้อเสนอ |
|---|---|---|---|
| ☐ | Q1 | ใครเป็น Traffic | Role ใหม่ 1 คน · ถ้ายังไม่มี → AD |
| ☐ | Q2 | เวลางาน/พัก | 09:00–18:00 พัก 12:00–13:00 จ–ศ ตั้งรายคนได้ |
| ☐ | Q3 | ชั้นรีวิว | ภายในชั้นเดียว (AD/CD) · ลูกค้ารีวิวฝั่ง PM |
| ☐ | Q4 | Done | PM ยืนยันส่งมอบ (D-082) |
| ☐ | Q5 | Revision กลับคิว | บนสุดของ Priority เดิม |
| ☐ | Q6 | Staging ก่อน Go-live | ใช่ (D1 + Worker staging ฟรี) |
| ☐ | Q7 | ทีมใช้คำสั่ง LINE `!status`/`!summary` จริงไหม | ถ้าใช้ → MVP+1 · ไม่ใช้ → เลิก |

### 23.4 งานแยกที่แนะนำ (ไม่ใช่ Production Hub)
| ☐ | รายการ | ข้อเสนอ |
|---|---|---|
| ☐ | ย้ายตัวระบุกลุ่ม LINE ใน Review Queue ไป Script Properties | ทำได้ทันที (re-paste Review Queue) |
| ☐ | ตรวจ Make.com ทีละ scenario ว่าเขียนฐานงานผลิตหรือไม่ | ทำก่อน Build (อ่านอย่างเดียว) |

---

## 24. Mockup (ตาม scope เดิม — ข้อมูลสมมติ)
3 หน้าจอตาม v2 §19: **My Production** · **รอตรวจ (Review Queue ใหม่)** · **การ์ดคนใน Capacity Board + badge execution + shadow capacity**
ไฟล์: [`mockups/production-hub-mockup.html`](mockups/production-hub-mockup.html) (ไม่อยู่ใน `site-files.txt` — ไม่เผยแพร่บน Pages) · ภาพหน้าจอ + Artifact ส่วนตัวส่งให้ COO ในแชท · Mockup ไม่ใช่ implementation

## 25. ขั้นถัดไป (ยังไม่ implement)
1. ปิดช่องว่างแบบแก้เอกสารใน §1 (v3.1) · COO ทำ §23 ทีละข้อ (ข้อที่ผูกกับ Review #3, 5, 6, 9, 11, 13, 14 ก่อน)
2. COO ดู Mockup → ปรับ
3. หลัง Phase 1 Gate: staging → POC-PH1 → Inventory (อ่านอย่างเดียว) → Build ตาม §21

---

## ภาคผนวก A — IR-1…IR-10 (PM Workspace) อยู่ตรงไหนใน v3
| IR | เรื่อง | ใน v3 |
|---|---|---|
| IR-1 | Approved ≠ Done | §7.1, §7.2, §10, D-082 |
| IR-2 | `Production Stage` ใน Notion | §7.5, §23.2 |
| IR-3 | Lifecycle Service จุดเดียว | §6.2, D-091 |
| IR-4 | Summary API + filter + ต้องจัดการ | §15.3 |
| IR-5 | Sync failed มองเห็นได้ | §15.3 `/prod/sync-health`, §14 DI-8 |
| IR-6 | Review Queue = Creative Review | §11, D-092 |
| IR-7 | Blocker รอลูกค้า = Waiting On Client | §15.1 `waiting_client` |
| IR-8 | Delivery ≠ Publishing Date | §7.6, F-68 |
| IR-9 | Filter ร่วม | §15.1 `prod_task_cache` |
| IR-10 | Make.com | §22, [14 §6](14_STATUS_OWNERSHIP_MATRIX.md) |

## ภาคผนวก B — Changelog
| ฉบับ | วันที่ | สาระ |
|---|---|---|
| v1 | 2026-12-20 เช้า | แทน Capacity Board (เกินขอบเขต — ถอนแล้ว) |
| v2 | 2026-12-20 | Execution Layer แทนชีท · D1 execution store · D-081…D-087 |
| v2 + §20 | 2026-12-20 | IR-1…IR-10 ตาม D-088 |
| **v3** | **2026-12-21** | รวมเป็นฉบับเดียว · ตอบ R1–R7 · Brief Link · Review parity 14 ข้อ · LINE กลุ่ม · Data Integrity 10 ข้อ · Rollback 3 ระดับ · Shadow capacity · D-089…D-092 · Checklist · Mockup · ≈ 21 วัน |
| v3 + §1 | 2026-12-21 | Review Closure Matrix 14 ข้อจาก Independent Review: Resolved 1 · Partially 10 · Pending 3 (แทนการประเมินตัวเองเดิม) |
