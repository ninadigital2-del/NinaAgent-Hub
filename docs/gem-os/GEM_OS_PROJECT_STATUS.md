# GEM OS — Project Status

> **ณ วันที่:** 2026-12-06 · อัปเดตไฟล์นี้ทุกครั้งที่สถานะเปลี่ยน (ไม่สร้างรายงานสถานะไฟล์ใหม่)
> แผน: [Roadmap](GEM_OS_ROADMAP.md) · สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · Decisions: [Decision Log](GEM_OS_DECISION_LOG.md)

## 1. สรุปสำหรับผู้บริหาร
- **Phase ปัจจุบัน:** Phase 1 — Capture · Priority 1 (Task Hub pilot) ใช้งานจริงแล้ว รอปิด acceptance 6 ข้อ · Priority 2 (Release 1A LINE) เริ่มแล้ว 1/7 งาน
- **ขอบเขตที่กำลังทำ:** Release 1A LINE Quick Capture ตาม D-028–D-031, D-033 — **ไม่ขยาย**
- **ติดอะไร:** งาน setup ของ COO (Cloudflare, LINE OA, Gemini key) และการอนุมัติ Permission Matrix
- **Apps Script re-paste:** ยังไม่ต้อง — `dist/TaskHubAPI.gs` มี A-1 (additive) แล้ว จะ re-paste พร้อมเพิ่ม hash ของ `edge-line` ตอน `gem-edge` staging พร้อม

## 2. Done ✅
| รายการ | หลักฐาน |
|---|---|
| Task Hub backend + frontend, deploy production, pilot UI | PR #89–#94 (merged) |
| Content Planner ใช้ Task Hub login + แสดงงาน Task Hub | PR #95 (merged) |
| Drawer ไม่ปิดเมื่อคลิกข้างนอก + เตือนก่อนทิ้งการแก้ | PR #96 (merged) |
| ชุดเอกสาร GEM OS: audit, architecture, evaluation, access, PDF | commits 24a4da0, 2110df7, f4520b8 |
| **A-1** Delegate agent key (`actAs`) + source `LINE` + 8 tests (auth 37 ผ่าน, ทั้ง suite ผ่าน) | commit 6b7a993 |
| P-0 ยืนยันราคา/limit Cloudflare จากเอกสารทางการ | Master Design §9 |
| รวมเอกสารเป็น Master Plan 5 ไฟล์ | ไฟล์นี้ |

## 3. In Progress ⏳
| รายการ | สถานะ | ติดที่ |
|---|---|---|
| Task Hub acceptance บนระบบจริง (#2, #3, #15, #21, #32, #34) | รอทดสอบ | B-1 |
| Release 1A | 1/7 (A-1 เสร็จ) | A-2 ต้องมี Cloudflare account (B-3) |

## 4. Not Started ⬜
| รายการ | เริ่มได้เมื่อ |
|---|---|
| A-2 `gem-edge` skeleton + D1 | B-3 |
| A-3 LINE gateway + binding | B-3, B-4 |
| A-4 Intake (รวม PDF) | B-5 (+ B-7 สำหรับ PDF) |
| A-5 Review · A-6 ปุ่มผูก LINE · A-7 Tests | หลัง A-3/A-4 |
| Release 1B Hub Quick Capture | หลัง A-4/A-5 |
| Web Push MVP (W-1…W-5) | หลัง 1A ใช้งานได้ + VAPID |
| Access Management (U-1…U-5 ยกเว้น U-4) | B-6 |
| POC P-1…P-7, PDF-1…5 | staging พร้อม (B-3…B-5, B-7) |
| Priority 4–6 (Production Hub, Visibility, Traffic) | ตาม gate — Q-A1 ก่อน |

## 5. Blockers & Dependencies
| # | Blocker | เจ้าของ | Block อะไร |
|---|---|---|---|
| B-1 | Task Hub acceptance 6 ข้อบนระบบจริง | COO | ปิด Priority 1 / ขยาย pilot |
| B-2 | 🔴 Capacity Board ไม่มี authentication (`ANYONE_ANONYMOUS`, `doPost` แก้/ลบ Notion) | COO อนุญาตให้แก้ (P-04) | ประกาศ production ของ GEM OS |
| B-3 | Cloudflare account บริษัท (อีเมลกลาง + 2FA + admin สำรอง — Q-N2) + สิทธิ์ deploy | COO | A-2 เป็นต้นไป |
| B-4 | LINE OA ใหม่ + Messaging API channel (staging/production) | COO | A-3, ทดสอบ 1A |
| B-5 | Gemini API key จากโปรเจกต์ที่เปิด billing (paid tier) + budget alert | COO | A-4 (ห้ามใช้ข้อมูลลูกค้ากับ free tier) |
| B-6 | อนุมัติ Permission Matrix ([08 §3](08_ACCESS_MANAGEMENT.md)) | COO | Access Management |
| B-7 | PDF ตัวอย่างจริง 10 ไฟล์ (text-based + สแกน) | PM | POC PDF, ส่วน PDF ของ A-4 |

## 6. Decisions ที่ต้องการจาก COO (เฉพาะที่ block หรือกระทบ scope)
1. **D-035** — อนุมัติใช้ Cloudflare Queues (ฟรีแล้ว) สำหรับงาน PDF/เสียงยาว และอัปเกรด Workers Paid เฉพาะเมื่อ POC วัดว่า CPU เกิน → แนะนำ **อนุมัติ** (ไม่มีค่าใช้จ่ายเพิ่ม เว้นแต่ POC ชี้)
2. **D-034** — สร้าง "งานติดตาม" ให้ PM เมื่อ capture เจองานผลิต → แนะนำ **อนุมัติ** (กันงานหายช่วงที่ Production Hub ยังไม่พร้อม)
3. **D-032 + Permission Matrix (B-6)**
4. **P-04** — อนุญาตแก้ Capacity Board auth (B-2)
5. **D-023** — ยืนยันหลัก "rules ที่ต้นทาง, delivery ที่ engine"

## 7. Consolidation Check (2026-12-06) — ความซ้ำ/ขัดแย้งที่พบและการแก้
| # | ประเด็น | การแก้ |
|---|---|---|
| C-1 | เลข Decision 3 ชุด (Brief D-001–010, Claude Doc D-011–016, ADR-OS→D-017–035) | รวมใน Decision Log เดียว |
| C-2 | Claude Doc ข้อเสนอ Multimodal Intake: intake ใน GAS, ร่างใน CacheService, LINE identity ใน Notion | Superseded โดย D-028/D-031 · ให้ repo เป็น SoT |
| C-3 | 02 Architecture (3 Workers, Outbox, 7 events) และ 04 Plan ขัดกับ 07 Lean MVP | รวมเป็น Master Design + Roadmap; ลบ 04 |
| C-4 | D-027 (Accepted: ไม่ใช้ Queues) vs D-035 (Proposed: ใช้ Queues) | D-035 เป็นข้อเสนอแก้ D-027 รอ COO — ยังไม่ใช้ Queues จนกว่าอนุมัติ |
| C-5 | เหตุผลเดิมของ D-035 "ต้อง Paid เพื่อใช้ Queues" ล้าสมัย (Queues มีใน Free ตั้งแต่ 2026-02-04) | แก้เหตุผล: Paid ขึ้นกับ CPU เท่านั้น |
| C-6 | 09 §9 นับ Workers Paid เป็น "จำเป็น" แต่ Roadmap เป็นแบบมีเงื่อนไข | ใช้ตัวเลขใน Master Design §9 (Free ≈ 90–160 บาท; Paid ≈ 250–350 บาท) |
| C-7 | D-023 (ADR-OS-007) ไม่อยู่ในรายการอนุมัติ 2026-12-04 แต่เอกสารเดิมใช้เหมือนอนุมัติแล้ว | ย้ายเป็น Proposed |
| C-8 | Schema ร่างใน 02 (`followup/production/none`) vs 09 (`task/production/info/unclear`) | ใช้ของ 09 |
| C-9 | requestId `intake:<id>:<i>` ใน 02 ไม่ผ่าน regex เดิม | ใช้ `line-<jobId>-<i>` |
| C-10 | `inbox.triage` = COO คนเดียว (ปัจจุบัน) vs ข้อเสนอ Manager triage ใน 08 | พฤติกรรมเดิมคงอยู่; ข้อเสนอ = P-05 |
| C-11 | "Universal Capture" อาจถูกเข้าใจเป็นระบบใหม่ | บันทึก D-036: เป็นการขยาย Intake เดิม |
| C-12 | 03 ระบุ limit Cloudflare เป็น Assumption | ยืนยันแล้วใน Master Design §9 |
| C-13 | สถานะใน `docs/gem-task-hub/README.md` ยังเขียน "Staging build รอ deploy" | แก้ให้ชี้มาไฟล์นี้ |
| C-14 | D-008 (central DB) กับข้อเสนอ 06 ยังไม่ตัดสิน | ไม่ขัดกัน — รอ Q-A1 ก่อน Priority 4 |

ไม่พบ requirement ที่ขัดกับ Approved decision ของ COO หลังการรวม

## 8. Security items ที่ต้องปิดก่อนประกาศ production ของ GEM OS
| รายการ | ระดับ | สถานะ |
|---|---|---|
| Capacity Board ไม่มี auth (B-2) | สูง | รออนุญาตแก้ |
| Content Performance ใช้ static Web Approval Code (P-07) | กลาง | Proposed |
| GAS URL อยู่ใน `index.html` สาธารณะ (F-23) | ต่ำ–กลาง | Future |
| Origin github.io แชร์กับ repo อื่น (R-6) | ยอมรับใน MVP | ไม่มีโดเมนบริษัท |
