# 06 — ชีทงานกราฟิก: สิ่งที่พบ และข้อเสนอออกแบบใหม่ (Input สำหรับ Q-A1 / Production Hub)

> **Supporting spec** — ข้อเสนอสำหรับ Priority 4 (Phase 2) · **Proposed** รอ Q-A1 / D-008 · ไม่อยู่ใน MVP — ดู [Feature Backlog P-06](GEM_OS_FEATURE_BACKLOG.md)

> สถานะ: **Proposed** — ยังไม่แก้ชีทหรือระบบใด ๆ · COO ระบุว่า "ไม่ติดถ้าต้อง design ใหม่" (ชีทใช้มา 5–6 ปี)
> ตาม Master Brief: Task Hub **ไม่ใช่** คิวงานผลิต → งานกราฟิกต้องมีระบบของตัวเอง (Production Hub) และห้ามบันทึกซ้ำ

## 1. ระบบปัจจุบัน [Confirmed จากการเปิดดูข้อมูลจริง]

```mermaid
flowchart LR
  PM["PM สร้างงาน"] --> NT[("Notion Tasks DB<br/>Job, Graphic Assignee,<br/>Estimated Hour")]
  NT -- "Capacity Board: assign<br/>(writeToPersonSheet)" --> PS[("ชีทส่วนตัว × 7<br/>1 แถว = คน × วัน × ชิ้นงาน")]
  DES["ดีไซเนอร์พิมพ์/แก้แถว<br/>Check, Hr, Actual"] --> PS
  PS -- "IMPORTRANGE" --> MS[("GEM_Graphic_Master<br/>RAW DATA ~7.8k แถว<br/>VIEW / SUMMARY")]
  MS --> RQ[("AD_REVIEW_QUEUE<br/>Sent to P'Aof / มีปรับแก้<br/>Round, LINE Alert")]
  RQ -- "Review Queue GAS sync" --> PS
  PS -- "นับแถวที่เปิดอยู่" --> CB["Capacity Board<br/>เขียว ≤3 / เหลือง ≤8 / แดง >8"]
```

| ปัญหา | หลักฐาน | ขัดกับหลักไหน |
|---|---|---|
| บันทึกงานเดียวกัน 3 ที่ (Notion → ชีทส่วนตัว → Master/Review) | `writeToPersonSheet`, IMPORTRANGE, Review Queue sync | No double entry |
| Capacity วัดจากจำนวนแถว ไม่ใช่ชั่วโมง | `CAPACITY_THRESHOLD = {green:3, amber:8}` แม้มี `Hr` และ `Estimated Hour` | Don't report task counts as capacity |
| ชีทเปราะ: "ห้ามแทรกบรรทัด เพราะสูตรจะเพี้ยน", วันที่หลายรูปแบบ (`9Jul26`) | header ชีท + parser พิเศษใน Capacity Board | Minimal maintenance |
| รายชื่อ/Sheet ID hardcode 2 โปรเจกต์; เพิ่มดีไซเนอร์ = แก้โค้ด | `SHEET_IDS`, `TEAM_SHEETS` | Single Source of Truth (identity) |
| สถานะรีวิวกระจาย (Check ในชีท, Graphic Status, Review Status ใน Master) | AD_REVIEW_QUEUE | Visibility |
| ไม่มีการตรวจสิทธิ์ใน Capacity Board `doPost` | Router.js | Security by Design |

สิ่งที่ **ดี** และควรเก็บไว้: grain "คน × วัน × ชิ้นงาน" ตรงกับวิธีคิดของทีม (วางแผนรายวัน), มี `Hr`/`Actual` = ข้อมูลชั่วโมงจริง, Job Number ผูกกับ Notion แล้ว, ประวัติ 2024–2026 มีค่าสำหรับ benchmark ชั่วโมงต่อประเภทงาน

## 2. ข้อเสนอ: Production Allocation บน Notion (1 แหล่งข้อมูล) + Production Board ใน Hub

```mermaid
flowchart LR
  IN["Intake (เว็บ/LINE)<br/>workType=production"] -. "ร่าง → PM ยืนยัน" .-> NT
  PM["PM"] --> NT[("Notion Tasks DB<br/>= ชิ้นงาน (Job)")]
  NT --> AL[("Notion: Production Allocation<br/>Task × Designer × Date<br/>Planned Hr / Actual Hr / Status / Round")]
  BOARD["Production Board (Hub)<br/>ดีไซเนอร์เห็นสัปดาห์ตัวเอง<br/>PM ลาก-วาง, รีวิว"] <--> AL
  AL --> CAP["Capacity = ชั่วโมงที่วางแผน<br/>เทียบชั่วโมงว่างต่อวัน"]
  AL -- "events" --> NOTIFY["gem-notify<br/>(ส่งรีวิว, มีปรับแก้, ครบกำหนด)"]
  AL -. "export อ่านอย่างเดียว" .-> SHEET[("Google Sheet รายงาน<br/>(ช่วงเปลี่ยนผ่าน)")]
```

### 2.1 Data model ที่เสนอ (Notion DB ใหม่: `Production Allocation`)
| Property | Type | หมายเหตุ |
|---|---|---|
| Name | title | auto: `{Job No} · {ชิ้นงาน} · {d MMM}` |
| Task | relation → Tasks DB | ชิ้นงาน (มี Brand, Project, Job Number อยู่แล้ว) |
| Designer | relation → GEM Team Member | แทน `Graphic Assignee` select + Sheet ID hardcode |
| Date | date | วันที่ลงมือ (เท่ากับแถวในชีทเดิม) |
| Planned Hr | number | แทน `Hr` |
| Actual Hr | number | แทน `Actual` |
| Status | status | Planned → In progress → Sent to review → Revision → Approved → Done / Cancelled |
| Review Round | number | แทน `Round` |
| Reviewer | relation → Team Member | แทน "Sent to P'Aof" ที่ hardcode |
| Work Type | select | ใช้ชุดเดียวกับชีท (Art Direction, Adapt, New AW, …) — ไว้หา benchmark ชั่วโมง |
| Brief / Link | url | แทน `ลิงก์บรีฟ / ตัวอย่าง` |

- Capacity ต่อคนต่อวัน = Σ Planned Hr ÷ ชั่วโมงทำงานที่มี (เช่น 7 ชม.; วันหยุด/ลาเป็นข้อมูลแยก) → เขียว < 80%, เหลือง 80–100%, แดง > 100% [Proposed — เกณฑ์ให้ CEO/COO กำหนด]
- Review queue = view ของ Allocation ที่ Status = Sent to review (ไม่ต้องมีชีทแยก)

### 2.2 ทางเลือกที่พิจารณา
| ทางเลือก | ข้อดี | ข้อเสีย | ข้อเสนอ |
|---|---|---|---|
| **A. Notion Allocation DB + Production Board ใน Hub** | แหล่งเดียว, ผูก Task/Team Member, ใช้ GAS/session/notification ชุดเดียวกับ Task Hub | ต้องสร้าง UI ใหม่ (board รายสัปดาห์), Notion API ~3 req/s | **แนะนำ** |
| B. Google Sheet ใหม่ 1 ไฟล์ (normalized table) แทน 7 ไฟล์ | เร็ว, ทีมคุ้นเคย | ยังมี 2 แหล่ง (Notion + Sheet), สิทธิ์ระดับแถวทำไม่ได้ | ใช้เป็นสะพานชั่วคราวได้ |
| C. คงระบบเดิม แค่แก้ capacity เป็นชั่วโมง | ไม่ต้องย้าย | ปัญหา double entry/เปราะยังอยู่ | ไม่แนะนำ |

### 2.3 แผนเปลี่ยนผ่าน (หลังอนุมัติ Q-A1 — ไม่อยู่ใน Phase 1)
1. Workshop 1 ชม. กับดีไซเนอร์ 2 คน + PM: ยืนยัน status flow และชั่วโมงทำงาน/วัน
2. สร้าง Allocation DB + import ประวัติ 2025–2026 (สำหรับ benchmark) — ชีทเดิมไม่ถูกแก้
3. Production Board (read + update status/Actual Hr) → pilot ดีไซเนอร์ 1–2 คน ใช้คู่ขนาน 2 สัปดาห์
4. Capacity Board อ่านจาก Allocation แทนชีท; ปิด `writeToPersonSheet`
5. ชีทส่วนตัวเป็น read-only/archive; Review Queue GAS ปิด; แจ้งเตือนรีวิวย้ายไป `gem-notify`
6. ~~แก้ SEC-1 (auth ของ Capacity Board)~~ ✅ ปิดแล้วด้วย S-0 (2026-12-07)

### 2.4 Open questions เฉพาะงานผลิต
| ID | คำถาม | เจ้าของ |
|---|---|---|
| Q-P1 | ชั่วโมงทำงานที่วางแผนได้ต่อวันของดีไซเนอร์ (7? 6 + เผื่อแก้งาน?) | COO |
| Q-P2 | Status flow รีวิว: ใครรีวิวได้บ้าง, รีวิวกี่ชั้น (AD → PM → ลูกค้า?) | CEO + AD |
| Q-P3 | ต้อง import ประวัติย้อนหลังกี่ปี | COO |
| Q-P4 | วิดีโอ/คอนเทนต์ ใช้ Allocation เดียวกันไหม (แนะนำ: ใช่ — field เดียวกัน) | CEO |
