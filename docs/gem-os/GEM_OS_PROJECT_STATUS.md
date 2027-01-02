# GEM OS — Project Status

> **ณ วันที่:** 2026-12-20 (อาทิตย์) · อัปเดตไฟล์นี้ทุกครั้งที่สถานะเปลี่ยน (ไม่สร้างรายงานสถานะไฟล์ใหม่)
> แผน: [Roadmap](GEM_OS_ROADMAP.md) (ใช้ตามเดิม — **ไม่มีแผนใหม่ ไม่เพิ่ม Phase**) · สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · Decisions: [Decision Log](GEM_OS_DECISION_LOG.md)
> **ที่มาของข้อมูล:** อ่านจาก source code ใน `main`, ผล CI deploy (GitHub Actions), ข้อมูลจริงใน D1 production ของ `gem-edge` (ตรวจ 2026-12-11 และ 2026-12-15) + ข้อมูลรวมใน Notion Task Hub (นับจำนวนเท่านั้น ไม่คัดลอกชื่องาน/ชื่อคน) และผลรัน test ล่าสุด — รายการที่ตรวจเองไม่ได้ (Apps Script ที่ COO re-paste) อ้างตามที่ COO ยืนยันในแชท และระบุไว้ชัด

## 0. นิยามสถานะ (แยกกัน — อย่าอ่านปนกัน)
| ระดับ | หมายความว่า |
|---|---|
| **Code Complete (CC)** | โค้ดครบตามขอบเขตของรายการนั้น และอยู่ใน `main` |
| **Deployed (DP)** | ขึ้นระบบจริงแล้ว — หน้าเว็บ/Worker = CI deploy สำเร็จ · Apps Script = COO re-paste + New version แล้ว |
| **Tested (TS)** | มี automated test ผ่าน และ/หรือมีผลทดสอบบนระบบจริงที่บันทึกไว้ (ระบุชุดไว้ในแต่ละแถว) |
| **Production Ready (PR)** | CC + DP + TS **และ** ผ่าน acceptance ที่เกี่ยวข้องบนระบบจริง + ไม่มีช่องว่างที่รู้ + มีตัวเฝ้าระวัง |

สัญลักษณ์: ✅ ครบ · ◐ บางส่วน (ดูหมายเหตุ) · ⬜ ยังไม่ · — ไม่เกี่ยวข้อง

## 1. สรุปสำหรับผู้บริหาร
- **Phase ปัจจุบัน:** Phase 1 — Capture · Priority 1 Task Hub ปิดแล้ว (2026-12-08) · Priority 2 (Capture) ทำผ่าน CR-1 = แท็บ "ให้ AI อ่าน" ใน Task Hub (D-044) · Priority 3 (Web Push) ใช้งานจริงแล้วบางส่วน
- **COO ยืนยัน 2026-12-20:** ✅ Capacity Board re-paste + ทดสอบ Lead Project ผ่าน (แท็บ Lead Projects, Won → สร้าง Project ปกติ, ช่องติ๊กในฟอร์มสร้าง Project — D-076 B+C, PR #159) · ✅ SOP Intelligence เสร็จครบ A, B, C (D-076/D-077) · ✅ SOP Recipes 3 ตัวเสร็จ (Event & Roadshow, Influencer & KOL, E-Commerce/Marketplace) · ผล Phase 1 Final Closeout Audit ดู §10.1
- **ใช้งานจริงแล้ว:** Task Hub + แท็บ "ให้ AI อ่าน" (ถอดเสียง/อ่านไฟล์ → แยกงานติดตาม/งานผลิต → เลือกผู้รับผิดชอบ → QT/โควตา → ตรวจงานซ้ำ) · Capacity Board ต้อง login · Web Push (ปุ่ม 🔔, ส่งทดสอบถึง iPhone และ Mac) · หน้าต่างงานแบบปุ่มสถานะใหญ่ (D-063)
- **งานรอลูกค้า (D-070) เฟส 1:** เขียนแล้ว (backend `Rules`/`TaskService`/`NotionRepo`, ฟอร์ม+drawer Task Hub, พาเนลงานค้างใน Content Planner จัดกลุ่ม `รอ <แบรนด์>`) · Notion เพิ่ม checkbox `Waiting On Client` แล้ว · Task Hub API **re-paste แล้ว** (COO ยืนยัน 2026-12-14) · **เฟส 2** (แท็บ 'ให้ AI อ่าน' เสนอ 'ลูกค้าเป็นผู้ทำ' ให้คนติ๊กยืนยัน) เขียนแล้ว — **Meeting Agent (`MeetingAnalyze.js`, `MeetingFollowUp.js`) ยังไม่มีการยืนยันว่า re-paste → เฟส 2 ยังใช้งานจริงไม่ได้จนกว่าจะ paste**
- **Add to Home Screen ของลูกค้า:** ลิงก์ลูกค้าจริงของ Content Planner ตั้งไอคอน GEM + ชื่อ `GEM · <แบรนด์>` และเปิดที่ลิงก์เดิมเมื่อกดจากหน้าจอโฮม (iOS ใช้ meta tag, Android/Chrome มี manifest รายแบรนด์) · ไม่ต้อง re-paste Apps Script · ยังไม่ได้ทดสอบบน iPhone/Android จริง
- **ปุ่มบันทึกเดียวในหน้าต่างงาน:** ส่วน 'แก้ไข' (มอบหมาย · แบรนด์ · ลูกค้าเห็น · Due Date · หัวข้อ · Next Action · รายละเอียด) รวมเป็นฟอร์มเดียว บันทึกเฉพาะช่องที่แก้ ช่องที่แก้ขึ้นสีเหลือง · ปุ่มสถานะ (อัปเดตงาน/รอติดตาม/เสร็จแล้ว/ยกเลิก) คงเดิม · เปลี่ยนเฉพาะหน้าเว็บ ไม่ต้อง re-paste Apps Script
- **Phase 1 Closeout — คำตัดสิน ณ 2026-12-15:** **Core Capture Gate ผ่านแล้ว 2026-12-16 → เริ่ม SOP Intelligence ได้** (COO ยืนยันครบ 2 ข้อ: Persistent Draft UAT ผ่าน · Production Task ขึ้นคิว "งานรอ assign" จริง) · อัปเดตล่าสุด: ณ 2026-12-15 ยังขาด 2 ข้อนี้ · **LINE OA ยังไม่พร้อม** (ไม่ใช่เงื่อนไขของ Gate) · รายละเอียดและหลักฐานอยู่ใน §10.0
- **Task Hub มุมมองรายการ (D-071, 2026-12-15):** แท็บ "งานของฉัน" ซ้ายสุด + เป็นหน้าเริ่มต้นของทุกคน · แท็กแบรนด์ 8 สีคงที่ · จัดกลุ่มตามแบรนด์เมื่อเลือก "ทุกแบรนด์" · เปลี่ยนเฉพาะหน้าเว็บ ไม่ต้อง re-paste Apps Script · e2e 41/41
- **Task Hub UX/UI Refinement V1 (D-072, F-50):** COO อนุมัติ Design Direction 5 ข้อ · Audit + Mockup เสร็จ ([12](12_TASK_HUB_UX_V1_REVIEW.md)) · **Mockup V2 COO อนุมัติแล้ว (D-073: คง Sorting · รอติดตาม = ตัวกรอง Waiting)** → Implement เป็น PR ต่อข้อ (**UX-01 Board + UX-02 เมนู: merged (PR #148) · UX-03 แถวงาน + badge รอลูกค้า: merged · UX-04 ตัวกรอง/Sorting/แถบเตือน: merged (PR #151) · UX-05 หน้าต่างงาน action-first: เสร็จบน branch รอ merge → ครบ UX-01…05 · เหลือ UAT/Regression ของ COO** · 7 วันข้างหน้าพับเป็น "▸ 7 วันข้างหน้า" ไม่ลดฟังก์ชัน) · ประมาณ ≈ 5.5–6 วัน เฉพาะหน้าเว็บ · **ไม่ Block Phase 1 Closeout** ไม่เปลี่ยนลำดับ Priority
- **Web Push — หลักฐานจริง (D1 production, 2026-12-15):** "สรุปเช้า" **พิสูจน์แล้ว** — ส่งถึงเครื่องจริง 2 วันติด (14 ธ.ค. = 3 ครั้งถึง 2 คน, 15 ธ.ค. = 2 ครั้ง, HTTP 201 ครบ, 0 ล้มเหลว) · "แจ้งงานที่ถูกมอบหมาย" **ยังไม่เคยถึงเครื่องคนจริง** (14 ธ.ค. 18:20 มีเหตุการณ์ 4 + กลุ่ม 1 แต่ผู้รับไม่มีเครื่องลงทะเบียน → 0 deliveries) · **พบ:** เครื่อง iPhone ของ COO หายจาก D1 ระหว่าง 14→15 ธ.ค. (เหลือ 2 เครื่อง) → ต้องเปิด 🔔 บน iPhone ใหม่
- **Web Push — เปิดครั้งเดียว (D-078, 2026-12-20):** COO เปิด 🔔 บน Mac + iPhone แล้ว (D1 = 3 เครื่อง) · แก้ให้ logout ไม่ถอนเครื่อง (เว็บ `hub-push.js` เท่านั้น ไม่ต้อง re-paste) · session หมดอายุไม่กระทบอยู่แล้ว
- **Web Push — ตรวจ D1 ซ้ำ 2026-12-20 (ตัวเลขรวม):** สรุปเช้าถึงเครื่องต่อเนื่อง 14–18 ธ.ค. (ไม่มีรอบ 19–20 ธ.ค. = เสาร์–อาทิตย์ ตรงกติกา) · event ถูกมอบหมาย 70 รายการ (`assigned` 69: 65 เมื่อ 10 ธ.ค. + 4 เมื่อ 14 ธ.ค. · `assigned_bulk` 1) **0 deliveries** · ไม่มี event `assigned` ใหม่หลัง 14 ธ.ค. · cron ฟีด 7,698 รอบ ล้มเหลว 11 (0.14%) กลับมาเองทุกครั้ง · **เครื่องลงทะเบียนเหลือ 1 เครื่อง / 1 คน** (ใช้ล่าสุด 18 ธ.ค.) → Mac/Windows ที่เคยเห็น 15 ธ.ค. ไม่อยู่แล้ว · COO ยืนยันว่าทดสอบ push แล้ว (2026-12-20) — ผลส่งทดสอบ/สรุปเช้า ✅ แต่ **assigned จริงยังไม่มีหลักฐานใน D1**
- **LINE L-3 (D-111, D-112):** ใช้งานจริงแล้ว 2026-12-24 (merge #178/#179, ทดสอบ 3 บรรทัด → 3 งานใน Inbox ถูกต้อง) · ทุกข้อความจากบัญชีที่ผูก = Follow-up ลง Task Hub ทันที · push สรุปเช้าโชว์ชื่องาน · **D-113:** ชื่อที่ผู้ใช้เห็น = My Task (หน้าตาใหม่ตาม Design System รอ function นิ่ง) · **D-114:** LINE เตือนเช้าเปิด My Task ให้ CEO/PM ทุกวันทำการ (ใช้งานแล้ว) · **D-118:** LINE เตือนเช้าเป็นการ์ด (รอ merge/deploy gem-edge) · **D-117:** ผูก LINE แล้วเขียน userId ลง Notion LINE Identities อัตโนมัติ (โค้ดเสร็จ รอ merge + re-paste Task Hub API + ตั้ง Script Property)
- **LINE L-2 (D-109):** ผูกบัญชี LINE ↔ Hub (ปุ่ม "เชื่อม LINE" ในหน้าต่าง 🔔 + `ผูก <รหัส>`) โค้ด+เทสต์เสร็จ รอ merge/deploy/ทดสอบจริง · allowlist ยังใช้จนถึง L-3
- **LINE:** D-105 — S-1/L-1 (รองรับ OA 2 ตัว: ทีม + ส่วนตัว) (webhook 1:1 + allowlist) โค้ด+เทสต์เสร็จ รอ merge/deploy/ตั้งความลับ · L-2/L-3 ยังไม่เริ่ม · **ยังไม่เริ่ม:** · หน้า user-admin ของ Access Management (backend MVP deployed แล้ว, หน้าเว็บรอ mock) · Workflow Template เต็มรูป (Backlog F-40) · ~~SOP แนะนำขั้นตอน~~ ✅ เสร็จ 2026-12-20 · ~~POC ลายมือ~~ ทดสอบแล้ว (รอตัวเลขความแม่นยำ)
- **ติดอะไร (COO) ณ 2026-12-20:** ตัวเลข ถูก/ผิด/ขาด ของการสุ่ม 20 งาน (ปิด P-8) · เทส Meeting Agent 6 ข้อ (ปิด SEC-4) · ยืนยันผลทดสอบเสียง/PDF (P-1, PDF-1…5) · ทดสอบ assigned push จริง · Android + Safari macOS · ตัดสิน staging/rate limit · D-035 · D-023
- **COO UAT 2026-12-15:** Web Push เข้า iPhone ✅ · งานผลิตขึ้นคิว "งานรอ assign" ✅ · งานที่ลูกค้าเป็นผู้ทำ ✅ · **ซ่อนเมนู Meeting Agent จากหน้า Hub** (class `menu-off` ใน `index.html`, เปิดกลับได้) · **Persistent Draft UAT ผ่าน 2026-12-16** (ข้อสังเกตเดียว: ข้อความเตือนตอนกด "ปิด" ล้าสมัย → แก้เป็น "บันทึกเป็นร่างไว้แล้ว" เมื่อเซฟแล้ว, คงคำเตือนเดิมเมื่อยังไม่เซฟ/เซฟล้มเหลว · เว็บเท่านั้น)
- **SOP Intelligence ขั้น 1 (probe) ✅ 2026-12-16:** `SopIntelligence.js` + `sopProbe` (Meeting Agent, อ่านอย่างเดียว) · COO re-paste + deploy แล้ว · ผลจริง: อ่านได้ 2 ฐาน SOP + body ของ Pitching SOP · ขั้นถัดไป: parser body → Mock การ์ด "AI แนะนำตาม SOP" (ยังไม่เริ่ม)
- **เหตุการณ์ 2026-12-16 — PM Task Status Board เปิดไม่ได้ (แก้แล้ว):** ขึ้น `page is missing <!--CB_AUTH-->` ทั้งที่ไฟล์มี marker ครบ · สาเหตุที่น่าจะเป็น (อนุมาน): `HtmlService` ตัด HTML comment ตอนอ่านไฟล์ HTML → หน้านี้เป็นหน้าเดียวที่โหลดจากไฟล์ + ใช้ marker (Capacity Board หลักสร้างจาก string ใน `Code.js` จึงไม่โดน) · แก้ใน `GEM_Capacity_Board/Router.js` `withAuthClient_`: ไม่เจอ marker → แทรกสคริปต์ล็อกอินหลัง `<body>` · COO re-paste `Router.js` แล้ว เปิดได้ ✅ · **เช็กลิสต์หลัง paste Capacity Board:** ปิดแล้วเปิดแอป/แท็บ Hub ใหม่ก่อน (Hub เก็บหน้าเดิมไว้ — keepalive — หน้าที่เปิดค้างยังรันโค้ดเก่า, พบ 2026-12-28) แล้วเปิดทั้ง Capacity Board และ PM Task Status Board บน Hub จริงทุกครั้ง (auth.test ตรวจแค่ข้อความในไฟล์ ไม่ได้รันบน Apps Script)
- **D-076 อนุมัติ 2026-12-17 — SOP Intelligence: Lead Project เป็นช่องติ๊ก** (Mock V3 อนุมัติ) · ส่งงาน 3 ก้อน: **A** SOP ขั้น 2–3 + ช่องติ๊กหน้ารีวิว · **B** แท็บ Lead Projects + Won ในหน้า PM Task Status Board · **C** ช่องติ๊กฟอร์ม "+ สร้าง Project ใหม่" (B+C re-paste Capacity Board ครั้งเดียว) · สถานะ: ขั้น 1 (probe), 2 (parser), 3 (prompt + ตัวตรวจ), 4 (ช่องติ๊ก Lead + งานแนะนำจาก SOP บนหน้ารีวิว, [D-077](GEM_OS_DECISION_LOG.md)) merged + ใช้งานจริงแล้ว (COO ทดสอบ) · **B + C เสร็จบน branch รอ merge + re-paste Capacity Board** (แท็บ Lead Projects + Won → สร้าง Project ปกติ · ช่องติ๊ก "เป็น Lead Project" ในฟอร์มสร้าง Project) · Recipe ของ Event / KOL / E-Commerce(Marketplace) เขียนลง Notion แล้ว 2026-12-20 (หัวข้อ 7 ท้ายหน้า SOP, COO อนุมัติตามร่าง) · SOP ยังเป็น Draft/Review · รายละเอียดดู [D-076](GEM_OS_DECISION_LOG.md)
- **เหตุการณ์ 2026-12-16 (ค่ำ) — เปลี่ยนสถานะเป็นกลุ่มขึ้น error ทั้งที่ Notion เปลี่ยนสำเร็จ (แก้แล้ว):** Cloud logs ขึ้น `Activity log failed: You do not have permission to access the requested document` · ตรวจแล้ว: ชีต Log เป็นของบัญชีเจ้าของสคริปต์, Execute as = Me, ID ตรงไฟล์ — ไม่ใช่เรื่องแชร์ · หายหลัง re-paste `ActivityLog.js` (เพิ่ม log บอกขั้นที่พัง) + Deploy New version · สาเหตุจริงยืนยันไม่ได้ (น่าจะเป็นสถานะ authorization ของ deployment ที่ถูกรีเฟรชตอน New version) · **ข้อควรรู้:** ถ้าเจอซ้ำ ให้ดู Executions → Cloud logs (จะบอกขั้นที่พัง) · ตั้งชีต Log เป็น Restricted เสมอ (มีชื่อผู้ใช้) · **UX แจ้งผลจริง (อนุมัติ + ทำแล้ว 2026-12-17, รอ COO paste):** `PMTaskStatusBoard.html` — สำเร็จ "N จาก N งาน" / สำเร็จบางส่วนมีแถบค้าง + ลองใหม่เฉพาะงานที่ไม่ผ่าน / ถ้า error ระบบตรวจสถานะจริงจาก Notion ก่อนแจ้งผล · เทสต์ `GEM_Capacity_Board/test/statusboard.browser.js` 4/4
- **D-127 (2027-01-02) — PM Workspace หน้าตารอบ 2:** COO อนุมัติแล้ว (6 แท็บ สว่าง/มืด ตาม D-126) · ยังไม่มีโค้ด · เหลือ: COO อนุมัติแผน (G-5) + Production Hub pilot ผ่าน (G-1) + ปุ่ม LINE (G-2)
- **D-125 (2027-01-02) — PM Workspace วางบิล/จัดเก็บ:** COO อนุมัติ · [แผนลงมือทำ + เกณฑ์ตรวจรับ](17_PM_WORKSPACE_BUILD_PLAN.md) ร่างแล้ว **รอ COO อนุมัติแผน** · ยังไม่มีโค้ด รอ Production Hub pilot ผ่าน
- **D-124 (2027-01-02) — PM Workspace:** COO อนุมัติ workflow + กติกา (Mock รอบ 1) · กติกาจัดเก็บ → D-125 · หน้าตารอบ 2 → D-127
- **D-123 (2027-01-02) — แท็บ "รอ PM ยืนยัน" กรองตามโปรเจกต์ของ PM:** Code Complete + test ผ่าน บน branch · **ยังไม่ merge / deploy** · ก่อน pilot ต้องตั้ง `role.traffic_all` (Traffic สำรอง) ใน D1 staging + production · ไม่ต้อง re-paste
- **D-119 (2026-12-28):** งานแอดที่มี creative แยก 2 งาน — creative เข้า Production Hub (PM ยืนยันส่งมอบ) · ยิงแอดไม่มีกราฟิก PM ปิดที่ PM Task Status Board · **D-121 (2026-12-30):** แท็บ "งานรายคน" (ดูอย่างเดียว) สำหรับ COO/CEO/PM/Traffic — ทำใน PH-9 · ซ้อมบน staging: ท้อป + โอม (โอมต้องมีงานใน Notion ก่อน) · **PH-10 (กำลังทำ):** ✅ **T43/CC-5 (2027-01-01):** กด "เริ่ม" งานที่เพิ่งถูกย้าย/ปิดใน Notion — ถ้า sync ล่าสุดเกิน ~2 นาที Worker อ่านงานนั้นสดก่อน (`prodTaskCheck` read-only) แล้วปฏิเสธ; ถ้า sync สด กดผ่านทันทีแล้วเช็กตามหลังตอบ — เจอย้ายแล้วคืนเข้าคิวคนใหม่ (`reassigned_before_start` ไม่นับเวลาทำงาน) · อ่านไม่ได้ไม่ขวางการกด · ต้อง deploy gem-edge (หลัง merge) + re-paste Capacity Board (Auth.js, Production.js) · ✅ ด่านเดียวสำหรับเปลี่ยน Status (`Lifecycle.js` — งานใน Production Hub ดูจาก `Production Stage` ปิด Done ได้เมื่ออนุมัติแล้วเท่านั้น · งานนอก hub ทำแบบเดิม) ครอบ PM Task Status Board bulk + Capacity Board ✔/แก้ไข · ✅ Content Planner ส่งผ่านด่าน (เปิดใช้เมื่อตั้ง `CAPACITY_BOARD_URL` ใน Content Planner) · ✅ Meeting Agent ไม่ส่ง Status ตอนแก้งานเดิม (T38) · ✅ ปุ่ม "✅ ยืนยันงาน" ใน LINE ตรวจตัวตน (T41 — `lineConfirm`: LINE id → LINE Identities → GEM Team Member · ผ่านเฉพาะ COO/CEO หรือ PM เจ้าของ Project · หมายเหตุ: Morning Brief ส่งเข้า**กลุ่ม LINE เดียว** ไม่ใช่รายคน จึงต้องตรวจคนกด) · Make "LINE Update Notion Run" เพิ่ม route ใหม่ (ปิดไว้) — **สลับตอน re-paste:** ① Capacity Board Script Properties ใส่ `LINE_IDENTITIES_DB_ID` (ค่าเดียวกับ Task Hub) ② เปิดหน้า Capacity Board 1 ครั้ง ระบบสร้าง `LINE_CONFIRM_KEY` เอง ③ วาง URL /exec + กุญแจในโมดูล "PH-10 ตั้งค่า Capacity Board" ④ **ก่อนเปิด:** PM/CEO ที่กดปุ่มต้องมีแถวใน LINE Identities ของ OA "น้องกุ๊กกิ๊ก PMAgent" (LINE id ต่างกันในแต่ละ OA — แถวของ OA อื่นใช้แทนไม่ได้ · ตรวจ 2026-12-30: มีแค่ COO) → พิมพ์ "ลงทะเบียน" ในกลุ่ม ได้ UID → เพิ่มแถว + ผูก Member ⑤ เปิด route ใหม่ ปิด route เดิม (route เดิมเก็บไว้ ไม่ลบ = rollback) · ⏳ ล้างแคชทันทีเมื่อย้ายคน (T43) · ยังไม่ re-paste (รวมรอบเดียวเมื่อครบ) · **D-120:** PH-5 mock อนุมัติแล้ว → **โค้ดเสร็จ (PR #189)**: gem-edge ส่งสรุปงานจาก D1 ไปกับรอบ prodQueue ทุก 2 นาที (ไม่มี call เพิ่ม · สร้างใหม่เมื่อมีการเปลี่ยนเท่านั้น) · Capacity Board เก็บใน cache แล้วแสดงการ์ดคน pilot (`prod_config` `capacity.pilot` = member id) · คนอื่นแสดง "(ใหม่: n)" · ตัวเลขชีทรายวันส่งกลับเก็บใน D1 `capacity.shadow.<วัน>` (เกณฑ์ §8.4) · production ชนะ staging · **รอ re-paste Capacity Board: `Code.js`, `Production.js`, `Inventory.js`, ไฟล์ใหม่ `Ph5.js`** · **re-paste แล้ว 2026-12-28 ✅** "(ใหม่: n)" ขึ้น · shadow วันแรกเก็บใน D1 แล้ว (สีตรง 6/7 คน · ต่างที่คนที่มีงานในชีทแต่ไม่มีใน Notion) · ยังไม่ตั้ง `capacity.pilot` (ตั้งวัน pilot)
- **D-130 (2027-01-02) — Content Planner หน้าตาใหม่ (ฝั่งทีม):** ใช้จริงแล้ว (#194) · ไม่ต้อง re-paste · ฝั่งทีมใช้ `theme.css` + `content-planner-team.css` (ทุกกฎขึ้นต้น `html.cp-team`) · ลิงก์ลูกค้า (`?client=1`) ไม่โหลดไฟล์ใหม่ ใช้สไตล์เดิมใน `#cp-classic` เทียบภาพก่อน-หลังตรงกัน ทั้งแบรนด์ที่มีและไม่มีสี · รวมหน้าตรวจสอบการเข้าระบบของหน้านี้ (D-128) · อัตราโพสต์ตรงเวลาแสดง "ยังไม่มีข้อมูล" จนกว่าจะเก็บวันที่โพสต์จริง · COO ให้คงหน้าลูกค้าไว้ก่อน · รอลองปัดเดือนบน iPhone จริง
- **D-129 (2027-01-02) — ไอคอนแอปสีใหม่:** COO เลือกแบบ A (ตัว G มินต์บนพื้นน้ำเงิน) · **ขึ้นระบบจริงแล้ว** (#193) · iPhone ที่เพิ่ม Hub ไว้แล้วต้องลบไอคอนแล้วเพิ่มใหม่ · ไม่ต้อง re-paste Apps Script
- **D-128 (2027-01-02) — หน้าตรวจสอบการเข้าระบบ:** COO อนุมัติหน้าตาใหม่ของ 4 เครื่องมือ ([16 §9 ข้อ 5](16_DESIGN_SYSTEM.md)) · ยังไม่มีโค้ด · ลงของจริงพร้อมเครื่องมือแต่ละตัว (Capacity Board และ Meeting Agent ต้อง re-paste · Content Planner ไม่ต้อง)
- **D-126 (2027-01-02) — หน้าตาใหม่ของ Hub:** COO อนุมัติ Mock สีน้ำเงิน-ครีม สว่าง/มืด ตามเครื่อง ([16 §2](16_DESIGN_SYSTEM.md)) · **หน้าแรก Hub + My Task ขึ้นใช้จริงแล้ว 2027-01-02 (PR 191)** (ไม่ต้อง re-paste · ตรวจด้วย `node test/hub-theme.browser.js`) · ลำดับ: หน้าแรก Hub + My Task → PM Workspace (mock ครบ 6 แท็บ COO อนุมัติแล้ว D-127, รอเงื่อนไขของแผน) → หน้าอื่นทีละหน้า
- **Phase 2 — Production Hub (Design Review v2, 2026-12-20):** COO ส่ง Consolidated Requirements แทนฉบับเช้า → [13 Design Review v2](13_PRODUCTION_HUB_DESIGN_REVIEW.md): Production Hub = Execution Layer **แทนชีทกราฟิก ไม่แทน Capacity Board** · D1 ใน `gem-edge` = Execution Data Store (**ขัด D-018 → D-081 ขออนุมัติ supersede บางส่วน**) · Legacy audit พบ Capacity Board ยังพึ่งชีท 6 ฟังก์ชัน + Review Queue/LINE → ต้อง refactor ก่อนปิดชีท (คงกติกา capacity เดิม) · D-104/D-080 Accepted · **D-081…D-087 Proposed** · รอ Q1–Q6 · **ไม่มี implementation / ไม่แก้ schema / ไม่ต้อง re-paste**
- **Phase 3 direction — PM Workspace (D-088 Accepted, 2026-12-20):** COO อนุมัติทิศทาง PM Workspace (ต่อยอด PM Task Status Board) → Backlog F-30a/F-30b · สร้าง [14 Status Ownership Matrix](14_STATUS_OWNERSHIP_MATRIX.md): พบ `Status` งานผลิตมีผู้เขียน ≥6 ทาง รวม **Content Planner sync สถานะโพสต์ทับ `Status` งานผลิต** → เสนอ Production Lifecycle Service จุดเดียว · เพิ่ม [13 §20](13_PRODUCTION_HUB_DESIGN_REVIEW.md) IR-1…IR-10 · **รอ COO:** Done = PM ยืนยันส่งมอบ (IR-1), schema `Production Stage` (IR-2), ขยาย refactor ไป PM Board/Content Planner (IR-3), Review Queue = Refactor ไม่ Retire (IR-6) · Make.com ยังต้องตรวจทีละ scenario · **ไม่มี implementation / ไม่แก้ schema / ไม่ต้อง re-paste**
- **Phase 2 — Production Hub Design v3 (2026-12-21):** รวม v2 + [14](14_STATUS_OWNERSHIP_MATRIX.md) + IR-1…IR-10 เป็น [13 v3](13_PRODUCTION_HUB_DESIGN_REVIEW.md) · ปิด R1–R7 (Capacity, Brief, Integrity, Migration, Review parity, LINE, Rollback) · พบ: **ลิงก์บรีฟอยู่ในชีทเท่านั้น** (→ `Brief Link`, D-089) · capacity เดิมนับแถวไม่ใช่งาน (→ shadow run) · Review Queue มี 14 ความสามารถ (→ parity, D-092) · LINE กลุ่มคงไว้จาก `gem-edge` (D-090) · Lifecycle Service (D-091) · MVP ≈ 21 วัน · **Decision Approval Checklist §23** + Mockup 3 หน้าจอ ([mockups/production-hub-mockup.html](mockups/production-hub-mockup.html)) · **Review Closure Matrix (13 §1) เทียบ Independent Review 14 ข้อ: Resolved 1 · Partially 10 · Pending 3** (Pending: Review Policy ต่อ Work Type, ผลกระทบหยุด Content Planner, Make.com audit) · **ไม่มี implementation / ไม่แก้ schema / ไม่เปลี่ยน Roadmap / ไม่ต้อง re-paste**
- **Phase 2 — Production Hub Design v3.1 (2026-12-21, หลัง Independent Review รอบ 2):** ChatGPT อนุมัติ architecture ในหลักการ · ปิดช่องว่าง Design/AC ใน [13](13_PRODUCTION_HUB_DESIGN_REVIEW.md) เดิม (ไม่ใช่ Design Review ใหม่) · **Review Closure Matrix: Resolved 6 · Resolved – รอ COO 8 · Partially 0 · Pending 0** · **Read-only Audit (13 §4.1):** ปุ่ม "ยืนยันงาน" ใน LINE Morning Brief ของ PM (Make) ปิด `Status` = Done ตรง — ใช้จริงทุกวัน · Meeting Agent **แก้งานเดิม**และส่ง `Status` ทับ (v3 ประเมินผิด) · Make เขียนฐานงานผลิต 5 scenario (ใช้จริง 1, ค้างเปิดไม่มีคนใช้ 4) · ไม่มี scenario เขียน `Graphic Assignee` · Calendar Import ใช้วันโพสต์เป็น `Due Date` [Confirmed] · เพิ่ม Review Policy ต่อ Work Type (**D-093 Proposed**) · D-084/D-087/D-089/D-090/D-091 ปรับข้อความ (Proposed) · AC T28–T39 · MVP ≈ **22.5 วัน** · **Checklist §23: 19 ข้อ (ก่อน Build 11 · ก่อน Pilot 5 · ก่อน Go-live 1 · เลื่อนได้ 2)** · **ไม่มี implementation / ไม่แก้ schema / ไม่แก้ Make / ไม่ต้อง re-paste** · ถัดไป: COO ตัดสิน §23.1
- **Phase 2 — Independent Review รอบ 2 (2026-12-22): Conditional Pass — Ready for COO Approval** · เพิ่ม Implementation AC บังคับ 4 ข้อ ([13 §20.1](13_PRODUCTION_HUB_DESIGN_REVIEW.md)): IR2-C1 Approved ≠ หลักฐานส่งมอบ (Scheduled ไม่ปิดงาน) · IR2-C2 ปุ่ม LINE ของ PM ตรวจตัวตน/สิทธิ์ · IR2-C3 Lifecycle Service + ผู้เขียนเดิมพร้อมก่อน Pilot (D-091 ย้ายเป็น "ก่อน Pilot") · IR2-C4 invalidate แคชทันที + ตรวจสดทุก Start (T40–T43) · **เริ่ม Checklist §23 ทีละข้อ** · Implementation ยัง NO-GO จนอนุมัติ + ผ่าน Phase 1 Gate
- **Checklist §23 — ความคืบหน้า:** ✅ D-081 Accepted 2026-12-22 (D1 = Execution Data Store, supersede D-018 บางส่วน, ปิด Q-A1) · ✅ D-082 Accepted 2026-12-22 (Notion Done = ส่งมอบแล้ว · Approved ≠ Done) · ✅ **D-094 ใหม่ (COO):** Production Hub เชื่อม Content Planner ใน MVP (13 §7.8, กติกา = Q10) · ✅ **D-095 (COO):** หลักการเชื่อมสถานะงานกับ Capacity Board / Content Planner / GEM Review Queue — เร็ว + ถูกต้อง (13 §6.3) · MVP ≈ 24 วัน · ✅ D-093 Accepted ฉบับแก้ (กราฟิกเลือกเองตอนส่ง "ส่งตรวจ"/"ส่ง PM เลย" · PM/Traffic บังคับตรวจรายงานได้ · ไม่มีช่องติ๊กตอนสร้างงาน) · Checklist รวม 20 ข้อ · ✅ **D-083 Accepted** (วันทำงานของกราฟิก: งานที่กำลังทำหลายงาน · เริ่มวัน/ปิดวัน (ปิดอัตโนมัติ 23:59) · รอ CD ตรวจ + นับรอบที่เดียว · รอบตรวจ CD · "รอข้อมูล" → Push PM — mock v3.5, 13 §7.4/7.4a) · ✅ D-084 Accepted (สูตร Capacity นับงานจาก Notion + shadow run หลัง MG-8) · ✅ D-087 Accepted (Push 7 แบบ + key เฉพาะทาง) · ✅ D-089 Accepted (Brief Link + บรีฟพร้อม) · ✅ D-092 (ฉบับปรับ: คงปุ่ม LINE) · ✅ Schema 3 ฟิลด์ (D-098, เพิ่มจริงตอน Build) · ✅ Q6 Staging (D-099) · ✅ Q10 (D-100) · ✅ Q9 (D-101) · **อนุมัติแล้ว 12/20 — หมวดก่อน Build ครบ** · ✅ MG-8 (COO): ย้ายงานเปิดที่มีแต่ในชีทเข้า Notion ก่อน shadow run (13 §18.2a) · **หมายเหตุสำหรับงาน Capacity Board:** การย้ายงานให้กราฟิกคนอื่นยังทำที่ Capacity Board เหมือนเดิม — ผลที่ Production Hub ต้องรองรับอยู่ใน 13 §7.4b (ทุกแชท/ทุก session ที่แก้ Capacity Board ต้องอ่านข้อนี้) · ✅ D-097 (COO): แจ้งลาใน Production Hub แทนชีท (13 §7.3a) · ✅ **Phase 1 Gate ผ่านสำหรับ Production Hub (D-102, 2026-12-23)** — Push "ได้รับงาน" ถึงเครื่องจริงแล้ว (D1: 7 ครั้ง HTTP 201) · Android: COO 2026-12-23 — ทีมกราฟิกอาจมีคนใช้ ให้ทดสอบตอนเข้า Pilot กับคนที่ใช้จริง (เปิด Hub ใน Chrome → 🔔 → Push ทดสอบ) ไม่บล็อก Build · ✅ merge แล้ว (#167, เลขชน: main D-081→D-103, branch D-079→D-104) · ✅ D-107 หลัก "เร็วและประหยัด" (13 §6.4) ใช้กับทุกการออกแบบหลังจากนี้ · ✅ D-106 อยู่แผนฟรี + เฝ้าระวังโควตา 2 ชั้น (ระบบ Push ทันที + Claude สรุปทุกจันทร์ หลัง PH-1) ขึ้น $5 เมื่อ ≥70% ติด 3 วัน · พบ gem-edge บันทึก log ทุกรอบ 2 นาที (~720 แถว/วัน, ลบอัตโนมัติ 30 วัน) → ปรับตาม FE-5 ใน PH-1 · **PH-1 เริ่มแล้ว (COO สั่ง 2026-12-23):** state machine งานผลิต + audit + idempotency + version lock · `/prod/me` `/prod/transition` `/prod/history` (เปิดเฉพาะ staging: `PROD_HUB=on`) · ตัวนับโควตา + Push 50/90% + เบรก 50,000 แถว (D-106) · feed ไม่เขียน log รอบว่าง (FE-5) · เทสต์ query plan (FE-3) · staging Worker/D1 แยก deploy ด้วยมือ (workflow target=staging) · ✅ merge #169 + deploy production 2026-12-23 (`PROD_HUB=off`, migration 0003, ตัวนับโควตาทำงาน) · Push โควตาที่ 50% / 90% / เบรก — ระดับ 70%×3 วัน ใช้รายงานวันจันทร์ ไม่ทำ Push (COO 2026-12-23) · ✅ ผู้รับแจ้งเตือนโควตา = COO (ตั้งใน `prod_config` ทั้ง production และ staging — ไม่เก็บ id ใน repo) · gem-edge test 38/38 · **PH-2 (2026-12-23, branch):** Capacity Board `prodQueue` (อ่าน) / `prodLifecycle` (เขียน Status In progress/Done + Production Stage, ไม่ย้อน Done) ผ่าน key `edge-production` · Worker sync ทุก 2 นาที (เปลี่ยนเท่านั้น) + full sync วันละครั้ง (reconcile) · outbox เรียงต่องาน + retry + เขียนเฉพาะ stage ล่าสุด · `/prod/summary` (IR-4) · `/prod/sync-health` (IR-5) · `/prod/refresh` · staging อ่าน Notion จริงแต่**ไม่เขียน** (`PROD_NOTION_WRITE=off`) · notify ยังไม่ส่ง (PH-7) · ✅ Staging ดึงงานจริงได้แล้ว (COO re-paste Capacity Board + ตั้ง hash 2026-12-23) · ✅ D-098 เพิ่ม 3 ฟิลด์ใน Notion แล้ว · จับคู่ชื่อกราฟิกไม่สนวรรณยุกต์ (ท้อป = ท็อป) · PH-3 mock + D-108 (COO อนุมัติ mock 2026-12-23) · **PH-3 Build ส่วนที่ 1 (branch, staging):** หน้า `production.html` (งานของฉัน: เริ่มวัน · กำลังทำหลายงาน · ส่งงาน/ส่งตรวจ · รอข้อมูล · คิว · รอ CD ตรวจ + ประวัติเมื่อกด · ปิดวัน + ปิดอัตโนมัติหลัง 23:59 · เคลียร์งานเก่า · PM ยืนยันงานเก่า) · migration `0005_prod_day.sql` · API `/prod/day` `/prod/cleanup` `/prod/cleanup-list` `/prod/cleanup-decide` · Capacity Board `prodLifecycle` เขียน `Due Date` ได้ (เฉพาะ PM กดใช้วันที่เสนอ — ต้อง re-paste `Production.js`) · หน้าเว็บคุยกับ staging Worker จนถึง pilot · ✅ merge #174 (2026-12-23, หน้า `production.html` ยังไม่อยู่ในเมนู) · ✅ D-109 ชื่อ/กติกา "+ งานแทรก" · ✅ D-110 "แจ้งไม่อยู่" (ลา + ประชุม/พบลูกค้า) · **PH-3 ส่วนที่ 2 (branch, staging):** ปุ่ม "+ งานแทรก" (สร้างงานใน Notion ผ่าน Capacity Board `prodCapture` → เข้า "กำลังทำ" ทันที · PM ยืนยัน/ไม่ยืนยันในแท็บ "รอ PM ยืนยัน" · ไม่ยืนยัน = ล้าง Graphic Assignee) · "แจ้งไม่อยู่" (ลา/ประชุม-พบลูกค้า · PM เห็น 7 วันข้างหน้าใน Production Hub · ลาทั้งวันไม่ถามเริ่มวัน) · migration `0006_prod_capture_away.sql` · **ต้อง re-paste Capacity Board** (`Production.js`, `Auth.js`) · ยังไม่ทำ: ป้ายไม่อยู่บน Capacity Board + เตือนตอน assign (ทำพร้อม PH-5) · **PH-7 การ์ด LINE ของ CD + แจ้งเตือน (2026-12-24, D-115):** การ์ดรอตรวจ 1:1 + สรุป 09:30 ทาง OA สำรองของ Review Queue (ระบบเดิมใช้ OA หลักต่อ ไม่แตะ), ผลตรวจ/พร้อมส่ง = Web Push (13 §15.1) — อยู่บน Staging · รอ COO ตั้ง secret `LINE_RQ_*` + userId ใน D1 + webhook ของ OA สำรองมาที่ staging เพื่อทดสอบ · **PH-4 รอตรวจ (2026-12-24):** แท็บ "รอตรวจ" แทนหน้า Review Queue เดิม (ครบทุกความสามารถ + บันทึกความเห็นจริง, นับรอบที่เดียว, Undo 5 นาที) + PM ยืนยันส่งมอบใน "รอ PM ยืนยัน" + แท็บตามบทบาท (13 §15.1) — ไม่ต้อง re-paste Apps Script · **หน้าภาพรวมทีมสำหรับ COO/CEO:** COO เลื่อนไป Phase 3 (2026-12-24) — ข้อมูลพร้อมแล้วใน `/prod/summary` (ระหว่างนี้ดูจาก Capacity Board), แจ้งเตือน (PH-7), ลิงก์ในเมนู Hub · ยังไม่ทำ: หน้าจอ (PH-3) · หมวด Pilot 6 ข้อถามระหว่าง Build · **COO ต้องตกลงนอกระบบ:** เวลารอบตรวจกับ CD + ประกาศ "ส่งเร็วไม่ได้งานเพิ่ม" · **ทดสอบบน Staging กับ OA สำรอง (2026-12-24):** การ์ดถึงจริง · แก้ 3 จุดจากการทดสอบ: ลิงก์ไฟล์ผิดทำให้ LINE ปฏิเสธทั้งการ์ด (ตัดปุ่มทิ้งแทน, ลิงก์ในหน้าเว็บไม่บังคับ), ปุ่มตอบกลับยาวเกิน 20 ตัวอักษร, การ์ดรอรอบ 2 นาที → ส่งทันที (D-116) · หัวการ์ดสีกรมท่าเข้ม (COO เลือก) · หน้ารอตรวจเช็กงานใหม่ทุก 1 นาทีแบบเงียบ
- **Production Hub — ลำดับก่อน Pilot (COO 2026-12-25):** PH-8 (ย้ายงานเปิด) → **PH-5 (Capacity Board อ่านงานคน pilot จาก D1 + shadow run — ต้องก่อน pilot ตาม §18.1 ขั้น 3 เพราะชีทของคน pilot ถูกล็อก)** → PH-10 + IR2 → PH-9 → เปิด pilot · **PH-9 (เริ่ม 2027-01-01):** ✅ แท็บ "งานรายคน" (D-121) — `/prod/team` + `/prod/view` (ดูอย่างเดียว, COO/CEO/PM/Traffic) · ✅ แก้แทน (override) พร้อมเหตุผล — ปุ่มบนแถบเหลืองของ "งานรายคน", เหตุผลแตะเดียว, บันทึกครั้งเดียวได้หน้าที่อัปเดต, แจ้งเจ้าของงานทันที, event `reason=override` (**D-122**, COO อนุมัติ 2027-01-01) · ✅ เมนู Production Hub + สิทธิ์รายหน้า (COO อนุมัติ Mock 2027-01-02) — tool `production` ไม่มีค่าเริ่มต้นตาม Role (เห็นเฉพาะผู้ดูแลจนกว่าจะติ๊กใน จัดการผู้ใช้) · เมนู/การ์ดเห็นเฉพาะคนที่ติ๊ก · server ตรวจสิทธิ์เมื่อ prod_config `access.production=on` (เปิดวัน pilot หลัง re-paste Task Hub) · ✅ ตัวชี้วัด pilot (§18.5) — แท็บ COO/CEO, `/prod/metrics` อ่านจาก D1 อย่างเดียว โหลดตอนเปิดแท็บ (สัปดาห์นี้+ก่อนในครั้งเดียว) · ค่าเทียบเวลารอ CD ตรวจ = **120 นาที** (COO 2027-01-02: ใช้เกณฑ์ "คิวใหม่ ≤ 2 ชม." ของ Review Queue เพราะระบบเดิมไม่เก็บประวัติเวลาส่งตรวจ วัดย้อนหลังไม่ได้) — ตั้งใน staging แล้ว · prod ตั้ง `metrics.review_baseline_min=120` ในขั้นเตรียม pilot · "ความเร็วการเชื่อมสถานะ" ยังไม่วัด (ต้องต่อ log Cloudflare) · หลัง pilot ใช้ต่อเป็นหน้าสุขภาพระบบได้ · `production` ใน TOOLS/เมนู · PH-8 ขั้น 1 (รายการอ่านอย่างเดียว) รันบน staging แล้ว: แถวเปิด 300 → 131 งาน, ตกหล่น 0 · ชีทใช้รหัส `AUTO-…` ของตัวเอง (สร้างไว้ใช้กับ Review Queue) จึงจับคู่ Notion ด้วยชื่องาน และดึงสถานะตรวจ/รอบแก้จากแท็บ `AD_REVIEW_QUEUE` ใน GEM_Graphic_Master (จับคู่ด้วยรหัส AUTO- + กราฟิก) · งานค้างเกิน 30 วัน = เสนอไม่ย้าย (PM ยืนยันทีเดียว) ยกเว้นงานที่ยังรอตรวจ/มีปรับแก้
- **เพิ่มแบรนด์ใหม่จากหน้า "ให้ AI อ่าน" (D-079, 2026-12-22):** โค้ด+เทสต์เสร็จ รอ COO ทดสอบ · **COO re-paste Meeting Agent แล้ว** (`BrandCreate.js` ใหม่, `Auth.js`, `Code.js`) + Pages (merged แล้ว) · สร้างแบรนด์แล้วสั่ง Content Planner ซิงก์แบรนด์ทันที (action `syncBrands` ด้วย service key เดิม; ถ้ายังไม่ได้ตั้ง `CONTENT_PLANNER_API_URL`/`CONTENT_PLANNER_SERVICE_KEY` ใน Meeting Agent จะรอรอบ 07:00) · ปุ่มเดียวกันอยู่ในฟอร์มสร้างงานของ Capacity Board ด้วย (re-paste Capacity: `BrandCreate.js` ใหม่, `Auth.js`, `AuthClient.html`, `Code.js`, `ActivityLog.js`; Content Planner: `Code.gs`)
- **ลง Content Planner ด้วย จาก Capacity Board (D-103, 2026-12-22):** โค้ด+เทสต์เสร็จ รอ COO ทดสอบ · **COO re-paste ครบแล้ว 2026-12-22** — Capacity Board (`Code.js`, `Auth.js`, `AuthClient.html`, `BrandCreate.js`) + Content Planner (`Code.gs`) · ใช้ Script Properties `CONTENT_PLANNER_API_URL` / `CONTENT_PLANNER_SERVICE_KEY` ที่ Capacity มีอยู่แล้ว (ถ้าไม่ครบ หน้าแก้ไขจะไม่ให้ลงเพิ่ม) · ยังไม่ได้ทดสอบกับ Notion / Content Planner จริง
- **Design System กลาง (D-096, 2026-12-22):** เอกสาร [16](16_DESIGN_SYSTEM.md) เสร็จ · หน้าใหม่ใช้ได้เลย · หน้าเดิมยังไม่แก้ รอฟังก์ชันนิ่ง · รอ COO เคาะ 4 จอร่าง ปุ่มในรายละเอียดงาน และโหมดมืด · ไม่ต้อง re-paste Apps Script
- **Performance Audit (2026-12-21) — Draft รอ Independent Review + COO:** [15](15_PERFORMANCE_AUDIT.md) · พบแคช working set ของ Task Hub ไม่ถูกเก็บเมื่อเกิน ~45–70 งาน, คำขอซ้ำหลังบันทึก (5 คำขอ), Capacity Board ไม่มีแคช, Hub ทำลาย iframe ทุกครั้งที่สลับ · **Baseline รอบ 1 เสร็จ 2026-12-21:** งานเปิดจริง 83 → แคชไม่ทำงานแล้ว (เพดาน ~77 งาน) · เปิด Task Hub = 6 คำขอ ดึง Notion เต็มชุด 4 ครั้ง · บันทึก 1 ช่อง = ดึง 6 ครั้ง · rendering ไม่ใช่ปัญหา · รอ COO: เวลาจริงจาก Apps Script Executions · **QW-1 (แก้แคช) COO อนุมัติ 2026-12-22 → เสร็จบน branch** (test 82/82 + bundle + e2e 52/52) · เปิด Task Hub ดึง Notion 4 → 1 ครั้ง, บันทึก 6 → 3 · ปิดช่อง error เมื่อข้อความไทยเกิน 100 KB · **COO re-paste Task Hub API แล้ว 2026-12-22** (จาก branch — production รันโค้ดที่ยังไม่อยู่ใน `main` จนกว่าจะ merge) · merged PR #161 · **QW-2 (แคช Config 5 นาที) เสร็จบน branch 2026-12-22** — เปิด Ops Sheet ต่อการเปิด Task Hub 6 → 1, poll 1 → 0 · **COO re-paste Task Hub API แล้ว 2026-12-22** · merged PR #164 · **QW-7 (แคช Capacity Board 60 วินาที + หยุด refresh เมื่อแท็บซ่อน) เสร็จบน branch 2026-12-22** · **COO re-paste Capacity Board แล้ว 2026-12-22** (`CbCache.js` ใหม่, `Auth.js`, `ActivityLog.js`, `Code.js`) · **เหตุการณ์ 2026-12-22: Capacity Board หมุนไม่หยุดหลัง re-paste** — สาเหตุ regex ในหน้าเว็บจาก PR #162 (`/^https?:\/\//` ใน template string กลายเป็น comment → script ทั้งหน้าพัง) ติดมากับ `Code.js` · แก้แล้ว + test ตรวจว่าทุก script ในหน้า parse ได้ · **COO re-paste `Code.js` ของ Capacity Board แล้ว 2026-12-22** · **QW-5/6/9 (หน้าเว็บ, ไม่ต้อง re-paste) เสร็จบน branch 2026-12-23** — กลับไป Task Hub/Content Planner ไม่โหลดใหม่, รายชื่อแบรนด์/ทีมเก็บในเบราว์เซอร์ 10 นาที · มีผลหลัง merge (GitHub Pages) · merged PR #171 · COO ยืนยัน 2026-12-23: **ไม่ทำ** ส่วนจำกัดช่วงวันที่ของ QW-7 · **QW-3/4 เสร็จบน branch 2026-12-23** — บันทึก 1 ช่อง: คำขอจากหน้าเว็บ 6 → 3, Notion 5 → 3 (query 3 → 1) · **COO re-paste Task Hub API แล้ว 2026-12-23** · เหลือ: Drafts (B-11), keep-alive หน้า Apps Script + QW-8 (ต้อง re-paste) · รอ: เทียบเวลาใน Executions
- **Apps Script re-paste: ไม่มีค้าง** — Meeting Agent (`MeetingAnalyze.js` + `MeetingFollowUp.js`, D-070 เฟส 2) COO ยืนยัน "paste แล้ว" 2026-12-15 · Task Hub API: ไม่มีค้าง · งานเก็บกวาด: **ลบไฟล์ `MoveMeetingTasks` ใน Apps Script** (สคริปต์ครั้งเดียว รันเสร็จแล้ว)

### ตารางภาพรวม (CC / DP / TS / PR)
| รายการ (อ้าง Roadmap) | CC | DP | TS | PR | สรุปสั้น |
|---|:-:|:-:|:-:|:-:|---|
| Step 0 · S-0 Capacity Board auth | ✅ | ✅ | ✅ | ✅ | scoped key `edge-production` มีโค้ดแต่ยังไม่ตั้ง hash/ไม่ได้ใช้ |
| Step 1 · S-1 `gem-edge` + `auth/` + D1 | ◐ | ✅ | ✅ | ◐ | ใช้ได้กับ Web Push · ไม่มี staging · rate limit เฉพาะปุ่มทดสอบ |
| A · CR-1 แท็บ "ให้ AI อ่าน" (แทน C-1…C-4) | ◐ | ✅ | ◐ | ⬜ | ใช้งานจริงแล้ว (สร้างงาน 65/65 สำเร็จ — **ความแม่นยำยังไม่ได้วัด**) · pilot 2 สัปดาห์กำลังรัน · ร่างถาวร Deployed รอ COO ลอง · SOP/POC ยังไม่ |
| A · L-1…L-3 LINE | ◐ | ◐ | ✅ | ⬜ | D-105: L-1 webhook (`gem-edge/src/line.js`) เสร็จ+เทสต์ผ่าน · ยังไม่ deploy/ตั้งความลับ · L-2/L-3 ยังไม่เริ่ม (ไม่ใช่ Gate) |
| B · W-1 sw.js + manifest + icons | ✅ | ✅ | ✅ | ◐ | Android / Safari macOS ยังไม่ได้ทดสอบ |
| B · W-2 หน้าเปิด/ทดสอบ/อุปกรณ์/เพิกถอน | ✅ | ✅ | ✅ | ◐ | COO ใช้จริงบน iPhone + Mac |
| B · W-3 GAS `notifyFeed` / `dueDigest` / watchdog | ✅ | ✅ | ✅ | ◐ | ทดสอบครบ: ตัวแจ้งเมื่อไม่ถูกดึง > 15 นาที (service.test) · ยังไม่เคยเกิดจริงบน production |
| B · W-4 ส่ง VAPID + poll 2 นาที + retry/expire | ✅ | ✅ | ◐ | ⬜ | ส่งทดสอบ + สรุปเช้าถึงเครื่องจริงแล้ว (14–15 ธ.ค.) · assigned จริงยังไม่เคยถึงเครื่อง |
| B · W-5 deep link + สิทธิ์ + logout/สลับบัญชี | ◐ | ✅ | ◐ | ⬜ | logout **ไม่ล้างอุปกรณ์แล้ว** (D-078 · เปิด 🔔 ครั้งเดียว) ✅ · ไม่ลบอุปกรณ์ของคน Inactive ใน D1 |

## 2. Step 0 — Capacity Board Authentication (S-0)
| มิติ | สถานะ | หลักฐาน |
|---|:-:|---|
| Code Complete | ✅ | `GEM_Capacity_Board/Auth.js` — ทุก action ต้องมี Task Hub session (Active) · แก้/ลบ/เปลี่ยนสถานะเป็นกลุ่ม = PM/COO/CEO · สิทธิ์รายหน้า (`capacity`, `statusboard`) · activity log + `Created By (Hub)` · ปิด JSON read เดิมที่เปิดสาธารณะ |
| Deployed | ✅ | COO re-paste Capacity Board แล้ว 2026-12-07 (PR #97) · แก้ต่อเนื่องหลังจากนั้น (#100, #103, #110, #121) |
| Tested | ✅ | `GEM_Capacity_Board/test/auth.test.js` ผ่านทั้ง 15 กรณี (ไม่มี login ถูกปฏิเสธก่อนทำงาน, doPost ต้อง login, activity log, ฟีเจอร์เดิมทำงานเหมือนเดิม) · COO ทดสอบบนระบบจริง 2026-12-07: login badge, `Created By (Hub)` บน Task 646, เปิดตรงโดยไม่ผ่าน Hub ถูกบล็อก |
| Production Ready | ✅ | ผ่าน acceptance ข้อ "Capacity Board: ไม่มี session → ปฏิเสธทุก action · ฟีเจอร์เดิมเหมือนเดิม" |
| **หมายเหตุ** | | scoped key `edge-production` (สร้างได้เฉพาะงานรอ assign) **มีโค้ดและ test แต่ปิดอยู่** — ยังไม่ตั้ง `EDGE_PRODUCTION_KEY_HASH` เพราะ D-044 ย้ายการสร้างงานผลิตไปอยู่ใน Meeting Agent (เขียน Production Tasks ตรงผ่าน Notion) จึงไม่มีใครเรียกด้วย key นี้ · ยังไม่ต้องทำอะไร |

## 3. Step 1 — `gem-edge` + `auth/` + D1 (S-1)
| ส่วนของ S-1 (ตาม Roadmap §2.3) | CC | DP | TS | หมายเหตุ |
|---|:-:|:-:|:-:|---|
| routing | ✅ | ✅ | ✅ | `/health`, `/push/config` (สาธารณะ) · `/push/me`, `/subscribe`, `/unsubscribe`, `/prefs`, `/test` (ต้อง login) · ยังไม่มี route ของ `intake/` และ `line/` (D-044 ย้าย intake ไป Meeting Agent) |
| `auth/` = `whoami` + cache | ✅ | ✅ | ✅ | ตรวจ Task Hub session ผ่าน `whoami`, cache 5 นาทีด้วย hash+pepper (ไม่เก็บ session) · ต้องมีติ๊ก `taskhub` |
| CORS | ✅ | ✅ | ✅ | อนุญาตเฉพาะ origin ของ Hub · test "เว็บอื่นเรียกไม่ได้" ผ่าน |
| rate limit | ◐ | ✅ | ◐ | **มีเฉพาะปุ่ม "ส่งทดสอบ" (30 วินาที/คน)** — route อื่นยังไม่จำกัด (ถูกคุมด้วย login + ติ๊กสิทธิ์) |
| D1 migrations | ✅ | ✅ | ✅ | 1 migration (devices, prefs, feed_state, events, deliveries, auth_cache, job_runs) · CI รัน `migrations apply` ทุก deploy · ตรวจ D1 production แล้วมีครบทุกตาราง |
| staging / production config | ⬜ | — | — | **มี production อย่างเดียว** — deploy ตรงเข้า production จาก `main` ตาม D-059 (ไม่มี staging Worker/D1 แยก) |
| secrets | ✅ | ✅ | ✅ | VAPID private key / `EDGE_NOTIFY_KEY` / `SESSION_PEPPER` สร้างและเก็บใน Cloudflare Secrets โดย CI (`ensure-secrets`) ไม่ผ่านแชท/repo/log |
| deploy pipeline | ✅ | ✅ | ✅ | `.github/workflows/gem-edge.yml`: test → deploy เฉพาะ `main` · deploy สำเร็จ 2026-12-09 และ 2026-12-11 (PR #133) |
- **Test:** `gem-edge` 13/13 ผ่าน · `tests/hub-push.browser.mjs` 5/5 ผ่าน
- **สรุป:** Code Complete ◐ (ขาด rate limit ทั่วไป + staging) · Deployed ✅ · Tested ✅ · Production Ready ◐ — พอสำหรับ Web Push; **ต้องเพิ่ม `intake/`/`line/` หรือตัดออกจาก S-1 เมื่อเริ่ม LINE**

## 4. Workstream A — Intelligent Work Capture
> D-044 (อนุมัติ 2026-12-07) เปลี่ยน C-1…C-4 เป็น **แท็บ "ให้ AI อ่าน" ใน Task Hub + ต่อยอด Meeting Agent** (ไม่สร้าง `intake/` ใน `gem-edge`) — ตารางจับคู่กับรายการเดิมใน Roadmap §2.4

| Roadmap | ที่ทำจริง | CC | DP | TS | หมายเหตุ |
|---|---|:-:|:-:|:-:|---|
| C-1 Intake | Meeting Agent: ข้อความ / เสียง / รูป / PDF / Word / Google Doc → Gemini → ร่าง (`MeetingInputs.js`, `MeetingAnalyze.js`) · Gemini `gemini-3.5-flash-lite` ผ่านโปรเจกต์ GEM AI ที่ผูกบิล (B-5 เฉพาะ Meeting Agent) | ◐ | ✅ | ◐ | ไม่มีอัดเสียงในเบราว์เซอร์ (ตัดออก D-058 — แนบไฟล์เสียงแทน) · ไม่มี Queue (ใช้ส่งงานเป็นชุดละ 15 แทน) · ความแม่นยำเสียงไทย/ลายมือ **ยังไม่ได้วัด** (P-1, P-8 รอ B-7) |
| C-2 หน้าเว็บ + Review | แท็บ "ให้ AI อ่าน" (`task-hub-capture.js`): การ์ดละ Project · สลับงานติดตาม/งานผลิตรายแถว · ผู้รับผิดชอบรายการ์ด/รายแถว (D-062) · QT/โควตา · ตรวจงานซ้ำ · ย้ายแถวไป Project ใหม่ · ส่งเป็นชุด 15 | ✅ | ✅ | ✅ | e2e 37 ผ่าน (ชุดนี้มี 7 test ของแท็บ AI) · จำแท็บล่าสุด (D-048) |
| C-3 Routing | งานติดตาม → Task Hub `createTask` ด้วย session คนกด (`MeetingFollowUp.js`) · งานผลิต → Production Tasks (Not started, ไม่มี Assignee → เข้าคิว "งานรอ assign") โดย Meeting Agent เขียน Notion โดยตรง · requestId ต่อแถว กันซ้ำ | ✅ | ✅ | ✅ | `meeting.test.js` 33 กรณี · COO ใช้จริง: สร้างงานติดตาม 65 รายการสำเร็จ (ใช้แล้วพบว่าเจ้าของเป็นคนกดทั้งหมด → แก้ด้วย D-062 และย้ายงานด้วยสคริปต์ครั้งเดียว) · **ยังไม่มีผลยืนยันจาก COO ว่าฝั่งงานผลิตขึ้นคิวรอ assign ของ Capacity Board จริง** (ผ่านเฉพาะ unit test) |
| C-4 Tests | `meeting.test.js` 33 + `auth.test.js` (Meeting Agent) 12 + e2e แท็บ AI | ◐ | — | ◐ | ยังไม่มี test **prompt injection** (acceptance ข้อ 5) และยังไม่มีชุดทดสอบเอกสารจริงบน staging |
| L-1…L-3 LINE | — | ⬜ | ⬜ | ⬜ | B-4 (LINE OA) อนุมัติแล้ว 2026-12-13 — **ขาดเฉพาะโค้ด L-1…L-3 ฝั่ง Claude** · A-1 (`actAs` delegate key) อยู่ใน dist ที่ paste แล้วแต่ไม่มีใครเรียกใช้ · test 8 กรณีผ่าน |

- **Pilot:** ใช้คู่ขนานกับวิธีเดิม 2 สัปดาห์ แล้วซ่อนเมนู Meeting Agent เดิม (D-058) — เริ่มนับ ≈ 2026-12-08 → ครบ ≈ **2026-12-22** (ประมาณการ — COO ยืนยันวันเริ่มจริง)
- **Production Ready ของ Workstream A: ⬜** — ยังไม่ครบ pilot · ไม่มีผลวัดความแม่นยำ AI · ไม่มี SOP/ร่างถาวร · ไม่มี test injection

## 5. Workstream B — Cloudflare Web Push (W-1 ถึง W-5)
> ขอบเขตที่อนุมัติ (D-060/D-061): แจ้งทันทีเมื่อคนอื่นมอบหมายงานให้เรา + สรุปเช้า 08:30 จันทร์–ศุกร์ · เงียบ 20:00–08:00 และเสาร์–อาทิตย์ · แสดงชื่องานในแจ้งเตือนแต่ไม่เก็บชื่องานใน D1

| งาน | CC | DP | TS | PR | หลักฐาน / ช่องว่าง |
|---|:-:|:-:|:-:|:-:|---|
| **W-1** `sw.js` + manifest + icons + คู่มือ iOS | ✅ | ✅ | ✅ | ◐ | Service Worker ไม่มี fetch handler (D-025) — test ผ่าน · คู่มือ "เพิ่มลงหน้าจอโฮม" ขึ้นเมื่อเปิดจาก Safari ที่ยังไม่ติดตั้ง — test ผ่าน · เผยแพร่ใน `site-files.txt` แล้ว · PR ◐: ยังไม่ได้ทดสอบ **Android** และ **Safari macOS** |
| **W-2** หน้าเปิด/ทดสอบ/รายการอุปกรณ์/เพิกถอน | ✅ | ✅ | ✅ | ◐ | ปุ่ม 🔔 ใน Hub: ปุ่มหมุนขณะทำงาน, รายการอุปกรณ์, ส่งทดสอบ, ปิด/เปิดรายคน · browser test ผ่าน · COO ใช้จริงบน iPhone (Home Screen) และ Mac Chrome |
| **W-3** GAS `notifyFeed`, `dueDigest`, watchdog | ✅ | ✅ | ◐ | ◐ | Task Hub re-paste + `setupEdgeNotify` แล้ว (2026-12-09) · `service.test.js` ครอบ `notifyFeed` (ข้ามงานปิด, จำกัดย้อนหลัง 24 ชม., บันทึกเวลา poll) · **watchdog "ไม่ถูกดึงเกิน 15 นาที" (`EDGE_LAST_POLL`) เขียนแล้วแต่ยังไม่มี test ของเส้นทางแจ้งเตือน** · ตัวกรองผู้รับ: ต้อง Active + ติ๊ก `taskhub` |
| **W-4** ส่ง VAPID, poll 2 นาที, cursor/lease/dedupe/retry/expire | ✅ | ✅ | ◐ | ⬜ | ดูตารางหลักฐานจริงด้านล่าง |
| **W-5** deep link + ตรวจสิทธิ์ซ้ำ + logout/สลับบัญชี/Inactive | ◐ | ✅ | ◐ | ⬜ | คลิกแจ้งเตือน → เปิดงานนั้น (`sw.js`) · ตรวจ permission ตอนเปิดหน้า · **logout คงอุปกรณ์ไว้ (D-078) — test ผ่าน** · คน Inactive: ถูกกรองไม่ให้ส่ง (ที่ GAS) แต่**ไม่ลบอุปกรณ์ที่ค้างใน D1** · ยังไม่เคยกดแจ้งเตือน "จริง" เพื่อดู deep link |

### หลักฐานจริงจาก D1 production (ตรวจ 2026-12-15 — ตัวเลขรวม ไม่ระบุชื่อคน)
| รายการ | ผล |
|---|---|
| Cron ฟีด (ทุก 2 นาที) | ทำงานต่อเนื่องตั้งแต่ 2026-12-09 23:14 → 2026-12-15 09:12 · **3,900 รอบ สำเร็จ 3,895 · ล้มเหลว 5 รอบ** (11 ธ.ค. 2 รอบ, 12 ธ.ค. 3 รอบ — "Task Hub ตอบกลับไม่ถูกต้อง") **กลับมาเองทุกครั้ง** · วันที่ 14–15 ธ.ค. ไม่มีรอบล้มเหลว |
| ส่งทดสอบ (ปุ่ม 🔔) | ✅ ถึงเครื่องจริง — Mac Chrome + iPhone (2026-12-09, 12-11) + Windows Chrome (2026-12-11) · Mac: ส่งถึงแต่ macOS ไม่แสดง (ตั้งค่าเครื่อง — ยังไม่ยืนยันว่าแก้แล้ว) |
| **สรุปเช้า** | ✅ **พิสูจน์แล้ว (2 วันติด)** — 14 ธ.ค. 08:30 รัน: 3 คนมีงานเข้าเงื่อนไข, ส่งถึงเครื่อง 3 ครั้ง (1 คนไม่มีเครื่อง → 0, อีกคน 2 เครื่อง) · 15 ธ.ค. 08:30 รัน: 3 คน, ส่งถึงเครื่อง 2 ครั้ง · ทุกครั้ง HTTP 201, 0 ล้มเหลว · (เหตุการณ์สรุปเช้าของคนที่ไม่มีเครื่องบันทึกเป็น "sent" โดยออกแบบ) |
| แจ้ง "ถูกมอบหมายงาน" | ⬜ **ยังไม่เคยถึงเครื่องคนจริง** — เหตุการณ์ล่าสุด 14 ธ.ค. 18:20: assigned 4 + assigned_bulk 1 (**D-064 รวมกลุ่มทำงานจริงบน production ✅**) แต่ผู้รับคนเดียวกันไม่มีเครื่องลงทะเบียน → **0 deliveries** · เส้นทางส่งจริงของ bulk ยังไม่ได้ทดสอบ · ตลอดกาล: 76 events (assigned 69, bulk 1, digest 6, test 0 ใน events) |
| อุปกรณ์ที่ลงทะเบียน | **ตอนนี้เหลือ 2 เครื่อง** (Mac Chrome, Windows Chrome — ใช้งานล่าสุด 15 ธ.ค. 08:31) · **iPhone ของ COO หายไประหว่าง 14→15 ธ.ค.** (14 ธ.ค. คนเดียวกันได้ 2 deliveries, 15 ธ.ค. ได้ 1) · สาเหตุยังไม่ทราบ (logout / เพิกถอน / subscription หมดอายุ — ไม่มีตารางบันทึกการลบ) → **COO เปิด 🔔 บน iPhone ใหม่** |
| Deep link จากการกดแจ้งเตือนจริง | ⬜ ยังไม่ได้ยืนยัน |
| Retry / หมดอายุ / 410 | ทดสอบใน unit test เท่านั้น (ยังไม่เกิดขึ้นจริง) |

### ช่องว่างที่พบ (ยังไม่แก้ — รอตัดสินใจ)
1. ~~มอบหมายหลายงานพร้อมกัน = แจ้งทีละงาน~~ — **แก้แล้ว (D-064) Deployed** · production สร้าง event แบบรวมกลุ่มจริงเมื่อ 14 ธ.ค. · ยังไม่เห็นการส่งถึงเครื่อง (ผู้รับไม่มีเครื่อง)
2. เหตุการณ์ที่ผู้รับยังไม่มีอุปกรณ์ถูกจดว่า "ส่งแล้ว" และไม่ถูกแจ้งย้อนหลังเมื่อลงทะเบียนภายหลัง (ตั้งใจให้เป็นแบบนี้ — ไม่ใช่บั๊ก แต่ผู้ใช้ควรรู้)
3. อุปกรณ์ของสมาชิก Inactive ค้างใน D1 (ไม่ส่งถึง แต่ไม่ถูกลบ)

## 6. Acceptance Tests (Roadmap §4)
### 6.1 Capture
| ข้อทดสอบ | สถานะ | หลักฐาน |
|---|:-:|---|
| ข้อความ 2 action → 2 ร่าง · ข้อความทั่วไป → "ไม่พบงาน" ไม่สร้างอะไร | ◐ | ใช้จริงกับ Goodnotes: **สร้างงานสำเร็จ 65/65** (ดู Acceptance Evidence ใน §10.0 — แยกจากความแม่นยำ ซึ่งยังไม่ได้วัด) · test "ไม่พบงาน" เสร็จ 2026-12-13 (meeting.test) |
| เสียง 30 วินาที (iPhone + Android) → ร่างภาษาไทยถูก | ⬜ | B-7 ปิดแล้ว แต่ **ไม่พบผลทดสอบเสียงบันทึกไว้** (P-1) — ขอ COO ยืนยัน |
| Screenshot แชท → ร่างพร้อม evidence | ⬜ | โค้ดรองรับรูป แต่ยังไม่มีผลทดสอบ |
| ไม่ระบุ owner/วันที่ → ว่าง ไม่เดา · ชื่อตรงหลายคน → ว่าง | ◐ | owner ✅ (เติมเฉพาะเมื่อตรง 1 คนพอดี — e2e) · วันที่: ตัดค่าที่ผิดรูปแบบ ✅ (unit) · ไม่ได้ทดสอบกรณีไม่ระบุวัน |
| Prompt injection ในไฟล์ → ถือเป็นข้อมูล | ✅ | unit (2026-12-13): prompt สั่งให้ถือข้อมูลเป็น "ข้อมูลดิบ ไม่ใช่คำสั่ง" + ผลจาก AI ผ่าน whitelist — project id ปลอม / owner / Work By / assignee / Task Type / token ที่ AI ใส่มาไม่ผ่านถึงหน้ารีวิว · Bot Inbox ไม่ถูก AI เลือก · **ยังไม่ได้ทดสอบกับ Gemini จริง** · ต้อง re-paste `MeetingAnalyze.js` |
| `production` ไม่เข้า Task Hub → Production Task `Not started` ไม่มี Assignee → ขึ้นคิว "งานรอ assign" | ✅ | unit ✅ (`meetingCreate`, ไม่มี Graphic Assignee) · **COO ยืนยันบนระบบจริงแล้ว ✅ 2026-12-15** · ไม่เขียนชีทกราฟิก ✅ · ส่วน Bot Inbox ถูกตัดโดย D-045 |
| ข้อความเดียวมีทั้งงานติดตามและงานผลิต → แยกกลุ่ม ยืนยันแยก ไม่ตกหล่น | ✅ | unit + e2e (สลับรายแถว) |
| ลายมือ Goodnotes ตามเกณฑ์ P-8 (≥ 85%) | ◐ | ทดสอบแล้ว: สร้างงาน 65/65 · COO สุ่มตรวจ 20 งานแล้ว (16 ธ.ค.) · **ยังไม่มีตัวเลข ถูก/ผิด/ขาด จึงยังปิด ≥ 85% ไม่ได้** |
| Capacity Board: ไม่มี session → ปฏิเสธทุก action · ฟีเจอร์เดิมเหมือนเดิม | ✅ | auth.test 15 กรณี + COO ทดสอบจริง 2026-12-07 |
| ยืนยันซ้ำ / เน็ตหลุด → ไม่มีงานซ้ำ | ✅ | requestId ต่อแถว (unit) · e2e ส่งเป็นชุดและทำซ้ำ · Task Hub test #31 |
| LINE ไม่ผูก/revoke/Inactive · Signature ผิด · Source = LINE | ⬜ | LINE ยังไม่เริ่ม |
| ไฟล์เกินขนาด/ชนิดผิด → ปฏิเสธก่อนส่ง AI | ◐ | จำแนกชนิดไฟล์ + กำหนดเพดานขนาดในโค้ด ✅ (unit จำแนกชนิด) · ไม่มี test เพดานขนาด |
| ไม่มีไฟล์/transcript เก็บถาวร (D1, logs) | ◐ | `gem-edge`/D1 ไม่เก็บอะไร ✅ · แต่ D-051 ให้แนบ**ลิงก์โฟลเดอร์ transcript ใน Drive** ไว้ในงาน — ตั้งใจ ไม่ขัดกับ D-051 |
| ข้อความแจ้งผลตรงกับผลจริงของ server ทุกรายการ | ✅ | e2e (`applyCreateResult`) |
| PDF ตาม 09 §10 | ⬜ | B-7 ปิดแล้ว แต่ **ไม่พบผลทดสอบ PDF-1…5 บันทึกไว้** — ขอ COO ยืนยัน |
| ปุ่มทุกปุ่มมี busy state + toast | ✅ | e2e + ภาพหน้าจอ (รอบ D-062/D-063) |

### 6.2 Web Push MVP
| ข้อทดสอบ | สถานะ | หลักฐาน |
|---|:-:|---|
| Chrome desktop | ◐ | Mac + Windows: ส่งถึงเครื่อง (HTTP 201) · Mac macOS ไม่แสดง (ตั้งค่าเครื่อง) |
| Safari macOS | ⬜ | ยังไม่ทดสอบ |
| iPhone Home Screen | ✅ | COO รับ "ส่งทดสอบ" ได้ · ระบบบันทึก 201 · (iOS ต้องติดตั้งลงหน้าจอโฮมก่อนจึงสมัครรับแจ้งเตือนได้) |
| Android | ⬜ | ยังไม่มีเครื่องทดสอบ (ต้องมีผู้ทดสอบ ≥ 1 ตาม Roadmap §5) |
| ปิดแท็บ/ล็อกจอแล้วยังได้รับ (P-5) | ◐ | iPhone Home Screen รับได้ แต่ยังไม่ได้บันทึกผลแบบปิดแอป/ล็อกจอ |
| หลายอุปกรณ์ได้ครบ | ✅ | ส่งทดสอบถึง Mac + iPhone ของคนเดียวกันพร้อมกัน (D1: 2 deliveries) |
| Logout ไม่ถอนเครื่อง (D-078) · login คนใหม่บนเครื่องเดิม → เครื่องย้ายเป็นของคนนั้น · เพิกถอนเองได้ | ✅ | browser test: logout คงอุปกรณ์ · มีปุ่ม "เลิกรับบนเครื่องนี้" |
| Permission denied → UI บอกวิธีแก้ | ◐ | มีโค้ด (ปุ่มปิด + ข้อความ) · ไม่มี test เฉพาะกรณีนี้ |
| Subscription หมดอายุถูกล้าง (404/410) · event ซ้ำส่งครั้งเดียว · cron ซ้อนไม่ส่งซ้ำ | ✅ | unit (test 7, 8, 11) — ยังไม่เกิดจริง |
| ผู้รับ Inactive → ไม่ส่ง | ✅ | service.test: `notifyFeed` / `dueDigest` ไม่ให้เหตุการณ์/สรุปแก่สมาชิก Inactive · gem-edge: session ที่ถูกเพิกถอนถูกปฏิเสธเมื่อแคช 5 นาทีหมด (edge.test) |
| Worker หยุดนาน → event > 24 ชม. ไม่เด้ง | ✅ | GAS จำกัดย้อนหลัง 24 ชม. (test) + Worker ทิ้งงานเก่ากว่า 2 ชม. |
| Deep link + ตรวจสิทธิ์ | ◐ | โค้ดเปิดงานตามลิงก์ · สิทธิ์ตรวจโดย Task Hub ตอนเปิด · ยังไม่เคยกดจากแจ้งเตือนจริง |
| Lock screen ไม่มีชื่อลูกค้า/subject | — | **ถูกแทนด้วย D-061** (แสดงชื่องาน; ปิดได้ที่ตั้งค่า iPhone) |
| Worker ล่ม → สร้างงานยังสำเร็จ | ✅ | โดยโครงสร้าง (Worker ดึง ไม่ได้ถูก Task Hub เรียก) |
| Watchdog แจ้งเมื่อไม่ถูก poll > 15 นาที | ✅ | service.test: ส่งอีเมลเตือนหนึ่งครั้ง และหายเมื่อ poll ใหม่ · ยังไม่เคยเกิดจริง · **แก้แล้ว 2026-12-13:** อีเมลเตือนแยกหัวข้อตามปัญหา (`Task Hub health: <ปัญหา>`) → ปัญหาที่สองในวันเดียวกันไม่ถูกกลืน · test เพิ่ม · **ต้อง re-paste Task Hub API** |
| Module เดิมของ Hub ทำงานเหมือนเดิม | ✅ | `hub.browser.js` 15/15 · e2e Task Hub 37/37 |

### 6.3 ผลรัน test ล่าสุด (รอบ PR #144, 2026-12-14/15)
`GEM_Task_Hub_API/test/run-all.sh` — ทุกชุดผ่าน 0 ล้มเหลว (รวม `TEST_BUNDLE=1`) · service 75 · rules 24 · e2e browser 40/40 · Meeting Agent ผ่านทุกไฟล์ (รวมเคส D-070) · `hub.browser.js` 16/16 · `check-site-files` 24 ไฟล์ OK · (gem-edge / Capacity Board ไม่มีการแก้ในรอบนี้ — ผลล่าสุดคือ gem-edge 14/14, Capacity Board auth 15/15)

## 7. Approved Decisions ล่าสุด (รายละเอียดเต็มใน [Decision Log](GEM_OS_DECISION_LOG.md))
| ID | สรุป | วันที่ |
|---|---|---|
| D-070 | **งานรอลูกค้า** — ติ๊ก `Waiting On Client` · หยุดนับเลยกำหนด/ติดตาม · ธง รอลูกค้า/ไล่/ช้า/ยกระดับ/นิ่ง · ลูกค้าเห็น "สิ่งที่ต้องการจากคุณ" · AI เสนอ คนติ๊กยืนยัน (เฟส 1 + 2 สร้างแล้ว) | 2026-12-14 |
| D-069 / D-032 | Permission Matrix + Access Level (ระงับทันที, deny-by-default) | 2026-12-13 |
| D-068 | Company-Level SOP / Pitching (Accepted — design) | 2026-12-13 |
| D-067 | ร่างถาวร (Persistent Draft) 30 วัน เห็นเฉพาะเจ้าของ | 2026-12-13 |
| D-064 | มอบหมายเกิน 3 งานต่อคนต่อรอบ → push เดียว | 2026-12-13 |
| D-063 | หน้าต่างงาน: ปุ่มสถานะใหญ่บนสุด · "อัปเดตงาน" ตั้ง In Progress อัตโนมัติ · "รอติดตาม" มีปุ่มลัดวัน · มอบหมาย/แบรนด์/วัน/รายละเอียดพับไว้ | 2026-12-10 |
| D-062 | เลือกผู้รับผิดชอบในแท็บ "ให้ AI อ่าน" (รายการ์ด/รายแถว) + ส่งงานเป็นชุดละ 15 | 2026-12-10 |
| D-061 | แจ้งเตือนแสดงชื่องาน (ไม่เก็บชื่องานใน D1) | 2026-12-09 |
| D-060 | Web Push ชุดแรก: แจ้งเมื่อถูกมอบหมาย + สรุปเช้า 08:30 จันทร์–ศุกร์ | 2026-12-09 |
| D-059 | Deploy `gem-edge` ผ่าน GitHub Actions (token จำกัดสิทธิ์ใน Actions Secrets เฉพาะ deploy) | 2026-12-08 |
| D-058 | ตัดการอัดเสียงในเบราว์เซอร์ — แนบไฟล์เสียงแทน | 2026-12-08 |
| D-057 / D-056 / D-055 | โควตาตามสูตร Scope Baseline จริง · ตรวจซ้ำ + QT ในแท็บ · อนุมัติ mockup v2 | 2026-12-08 |
| D-054 | ลำดับ CR-1: แท็บใน Task Hub ก่อน แล้วใส่ตรวจซ้ำ + QT/โควตา | 2026-12-08 |

> D-065 (ถอด log เปิดหน้า Hub) / D-066 (หน้า login ค้างนาน) — Accepted 2026-12-13 · รายละเอียดใน Decision Log

**หมายเหตุ:** การแก้ cron เป็น `MON-FRI` (PR #133) ไม่ใช่การตัดสินใจใหม่ — เป็นการทำให้โค้ดตรงกับ D-060 จึงไม่มี D-xxx ใหม่

**ยังรอ COO (Proposed / ค้าง):**
0b. **Repo เป็น Public** — ชั้น 1 ✅ (Pages deploy เฉพาะ `site-files.txt`) · ชั้น 2 = เปลี่ยนเป็น Private + GitHub Pro/Team — COO กำลังพิจารณา
1. **D-035** — Queues (ฟรี) สำหรับงานยาว; Workers Paid เฉพาะเมื่อ CPU เกิน → แนะนำอนุมัติ (ยังไม่จำเป็นจนกว่าจะทำ LINE)
2. ~~D-032 + Permission Matrix (B-6)~~ — ✅ อนุมัติ 2026-12-13 (D-032 + D-069)
3. **D-023** — ยืนยันหลัก "rules ที่ต้นทาง, delivery ที่ engine"
4. Personal Brain คืออะไร + GEM Brain เก็บที่ไหน (Backlog F-01 — ไม่อยู่ใน MVP)

## 8. QT Intelligence และ Workflow Templates (D-045 … D-050, D-053, D-055 … D-057)
| Requirement | CC | DP | TS | สถานะจริง |
|---|:-:|:-:|:-:|---|
| AI จับคู่ QT ที่ใช้อยู่ของแบรนด์ให้เองในหน้าตรวจ (D-053) · อ่าน Scope Baseline อย่างเดียว ไม่แก้ (D-046) | ✅ | ✅ | ✅ | ใช้งานจริง 2026-12-08 (PR #122–#123) · e2e "QT quota per card" ผ่าน |
| โควตาตามสูตร Scope Baseline (เหลือ N → M, เกิน = ป้ายแดงไม่บล็อก, Deliverable นับจาก Task Count) (D-050/D-057) | ✅ | ✅ | ✅ | เหมือนข้างบน · ไม่นับงานติดตาม · "ไม่ผูก QT" = ไม่นับโควตา (D-055) |
| สร้าง Project ใหม่จากแท็บ (ชื่อ, PM Owner, Service Type, Scope Item) (D-045) | ✅ | ✅ | ✅ | `newProjectHTML` + e2e "move a row to a new Project" |
| ตรวจงานซ้ำ: งานติดตามคล้ายงานเปิดใน Task Hub → เพิ่มเป็นโน้ตในงานเดิม (D-056) | ✅ | ✅ | ✅ | `similarTasks` + e2e |
| **ข้อมูลไม่ครบ → คงเป็นร่าง เห็นในรายการ "ร่างที่ยังไม่ยืนยัน"** (D-045 → D-067) | ✅ Code Complete | ✅ test (GAS 6 + e2e 2) | ✅ Deployed 2026-12-13 (merge #137, COO re-paste แล้ว) | `Drafts.js` 4 actions · 30 วัน · เห็นเฉพาะเจ้าของ · ไม่เก็บไฟล์/transcript · banner + รายการ + เปิดต่อ (แถวที่สร้างแล้วล็อก ไม่สร้างซ้ำ) · autosave · ทิ้งต้องยืนยัน · **เตือนบนบอร์ดเมื่อเหลือ ≤ 7 วัน (นับจำนวน ไม่โชว์ชื่อ)** · **Production Ready รอ COO ลองจริง** (ยังไม่ได้ทดสอบบนมือถือ/เครื่องจริง) |
| **SOP แนะนำขั้นตอน** — AI อ่าน Recipe ของ SOP (Lead → Pitching SOP · ปกติ → Service Type SOP) แล้วเสนองานบนหน้ารีวิว ไม่ติ๊กไว้ล่วงหน้า (D-047/D-049/D-068/D-076/D-077) | ✅ | ✅ | ✅ | **COO ยืนยันใช้งานได้ 2026-12-20** · Meeting Agent `SopSuggest.js`/`SopIntelligence.js` + หน้าเว็บ · test: sopsuggest 9 · e2e Lead/SOP · Recipe ครบ: Pitching (PIT-01…12), Event (EVT-01…09), Influencer & KOL (KOL-01…07), E-Commerce/Marketplace (ECM-01…07) · SOP อื่นอีก 8 ตัวยังไม่มี Recipe (แสดงบรรทัดจาง ไม่มีปุ่ม) |
| Workflow Template เต็มรูป — template ต่อ Service Type, dependency, ตั้ง Due อัตโนมัติ (F-40) | ⬜ | — | — | **อยู่ Backlog ตามที่อนุมัติ** — เริ่มได้หลัง D-047 ใช้จริง + SOP เป็น Active |
| นำ QT จาก FlowAccount เข้า Scope Baseline อัตโนมัติ (F-41) · Client Onboarding SOP (F-42) · Relation Scope Item ใน Tasks DB (F-43) | ⬜ | — | — | Backlog — ไม่อยู่ใน MVP |
- **สรุป:** ฝั่ง QT/โควตา **Code Complete + Deployed + Tested** แล้ว (Production Ready รอจบ pilot) · ฝั่ง SOP แนะนำขั้นตอน **เสร็จแล้ว 2026-12-20** (ดูแถวบน) · Workflow Template เต็มรูป (F-40) ยังอยู่ Backlog (เดิม: D-047/D-049 + D-068 อนุมัติแล้ว · SOP ที่ไม่มี Recipe ใช้ Core Steps + Critical Points ได้ — ไม่ต้องรอแก้ SOP ครบ ดู [10](10_SOP_INTELLIGENCE_REVIEW.md) §5.1) · **ร่างที่ค้าง (D-067) Deployed แล้ว**

## 9. Blockers & Dependencies
| # | Blocker | เจ้าของ | Block อะไร | สถานะ |
|---|---|---|---|---|
| B-1 | Task Hub acceptance 6 ข้อ | — | — | ✅ ปิด 2026-12-08 |
| B-2 | Capacity Board ต้อง login | — | — | ✅ ปิด 2026-12-07 |
| B-3 | Cloudflare account บริษัท + 2FA + deploy token | COO | deploy | ✅ ใช้งานได้ (deploy สำเร็จ) · **เหลือ: admin สำรอง** |
| B-4 | LINE OA ใหม่ + Messaging API channel | COO | L-1…L-3 | ✅ อนุมัติ 2026-12-13 (D-032 + D-069) |
| B-5 | Gemini key ผูกบิล + budget alert | COO | C-1 | ◐ Meeting Agent ✅ (โปรเจกต์ GEM AI, ตั้งงบเตือนแล้ว 2026-12-10) · Capacity Board / Content Planner / Graphic Brief / Social Assistant พักไว้ตามที่ COO สั่ง |
| B-6 | อนุมัติ Permission Matrix ([08 §3](08_ACCESS_MANAGEMENT.md)) | COO | Access Management (U-1…U-5), offboarding เต็มรูป | ✅ อนุมัติ 2026-12-13 (D-032 + D-069) |
| B-7 | PDF ตัวอย่าง 10 ไฟล์ + ลายมือ Goodnotes 5–10 หน้า | PM / COO | P-1, P-8, PDF-1…5 | ✅ ปิด 2026-12-16 |
| B-8 | VAPID key pair | — | W-4 | ✅ ปิด — CI สร้างเข้า Cloudflare Secrets เอง |
| B-9 | ผู้ทดสอบ Web Push: iPhone ≥ 2, **Android ≥ 1**, Safari macOS | COO | acceptance ของ W-1/W-2/W-4 | ⬜ มี iPhone 1 + Mac + Windows แล้ว |
| — | COO เทส Meeting Agent 6 ข้อ | COO | ปิด SEC-4 อย่างเป็นทางการ | ⬜ เปิดอยู่ — ไม่พบหลักฐานปิดในแชท/เอกสาร ขอ COO ยืนยัน |
| — | ~~COO ลอง Persistent Draft + ยืนยันคิว "งานรอ assign"~~ | COO | Core Capture Gate | ✅ ปิด 2026-12-16 (Gate ผ่าน → SOP Intelligence เสร็จแล้ว) |


### 10.0 ปิด Phase 1 — Capture Closeout (ณ 2026-12-15)
**Freeze Scope:** ไม่เพิ่ม Phase · ไม่ขยาย Scope · รักษา Master Roadmap เดิม · ไม่เริ่ม Production Hub Redesign จนกว่า Phase 1 ผ่าน Acceptance Gates · North Star: Zero Invisible Work

#### คำตัดสิน 8 ข้อ
| # | หัวข้อ | ผล ณ 2026-12-15 | หลักฐาน |
|---|---|:-:|---|
| 1 | Morning Digest + Assigned Push (14–15 ธ.ค.) | สรุปเช้า ✅ · Assigned ⬜ | สรุปเช้าถึงเครื่องจริง 2 วันติด (HTTP 201, 0 ล้มเหลว) · Assigned: ผู้รับไม่มีเครื่อง → 0 deliveries · พบ iPhone หายจาก D1 · รายละเอียด §5 |
| 2 | Goodnotes 65 งาน (Acceptance Evidence) | **สร้างงาน ✅ · ความแม่นยำ ⬜ ยังไม่วัด** | ดูตารางด้านล่าง |
| 3 | Persistent Draft | Deployed ✅ · **UAT ✅ COO ผ่าน 2026-12-16** | merge PR #137 + Task Hub API re-paste หลายรอบ (COO ยืนยัน "paste แล้ว" 2026-12-14 ซึ่งรวมแถบเตือน 7 วัน) · COO ลองแล้วผ่านทุกขั้น ยกเว้นข้อความเตือนตอนกดปิด (ยังบอกว่างานจะหาย ทั้งที่บันทึกเป็นร่างแล้ว) → แก้แล้วบน branch (รอ merge) |
| 4 | Production Routing | Unit ✅ · **COO ยืนยันระบบจริง ✅ (2026-12-15)** | `meetingCreate` ไม่ตั้ง Graphic Assignee, สถานะ Not started (unit) · COO ยืนยันว่าขึ้นคิว "งานรอ assign" จริง 2026-12-15 |
| 5 | Access Management + D-070 deployment | Access backend ✅ Deployed · หน้า user-admin ⬜ · D-070 เฟส 1 ✅ Deployed · **เฟส 2 ✅ Deployed (COO paste Meeting Agent แล้ว 2026-12-15) · ✅ COO ทดสอบงานที่ลูกค้าเป็นผู้ทำแล้ว 2026-12-15** | Access: D-032/D-069 อนุมัติ, PR #138 + Task Hub API re-paste แล้ว · D-070 เฟส 1: PR #141 + paste แล้ว 2026-12-14 · เฟส 2: PR #142 — `MeetingAnalyze.js` + `MeetingFollowUp.js` paste แล้ว 2026-12-15 · หน้าเว็บ (Add to Home Screen #143, ปุ่มบันทึกเดียว #144) Deployed ผ่าน Pages แต่ยังไม่ทดสอบบนมือถือจริง |
| 6 | **Core Capture Gate → เริ่ม SOP Intelligence ได้หรือยัง** | **ได้แล้ว ✅ (2026-12-16)** | Gate = (ก) Persistent Draft ปิด [Deployed ✅ + COO UAT ✅] และ (ข) Intelligent Capture acceptance [ยืนยันคิว "งานรอ assign" ✅] · LINE / staging / Permission Matrix / Web Push 4 แพลตฟอร์ม / B-7 ไม่ใช่เงื่อนไข |
| 7 | LINE OA readiness | **ยังไม่พร้อม** | B-4 อนุมัติแล้ว (D-032 + D-069) แต่ยังไม่มีโค้ด L-1…L-3 · ต้อง: route `line/` ใน `gem-edge`, re-paste Task Hub สำหรับ `edge-line`, ตัดสิน staging/rate limit (ข้อ 6 ใน §10), D-035 Queues · ไม่ใช่ Gate ของ SOP |
| 8 | ข้อความ/ตารางเก่าที่ขัด Decision Log | ✅ แก้แล้วในไฟล์นี้ | วันที่หัวไฟล์, สรุปสรุปเช้า/assigned, รายการ re-paste, §7 เพิ่ม D-064…D-070, §6.3, ข้อ 14, ข้อความ re-paste ของร่างถาวร |

#### Acceptance Evidence — Goodnotes 65 งาน (ตัวเลขรวมจาก Notion Task Hub, ไม่คัดลอกชื่องาน/ชื่อคน)
| มิติ | ผล | หมายเหตุ |
|---|:-:|---|
| **A. สร้างงานสำเร็จ (Execution)** | ✅ **65/65** | สร้างเมื่อ 2026-12-10 13:37–13:43 · Request ID ไม่ซ้ำ 65 · หัวข้อไม่ซ้ำ 65 · ผู้สร้าง 1 คน · ผู้รับผิดชอบ 1 คน · Source Ref เดียว (ลิงก์โฟลเดอร์ต้นทาง) · Task Type ติดตามงาน 65 · Source = Hub 65 |
| สถานะหลังสร้าง | Open 63 · Inbox 2 | Inbox 2 งานไม่มี Due Date |
| ความครบของฟิลด์ | Brand 65/65 · Due Date 63/65 · **Project 25/65** · **Next Action 0/65** | 38 งานไม่ผูก Project · ไม่มี Next Action เลย (ฟิลด์ที่ AI ไม่ได้สร้าง) |
| สัญญาณหลังสร้าง | **ยังไม่มีการรับทราบ/อัปเดตความคืบหน้าเลย (0/65) ผ่านไป 5 วัน** | ผู้รับยังไม่มีอุปกรณ์แจ้งเตือนตอนมอบหมาย — เป็นหลักฐานสนับสนุนว่า assigned push ต้องพิสูจน์จริง |
| **B. ความแม่นยำของ AI (Accuracy)** | ⬜ **ยังไม่ได้วัด** | ไม่มี ground truth / ไม่มีการตรวจโดย COO · ข้อมูลยืนยันไม่ได้ว่าต้นทางเป็นลายมือ Goodnotes (ทราบจาก COO) · **P-8 (≥ 85% ใน 5–10 หน้า) ยัง ⬜ รอ B-7** |
| วิธีวัดที่เสนอ (ไม่เพิ่ม scope) | COO สุ่ม 20 งานจาก 65 เทียบหน้าต้นฉบับ → ติ๊กถูก/ผิด/ขาด | ใช้เป็นหลักฐาน P-8 ล่วงหน้าได้ · ผลรวมต้องแยกบันทึก "ถูก / ผิด / ขาดงาน / เกินงาน" |

*สรุป: ใช้ยืนยันว่า "ระบบสร้างงานได้จริงและไม่ซ้ำ" เท่านั้น — **ห้ามอ้างว่าเป็นหลักฐานความแม่นยำ** · ผลช่วงสร้างอีกชุด (14 ธ.ค.: 15 งาน, 4 งานมอบให้คนอื่น) เป็นข้อมูลประกอบ ไม่ใช่ acceptance*

#### แยกงาน: เสร็จแล้ว / Claude ทำต่อได้เอง / ต้องให้ COO ดำเนินการ
**✅ เสร็จแล้ว (Deployed หรือ Code Complete + Tested)**
- Persistent Draft (D-067) · Web Push: สรุปเช้า (พิสูจน์ 14–15 ธ.ค.) · D-064 รวมกลุ่ม · Inactive/watchdog/recovery tests
- Access Management backend (D-032/D-069) · D-070 เฟส 1 · Add to Home Screen ลูกค้า · ปุ่มบันทึกเดียวในหน้าต่างงาน
- Test: prompt injection, "ไม่พบงาน", ข้อความว่าง/ยาวเกิน, ไฟล์ Drive > 48 MB, body > 40 MB

**🤖 Claude ทำต่อได้เอง (ไม่เพิ่ม scope, ไม่ต้องรอ COO)**
1. Mock หน้า user-admin (คอลัมน์ Access Level + ปุ่มระงับทันที) → ส่งให้ COO ดูก่อนลงมือ
2. ตรวจ D1 ซ้ำเมื่อ COO เปิด 🔔 iPhone ใหม่ / มีการมอบงานให้คนที่มีเครื่อง ("เช็ก push")
3. เสนอ rate limit ทั่ว `/push/*` (ข้อ 6 ใน §10 — ต้อง COO ตัดสิน staging ก่อนลงมือ)
4. เตรียมแบบฟอร์มวัดความแม่นยำ 20 งาน (ข้อมูลสมมติ ไม่ใส่ข้อมูลจริงใน repo)
5. เริ่ม SOP Intelligence **เมื่อ Gate ผ่านเท่านั้น**

**👤 ต้องให้ COO ดำเนินการ**
1. ลอง Persistent Draft 4 ขั้น (AI อ่าน → ขึ้น "บันทึกร่างอัตโนมัติ" → ปิดแท็บเปิดใหม่ → เห็นแถบร่างค้าง → เปิดต่อ ไม่สร้างซ้ำ) → ปิดครึ่งแรกของ Gate
2. ยืนยันงานผลิตจากแท็บ AI ขึ้นคิว "งานรอ assign" ใน Capacity Board จริง → ปิดครึ่งหลังของ Gate
3. ~~Re-paste Meeting Agent~~ ✅ COO paste แล้ว 2026-12-15 · COO ทดสอบแล้ว ✅
4. เปิด 🔔 บน iPhone ใหม่ · มอบงาน 1 งานให้คนที่มีเครื่อง แล้วกดแจ้งเตือนเพื่อทดสอบ deep link
5. ~~สุ่ม 20 งานจาก 65 ตรวจความแม่นยำ~~ ✅ COO ตรวจแล้ว 2026-12-16 (COO ยืนยันว่าตรวจแล้ว ยังไม่ได้ส่งผลเป็นตัวเลข % — ถ้าต้องการปิด P-8 ≥ 85% ให้แจ้งจำนวนถูก/ผิด/ขาด)
6. เพิ่ม Notion select `Access Level` (ไม่บังคับ — เมื่อพร้อม) · ลบไฟล์ `MoveMeetingTasks` ใน Apps Script
7. ~~ผู้อนุมัติ Go/No-go ของ Pitching SOP~~ ✅ = **CEO (D-075)** · ~~แชร์ SOP Library ให้ Notion integration~~ ✅ COO แชร์แล้ว + `sopProbe` ยืนยันอ่านได้จริง 2026-12-16
8. ผู้ทดสอบ Android ≥ 1 + Safari macOS · ตัดสิน staging/rate limit ก่อน LINE · D-035 · D-023

**Persistent Draft — สิ่งที่ทำจริง (D-067, อนุมัติ 3 ข้อโดย COO 2026-12-13):**
- ที่เก็บ: แท็บ `Drafts` ใน Ops sheet (ไม่แตะ Notion) · เก็บเฉพาะชื่องาน/ฟิลด์ที่ AI สกัด ไม่เก็บไฟล์/transcript · เพดาน 20 ร่างต่อคน, payload ≤ 24,000 ตัวอักษร
- สิทธิ์: ทุก action ตรวจ session และเจ้าของร่าง — คนอื่นรวม Admin/COO เห็นไม่ได้ (test ยืนยัน) · agent key เรียกไม่ได้
- กันสูญหาย: บันทึกอัตโนมัติหลัง AI อ่านเสร็จและทุกครั้งที่แก้ · เปิดต่อได้จากทุกเครื่อง · แถวที่สร้างแล้วล็อกและไม่ถูกส่งซ้ำ (e2e ยืนยัน)
- อายุ: 30 วันนับจากแก้ล่าสุด · **เตือนก่อนลบ:** ≤ 7 วัน → ข้อความบนบอร์ด Task Hub (นับจำนวนและวัน ไม่โชว์ชื่อร่าง) + ป้ายแดงในรายการร่าง · หมดอายุแล้วซ่อนทันที, job รายเดือนลบจริง · แตะ/บันทึกร่างใหม่ = เริ่มนับ 30 วันใหม่
- **ช่องว่างที่ยังเหลือ (ตั้งใจไม่ทำ — ต้องให้ COO ตัดสิน):** คนที่ไม่เปิด Task Hub เลยตลอด 7 วันสุดท้ายจะไม่เห็นคำเตือน · ทางปิดคือเพิ่มบรรทัดในสรุปเช้า (Web Push digest) ซึ่งขยาย scope D-060 → รอ COO
- Deploy: Task Hub API re-paste แล้ว 2026-12-13 และรอบหลัง (2026-12-14, รวมแถบเตือน 7 วัน) — ไม่มี re-paste ค้างสำหรับร่างถาวร

## 10. Next Implementation Tasks (เรียงตามลำดับ · ทุกข้ออ้างอิง ID เดิมใน Roadmap — ไม่เพิ่ม Phase)
| # | งาน | ผูกกับ | ใคร | ปิดอะไร |
|---|---|---|---|---|
| 1 | ~~จันทร์ 2026-12-14 08:30 — สรุปเช้ารอบแรก~~ — **✅ พิสูจน์แล้ว 14–15 ธ.ค.** (ส่งถึงเครื่องจริง HTTP 201, 0 ล้มเหลว) | W-4 | — | ✅ acceptance สรุปเช้า |
| 2 | ทดสอบ "แจ้งงานถูกมอบหมาย" จริง: COO ยืนยันทดสอบ push แล้ว (2026-12-20) แต่ **D1 ไม่มี event ถูกมอบหมายใดถึงเครื่องเลย** (0 deliveries ทั้ง 70 event ตั้งแต่ 10 ธ.ค.; ล่าสุด 14 ธ.ค.) และตอนนี้มีเครื่องลงทะเบียน **1 เครื่อง / 1 คน** → ส่งทดสอบ/สรุปเช้า ✅ · assigned จริง ⬜ ต้องมอบงาน 1 งานให้คนที่มีเครื่อง แล้วตรวจ D1 | W-4, W-5 | COO + Claude ตรวจ D1 | acceptance แจ้งงานถูกมอบหมาย |
| 3 | เชิญผู้ทดสอบ Android 1 คน + Safari macOS · ยืนยันว่า Mac Chrome แสดงแจ้งเตือน (ตั้งค่า macOS) | W-1/W-2, P-4, P-5 | COO | acceptance 4 แพลตฟอร์ม |
| 4 | ~~มอบหมายหลายงานพร้อมกัน → รวมเป็น push เดียว~~ — **D-064 Deployed 2026-12-13 (PR #134 merged, gem-edge deploy สำเร็จ)** | W-4 | COO พิมพ์ "merge" | D-064 |
| 5 | ~~ตัดสินใจ: D-045 รายการร่างถาวร~~ — **COO อนุมัติ 3 ข้อ → D-067 · Deployed 2026-12-13** (รอ COO ลองจริง) | CR-1 | COO | ✅ ปิดช่องว่าง D-045 (Production Ready รอทดสอบจริง) |
| 6 | **ตัดสินใจ: S-1** — ต้องการ staging Worker/D1 แยกก่อนทำ LINE หรือไม่ (ปัจจุบัน deploy ตรง production) และเพิ่ม rate limit ทั่ว `/push/*` | S-1 | COO | S-1 Code Complete |
| 7 | ~~เพิ่ม test: watchdog, Inactive, permission denied, prompt injection~~ — **เสร็จ 2026-12-13** (service.test 60 · edge.test 16 · meeting.test) · เพิ่ม recovery ของ gem-edge (Task Hub ล่ม → กลับมา ไม่หาย ไม่ซ้ำ) | W-3, C-4 | Claude | ✅ Tested |
| 8 | ปิด pilot CR-1 (≈ 2026-12-22): สรุปผลใช้จริง แล้วซ่อนเมนู Meeting Agent เดิม (D-058) | CR-1 | COO สั่ง → Claude | PR ของ Workstream A |
| 9 | COO เทส Meeting Agent 6 ข้อ (ปิด SEC-4) · ~~ยืนยันงานผลิตจากแท็บขึ้นคิว "งานรอ assign"~~ ✅ 2026-12-15 | SEC-4 | COO | ⬜ ไม่พบหลักฐานปิด SEC-4 — ขอ COO ยืนยันเมื่อเทสแล้ว |
| 10 | ~~SOP แนะนำขั้นตอน (D-047/D-049) + Company-Level SOP / Pitching (D-068)~~ — **✅ เสร็จครบ A, B, C + Recipe 3 SOP · COO ยืนยัน 2026-12-20** (D-076, D-077) · เหลือเฉพาะ SOP ที่เป็น Draft/Review จึงขึ้นบรรทัด "ยังเป็น Draft" | D-047/D-049/D-068 | — | ✅ |
| 11 | ~~ส่งตัวอย่าง PDF 10 ไฟล์ + ลายมือ Goodnotes~~ — **B-7 ปิด 2026-12-16** · ลายมือ Goodnotes ทดสอบแล้ว (สร้างงาน 65/65, COO ตรวจสุ่ม 20 งาน) · **เหลือ: COO แจ้งตัวเลข ถูก/ผิด/ขาด เพื่อปิด P-8 (≥ 85%)** · ไม่พบผลทดสอบเสียง (P-1) และ PDF (PDF-1…5) บันทึกไว้ → ขอ COO ยืนยัน | B-7 | COO | P-1, P-8, PDF-1…5 |
| 12 | เมื่อ COO พร้อม LINE: B-4 → L-1…L-3 (ต้องเพิ่ม `line/` ใน `gem-edge` + re-paste Task Hub สำหรับ `edge-line`) | L-1…L-3 | COO → Claude | Workstream A ส่วน LINE |
| 13 | งานเก็บกวาด: ลบไฟล์ `MoveMeetingTasks` ใน Apps Script (Task Hub API) · ตั้งงบเตือน/แยก key ของเครื่องมือที่เหลือเมื่อเริ่มใช้ AI มากขึ้น (B-5) | — | COO | — |
| 14 | Access Management MVP (U-1…U-5) — **backend ทำแล้ว** (Access Level derive จาก Role/Notion, Manager triage, ป้าย ownerInactive, adminSuspendMember, deny-by-default มี test) · เหลือ: หน้า user-admin (คอลัมน์ Access Level + ปุ่มระงับ) ต้อง mock ก่อน · Notion `Access Level` ไม่บังคับ (COO เพิ่มเองเมื่อพร้อม) · **Task Hub API re-paste แล้ว (2026-12-14) — ไม่ต้อง paste อีก** | B-6 ✅ | COO → Claude | Roadmap §2.6 |
| 15 | **ปิด Project ใน Notion (ยังไม่มีปุ่ม/กฎ — ตอนนี้ปิดได้เฉพาะ task)** — COO รับคำแนะนำ (ChatGPT, 2026-12-24) ให้ทำใน **Phase 3 ตอนเปิด PM Workspace** · ข้อเท็จจริง: ฐาน Projects มีช่อง `Status` (Not started · In Progress · Pending · Done · Archived) + `Billed` + `Price Confirmed` อยู่แล้ว → **ไม่ต้องแก้ schema** · แนวคิดตอนทำ: ปิด = Done, ห้ามปิดถ้ายังมีงานเปิดค้าง, Archived หลังวางบิล · ✅ ตัดสินแล้ว D-124, D-125 | Phase 3 (PM Workspace, D-088) | COO อนุมัติเมื่อถึงเฟส | — |

### 10.1 Phase 1 Final Closeout Audit (ณ 2026-12-20)
> เทียบกับ Master Roadmap ([Roadmap](GEM_OS_ROADMAP.md) §1–§4) และ Decision Log · **ไม่เปลี่ยน Roadmap / Acceptance Gates** · ไม่เริ่ม implementation ของ Phase 2 · ข้อสรุปเรื่อง Go/No-go เป็นข้อเสนอ รอ COO อนุมัติ

**ภาพรวม:** Phase 1 ส่วนที่เป็นโค้ดเสร็จและใช้งานจริงแล้วเกือบทั้งหมด · ที่ยังเปิดเป็น (ก) หลักฐานการทดสอบบนระบบจริง (ข) LINE ซึ่งเป็น deliverable เดิมของ Priority 2 แต่ยังไม่มีโค้ด (ค) หน้า user-admin ของ Access Management

#### 1) Acceptance ที่ผ่านแล้ว
| กลุ่ม | ผ่านแล้ว | หลักฐาน |
|---|---|---|
| Priority 1 Task Hub | acceptance 6 ข้อ · UX-01…05 · งานรอลูกค้า (D-070) · มุมมอง "งานของฉัน" (D-071) | COO ยืนยัน 2026-12-08 · merged · e2e/service/rules test |
| Step 0 · S-0 Capacity Board auth | login ทุก action · สิทธิ์รายหน้า · activity log | auth.test (Capacity) · COO ทดสอบจริง 2026-12-07 |
| Capture (Workstream A) | แท็บ "ให้ AI อ่าน" · Persistent Draft (D-067) UAT · งานผลิตขึ้นคิว "งานรอ assign" · งานที่ลูกค้าเป็นผู้ทำ · prompt injection · ไม่พบงาน · ส่งซ้ำไม่ซ้ำ · Goodnotes สร้างงาน 65/65 | COO UAT 2026-12-15/16 · unit + e2e · **Core Capture Gate ผ่าน 2026-12-16** |
| SOP Intelligence (D-047/D-049/D-068/D-076/D-077) | A (parser, prompt, ตัวตรวจ, ช่องติ๊ก Lead + งานจาก SOP) · B (แท็บ Lead Projects + Won → สร้าง Project) · C (ช่องติ๊กฟอร์มสร้าง Project) · Recipe 4 SOP (Pitching, Event, KOL, E-Commerce) | **COO ยืนยัน 2026-12-20** · PR #158, #159 · test ผ่าน |
| Web Push (Workstream B) | W-1…W-3 · ส่งทดสอบถึง iPhone + Mac + Windows · สรุปเช้าถึงเครื่องจริง (14–18 ธ.ค., HTTP 201, 0 ล้มเหลว) · D-064 รวมกลุ่ม · logout/Inactive/watchdog (unit) | D1 production ตรวจ 2026-12-15 และ 2026-12-20 |
| Access Management (backend) | Access Level, ระงับทันที, deny-by-default | D-032/D-069 · PR #138 · test |

#### 2) Blocker ที่ยังต้องปิด (เรียงตามผลต่อการปิด Phase 1)
| # | Blocker | อ้างอิง Roadmap/Decision | เป็น Gate? | ใครปิด |
|---|---|---|:-:|---|
| 1 | **แจ้ง "ถูกมอบหมายงาน" ยังไม่มีหลักฐานถึงเครื่องคนจริง** — D1: 70 event, 0 deliveries **เพราะ PM ยังไม่ได้เปิดใช้งาน/ลงทะเบียนเครื่อง (COO ยืนยัน 2026-12-20) ไม่ใช่ระบบส่งไม่ได้** · เครื่องลงทะเบียน 1 เครื่อง/1 คน · deep link ยังไม่เคยกดจากแจ้งเตือนจริง · พิสูจน์ได้โดยไม่ต้องรอ PM ทุกคน: ให้คนอื่นมอบ 1 งานให้เจ้าของเครื่องที่ลงทะเบียนแล้ว (D-060: แจ้งเฉพาะเมื่อ "คนอื่น" มอบให้เรา) | Roadmap §4 Web Push · W-4/W-5 · D-060 | ✅ ใช่ | COO มอบงาน + Claude ตรวจ D1 |
| 2 | **LINE (L-1…L-3) ยังไม่มีโค้ด** — B-4 อนุมัติแล้ว · "Web ก่อน แล้ว LINE" เป็นลำดับของ Priority 2 (D-039) · Roadmap §4 มี acceptance LINE 3 ข้อ (ไม่ผูก/revoke/Inactive · Signature ผิด · Source = LINE) | D-039 · D-032/D-069 · S-1 (route `line/`, staging/rate limit, D-035) | ✅ ใช่ (ถ้าไม่มี Change Request เลื่อน) | COO ตัดสิน → Claude ทำ ≈ 3 วัน |
| 3 | **ความแม่นยำลายมือ P-8 (≥ 85%)** — สร้างงาน 65/65 ✅ · COO สุ่มตรวจ 20 งานแล้วแต่ยังไม่มีตัวเลข ถูก/ผิด/ขาด · ไม่พบผลทดสอบเสียง (P-1) และ PDF (PDF-1…5) | Roadmap §3 POC · §4 Capture | ✅ ใช่ | COO แจ้งตัวเลข/ยืนยัน |
| 4 | **Web Push 4 แพลตฟอร์ม** — Android ⬜ · Safari macOS ⬜ · Mac Chrome แสดงแจ้งเตือนหรือยังไม่ยืนยัน | Roadmap §4–§5 (ต้องมีผู้ทดสอบ Android ≥ 1) · B-9 | ✅ ใช่ | COO หา tester |
| 5 | **หน้า user-admin (Access Management U-1…U-5)** — backend ✅ · หน้าเว็บรอ Mock | Roadmap §2.6 · D-069 | ◐ ส่งมอบ Phase 1 (≈ 2 วัน) | Claude ทำ Mock → COO อนุมัติ |
| 6 | **SEC-4: เทส Meeting Agent 6 ข้อ** — ไม่พบหลักฐานปิดในเอกสาร | SEC-4 | ◐ | COO ยืนยัน |
| 7 | **ปิด pilot CR-1 ≈ 2026-12-22** แล้วซ่อนเมนู Meeting Agent เดิม (D-058) | D-058 | ◐ | COO สั่ง |
| 8 | Production Ready ของ gem-edge: staging + rate limit ทั่ว `/push/*` (S-1 ◐) | S-1 · D-059 | ไม่ใช่ Gate ของ Web Push · **จำเป็นก่อนเริ่ม LINE** | COO ตัดสิน |

#### 3) งานที่ทำคู่ขนานกับ Phase 2 ได้
| ทำคู่ขนานได้ | หมายเหตุ |
|---|---|
| ทดสอบ Android / Safari macOS · SEC-4 · ตัวเลข P-8/P-1/PDF · ปิด pilot CR-1 | เป็นงานทดสอบ/ยืนยันของ COO ไม่ชนกับงานออกแบบ Phase 2 |
| หน้า user-admin (Mock → ทำ) | อยู่คนละโมดูลกับ Production Hub |
| LINE L-1…L-3 | คนละโค้ด (`gem-edge`/`line/`) · แต่ถ้ามี event ใหม่จาก Production Hub ต้องส่งผ่านช่องทางแจ้งเตือนเดียวกัน (Decision Log: ส่ง event อย่างเดียว) |
| Phase 2 Discovery · ตัดสิน Q-A1 · Mock Production Board | ไม่แตะ Notion schema/ระบบจริง |
| **ห้ามคู่ขนาน:** implementation ของ Production Hub (สร้าง DB `Production Allocation`, เปลี่ยน Capacity Board/ชีทกราฟิก) | รอ Gate ด้านล่าง |

#### 4) Go / No-go เริ่ม Production Hub (ข้อเสนอ — รอ COO อนุมัติ)
| ขั้น | ผล | เหตุผล |
|---|:-:|---|
| Discovery (06_GRAPHIC_PRODUCTION_REDESIGN) | **GO** | เสร็จแล้ว (ข้อเสนอ: Notion `Production Allocation` + Production Board ใน Hub) |
| ตัดสิน Q-A1 / D-008 (ระบบหลักของงานผลิต) | **GO** | Roadmap §1 กำหนด Gate ของ Phase 2 = Discovery + Data (Q-A1) · เป็นการตัดสินใจ ไม่ใช่โค้ด · เจ้าของ CEO+COO |
| Mock Production Board | **GO** | ไม่แตะระบบจริง |
| **Implementation** (สร้าง DB/หน้าจริง/ย้ายออกจากชีท) | **NO-GO จนกว่า COO อนุมัติ** | §10.0 ระบุว่าไม่เริ่ม Production Hub Redesign จนกว่า Phase 1 ผ่าน Acceptance Gates · ตอนนี้ยังค้าง blocker #1, #2, #3, #4 · **ข้อเสนอ:** เปลี่ยนเป็น GO เมื่อปิดข้อ 1 + 3 และมีคำตัดสินเรื่อง LINE (ทำเสร็จ หรืออนุมัติ Change Request เลื่อนอย่างเป็นทางการ) — ข้อ 4 และ 5–7 ทำคู่ขนานได้ |

**ความเสี่ยงที่ควรรู้:** (ก) PM ยังไม่ได้เปิดใช้งาน Web Push (มีเครื่องลงทะเบียน 1 เครื่อง/1 คน) — Production Hub จะเพิ่ม event ใหม่ (ส่งรีวิว/มีปรับแก้) บนช่องทางที่ยังไม่เคยพิสูจน์กับผู้รับจริง จึงควรพิสูจน์ assigned push 1 ครั้งและวางแผน onboarding PM ก่อน · (ข) Production Hub จะแทนชีทกราฟิก 7 ใบที่ใช้มา 5–6 ปี ต้องมีช่วงเปลี่ยนผ่านอ่านอย่างเดียว (06 §2)

#### 5) สิ่งที่ COO ต้องดำเนินการ (5 ข้อ)
1. **ตัดสิน LINE:** ให้ Claude ทำ L-1…L-3 ตอนนี้ (≈ 3 วัน, แนะนำ) หรือยื่น Change Request เลื่อนอย่างเป็นทางการ · พร้อมตัดสิน staging/rate limit (S-1) และ D-035
2. **พิสูจน์ assigned push 1 ครั้ง (ไม่ต้องรอ PM ทุกคน):** ให้คนอื่นมอบ 1 งานให้เจ้าของเครื่องที่ลงทะเบียนแล้ว → กดแจ้งเตือนลอง deep link → บอกผม ผมตรวจ D1 ให้ · และกำหนดวัน onboarding PM (เปิด 🔔)
3. **ส่งตัวเลขสุ่ม 20 งาน** (ถูก / ผิด / ขาด) ปิด P-8 และยืนยันผลเสียง (P-1) กับ PDF (PDF-1…5) ว่าทดสอบแล้วหรือยัง
4. **ตอบ Q-A1:** ~~ใช้ Notion `Production Allocation`~~ → ข้อเสนอใน [13 v2](13_PRODUCTION_HUB_DESIGN_REVIEW.md): Notion = SoT งาน + D1 = execution data ไม่สร้าง DB งานใหม่ (**D-081 Proposed** — เลข D-078 ถูกใช้กับ Web Push แล้ว)
5. **หา tester Android 1 + Safari macOS · เทส SEC-4 6 ข้อ · สั่งซ่อนเมนู Meeting Agent เดิมเมื่อ pilot ครบ ≈ 22 ธ.ค.** (หน้า user-admin ผมทำ Mock ให้คู่ขนาน)

## 11. Done ก่อนหน้านี้ ✅ (Task Hub / Access / SEC-4 / Capture เฟสแรก)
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

## 12. Consolidation Check (2026-12-06) — ความซ้ำ/ขัดแย้งที่พบและการแก้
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

## 13. Security items ที่ต้องปิดก่อนประกาศ production ของ GEM OS
| รายการ | ระดับ | สถานะ |
|---|---|---|
| Capacity Board ไม่มี auth (B-2) — รวม `google.script.run` ไม่ใช่แค่ `doPost` | สูง | ✅ ปิดแล้ว (S-0 re-paste 2026-12-07) |
| Meeting Agent ไม่มี auth (SEC-4) | สูง | ✅ โค้ดเสร็จ + re-paste แล้ว (PR #99–#103) + มี test ล็อกอิน 12 กรณี — รอ COO เทส 6 ข้อเพื่อปิดทางการ |
| Content Planner: ทุกคนที่มีติ๊กลบ content / จัดการลิงก์ลูกค้าได้ | กลาง | COO ปิดติ๊ก Planner ของ Graphic แล้ว 2026-12-07 (Production Hub จะแทน) |
| Content Performance ใช้ static Web Approval Code (P-07) | กลาง | Proposed |
| GAS URL อยู่ใน `index.html` สาธารณะ (F-23) | ต่ำ–กลาง | Future |
| Origin github.io แชร์กับ repo อื่น (R-6) | ยอมรับใน MVP | ไม่มีโดเมนบริษัท |
| Repo Public: เว็บ Pages เคยเผยแพร่ทั้ง repo (เอกสาร, โค้ด GAS, ไฟล์ข้อมูล) | กลาง | ✅ ชั้น 1: deploy เฉพาะ `site-files.txt` (Pages Source = GitHub Actions) + ลบไฟล์ข้อมูล/อีเมลออกจากไฟล์ปัจจุบัน · ⬜ ชั้น 2: repo Private (ปิดประวัติ commit ด้วย) |
