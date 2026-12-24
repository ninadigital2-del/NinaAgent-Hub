# 13 — Production Hub: Design Review & Impact Assessment (v3.1)

> **v3.1 · 2026-12-21** — ปิดช่องว่างจาก Independent Review 14 ข้อ (§1) ในส่วนที่แก้ด้วย Design + Acceptance Criteria ได้ · เพิ่มผล **Read-only Audit** (Make.com, Content Planner, Calendar Import, Meeting Agent, ผู้เขียน `Status` อื่น — §4.1) · ปรับ Checklist §23 ให้ตรง Matrix · **ไม่ใช่ Design Review ฉบับใหม่** — แก้ในเอกสารเดิม ไม่เปลี่ยน Architecture/Roadmap
> **v3.1 + IR2-C1…C4 · 2026-12-22** — Independent Review รอบ 2: **Conditional Pass — Ready for COO Approval** · เพิ่มเงื่อนไข Implementation AC 4 ข้อ (§20.1) · ไม่มี Design Review รอบใหญ่
> ฐาน: **v3** (v2 + [14 Status Ownership Matrix](14_STATUS_OWNERSHIP_MATRIX.md) + IR-1…IR-10 ของ D-088) · **Supporting spec** ของ Phase 2 · Priority 4 (Roadmap §1) · **Proposed ทั้งเอกสาร** ยกเว้น D-104/D-080/D-088 (Accepted) · **ยังไม่มี implementation** (ไม่มีโค้ด ไม่แก้ Notion schema ไม่แตะระบบจริง ไม่แก้ Make.com)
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

**สิ่งที่ v3.1 เพิ่ม (ปิดช่องว่าง Review — ไม่เปลี่ยนทิศทาง):**
1. **Audit พบผู้เขียน `Status` อีก 2 ทางที่ v3 ไม่รู้** [Confirmed] — ① **LINE "Morning Brief" ของ PM (Make.com) มีปุ่ม "✅ ยืนยันงาน" ที่ตั้ง `Status` = Done ทันที** ทุกประเภทงาน ไม่ตรวจว่าผ่านตรวจ/ส่งมอบแล้ว (ใช้งานจริงทุกวัน) ② **Meeting Agent แก้งานเดิม** (ไม่ใช่แค่สร้าง) และส่ง `Status` ทับ (ค่าเริ่มต้น Not started) → ทั้งสองต้องเข้า Lifecycle Service (§4.1, §6.2)
2. **Review Policy** — กราฟิกเลือกเองตอนส่ง ("ส่งตรวจ" / "ส่ง PM เลย") · PM/Traffic บังคับตรวจรายงานได้ (§7.2a, D-093)
3. **Content Planner ไม่หยุดเฉย ๆ** — เปลี่ยนเป็นเรียก Lifecycle Service: ปิด Done ได้เฉพาะเมื่อมีหลักฐานส่งมอบ (§7.7)
4. **Outbox เรียงลำดับต่องาน + ตรวจแคชเก่า + กันชนกับคนแก้ Notion** (§14.3)
5. **LINE ต่อเนื่อง**: LINE เดิมเดินต่อจนระบบใหม่ผ่าน UAT + 10 วันทำการ · **Rollback รายองค์ประกอบ** พร้อมลำดับ (§12.4, §19.5)
6. **Staging ต้องพร้อมก่อน Pilot** (ไม่ใช่ก่อน Go-live) + entry criteria ของ pilot (§18.1)

**ขนาด MVP (ประมาณการ):** ≈ **24 วันทำงาน** (v3 21 + v3.1 1.5: Review Policy, ลำดับ outbox, ปุ่ม LINE ของ PM + Meeting Agent ผ่าน service + D-094 เชื่อม Content Planner 1.5) + pilot 2 สัปดาห์ + ทั้งทีม 1 สัปดาห์ · ไม่เพิ่ม Phase
**ต้องอนุมัติ:** COO ตัดสิน **20 ข้อ** (แต่ละข้อมีคำถาม · ผลกระทบธุรกิจ · ข้อเสนอเดียว · เลื่อนได้ไหม) แบ่งตามจุดที่ต้องใช้: ก่อน Build 12 · ก่อน Pilot 6 · เลื่อนได้ 2 → **§23** · + เงื่อนไข Implementation 4 ข้อจาก Independent Review รอบ 2 (§20.1)

---

## 1. Review Closure Matrix — Independent Review (ChatGPT) 14 ประเด็น
> **อัปเดต v3.1 · 2026-12-21** · เทียบ v3.1 + โค้ดใน `main` + Read-only Audit (§4.1) · ฉบับก่อน (v3 + §1): Resolved 1 · Partially 10 · Pending 3
> **สถานะ:** **Resolved** = Design + AC ครบ ไม่ต้องตัดสินเพิ่ม · **Resolved – รอ COO** = Design + AC ครบ แต่ต้องอนุมัติข้อใน §23 ก่อนใช้ · Partially/Pending = ยังมีช่องว่างด้าน Design
> **ผล v3.1: Resolved 6 · Resolved – รอ COO 8 · Partially 0 · Pending 0** — สิ่งที่ยังไม่ได้พิสูจน์ด้วยข้อมูลจริง (ตัวเลข shadow run, จำนวนงานที่กระทบ) เป็น AC ที่วัดตอน Inventory/Pilot ไม่ใช่ช่องว่างของ Design

| # | ประเด็น | สถานะ v3.1 | ปิดด้วย (Design) | Acceptance Criteria | ต้องตัดสิน (§23) |
|---|---|---|---|---|---|
| 1 | Capacity Logic ตรง Source Code เดิม | **Resolved – รอ COO** | §8.2 กติกาครบ 6 ข้อ: งานไม่มีวันที่ไม่นับ · คนที่นับ = `prod_member_map` (แทน `NAMES`) · แยก วันนี้/ช่วงนี้ · ไม่มีเพดานอนาคต · Execution Approved/Delivered ไม่นับ (= ช่อง Check "Done" เดิม) · สีเกณฑ์เดิม | T17, T26, **T28** golden test 12 กรณี | D-084 |
| 2 | แยก Planned Workload กับ Resource Availability | **Resolved** | §8.2a: **สี = Planned Workload เท่านั้น** · ลา/Unknown/ปิดวัน ไม่เปลี่ยนตัวเลขหรือสี · แสดงเป็นป้ายแยก · ลาแต่มีงานค้าง → "งานค้างระหว่างลา n" ให้ Traffic | T12, T13, **T29** | — |
| 3 | Brief Readiness และผู้รับผิดชอบ | **Resolved – รอ COO** | §9.3: PM ทำบรีฟให้พร้อม **ก่อน assign** · Traffic ตรวจตอน assign (เตือน ไม่บล็อก) · Blocker "บรีฟไม่ครบ": Owner ของ Project 1 คน → คนนั้น · 0 หรือ > 1 คน → **Traffic** (ส่งต่อได้) · ยังไม่มี Traffic → AD | T6, T22, **T30** | D-089 |
| 4 | Stale Cache · Concurrent Updates · Atomic Transition · Idempotency · Outbox Ordering | **Resolved** | §14.3: ① outbox `seq` ต่องาน ทำทีละรายการตามลำดับ (FIFO) · Stage mirror ส่งเฉพาะค่าล่าสุด ② Start บนแคชเก่า > 2 นาที → ตรวจสดงานนั้น 1 ครั้ง ③ Lifecycle Service ตรวจ `expected_status` + `last_edited_time` ก่อน PATCH · ไม่ตรง = conflict → รายการ "ต้องจัดการ" (ไม่ retry วน) ④ LockService ต่อคำขอ | T1–T3, T9, T11, **T31–T33** | — |
| 5 | แยก Internal Approval ออกจาก Done + ตามประเภทงาน | **Resolved – รอ COO** | §7.2a **Review Policy ต่อ Work Type** (ต้องตรวจ / ตรวจเมื่อขอ / ไม่ต้องตรวจ) เก็บใน `prod_config` · ไม่ต้องตรวจ: Submit → Approved ทันที (`self_approved`) · Done = PM ยืนยันส่งมอบทุกแบบ | T19, **T34** | D-082, **D-093** (ตารางค่าเริ่มต้น) |
| 6 | Migration งานหลายแถว หลายวัน และงานนอก Notion | **Resolved – รอ COO** | §18.2a กติกา consolidate 7 ข้อ (คีย์จับคู่ที่ PM ยืนยัน · `Scheduled Date` · สถานะ · ลิงก์บรีฟ · ชั่วโมง · แถวที่ไม่ใช่งานผลิต) · งานหลายวัน → 1 `Scheduled Date` + รายงานให้กราฟิกเห็น | **T35** dry-run: ทุกแถวเปิดมีปลายทาง 0 แถวตกหล่น | Q8 |
| 7 | Rollback ครอบคลุม Capacity Board · Graphic Sheets · Review Queue · LINE | **Resolved** | §19.5 ตารางรายองค์ประกอบ 7 ส่วน + **ลำดับบังคับ** (ปิด LINE จาก `gem-edge` ก่อน → export สถานะรีวิวกลับ Master → เปิด Review Queue) | **T27** (ขยาย: ไม่มีแจ้งซ้ำ · Review Queue เห็นงานรอตรวจครบ · เวลาเป้า) | — |
| 8 | Feature Parity ของ "GEM คิวงาน" | **Resolved** | §11 RQ1–RQ14 | T23, T24 | Q7 (เลื่อนได้) |
| 9 | คง LINE Notification จนกว่า Replacement ผ่าน UAT | **Resolved – รอ COO** | §12.4 **gate**: LINE ของ Review Queue เดิมเดินต่อทุกคนที่ยังใช้ชีท · ปิดได้เมื่อ T23 ผ่าน UAT **และ** 10 วันทำการไม่มีแจ้งตก · LINE "Morning Brief" ของ PM (Make) เดินต่อ เปลี่ยนแค่ปุ่ม | T23, **T23a** | D-090 |
| 10 | Status Ownership & Transition Matrix ครอบคลุมทุกระบบ | **Resolved** | [14](14_STATUS_OWNERSHIP_MATRIX.md) §2 ผู้เขียน 10 ทาง (เพิ่ม W6 แก้งานเดิม, W8a ปุ่ม LINE, W8b Telegram, W8c webhook ค้าง) · ระบบเดิมช่วงเปลี่ยนผ่าน · Make ทั้งหมดใน §4.1 | T19–T21, **T36, T38** | — (ผูก D-091) |
| 11 | ผลกระทบของการหยุด Content Planner เขียน Status | **Resolved – รอ COO** | §7.7: **ไม่หยุดเฉย ๆ** — Posted/Scheduled → ขอปิดผ่าน Lifecycle Service · ปิดได้เมื่อมีหลักฐานส่งมอบ (execution Approved/Delivered หรือ ไม่มี execution + Work Type ไม่ต้องตรวจ) · ไม่ผ่าน = รายการ "โพสต์แล้วแต่ยังไม่ผ่านตรวจ" ให้ PM · Draft ไม่ย้อน Status | T21 (แก้), **T36** | D-091 |
| 12 | Make.com Scenario Audit | **Resolved** | §4.1 ตรวจ scenario ที่ active ครบ: เขียนฐานงานผลิต 5 ตัว (1 ตัวใช้งานจริง) · ไม่มีตัวใดเขียน `Graphic Assignee` · การแก้ Make = ตอน implement ต้องอนุมัติ | — (audit) | ผูก D-091 |
| 13 | Permission · Audit Trail · Staging ก่อน Pilot | **Resolved – รอ COO** | §16.1 ใครอ่าน audit + เก็บ 24 เดือน · §18.1 ขั้น 0: **staging พร้อมก่อน Pilot** + entry criteria (Role ใน user-admin, member map ครบ, ซ้อม rollback แล้ว) · §22 แก้ | T15, T16, **T39** | Q6 |
| 14 | Delivery Deadline แยกจาก Publishing Date | **Resolved – รอ COO** | §7.6: [Confirmed จากโค้ด] Calendar Import ใช้ **วันเดียวกัน** เป็นทั้ง `Due Date` และวันโพสต์ · กติกาชั่วคราว MVP: ไม่เปลี่ยนความหมาย `Due Date` · Calendar Import ตั้ง `Scheduled Date` = วันโพสต์ − lead time · capacity/exception ใช้ `Scheduled Date` · จำนวนงานที่กระทบวัดใน Inventory | **T37** | Q9 · F-68 (เลื่อนได้) |

**สรุป:** ไม่มีช่องว่าง Design ค้าง · ทุกข้อที่ต้องตัดสินอยู่ใน §23 (ข้อละ: คำถาม · ผลกระทบ · ข้อเสนอเดียว · เลื่อนได้ไหม) · AC ใหม่ T28–T39 อยู่ใน §20

## 2. ตรวจกับ Approved Decisions
| Decision | ผลต่อ Production Hub | สถานะ |
|---|---|---|
| D-001/D-004 Zero Invisible Work · ไม่บันทึกซ้ำ | ทุกงานอยู่ Notion · D1 อ้าง Task ID | ✅ |
| D-002/D-003/D-040 งานผลิตเข้า Production Tasks DB · Capture → รอ assign | Fast Capture ใช้เส้นทางเดียว | ✅ |
| D-005/D-006 PM คุมคิว/งานด่วน | Traffic = ? | ⚠ Q1 / D-086 |
| D-007 capacity ต่อคนรวมทุกบทบาท | Availability ต่อคน | ✅ |
| D-008 central DB + personal views | ตอบ Q-A1 ด้วย D-081 | ✅ |
| D-009/D-010 Visibility ก่อน · ไม่ใช้ AI จัดสรร | กฎ deterministic | ✅ |
| **D-018 D1 = ข้อมูลเทคนิคเท่านั้น** | D1 เก็บ execution | ✅ **supersede บางส่วนโดย D-081 (Accepted 2026-12-22)** |
| D-021 identity = Task Hub session | ใช้ `auth/` ของ `gem-edge` | ✅ |
| D-023 rules ที่ต้นทาง (Proposed) | Lifecycle rules อยู่ที่ Capacity Board · execution rules อยู่ที่ Worker | ✅ (แนะนำอนุมัติพร้อมกัน) |
| D-028/D-029 Worker เดียว module แยก · polling + dedupe | module `production/` | ✅ |
| **D-060/D-061 ขอบเขต push** | event งานผลิต + LINE กลุ่ม | ⚠ D-087 + D-090 |
| D-070 Waiting On Client (Task Hub) | Blocker "รอลูกค้า" ใช้ความหมายเดียวกัน | ✅ |
| D-032/D-069 deny-by-default | `TOOLS` + `production` | ✅ |
| D-104/D-080 Graphic เป็นเจ้าของ execution · เลิกสร้างงานลงชีท | คงไว้ | ✅ |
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
| Content Planner | เผยแพร่ | W5 เปลี่ยนเป็น **ขอปิดผ่าน Lifecycle Service** (ปิดได้เมื่อมีหลักฐานส่งมอบ — §7.7) ตอน Go-live |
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

ตรวจแล้ว **ไม่พึ่งชีทกราฟิก:** Task Hub, Meeting Agent (แต่แก้ `Status` งานเดิม — §4.1), Content Planner, Graphic Brief Creator (มีชีท/Slide ของตัวเอง ไม่ผูกกับงานใน Notion), Social Media Assistant, PM Task Status Board

**ข้อสังเกตด้านความปลอดภัย (ระบบเดิม ไม่ใช่ส่วนที่เสนอ):** endpoint ของ Review Queue ที่รับเหตุการณ์จาก LINE ยังไม่ตรวจว่ามาจาก LINE จริง และปุ่มอนุมัติใน LINE ไม่ตรวจว่าผู้กดมีสิทธิ์ · มีตัวระบุกลุ่ม LINE อยู่ในโค้ดใน repo สาธารณะ → v3 ปิดด้วยการย้ายการอนุมัติเข้า Production Hub (ต้อง login) และย้ายตัวระบุไป Secret ตอน implement · **ระหว่างนี้แนะนำย้ายตัวระบุกลุ่มไป Script Properties** (งานเล็ก แยกจาก Production Hub — ต้องอนุมัติ + re-paste Review Queue)

### 4.1 Read-only Audit v3.1 — ใครเปลี่ยนงานผลิตได้บ้าง [Confirmed 2026-12-21]
> อ่านอย่างเดียว (โค้ดใน `main` + โครงสร้าง scenario ใน Make.com) · ไม่ได้แก้อะไร · ไม่บันทึก ID/URL/ชื่อลูกค้า · "ใช้จริง" = มีการทำงานใน 30 วันล่าสุด

**ก. Make.com (scenario ที่ active ทั้งหมด — ตรวจครบ)**
| # | Scenario | ทำอะไรกับฐานงานผลิต | ใช้จริง? | ความเสี่ยง | To-Be |
|---|---|---|---|---|---|
| M1 | **GEM LINE — Task Daily Brief** (จ–ศ 07:30) + **LINE Update Notion Run** | Brief: อ่านงาน `Status` ≠ Done ที่ `Due Date` ≤ วันนี้+7 (ทุก Work Type) → ส่ง LINE ถึง PM รายคน ทุกงานมีปุ่ม **"✅ ยืนยันงาน"** → อีก scenario ตั้ง **`Status` = Done ทันที** | **ใช่ (ทุกวัน)** | ปิด Done โดยไม่ตรวจว่าผ่านตรวจ/ส่งมอบแล้ว · ไม่ตรวจว่าผู้กดเป็นใคร · ไม่มี audit ฝั่ง GEM · เมื่อมี Production Hub จะ **ข้าม Approved ≠ Done** | ปุ่มเรียก **Lifecycle Service** (`confirmDelivery`, source = line_brief) แทนเขียน Notion ตรง · ไม่ผ่านกติกา → ตอบใน LINE "ยังไม่ผ่านตรวจ — เปิด PM Board" · Brief และปุ่มยังอยู่ (ทีมคุ้น) |
| M2 | **GEM Bot - Main Router** (Telegram) | `/task` wizard สร้างงาน · ปุ่ม `task_done` PATCH **`Status` = Done** ทุกหน้าที่ส่ง id มา | ไม่ (0 ใน 30 วัน) แต่ยังเปิด | เหมือน M1 | ปิด scenario หรือเปลี่ยนปุ่มเป็นเรียก service (ข้อเสนอ: ปิด — ไม่มีคนใช้) |
| M3 | **GEM Bot (ตัวทดสอบ)** | โครงสร้างเดียวกับ M2 (ตัวทดสอบ) | ไม่ | ซ้ำ M2 | ปิด |
| M4 | **Empty integration** · **Notion Input** (webhook) | สร้าง Project + งานใน Production Tasks DB พร้อม `Status` จาก payload | ไม่ (0 ใน 30 วัน) | webhook ค้างเปิด = ช่องสร้างงานนอกกติกา D-080 | ปิด |
| M5 | **LINE Update Notion** (ตัวเก่า) | ตั้ง `Status` = Done ของหน้าที่ค้นเจอ | ไม่ | ค้างเปิด | ปิด |
| — | GEM-PM A1/A2/B/D | เขียน **ฐานติดตามการประชุม** (คนละฐาน) · B ส่งต่อปุ่มเปลี่ยนสถานะโพสต์ไป Content Planner (→ W5 ทางอ้อม) | ใช่ | ไม่เขียนงานผลิตตรง | B: ไม่ต้องแก้ — W5 ปรับตาม §7.7 แล้วครอบคลุม |
| — | Missing Deadline / Project Health / Lead SLA / Sync PM Options | อ่านอย่างเดียว | ใช่ | — | คงเดิม |
| — | CORE Weekly ×2 | อยู่คนละ workspace | ใช่ | — | ไม่เกี่ยว |

ผล: **ไม่มี scenario ใดเขียน `Graphic Assignee` หรือ `Scheduled Date`** · เขียน `Due Date` เฉพาะตอนสร้างงาน (M2, M4) · **เขียน `Status` 4 ตัว (M1, M2, M3, M5) — ใช้จริงตัวเดียวคือ M1**

**ข. ระบบใน repo**
| ระบบ | สิ่งที่พบ | ผลต่อ design |
|---|---|---|
| **Meeting Agent** | นอกจากสร้างงานใหม่ ยัง **แก้งานเดิม** (งานย่อยที่มี page id): ส่ง Name, Project, **`Status` (ค่าเริ่มต้น Not started)**, Work Type, `Due Date` ทับ · v3 เขียนว่า "สร้างครั้งเดียว ความเสี่ยงต่ำ" = **ผิด** | งานที่ Graphic ทำอยู่อาจถูกดีดกลับ Not started เมื่อ PM บันทึกการประชุมซ้ำ → To-Be: ทางแก้งานเดิม **ไม่ส่ง `Status`** · เปลี่ยนสถานะผ่าน service เท่านั้น · `Due Date`/Work Type แก้ได้ (PM เป็นเจ้าของ) + audit (§6.2, T38) |
| **Content Planner (W5)** | Draft → Not started · Scheduled/Posted → Done · Cancelled → comment · อื่น ๆ → In progress · ทำเฉพาะโพสต์ที่ผูกงาน (มาจาก Calendar Import) · ล้มแล้วแค่ log · **ชีทกราฟิก = Done ไม่เปลี่ยนสถานะใน Content Planner** (ไม่มีการเชื่อมกัน — สถานะโพสต์เปลี่ยนโดย PM, ลูกค้าผ่านลิงก์, หรือปุ่มเตือนใน LINE "พร้อมแล้ว/โพสแล้ว/ตั้งเวลาแล้ว") · **พบ:** ชีท Done → Notion Done แล้วถ้า PM เปลี่ยนโพสต์เป็น Review/Approved/Ready ภายหลัง W5 จะ**ดีด Notion กลับเป็น In progress** | §7.7 (หลัง D-082 ไม่ดีดกลับ) |
| **Calendar Import** | ใช้ **วันโพสต์เป็นทั้ง `Due Date` ของงานผลิตและวันโพสต์ใน Content Planner** (ค่าเดียวกัน) · แถวที่ไม่ต้องใช้กราฟิกไม่สร้างงาน | §7.6, Q9 |
| Capacity Board (W1–W3), PM Board (W4), คนแก้ใน Notion (W7) | ตาม [14 §2](14_STATUS_OWNERSHIP_MATRIX.md) | §6.2 |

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
| Content Planner: sync สถานะโพสต์ → `Status` งานผลิต | **Refactor (ตอน Go-live)** | เรียก Lifecycle Service แทน PATCH ตรง · Draft ไม่ย้อน (§7.7) |
| Meeting Agent: แก้งานเดิม | **Refactor (ตอน Go-live)** | ไม่ส่ง `Status` ในการแก้งานเดิม (§4.1) |
| Make: Daily Brief ปุ่ม "ยืนยันงาน" (M1) | **Refactor (ตอน Go-live)** | ปุ่มเรียก Lifecycle Service · Brief คงเดิม |
| Make: Telegram bot, webhook สร้างงาน, LINE Update ตัวเก่า (M2–M5) | **Retire** | ไม่มีการใช้ใน 30 วัน · ปิดก่อน Pilot (ต้องอนุมัติ — §23) |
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
  CP -- "Posted → ขอปิด (มีหลักฐาน)" --> LS
  MK["Make: ปุ่ม LINE ของ PM"] -- "confirmDelivery" --> LS
  MA["Meeting Agent"] -- "สร้าง/แก้ (ไม่แตะ Status)" --> NT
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
- อยู่ใน Capacity Board (ถือ Notion key + S-0 auth อยู่แล้ว ไม่มี key ที่ 2) · **ทุกช่องทางที่เปลี่ยน `Status` เรียกจุดนี้ (ตาม audit §4.1):** Production Hub (ผ่าน outbox), Capacity Board UI (W2/W3), PM Board bulk (W4), Content Planner (W5 → `confirmDelivery`, source = content_planner), ปุ่ม LINE ของ PM จาก Make (M1 → `confirmDelivery`, source = line_brief, ใช้ scoped key ของ Make) · Meeting Agent ไม่เปลี่ยน `Status` งานเดิม (สร้างใหม่ = Not started) · คนแก้ใน Notion (W7) ยังทำได้ → จับด้วย reconciliation (DI-8)
- ทุกคำขอระบุ `source` + `actor` → audit เห็นว่าการปิดงานมาจากช่องไหน (ตอบคำถาม "ใครปิดงานนี้")
- **ขอบเขตกติกา (IR2-C3):** งานที่ **อยู่ใน Production Hub** (มี `prod_execution` — ช่วง Pilot = งานของคน pilot) ใช้กติกา §7.1 เต็ม · งานที่ยังไม่อยู่ใน Production Hub ผ่าน service แบบ **บันทึก audit อย่างเดียว** (พฤติกรรมเดิม) → เปิด service + ย้ายผู้เขียนเดิมทุกช่องได้ **ก่อน Pilot** โดยไม่กระทบงานนอก pilot
- **ปุ่ม LINE ของ PM (IR2-C2):** Make ส่ง LINE user id ของผู้กด (จาก event ของ LINE ไม่ใช่จากข้อมูลในปุ่ม) + task id → service แปลงเป็นสมาชิกผ่านทะเบียน LINE user id ที่มีอยู่ (LINE UserID Capture) → อนุญาตเมื่อ ① ผู้กดเป็นสมาชิก active ② Role = PM/COO/CEO ③ PM ต้องเป็น `Owner` ของ Project ของงานนั้น (COO/CEO ได้ทุกงาน) · ไม่ผ่าน = ไม่เปลี่ยน + ตอบใน LINE "คุณไม่มีสิทธิ์ยืนยันงานนี้" + audit ความพยายาม · ไม่พบ LINE user id ในทะเบียน = ปฏิเสธ (ไม่เดา)
- ตรวจ transition ตาม §7.1 · บันทึก audit (ใคร/จากไหน/เหตุผล) · คืน error ชัดเจนเมื่อผิดกติกา
- **Performance:** ตรวจกติกาจากสถานะล่าสุดที่ service อ่านจาก Notion ในคำขอเดียวกัน (1 GET + 1 PATCH) · Graphic ไม่รอ service (ตอบจาก D1 ก่อน, outbox ตามหลัง) · bulk = preview จากข้อมูลที่โหลดแล้ว → ทำเป็นชุด รายงานความคืบหน้า + retry เฉพาะที่ล้ม (ผู้ใช้ไม่รอทีละงาน)

### 6.3 หลักการเชื่อมสถานะงานข้ามระบบ — เร็ว และ ถูกต้อง (D-095 — COO 2026-12-22)
> **คำสั่ง COO:** Production Hub ต้องออกแบบให้**เชื่อมสถานะงาน**กับ **Capacity Board · Content Planner · GEM Review Queue (หน้า "รอตรวจ")** โดยเน้น **ประสิทธิภาพ ความรวดเร็ว และความถูกต้อง** · ใช้เป็นเกณฑ์ตรวจทุก design/implementation ต่อจากนี้ (รวม Independent Review)

**หลักการ 6 ข้อ**
1. **เกิดครั้งเดียว ใช้ได้ทุกระบบ** — ทุกการเปลี่ยนสถานะบันทึกครั้งเดียวใน D1 (atomic) แล้วกระจายผ่าน outbox ไปยังระบบที่เกี่ยวข้อง · ไม่มีใครกรอกซ้ำ ไม่มีระบบไหนไปอ่านชีทของอีกระบบ
2. **1 สถานะ = 1 เจ้าของ** ([14 §3](14_STATUS_OWNERSHIP_MATRIX.md)) — ระบบอื่นอ่าน หรือขอเปลี่ยนผ่าน service ของเจ้าของ (Lifecycle Service / Production Hub API) · ไม่ PATCH ข้ามกัน
3. **ผู้ใช้ไม่รอระบบอื่น** — ปุ่มตอบจาก D1 ≤ 1 วินาที · การส่งต่อเกิดเบื้องหลัง
4. **คีย์เดียวกันทุกระบบ** — Notion page id / Task ID (+ `NotionTaskId` ใน Content Planner) · ไม่จับคู่ด้วยชื่อหรือเลขแถว
5. **ถูกต้องแม้ระบบล่ม** — idempotent (`request_id`/event id) · เรียงลำดับต่องาน (`seq`) · retry · conflict ไม่เขียนทับ · ล้มแล้ว**มองเห็นได้** (`/prod/sync-health`, E9) · reconciliation รายวัน
6. **วัดได้** — ทุกเส้นทางมีเป้าเวลา และวัดจริงในช่วง Pilot (ไม่ผ่าน = No-go)

**เส้นทางการเชื่อมและเป้าหมาย**
| ระบบ | สถานะที่เชื่อม | ทิศทาง | เร็ว (เป้าหมาย) | ถูกต้อง (กลไก) | Design / AC |
|---|---|---|---|---|---|
| **GEM Review Queue** (หน้า "รอตรวจ" ใน Production Hub) | ส่งตรวจ · ขอแก้ (Round) · อนุมัติ | ข้อมูลชุดเดียวกันใน D1 | **ทันที** (transaction เดียวกับปุ่ม Submit) · LINE กลุ่ม ≤ 1 นาที | `request_id` + `version` · ไม่มี bulk approve · Reviewer ต้อง login · ช่วงเปลี่ยนผ่านมี gate LINE | §11, §12.4 · T8, T23, T24 |
| **Capacity Board** | Assign / ย้ายคน → Production Hub · สถานะการทำงาน (กำลังทำ/ติด/รอตรวจ/ว่าง) → การ์ดคน | สองทาง | Assign → คิวกราฟิก **ทันที** (invalidate) · สถานะ → การ์ด ≤ 60 วินาที | allocation = Notion (Capacity Board เป็นเจ้าของ) · execution = D1 · ตรวจสดทุก Start · Worker ล่ม → แสดง "ไม่ทราบสถานะ" ไม่เดา | §8, §14.3 CC-5 · T17, T32, T43 |
| **Content Planner** | อนุมัติแล้ว → "กราฟิกพร้อม" · ลูกค้าขอแก้ → รอบแก้ · โพสต์แล้ว → Done · วันโพสต์ → วันวางแผน | สองทาง | ≤ 3 นาที (รอบ outbox) | ผูกด้วย `NotionTaskId` · ไม่เปลี่ยนสถานะโพสต์อัตโนมัติ · Done เฉพาะมีหลักฐานส่งมอบ | §7.7, §7.8 · T36, T40, T44 |
| **Notion** (SoT) | `Status` (Lifecycle) · `Production Stage` (mirror) | Production Hub → Notion ผ่าน service | ≤ 3 นาที | Lifecycle Service จุดเดียว · `expected_status` กันชน · reconciliation 07:30 | §6.2, §14 · T19, T25, T33 |
| **PM Workspace / PM Board** | อ่านสรุป · bulk ผ่าน service | อ่าน + ขอผ่าน service | สรุปจากแคช ≤ 2 วินาที | กติกาเดียวกับทีละงาน · partial success + retry | §15.3 · T20 |

**วัดใน Pilot (เพิ่มใน §18.5):** p90 ปุ่มกราฟิก ≤ 1 วินาที · การ์ด Capacity ตามทัน ≤ 60 วินาที · Notion/Content Planner ตามทัน ≤ 3 นาที (p95) · รายการ sync ล้มที่ค้าง > 1 วันทำการ = 0 · reconciliation พบสถานะขัดกัน = 0 ที่ไม่ได้แก้

---

### 6.4 หลักการ "เร็วและประหยัด" (D-107 — COO 2026-12-23 · ใช้กับทุกการออกแบบหลังจากนี้)
> COO: "คำนึงถึงความรวดเร็วในการใช้งาน และความประหยัด · ไม่เอาประเภทเข้ามาโหลดที ต้องอ่านข้อมูลที่ไม่จำเป็นเต็มไปหมด"

| # | กติกา | ตัวอย่าง |
|---|---|---|
| FE-1 | **โหลดเฉพาะที่หน้าจอแสดง** — ไม่มี "โหลดทั้งหมดแล้วกรองในเครื่อง" | หน้ากราฟิกโหลดเฉพาะงานของคนนั้นที่ยังเปิดอยู่ (~5–15 แถว) ไม่ใช่งานทั้งทีม |
| FE-2 | **แสดงจาก cache ก่อน แล้วดึงเฉพาะที่เปลี่ยน** (ตาม version/cursor) | เปิดหน้าเห็นงานทันที · เบื้องหลังถาม "มีอะไรเปลี่ยนหลังเวอร์ชัน 812 ไหม" → ส่วนใหญ่ตอบ 0 แถว |
| FE-3 | **ทุก query ใช้ index · มีงบอ่านต่อการเปิดหน้า** ≤ 200 แถว — เทสต์ตรวจ `rows_read` ทุก query (เกินงบ = เทสต์ล้ม) | ไม่มี query ที่สแกนทั้งตาราง |
| FE-4 | **ไม่ refresh ตอนแท็บซ่อน · ใช้ Push/event แทน polling ถี่** | แท็บซ่อน = หยุด · กลับมาเปิด = ดึงเฉพาะที่เปลี่ยน |
| FE-5 | **เขียนเฉพาะเมื่อมีการเปลี่ยนจริง · รวมเป็น batch · ไม่บันทึก log ของรอบที่ไม่มีอะไรเกิดขึ้น** | งานรอบเวลาที่ไม่มีงานทำ = ไม่เขียน (เก็บแค่เวลาล่าสุดแถวเดียว) |
| FE-6 | **ประวัติ/รายการยาว โหลดเมื่อกดดูเท่านั้น** (แบ่งหน้า) | ประวัติรอบตรวจของงาน โหลดตอนเปิดรายละเอียดงาน ไม่โหลดกับการ์ด |
| FE-7 | **Sync Notion เฉพาะฟิลด์ที่เปลี่ยน** — ไม่ดึง/เขียนทั้ง DB | เปลี่ยน Production Stage = PATCH 1 ฟิลด์ 1 หน้า |
| FE-8 | **ลบข้อมูลชั่วคราวอัตโนมัติ** (log 30 วัน · audit ตาม §16.1) และมีแจ้งเตือนเมื่อใช้โควตา ≥ 50% | — |

**เฝ้าระวังโควตา (D-106):** `gem-edge` นับการอ่าน/เขียนของตัวเอง (ยอดรวมวันละ 1 แถว) → Push COO ที่ ≥50% / ≥90% · ≥70% ติดกัน 3 วัน = ขึ้นแผน $5 · Claude สรุปทุกจันทร์ 09:15 (เริ่มหลัง PH-1) · **เบรกในโค้ด:** ยอดเขียนของวัน ≥ 50,000 แถว → หยุดเขียน (อ่านยังได้) + Push ด่วน · ขึ้นแผน $5 เมื่อไร ตั้งแจ้งเตือนงบ $10 + เพดาน Workers $20 · ภาพประกอบ: ใช้ปกติ ~5% อ่าน / ~3% เขียน · ถึง 70% ต้องเปิดหน้ารวม ~17,500 ครั้ง/วัน — ความเสี่ยงจริงคือ query สแกนทั้งตาราง (เช่น 20,000 แถวต่อ refresh × 20 คน = เต็ม 70% ใน ~9 นาที) → จับด้วยงบ rows_read ในเทสต์ (FE-3)

**เป้าวัดผล (ต่อจาก §6.3 / §18.5):** เปิดหน้าแรกแสดงงาน ≤ 1 วินาที (จาก cache) · Pilot ใช้ ≤ 10% ของโควตา D1 ฟรีต่อวัน (อ่าน ≤ 500,000 แถว · เขียน ≤ 10,000 แถว) · ทุก PR ที่เพิ่ม query ต้องแสดง `rows_read` ในผลเทสต์

## 7. Status Model — 3 ชั้น + mirror

### 7.1 Task Lifecycle (Notion `Status` — ไม่เพิ่มค่า ไม่เปลี่ยนความหมาย)
| จาก → ไป | ผู้สั่ง | เงื่อนไข |
|---|---|---|
| (สร้าง) → Not started | Capacity Board / Meeting Agent / Fast Capture | เข้า Production Tasks DB เท่านั้น (D-080) |
| Not started → In progress | Production Hub (Start ครั้งแรก) | อัตโนมัติผ่าน outbox |
| In progress ↔ Pending | PM | ต้องมีเหตุผล · Pending = ความหมายเดิมของ PM (ไม่ใช่ Blocked) |
| In progress → Done | **PM ยืนยันส่งมอบ** (`confirmDelivery` — จาก PM Board, Capacity Board, ปุ่ม LINE ของ PM ที่ยืนยันตัวตนแล้ว) หรือ **โพสต์จริง** (Content Planner = Posted) | ต้องครบ 2 ส่วน: **① เงื่อนไขพร้อมส่ง** — Execution = Approved · หรือไม่มี execution record และ Review Policy = ไม่ต้องตรวจ **② หลักฐานการส่งมอบ** — การกดยืนยันของ PM ที่มีสิทธิ์ (ระบุตัวตนได้) หรือสถานะ Posted · **Approved อย่างเดียวไม่ปิด Done — ระบบไม่เลื่อน Approved → Done เองเด็ดขาด (IR2-C1)** · PM override + เหตุผล ทำได้เฉพาะบนหน้าเว็บ (IR-1) |
| Not started → Done | PM | งานยกเลิก/ไม่ต้องผลิต + เหตุผล "ยกเลิก" (ไม่มีค่า Cancelled — ไม่เพิ่ม) · execution ปิด `closed_by_planning` |
| Done → In progress | PM / COO | เปิดงานใหม่ + เหตุผล |
| อื่น ๆ | — | ปฏิเสธ |

### 7.2 Execution Status (D1 — Graphic เป็นเจ้าของ, D-104)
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
  Active --> Approved: Submit (ส่ง PM เลย — ไม่ได้ติ๊ก "ต้องตรวจ")
  Paused --> Approved: Submit (ส่ง PM เลย — ไม่ได้ติ๊ก "ต้องตรวจ")
  Approved --> Delivered: PM ยืนยันส่งมอบ (Status = Done)
  Approved --> Revision: PM/ลูกค้าขอแก้หลังอนุมัติ (Round+1)
  Delivered --> [*]
```
- **Approved ≠ Done:** Approved = ผ่านตรวจภายใน · Delivered = PM ส่งมอบแล้ว (Notion Done) → PM Workspace มีมุมมอง "อนุมัติแล้วรอส่งมอบ"
- **คำศัพท์ "Done" ของแต่ละระบบ (COO ยืนยัน 2026-12-22):**
  | ระบบ | "Done" หมายถึง | ใน Production Hub |
  |---|---|---|
  | ชีทกราฟิก (ช่อง Check) | งานเสร็จ = **ผ่านการอนุมัติแล้ว** (ไม่ใช่เสร็จรอบแรก) | Execution = **Approved** · หน้าจอกราฟิกแสดง "เสร็จแล้ว ✓" ให้คุ้นเคย |
  | Content Planner | **โพสต์แล้ว** (Posted) | หลักฐานส่งมอบ → Notion Done (§7.7) |
  | Notion `Status` (วันนี้) | ถูกตั้ง Done เมื่อชีทกราฟิก = Done (`handleMarkDone_`) หรือ Content Planner = Scheduled/Posted | **เปลี่ยนเป็น = ส่งมอบแล้ว** (PM ยืนยัน หรือ Posted) — **นี่คือการเปลี่ยนความหมาย Lifecycle เดิม** ต้องอนุมัติผ่าน D-082 (ตามกติกา D-088) |
- Ready Queue = **มุมมอง** (Queued/Paused/Revision ที่ **Brief Ready** และไม่ Blocked เรียง Priority → Scheduled Date → Due Date)
- งานรอ render/export = Pause + เหตุผล "⏳ รอ render" (ไม่มีสถานะใหม่ ไม่นับว่าง)
- "เสี่ยงไม่ทัน" = ธง ไม่ใช่สถานะ · ไม่เปลี่ยน Deadline อัตโนมัติ

### 7.2a Review Policy (Review #5 — D-093, COO 2026-12-22 ฉบับแก้)
**หลัก: กราฟิกเป็นคนตัดสินตอนส่งงาน (เหมือนวันนี้ที่เลือก "Sent to …" ในชีท) — ไม่ใช่ทุกงานกราฟิก/วิดีโอต้องให้ CD ตรวจ**
| ส่วน | กติกา |
|---|---|
| ตอนสร้างงาน | **ไม่ต้องติ๊กอะไร** (ไม่มีปุ่ม "ไม่ต้องตรวจ") |
| กราฟิกทำเสร็จ | กด **"ส่งตรวจ"** → รอตรวจ (CD) → CD อนุมัติ/ขอแก้ · หรือ **"เสร็จ — ส่ง PM เลย"** → Approved (`self_approved`) |
| บังคับตรวจรายงาน | PM/Traffic ติ๊ก **"ต้องตรวจ"** ได้ (ไม่บังคับใช้ ปกติว่าง) เช่น ลูกค้าใหม่ แคมเปญใหญ่ → กราฟิกเห็นแค่ปุ่ม "ส่งตรวจ" · เก็บใน D1 (`prod_task_policy`) ไม่เพิ่ม schema Notion |
| ค่าตามประเภทงาน | ทุก Work Type = **ตรวจเมื่อขอ** (ค่าเริ่มต้น) · Admin เปลี่ยนบางประเภทเป็น "ต้องตรวจ" ใน `prod_config` ได้ทันทีถ้าพบปัญหาคุณภาพ |
| ตรวจย้อนหลัง | `self_approved` แยกจากการอนุมัติจริงใน audit · รายงานสัปดาห์ "งานที่ส่ง PM โดยไม่ผ่านตรวจ" แยกตามคน/ประเภทงาน ให้ COO |
| คำบนปุ่ม/สถานะ | ใช้บทบาท ไม่ใช่ชื่อคน ("ส่งตรวจ" / "รอตรวจ (CD)") · ผู้ตรวจมาจาก Role Reviewer (มีคนสำรองได้) · migration: "Sent to …" ทุกแบบ → InReview (§18.2) |
| สิ่งที่ไม่เปลี่ยน | **Done = PM ยืนยันส่งมอบ หรือโพสต์จริง** (D-082) ทุกกรณี · งาน `self_approved` แสดงใน "พร้อมส่งมอบ" ของ PM ทันที |

### 7.3 Resource Availability (D1 ต่อคนต่อวัน)
ยังไม่เริ่มวัน · กำลังทำ · ว่าง (แจ้งแล้ว) · **Unknown/Unconfirmed** (รวมกรณี sync ล้ม — ไม่โทษคน) · ติดทุกงาน · พัก/ลา/วันหยุด · ปิดวันแล้ว

#### 7.3a แจ้งลาล่วงหน้า (D-097 — COO อนุมัติ 2026-12-22)
> **ขยายโดย D-110 (COO 2026-12-23):** ปุ่มชื่อ **"แจ้งไม่อยู่"** มี 2 แบบ — **ลา** (ตามข้อด้านล่าง) และ **ประชุม / พบลูกค้า** (วัน + เวลาเริ่ม–จบ + หัวข้อสั้น ไม่บังคับ) · ใช้เมื่อไม่อยู่โต๊ะ ≥ 1 ชั่วโมง · กติกาป้าย Capacity Board / เตือนตอน assign / ไม่เปลี่ยนตัวเลข ใช้เหมือนลา (ป้ายแสดงช่วงเวลา) · หน้าเริ่มวันแสดงนัดของวันนั้น · Future: ดึงจาก Google Calendar
**วันนี้:** กราฟิกพิมพ์ "ลา" ลงช่องวันที่ในชีท → PM/Traffic เห็นแล้วไม่ assign วันนั้น (มีระบบวันลาของบริษัทแยกต่างหาก) · **ปิดชีทแล้วข้อมูลนี้หาย** (MG-6 ไม่ย้ายแถวลา) → ต้องมีที่แทน
- **แจ้งลา** ใน Production Hub: เลือกวัน (เต็มวัน/ครึ่งเช้า/ครึ่งบ่าย) → บันทึก D1 · แก้/ยกเลิกเองได้ · ไม่ใช่การอนุมัติลา (ระบบวันลาของบริษัทยังเป็นตัวจริง)
- **Capacity Board:** ป้าย "ลา" บนการ์ดคนในวันนั้น + ในรายการวัน −14…+7 · **ไม่เปลี่ยนตัวเลข/สี** (§8.2a)
- **ตอน assign:** งานที่วันวางแผน/Due Date ตรงวันลา → เตือน Traffic "A ลาวันนั้น" (เตือน ไม่บล็อก)
- **มีงานค้างในวันลา:** ป้าย "งานค้างระหว่างลา n" ให้ Traffic ตัดสินย้ายงาน (§7.4b) — ระบบไม่ย้ายเอง
- **วันลา:** หน้าเริ่มวัน/ปิดวันไม่ถาม · ไม่เตือน 17:30 · ไม่นับว่า "ไม่เริ่มวัน/ปิดวันไม่ครบ"
- **ย้ายข้อมูล:** วันลาในอนาคตที่พิมพ์ไว้ในชีท → ดึงเข้าเป็นแจ้งลาตอน MG-8 (ให้กราฟิกตรวจ)
- **Future:** ดึงจากระบบวันลาของบริษัทอัตโนมัติ ถ้ามีทางเชื่อม (ต้องรู้ชื่อระบบ) — ลดการกรอกซ้ำ

### 7.4 วันทำงานของกราฟิก — งานที่กำลังทำหลายงาน + เริ่มวัน/ปิดวัน (D-083 ฉบับใหม่ — ปรับตาม COO 2026-12-22, mock v3.3)
**เหตุผล (COO):** กราฟิกทำหลายงานพร้อมกันจริง (รอ AI ฯลฯ) · การบังคับเลือกเหตุผล ("รอ AI") ใช้ยาก · ต้องการให้เคลียร์สถานะทุกวัน และให้ส่งงานระหว่างวันมากขึ้น (ทีมมักดองงานไว้ส่งตอนเย็น เพราะกลัวโดนแก้/โดนงานเพิ่ม)
| ส่วน | กติกา |
|---|---|
| **งานที่กำลังทำ** | มีได้หลายงาน · กด Start งานไหนก็ได้ทุกเมื่อ ไม่ถาม ไม่พักงานเดิม ไม่ต้องบอกเหตุผล · **ยกเลิก Single Active, Paused, ปุ่มพัก/รอ AI** |
| **เช้า: เริ่มวัน** | หน้าแรกเมื่อเปิดระบบ · ระบบติ๊กงานค้าง + งานใกล้กำหนดส่งให้ · ติ๊ก = **ตั้งใจทำวันนี้** (แผน ไม่ใช่สัญญา) · mock v3.5 · กด "เริ่มวัน" ปุ่มเดียว · "ข้ามไปก่อน" ได้ (PM เห็นว่ายังไม่เริ่มวัน) · Start ครั้งแรก → Notion In progress |
| **ระหว่างวัน: ปุ่มบนการ์ด** | ปุ่มหลักปุ่มเดียว **"ส่งงาน"** (→ "ส่งตรวจ" / "ส่ง PM เลย" ตาม D-093) · ปุ่มรอง **"รอข้อมูล"** · เมนู ⋯ = คืนเข้าคิว (ถามยืนยัน) · แถบ "ส่งแล้ววันนี้ n จาก m" (เห็นเฉพาะตัวเอง ไม่มีจัดอันดับ) |
| **รอ CD ตรวจ** | การ์ดย้ายไปส่วน "รอ CD ตรวจ": `รอตรวจ · รอบ n · ส่ง HH:MM · เข้ารอบตรวจ HH:MM` · อนุมัติ → ออกจากรายการกราฟิก · ขอแก้ → กลับบนสุดของงานที่กำลังทำ + ป้าย `แก้ไข · รอบ n+1 · ความเห็น CD` · การ์ดมีประวัติ (ส่ง → ขอแก้ → ส่ง → อนุมัติ) · การนับรอบตาม §11 RQ5 |
| **รอบตรวจของ CD** | เช่น 11:00 · 14:00 · 16:00 (config) · แสดงบนหน้ากราฟิก "ส่งก่อนรอบ = ได้ผลภายในวันนี้" · ส่งหลังรอบสุดท้าย → รอบแรกของวันถัดไป · **ต้องให้ CD รับปากเวลา (COO ตกลงนอกระบบ)** |
| **เย็น: ปิดวัน** | ทุกงานที่กำลังทำต้องเลือก **ส่งงาน / ทำต่อพรุ่งนี้ / รอข้อมูล** (ตั้ง "ทำต่อพรุ่งนี้" ไว้ให้) → "ปิดวัน" · ≈ 15 วินาที · 17:30 เตือนคนที่ยังไม่ปิดวัน · เช้าวันถัดไป PM/Traffic เห็นใครปิดวันไม่ครบ |
| **ไม่ได้กดปิดวัน (ปิดจอไปเลย)** | ข้อมูลอยู่ที่ server ไม่หาย · 17:30 Push เตือน 1 ครั้ง · **23:59 ระบบปิดวันให้:** ทุกงานที่กำลังทำ = ทำต่อพรุ่งนี้ บันทึกว่า "ปิดอัตโนมัติ" · งานที่ทำเสร็จแต่ไม่ได้กดส่ง = ยังไม่ส่ง (CD/PM ไม่ได้รับ) · เช้าวันถัดไป: หน้าเริ่มวันขึ้นข้อความ "เมื่อวานยังไม่ได้ปิดวัน — มีงานไหนเสร็จแล้วไหม" (ส่งจากหน้านั้นได้เลย) · PM/Traffic เห็นรายชื่อคนที่ปิดอัตโนมัติ · รายงานสัปดาห์นับจำนวนครั้งต่อคน · ไม่ลงโทษในระบบ |
| **ทำไมไม่มีปุ่มพักแล้ว** | ปุ่มพักเคยมีไว้เพราะกติกาเดิมให้ "กำลังทำ" ได้ทีละงาน (ต้องพักงานเดิมก่อนเริ่มงานใหม่ + แยกเวลาทำจริงต่องาน) · เมื่อทำได้หลายงานและไม่จับชั่วโมงต่องาน ปุ่มพักจึงไม่จำเป็น |
| **นโยบายประกอบ (COO ประกาศ)** | ส่งงานเร็วไม่ทำให้ได้งานเพิ่ม (Traffic จ่ายงานตามแผน/คิว ไม่ใช่ตามคนที่ส่งก่อน) · รอบแก้ใช้ดูคุณภาพบรีฟ/กระบวนการ ไม่ใช่ประเมินคน |
| **สิ่งที่ยอมเสีย** | ไม่รู้ว่านาทีนี้มือทำงานไหน · ไม่มีชั่วโมงทำต่องาน (มีระยะเวลา Start → ส่ง) |
| **ตัดออกจาก MVP** | ปุ่ม "ส่งร่างให้ CD ดู" — ทีมไม่ได้ทำงานแบบนี้ เสี่ยงไม่มีคนใช้ → F-69 |

**Job ID บนทุกการ์ด (COO 2026-12-22):** ทุกการ์ดงานใน Production Hub (หน้ากราฟิก · รอ CD ตรวจ · รอข้อมูล · หน้ารายละเอียดของ PM · LINE/Push) แสดงเลขงานจาก Notion property **`Job Number`** (ชนิด formula — อ่านอย่างเดียว, โค้ด Capacity Board อ่านค่านี้อยู่แล้ว) · ค้นหางานด้วย Job Number ได้ · **คีย์ภายในยังเป็น Notion page id** (DI-1) เพราะค่า formula อาจเปลี่ยนตามข้อมูลต้นทาง · งานที่ Job Number ว่าง → แสดง "ยังไม่มีเลขงาน" ไม่ซ่อน · mock ใช้เลขสมมติแทน

#### 7.4b ย้ายงานให้กราฟิกคนอื่น (ข้อเสนอ — คำถาม COO 2026-12-22)
- **ใครย้ายได้:** Traffic/PM ผ่าน Capacity Board (เจ้าของ `Graphic Assignee` ตาม 14 §3) · กราฟิกย้ายเองไม่ได้ (ใช้ "คืนเข้าคิว" แทน)
- **ทันที:** Capacity Board เปลี่ยน assignee ใน Notion → เรียก invalidate (CC-5) → การ์ดหายจากคนเดิม ขึ้นที่คนใหม่ · ตัวเลข/สี Capacity ย้ายทันที · audit (ใคร ย้ายจากใคร ไปใคร เมื่อไร)
- **คนเดิม:** การ์ดหายพร้อมข้อความ "งานนี้ย้ายไปให้ <คนใหม่> แล้ว" · ถ้ากด Start/ส่งพร้อมกันพอดี → ระบบตรวจสดแล้วปฏิเสธด้วยข้อความเดียวกัน (`reassigned_before_start`, T43)
- **คนใหม่:** Push "ได้งานใหม่" · การ์ดพร้อมประวัติทั้งหมด (รอบ CD, ความเห็นที่ขอแก้, รอข้อมูลที่ค้าง) · Traffic ใส่ "ข้อความส่งต่อ" ได้ (ไม่บังคับ) เช่น ไฟล์งานอยู่ไหน
- **ตามสถานะตอนย้าย:** อยู่ในคิว → เข้าคิวคนใหม่ · กำลังทำ → เข้า "งานที่กำลังทำ" ของคนใหม่ (เวลา Start ของคนเดิมปิดเป็น "ย้ายงาน") · รอ CD ตรวจ → การตรวจเดินต่อ ผลไปที่คนใหม่ · รอข้อมูล → ยังรออยู่ ผลจาก PM ไปที่คนใหม่
- **รอบตรวจไม่รีเซ็ต** — รอบเป็นของงาน ไม่ใช่ของคน · รายงานแสดงว่ามีการย้ายงาน
- **ไฟล์งาน:** ระบบไม่ย้ายไฟล์ให้ — ใช้ลิงก์บรีฟ/ลิงก์ชิ้นงานที่อยู่บนการ์ด + ข้อความส่งต่อ

#### 7.4a รอข้อมูล (แทนคำว่า Blocked/ติดปัญหา — COO 2026-12-22)
- **ใช้เมื่อ:** ทำต่อไม่ได้เพราะรอบางอย่างจากคนอื่น · กดได้ทุกเวลา · แตะเลือก: **บรีฟ · ไฟล์/ข้อมูลลูกค้า · คำตอบ PM · อื่น ๆ (พิมพ์สั้น ๆ)** · การ์ดแสดง `รอข้อมูล · ไฟล์ลูกค้า · ตั้งแต่ 10:20` อยู่ในส่วน "รอข้อมูล" จนกว่าจะปิดเรื่อง (ไม่ใช่ "ทำต่อพรุ่งนี้")
- **แจ้ง PM (Phase 2 — ไม่แตะ PM Task Status Board):** ① Web Push ไปที่ PM เจ้าของ Project ทันที (gem-edge) · ② แตะแล้วเปิด**หน้ารายละเอียดงานใน Production Hub** มีเหตุผล + ปุ่ม **"ส่งข้อมูลแล้ว"** + ช่องฝากข้อความ (ไม่บังคับ) · ③ ยังไม่ปิดข้ามคืน → ขึ้นใน LINE Morning Brief ของ PM · ไม่ส่ง LINE กลุ่ม
- **ปิดเรื่อง:** PM กด "ส่งข้อมูลแล้ว" หรือกราฟิกกด "ทำต่อ" → กลับเข้างานที่กำลังทำ + แจ้งกราฟิก
- **Capacity Board:** ป้ายบนการ์ดคน "รอข้อมูล n" เท่านั้น — **ไม่ใส่เรื่องรอข้อมูลในแถบ "ต้องจัดการ"** (แถบนั้นยังไม่มีในระบบจริง — เป็นข้อเสนอ §5 สำหรับงานของ Traffic)
- **รายงาน:** ความล่าช้าบันทึกว่า "รอข้อมูล: <เหตุผล>" ไม่นับเป็นความล่าช้าของกราฟิก
- **Phase 3:** PM Workspace (D-088 · ยังไม่ออกแบบ UI) ดึงข้อมูลชุดนี้ไปแสดงในส่วน Action Required — ข้อมูลเก็บใน D1 ตั้งแต่ Phase 2 (D-095)
- กลไกภายใน: state machine เดิมยังใช้ชื่อ Blocked ภายใน · คำบนหน้าจอ = "รอข้อมูล"

### 7.5 `Production Stage` (mirror ใน Notion — IR-2)
select: Queued · Active · Paused · Blocked · In Review · Revision · Approved · Delivered — **sync เขียนอย่างเดียว** (คนแก้จะถูกทับรอบถัดไป, ระบุใน description ของฟิลด์) · ไม่มี Make.com/ระบบอื่นเขียน · ใช้ใน Notion views และรายงาน PM

### 7.6 ความหมายวันที่ (IR-8 · Review #14)
| วันที่ | ฟิลด์ | ความหมาย | ใช้ทำอะไรใน MVP |
|---|---|---|---|
| Delivery Deadline | `Due Date` | วันส่งงานผลิต | exception "เสี่ยงไม่ทัน", มุมมอง PM |
| แผนทำงาน | `Scheduled Date` (ใหม่) | วันที่วางให้กราฟิกทำ | ลำดับคิว, ช่วงนับ capacity |
| วันเผยแพร่ | วันโพสต์ใน Content Planner | วันโพสต์ | Content Planner เท่านั้น |

**ข้อเท็จจริง [Confirmed จากโค้ด]:** Calendar Import ใช้ค่าเดียวกันเป็นทั้ง `Due Date` ของงานผลิตและวันโพสต์ → งานจากช่องทางนี้ `Due Date` = วันโพสต์ (ช้ากว่าวันส่งงานจริง)
**กติกาชั่วคราว MVP (ไม่เปลี่ยนความหมาย `Due Date`, ไม่เพิ่ม schema นอกจาก `Scheduled Date` ที่ขออยู่แล้ว):**
1. Calendar Import ตั้ง `Scheduled Date` = วันโพสต์ − **lead time** (`prod_config`, ค่าเริ่มต้นต้องตัดสิน — Q9) · ข้ามวันหยุดตามปฏิทินใน `prod_config`
2. งานที่มีอยู่แล้ว: backfill `Scheduled Date` ด้วยกติกาเดียวกันในขั้น 2 (dry-run + PM ยืนยัน) · นับจำนวนงานที่กระทบในขั้น 1 (Inventory)
3. capacity และลำดับคิวใช้ `Scheduled Date` ก่อน `Due Date` (§8.2) · exception "เสี่ยงไม่ทัน" ของงานที่มี `Scheduled Date` จาก Calendar Import ใช้ `Scheduled Date`
4. การเปลี่ยน `Due Date` ให้เป็นวันส่งงานจริง (F-68) = Future — เลื่อนได้ (§23)

### 7.7 Content Planner → Lifecycle (Review #11 — v3.1)
**หลักการ (IR2-C1):** Internal Approved = ผ่านตรวจภายใน **ไม่ใช่หลักฐานส่งมอบ** · หลักฐานส่งมอบมี 2 แบบเท่านั้น: PM ที่มีสิทธิ์กดยืนยัน หรือโพสต์จริง (Posted)
**ผลกระทบถ้าหยุด W5 เฉย ๆ:** งานจาก Calendar Import ที่โพสต์แล้วจะค้าง In progress → capacity สูงเกินจริง (สีเพี้ยน) · การ์ด PM Board รก · Morning Brief/Missing Deadline (Make) แจ้งงานที่โพสต์ไปแล้ว → **ไม่หยุด แต่เปลี่ยนทาง**
| สถานะโพสต์ | To-Be | กติกา |
|---|---|---|
| Draft | ไม่ทำอะไร | **ไม่ย้อน `Status`** (เดิมดีดกลับ Not started) |
| Review / Revision / Approved / Ready | ไม่ทำอะไร | สถานะงานผลิตมาจาก Production Hub (Start → In progress) |
| Scheduled | ไม่ทำอะไร | ตั้งเวลาโพสต์ ≠ ส่งมอบ (IR2-C1) · แสดง "รอโพสต์" ในมุมมอง PM |
| Posted | `confirmDelivery` (source = content_planner, หลักฐาน = การโพสต์) | ปิด Done เมื่อ **เงื่อนไขพร้อมส่งผ่าน** (execution Approved · หรือไม่มี execution และ Review Policy = ไม่ต้องตรวจ) · ไม่ผ่าน → ไม่เปลี่ยน `Status` + รายการ "โพสต์แล้วแต่งานผลิตยังไม่ผ่านตรวจ" ใน "ต้องจัดการ" ของ PM |
| Cancelled | comment ในงาน (คงเดิม) | ไม่ปิดอัตโนมัติ · PM ตัดสิน |
ล้มเหลว (เน็ต/เซอร์วิสล่ม) → Content Planner เก็บคิวลองใหม่ + log (ไม่ทำให้การโพสต์ล้ม) · re-paste Content Planner ตอน implement

### 7.8 Production Hub ↔ Content Planner Integration (D-094 — COO 2026-12-22, อยู่ใน MVP)
เหตุผล (COO): Production Hub มาแทนชีทกราฟิก → ต้องเป็นจุดเชื่อมกับ Content Planner (วันนี้ชีทกับ Content Planner ไม่เชื่อมกัน ทำให้ PM ได้เตือน "ยังไม่พร้อม" ทั้งที่กราฟิกเสร็จแล้ว และสถานะ Notion สลับไปมา)
ผูกด้วย `NotionTaskId` ที่ Content Planner เก็บอยู่แล้ว (งานจาก Calendar Import) · ไม่มีการจับคู่ด้วยชื่อ · ทุกการเรียกผ่าน outbox (retry, ไม่ทำให้ฝั่งใดล้ม) + audit
| # | เหตุการณ์ | ทิศทาง | ผล (ข้อเสนอ — ยืนยันใน Q10) |
|---|---|---|---|
| CPI-1 | กราฟิก **อนุมัติแล้ว** | Production Hub → Content Planner | ใส่ลิงก์ชิ้นงานใน `MediaUrl` (ถ้าว่าง) + ป้าย "กราฟิกพร้อม" · **ไม่เปลี่ยนสถานะโพสต์เอง** (ลูกค้ายังต้องตรวจโพสต์ใน Content Planner) · ข้อความเตือน 2 วัน/1 วันเปลี่ยนเป็น "กราฟิกพร้อมแล้ว — รอ PM ตั้งพร้อมโพสต์" |
| CPI-2 | ลูกค้า/PM ตั้ง **Revision** ใน Content Planner หลังกราฟิกอนุมัติแล้ว | Content Planner → Production Hub | เปิดรอบแก้ (Approved → Revision, Round+1) + feedback จาก comment ลูกค้า → เข้าคิวกราฟิกบนสุดของ Priority เดิม |
| CPI-3 | **Posted** | Content Planner → Lifecycle | Done (§7.7) |
| CPI-4 | วันโพสต์ / เปลี่ยนวันโพสต์ | Content Planner → Production Hub | แสดงบนการ์ดงานของกราฟิก + คำนวณ `Scheduled Date` ใหม่ (§7.6) + แจ้ง Traffic ถ้าวันใหม่กระชั้นกว่าเดิม |
| CPI-5 | กราฟิกกำลังทำ / รอตรวจ / ติด | Production Hub → Content Planner | แสดงสถานะงานกราฟิกในการ์ดโพสต์ (อ่านอย่างเดียว) ให้ PM เห็นโดยไม่ต้องถามกราฟิก |
AC: **T44** (ใหม่) — CPI-1…CPI-5 ทำงานบน staging · ไม่มีการเปลี่ยนสถานะโพสต์อัตโนมัติ · ล้มแล้ว retry ไม่กระทบการโพสต์/การทำงานกราฟิก · งานที่ไม่ผูก Content Planner ไม่ได้รับผลกระทบ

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

### 8.2 สูตรใหม่ (MVP) — ความหมายเดิม แหล่งข้อมูลใหม่ (v3.1: ครบทุกกติกาของโค้ดเดิม)
| # | กติกา | โค้ดเดิม [Confirmed] | สูตรใหม่ |
|---|---|---|---|
| C1 | หน่วย | แถวในชีท | **งาน** ใน Notion (`Graphic Assignee` = คนนั้น, `Status` ≠ Done) |
| C2 | วันที่ใช้ | วันในแถว (= Due Date ตอน assign) | `Scheduled Date` ถ้ามี มิฉะนั้น `Due Date` |
| C3 | ไม่มีวันที่ | ข้ามแถว (ไม่นับ) | **ไม่นับ** + ป้าย "ไม่มีวันที่ n" ให้ Traffic (ไม่หายเงียบ) |
| C4 | ช่วงนับ (สี) | วันที่ ≥ วันนี้ − 14 · ไม่มีเพดานอนาคต | เหมือนเดิม |
| C5 | สถานะที่นับ | Check ≠ Done/Cancelled (นับรอตรวจ/มีปรับแก้) | นับ Queued · Active · Paused · Blocked · InReview · Revision · ไม่มี execution · **ไม่นับ Approved/Delivered** (= Check "Done" เดิมซึ่งกราฟิกใช้เมื่อผ่านตรวจ) |
| C6 | คนที่นับ | 7 ชื่อใน `NAMES` (ฮาร์ดโค้ด) | แถว `active` ใน `prod_member_map` · งานที่ assignee ไม่อยู่ในตาราง → E9 (ไม่หายเงียบ) |
| C7 | รายการบนการ์ด | −14 … +7 แยก "วันนี้" / "ช่วงนี้" | เหมือนเดิม (วันนี้ = วันที่ C2 ตรงวันนี้) |
| C8 | สี | ≤ 3 เขียว · 4–8 เหลือง · > 8 แดง | เหมือนเดิม — เปลี่ยนเกณฑ์ต้องอนุมัติแยก |
**ข้อมูลประกอบใหม่ (ไม่เข้าสูตร):** Active อะไร · รอตรวจ n · ติด n · พัก n · บรีฟไม่พร้อม n · สถานะคน · "จัดสรรใหม่ได้" = งาน InReview/Blocked ที่ยังถูกนับ → Traffic ตัดสินเอง
**Golden test (T28):** ชุดข้อมูลสมมติ 12 กรณี (มี/ไม่มีวันที่ · อดีต −15/−14 · อนาคต +30 · ทุก execution state · assignee ไม่อยู่ใน map · งาน 1 งาน = 3 แถวในชีท) คำนวณผลที่ต้องได้ไว้ล่วงหน้าทั้งสูตรเดิม (`getCapacityData_` จริง) และสูตรใหม่ · ความต่างทุกกรณีต้องตรงกับตาราง §8.3

### 8.2a Planned Workload ≠ Resource Availability (Review #2)
- **สี/ตัวเลขบนการ์ด = Planned Workload เท่านั้น** (C1–C8)
- Availability (§7.3: ลา, Unknown, ปิดวัน, ติดทุกงาน) แสดงเป็น**ป้ายแยก**บนการ์ด · **ไม่เปลี่ยนตัวเลขหรือสี**
- ลาแต่มีงานค้างในช่วงลา → ป้าย "งานค้างระหว่างลา n" ใน "ต้องจัดการ" ของ Traffic (Traffic ตัดสินย้ายงาน — ระบบไม่ย้ายเอง)
- Unknown (sync ล้ม/ไม่ยืนยัน) = แสดง "ไม่ทราบสถานะ" ไม่โทษคน · ไม่ถือว่าว่าง

### 8.3 ทำไมตัวเลขจะไม่เท่าเดิม และจัดการอย่างไร
| สาเหตุความต่าง | ทิศทาง | จัดการ |
|---|---|---|
| ชีทนับแถว Notion นับงาน | ใหม่ ≤ เดิม | วัดใน Shadow run |
| งานที่พิมพ์ลงชีทตรง (ไม่มีใน Notion) | ใหม่ < เดิม | Inventory + backfill ก่อน (§18) |
| งานที่ Cancelled ในชีทแต่ใน Notion ยังไม่ Done | ใหม่ > เดิม | PM ปิดใน Inventory |
| วันที่ในชีทถูกแก้เองไม่ตรง Due Date | ต่างได้ทั้งสองทาง | ใช้ `Scheduled Date` |
| งานไม่มีวันที่ / assignee ไม่อยู่ใน map | ใหม่ = เดิม (ไม่นับทั้งคู่) | ป้าย "ไม่มีวันที่ n" · E9 |
| Calendar Import: `Due Date` = วันโพสต์ | ใหม่ ≈ เดิม เมื่อมี `Scheduled Date` | §7.6 |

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

### 9.3 ใครรับผิดชอบ (Review #3 — v3.1)
| ขั้น | ผู้รับผิดชอบ | ระบบทำอะไร |
|---|---|---|
| ทำบรีฟให้พร้อม (ลิงก์ + Due Date + Work Type + Project) | **PM ของงาน** ก่อนขอ assign | Capacity Board ฟอร์มสร้างงานแสดงสิ่งที่ขาด |
| ตรวจตอน assign | **Traffic** | assign งานที่บรีฟไม่พร้อม = **เตือน ไม่บล็อก** + บันทึก "assign ทั้งที่บรีฟไม่พร้อม" ใน audit |
| รับ Blocker "บรีฟไม่ครบ" | `Owner` ของ Project **1 คน → คนนั้น** · **0 หรือ > 1 คน → Traffic** (ส่งต่อให้ PM ที่ถูกต้องได้ 1 คลิก) · ยังไม่มี Role Traffic (D-086) → AD | `owner_member_id` ใน `prod_blockers` · ไม่มีผู้รับ = E5 ทันที |
| ปิด Blocker | ผู้รับ Blocker / PM / Traffic | งานกลับสถานะเดิม (Queued/Paused) · Deadline ไม่เปลี่ยน |
ตัวชี้วัด pilot: "assign ทั้งที่บรีฟไม่พร้อม" และ Blocker "บรีฟไม่ครบ" ต่อสัปดาห์ (ดูว่ากติกาก่อน assign ใช้ได้จริง)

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
| RQ2 | การ์ด LINE "งานรอตรวจ" (ชิ้นงาน, คนทำ, รอบ, เวลาส่ง) | **คง (D-114)** | ส่งจาก `gem-edge` (§12) ด้วย OA สำรองของ Review Queue **ส่ง 1:1 ถึง Reviewer** (ไม่ส่งกลุ่ม — quota Free) ข้อมูลเท่าเดิม + เลขงาน, แบรนด์, ลิงก์ไฟล์, ลิงก์เปิดหน้า "รอตรวจ" |
| RQ3 | ปุ่ม "อนุมัติ / มีปรับแก้" ใน LINE | **คง (ปรับ D-092 ฉบับ COO 2026-12-23)** | คงปุ่ม อนุมัติ / ขอแก้ บนการ์ด LINE · ระบบตรวจตัวตน LINE ว่าเป็น Reviewer (กลไกเดียวกับ D-091) — คนอื่นกด → "เฉพาะผู้ตรวจที่ได้รับสิทธิ์" ไม่บันทึก · ความเห็นตอนขอแก้ไม่บังคับ (CD ให้ในแชทได้ → บันทึก "ความเห็นอยู่ในแชท") · + ปุ่ม "เปิดดู" (ไม่บังคับ) · CD ยังตรวจจากหน้าคิวงาน (แท็บ "รอตรวจ", RQ8) ได้เหมือนเดิม — สองช่องทางเขียนข้อมูลชุดเดียว กดก่อนได้ก่อน อีกช่องแสดง "ตรวจแล้วโดย …" · ผลขึ้นหน้ากราฟิก (Push) + LINE กลุ่ม + Notion `Production Stage` ≤3 นาที |
| RQ4 | ตอบกลับผลตรวจพร้อมเวลาที่ใช้ตรวจ | **คง (D-114)** | CD ได้ข้อความตอบ (reply ไม่กิน quota) ผล + เวลารอตรวจ · Graphic และ PM ได้ Web Push · สรุป 09:30/17:00 = Web Push ไม่ส่ง LINE |
| RQ5 | นับรอบแก้ (Round) | **คง** | `prod_reviews.round` |

**พบ (อ่านโค้ด 2026-12-22): ระบบเดิมนับรอบ 2 ที่ ด้วยกติกาต่างกัน** — (ก) ชีทสถานะของ Review Queue (trigger ทุก 1 นาที) +1 เมื่อสถานะเดิมเป็น "มีปรับแก้" แล้วส่งใหม่ · (ข) คอลัมน์ Revision Round ใน Master +1 ทุกครั้งที่ส่งตรวจซ้ำจากสถานะใดก็ได้ที่ไม่ใช่ "รอรีวิว" (รวมหลังอนุมัติแล้ว) → ตัวเลข 2 ที่ไม่ตรงกันได้ = สาเหตุที่ COO เห็นว่า "ตีไปตีมา" · **Production Hub:** นับที่เดียว (`prod_reviews.round` ใน D1, transaction เดียวกับปุ่ม) · รอบ = จำนวนครั้งที่ส่งตรวจ ต่อจาก "ขอแก้" ของ CD เท่านั้น · CD มี 2 ปุ่ม อนุมัติ/ขอแก้ (ต้องมีความเห็น) · ลูกค้าขอแก้หลังอนุมัติ = ตัวนับแยก `client_round` (CPI-2) · ร่าง/ความเห็นนอกรอบไม่นับ · migration: งานที่ค้างอยู่ตอน cutover ใช้ค่าจาก Master เป็นรอบเริ่มต้น (MG) · สูตร/คอลัมน์ในชีทเลิกใช้หลังผ่าน gate §12.4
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

### 12.4 LINE Continuity Gate (Review #9 — v3.1)
| ช่วง | LINE ของ Review Queue เดิม | LINE จาก `gem-edge` | Morning Brief ของ PM (Make M1) |
|---|---|---|---|
| Build | ทุกคน (เหมือนวันนี้) | staging เท่านั้น (กลุ่มทดสอบ) | คงเดิม |
| Pilot | ทุกคนที่ยังใช้ชีท | เฉพาะงานของคน pilot (แหล่งต่างกัน → ไม่ซ้ำ) | คงเดิม |
| ทั้งทีม | **ยังเปิด** (สำรอง) แต่ไม่มีงานใหม่เข้าเพราะชีทล็อก | ทุกคน | ปุ่มเปลี่ยนเป็นเรียก service (§4.1 M1) |
| **ปิด Review Queue LINE** | ได้เมื่อ **ผ่าน gate ครบ:** ① T23 ผ่าน UAT (Reviewer + COO ลงชื่อ) ② **10 วันทำการติดกันไม่มีแจ้งตก** (แจ้งตก = Submit ที่ไม่มีข้อความกลุ่มภายใน 5 นาที — วัดจาก `prod_events` เทียบ outbox) ③ สรุป 09:30/17:00 ส่งครบทุกวันในช่วงเดียวกัน | ช่องหลัก | — |
ไม่ผ่าน gate → ขยายช่วงคู่ขนานทีละ 5 วันทำการ (ไม่ต้องตัดสินใหม่) · ย้อนกลับใช้ §19.5 · โควตา LINE OA ตรวจด้วย scenario ตรวจโควตาที่มีอยู่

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
| DI-3 | `Status` มีผู้เขียน 10 ทาง ไม่ตรวจ transition (รวมปุ่ม LINE ของ PM และ Meeting Agent แก้งานเดิม) | [14 §2](14_STATUS_OWNERSHIP_MATRIX.md), §4.1 | Lifecycle Service จุดเดียว (§6.2) · W5/M1 → `confirmDelivery` · Meeting Agent ไม่ส่ง `Status` · ปิด M2–M5 |
| DI-4 | ลิงก์บรีฟอยู่ในชีทเท่านั้น | `writeToPersonSheet_` | `Brief Link` + ย้ายข้อมูล (§9) |
| DI-5 | กดซ้ำ / สองแท็บ / เน็ตหลุดแล้วส่งซ้ำ | — | `request_id` UNIQUE · `version` ต่องาน · PK `prod_active` |
| DI-6 | ตัวตนคนไม่ตรงกัน: ชื่อใน `Graphic Assignee` (select) ≠ ชื่อชีท ≠ บัญชี login | `NAMES` ฮาร์ดโค้ด | ตาราง `prod_member_map` (assignee option ↔ member id ของ Task Hub) ตั้งใน Inventory · งานที่ assignee ไม่อยู่ในตาราง → E9 ไม่ถูกเงียบ |
| DI-7 | Notion ถูกแก้มือ (ย้ายคน, ลบ, Done) ขณะงาน Active | Notion เปิดให้แก้ | sync ทุก 2 นาที: ย้ายคน → ปิด session `reassigned` + แจ้งสองคน · ลบ/Done → `closed_by_planning` |
| DI-8 | D1 กับ Notion ต่างกันเงียบ ๆ | — | **Reconciliation รายวัน 07:30**: งานเปิดใน Notion ↔ `prod_execution` (ขาด/เกิน/สถานะขัด เช่น Notion Done แต่ D1 Active) → รายการใน "ต้องจัดการ" ของ Admin + สรุปเช้า |
| DI-9 | `Production Stage` ถูกแก้มือ / ล้าหลัง | — | sync เขียนทับ · reconciliation ตรวจ · outbox ล้ม → E9 |
| DI-10 | ข้อมูล D1 หาย/เสีย | D1 เป็นที่เก็บธุรกิจครั้งแรก | D1 Time Travel (ย้อนได้ 30 วัน) + export รายเดือนเป็นไฟล์ส่วนตัว (ไม่ commit) + **staging แยก (Q6)** · migration ทดสอบบน staging ก่อน |

### 14.2 กติกาเขียนข้อมูล
1 ฟิลด์ = 1 เจ้าของ ([14 §4](14_STATUS_OWNERSHIP_MATRIX.md)) · ตอบ "บันทึกแล้ว" หลัง D1 commit เท่านั้น · แยกข้อความ "บันทึกแล้ว" กับ "ซิงก์กับแผนงานแล้ว" · outbox idempotent ด้วย event id · ทุก override มีเหตุผล + audit · bulk = วนเรียก service เดียวกับทีละงาน

### 14.3 Concurrency · Ordering · Stale Cache (Review #4 — v3.1)
| # | ปัญหา | กติกา | AC |
|---|---|---|---|
| CC-1 | **Atomic transition** | 1 การกด = 1 D1 batch (execution + active + session + event + outbox) · ล้ม = ไม่มีอะไรเปลี่ยน | T1–T3 |
| CC-2 | **Idempotency** | `request_id` UNIQUE ใน `prod_events` · outbox ใช้ event id เป็นคีย์ dedupe ฝั่ง service | T3 |
| CC-3 | **Concurrent update ใน D1** | `version` ต่องาน: คำขอส่ง version ที่เห็น → ไม่ตรง = 409 "มีการเปลี่ยนแปลง โหลดใหม่" | T2 |
| CC-4 | **Outbox ordering** | `prod_outbox.seq` ต่อ `task_id` · worker หยิบเฉพาะ seq ต่ำสุดที่ยังไม่เสร็จของแต่ละงาน · รายการหลังรอรายการก่อน (ล้ม → ทั้งงานรอ, งานอื่นไม่รอ) · `kind=stage` รวมเหลือค่าล่าสุด (mirror) · `kind=lifecycle` ไม่รวม ส่งครบตามลำดับ · ค้าง > 30 นาที → E9 | **T31** |
| CC-5 | **Stale assignment cache** (ปรับ IR2-C4 — ปิดช่องว่างช่วงแคช < 2 นาที) | ① **Invalidate ทันที:** assign/relocate/unassign/Done ใน Capacity Board แจ้ง Worker ทันที (`/prod/invalidate`, scoped key) → แคชงานนั้นถูกล้างก่อนตอบผู้ใช้ ② **ตรวจสดเสมอเมื่อ Start/Resume:** แคช > 2 นาที → ตรวจสด **ก่อน** commit · แคช ≤ 2 นาที → commit ทันที (ปุ่มยังเร็ว) แล้วตรวจสด **ภายใน 30 วินาที** · พบว่าถูกย้าย/ปิดแล้ว → ปิด session `reassigned_before_start` (ไม่นับเวลา) + แจ้ง Graphic "งานนี้ถูกย้ายไป … แล้ว" + แจ้ง Traffic ③ ดึงสดไม่ได้ → อนุญาต + `unverified` → reconciliation ④ คนใหม่ Start พร้อมกัน → Active เป็นของ assignee ปัจจุบันเท่านั้น | **T32, T43** |
| CC-6 | **ชนกับคนแก้ Notion / ช่องทางอื่น** | Lifecycle Service รับ `expected_status` (+ `expected_last_edited` เมื่อมี) → GET → ไม่ตรง = **conflict**: ไม่ PATCH · outbox หยุดรายการนั้น (ไม่ retry วน) · เข้ารายการ "ต้องจัดการ" ของ PM พร้อมค่าทั้งสองฝั่ง | **T33** |
| CC-7 | **คำขอพร้อมกันที่ service** | `LockService` ครอบ GET→ตรวจ→PATCH ของคำขอเดียว (ปริมาณต่ำ ≈ < 200/วัน) · bulk = วนทีละงานใต้ lock เดียวกัน | T20 |

---

## 15. D1 Data Model · Integration · API

### 15.1 ตาราง (migration `0003_production.sql` — ไม่แตะตารางเดิม)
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
| `prod_outbox` | `id`, `kind` (lifecycle/stage/notify/line), `task_id`, **`seq`** (ต่องาน), `payload_json`, `attempts`, `next_at`, `done_at`, `error`, `conflict` | UNIQUE(`task_id`,`seq`) · ลำดับตาม §14.3 CC-4 |
| `prod_reconcile` | `run_at`, `kind`, `task_id`, `detail`, `resolved_at` | ใหม่ v3 (DI-8) |
| `prod_config` | `key`, `value` | เวลางาน, วันหยุด, เกณฑ์, สีอายุคิว, `review_policy.<work_type>` (§7.2a), lead time Calendar Import (§7.6) |
**ไม่เก็บ:** ชื่องานถาวร · บรีฟ · ไฟล์ · ข้อมูลลูกค้า · อีเมล · session token

**PH-1 ที่สร้างจริง (2026-12-23, `gem-edge/migrations/0003_production.sql`):** `prod_execution` (state ตาม D-083: queued · active · blocked · in_review · revision · approved · delivered · closed — ไม่มี Paused/Single Active จึงไม่มี `prod_active`/`prod_sessions`) · `prod_events` (audit + `request_id`) · `prod_outbox` (`seq` ต่องาน) · `prod_blockers` · `prod_config` (รายชื่อ reviewer / traffic / ผู้รับแจ้งเตือนโควตา — member id เท่านั้น) · `usage_daily` (D-106) · ตารางที่เหลือ (`prod_task_cache`, `prod_member_day`, `prod_member_map`, `prod_exceptions`, `prod_reconcile`) มากับ PH-2/PH-3/PH-6/PH-11 · ทุก query มี index — เทสต์ตรวจ query plan (FE-3)

**PH-2 ที่สร้างจริง (2026-12-23):** `0004_prod_sync.sql` = `prod_task_cache` (+ `full_day` สำหรับ reconcile) · sync state เก็บใน `prod_config` key `sync.state` (ไม่มีตาราง `prod_reconcile` แยก) · `Graphic Assignee` (ชื่อเล่น) → member id จับคู่ที่ Capacity Board จาก GEM Team Member `ชื่อเล่น` (ไม่มี `prod_member_map` — คนที่จับคู่ไม่ได้แสดงใน `/prod/sync-health`)

**PH-3 ที่สร้างจริง (2026-12-23, ส่วนที่ 1):** `0005_prod_day.sql` = `prod_member_day` (เริ่มวัน/ข้าม/ปิดวัน + `close_mode` manual/auto) · `prod_cleanup` (D-108: คำตอบกราฟิก done/doing/not_mine + การตัดสินของ PM) · งานเก่า = เปิดอยู่ ไม่อยู่ระหว่างตรวจ และ Due Date ก่อน `cleanup.day` หรือไม่มี Due Date และเข้าระบบก่อนวันนั้น (`cleanup.day` ตั้งใน `prod_config` ต่อ environment = วันเปิดใช้ · ไม่ตั้ง = ไม่มีหน้าเคลียร์) · รอบตรวจ CD = `review.rounds` (ค่าเริ่ม 11:00,14:00,16:00) · ปิดอัตโนมัติ = cron หลังเที่ยงคืน (เวลาไทย) ปิดวันที่เริ่มแล้วแต่ยังไม่ปิด · outbox kind ใหม่ `due` → `prodLifecycle` เขียน `Due Date`

**PH-3 ส่วนที่ 2 (2026-12-23):** `0006_prod_capture_away.sql` = `prod_capture` (D-109: งานแทรก + การยืนยันของ PM) · `prod_away` (D-110: ลา full/am/pm หรือประชุม start–end ต่อวัน) · index `prod_task_cache(member_id)` · API `/prod/capture` `/prod/capture-decide` `/prod/away` · Capacity Board `prodCapture` (edge key: สร้างงาน In progress ให้กราฟิก ใน Bot Inbox ของ PM ที่เลือก) + `prodLifecycle unassign` + `prodQueue` full ส่งรายชื่อ PM (`prod_config pm.list`) · staging ไม่เขียน Notion → งานแทรกอยู่ใน D1 (`dry-…`) จนถึง full sync วันถัดไป · ป้ายไม่อยู่ใน Capacity Board + เตือนตอน assign = PH-5

**PH-4 ที่สร้างจริง (2026-12-24, COO อนุมัติ mock):** แท็บ **"รอตรวจ"** แทนหน้าเว็บ Review Queue เดิม (§11 RQ8–RQ10, RQ14) · `gem-edge/src/prodreview.js` = `/prod/review-list` (รอตรวจ · ส่งกลับให้แก้ · อนุมัติวันนี้; ลิงก์ไฟล์จาก submit ล่าสุด เฉพาะ https) + `/prod/deliver` (PM ยืนยันส่งมอบหลายงาน = transition `deliver` ทีละงาน → Notion Done) · action ใหม่ `unapprove` (ยกเลิกการอนุมัติของตัวเอง ภายใน 5 นาที และต้องยังไม่มีอะไรเกิดต่อ) · ตรวจซ้ำได้คำตอบ "งานนี้ตรวจแล้ว (อนุมัติ/ขอแก้ HH:MM)" · ไม่มี migration · ครบกับหน้าเดิม: 4 ตัวนับ (+ เพิ่มวันนี้, งานที่รอนานสุด), เรียง 3 แบบ (งานเร่งก่อน = ชื่อมี "ด่วน/เร่ง" แบบเดิม · งานเก่าก่อน · กำหนดส่งใกล้ก่อน), สีอายุคิว 2/4 ชม. (`prod_config` `review.age` = "120,240") + คำอธิบายสี, รอทีมแก้ X, รีวิวใช้เวลา X, Undo · **ต่างจากเดิมโดยตั้งใจ (COO 2026-12-24):** อนุมัติงานที่อยู่ "มีปรับแก้" ไม่ได้ — กราฟิกต้องกดส่งใหม่ · ขอแก้ต้องพิมพ์ความเห็นหรือติ๊ก "แจ้งในแชท LINE แล้ว" · **แท็บตามบทบาท:** Reviewer เข้า "รอตรวจ" เป็นหน้าแรก · PM/Traffic เข้า "รอ PM ยืนยัน" (มีส่วน "อนุมัติแล้ว รอส่งมอบ" + "ลูกค้าขอแก้" = `reopen`) · "งานของฉัน" แสดงเฉพาะคนที่มีงานของตัวเอง (CD ไม่ถูกถามเริ่มวัน) · ยังไม่ทำ: การ์ด LINE อนุมัติ/ขอแก้ + สรุป 09:30/17:00 (PH-7) · เมนู Hub แทน "GEM คิวงาน" (PH-9 หลังผ่าน gate §12.4)

**PH-7 ที่สร้างจริง (2026-12-24, D-114, COO อนุมัติ mock v2):** `gem-edge/src/prodnotify.js` = แถว `notify` ใน outbox: ส่งตรวจ → **การ์ด LINE 1:1 ถึง Reviewer** (OA สำรองของ Review Queue — ระบบเดิมใช้ OA หลักต่อ, secrets `LINE_RQ_*`, เปิดด้วย `PROD_LINE = "on"`) หน้าตาตามการ์ดเดิม (หัวเขียว · ชิ้นงาน/คนทำ/แบรนด์/กำหนดส่ง/ส่งเมื่อ · ป้ายด่วน/รอบ · เปิดไฟล์ · ปุ่ม "มีปรับแก้" แดง / "อนุมัติ" เขียว) · อนุมัติ/ขอแก้/ข้อมูลส่งแล้ว/ลูกค้าขอแก้/งานใหม่ → **Web Push** ถึงกราฟิก, อนุมัติ → PM (Traffic) "พร้อมส่งลูกค้า" (เงียบ 20:00–08:00 และเสาร์–อาทิตย์) · **09:30 จ–ศ** การ์ด "งานรอรีวิวเช้านี้" ถึง Reviewer (ไม่มีงานรอ = ไม่ส่ง) · `gem-edge/src/linereview.js` = webhook ของ OA นี้ (`POST /line/webhook` ตัวเดิม, รู้ว่าเป็น OA ไหนจาก signature): ปุ่มการ์ด → transition เดียวกับเว็บ (กันกดซ้ำ, "งานนี้ตรวจแล้ว", การ์ดรอบเก่า → "มีรอบใหม่แล้ว") · ตอบด้วย reply (ไม่กิน quota) · อนุมัติแล้วมีปุ่มด่วน "ยกเลิกการอนุมัติ" 5 นาที · มีปรับแก้ → ข้อความถัดไปของ CD ภายใน 10 นาที = ความเห็นถึงกราฟิก (หรือกด "แจ้งในแชทแล้ว") · มีโค้ด**ส่งต่อ**เหตุการณ์อื่นไป Apps Script เดิม (`LINE_RQ_FORWARD_URL`) แต่ไม่ใช้ เพราะใช้ OA สำรองแยกจากระบบเดิม (D-114 ข้อ 4) · ใครกดได้ = userId ใน `prod_config` `line.reviewer` ("memberId=Uxxx") ที่อยู่ใน `role.reviewer` · ลิงก์ในการ์ด/push เปิดแท็บตรง (`?view=review` / `?view=pm`) · ไม่มี migration · ก่อน pilot: ตั้ง `PROD_PAGE_URL` ของ production ให้มี `?edge=prod` · **ปรับหลังทดสอบ (COO 2026-12-24):** กราฟิกเห็นความเห็นในระบบเท่านั้น — ตัดตัวเลือก "แจ้งในแชทแล้ว" ทั้งหน้าเว็บและ LINE, หน้าเว็บบังคับพิมพ์, ใน LINE พิมพ์ตามได้ภายใน 30 นาที · ความเห็นแสดงบนแถวงานของกราฟิกใน "งานของฉัน" · การ์ดส่งทันที (D-115) · หัวการ์ดสีกรมท่าเข้ม

### 15.2 Integration
| เส้นทาง | วิธี |
|---|---|
| Notion → D1 | cron 2 นาทีเรียก `prodQueue` (scoped key) → upsert แคช · ปุ่มรีเฟรชดึงสด |
| Graphic → D1 | `POST /prod/transition` · whoami · ตรวจเจ้าของงาน · D1 batch · version |
| D1 → Notion | outbox → `prodLifecycle` (Lifecycle Service) + อัปเดต `Production Stage` · retry · > 30 นาที → E9 |
| Capacity Board / PM Workspace อ่าน | `GET /prod/summary` (scoped key) · cache 60 วินาที · Worker ล่ม → แสดง Unknown บอร์ดยังใช้ได้ |
| Fast Capture ("+ งานแทรก", D-109) | → Capacity Board `createTask` + ธง "ขอรับเอง" · เข้า "กำลังทำ" ของกราฟิกทันที · PM ยืนยันตามหลัง (ผูก Project, ตรวจซ้ำ) · ไม่ยืนยัน → ปิดงาน |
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
Override = event `override` · Capacity Board แสดง "แก้แทน n ครั้ง/สัปดาห์" (ตัวชี้วัดว่า D-104 ใช้ได้จริง)

### 16.1 Audit Trail — ใครอ่านได้ · เก็บนานเท่าไร (Review #13 — v3.1)
| ข้อมูล | อ่านได้ | เก็บ |
|---|---|---|
| `prod_events` (ทุก transition, override, review, confirmDelivery พร้อม `source`) | COO/CEO/Admin ทั้งหมด · PM เฉพาะ Project ของตน · Graphic เฉพาะงานตัวเอง · Reviewer เฉพาะงานที่ตรวจ | **24 เดือน** ใน D1 (ปริมาณ ≈ 70–180 แถว/วัน — Free plan พอ) · เกินแล้ว export รายเดือนเป็นไฟล์ส่วนตัว (ไม่ commit) แล้วลบ |
| Audit ของ Lifecycle Service (ฝั่ง Capacity Board) | เหมือนบน | ใช้ activity log เดิม + คัดลอกเข้า `prod_events` ผ่าน API |
| `prod_reconcile`, `prod_exceptions` | Admin/COO · PM เฉพาะของตน | 12 เดือน |
ไม่มีใครแก้/ลบ audit จากหน้าจอ (append-only) · การ export = Admin เท่านั้น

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
| 0 อนุมัติ + staging | §23.1 ครบ · **staging D1 + Worker + Capacity Board ทดสอบ พร้อมก่อน Build** | — | COO อนุมัติ · staging ใช้งานได้ |
| 1 Inventory (อ่านอย่างเดียว) | อ่านแถวที่ยังไม่ Done/Cancelled ใน 7 ชีท → จับคู่ Notion (Job No. + ชื่อ + assignee — **ใช้จับคู่เพื่อรายงานเท่านั้น**) → 4 กลุ่ม: ตรงกัน · มีในชีทไม่มีใน Notion · มีใน Notion ไม่มีในชีท · ชีท Cancelled แต่ Notion ยังเปิด · นับแถวต่องาน (วัดผล §8.3) · รายงานเป็นตัวเลข ไม่ commit ข้อมูลจริง | ขั้น 0 | PM ยืนยันทุกรายการในกลุ่ม 2–4 |
| 2 Backfill (dry-run → จริง) | สร้างงานที่ขาดใน Notion · ปิดงานที่ยกเลิก · ตั้ง `Graphic Assignee`/`Scheduled Date`/`Brief Link` · สร้าง `prod_member_map` · seed `prod_execution` (§18.2) | ขั้น 1 | จำนวนงานเปิดต่อคน: ชีท (หลังหักแถวซ้ำ) = Notion · ลิงก์บรีฟย้ายครบ 100% ของงานที่มีลิงก์ |
| 3 Build | module + migration (staging ก่อน) · Capacity Board refactor (`SHEET_WRITE_ENABLED=true`) · Production Hub UI · shadow capacity · tests | อนุมัติ | §20 ผ่าน + COO ดู Mockup |
| 4 Pilot 2 สัปดาห์ | Graphic 2 คน + Reviewer ใช้ Production Hub อย่างเดียว · ชีทของ 2 คนล็อกอ่านอย่างเดียว · สัปดาห์ 1 = โหมดสังเกตการณ์ (§13) · shadow run วัดทุกวัน | **Entry criteria (T39):** Build ผ่านบน staging · ซ้อม R-A/R-B บน staging แล้ว (T27) · Role Reviewer/Traffic + สิทธิ์ `production` ตั้งใน user-admin · `prod_member_map` ครบทุกคน pilot · scenario M2–M5 ปิดแล้ว · **Lifecycle Service + ผู้เขียนเดิมทุกช่องผ่าน service สำหรับงาน pilot (T42) · ปุ่ม LINE ตรวจตัวตน (T41) · T40, T43 ผ่าน** · §23.2 ครบ | ตัวชี้วัด §18.5 ผ่าน |
| 5 ทั้งทีม 1 สัปดาห์ | ทุกคน · `SHEET_WRITE_ENABLED=false` · ห้ามสร้างงานลงชีท (D-080) · LINE ส่งจาก `gem-edge` ทั้งหมด | Go จาก pilot | ตัวชี้วัด §18.5 กับทั้งทีม |
| 6 Cutover (≤ 3 สัปดาห์จากเริ่ม pilot) | 7 ชีท + Master → อ่านอย่างเดียว · กติกา Lifecycle เต็มกับทุกงาน (ช่องทางย้ายเข้า service แล้วตั้งแต่ก่อน Pilot) · ประกาศ SOP · **ปิด trigger + LINE ของ Review Queue เฉพาะเมื่อผ่าน gate §12.4** · ซ่อนเมนู "GEM คิวงาน" หลังปิด LINE | ขั้น 5 ผ่าน | COO ยืนยัน |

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

### 18.2a กติกา consolidate หลายแถว → 1 งาน (Review #6 — v3.1)
| # | เรื่อง | กติกา |
|---|---|---|
| MG-1 | คีย์จับคู่ | Inventory เสนอคู่ (Job No. + ชื่อ + assignee) → **PM ยืนยัน** → บันทึก Notion page id ต่อแถว · หลังยืนยันใช้ page id เท่านั้น (DI-1) |
| MG-2 | `Scheduled Date` | วันของ**แถวเปิดที่เร็วที่สุดที่ ≥ วันนี้** · ไม่มี → แถวเปิดล่าสุด |
| MG-3 | สถานะ execution | ค่า Check ของ**แถวที่วันที่ล่าสุด** แปลงตาม §18.2 · แถวขัดกัน (เช่น หนึ่งแถว Done อีกแถวมีปรับแก้) → รายการให้ PM ตัดสิน ไม่เดา |
| MG-4 | ลิงก์บรีฟ | ลิงก์แรกที่ไม่ว่าง · หลายลิงก์ต่างกัน → ลิงก์แรก + ที่เหลือใส่ comment ในงาน Notion |
| MG-5 | ชั่วโมง | ผลรวม `Hr` ของแถวเปิด → `Estimated Hour` **เฉพาะเมื่อว่าง** (ไม่ทับค่าที่ PM ตั้ง) |
| MG-6 | แถวที่ไม่ใช่งานผลิต (ประชุม/งานส่วนตัว/ลา) | ไม่ย้าย · อยู่ในรายงาน "ไม่ย้าย + เหตุผล" |
| MG-7 | งานหลายวัน (แผนรายวันในชีท) | MVP เก็บ `Scheduled Date` เดียว · แผนรายวันเดิมอยู่ใน Master archive · รายการงานหลายวันส่งให้กราฟิกเจ้าของเห็นก่อน pilot — **ต้องตัดสิน Q8** |
| **MG-8** (COO 2026-12-22) | งานที่มีแต่ในชีท (ไม่อยู่ใน Notion) | **ย้ายเฉพาะแถวที่ยังเปิด** (ไม่ใช่ Done/Cancelled) = งานที่กำลังทำอยู่ · งานที่เสร็จแล้วไม่ย้าย (ประวัติอยู่ในชีทเดิม) · ① script อ่าน 7 ชีทแบบอ่านอย่างเดียว · ② **Job No. ในชีทใช้ตรวจว่ามีใน Notion แล้วหรือยังเท่านั้น** (ตรง Job ID ของ Notion + ชื่องาน + คนทำ = มีแล้ว ไม่สร้างซ้ำ) — **ไม่ใช้ผูก Project** เพราะงานที่สร้างในชีทใช้เลขจาก Excel ไม่ตรงกับ Notion · ③ งานที่ไม่อยู่ใน Notion: ผูก Project จาก**แบรนด์** (แบรนด์มี Project เปิด 1 ตัว = อัตโนมัติ · หลายตัว = PM เลือกจากรายการของแบรนด์นั้น · ไม่มี = รายการ "รอ PM ระบุ Project" ยังไม่สร้าง) · PM ติ๊กรวมหลายแถวที่เป็นงานเดียวกัน → ยืนยัน · ④ สร้างงานใน Notion (Job ID ใหม่จาก Notion, คนทำ, วันที่, ลิงก์บรีฟ) · Job No. เดิมใส่เป็น comment เพื่อย้อนดูประวัติ Review Queue (ไม่เพิ่มฟิลด์) · ⑤ ทุกคน "ในชีทแต่ยังไม่อยู่ใน Notion" = 0 **ก่อนเริ่มนับผล shadow run ของ D-084** · เป้าเวลา PM เคลียร์ 2–3 วันทำการ · ⑥ **วันตัดรอบ:** หลังจากนั้นห้ามเพิ่มแถวใหม่ในชีท · งานใหม่เกิดใน Notion ก่อนเสมอ (Capacity Board หรือ "+ งานที่รับนอกระบบ" ใน Production Hub → PM ยืนยัน) · เลิกใช้ Excel สร้าง Job No. · เครื่องมือใช้ระบบสร้างงานหลายรายการที่ Capacity Board มีอยู่ (≤ 0.5 วัน รวมใน PH-8) |
**T35 dry-run:** ทุกแถวเปิดใน 7 ชีทต้องมีปลายทางเดียว (รวมเข้างาน X / สร้างงานใหม่ / ไม่ย้าย + เหตุผล) · แถวตกหล่น = 0 · รายงานเป็นตัวเลข ไม่ commit ข้อมูลจริง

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
| ความเร็วการเชื่อมสถานะ (§6.3) | ปุ่ม p90 ≤ 1 วิ · การ์ด Capacity ≤ 60 วิ · Notion/Content Planner ≤ 3 นาที (p95) |
**No-go = ข้อใดไม่ผ่าน** → แก้แล้ววัดใหม่ 1 สัปดาห์ หรือ rollback ระดับคน (§19)

---

## 19. Cutover & Rollback (Review #7)

### 19.1 ระดับการถอย
| ระดับ | ใช้เมื่อ | ขั้นตอน | เวลาเป้าหมาย |
|---|---|---|---|
| **R-A ต่อคน** (ช่วง pilot/ทั้งทีม) | คนใดคนหนึ่งทำงานไม่ได้ | export งานเปิด+สถานะของคนนั้นจาก D1 ลงชีท (สคริปต์) → ปลดล็อกชีทคนนั้น → Capacity Board อ่านชีทสำหรับคนนั้น (สวิตช์ต่อคน) → LINE ของคนนั้นกลับใช้ Review Queue เดิม | ≤ 30 นาที |
| **R-B ทั้งระบบ** | เกณฑ์ §19.2 | `SHEET_WRITE_ENABLED=true` · ปลดล็อกทุกชีท · export จาก D1 ลงชีท · เปิด trigger Review Queue + เมนู · ทำตามลำดับ §19.5 · ประกาศทีม | ≤ 2 ชม. |
| **R-C ข้อมูล** | D1 เสีย/migration ผิด | D1 Time Travel ย้อนไปจุดก่อนเหตุ · replay outbox ที่ยังไม่ส่ง · reconciliation เต็มรอบ | ≤ 4 ชม. |

### 19.2 เกณฑ์สั่งถอยทั้งระบบ (COO/Admin ตัดสิน)
Production Hub ใช้งานไม่ได้ > 2 ชม.ทำงานติดกัน · หรือ sync ล้ม > 4 ชม. · หรือ reconciliation พบงานหาย/สถานะผิดที่กระทบการส่งมอบลูกค้า ≥ 1 งาน · หรือ No-go pilot 2 รอบติด

### 19.3 สิ่งที่ถอยไม่ได้ / ไม่ต้องถอย
Notion `Status` ที่เปลี่ยนแล้ว (ถูกต้องตามความหมายเดิม) · ฟิลด์ใหม่ใน Notion (ปล่อยไว้ ไม่กระทบระบบเดิม) · ประวัติใน D1 (เก็บไว้ ไม่ลบ) · Notion ไม่ถูกลบข้อมูลใดในทุกขั้น

### 19.4 ซ้อม
ซ้อม R-A กับข้อมูลสมมติบน staging ก่อน pilot · ซ้อม R-B แบบ dry-run (ไม่ประกาศทีม) ก่อนขั้น 5 · บันทึกเวลาจริงเทียบเป้า

### 19.5 Rollback รายองค์ประกอบ + ลำดับบังคับ (Review #7 — v3.1)
| ลำดับ | องค์ประกอบ | ถอยอย่างไร | ตรวจว่าสำเร็จ |
|:-:|---|---|---|
| 1 | **LINE จาก `gem-edge`** | flag `PROD_LINE_ENABLED=false` (ทั้งหมด) หรือรายคน · **ทำก่อนเปิด Review Queue กลับเสมอ** (กันแจ้งซ้ำสองแหล่ง) | ไม่มีข้อความจาก `gem-edge` หลังปิด |
| 2 | **Graphic Sheets** | export งานเปิดจาก D1 → แถวในชีท (สคริปต์, แปลง execution → Check ย้อน §18.2, ใส่ลิงก์บรีฟคอลัมน์ N) → ปลดล็อก | จำนวนงานเปิดต่อคน D1 = ชีท |
| 3 | **Review Queue** | export สถานะรีวิว (รอตรวจ/มีปรับแก้ + รอบ) ลงคอลัมน์ของ Master ที่ Review Queue อ่าน → เปิด trigger 1 นาที + webhook + เมนู | หน้า Review Queue เห็นงานรอตรวจครบเท่า D1 · ไม่มีการ์ด LINE ซ้ำของงานเดิม (ทำเครื่องหมายว่าแจ้งแล้ว) |
| 4 | **Capacity Board** | สวิตช์แหล่งอ่านต่อคน (ชีท/Notion) + `SHEET_WRITE_ENABLED=true` | การ์ดคนนั้นตรงกับชีท |
| 5 | **Content Planner** | flag ย้อนเป็น W5 เดิม (ถ้าต้องการ) — **ค่าแนะนำ: ไม่ย้อน** เพราะทางใหม่ปลอดภัยกว่าและไม่พึ่ง D1 เมื่อไม่มี execution | ไม่มีการดีด Status |
| 6 | **ปุ่ม LINE ของ PM (M1)** | สลับ route ใน Make กลับเป็นโมดูลเดิม (เก็บไว้ปิดใช้งาน ไม่ลบ) | ปุ่มปิดงานได้ |
| 7 | **Notion** | ไม่ถอย: ฟิลด์ใหม่ปล่อยไว้ · `Status` ที่เปลี่ยนแล้วถูกต้องตามความหมายเดิม | — |
R-A (ต่อคน) = ข้อ 1–4 เฉพาะคนนั้น · R-B (ทั้งระบบ) = 1 → 6 ตามลำดับ · **T27 ขยาย:** ซ้อมบน staging ทั้ง R-A/R-B: ภายในเวลาเป้า · ไม่มีงานหาย · ไม่มีแจ้ง LINE ซ้ำ · Review Queue เห็นงานรอตรวจครบ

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
| **T21** | Content Planner เปลี่ยนสถานะโพสต์หลัง Go-live | Draft/Review/… ไม่เปลี่ยน `Status` · Posted ปิดได้เฉพาะตาม T36 |
| **T22** | Brief Ready | ขาดลิงก์ → "รอบรีฟ" ไม่ถูกเสนอเป็นงานถัดไป · Start ได้ |
| **T23** | LINE | Submit → 1 ข้อความกลุ่ม · ผลตรวจ → 1 ข้อความ · 09:30/17:00 · ส่งซ้ำไม่เกิด (dedupe) · ไม่มีปุ่มอนุมัติใน LINE · งานนโยบาย "ไม่ต้องตรวจ" ไม่ส่งกลุ่ม |
| **T23a** | LINE gate (§12.4) | วัดแจ้งตกได้จากข้อมูล · 10 วันทำการไม่มีแจ้งตกก่อนปิด Review Queue LINE |
| **T24** | Review parity | แท็บ/ตัวนับ/เรียง/สีอายุคิวตรง RQ8–RQ10 |
| **T25** | Reconciliation | Notion Done แต่ D1 Active → รายการใน "ต้องจัดการ" + สรุปเช้า |
| **T26** | Shadow capacity | log ทั้งสองสูตรทุกวัน · รายงานความต่างต่อคน |
| **T27** | Rollback R-A / R-B (staging) ตามลำดับ §19.5 | ภายในเวลาเป้าหมาย · ไม่มีงานหาย · ไม่มีแจ้ง LINE ซ้ำ · Review Queue เห็นงานรอตรวจครบ |
| **T28** | Capacity golden test (§8.2) | 12 กรณีสมมติ: ผลสูตรเดิม (`getCapacityData_`) และสูตรใหม่ตรงค่าที่คำนวณไว้ · ความต่างอธิบายได้ด้วย §8.3 |
| **T29** | Workload ≠ Availability | คนลา/Unknown/ปิดวัน: ตัวเลขและสีไม่เปลี่ยน · มีป้ายแยก · ลา + งานค้าง → "ต้องจัดการ" ของ Traffic |
| **T30** | Brief Blocker owner | Project Owner 1 คน → คนนั้น · 0/หลายคน → Traffic · ไม่มี Traffic → AD · ไม่มีผู้รับเลย → E5 |
| **T31** | Outbox ordering | Start → Submit → (PM) Done ของงานเดียว: Notion ได้ตามลำดับแม้รายการแรก retry · งานอื่นไม่ถูกบล็อก · Stage ส่งค่าล่าสุด |
| **T32** | Stale cache | แคช > 2 นาที + ถูกย้ายคน → Start ถูกปฏิเสธพร้อมข้อความ · ดึงสดไม่ได้ → Start ได้ + `unverified` → reconciliation จับ |
| **T33** | Conflict กับ Notion | คนแก้ `Status` ใน Notion ระหว่างรอ outbox → service ไม่ PATCH · รายการ conflict ใน "ต้องจัดการ" · ไม่ retry วน |
| **T34** | Review Policy (D-093 ฉบับแก้) | สร้างงานไม่มีช่องติ๊ก · กราฟิกเลือก "ส่งตรวจ" → InReview หรือ "ส่ง PM เลย" → Approved (`self_approved`) · PM/Traffic ติ๊ก "ต้องตรวจ" → กราฟิกมีแค่ "ส่งตรวจ" · Admin ตั้งประเภทงานเป็น "ต้องตรวจ" แล้วมีผลทันที · รายงานสัปดาห์นับ `self_approved` ถูกต้อง · Done = PM ทุกกรณี |
| **T35** | Migration dry-run (§18.2a) | ทุกแถวเปิดมีปลายทางเดียว · ตกหล่น 0 · แถวขัดกันเข้ารายการ PM |
| **T36** | Content Planner/ปุ่ม LINE ของ PM → `confirmDelivery` | ปิด Done เฉพาะเงื่อนไขพร้อมส่ง + หลักฐานส่งมอบครบ (§7.1) · Scheduled ไม่ปิด · ไม่ผ่าน = ไม่เปลี่ยน + รายการให้ PM · ตอบใน LINE ชัดเจน · audit มี `source` · Draft ไม่ย้อน |
| **T37** | Calendar Import วันที่ (§7.6) | สร้างงานแล้ว `Scheduled Date` = วันโพสต์ − lead time (ข้ามวันหยุด) · `Due Date` ไม่เปลี่ยนความหมาย · capacity ใช้ `Scheduled Date` |
| **T38** | Meeting Agent แก้งานเดิม | ไม่ส่ง `Status` · งานที่ Graphic ทำอยู่ไม่ถูกดีดกลับ · `Due Date`/Work Type ที่แก้มี audit |
| **T39** | Pilot entry criteria (§18.1 ขั้น 4) | ทุกข้อเป็นจริงบน checklist ก่อนวันแรกของ pilot · staging ใช้งานได้ |
| POC-PH1 | `/prod/transition` บน Worker จริง | p90 ≤ 1 วินาที ใน 30 ครั้ง |
| **T40** | Approved ≠ หลักฐานส่งมอบ (IR2-C1) | งาน Approved ค้าง 7 วันไม่มีใครกด → `Status` ยังไม่ Done · ไม่มี job/sync ใดเลื่อน Approved → Done · Content Planner = Scheduled → ไม่ปิด · Posted + Approved → Done · Posted + ยังไม่ Approved → ไม่ปิด + รายการให้ PM |
| **T41** | ปุ่ม LINE ยืนยันตัวตน + สิทธิ์ (IR2-C2) | PM เจ้าของ Project กด → ผ่าน · PM คนอื่น/Graphic/คนนอกทีม/LINE id ไม่อยู่ในทะเบียน กด → ปฏิเสธ + ข้อความ + audit · task id ในปุ่มถูกแก้ → ตรวจสิทธิ์กับงานจริง · กดซ้ำ → ไม่ทำซ้ำ |
| **T42** | Legacy writers พร้อมก่อน Pilot (IR2-C3) | สำหรับงานของคน pilot: PM Board bulk, Capacity Board edit, Content Planner, ปุ่ม LINE ของ PM, Meeting Agent แก้งานเดิม — ทุกทางผ่าน service (ทดสอบทีละช่องบน staging) · Make M2–M5 ปิดแล้ว · งานนอก pilot ทำงานเหมือนเดิม + มี audit |
| **T43** | เปลี่ยน Assignee ก่อน Graphic กด Start (IR2-C4) | ⓐ ย้ายใน Capacity Board แล้ว A กด Start → ปฏิเสธทันที ⓑ ย้ายใน Notion มือ แล้ว A กด Start ภายใน 2 นาที → ปิด session ภายใน 30 วิ + แจ้ง A และ Traffic · เวลาไม่ถูกนับ ⓒ ตรวจสดไม่ได้ → `unverified` → reconciliation จับได้ในรอบถัดไป ⓓ A และ B กด Start พร้อมกัน → B (assignee ปัจจุบัน) เท่านั้นที่ Active |
| **T44** | เชื่อม Content Planner (§7.8, D-094) | CPI-1…CPI-5 ทำงานบน staging · ไม่เปลี่ยนสถานะโพสต์อัตโนมัติ · ล้มแล้ว retry ไม่กระทบการโพสต์/กราฟิก · งานไม่ผูก Content Planner ไม่ได้รับผลกระทบ |
| **T45** | วันทำงาน (§7.4, 7.4a) | Start ได้หลายงานไม่ถาม · เริ่มวันติ๊กตามกำหนดส่ง + ข้ามได้ · ปิดวันต้องเคลียร์ครบ (ส่ง/ทำต่อ/รอข้อมูล) · เตือน 17:30 · ส่งแล้วย้ายไป "รอ CD ตรวจ" พร้อมรอบที่ระบบนับ · รอข้อมูล → Push PM เจ้าของ Project + หน้ารายละเอียดมีปุ่ม "ส่งข้อมูลแล้ว" + Morning Brief เมื่อข้ามคืน · ปิดเรื่องแล้วกลับเข้างานที่กำลังทำ |

### 20.1 Implementation Acceptance Conditions — Independent Review รอบ 2 (บังคับ)
| # | เงื่อนไข | Design | AC | ต้องผ่านก่อน |
|---|---|---|---|---|
| IR2-C1 | Internal Approved ไม่ถือเป็นหลักฐานการส่งมอบโดยอัตโนมัติ | §7.1, §7.7 | T36, T40 | Pilot |
| IR2-C2 | LINE Morning Brief ตรวจตัวตนและสิทธิ์ของ PM ที่กดยืนยัน | §6.2 | T41 | Pilot (ปุ่มยังเขียน Notion ตรงจนกว่าผ่าน) |
| IR2-C3 | Lifecycle Service + การควบคุม Legacy Status Writers พร้อมก่อน Pilot สำหรับงานที่เข้าร่วม Pilot | §6.2, §18.1 ขั้น 4 | T39, T42 | Pilot |
| IR2-C4 | ปิดความเสี่ยง Stale Assignment Cache + ทดสอบเปลี่ยน Assignee ก่อน Start | §14.3 CC-5 | T32, T43 | Pilot |
ชุดเดิมต้องผ่าน: `gem-edge` test · Capacity Board `auth.test.js` / `leadprojects.test.js` / `statusboard.browser.js` · Task Hub `run-all.sh` (+ `TEST_BUNDLE=1`) · Content Planner tests · `hub.browser.js` · `check-site-files`

---

## 21. MVP vs Future
| ID | รายการ | ประเภท | วัน |
|---|---|---|:-:|
| PH-1 | D1 migration + module `production/` (transition, งานที่กำลังทำหลายงาน (D-083), audit, idempotency) | A (D-018) + N | 3 |
| PH-2 | Integration: `prodQueue`/`prodLifecycle`, sync, outbox, `/prod/summary` (+filter IR-4), `/prod/sync-health` | R + N | 2.5 |
| PH-3 | My Production ตาม D-083 (เริ่มวัน, งานที่กำลังทำหลายงาน, คิว, Brief Ready, ส่งงาน, รอ CD ตรวจ, รอข้อมูล → Push PM, ปิดวัน + ปิดอัตโนมัติ 23:59, รอบตรวจ CD, Fast Capture "+ งานแทรก" — D-109) | N | 3 |
| PH-4 | รอตรวจ (= Review Queue ใหม่: แท็บ, ตัวนับ, เรียง, สีอายุคิว, feedback, รอส่งมอบ) | R | 1.5 |
| PH-5 | Capacity Board refactor + สูตร §8.2 + shadow run + badge + `Brief Link` | R | 3 |
| PH-6 | Exception E1–E7, E9 + config + โหมดสังเกตการณ์ | N | 1.5 |
| PH-7 | แจ้งเตือน: push event ใหม่ + LINE กลุ่มจาก `gem-edge` (รอตรวจ, ผลตรวจ, สรุป 09:30/17:00) | R + N | 1.5 |
| PH-8 | Inventory + backfill (รวมลิงก์บรีฟ, member map) + seed + lock + rollback scripts + ซ้อม | R | 2 |
| PH-9 | Override + ตัวชี้วัด + `TOOLS` | R | 0.5 |
| PH-10 | Lifecycle Service + refactor PM Board bulk + W5 Content Planner → `confirmDelivery` + `Production Stage` sync | R | 1.5 |
| PH-12 | v3.1: Review Policy (§7.2a) · outbox `seq` + stale check + conflict (§14.3) · ปุ่ม LINE ของ PM ผ่าน service (Make) · Meeting Agent ไม่ส่ง `Status` · Calendar Import ตั้ง `Scheduled Date` | R + N | 1.5 |
| PH-13 | D-094: เชื่อม Production Hub ↔ Content Planner (CPI-1…CPI-5, §7.8) | R + N | 1.5 |
| PH-11 | Reconciliation รายวัน | N | 1 |
| | **รวม** | | **≈ 24** |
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
| F-69 | ปุ่ม "ส่งร่างให้ CD ดู" (ความเห็นทิศทางกลางทาง ไม่นับรอบ) — ตัดจาก MVP (COO 2026-12-22) · พิจารณาเมื่อ Pilot พบงานโดนแก้ใหญ่ตอนท้ายบ่อย | Future | §7.4 |
ขอบเขตอยู่ใน Phase 2 Priority 4 เดิม · **ไม่เพิ่ม Phase · ไม่เปลี่ยน Roadmap**

---

## 22. Impact & Dependencies
**Business:** PM เลิกอัปเดตแทน · Traffic เห็นสถานะจริงในจอเดิม · งานล่องหนถูกนับครั้งแรก · บรีฟอยู่ที่เดียว · ส่งตรวจทันที · LINE ยังทำงานแบบที่ทีมคุ้น · ต้นทุน = เปลี่ยนนิสัยจากชีท → SOP + pilot มีวันจบ
**Technical:** D1 +13 ตาราง (`prod_outbox` + `seq`) (Free plan พอ) · `gem-edge` +1 module + LINE push · Capacity Board refactor + Lifecycle Service · PM Board bulk refactor · Content Planner/Meeting Agent ปรับ 1 ฟังก์ชันต่อระบบ · Make แก้ 1 scenario + ปิด 4 · Notion +3 ฟิลด์ · หน้าเว็บ +1 · ปิด Review Queue GAS
| ขึ้นกับ | สถานะ |
|---|---|
| Phase 1 Gate (Status §10.1) — Implementation NO-GO จนผ่าน | ⬜ |
| ทีมเปิด 🔔 Web Push (ตอนนี้ 1 เครื่อง) — ลดความเสี่ยงด้วย LINE (§12) | ⬜ |
| §23 Decision Approval Checklist | ⬜ |
| Staging D1/Worker/Capacity Board ทดสอบ — **พร้อมก่อน Build และก่อน Pilot** (Q6) | ⬜ |
| หน้า user-admin: Role Traffic/Reviewer + ติ๊ก `production` | ⬜ |
| ตรวจ Make.com ทีละ scenario (§4.1) | ✅ 2026-12-21 |
| ปิด scenario ที่ไม่ได้ใช้ M2–M5 (ต้องอนุมัติ) · เปลี่ยนปุ่ม M1 ตอน Go-live | ⬜ |

**Re-paste เมื่อ implement (ไม่ใช่ตอนนี้):** Capacity Board · Content Planner · Meeting Agent · Review Queue (ปิด) · deploy `gem-edge` · แก้ scenario Make (M1) + ปิด M2–M5

---

## 23. Decision Approval Checklist (v3.1 — ตรง Review Closure Matrix §1)
> COO ทำเครื่องหมายทีละข้อ · ทุกข้อมี: **คำถาม · ผลกระทบทางธุรกิจ · ข้อเสนอเดียว · เลื่อนได้ไหม** · "Review #" = ข้อใน Matrix §1 ที่ข้อนี้ปิด · เรียงตามจุดที่ต้องใช้ (ก่อน Build → ก่อน Pilot → ก่อน Go-live → เลื่อนได้)
> รวม **20 ข้อ**: ก่อน Build 12 · ก่อน Pilot 6 · ก่อน Go-live 0 · เลื่อนได้ 2 · Accepted แล้ว (ไม่ต้องตัดสินซ้ำ): D-104, D-080, D-088, D-094 (+ ข้อที่ ☑ ด้านล่าง)

### 23.1 ก่อน Build (ไม่อนุมัติ = เริ่ม Build ไม่ได้)
| ☐ | # | คำถาม | ผลกระทบทางธุรกิจ | ข้อเสนอ (ทางเดียว) | เลื่อนได้ไหม | Review # |
|---|---|---|---|---|---|---|
| ☑ | **D-081** ✅ Accepted 2026-12-22 | เก็บข้อมูลการทำงานของกราฟิกใน D1 (`gem-edge`) แทน Notion ได้ไหม (supersede D-018 บางส่วน) | ปุ่มตอบเร็ว ≤ 1 วิ · Notion ไม่รกด้วย 10+ ฟิลด์ · มีที่เก็บข้อมูลธุรกิจเพิ่ม 1 แห่ง (ต้องดูแล backup) | **อนุมัติ** | ไม่ได้ — เป็นฐานของทั้งระบบ | — |
| ☑ | **D-082** ✅ Accepted 2026-12-22 | สถานะ 3 ชั้น + **Approved ≠ Done** (Done = PM ยืนยันส่งมอบ) + mirror `Production Stage` | PM เห็น "อนุมัติแล้วรอส่งมอบ" · Done แปลว่าส่งลูกค้าแล้วจริง · PM ต้องกดยืนยันส่งมอบ (เพิ่ม 1 คลิกต่องาน) | **อนุมัติ** | ไม่ได้ | 5 |
| ☑ | **D-093** ✅ Accepted 2026-12-22 (ฉบับแก้) | Review Policy: กราฟิกเลือกเองตอนส่ง ("ส่งตรวจ" / "ส่ง PM เลย") ทุกประเภทงาน · PM/Traffic บังคับ "ต้องตรวจ" รายงานได้ · ไม่มีช่องติ๊กตอนสร้างงาน | ทีมทำงานเหมือนเดิม · ได้การบังคับตรวจรายงาน + รายงานข้ามตรวจที่วันนี้ไม่มี | อนุมัติ | — | 5 |
| ☑ | **D-083** ✅ Accepted 2026-12-22 (ฉบับใหม่) | วันทำงานของกราฟิก: งานที่กำลังทำหลายงาน · เริ่มวัน/ปิดวัน · รอ CD ตรวจ + นับรอบโดยระบบ · รอบตรวจของ CD · รอข้อมูล → Push PM (§7.4, 7.4a) | ใช้ง่าย ตรงงานจริง · เคลียร์สถานะทุกวัน · จูงใจให้ส่งระหว่างวัน · PM ไม่หลุดเรื่องรอข้อมูล | **อนุมัติ** | ไม่ได้ | — |
| ☑ | **D-084** ✅ Accepted 2026-12-22 | สูตร Capacity ใหม่ (§8.2 C1–C8) + Shadow run ≥ 90% สีตรง ก่อนเปลี่ยนการ์ด + เกณฑ์สีเดิม | ปิดชีทได้โดยการ์ด Traffic ไม่ว่าง · ตัวเลขจะต่ำลงเพราะนับงานไม่ใช่แถว — shadow run กันการตัดสินใจจากตัวเลขผิด | **อนุมัติ** | ไม่ได้ | 1 |
| ☑ | **D-087** ✅ Accepted 2026-12-22 | ขยาย Web Push + scoped key (`prodQueue` อ่าน · `prodLifecycle` / `confirmDelivery` เขียน `Status` เฉพาะ In progress/Done) — รวมสิทธิ์ให้ปุ่ม LINE ของ PM (Make) | Worker อ่านคิวและปิดงานผ่านกติกาได้ · เพิ่มสิทธิ์ key = ต้องอนุมัติตามกติกา | **อนุมัติ** | ไม่ได้ | — |
| ☑ | **D-089** ✅ Accepted 2026-12-22 | ฟิลด์ `Brief Link` + Brief Ready + **ผู้รับผิดชอบ:** PM ทำให้พร้อมก่อน assign · Traffic ตรวจ (เตือน ไม่บล็อก) · Blocker → Owner 1 คน / 0–หลายคน → Traffic | ปิดชีทแล้วลิงก์บรีฟไม่หาย · Graphic ไม่เริ่มงานที่บรีฟไม่ครบ · PM มีหน้าที่ชัดก่อนส่งงาน | **อนุมัติ** | ไม่ได้ — ปิดชีทไม่ได้ถ้าไม่มี | 3 |
| ☑ | **D-092** ✅ Accepted 2026-12-23 (ฉบับปรับ: คงปุ่ม LINE + ตรวจตัวตน) | Review Queue = Refactor เป็นหน้า "รอตรวจ" (parity คง 11 · ปรับ 2 · เลิก 1) | ทีมรีวิวใช้ของคุ้นเคย · ไม่ต้องดูแลสองระบบ | **อนุมัติ** | ไม่ได้ | 8 |
| ☑ | **Schema** ✅ Accepted 2026-12-23 (เพิ่มจริงตอนเริ่ม Build) | เพิ่ม 3 ฟิลด์ใน Production Tasks DB: `Scheduled Date` (date) · `Brief Link` (url) · `Production Stage` (select 8 ค่า, sync เขียนอย่างเดียว) | ระบบเดิมไม่กระทบ (ฟิลด์ใหม่) · ถอยได้โดยปล่อยไว้ | **อนุมัติทั้ง 3** | ไม่ได้ | 1, 3, 14 |
| ☑ | **Q6** ✅ Accepted 2026-12-23 | Staging (D1 + Worker + Capacity Board ทดสอบ) ต้องพร้อม **ก่อน Build** และใช้ทดสอบทุกอย่างก่อน Pilot + audit เก็บ 24 เดือน (§16.1) | กันข้อมูลจริงเสียตอนทดสอบ/ซ้อม rollback · ค่าใช้จ่าย ≈ 0 (Free plan) · เพิ่มงานตั้งค่า ≈ 0.5 วัน (อยู่ใน PH-1) | **อนุมัติ** | ไม่ได้ — Build ต้องทดสอบบน staging และเป็น entry criteria ของ Pilot (T39) | 13 |
| ☑ | **Q10** ✅ Accepted 2026-12-23 (D-100) | กติกาเชื่อม Production Hub ↔ Content Planner (§7.8 CPI-1…CPI-5) — โดยเฉพาะ: งานกราฟิกเสร็จ (CD อนุมัติ หรือ `self_approved`) **ไม่**เปลี่ยนสถานะโพสต์เอง | PM เลิกได้เตือนผิด · ลูกค้าขอแก้แล้วงานเข้าคิวกราฟิกเอง · ถ้าให้ระบบตั้ง Ready เองจะข้ามการตรวจของลูกค้า | **อนุมัติ CPI-1…CPI-5 ตามตาราง** | ไม่ได้ — อยู่ใน MVP (D-094) | — |
| ☑ | **Q9** ✅ Accepted 2026-12-23 (D-101) | `Scheduled Date` = **วันที่ลงตารางที่ PM/Traffic เลือกตอน assign ใน Capacity Board** (มีอยู่แล้ว วันนี้เขียนลงคอลัมน์ E ของชีท → ต่อไปเขียนลง Notion) · ระบบ**เติมค่าเริ่มต้น** = วันโพสต์ − 2 วันทำการ สำหรับงานจาก Calendar Import (แก้ได้) · คงคำเตือนเดิม "ลงตารางหลัง Due ลูกค้า" | ไม่เพิ่มขั้นตอนใหม่ · capacity/คิวใช้วันที่ PM ตั้งใจจริง | **อนุมัติ** | ไม่ได้ (กระทบสูตร capacity) แต่ค่าเริ่มต้นเปลี่ยนได้ใน config | 14 |

### 23.2 ก่อน Pilot
| ☐ | # | คำถาม | ผลกระทบทางธุรกิจ | ข้อเสนอ (ทางเดียว) | เลื่อนได้ไหม | Review # |
|---|---|---|---|---|---|---|
| ☐ | **D-085** | Exception E1–E9 + สัปดาห์แรกโหมดสังเกตการณ์ | มี accountability อัตโนมัติ · ไม่ประจานใครในสัปดาห์แรก | **อนุมัติ** | ได้ (ระบบใช้งานได้โดยไม่มี exception) แต่เสียคุณค่าหลักของ "ใครต้องแก้อะไร" | — |
| ☐ | **D-086 / Q1** | ใครเป็น **Traffic** | E3 (คนว่างไม่มีงาน) และ Blocker บรีฟที่ไม่มีเจ้าของต้องมีผู้รับ | **ตั้ง Role Traffic 1 คน** · ระหว่างยังไม่มีคน → AD รับแทน | ได้ถึงวันแรกของ Pilot (ใช้ AD) | 3 |
| ☐ | **D-090** | LINE กลุ่มจาก `gem-edge` + **gate**: LINE ของ Review Queue เดิมเดินต่อจนผ่าน UAT + 10 วันทำการไม่มีแจ้งตก | ทีมไม่พลาดงานรอตรวจระหว่างเปลี่ยนระบบ · มีช่วงสองระบบคู่ขนาน ≤ ~3 สัปดาห์ (มีวันจบตาม D-080) | **อนุมัติ** | ไม่ได้ — Pilot ต้องมี LINE | 9 |
| ☐ | **Q8** | Migration: งานหลายวัน (แตกหลายแถวในชีท) เก็บ `Scheduled Date` เดียวใน MVP ได้ไหม (§18.2a MG-7) | Traffic เห็นงานเป็น 1 ชิ้นจริง · กราฟิกเสียแผนรายวันที่จดไว้ในชีท (ยังดูใน archive ได้) | **ได้** — แผนรายวันเป็นเรื่องของกราฟิก ใช้ Pause/Resume แทน | ได้ถึงขั้น 2 Backfill | 6 |
| ☐ | **Q-OPS** | เวลางาน (Q2) · ชั้นรีวิว (Q3) · Revision กลับคิว (Q5) | ตั้งเกณฑ์ exception และลำดับคิวให้ตรงการทำงานจริง | **09:00–18:00 พัก 12–13 จ–ศ (ตั้งรายคนได้) · รีวิวภายในชั้นเดียว AD/CD (ลูกค้ารีวิวฝั่ง PM) · Revision อยู่บนสุดของ Priority เดิม** | ได้ถึงวันแรกของ Pilot (เป็นค่า config) | 5 |
| ☐ | **D-091** (ปรับ v3.1 + IR2) | ทุกช่องทางที่เปลี่ยน `Status` งานผลิตผ่าน **Lifecycle Service** (พร้อม **ก่อน Pilot** สำหรับงาน pilot — IR2-C3) — รวม ① PM Board bulk ② Content Planner (**ไม่หยุด** แต่ขอปิดเมื่อมีหลักฐานส่งมอบ) ③ **ปุ่ม "ยืนยันงาน" ใน LINE Morning Brief ของ PM** (ตรวจว่าผู้กดเป็น PM เจ้าของงาน — IR2-C2) ④ Meeting Agent ไม่ส่ง `Status` เมื่อแก้งานเดิม ⑤ ปิด scenario Make ที่ไม่ได้ใช้ (Telegram bot ×2, webhook สร้างงาน ×2, LINE Update ตัวเก่า) | **Done แปลว่าส่งมอบแล้วจริงทุกช่องทาง** · PM ยังกดปิดจาก LINE ได้เหมือนเดิม แต่ถ้างานยังไม่ผ่านตรวจจะได้ข้อความให้เปิด PM Board · งานโพสต์แล้วไม่ค้างทำให้ capacity เพี้ยน · ปิดช่องสร้าง/ปิดงานที่ไม่มีใครดูแล | **อนุมัติทั้ง 5 ส่วน** | ไม่ได้ — เป็นเงื่อนไขก่อน Pilot ของ Independent Review | 4, 10, 11, 12 |

### 23.3 ก่อน Go-live
ไม่มีข้อตัดสินเพิ่ม (D-091 ย้ายไปก่อน Pilot ตาม IR2-C3) · Go-live ใช้เกณฑ์ §18.5 + gate §12.4

### 23.4 เลื่อนได้ (ไม่กระทบ MVP)
| ☐ | # | คำถาม | ผลกระทบทางธุรกิจ | ข้อเสนอ (ทางเดียว) | เลื่อนได้ไหม | Review # |
|---|---|---|---|---|---|---|
| ☐ | **Q7** | ทีมใช้คำสั่ง LINE `!status` / `!summary` จริงไหม | ถ้าใช้: ต้องทำ webhook ที่ตรวจลายเซ็น (MVP+1, 1 วัน) | **ถามทีมรีวิวช่วง Pilot** · ใช้ → MVP+1 · ไม่ใช้ → เลิก | ได้ถึงก่อนปิด Review Queue LINE | 8 |
| ☐ | **F-68** | เปลี่ยน `Due Date` ของงานจาก Calendar Import ให้เป็นวันส่งงานจริง (ไม่ใช่วันโพสต์) | ความหมาย `Due Date` สะอาดทุกระบบ · กระทบ Content Planner + รายงานที่ใช้ `Due Date` อยู่ | **ไม่ทำใน MVP** — ใช้ `Scheduled Date` (Q9) แทน · ทบทวนหลัง Go-live พร้อม PM Workspace Delivery Calendar | ได้ | 14 |

### 23.5 งานแยกที่แนะนำ (ไม่ใช่ Production Hub)
| ☐ | รายการ | ข้อเสนอ |
|---|---|---|
| ☐ | ย้ายตัวระบุกลุ่ม LINE ใน Review Queue ไป Script Properties | ทำได้ทันที (re-paste Review Queue) |
| ☐ | ตรวจ Make.com ทีละ scenario | ✅ ทำแล้ว 2026-12-21 (§4.1) |

---

## 24. Mockup (ตาม scope เดิม — ข้อมูลสมมติ)
3 หน้าจอตาม v2 §19: **My Production** · **รอตรวจ (Review Queue ใหม่)** · **การ์ดคนใน Capacity Board + badge execution + shadow capacity**
ไฟล์: [`mockups/production-hub-mockup.html`](mockups/production-hub-mockup.html) (ไม่อยู่ใน `site-files.txt` — ไม่เผยแพร่บน Pages) · ภาพหน้าจอ + Artifact ส่วนตัวส่งให้ COO ในแชท · Mockup ไม่ใช่ implementation

## 25. ขั้นถัดไป (ยังไม่ implement)
1. COO ทำ §23 ทีละข้อ (เริ่ม §23.1 ก่อน Build 11 ข้อ) · Independent Review ตรวจ v3.1 ได้
2. COO ดู Mockup → ปรับ
3. หลัง Phase 1 Gate: staging → POC-PH1 → Inventory (อ่านอย่างเดียว) → Build ตาม §21

---

## ภาคผนวก A — IR-1…IR-10 (PM Workspace) อยู่ตรงไหนใน v3.1
| IR | เรื่อง | ใน v3 |
|---|---|---|
| IR-1 | Approved ≠ Done | §7.1, §7.2, §10, D-082 |
| IR-2 | `Production Stage` ใน Notion | §7.5, §23.1 (Schema) |
| IR-3 | Lifecycle Service จุดเดียว | §6.2, D-091 |
| IR-4 | Summary API + filter + ต้องจัดการ | §15.3 |
| IR-5 | Sync failed มองเห็นได้ | §15.3 `/prod/sync-health`, §14 DI-8 |
| IR-6 | Review Queue = Creative Review | §11, D-092 |
| IR-7 | Blocker รอลูกค้า = Waiting On Client | §15.1 `waiting_client` |
| IR-8 | Delivery ≠ Publishing Date | §7.6, F-68 |
| IR-9 | Filter ร่วม | §15.1 `prod_task_cache` |
| IR-10 | Make.com | §4.1 (audit ครบ), §6.2, D-091 |

## ภาคผนวก B — Changelog
| ฉบับ | วันที่ | สาระ |
|---|---|---|
| v1 | 2026-12-20 เช้า | แทน Capacity Board (เกินขอบเขต — ถอนแล้ว) |
| v2 | 2026-12-20 | Execution Layer แทนชีท · D1 execution store · D-081…D-087 |
| v2 + §20 | 2026-12-20 | IR-1…IR-10 ตาม D-088 |
| **v3** | **2026-12-21** | รวมเป็นฉบับเดียว · ตอบ R1–R7 · Brief Link · Review parity 14 ข้อ · LINE กลุ่ม · Data Integrity 10 ข้อ · Rollback 3 ระดับ · Shadow capacity · D-089…D-092 · Checklist · Mockup · ≈ 21 วัน |
| v3 + §1 | 2026-12-21 | Review Closure Matrix 14 ข้อจาก Independent Review: Resolved 1 · Partially 10 · Pending 3 (แทนการประเมินตัวเองเดิม) |
| v3.1 + COO (4) | 2026-12-22 | D-083 Accepted (mock v3.5) · MG-8 (COO): ย้ายเฉพาะงานเปิดที่มีแต่ในชีท · Job No. ในชีทใช้ตรวจซ้ำเท่านั้น · ผูก Project จากแบรนด์ · วันตัดรอบเลิกเพิ่มแถวในชีท |
| v3.1 + COO (3) | 2026-12-22 | D-083 ฉบับใหม่ (เสนอ): งานที่กำลังทำหลายงาน · เริ่มวัน/ปิดวัน · รอ CD ตรวจ · รอบตรวจ CD · "รอข้อมูล" แทน Blocked → Push PM + หน้าใน Production Hub + Morning Brief (ไม่แตะ PM Task Status Board — Phase 3) · พบระบบเดิมนับรอบ 2 ที่ (§11) · F-69 |
| v3.1 + COO (2) | 2026-12-22 | D-095 (COO): หลักการเชื่อมสถานะข้ามระบบ เร็ว + ถูกต้อง — §6.3 + ตัวชี้วัด §18.5 |
| v3.1 + COO | 2026-12-22 | D-081/D-082 Accepted · D-094 (COO): Production Hub เชื่อม Content Planner ใน MVP — §7.8 CPI-1…CPI-5, PH-13, T44, Q10 · ≈ 24 วัน |
| v3.1 + IR2 | 2026-12-22 | Independent Review รอบ 2 = Conditional Pass · §20.1 IR2-C1…C4 · Approved ≠ หลักฐานส่งมอบ (Scheduled ไม่ปิด) · ปุ่ม LINE ตรวจตัวตน/สิทธิ์ · service + ผู้เขียนเดิมพร้อมก่อน Pilot (D-091 → ก่อน Pilot) · CC-5 invalidate ทันที + ตรวจสดทุก Start · T40–T43 |
| **v3.1** | **2026-12-21** | ปิดช่องว่าง Design/AC ทั้ง 14 ข้อ: Resolved 6 · Resolved – รอ COO 8 · Read-only Audit (§4.1: ปุ่ม LINE ของ PM ปิด Done ตรง · Meeting Agent แก้งานเดิม · Make 5 ตัวเขียนฐานงานผลิต) · §7.2a Review Policy · §7.6–7.7 วันที่ + Content Planner · §8.2 C1–C8 · §9.3 · §12.4 LINE gate · §14.3 CC-1…CC-7 · §16.1 audit · §18.2a migration · §19.5 rollback รายองค์ประกอบ · T28–T39 · Checklist §23 แบบคำถาม/ผลกระทบ/ข้อเสนอ/เลื่อนได้ · D-093 · ≈ 22.5 วัน |
