# GEM OS — Feature Backlog

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06
> **กติกา:** รายการในไฟล์นี้ **ไม่อยู่ใน MVP** จนกว่า COO อนุมัติและย้ายเข้า [Roadmap](GEM_OS_ROADMAP.md) พร้อม decision ใน [Decision Log](GEM_OS_DECISION_LOG.md) · ไม่เพิ่ม phase ใหม่ — ทุกรายการระบุ Brief phase ที่สังกัด
> ส่วน A = Proposed (มีข้อเสนอพร้อม รอตัดสิน) · ส่วน B = Future (ทิศทางที่รู้แล้ว ยังไม่ออกแบบ/ไม่ถึงเวลา)

## A. Proposed — รอ COO อนุมัติ

| ID | Feature | Phase | Decision | ทำไม/เงื่อนไข | ขนาด |
|---|---|---|---|---|---|
| P-01 | Access Level + Module Access + Permission Matrix (U-1…U-5) | 1 | D-032 | ต้องมีก่อนเปิดโมดูลใหม่ให้หลายบทบาท | ≈ 2 วัน |
| P-02 | "งานติดตาม" ให้ PM เมื่อ capture เจอรายการผลิต | 1 | D-034 | ไม่ให้งานผลิตหายระหว่างที่ Production Hub ยังไม่พร้อม | รวมใน A-5 |
| P-03 | Cloudflare Queues สำหรับงาน PDF/เสียงยาว; Workers Paid เฉพาะเมื่อ CPU เกิน | 1 | D-035 | Queues ฟรีแล้ว; Paid ขึ้นกับผล POC P-2 | 0.5 วัน |
| P-04 | ปิดช่องโหว่ Capacity Board (`ANYONE_ANONYMOUS` + `doPost` แก้/ลบ Notion ไม่มี auth) | 1 | — (security fix, ต้องการอนุญาตแก้) | **ต้องปิดก่อนประกาศ production ของ GEM OS** (B-2) | ≈ 1 วัน |
| P-05 | Manager triage Inbox (ปัจจุบัน COO คนเดียว) | 1 | ไปกับ D-032 / Q-U4 | ลดคอขวดที่ COO | ≈ 0.5 วัน |
| P-06 | Production Allocation DB (Task × Designer × Date, Planned/Actual Hr) + Production Board แทนชีทส่วนตัว 7 ไฟล์ | 2 | D-008 (รอ Q-A1) | ข้อมูลเดียว, capacity เป็นชั่วโมงไม่ใช่จำนวนแถว ([06](06_GRAPHIC_PRODUCTION_REDESIGN.md)) | ออกแบบหลัง Q-A1 |
| P-07 | Content Performance: เปลี่ยน static Web Approval Code เป็น Task Hub session | 1 | — | ความเสี่ยงระดับกลาง (เหมือนที่ทำกับ Content Planner ใน PR #95) | ≈ 0.5 วัน |
| P-08 | ยืนยัน D-023 (rules ที่ต้นทาง, delivery ที่ engine) เป็นหลักของ notification | 1 | D-023 | ใช้เป็นกติกาเมื่อโมดูลอื่นเพิ่ม notification | — |

## B. Future — ทิศทางที่รู้แล้ว (ยังไม่อยู่ในแผน)

### Capture / Intake (ขยาย Intelligent Work Capture — ไม่ใช่ระบบใหม่, D-036)
| ID | Feature | Phase | หมายเหตุ |
|---|---|---|---|
| F-01 | **Routing หลาย database** จาก Intake Service เดิม (Production, Content ฯลฯ) | 2–3 | D-038 · เพิ่มทีละปลายทางหลังโมดูลนั้นผ่าน Data gate |
| F-02 | **Data Dictionary + Routing Rules** กลาง ใช้ร่วม Company AI + Personal AI | 1–3 | D-037 · เริ่มจากนิยาม field ของ Task Hub ที่มีอยู่ แล้วขยายตามโมดูล |
| F-03 | Word/Excel input | 2 | หลัง PDF เสถียร |
| F-04 | ไฟล์เสียงยาว/ประชุมเต็ม ผ่าน intake | 2 | ปัจจุบันใช้ Meeting Agent เดิม |
| F-05 | หน้า review บนเว็บแบบเต็ม (แก้หลายรายการพร้อมกัน, ประวัติ job) | 1–2 | MVP มีหน้า review เล็ก |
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
| F-31 | Traffic: คิวงานผลิต, urgent insertion (PM ตัดสิน — D-006) | 4 | COO Priority 6 · หลัง D-009 |
| F-32 | Executive dashboard | 3 | ใช้ข้อมูลจาก F-30 |
| F-33 | AI recommendation / auto-allocation | 5 | Deferred ตาม D-010 |
