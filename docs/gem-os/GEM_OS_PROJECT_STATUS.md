# GEM OS — Project Status

> **ณ วันที่:** 2026-12-08 · อัปเดตไฟล์นี้ทุกครั้งที่สถานะเปลี่ยน (ไม่สร้างรายงานสถานะไฟล์ใหม่)
> แผน: [Roadmap](GEM_OS_ROADMAP.md) · สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · Decisions: [Decision Log](GEM_OS_DECISION_LOG.md)

## 1. สรุปสำหรับผู้บริหาร
- **Phase ปัจจุบัน:** Phase 1 — Capture · **Priority 1 Task Hub ปิดแล้ว 2026-12-08** (COO เทส acceptance 6 ข้อผ่านหมด — B-1)
- **COO อนุมัติ 2026-12-06:** D-039 Web-first Capture · D-040 งานผลิต → Production Task รอ assign · D-041 Web Push คู่ขนาน · D-042 นิยามงานผลิต/Production Hub
- **กำลังทำ:** **CR-1 Capture (แท็บ "ให้ AI อ่าน" + หลังบ้าน Meeting Agent)** — mockup แบบคลีนผ่านแล้ว 2026-12-07 · เฟส 1 (แยกงานติดตาม → Task Hub, C-19 / D-051) **ใช้งานจริงแล้ว 2026-12-08** (PR #113–#115: หน้าตรวจใหม่, ไม่ผูก Project, AI แยกงานผลิต/ไม่เลือก Bot Inbox) · ถัดไป (D-054): ~~ปรับ mockup แท็บ~~ (อนุมัติแล้ว D-055) → API ล็อกอินเดียว (PR #116, re-paste แล้ว 2026-12-08) → แท็บจริง (โค้ด + E2E เสร็จ รอทดสอบจริง) → ตรวจซ้ำ + QT/โควตาในแท็บ (D-057 · ใช้งานจริงแล้ว 2026-12-08 (PR #122) · Deliverable นับจาก Task Count → ~~อัดเสียง~~ (ตัดออก D-058 — แนบไฟล์เสียงแทน) → D-048 (+ New Task เปิด "ให้ AI อ่าน" ก่อน + จำแท็บล่าสุด · ใช้งานจริงแล้ว 2026-12-08 · PR #124) → ใช้คู่ขนาน 2 สัปดาห์ · SOP: ยังไม่ให้ AI แนะนำงานจาก SOP (0 ตัว Active) — COO ปรับ SOP Event & Roadshow / Influencer & KOL ในแชทแยก · S-1 `gem-edge` รอ B-3
- **Web Push ชุดแรก (D-060 / D-061): ใช้งานจริงแล้ว 2026-12-09** (PR #128–#129) — Task Hub re-paste + `setupEdgeNotify` แล้ว · ตัวส่งดึงข้อมูลทุก 2 นาทีปกติ · iPhone รับ "ส่งทดสอบ" ได้ (Mac/Chrome ส่งถึงแล้วแต่ macOS ไม่แสดง — ตั้งค่าเครื่อง) · ถัดไป: ดูการใช้จริง 1–2 สัปดาห์ แล้วชวนทีมเปิดบนมือถือ
- **2026-12-11:** แก้ Web Push สรุปเช้า: ตารางเวลา `1-5` ใน Cloudflare = อาทิตย์–พฤหัส (เลขวันเริ่มที่ 1 = อาทิตย์) จึงข้ามวันศุกร์ · เปลี่ยนเป็น `MON-FRI` + test กันซ้ำ (รอ merge → deploy gem-edge อัตโนมัติ)
- **2026-12-10:** Gemini ย้ายไปโปรเจกต์ GEM AI (ผูกบิล, เติมเงินล่วงหน้า, key ผูก service account) — Meeting Agent ใช้ key ใหม่แล้ว + เปลี่ยนรุ่นเป็น `gemini-3.5-flash-lite` (2.5 ปิดสำหรับโปรเจกต์ใหม่; เปลี่ยนรุ่นได้ที่ Script Property `GEMINI_MODEL`) · D-062 ช่องผู้รับผิดชอบในหน้า AI อ่าน + ส่งชุดละ 15 (รอ merge + re-paste Meeting Agent) · สคริปต์ครั้งเดียว `GEM_Task_Hub_API/oneoff/MoveMeetingTasks.js` ย้ายงานที่ลงผิดคน · D-062 merged + แท็กแบรนด์/ตัวกรองแบรนด์ในรายการงาน (re-paste Task Hub API แล้ว) · D-063 หน้าต่างงานปุ่มสถานะใหญ่ด้านบน (เฉพาะหน้าเว็บ)
- **ติดอะไร:** COO เทส Meeting Agent 6 ข้อ (ปิด SEC-4 อย่างเป็นทางการ) + เช็ก PM Task Status Board · Gemini key ทุกระบบยังเป็น free tier (ต้องผูกบิล — D-014) · Cloudflare account (Web Push, LINE)
- **Apps Script re-paste:** Capacity Board — **re-paste แล้ว 2026-12-07 (S-0 ✅ ทดสอบผ่าน)** · Task Hub — ตอน W-3 (feed) และก่อนเปิด LINE (A-1)

## 2. Done ✅
| รายการ | หลักฐาน |
|---|---|
| Task Hub backend + frontend, deploy production, pilot UI | PR #89–#94 (merged) |
| Content Planner ใช้ Task Hub login + แสดงงาน Task Hub | PR #95 (merged) |
| Drawer ไม่ปิดเมื่อคลิกข้างนอก + เตือนก่อนทิ้งการแก้ | PR #96 (merged) |
| ชุดเอกสาร GEM OS + รวมเป็น Master Plan 5 ไฟล์ | commits 24a4da0 … 3cd9519 |
| **A-1** Delegate agent key (`actAs`) + source `LINE` + 8 tests | commit 6b7a993 |
| P-0 ยืนยันราคา/limit Cloudflare จากเอกสารทางการ | Master Design §9 |
| Change Requests D-039–D-042 บันทึกแล้ว | Decision Log |
| **SEC-4** Meeting Agent ต้อง login ผ่าน Hub (Task Hub session) | PR #99–#103 · COO แปลง PDF ได้จริงขณะ login |
| **สิทธิ์รายหน้า** 7 เครื่องมือ (`Access.js`) + แท็บ "สิทธิ์เข้าหน้า" / "ค่าเริ่มต้นตาม Role" (ติ๊กหลายช่องแล้วบันทึกครั้งเดียว, ล้างค่าเฉพาะคนที่ตรง Role อัตโนมัติ) · เมนู Hub ซ่อนตามสิทธิ์ · บัญชีที่ sidebar ล่างซ้าย | PR #100–#102 · re-paste แล้ว |
| ถอดป้าย "เข้าสู่ระบบเป็น…" (Meeting Agent, Capacity Board) | PR #103 |
| **D-052** PM เห็นงานทั้งทีม + ภาพรวมทีมใน Task Hub (ดูอย่างเดียว) | PR #104 · re-paste แล้ว 2026-12-07 |
| หน้าจัดการผู้ใช้เรียงตามตำแหน่ง (CEO → COO → PM → อื่น ๆ) | PR #107 |
| **Priority 1 Task Hub acceptance** (#2, #3, #15, #21, #32, #34) บนระบบจริง | COO ยืนยันผ่านหมด 2026-12-08 |
| **D-048** + New Task เปิด "ให้ AI อ่าน" ก่อน + จำแท็บล่าสุด | PR #124 (merged 2026-12-08) |
| **Mockup Capture แบบคลีน** (composer, QT ย้ายไปหน้าตรวจ — D-053) — COO อนุมัติ | PR #105–#106 · `docs/gem-os/mockups/capture-mockup.html` |

## 3. In Progress ⏳
| รายการ | สถานะ | ติดที่ |
|---|---|---|
| S-0 Capacity Board auth + scoped key งานรอ assign | ✅ เสร็จ 2026-12-07 — merge (#97) + re-paste + ทดสอบจริงผ่าน (login badge, Created By (Hub) = ชัย บน Task 646, เปิดตรงไม่ผ่าน Hub ถูกบล็อก) | — |
| Login ที่ sidebar ของ Hub (`hub-auth.js`) — login ครั้งเดียวใช้ได้ทุกเครื่องมือ · ตรวจ login ซ้ำทุกครั้งที่เปิด Hub | โค้ด + E2E เสร็จ 2026-12-07 — ไม่ต้อง re-paste | — |
| CR-1 เฟส 1: แยกงานติดตาม → Task Hub ในหลังบ้าน Meeting Agent (`MeetingFollowUp.js`) — General / Operation / Project Management สร้างใน Task Hub ด้วยบัญชีคนกด (Task Type = Follow-up, ผู้รับผิดชอบเริ่มต้น = คนกด, ผูก Project/Brand, ลิงก์โฟลเดอร์ transcript) · งานผลิตยังเข้า Production Tasks | ใช้งานจริงแล้ว (งานเข้า Task Hub ได้) · 2026-12-08 หน้าตรวจใหม่: เลือก Project ทุกการ์ด, สลับงานติดตาม/งานผลิตรายแถว, ปุ่ม "สร้างงาน N รายการ", font Prompt, ตัวเลือก "ไม่ผูก Project" สำหรับงานติดตาม (แบรนด์ไม่บังคับ) · Task Hub แสดงแถว Project · รอ re-paste `Index.html` + `CapacityStandards.js` + `MeetingAnalyze.js` | — |
| CR-1 เฟส 2–5: ตรวจซ้ำ + QT/โควตา · SOP · แท็บใน Task Hub (อัดเสียงตัดออก D-058 — แนบไฟล์เสียงแทน) · pilot 2 สัปดาห์ แล้วซ่อนเมนู Meeting Agent | ~6.5 วัน | เฟส 5 ต้องมี B-5 (Gemini key ผูกบิล) |

## 4. Not Started ⬜
| รายการ | เริ่มได้เมื่อ |
|---|---|
| S-1 โครง `gem-edge` + `auth/` + D1 | ✅ โค้ดเสร็จพร้อม Web Push (2026-12-09) · deploy ครั้งแรกหลัง merge |
| Workstream A: C-1 intake · C-2 หน้าเว็บ · C-3 routing · C-4 tests | หลัง S-1 · C-1 จริงต้องมี B-5 · C-3 งานผลิตต้องมี S-0 |
| Workstream A: L-1…L-3 LINE | หลัง Web Capture + B-4 |
| Workstream B: W-1…W-5 Web Push | ⏳ ชุดแรก (D-060) โค้ดเสร็จ · VAPID key สร้างใน CI ตรงเข้า Cloudflare Secrets |
| Access Management (U-1, U-2, U-3, U-5) | B-6 |
| POC P-1…P-8, PDF-1…5 | staging พร้อม + B-7 |
| Priority 4–6 (Production Hub, Visibility, Traffic) | ตาม gate — Q-A1 ก่อน |

## 5. Blockers & Dependencies
| # | Blocker | เจ้าของ | Block อะไร |
|---|---|---|---|
| B-1 | ✅ ปิดแล้ว 2026-12-08 — COO เทส acceptance 6 ข้อบนระบบจริงผ่านหมด | — | — |
| B-2 | ✅ ปิดแล้ว 2026-12-07 — Capacity Board ต้อง login Task Hub | — | — |
| B-3 | Cloudflare account บริษัท ✅ · 2FA ✅ (2026-12-08) · token ใส่ GitHub Secrets แล้ว (D-059) · **เหลือ:** admin สำรอง | COO | deploy staging ทั้งสอง workstream |
| B-4 | LINE OA ใหม่ + Messaging API channel | COO | L-1…L-3 (ไม่ block Web Capture แล้ว) |
| B-5 | Gemini API key จากโปรเจกต์ที่เปิด billing + budget alert — ✅ Meeting Agent แล้ว (โปรเจกต์ GEM AI, 2026-12-10) · เหลือ Capacity Board / Content Planner / Graphic Brief / Social Assistant: key แยกต่อเครื่องมือ + เช็กว่าไม่เรียกรุ่น 2.5 · ✅ ตั้งงบเตือน GEM AI แล้ว (2026-12-10) · **พักไว้ตามที่ COO สั่ง** — ทำเมื่อเครื่องมือเหล่านั้นใช้ AI มากขึ้น | COO | C-1 บน staging |
| B-6 | อนุมัติ Permission Matrix ([08 §3](08_ACCESS_MANAGEMENT.md)) | COO | Access Management / offboarding เต็มรูปแบบ |
| B-7 | PDF ตัวอย่าง 10 ไฟล์ + ลายมือ Goodnotes 5–10 หน้า | PM / COO | POC PDF + ลายมือ |
| B-8 | VAPID key pair ใส่ Cloudflare Secrets (Claude ให้คำสั่ง) | COO | W-4 |

## 6. Decisions ที่ยังรอ COO
0. ~~CR-1 (D-044)~~ — **อนุมัติแล้ว + mockup ผ่าน 2026-12-07** (D-051 แยกงาน/สิทธิ์ · D-052 PM เห็นทั้งทีม · D-053 QT ในหน้าตรวจ)
0b. **Repo เป็น Public** — ชั้น 1 ✅ ใช้งานแล้ว (#108 + Pages Source = GitHub Actions; COO ตรวจแล้ว Hub เปิดได้, CLAUDE.md 404) · ชั้น 2 = เปลี่ยน repo เป็น Private + GitHub Pro/Team — **COO กำลังพิจารณา**
0a. ~~D-045 / D-046 / D-047 / D-048 / D-049~~ — **อนุมัติแล้ว 2026-12-07** (QT + SOP อยู่ใน Capture Release, ~8–9 วัน) · COO แนะนำให้ปรับ SOP: Media Support 2.4, Event Criticality, เพิ่ม Client Onboarding SOP
1. **D-035** — Queues (ฟรี) สำหรับงานยาว; Workers Paid เฉพาะเมื่อ CPU เกิน → แนะนำอนุมัติ
2. **D-032 + Permission Matrix (B-6)**
3. **D-023** — ยืนยันหลัก "rules ที่ต้นทาง, delivery ที่ engine"
4. Personal Brain คืออะไร + GEM Brain เก็บที่ไหน (สำหรับ Backlog F-01 — ไม่อยู่ใน MVP)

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
| C-15 | prompt Immediate Priority: "Web Capture ตามลำดับ Release เดิม" vs COO ต้องการเว็บก่อน | Change Request → D-039 |
| C-16 | "Production items มีการติดตามส่งต่อ" ตีความได้ 2 แบบ | Change Request → D-040 (Production Task รอ assign) |
| C-17 | "แก้เฉพาะ Task Hub Core" แต่ D-040 ต้องพึ่ง Capacity Board | เพิ่ม S-0 เป็น dependency |
| C-18 | คำว่า Production Hub ถูกใช้ 2 ความหมาย | นิยาม D-042 |
| C-19 | Meeting Agent สร้างทุก sub task (รวม General / Operation / Project Management ที่อาจเป็นงานติดตาม) ลง Production Tasks DB — ขัด D-002/D-003 | แก้แล้วในโค้ด CR-1 เฟส 1 (รอ re-paste) |
| C-20 | Master Design §5 วาง intake ใหม่ใน `gem-edge` ซ้ำกับความสามารถของ Meeting Agent (ขัด D-043) | CR-1 |
| C-21 | `CapacityStandards.js` เป็นสำเนากติกา Capacity Board (2 ที่) | คงไว้ (เจ้าของกำหนดให้แยกโปรเจกต์) · ระบุใน Audit §8.7 ว่าต้องแก้คู่กัน |

ไม่พบ requirement ที่ขัดกับ Approved decision ของ COO หลังการรวม

## 8. Security items ที่ต้องปิดก่อนประกาศ production ของ GEM OS
| รายการ | ระดับ | สถานะ |
|---|---|---|
| Capacity Board ไม่มี auth (B-2) — รวม `google.script.run` ไม่ใช่แค่ `doPost` | สูง | ✅ ปิดแล้ว (S-0 re-paste 2026-12-07) |
| Meeting Agent ไม่มี auth (SEC-4) | สูง | ✅ โค้ดเสร็จ + re-paste แล้ว (PR #99–#103) — รอ COO เทส 6 ข้อเพื่อปิดทางการ |
| Content Planner: ทุกคนที่มีติ๊กลบ content / จัดการลิงก์ลูกค้าได้ | กลาง | COO ปิดติ๊ก Planner ของ Graphic แล้ว 2026-12-07 (Production Hub จะแทน) |
| Content Performance ใช้ static Web Approval Code (P-07) | กลาง | Proposed |
| GAS URL อยู่ใน `index.html` สาธารณะ (F-23) | ต่ำ–กลาง | Future |
| Origin github.io แชร์กับ repo อื่น (R-6) | ยอมรับใน MVP | ไม่มีโดเมนบริษัท |
| Repo Public: เว็บ Pages เคยเผยแพร่ทั้ง repo (เอกสาร, โค้ด GAS, ไฟล์ข้อมูล) | กลาง | ✅ ชั้น 1: deploy เฉพาะ `site-files.txt` (Pages Source = GitHub Actions) + ลบไฟล์ข้อมูล/อีเมลออกจากไฟล์ปัจจุบัน · ⬜ ชั้น 2: repo Private (ปิดประวัติ commit ด้วย) |
