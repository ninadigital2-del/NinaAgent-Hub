# GEM OS — Edge Infrastructure, Central Notification & Intelligent Work Capture

> North Star: **Zero Invisible Work** · One Notification Engine. Multiple Systems. · One Infrastructure. Multiple Delivery Channels.

**สถานะ (2026-12-06):** Phase 1 — Capture · COO อนุมัติ Web-first Capture + Web Push คู่ขนาน (D-039–D-042) · กำลังทำ Capacity Board auth → `gem-edge` · รายละเอียด → [Project Status](GEM_OS_PROJECT_STATUS.md)

## Master Plan — Single Source of Truth (อ่าน 5 ไฟล์นี้ก่อน)
| ไฟล์ | ตอบคำถาม |
|---|---|
| [GEM_OS_MASTER_DESIGN.md](GEM_OS_MASTER_DESIGN.md) | ระบบออกแบบอย่างไร (architecture, security, data, cost) — **ชนะเอกสารอื่นเมื่อขัดกัน** |
| [GEM_OS_ROADMAP.md](GEM_OS_ROADMAP.md) | ทำอะไร ลำดับไหน ใช้เวลาเท่าไร ทดสอบอย่างไร |
| [GEM_OS_DECISION_LOG.md](GEM_OS_DECISION_LOG.md) | อะไรอนุมัติแล้ว / รออนุมัติ / ถูกแทน + open questions |
| [GEM_OS_FEATURE_BACKLOG.md](GEM_OS_FEATURE_BACKLOG.md) | อะไรยังไม่อยู่ใน MVP (Proposed / Future) |
| [GEM_OS_PROJECT_STATUS.md](GEM_OS_PROJECT_STATUS.md) | เสร็จ / กำลังทำ / ยังไม่เริ่ม, blockers, สิ่งที่ต้องการจาก COO |

## Supporting Specs
| ไฟล์ | เนื้อหา |
|---|---|
| [01_SYSTEM_AUDIT.md](01_SYSTEM_AUDIT.md) | ตรวจระบบเดิม, reuse map, security findings |
| [03_EVALUATION_AND_COST.md](03_EVALUATION_AND_COST.md) | Cloudflare Web Push vs FCM vs OneSignal |
| [06_GRAPHIC_PRODUCTION_REDESIGN.md](06_GRAPHIC_PRODUCTION_REDESIGN.md) | ชีทงานกราฟิก: สิ่งที่พบ + ข้อเสนอ Production Allocation |
| [08_ACCESS_MANAGEMENT.md](08_ACCESS_MANAGEMENT.md) | User & Access Management, Permission Matrix (รออนุมัติ) |
| [09_PDF_CAPTURE.md](09_PDF_CAPTURE.md) | Phase 1 PDF Capture |
| [10_SOP_INTELLIGENCE_REVIEW.md](10_SOP_INTELLIGENCE_REVIEW.md) | Company-Level SOP + Pitching ใน SOP Intelligence (D-068 Accepted — design) |
| [11_PERMISSION_MATRIX_AS_IS.md](11_PERMISSION_MATRIX_AS_IS.md) | Permission Matrix ตามที่ระบบทำงานจริง เทียบ doc 08 (Draft เพื่อ COO ตรวจ, B-6) |
| [14_STATUS_OWNERSHIP_MATRIX.md](14_STATUS_OWNERSHIP_MATRIX.md) | Status Ownership & Transition Matrix — ใครเขียนสถานะอะไร, transition, กติกา bulk/mirror, Delivery vs Publishing Date (Supporting spec, D-088) |
| [13_PRODUCTION_HUB_DESIGN_REVIEW.md](13_PRODUCTION_HUB_DESIGN_REVIEW.md) | Production Hub Design Review **v3.1** — Review Closure Matrix 14 ข้อ (ไม่มีช่องว่าง Design ค้าง), Read-only Audit ผู้เขียน `Status` (รวม Make.com), Review feedback closure, Capacity logic + shadow run, Brief Readiness, Data Integrity, Migration, Review Queue parity, LINE, Rollback 3 ระดับ, Decision Approval Checklist, Mockup (Proposed, Phase 2) |
| [15_PERFORMANCE_AUDIT.md](15_PERFORMANCE_AUDIT.md) | Performance Audit + Benchmark Plan (Draft — รอ Independent Review + COO) |
| [17_PM_WORKSPACE_BUILD_PLAN.md](17_PM_WORKSPACE_BUILD_PLAN.md) | PM Workspace: แผนลงมือทำ + เกณฑ์ตรวจรับ (F-30a, D-124, D-125, D-127) |
| [16_DESIGN_SYSTEM.md](16_DESIGN_SYSTEM.md) | กติกาหน้าตากลางของทุกหน้า: สี ฟอนต์ เมนู แถวงาน tag (D-096) |

เอกสารเดิมที่รวมแล้ว: `02_ARCHITECTURE` → Master Design · `04_PLAN` → Roadmap + Master Design · `05_DECISIONS` → Decision Log · `07_LEAN_MVP` → Roadmap + Master Design (ดูประวัติใน git)
นอก repo: Master Design Brief v0.1 (ต้นฉบับอยู่กับ COO) · Claude Doc ข้อเสนอ Multimodal Intake (บางส่วน Superseded — ดู Decision Log §3)

## Handoff (รูปแบบ 9 ส่วนตาม Master Brief)
1. **Objective** — รวมแผน GEM OS เป็น baseline เดียวสำหรับ COO และ AI ที่ทำงานร่วม
2. **Inputs reviewed** — เอกสาร 01–09, Master Brief v0.1, COO Decisions 2026-12-04, Claude Doc Multimodal Intake, Task Hub docs, เอกสาร Cloudflare ทางการ
3. **Confirmed facts** — Task Hub ใช้งานจริง; A-1 delegate key เสร็จ; limit Cloudflare ยืนยันแล้ว (Queues มีใน Free)
4. **Changes** — เอกสารเท่านั้น: รวม 02/04/05/07 เป็น 5 ไฟล์หลัก ไม่แก้ code/database/production config
5. **Assumptions** — ค่า Gemini, โควตา LINE push, GAS quota ของ polling
6. **Open questions** — Decision Log §4
7. **Risks** — Master Design §11
8. **Verification** — POC + acceptance tests ใน Roadmap §3–4
9. **Next owner** — COO: B-1, B-3–B-6 + decisions ใน Status §6 → Claude: A-2 เมื่อ B-3 พร้อม
