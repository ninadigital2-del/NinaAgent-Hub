# GEM OS — Edge Infrastructure, Central Notification & Multimodal Capture

> North Star: **Zero Invisible Work** · One Notification Engine. Multiple Systems. · One Infrastructure. Multiple Delivery Channels.

**สถานะ:** COO อนุมัติ Technology Direction แบบ Lean MVP (2026-12-04) → ขอบเขต release แรกอยู่ที่ **[07_LEAN_MVP.md](07_LEAN_MVP.md)** · เอกสาร 01–06 เป็นทิศทางระยะยาว
เอกสารเกี่ยวข้อง: [GEM Task Hub](../gem-task-hub/README.md) · Master Design Brief "Zero Invisible Work" v0.1 (ยังไม่อยู่ใน repo) · ข้อเสนอ Multimodal Intake & LINE (Claude Doc — D-011…D-016)

## Deliverables (ตาม brief §16)
| # | Deliverable | ที่อยู่ |
|---|---|---|
| 1 | Existing System Audit | [01_SYSTEM_AUDIT.md](01_SYSTEM_AUDIT.md) |
| 2 | Recommended Architecture | [02 §1, §3](02_ARCHITECTURE.md) |
| 3 | Cloudflare vs FCM vs OneSignal | [03 §1](03_EVALUATION_AND_COST.md) |
| 4 | Architecture Diagram | [02 §2](02_ARCHITECTURE.md) |
| 5 | Notification Data Model | [02 §5.5](02_ARCHITECTURE.md) |
| 6 | Authentication & Security Design | [02 §6](02_ARCHITECTURE.md) |
| 7 | Event Processing Flow | [02 §5.2–5.4](02_ARCHITECTURE.md) |
| 8 | GAS Integration Plan | [02 §7](02_ARCHITECTURE.md) |
| 9 | PWA & Service Worker Strategy | [02 §8–9](02_ARCHITECTURE.md) |
| 10 | Estimated Monthly Cost | [03 §3](03_EVALUATION_AND_COST.md) |
| 11 | POC Plan | [04 §2](04_PLAN.md) |
| 12 | Implementation Roadmap | [04 §1](04_PLAN.md) |
| 13 | Acceptance Tests | [04 §3](04_PLAN.md) |
| 14 | Risks & Limitations | [04 §4](04_PLAN.md) |
| 15 | Required Setup by COO | [04 §5](04_PLAN.md) |
| 16 | ADR | [05_DECISIONS.md](05_DECISIONS.md) |
| + | ชีทงานกราฟิก: สิ่งที่พบ + ข้อเสนอออกแบบใหม่ | [06_GRAPHIC_PRODUCTION_REDESIGN.md](06_GRAPHIC_PRODUCTION_REDESIGN.md) |
| ★ | **Lean MVP — Implementation Plan (Approved)** | [07_LEAN_MVP.md](07_LEAN_MVP.md) |
| ★ | Central User & Access Management (Permission Matrix รออนุมัติ) | [08_ACCESS_MANAGEMENT.md](08_ACCESS_MANAGEMENT.md) |
| ★ | Phase 1 PDF Capture Addendum | [09_PDF_CAPTURE.md](09_PDF_CAPTURE.md) |

## Handoff (รูปแบบ 9 ส่วนตาม Master Brief)
1. **Objective** — Web Push กลางสำหรับ GEM OS + ระบบบันทึกงานหลาย input ที่ใช้ได้เร็วที่สุด + ตรวจโครง GEM ว่าอะไรใช้ต่อได้ (รวมชีทงานกราฟิก)
2. **Inputs reviewed** — source ทั้ง repo (Task Hub API, Capacity Board, Review Queue, Meeting Agent, Content Planner, Hub frontend), Notion Tasks DB schema + views, ชีทส่วนตัวของดีไซเนอร์, GEM_Graphic_Master, brief "Central Notification & Cloudflare", Master Brief v0.1
3. **Confirmed facts** — ไม่มี PWA/SW; Task Hub มี session + `whoami` + idempotency + reconcile + email alert อยู่แล้ว; payload Task Hub จำกัด 32 KB; Gemini audio/image pattern มีแล้ว 2 ที่; งานกราฟิกถูกบันทึก 3 ที่และ capacity นับจำนวนแถว; Capacity Board ไม่มี auth ระดับ action
4. **Changes / proposal** — Cloudflare เป็น edge (3 Worker แยก boundary), D1 เก็บแค่ infra data, Outbox ใน GAS, Capture ก่อน Notify, Production Allocation บน Notion แทนชีท 7 ไฟล์
5. **Assumptions** — ราคา/limit Cloudflare (เปิดหน้าเอกสารจาก environment นี้ไม่ได้), library Web Push บน Workers, ดีเลย์ 1–2 นาทียอมรับได้, deployment setting ของ Capacity Board
6. **Open questions** — Q-A1 (ระบบหลักงานผลิต), Q-N1 (custom domain), Q-N2 (เจ้าของ Cloudflare account), Q-N3 (ดีเลย์), Q-N4 (quiet hours), Q-N5 (รายละเอียดบน lock screen), Q-P1–P4 (งานผลิต)
7. **Risks** — iOS ต้อง Add to Home Screen, CPU limit ของ Free plan, accepted ≠ displayed, origin github.io แชร์กัน (ดู 04 §4)
8. **Verification** — POC P-0…P-8 + acceptance tests ใน 04 §3 ก่อนประกาศ Final
9. **Next owner** — CEO/COO: อนุมัติ architecture + ตอบ Q-A1, Q-N1, Q-N2 → Claude: Phase 1 spike (P-0…P-3) บน test environment
