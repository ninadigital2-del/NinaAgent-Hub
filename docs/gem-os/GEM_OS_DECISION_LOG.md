# GEM OS — Decision Log

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06 · รวม Decision ทั้งหมดของ GEM OS ไว้ที่เดียว (Master Brief D-001–D-010, ข้อเสนอ Multimodal Intake D-011–D-016, ADR-OS D-017–D-035, COO clarification D-036–D-038)
> ADR ของโมดูล Task Hub (ADR-001–015) อยู่ที่ [GEM_TASK_HUB_DECISIONS.md](../gem-task-hub/GEM_TASK_HUB_DECISIONS.md) — ไม่คัดลอกซ้ำ
> **Change control (Brief §13.4):** Accepted decision เปลี่ยนได้เฉพาะเมื่อ COO/CEO อนุมัติ → เพิ่มแถวใหม่ที่ supersede แถวเดิม ห้ามแก้ข้อความเดิม
> สถานะ: **Accepted** · **Proposed** (รออนุมัติ) · **Superseded** (มีแถวใหม่แทน) · **Deferred**

## 1. Approved / Accepted

| ID | Decision | ที่มา | สถานะ |
|---|---|---|---|
| D-001 | "Zero Invisible Work" is the North Star | Master Brief | Confirmed direction |
| D-002 | Task Hub remains focused on non-deliverable work | Master Brief | Confirmed |
| D-003 | Deliverable work belongs in Production, not Task Hub | Master Brief | Confirmed |
| D-004 | The same work should not be entered twice; related records may be linked | Master Brief | Confirmed direction |
| D-005 | CEO assigns the Creative owner at project start; PM manages the operational queue | Master Brief | Confirmed |
| D-006 | PM currently decides urgent queue insertion | Master Brief | Confirmed |
| D-007 | Creative and Graphic capacity must be combined per person where roles overlap | Master Brief | Confirmed design consequence |
| D-008 | Replace isolated personal Production sheets with a central database and personal views | Master Brief | Accepted proposed direction; pending audit and architecture decision (Q-A1, ดู [06](06_GRAPHIC_PRODUCTION_REDESIGN.md)) |
| D-009 | Visibility and compliance precede Traffic automation | Master Brief | Confirmed direction |
| D-010 | AI auto-allocation is deferred until data and governance are mature | Master Brief | Confirmed direction |
| D-011 | Intake ตัวเดียวใช้ร่วมทุกช่องทาง capture (LINE, Hub) | Multimodal Intake proposal → COO D3 | Accepted (ยืนยันโดย D-030) — ส่วน "intake actions อยู่ใน GAS" ถูกแทนโดย D-028 |
| D-012 | ใช้ LINE OA ใหม่สำหรับ capture ไม่ใช้ OA เดิมของ Make | Multimodal Intake proposal → COO D4 | Accepted (ไม่แตะ OA/Make เดิม — D-031) |
| D-013 | Cloudflare เป็น gateway รับ LINE webhook/media | Multimodal Intake proposal → COO tech direction | Accepted (รวมเป็น D-017/D-028) |
| D-014 | Gemini paid tier สำหรับข้อมูลลูกค้า | Multimodal Intake proposal → COO tech direction | Accepted ภายใต้ privacy + cost review |
| D-015 | AI ทำร่าง คนยืนยันก่อนสร้างงาน | Multimodal Intake proposal + Brief principle | Accepted |
| D-016 | ร่างที่เป็นงานผลิตไม่ถูกสร้างใน Task Hub | Multimodal Intake proposal (ตาม D-003) | Accepted · ปลายทางของงานผลิต = Production Task รอ assign (D-040) |
| D-017 | Cloudflare เป็น Edge layer ของ GEM OS (ADR-OS-001) | ADR-OS | Accepted 2026-12-04 |
| D-018 | Notion/GAS เป็น business layer; D1 เก็บเฉพาะ infrastructure data (ADR-OS-002) | ADR-OS | Accepted 2026-12-04 |
| D-019 | Web Push มาตรฐาน (VAPID) บน Workers (ADR-OS-003) — FCM fallback = Deferred | ADR-OS | Accepted 2026-12-04 |
| D-021 | Identity = Task Hub session ผ่าน `whoami` (ADR-OS-005) | ADR-OS | Accepted 2026-12-04 |
| D-024 | Privacy-safe payload เป็นค่าเริ่มต้น (ADR-OS-008) | ADR-OS | Accepted 2026-12-04 · *Web Push แสดงชื่องานตาม D-061* |
| D-025 | Service Worker ไม่มี fetch handler ใน Phase 1 (ADR-OS-009) | ADR-OS | Accepted 2026-12-04 |
| D-027 | ไม่ใช้ Queues / Durable Objects / Agents SDK ในช่วงแรก (ADR-OS-011) | ADR-OS | Accepted 2026-12-04 · ส่วน Queues อาจถูกแก้โดย D-035 (Proposed) |
| D-028 | **Worker เดียว `gem-edge`** — module แยก, auth ต่อ route, scoped keys, secrets staging/prod แยก, 2FA ไม่ใช่ runtime security, แยก Worker ได้ภายหลัง (ADR-OS-012 = COO Decision 1) | COO 2026-12-04 | Accepted |
| D-029 | **Notification polling** Activity Log ทุก 2 นาที — cursor, dedupe, retry, recovery, lease, failure log, read-only, completeness, permission re-check, usage monitor; ไม่รับประกันเวลา (ADR-OS-013 = COO Decision 2) | COO 2026-12-04 | Accepted |
| D-030 | **LINE-first** — Release 1A LINE text/voice/audio/image/PDF + หลายรายการ + review + Task Hub; 1B Hub Quick Capture ไม่ block 1A (ADR-OS-014 = COO Decision 3) | COO 2026-12-04 | **Superseded โดย D-039** (ลำดับช่องทาง) — ขอบเขต input/review/Task Hub ยังใช้ |
| D-031 | **LINE identity binding ใน D1** — Notion GEM Team Member เป็น master + ผู้ตัดสิน Active/สิทธิ์; D1 เก็บแค่ binding; ไม่แตะ LINE Identities/Make (ADR-OS-015 = COO Decision 4) | COO 2026-12-04 | Accepted |
| D-033 | PDF Capture อยู่ใน Phase 1 (1A ผ่าน LINE); ไม่มี service แยก; ไม่เก็บ PDF ดิบ (ADR-OS-017) | COO PDF Addendum | Accepted — ค่า limit รอ POC |
| D-036 | "Universal Capture" ไม่ใช่ระบบใหม่ — เป็นการขยาย Intelligent Work Capture / Multimodal Intake | COO Master Plan Consolidation | Confirmed clarification |
| D-037 | Data Dictionary และ Routing Rules เป็นมาตรฐานกลางที่ใช้ร่วมกันทั้ง Company AI และ Personal AI | COO Master Plan Consolidation | Confirmed direction |
| D-038 | Routing ไปหลาย database เป็นความสามารถในอนาคตของ Intake Service เดิม เพิ่มทีละขั้น — ไม่เพิ่ม phase, ไม่ขยาย MVP | COO Master Plan Consolidation | Confirmed direction · ปลายทางแรก (Production Tasks) = D-040 |
| D-039 | **Web-first Capture** — Release 1 = Web Capture บน Hub (text, voice, audio, image/screenshot, PDF, ลายมือ Goodnotes) ใช้ Task Hub login; LINE ตามมาโดยใช้ intake + หน้า review เดียวกัน (แทนลำดับใน D-030) | COO 2026-12-06 (Change Request) | Accepted |
| D-040 | **งานผลิตจาก Capture → Production Task รอ assign** ใน Notion Production Tasks DB ภายใต้ Project ที่จับคู่ได้ตรงตัว หรือ Bot Inbox Project ของ PM · Status `Not started` · ไม่มี Graphic Assignee → เข้าคิว "งานรอ assign" ใน Capacity Board ให้ PM assign (D-005/D-006) · ไม่เขียนชีทกราฟิกจนกว่าจะ assign · ต้องเพิ่ม auth ให้ Capacity Board ก่อน + scoped key ที่สร้างได้เฉพาะงานรอ assign (แทน D-034) | COO 2026-12-06 (Change Request) | Accepted |
| D-041 | **Web Push ทำคู่ขนานกับ Capture** หลังโครง `gem-edge` + `auth/` เสร็จ · แยก session พัฒนา (Capture / Web Push) ใน module ของตัวเอง · ถ้าแย่งทรัพยากร Capture มาก่อน | COO 2026-12-06 | Accepted |
| D-043 | **Existing System Awareness & Reuse Policy** — Discover before design, Reuse before build, Extend before replace, Single Business Logic, Single SoT, Avoid duplicate workflows, Preserve backward compatibility · AI Capture = input channel ของระบบเดิม · ใช้กับทุก module | COO 2026-12-06 | Confirmed direction |
| D-042 | **นิยาม:** "งานผลิต" = ชิ้นงานส่งมอบที่จัดการใน Capacity Board / Production Tasks DB · "Production Hub" = หน้าใหม่ที่แทนชีทงานกราฟิกส่วนตัว เชื่อมกับ Capacity Board ผ่าน Notion (Priority 4, ไม่อยู่ใน MVP) | COO 2026-12-06 | Confirmed clarification |
| D-044 | **Web Capture = แท็บ "ให้ AI อ่าน" ในปุ่ม + New Task ของ Task Hub** (ไม่มีหน้าใหม่, ไม่แทน Task Hub) · หลังบ้านต่อยอด Meeting Agent (GAS เดิม: ถอดเสียง/อ่านไฟล์, `meetingAnalyze`, `meetingNormalize_`, `meetingCreate`) แทนการสร้าง `intake/` ใน `gem-edge` · เพิ่มใน Meeting Agent: JSON API ที่ตรวจ Task Hub session (ปิด S-4), แยกงานติดตาม → Task Hub `createTask`, ตรวจงานซ้ำ, อัดเสียงในเบราว์เซอร์ · งานผลิต → Production Task รอ assign (D-040) · หน้า Meeting Agent เดิมใช้ต่อระหว่างเปลี่ยนผ่าน · `gem-edge` คงไว้สำหรับ Web Push + LINE gateway · Gemini key = Script Property ของ Meeting Agent (ต้องเป็น paid tier ตาม D-014) | COO 2026-12-07 (CR-1 ฉบับแก้) | **Accepted** · mockup ก่อนเขียนโค้ด |
| D-045 | **Refine D-040: ตัด Bot Inbox ออกจาก Capture MVP** — งานผลิตต้องมี Project (เลือกเดิม หรือสร้างใหม่ด้วย flow/required fields เดียวกับ Capacity Board: ชื่อ, PM Owner, Service Type, Scope Item หรือยืนยัน "ไม่มี QT") · ข้อมูลไม่ครบ → คงเป็น **ร่าง** (เห็นได้ในรายการ "ร่างที่ยังไม่ยืนยัน" ของผู้ใส่ มีสถานะ ไม่หายเงียบ) · Capacity Board ยังใช้ Bot Inbox ได้ตามเดิม (ไม่แตะ) | COO Requirements Addendum 2026-12-07 | **Accepted** 2026-12-07 |
| D-046 | **QT ใน Capture (MVP)** — เริ่มจาก QT ได้: เลือกแบรนด์ → เลือก QT No./บรรทัดจาก Scope Baseline (ผ่าน `getScopeItemsForBrand` เดิม, ตามสิทธิ์ผู้ใช้) → AI เสนอ Project + Service Type + ชิ้นงาน/จำนวน **จากบรรทัด QT จริงเท่านั้น** → ผูก Scope Item ตอนสร้าง Project · ตรวจซ้ำ: บรรทัด QT ที่ผูก Project ที่เปิดอยู่แล้ว / Project ชื่อใกล้กันในแบรนด์เดียวกัน · **อ่านอย่างเดียว ไม่แก้ Scope Baseline** · ไฟล์ QT PDF ที่ยังไม่อยู่ใน Scope Baseline = ใช้เป็นบริบทเท่านั้น | COO Requirements Addendum 2026-12-07 | **Accepted** 2026-12-07 |
| D-047 | **SOP-based Task Suggestion (MVP)** — เมื่อรู้ Service Type, AI อ่าน "Core Steps" ของ SOP ที่ผูกอยู่ แล้วเสนอ Task เพิ่ม · แสดงแยก 2 กลุ่ม: **"ลูกค้าสั่ง"** (จาก QT/บรีฟ — ติ๊กไว้) กับ **"AI แนะนำตาม SOP"** (ไม่ติ๊กเป็นค่าเริ่มต้น) · Critical Points = checklist ในรายละเอียด Task ไม่แตกเป็น Task · ไม่สร้าง Template DB / dependency engine (Backlog F-40) | COO Requirements Addendum 2026-12-07 | **Accepted** 2026-12-07 |
| D-048 | **Capture UI defaults:** ปุ่ม + New Task เปิดแท็บ "ให้ AI อ่าน" เป็นค่าเริ่มต้น และจำแท็บที่ใช้ล่าสุดต่อคน · ถ้าเจองานซ้ำ ค่าเริ่มต้น = เพิ่มเป็นโน้ตในงานเดิม · งานติดตามที่ AI หาเจ้าของไม่ได้ = คนที่ใส่งาน · **งานผลิตหลายชิ้น = 1 Production Task ต่อ 1 ชิ้น** (คนละหัวข้อ/คนละ due date) ตามวิธีเดียวกับ Capacity Board | COO 2026-12-07 | **Accepted** |
| D-049 | **กฎใช้ SOP แนะนำงาน (ละเอียดของ D-047):** (1) เสนอขั้นตอนจาก SOP เฉพาะตอน **สร้าง Project ใหม่** หรือผู้ใช้กด "แนะนำขั้นตอน" — งานชิ้นเดียวไม่แตกเป็นหลาย Task, ขั้นตอน SOP กลายเป็น checklist ในรายละเอียด · (2) **ไม่เสนอ meta-step** เช่น "เปิด Project", "แตก Task", "Assign งานให้ทีม Creative" (ระบบ/Capacity Board ทำอยู่แล้ว) · (3) ขั้นตอนต่อเนื่อง (Monitoring, ตอบแชทลูกค้า, Optimize) = checklist ไม่ใช่ Task ครั้งเดียว · (4) งาน Marketplace ใช้ E-Commerce Management SOP: Store Setup = ขั้นตอน 1–2 (ครั้งเดียว), Management = ขั้นตอน 3–5 (รายเดือน) · (5) SOP สถานะ Draft ใช้ได้ (COO อนุมัติ) — ข้อสังเกตคุณภาพ SOP ดู [01 §8.9](01_SYSTEM_AUDIT.md) | COO 2026-12-07 | **Accepted** |
| D-050 | **แก้ D-046 — QT สร้างแค่ Project ไม่แตก Task:** ตอนได้ QT ยังไม่รู้หัวข้อ content → Capture จาก QT = สร้าง/เลือก Project + ผูก Scope Item + **แสดงโควตา** · Production Task สร้างทีหลังเมื่อรู้หัวข้อ (Capture / Calendar Import / Capacity Board) และนับเข้าโควตาเองผ่าน Project · ข้อยกเว้น: บรรทัด Deliverable ที่ชื่อชัด → *เสนอ* เป็น Task แบบไม่ติ๊ก · **บรรทัด QT ผูกได้หลาย Project** (ไม่เตือนซ้ำ) · โควตา = อ่านสูตร Scope Baseline (`เป้าเดือนนี้` − `แผนเดือนนี้`, หรือ `Target รวม` − `ส่งแล้วสะสม`) ไม่คำนวณเอง · เกินโควตา = ป้าย "นอก Scope" ให้คนตัดสินใจ ไม่บล็อก · ต้องตรวจสูตรจริงบน staging ก่อนใช้ | COO 2026-12-07 | **Accepted** (แทนส่วน "AI เสนอชิ้นงาน/จำนวน" ของ D-046) |
| D-051 | **แยกงานใน Capture + สิทธิ์ (ละเอียดของ D-044/D-048):** (1) Work Type `General` / `Operation` / `Project Management` → **งานติดตาม (Task Hub)** อัตโนมัติ; ประเภทอื่น → Production Task รอ assign; สลับได้ในหน้าตรวจ (แก้ C-19) (2) ผู้ใช้แท็บ "ให้ AI อ่าน" = คนที่มีติ๊ก `meeting` ในระบบสิทธิ์รายหน้า (ค่าเริ่มต้น PM / COO / CEO) — คนอื่น (เช่น Graphic) เห็นแค่ "พิมพ์เอง"; ไม่มีสิทธิ์ย่อยแยกสำหรับสร้าง Project (3) แท็บต้องมี **วันที่ประชุม** และ **วางลิงก์ Google Drive** (ไฟล์ 8–48 MB) ให้เท่ากับ Meeting Agent (4) ปิดหน้า Meeting Agent ได้เมื่อแท็บครบ + ใช้คู่ขนาน ~2 สัปดาห์ + PM ยืนยัน โดยซ่อนเมนูก่อน ยังไม่ลบ | COO 2026-12-07 | **Accepted** · mockup อัปเดตแล้ว |
| D-052 | **PM เห็นงานทั้งทีมใน Task Hub:** PM ได้ `task.read.all` + `summary.team` (ดูทุกงาน + ภาพรวมทีม) แต่**ไม่ได้** `task.write.all` / `task.assign.any` / `inbox.triage` — แก้/assign/คัด Inbox งานคนอื่นยังเป็น CEO/COO | COO 2026-12-07 | **Accepted** |
| D-053 | **QT ในแท็บ "ให้ AI อ่าน" (ปรับตำแหน่งของ D-050):** เอากล่อง "เริ่มจาก QT" ออกจากหน้าใส่งาน · AI จับคู่ QT ที่ใช้อยู่ของแบรนด์ให้เองในหน้าตรวจ/แก้ (แถบ QT ที่หัวกลุ่มงานผลิต + ป้าย "QT L1 · เหลือ N" ต่อชิ้น + ⚠ นอก Scope เมื่อเกินโควตา ไม่บล็อก) · Project ใหม่ใช้ช่อง Scope Items โดย AI แนะนำบรรทัด · กรณีเพิ่งได้ QT = ลิงก์ "📑 เพิ่งได้ QT? สร้าง Project จาก QT" แยกต่างหาก · "พิมพ์เอง" ไม่มี QT (สร้างแค่งานติดตาม) | COO 2026-12-07 | **Accepted** · mockup อัปเดตแล้ว |
| D-054 | **ลำดับ CR-1 ใหม่: แท็บ "ให้ AI อ่าน" ใน Task Hub (เฟส 4) ก่อน แล้วค่อยใส่ตรวจซ้ำ + QT/โควตา (เฟส 2) ลงในแท็บโดยตรง** · หยุดเพิ่มฟีเจอร์ในหน้า Meeting Agent (แก้เฉพาะที่ทำให้ใช้งานไม่ได้) · หน้าตรวจของแท็บใช้รูปแบบที่ใช้จริงแล้วใน Meeting Agent (การ์ดละ Project + เลือก Project ทุกการ์ด, "ไม่ผูก Project" สำหรับงานติดตาม, สลับงานติดตาม/งานผลิตรายแถว, ปุ่ม "สร้างงาน N รายการ") · เหตุผล: ไม่สร้าง UI ซ้ำ 2 ที่ และปิดหน้า Meeting Agent ได้เร็วขึ้น | COO 2026-12-08 | **Accepted** · mockup ก่อนเขียนโค้ด |
| D-055 | **อนุมัติ mockup แท็บ "ให้ AI อ่าน" v2** (`docs/gem-os/mockups/capture-mockup-v2.html`) — หน้าตรวจแบบการ์ดละ Project ตาม D-054 · **QT ไม่บังคับ:** Project ที่ไม่มี QT แสดง "ยังไม่ผูกใบเสนอราคา" สีเทา (เตือนเบา ๆ ไม่บล็อก, ไม่มีป้ายโควตา) · งานติดตามไม่ใช้ QT · งานผลิตยังต้องมี Project (D-040) · หลังบ้าน Meeting Agent เพิ่ม JSON API (`doPost`) ที่ตรวจ Task Hub session ทุกคำสั่ง ให้แท็บเรียกได้ด้วย login เดียว | COO 2026-12-08 | **Accepted** |
| D-056 | **อนุมัติ mockup v3 — ตรวจซ้ำ + QT/โควตาในแท็บ "ให้ AI อ่าน"** (`docs/gem-os/mockups/capture-mockup-v3.html`): บรรทัด QT ที่หัวการ์ด (เปลี่ยนได้; ไม่มี QT = "ยังไม่ผูกใบเสนอราคา — ไม่นับโควตา" สีเทา) · ป้ายโควตาแบบเลือกบรรทัดได้ต่องานผลิต ("เหลือ N → M" / "ไม่นับโควตา") · เกินโควตา = ป้ายแดง + ข้อความ ไม่บล็อก · งานติดตามที่คล้ายงานเปิดใน Task Hub → เลือก เพิ่มเป็นโน้ตในงานเดิม (ค่าเริ่มต้น) / สร้างใหม่ / ข้าม · ตรวจซ้ำเฉพาะงานติดตามใน Task Hub · ตัวเลขโควตาอ่านจากสูตร Scope Baseline ตาม D-050 ต้องตรวจสูตรจริงก่อนเขียนโค้ด | COO 2026-12-08 | **Accepted** |
| D-057 | **โควตาตามสูตร Scope Baseline จริง — mockup v4** (`docs/gem-os/mockups/capture-mockup-v4.html`, แก้บางส่วนของ D-056): ตรวจสูตรแล้ว — สูตรนับ Task ทุกตัวในทุก Project ที่ผูกบรรทัด QT (ไม่นับ Work Type Project Management/Operation · Task ที่มีงานย่อยนับงานย่อยแทน) · `แผนเดือนนี้` = มีวันส่งในเดือนปัจจุบัน · `ส่งแล้ว` = Status Done · งานผลิตจากแท็บนับเข้าเอง (ผูก Project) · งานติดตามใน Task Hub ไม่นับ · **ตัดตัวเลือก QT รายแถว** (สูตรนับตาม Project ไม่ใช่รายบรรทัด) → หัวการ์ดแสดงโควตาเดือนนี้ทุกบรรทัด QT ของ Project + เตือนเมื่อ Project ผูกหลายบรรทัดว่างานนับเข้าทุกบรรทัด · **ตัวเลขเฉพาะงานที่ส่งเดือนนี้** · งานเดือนอื่น = ป้าย "นับโควตาเดือน X" · ไม่มีวันส่ง = "ยังไม่นับโควตา — ใส่วันส่ง" · Deliverable: `Target รวม − Task Count` (COO ตรวจแล้ว 2026-12-08: Task Count นับงานที่ยังไม่ส่งด้วย) · ไม่แก้ schema Notion | COO 2026-12-08 | **Accepted** |
| D-058 | **ตัดการอัดเสียงในเบราว์เซอร์ออกจาก CR-1** (แก้ขั้นหนึ่งของ D-054): แท็บ "ให้ AI อ่าน" รับเสียงแบบ**แนบไฟล์เสียง**เท่านั้น (มีอยู่แล้ว — แนบไฟล์ / ลิงก์ Drive แล้ว AI ถอดเสียง) · ไม่ทำปุ่มอัดเสียง · ขั้นถัดไปของ CR-1 = ใช้คู่ขนาน 2 สัปดาห์ แล้วซ่อนเมนู Meeting Agent | COO 2026-12-08 | **Accepted** |
| D-059 | **Deploy `gem-edge` (Cloudflare) ผ่าน GitHub Actions:** API token สิทธิ์จำกัด (Workers + D1 ของบัญชีบริษัทเท่านั้น, ไม่มีสิทธิ์ DNS/Zone, มีวันหมดอายุ) เก็บใน **GitHub Actions Secrets** — เป็นที่เก็บ secret ที่ 3 *เฉพาะ token สำหรับ deploy* · secret ของระบบจริง (VAPID private key, service keys) ยังอยู่ใน Cloudflare Secrets เท่านั้น · workflow deploy รันได้เฉพาะจาก `main` (หลัง COO พิมพ์ "merge") หรือกดสั่งเอง — PR จากคนนอกไม่ได้ token · token ไม่ปรากฏในแชท, repo, log | COO 2026-12-08 | **Accepted** |
| D-060 | **Web Push ชุดแรก (Workstream B):** (a) แจ้งทันทีเมื่อคน*อื่น*มอบหมาย/โอนงานให้เรา · (b) สรุปเช้า 08:30 จันทร์–ศุกร์ วันละครั้ง (เลยกำหนด / ครบวันนี้ / พรุ่งนี้; CEO/COO + จำนวน Inbox รอคัด) · กติกา: ไม่แจ้งสิ่งที่ทำเอง, ไม่มีงาน = ไม่ส่ง, เงียบ 20:00–08:00 และเสาร์–อาทิตย์ (งานใหม่ช่วงนั้นรวมในสรุปเช้า), กดแล้วเปิดงานนั้น, ปิดได้รายคน · **ยังไม่ทำ:** แจ้งทุกการเปลี่ยนสถานะ, เตือนซ้ำ, โน้ตใหม่ในงาน (เฟส 2 หลังดูการใช้จริง), งานรอ assign ใน Capacity Board (เฟส 2) | COO 2026-12-09 | **Accepted** · mockup ก่อนเขียนโค้ด |
| D-061 | **แจ้งเตือนแสดงชื่องาน (แทน D-024 เฉพาะ Web Push ชุดแรก):** ข้อความบนมือถือแสดงชื่องาน + ผู้มอบหมาย + วันส่ง · **ไม่เก็บชื่องานใน D1** — Worker ดึงชื่องานจาก Task Hub ตอนส่ง แล้วใส่ใน payload ที่เข้ารหัสถึงเครื่องเท่านั้น · ใครไม่อยากให้เห็นบนหน้าจอล็อก ตั้งที่มือถือ (iPhone: การแจ้งเตือน → แสดงตัวอย่าง → เมื่อปลดล็อก) · อนุมัติ mockup `docs/gem-os/mockups/web-push-mockup.html` | COO 2026-12-09 | **Accepted** |
| D-062 | **เลือกผู้รับผิดชอบในหน้า "ให้ AI อ่าน":** ช่องผู้รับผิดชอบระดับการ์ด (ค่าเริ่มต้น = PM ของ Project, ไม่มี Project = คนกด) + เปลี่ยนรายแถวได้ · ชื่อที่ AI ได้ยินในโน้ตเติมให้เฉพาะเมื่อตรงกับคนในทีม 1 คนพอดี (สีเหลือง ต้องตรวจ) · งานผลิตไม่มีช่องนี้ (คนจ่ายงานเลือกใน Capacity Board) · ส่งงานเป็นชุดละ 15 รายการอัตโนมัติ (กันเกินเวลา 6 นาทีของ Apps Script) · mockup `docs/gem-os/mockups/capture-owner-mockup.html` | COO 2026-12-10 | **Accepted** |
| D-063 | **หน้าต่างงาน: ปุ่มสถานะใหญ่ด้านบน:** ใต้ชื่องานมี ▶ อัปเดตงาน · ⏳ รอติดตาม · ✅ เสร็จแล้ว · ⋯ (ยกเลิกงาน) — กดแล้วเปิดเฉพาะฟอร์มนั้น ทีละอัน, แถบติดด้านบนตอนเลื่อน · **อัปเดตงาน = สถานะเป็น In Progress อัตโนมัติ** (จาก Open/Waiting/Inbox) · รอติดตามมีปุ่มลัดวันติดตาม พรุ่งนี้ / อีก 3 วัน / สัปดาห์หน้า (วันจันทร์) · งานรอรับทราบ = ปุ่ม 👍 รับทราบงานนี้ เต็มความกว้างบนสุด · งานปิดแล้ว = ↺ เปิดงานใหม่ · มอบหมาย/แบรนด์/เปลี่ยนวัน/แก้รายละเอียด พับรวมใน "แก้ไขอื่น ๆ" · แก้เฉพาะหน้าเว็บ | COO 2026-12-10 | **Accepted** |
| D-064 | **แจ้งเตือนมอบหมายหลายงาน (ปรับ D-060):** ถ้างานใหม่ของคนเดียวกันเกิน 3 งานในรอบ polling เดียว → ส่ง push เดียว "มีงานใหม่ N งาน" (ไม่มีชื่องาน) แตะแล้วเปิดรายการงาน · 1–3 งาน = แจ้งทีละงานเหมือนเดิม · dedupe / quiet hours / digest ไม่เปลี่ยน · แก้เฉพาะ gem-edge (Worker) ไม่ต้อง re-paste Apps Script | COO 2026-12-13 | **Accepted** |
| D-065 | **ถอดการยิง log "เปิดหน้า/เปิดเครื่องมือ" ออกจากหน้า Hub:** เดิมหน้า Hub ส่งข้อมูลไป Apps Script log ตัวเก่าโดยไม่ตรวจสิทธิ์ และมี URL ฝังใน repo public → ถอดออกทั้ง 2 จุด (`index.html`, `app.js`) · COO ต้อง Archive deployment เดิมใน Apps Script เพื่อให้ URL เดิมใช้ไม่ได้ · แก้เฉพาะหน้าเว็บ | COO 2026-12-13 | **Accepted** |
| D-066 | **หน้า login ที่เปิดค้างนาน (ปิดแมคข้ามวัน):** หน้า login อายุเกิน 8 นาทีจะขอ nonce ใหม่เองเมื่อกลับมาที่หน้า (focus / visibility / pageshow) · ถ้าเจอ error nonce ขึ้นข้อความไทย "หน้านี้เปิดค้างนานเกินไป กดปุ่ม Google อีกครั้ง" และเตรียม nonce ใหม่ให้ · nonce ฝั่ง server ยังอายุ 10 นาที ใช้ครั้งเดียวเหมือนเดิม · แก้เฉพาะหน้าเว็บ (`hub-auth.js`, `task-hub.js`) | COO 2026-12-13 | **Accepted** |
| D-067 | **ร่างที่ค้าง (Persistent Draft, ปิด D-045):** ผลที่ AI สกัดในหน้า "ให้ AI อ่าน" บันทึกเป็นร่างอัตโนมัติ เปิดต่อได้จากทุกเครื่อง · เก็บ **30 วัน** แล้วลบ (หรือลบเมื่อสร้างครบ/ทิ้งเอง) · **เห็นเฉพาะร่างของตัวเอง** (Admin/COO ก็ไม่เห็นของคนอื่น) · เก็บเฉพาะชื่อ/ฟิลด์งานที่ AI สกัด ใน Ops sheet — **ไม่เก็บไฟล์/transcript** · แถวที่สร้างแล้วล็อกสีเขียว ไม่สร้างซ้ำ · mockup `docs/gem-os/mockups/capture-drafts-mockup.html` | COO 2026-12-13 | **Accepted** |
| D-068 | **SOP Intelligence รองรับ Company-Level SOP (ขยาย D-047):** แท็บ "ให้ AI อ่าน" เลือก SOP จากทั้ง Service Type SOPs และ Company-Level SOPs ตามบริบทงาน · งาน "ก่อนขาย (Pitch)" ใช้ Pitching & Proposal SOP, ไม่แตกงานส่งมอบก่อนลูกค้าอนุมัติ · **Pitch = Project แยกที่ไม่ผูก QT/Scope Item** (guard ฝั่ง server กันกินโควตา) · ชนะแล้วสร้าง Project ส่งมอบใหม่ · ใช้ฟิลด์ **Lead Status** ที่มีอยู่ของ Project เป็นตัวระบุ Pitch (ไม่เพิ่ม prefix/ไม่แก้ schema) · แชร์ SOP Library ให้ Notion integration แบบอ่านอย่างเดียว · **ผู้เคาะราคา = CEO** (Go/No-go ยังรอระบุ) · อ่าน SOP ล่าสุดจาก Notion ไม่สร้าง Workflow Engine ใหม่ · Human review ก่อนสร้างทุกครั้ง · **SOP ที่ไม่มี AI Task Recipe ใช้ Core Steps + Critical Points ได้ตาม D-047/D-049 (Recipe เป็นส่วนเสริม ไม่ต้องรอแก้ SOP ครบ)** · **SOP Implementation Gate = Core Capture Acceptance (Persistent Draft ปิด + Intelligent Capture acceptance) ไม่ใช่ปิด Phase 1 ทั้งหมด** · ยังไม่ลงมือ · รายละเอียด: [10](10_SOP_INTELLIGENCE_REVIEW.md) | COO 2026-12-13 | **Accepted** (design) |
| D-032 | **แยก Job Role / Access Level / Module Access** (Accepted ตามการอนุมัติ Permission Matrix & Access Management MVP): CEO/COO = Executive · PM และหัวหน้าทีมที่มีหน้าที่บริหารงาน (PM, Art Director) = Manager · พนักงานทั่วไป = Member · System Admin แยกจาก Job Role (Script Properties, ADR-OS-016) · รองรับ Offboarding + Session Revocation + เช็กสิทธิ์ฝั่ง backend · **ใช้ `Access.js` + หน้า user-admin เดิม** (ไม่สร้างระบบซ้ำ) | COO 2026-12-13 | **Accepted** |
| D-069 | **Access Management MVP — รายละเอียดที่อนุมัติ:** (1) **Manager triage Inbox ได้** — แก้ข้อยกเว้นใน D-052 ที่ไม่ให้ PM ใช้ `inbox.triage` (Manager ยังเห็นงานทีม/Insights แบบอ่านอย่างเดียวตาม D-052 และ **แก้/มอบหมายงานของคนอื่นไม่ได้** — triage = ใส่เจ้าของให้งาน Inbox ที่ยังไม่มีเจ้าของเท่านั้น) · (2) **Member สร้างงานให้คนอื่นได้** (เจ้าของใหม่เห็นงาน; ผู้สร้างยังเห็นงานที่ตัวเองสร้าง) · (3) **Executive Dashboard = Executive เท่านั้นโดยค่าเริ่มต้น** (ปรับรายคนได้ใน user-admin) · (4) **Access Level อ่านจาก Notion select `Access Level` ถ้ามี** ไม่มี/ค่าผิด → derive จาก Role · ค่าที่ระบุชัดชนะ Role · (5) **Module Access อยู่ที่ `Access.js`/Ops sheet เดิม — ไม่แก้ schema Notion** (เพิ่ม property `Access Level` เป็นขั้นตอนของ COO, ไม่บังคับ) · (6) งานที่เจ้าของไม่ Active แล้วขึ้นป้าย `ownerInactive` ให้มอบหมายใหม่ · (7) `adminSuspendMember` ตัด session ทันที (ถาวรเมื่อปิด Active ใน Notion) · เมื่อขัดกัน การตัดสินใจล่าสุดที่อนุมัติชนะ | COO 2026-12-13 | **Accepted** |
| D-070 | **งานรอลูกค้า (ลูกค้าเป็นผู้ทำ):** (1) ช่องติ๊ก `ลูกค้าเป็นผู้ทำ` (Notion checkbox `Waiting On Client` — เพิ่มแล้วโดย COO อนุมัติ) แยกจากช่อง ผู้รับผิดชอบ · ใช้ได้เมื่อเลือกแบรนด์ · ต้องมีผู้ติดตามฝั่งเรา + `สิ่งที่ต้องการจากลูกค้า` (Waiting For) + `วันที่ต้องการ` (Follow-up Date) · ติ๊กแล้ว status = Waiting และ ให้ลูกค้าเห็น = ใช่ · (2) ทีม: การ์ด `รอลูกค้า` แยก, ไม่นับเป็น เลยกำหนด/ถึงวันติดตาม/ค้างไม่คืบหน้า/ไม่มี Next Action ระหว่างรอ · (3) **ไม่เลื่อน Due Date อัตโนมัติ** ผู้ติดตามเลื่อนเอง · (4) บันไดการตาม นับจากวันที่ต้องการ: ถึงวัน → ผู้ติดตามตาม · >2 วันทำการ → โทร/สรุปส่ง · >5 วันทำการ → **PM** ยกระดับถึงผู้บริหารลูกค้า · ≥14 วัน → PM ตัดสินใจพัก/ยกเลิกพร้อมเหตุผล · (5) หน้าลูกค้า: pill `รอ <ชื่อแบรนด์>` (ชื่อยาวเกิน 16 ตัวอักษร → `รอคุณ`) + ข้อความที่ต้องการ + วันที่ · จัดกลุ่มพาเนลงานค้างเป็น `รอ <แบรนด์>` ก่อน แล้ว `กำลังดำเนินการ` · งาน Waiting อื่นแสดงเป็น กำลังดำเนินการ · ลูกค้ายังกดอะไรในพาเนลไม่ได้ · (6) **AI อ่านค่า (เฟส 2, สร้างแล้ว):** AI เสนอ `client_ask`/`client_by` เฉพาะงานติดตามที่ลูกค้าเป็นฝ่ายทำ · **AI ไม่ติ๊กให้เอง** — คนติ๊ก `ลูกค้าเป็นผู้ทำ` ที่หน้า review (ต้องมีแบรนด์ + ผู้ติดตามฝั่งเรา + ข้อความ + วันที่) · ถ้าไม่ติ๊ก งานเข้า Task Hub เป็นงานปกติ · งานผลิตไม่มีช่องนี้ | COO 2026-12-14 | **Accepted** (เฟส 1+2 สร้างแล้ว) |
| D-071 | **Task Hub: มุมมองรายการ** — แท็บ "งานของฉัน" อยู่ซ้ายสุดและเป็นหน้าเริ่มต้นของทุกคน (รวม COO/CEO) · แท็กแบรนด์มี 8 สีคงที่ต่อแบรนด์ · เลือก "ทุกแบรนด์" จัดกลุ่มตามแบรนด์ได้ (ปุ่มเปิด/ปิด จำค่า, "ภายใน" ท้ายสุด) · แก้เฉพาะหน้าเว็บ | COO 2026-12-15 | **Accepted** |
| D-072 | **Task Hub UX/UI Refinement V1 — อนุมัติเฉพาะ Design Direction (UX-01…UX-05):** Board 4 ตัวเลข · เมนู งานของฉัน/ต้องจัดการ/ที่ฉันมอบหมาย/เพิ่มเติม · แถวงานสะอาด · ตัวกรองรวมในแผงเดียว · หน้าต่างงาน Action-first · **ยังไม่อนุมัติ Final Mockup/Implementation** (Gate: Audit → Mockup → Review COO+ChatGPT → อนุมัติ → Implement → Regression/UAT) · ไม่แตะ Architecture/Schema/Permission/Validation/Notification/Waiting on Client/AI Capture · **ไม่เป็น Blocker ของ Phase 1 Closeout** · รายละเอียด [12](12_TASK_HUB_UX_V1_REVIEW.md) | COO 2026-12-15 | **Accepted (Design Direction)** |
| D-073 | **Task Hub UX V2 Final Mockup — COO อนุมัติ (2026-12-15):** อนุมัติ Mockup V2 เป็นแบบที่จะ Implement ([12](12_TASK_HUB_UX_V1_REVIEW.md) ภาคผนวก V2) · (1) **คง Sorting** (ครบกำหนด/Priority/สร้างล่าสุด) ในแผงตัวกรอง — เรียงเฉพาะภายในกลุ่ม ไม่ทำให้งาน "ต้องจัดการ" หลุดจากบนสุด · (2) **แท็บ "รอติดตาม" แทนด้วยตัวกรอง Status=Waiting** · Implement เป็น PR ต่อข้อ UX-01…05 เฉพาะหน้าเว็บ ไม่แตะ Permission/Validation/Schema/Backend · ต้องผ่าน Regression Checklist ก่อน Deploy · ไม่ Block Phase 1 Closeout | COO | 2026-12-15 |
| D-074 | **Task Hub UX V2 — รายละเอียดที่ COO ยืนยันหลังใช้งานจริง (2026-12-15):** (1) "7 วันข้างหน้า" **คงไว้ใต้ Board แบบพับ** (ไม่ย้ายไปภาพรวมทีม — ย้ายแล้วฟังก์ชันกดวันเพื่อดูรายการจะหาย) · (2) เจ้าของงานแสดงเป็น **ไอคอนคนเส้นบาง + ชื่อเล่น** ไม่ใช้วงกลมตัวย่อ และ **ซ่อนในแท็บ "งานของฉัน"** · (3) งานที่ลูกค้าเป็นผู้ทำมี badge "รอลูกค้า" ที่แถว และกล่องบอกรออะไร/ต้องการภายในวันไหนในหน้าต่างงาน | COO | 2026-12-15 |
| D-075 | **ผู้อนุมัติ Go/No-go ของ Pitching SOP = CEO** (ปิดข้อที่ค้างใน D-068 / [10](10_SOP_INTELLIGENCE_REVIEW.md) §7 ข้อ 3) — งานอนุมัติ Go/No-go ที่ SOP สร้างให้กำหนดผู้รับผิดชอบเริ่มต้นเป็น CEO (PM ยังเปลี่ยนได้ตามสิทธิ์เดิม) · ผู้เคาะราคายังเป็น CEO ตาม D-068 · ยังไม่มีโค้ด (SOP Intelligence ยังไม่เริ่ม) | COO | 2026-12-16 |
| D-076 | **SOP Intelligence — Lead Project (COO อนุมัติ Mock V3):** (1) ป้ายเดิมเปลี่ยนเป็น **ช่องติ๊ก "เป็น Lead Project"** (คำอธิบาย: งานที่อยู่ระหว่าง Pitching ยังไม่ได้งาน) · ค่าเริ่มต้นมาจาก Lead Status ของ Project เดิมหรือที่ AI เดา พร้อมบอกที่มา · ติ๊ก = Pitching SOP + ไม่นับโควตา QT / ไม่ติ๊ก = Service Type SOP · Won/Lost ไม่ติ๊กให้ (หมายเหตุว่าปิดแล้ว) (2) **ไม่เขียนทับ Lead Status ของ Project เดิม** — ติ๊กกับ Project เดิมมีผลเฉพาะการอ่านการประชุมนั้น · เขียน `Lead - Initial Brief` เฉพาะตอนสร้าง Project ใหม่ที่ติ๊ก (3) **ช่องติ๊กมี 2 จุดสร้าง Project:** หน้ารีวิวแท็บ "ให้ AI อ่าน"/พิมพ์งานเอง และฟอร์ม "+ สร้าง Project ใหม่" ใน Capacity Board (ติ๊กแล้วซ่อนช่อง QT) · **ไม่มี** ที่การนำเข้าภาพปฏิทิน (Content Plan) และ Project ที่สร้างจากปุ่ม Won (4) **แท็บ "Lead Projects" ในหน้า PM Task Status Board** เปลี่ยน Lead Status ได้ (PM/COO/CEO) ทีมไม่ต้องเข้า Notion · **Won → สร้าง Project ปกติ (ใหม่) ได้ทันทีโดยไม่บังคับ QT** ผูกทีหลังได้ (ตาม D-045/D-068) · Lead เดิมคงอยู่ · เตือนใน Lead Projects เมื่อชนะแล้วแต่ยังไม่ผูก QT (5) แบ่งส่งงาน 3 ก้อน: A SOP ขั้น 2–3 + ช่องติ๊กหน้ารีวิว (Meeting Agent + หน้าเว็บ) · B แท็บ Lead Projects + Won · C ช่องติ๊กฟอร์มสร้าง Project (B+C re-paste Capacity Board ครั้งเดียว) · ใช้ property Lead Status เดิม ไม่แก้ Notion schema · ยังไม่มีโค้ดของ B/C | COO | 2026-12-17 |
| D-077 | **SOP Intelligence — งานแนะนำจาก SOP บนหน้ารีวิว (COO อนุมัติ Mock ขั้น 4):** (1) ช่อง "เป็น Lead Project" ใช้คำอธิบายสั้นคงที่ "งานที่อยู่ระหว่าง Pitching ยังไม่ได้งาน" — **ไม่แสดงที่มาของค่าเริ่มต้น** (แก้ D-076 ข้อ 1) · ค่าเริ่มต้นยังมาจาก Lead Status ของ Project เดิมหรือที่ AI เดา และไม่ติ๊ก Won/Lost (ไม่มีหมายเหตุ) (2) AI เสนอ **เฉพาะแถวใน Recipe ของ SOP ที่ไม่ซ้ำ** กับงานจากประชุมและงานเดิมใน Project · **ไม่มีข้อความ "ครอบคลุมแล้ว" ไม่มีปุ่มปฏิเสธ** — PM ไม่ใช้งานไหนก็ปล่อยไว้ อยากเพิ่มก็เพิ่มเอง · ถ้า AI ไม่แน่ใจว่าซ้ำให้เสนอไว้ก่อน (3) ทุกแถวไม่ติ๊กไว้ล่วงหน้า (D-047) · แถวระดับ Optional พับใน "งานเสริมจาก SOP" · แสดง "แนะนำ N จาก M งาน" · ถ้า SOP ยังเป็น Draft แสดงบรรทัดเตือนบรรทัดเดียว · SOP ที่ไม่มี Recipe แสดงบรรทัดจาง ๆ ไม่มีปุ่ม (4) ติ๊กแถว SOP = เพิ่มเป็นงานจริงในการ์ดนั้น (ติ๊กออกจึงลบ) · ค้นหา SOP ด้วย Service Type relation ของ SOP ก่อน ชื่อหน้าเป็น fallback · Lead = Pitching SOP (5) Recipe ของ Event & Roadshow / Influencer & KOL / E-Commerce (Marketplace) ร่างแล้วรอ COO/PM ทบทวนก่อนเขียนลง Notion · ไม่แก้ Notion schema | COO | 2026-12-18 |

**Technology direction ที่อนุมัติ (COO 2026-12-04):** คง Hub บน GitHub Pages, GAS APIs, Notion เป็น SoT · Cloudflare Workers สำหรับ LINE gateway + Web Push · D1 สำหรับ infra data · Web Push/VAPID · Gemini (privacy + cost review) · Hermes เป็น optional · ยังไม่ใช้โดเมนบริษัท

## 2. Proposed (รอ COO อนุมัติ)

| ID | Decision ที่เสนอ | ต้องการอะไรจาก COO | อ้างอิง |
|---|---|---|---|
| D-023 | Business rules อยู่ที่ระบบต้นทาง, engine ตัดสินเฉพาะ delivery (ADR-OS-007) | ยืนยัน — ไม่อยู่ในรายการที่อนุมัติ 2026-12-04 แต่สอดคล้องกับ polling design | Master Design §6 |
| D-035 | ใช้ **Cloudflare Queues** สำหรับงาน PDF/เสียงที่ยาวเกิน 30 วินาทีหลังตอบ webhook (แก้ส่วน Queues ของ D-027) · อัปเกรด **Workers Paid** เฉพาะเมื่อ POC P-2 วัดได้ว่า CPU > 10 ms (ADR-OS-019) | อนุมัติแบบมีเงื่อนไข | **อัปเดต 2026-12-06:** Queues มีใน Free plan แล้ว (10,000 ops/วัน) → ไม่ต้องจ่ายเพื่อใช้ Queues; Paid ขึ้นกับ CPU เท่านั้น |

## 3. Superseded

| ID | Decision เดิม | ถูกแทนโดย | เหตุผล |
|---|---|---|---|
| D-020 | แยก 3 Worker (`gem-notify`, `gem-intake`, `gem-line`) (ADR-OS-004) | D-028 | COO เลือก Worker เดียวที่แยก module + key |
| D-022 | Outbox ใน Ops sheet + HMAC `/v1/events` (ADR-OS-006) | D-029 | Polling ไม่ต้องแก้ write path ของ GAS |
| D-026 | Capture บนเว็บก่อน, ไม่แก้ GAS (ADR-OS-010) | D-030 | COO ให้ LINE มาก่อน |
| D-030 (ลำดับช่องทาง) | LINE-first | D-039 | COO 2026-12-06: เว็บก่อนเพื่อใช้งานได้เร็ว ไม่ต้องรอ LINE OA |
| D-034 | รายการผลิต → "งานติดตาม" ใน Task Hub (Proposed) | D-040 | สร้างเป็น Production Task รอ assign แทน — ไม่ลงผิดประเภท |
| (ส่วนของ D-011…D-016) | intake actions ใน GAS, ร่างเก็บใน CacheService, LINE identity ใน Notion LINE Identities | D-028, D-031 | ย้ายไป `gem-edge` + D1 ตาม COO Decisions |

## 4. Open Questions Register

| ID | คำถาม | เจ้าของ | ข้อเสนอ | สถานะ |
|---|---|---|---|---|
| Q-A1 | ระบบหลักของงานผลิตคืออะไร (ตัดสิน D-008) | CEO+COO | Notion Production Tasks + Production Allocation ([06](06_GRAPHIC_PRODUCTION_REDESIGN.md)) | Open — ก่อน Priority 4 |
| Q-N1 | Custom domain ก่อน rollout Web Push | COO | — | **ตอบแล้ว:** ยังไม่ใช้โดเมนบริษัท (ยอมรับ R-6) |
| Q-N2 | Cloudflare account อยู่ใต้อีเมลไหน + admin สำรอง | COO | อีเมลกลาง + 2 admin | Open (B-3) |
| Q-N3 | ยอมรับดีเลย์แจ้งเตือนได้ไหม | COO | — | **ตอบแล้ว:** D-029 ไม่รับประกันเวลา |
| Q-N4 | Quiet hours default | CEO | 20:00–08:00 | Deferred (preferences อยู่ใน Backlog) |
| Q-N5 | เปิดรายละเอียดบน lock screen เองได้ไหม | CEO | ได้ ยกเว้นงาน client-sensitive | Deferred |
| Q-U1 | Manager เห็นงานทั้งทีมไหม | COO | ไม่ใน MVP | Open (ไปกับ B-6) |
| Q-U2 | `Admin` ใน Role = ธุรการ → เปลี่ยนเป็น `Office Admin` | COO | ใช่ | Open |
| Q-U3 | ใครเป็น Manager | COO | PM ทั้งหมด + Art Director | Open |
| Q-U4 | Manager triage Inbox ได้ไหม (ปัจจุบัน COO คนเดียว) | COO | ได้ | Open |
| Q-P1–P4 | คำถามงานผลิต | CEO+COO | ดู [06 §2.4](06_GRAPHIC_PRODUCTION_REDESIGN.md) | Open — ก่อน Priority 4 |

## 5. ADR-OS Records (ต้นฉบับ — เก็บไว้เป็นประวัติ; สถานะปัจจุบันดูตารางด้านบน)

### ADR-OS-001 — Cloudflare เป็น Edge layer ของ GEM OS
- **Context:** GAS อ่าน header ขาเข้าไม่ได้ (LINE signature), payload Task Hub จำกัด 32 KB, ไม่มีที่เก็บ VAPID private key ที่เหมาะสม, trigger ขั้นต่ำ 1 นาที
- **Decision:** ใช้ Cloudflare Workers เป็นชั้น edge สำหรับ Notification, LINE gateway, Media/AI gateway — คง GitHub Pages เป็น hosting
- **Consequences:** + ไม่ต้องเปิดเครื่อง/เซิร์ฟเวอร์, free tier เพียงพอ; − เพิ่ม vendor 1 ราย, ต้องมีคนดูแล account

### ADR-OS-002 — D1 ไม่ใช่ task database
- **Decision:** D1 เก็บ devices, preferences, events (ไม่มีข้อมูลลับ), deliveries, audit, LINE mapping, AI usage เท่านั้น; Task อยู่ใน Notion อย่างเดียว
- **Consequences:** ไม่มี sync สองทาง; ถ้า D1 หายทั้งหมด สูญเสียแค่การลงทะเบียนอุปกรณ์ (ลงทะเบียนใหม่ได้)

### ADR-OS-003 — Standard Web Push บน Workers
- **Alternatives:** FCM, OneSignal (ดู 03)
- **Decision:** Web Push + VAPID ผ่าน WebCrypto บน Workers; FCM HTTP v1 เป็น fallback **channel** ภายใต้ engine เดิม ถ้า POC iOS ไม่ผ่าน
- **Gate:** POC P-4/P-5 ผ่านครบ 4 แพลตฟอร์ม

### ADR-OS-004 — แยก Worker ตาม boundary
- **Decision:** `gem-notify`, `gem-intake`, `gem-line` deploy และถือ secret แยกกัน, คุยกันผ่าน Service Binding
- **Consequences:** Worker ที่ถูกเจาะได้ secret ของตัวเองเท่านั้น; deploy อิสระ; มี config 3 ชุด (ยอมรับได้)

### ADR-OS-005 — Identity ผ่าน `whoami`
- **Decision:** ทุก request จาก browser มาพร้อม Task Hub session; Worker เรียก `whoami` (cache ≤5 นาทีด้วย hash ของ session) — ไม่รับ memberId/email จาก client
- **Consequences:** ไม่ต้องมีระบบ login ที่สอง; inactive member ถูกตัดสิทธิ์อัตโนมัติ (Principal ตรวจ Active)

### ADR-OS-006 — Outbox + HMAC event API
- **Decision:** TaskService เขียน event ลง Ops sheet tab `Outbox` หลัง Notion write สำเร็จ; job ทุก 1 นาทีส่งไป `/v1/events` พร้อม HMAC + timestamp; eventId deterministic สำหรับ dedupe
- **Consequences:** Notification ไม่ทำให้ task ล้ม; ดีเลย์ 1–2 นาที

### ADR-OS-007 — Rules ที่ต้นทาง, Delivery ที่ engine
- **Decision:** ระบบต้นทางระบุ recipients/mandatory/deep link; engine ตัดสินแค่ active, preference, quiet hours, device, flood, retry
- **Consequences:** ระบบใหม่ (Production Hub, Traffic) เพิ่ม notification ได้โดยส่ง event อย่างเดียว

### ADR-OS-008 — Privacy-safe payload
- **Decision:** ค่าเริ่มต้นแสดง Task ID + ประเภทเหตุการณ์เท่านั้น; subject/ชื่อลูกค้าไม่เก็บใน D1 และไม่อยู่บน lock screen เว้นแต่ผู้ใช้เปิดเอง

### ADR-OS-009 — Service Worker ขั้นต่ำ
- **Decision:** `sw.js` จัดการ push/notificationclick/pushsubscriptionchange เท่านั้น ไม่ cache response/credential
- **Consequences:** ไม่มี offline mode; ไม่เสี่ยงเสิร์ฟข้อมูลเก่า/ข้อมูลลูกค้าจาก cache

### ADR-OS-010 — Capture ก่อน Notify
- **Context:** COO ต้องการระบบบันทึกงานหลาย input ใช้ได้เร็วที่สุด
- **Decision:** Phase 1 = `gem-intake` + UI capture ที่ใช้ `createTask` เดิมด้วย session ผู้ใช้ (ไม่แก้ GAS); Web Push POC ทำคู่ขนาน
- **Consequences:** ส่งมอบเร็ว ความเสี่ยงต่ำ; capture rate แยก source ได้หลัง G-8

### ADR-OS-011 — Minimal dependencies
- **Decision:** ไม่ใช้ Queues, Durable Objects, Agents SDK, framework; ใช้ D1 table เป็น durable queue + Cron
- **Revisit when:** push > 50,000/วัน หรือ retry ใน cron ไม่ทัน
