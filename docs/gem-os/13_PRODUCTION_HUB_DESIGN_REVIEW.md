# 13 — Production Hub: Design Review (Business Requirements 2026-12-20)

> **Supporting spec** ของ Phase 2 · Priority 4 (Roadmap §1) · **ทั้งเอกสารเป็น Proposed** ยกเว้นทิศทางธุรกิจ 2 ข้อที่ COO ยืนยันแล้ว (D-079, D-080)
> **ขอบเขตงานรอบนี้:** Discovery · Requirements · Architecture & Data Model · Database Selection · (UX Mockup = รอบถัดไป) — **ไม่มี implementation ไม่แตะระบบจริง ไม่แก้ Notion schema**
> แทนที่ข้อเสนอ data model ใน [06](06_GRAPHIC_PRODUCTION_REDESIGN.md) §2.1 **ถ้า COO อนุมัติ D-081** (06 ยังเก็บไว้เป็นบันทึก Discovery เดิม)
> ข้อมูลในเอกสารนี้ใช้ตัวอย่างสมมติ ไม่มีชื่อคน/ลูกค้า/ID จริง

---

## 0. สรุปสำหรับผู้บริหาร (อ่านส่วนนี้ส่วนเดียวพอ)

**ข้อเสนอเดียว:** ทำ Production Hub เป็น **หน้าใหม่บน Hub (GitHub Pages)** ที่ใช้ **Notion Production Tasks DB เดิมเป็นแหล่งข้อมูลเดียว** โดย**เพิ่ม property** ใน DB เดิม และไม่สร้าง DB ใหม่ · backend = **ต่อยอด Apps Script ของ Capacity Board** (login, สร้างงาน, Project, assign มีอยู่แล้ว) · ประวัติการเปลี่ยนสถานะเก็บใน **Production Log** (รูปแบบเดียวกับ Activity Log ที่ Task Hub/Capacity Board ใช้อยู่) · การแจ้งเตือนใช้ **Web Push ผ่าน `gem-edge` เดิม** · **ไม่ใช้ D1 เก็บข้อมูลธุรกิจ** (คง D-018)

| คำถาม | คำตอบที่เสนอ |
|---|---|
| Notion หรือ D1? | **Notion** — เปลี่ยนเป็น D1 เฉพาะเมื่อ POC วัดได้ว่ากดปุ่มช้าเกินเกณฑ์ (§5) |
| ต้องสร้าง DB `Production Allocation` ตาม 06 ไหม? | **ไม่ต้องใน MVP** — ใช้ Tasks DB เดิม + ช่องวันที่วางแผน/ชั่วโมง (§6.1) ลด admin ของ Traffic และไม่มีข้อมูลสองที่ |
| Graphic อัปเดตสถานะเองยังไง | 7 ปุ่มบน "My Production": เริ่มวัน · Start · Pause/Resume · Blocked · ส่งตรวจ · ว่างรับงาน · ปิดวัน — 1 คลิกต่อการกระทำ (§7) |
| หลายงานพร้อมกัน | **Active ได้ 1 งานต่อคน** · กด Start งานใหม่ = งานเดิมพักให้อัตโนมัติ · งานเปิดค้างได้ไม่จำกัด (§7.3) |
| ส่งงานก่อนเวลา | ส่งตรวจได้ทันที → ชั่วโมงที่เหลือ**คืน Capacity อัตโนมัติ** (คำนวณ ไม่ต้องมีใครกด) → ระบบเสนองานถัดไป (§8) |
| ไม่พึ่งวินัยคน | กฎตรวจจับ 6 ข้อแบบ deterministic (ไม่ใช้ AI) เตือน Graphic ก่อน แล้วค่อยแจ้ง Traffic/PM (§9) |
| ทำงานสองระบบนานแค่ไหน | **ไม่เกิน 3 สัปดาห์** (pilot 2 คน 2 สัปดาห์ + ทั้งทีม 1 สัปดาห์) แล้วชีทเป็นอ่านอย่างเดียว (§12) |
| ขนาด MVP (ประมาณการ ไม่ใช่ตัววัด) | ≈ 12–15 วันทำงานของ Claude + เวลา UAT/pilot ของทีม |

**ต้องให้ COO/CEO ตัดสิน 6 เรื่องก่อนทำ Mockup ละเอียด** — ดู §15 (สำคัญสุด: ใครคือ Traffic, ชั่วโมงทำงานต่อวัน, ชั้นรีวิว)

---

## 1. Discovery — สิ่งที่มีอยู่จริง [Confirmed จากโค้ดใน `main` และ schema Notion ณ 2026-12-20]

### 1.1 Notion Production Tasks DB (ชื่อ DB: Tasks) — มีมากกว่าที่ 06 เข้าใจ
| Property ที่มีแล้ว | ใช้ตอบ Requirement ข้อไหน |
|---|---|
| `Task ID` (auto-increment) | §9 "ทุก Production Task ต้องมี Unique Task ID" — **มีอยู่แล้ว** |
| `Estimated Hour` (number) | Estimated Effort — มีแล้ว แต่ Capacity Board ไม่ได้ใช้ |
| `Due Date` (date) | Delivery Deadline — มีแล้ว |
| `Priority` (Low/Medium/High) | ลำดับคิว — มีแล้ว แต่ไม่ได้ใช้ในบอร์ด |
| `Graphic Assignee` (select 7 ชื่อ) | ผู้รับงาน — **เป็น select ฮาร์ดโค้ด** (เพิ่มคน = แก้ schema + โค้ด) |
| `Status` (Not started / In progress / Pending / Done) | สถานะรวม — **ใช้ร่วมกับงานทุกประเภท + Make.com + view ของ PM** → ห้ามเปลี่ยนความหมาย |
| `Reminder Date`, `Parent item`/`Sub-item`, `Project`, `Work Type`, `Work By`, `Created By (Hub)`, `Job Number` | ใช้ต่อได้ตามเดิม |
| **ไม่มี** | วันที่วางแผนลงมือ (Scheduled), เวลาเริ่ม/ส่ง, เหตุผล Blocked, เจ้าของ Blocker, รอบแก้, ผู้ตรวจ, สถานะละเอียดของงานผลิต |

ข้อสังเกต: มี **bot ของ Make.com แก้ไข DB นี้อยู่** (มี view "Make.com Edits") → การเพิ่ม property ไม่กระทบ แต่**ห้ามเปลี่ยนชื่อ/ค่าของ `Status` เดิม**

### 1.2 Capacity Board (Apps Script) — ใช้ต่อได้
| มีแล้ว | สถานะ |
|---|---|
| Login ด้วย Task Hub session + สิทธิ์รายหน้า + activity log (S-0) | ✅ reuse ทั้งหมด |
| สร้างงาน/Project/Bot Inbox/Calendar Import, `WORK_TYPE_DEFAULTS_` | ✅ reuse (เป็นช่องทาง intake ที่อนุมัติแล้ว) |
| คิว "งานรอ assign" = Notion task ที่ไม่มี assignee | ✅ reuse เป็นคิวของ Traffic |
| `handleAssign_` / relocate / unassign / markDone | ◐ แก้ให้**ไม่เขียนชีท** (ตัด `writeToPersonSheet_`) |
| Capacity = **นับจำนวนแถวในชีทส่วนตัว** (>3 เหลือง, >8 แดง) | ❌ แทนด้วยชั่วโมงจาก Notion |
| รายชื่อดีไซเนอร์ + Sheet ID ฮาร์ดโค้ด | ❌ แทนด้วย GEM Team Member |

### 1.3 Review Queue (Apps Script แยก, `NinaAgent_Hub/GEM_Review_Queue`)
อ่านชีท Master (IMPORTRANGE จาก 7 ชีท) → ตั้ง "รอรีวิว/มีปรับแก้" + นับ Round + ส่ง LINE เข้ากลุ่ม · ข้อมูลรีวิวอยู่ในชีท ไม่อยู่ใน Notion → **จะถูกแทนด้วยสถานะ In Review/Revision ใน Notion** และปิดเมื่อ cutover

### 1.4 โครงที่ใช้ร่วมได้
- **Access** (`GEM_Task_Hub_API/Access.js`): สิทธิ์รายหน้า `TOOLS` + Role → Access Level (Art Director = Manager แล้ว) → เพิ่มหน้า `production` 1 บรรทัด
- **Web Push** (`gem-edge`): poll ฟีดทุก 2 นาที, quiet hours, dedupe — รองรับ event ใหม่ได้โดยเพิ่มแหล่งฟีด (D-023/D-029)
- **Hub page pattern**: หน้า Pages + GAS JSON API ที่ตรวจ session ทุกคำสั่ง (แบบ Meeting Agent D-055) + UI rules (`ninaagent-ui-rules`)

---

## 2. Gap Analysis — Requirement × Design ปัจจุบัน

ประเภท: **R** = Refinement (ปรับของที่มี) · **N** = New Feature · **A** = Architecture Change (ต้องผ่าน change control)

| # | Requirement | ปัจจุบันรองรับ | Gap | ประเภท |
|---|---|---|---|---|
| 1 | Unique Task ID | ✅ `Task ID` | ไม่มี — แสดงบนหน้าจอเท่านั้น | — |
| 2 | ทุกงานผลิตเข้า Production Tasks DB | ◐ Capacity Board + Capture เขียน Notion · **แต่ PM ยังพิมพ์ลงชีทตรงได้** | ปิดช่องทางชีท (D-080) + ฟอร์ม "งานนอกระบบ" ให้ Graphic | R |
| 3 | งานด่วน/งานจาก CEO ไม่ข้ามระบบ | ◐ ฟอร์มสร้างงานมี แต่ไม่มีโหมดด่วน | ปุ่ม "งานด่วน" (Priority High + แจ้ง Traffic) | R |
| 4 | กันงานซ้ำหลายช่องทาง | ◐ Capture มี requestId + ตรวจงานคล้าย · Capacity Board ไม่มี | ใช้ตัวตรวจงานคล้ายตัวเดิมกับฟอร์มสร้างงาน | R |
| 5 | Estimated / Scheduled / Deadline แยกกัน | ◐ มี Estimated + Due · **ไม่มี Scheduled** | เพิ่มช่อง Scheduled Start/End | R (schema) |
| 6 | Graphic อัปเดตสถานะเอง | ❌ PM ติ๊กในชีท / markDone ใน Capacity Board | My Production + ปุ่ม 7 ปุ่ม | N |
| 7 | Single Active + สลับงาน | ❌ | กติกา server-side (LockService) | N |
| 8 | Blocked + เจ้าของ + คืน Capacity | ❌ | ช่อง Blocker + คำนวณ capacity ใหม่ | N |
| 9 | ส่งตรวจทันที + แจ้ง Reviewer | ◐ Review Queue ผ่าน LINE (อิงชีท) | ย้ายเป็นสถานะใน Notion + Web Push | R (แทนของเดิม) |
| 10 | Capacity เป็นชั่วโมง + คืนเมื่อส่งก่อน | ❌ นับแถว | สูตรใหม่ §8 | R |
| 11 | ตรวจจับ Exception + Escalate | ❌ | กฎ 6 ข้อ + trigger ทุก 15 นาที | N |
| 12 | Check-in / Check-out | ❌ | ปุ่ม เริ่มวัน / ปิดวัน + ตัด Active ค้างคืน | N |
| 13 | Audit Trail + PM แก้แทนพร้อมเหตุผล | ◐ Activity log ของ Capacity Board | Production Log ต่อ transition | R |
| 14 | Dashboard ตอบ 10 คำถาม | ❌ | Traffic Board + แผง Exception | N |
| 15 | Traffic จัดสรร/ปรับ Capacity | ◐ assign/relocate มีอยู่ | ใช้ชั่วโมงแทนแถว · เรียงคิว | R |
| 16 | รองรับ Role อื่นในอนาคต | ❌ select เฉพาะ Graphic | Assignee เป็น relation → Team Member + `Production Role` | R (schema) |
| 17 | **Traffic เป็นบทบาทแยก** | ❌ ไม่มี Role นี้ · D-005/D-006 ให้ PM คุมคิว | ต้องตัดสินว่าใครเป็น Traffic | **A (decision)** ดู §15 Q1 |
| 18 | Analytics (ส่งกระจุกเย็น, review wait, rework) | ❌ | เก็บ timestamp ตั้งแต่ MVP · รายงาน = Future | N (Future) |

**สิ่งที่ห้ามสร้างซ้ำ (reuse):** login/สิทธิ์ · ฟอร์มสร้าง Project/Task · Bot Inbox · Calendar Import · คิวรอ assign · Activity log · Web Push · ตัวตรวจงานคล้าย · UI rules

---

## 3. หลักการตีความ Requirement (ป้องกันออกแบบเกิน)
1. **"จองไว้ ≠ กำลังทำ"** → Capacity ใช้ "แผน" (Estimated/Scheduled) · สถานะจริงใช้ "สิ่งที่ Graphic กด" · สองอย่างแยกช่องกัน
2. **เวลาที่ได้จาก Start/Pause/Submit = เวลาตามสถานะที่รายงาน** ไม่ใช่ timesheet · ไม่ใช้วัด performance รายคนโดยลำพัง · ไม่แสดงเป็นนาที
3. **สถานะ Unknown/Unconfirmed เป็นของระบบ** — เมื่อระบบยืนยันไม่ได้ ให้บอกว่า "ไม่ทราบ" ไม่เดา
4. **กฎก่อน AI** (D-010) — ทุกการตรวจจับเป็นกฎเวลาที่ปรับค่าได้
5. **ทุกฝ่ายมี accountability** — Graphic แจ้งว่าง แต่ไม่มีงานให้ = นาฬิกาเดินที่ Traffic ไม่ใช่ที่ Graphic

---

## 4. Roles & Permissions (ข้อเสนอ — ต่อยอด D-032/D-069 ไม่สร้างระบบใหม่)

| การกระทำ | Graphic (เจ้าของงาน) | Traffic | PM | Reviewer (CD/AD) | COO/CEO |
|---|:-:|:-:|:-:|:-:|:-:|
| ดู My Production ของตัวเอง | ✅ | — | — | — | — |
| ดูบอร์ดทั้งทีม | ◐ เห็นว่าใครว่าง (ไม่เห็นรายละเอียดคนอื่น) | ✅ | ✅ | ✅ | ✅ |
| Start / Pause / Blocked / ส่งตรวจ / ว่าง / ปิดวัน | ✅ เฉพาะงานตัวเอง | — | — | — | — |
| สร้างงาน (ปกติ/ด่วน) | ◐ เฉพาะ "งานนอกระบบ" ให้ตัวเอง → รอ PM ยืนยัน | ✅ | ✅ | — | ✅ |
| Assign / ย้ายคน / เรียงคิว / ตั้ง Scheduled | — | ✅ | ◐ งานด่วนของ Project ตัวเอง (D-006) | — | ✅ |
| แก้ Blocker / ปิด Blocked | — | ✅ | ✅ | — | ✅ |
| อนุมัติ / ขอแก้ | — | — | — | ✅ | ✅ |
| **แก้สถานะแทน Graphic** | — | ✅ ต้องใส่เหตุผล | ✅ ต้องใส่เหตุผล | — | ✅ ต้องใส่เหตุผล |

- การแก้แทนทุกครั้งบันทึก `actor ≠ owner` + เหตุผลใน Production Log และขึ้นเป็นตัวเลขใน Dashboard ("PM แก้แทน N ครั้ง/สัปดาห์" — ตัวชี้วัดว่า Graphic-owned status ทำงานจริงหรือไม่)
- เพิ่มหน้า `production` ใน `TOOLS` (`Access.js`) · ตัวตนของ Traffic/Reviewer อ้างจาก Role ใน GEM Team Member (ไม่ฮาร์ดโค้ดชื่อ)

---

## 5. Database Selection — Notion vs Cloudflare D1

### 5.1 ภาระงานจริงที่ต้องรองรับ (ประมาณจากขนาดทีม — ไม่ใช่ค่าวัด)
ทีมผลิต ≈ 7 คน · การกดเปลี่ยนสถานะ ≈ 10–25 ครั้ง/คน/วัน → **≈ 70–180 การเขียน/วัน** · ตัวตรวจ exception ทุก 15 นาทีในเวลางาน ≈ 40 รอบ/วัน · คนดู Dashboard ≈ 5 คน

### 5.2 เปรียบเทียบ
| เกณฑ์ | **A. Notion (Tasks DB เดิม) + Production Log (Ops sheet)** | B. D1 เก็บสถานะ/ประวัติ + Notion เก็บงาน |
|---|---|---|
| Single Source of Truth | ✅ สถานะอยู่บนงานใน Notion ที่เดียว | ❌ สถานะ 2 ที่ (D1 ละเอียด, Notion `Status` รวม) ต้อง sync |
| ขัด Approved Decision | ✅ ไม่ขัด (D-018) | ❌ ขัด D-018 → ต้อง supersede (Architecture Change) |
| Reuse | ✅ Capacity Board GAS, auth, สร้างงาน, Notion view ของ PM ใช้ได้ทันที | ◐ ต้องเขียน route/ตาราง/สิทธิ์ใหม่ใน Worker |
| ความเร็วต่อคลิก | ◐ GAS + Notion ≈ 1.5–3 วินาที (ประมาณ — ต้องวัด) → ใช้ optimistic UI + busy state | ✅ < 0.3 วินาที |
| ความถูกต้องเมื่อกดพร้อมกัน (Single Active) | ✅ `LockService` ของ GAS ล็อกต่อคน | ✅ transaction ของ D1 |
| Query สำหรับ Dashboard/Exception | ◐ Notion ~3 req/s — ข้อมูลงานเปิด < 300 รายการ อ่านรอบเดียวพอ + cache 1–2 นาที | ✅ SQL |
| Analytics อนาคต | ◐ Production Log ในชีท export ได้ | ✅ |
| สภาพแวดล้อม | ✅ มีแล้ว | ❌ ยังไม่มี staging (S-1 ◐) — ข้อมูลธุรกิจบน production อย่างเดียวเสี่ยง |
| PM ใช้ Notion view เดิม | ✅ เห็นสถานะใหม่ทันที | ◐ เห็นแต่ `Status` รวม |
| ภาระดูแล | ต่ำ | กลาง (2 ระบบต้องตรงกัน) |

### 5.3 ข้อเสนอ (D-081): **เลือก A — Notion**
เหตุผล: ปริมาณงานต่ำมาก · ข้อมูลเดียว · ไม่ต้องเปลี่ยน architecture · reuse สูงสุด
**เงื่อนไขเปลี่ยนใจ (วัดใน POC-PH1 ก่อนสร้างเต็ม):** ถ้าเวลาจากกด Start → server ยืนยัน **p90 > 3 วินาที** หรือ GAS quota ไม่พอ → เสนอทางเลือก B เป็น Change Request พร้อมตัวเลข ไม่เปลี่ยนเงียบ ๆ

---

## 6. Data Model (ข้อเสนอ — ต้อง COO อนุมัติก่อนแก้ schema)

### 6.1 เพิ่ม property ใน **Production Tasks DB** (ไม่สร้าง DB ใหม่)
| Property ใหม่ | Type | ความหมาย / กติกา |
|---|---|---|
| `Assignee` | relation → GEM Team Member | แทน `Graphic Assignee` (select) — รองรับคนใหม่/Role อื่นโดยไม่แก้ schema · ช่วงเปลี่ยนผ่านเขียนทั้งสองช่อง |
| `Production Status` | select | สถานะละเอียดของงานผลิต (§7.1) — **`Status` เดิมคงไว้ และระบบตั้งให้อัตโนมัติตามตาราง mapping** |
| `Scheduled Start` / `Scheduled End` | date | ช่วงวันที่วางแผนลงมือ (Scheduled Time) — แยกจาก `Due Date` (Deadline) และ `Estimated Hour` (Effort) |
| `Started At` | date+time | ครั้งแรกที่กด Start (ไม่เขียนทับ) |
| `Submitted At` | date+time | ส่งตรวจครั้งล่าสุด |
| `Review Round` | number | เริ่ม 0 · +1 ทุกครั้งที่ขอแก้ |
| `Reviewer` | relation → GEM Team Member | ค่าเริ่มต้นจาก Role/Project — ไม่ฮาร์ดโค้ดชื่อ |
| `Blocker Reason` | select | Brief ไม่ครบ · รอไฟล์ลูกค้า · รอ Content · รอ Approval/Feedback · ปัญหาเทคนิค · รองานอื่น · งานด่วนแทรก · อื่น ๆ |
| `Blocker Owner` | relation → GEM Team Member | คนที่ต้องแก้ (ค่าเริ่มต้นตามเหตุผล: Brief/ไฟล์/Content → PM ของ Project, งานด่วนแทรก → Traffic) |
| `Blocker Note` | text | สั้น ๆ |
| `Brief Ready` | checkbox | PM ติ๊กเมื่อ Brief/ไฟล์ครบ → งานจึงขึ้นคิว "พร้อมทำ" |

**เพิ่มใน GEM Team Member:** `Production Role` (select: Graphic, Video Editor, …) · `Daily Capacity Hr` (number, ค่าเริ่มต้นตาม Q-P1)

**รวม 13 property** · ไม่ลบของเดิม · ไม่เปลี่ยนค่า `Status`

### 6.2 ทำไมไม่สร้าง DB `Production Allocation` (เปลี่ยนจาก 06 §2.1)
| | Allocation DB (06) | ช่องในงานเดิม (ข้อเสนอนี้) |
|---|---|---|
| ข้อมูลกี่ที่ | งาน + allocation (ต้องผูก/ตรงกัน) | ที่เดียว |
| ภาระ Traffic | งาน 3 วัน = 3 แถว | 1 งาน = ตั้งช่วงวันครั้งเดียว |
| แบ่งชั่วโมงไม่เท่ากันรายวัน | ✅ | ◐ เฉลี่ยตามวันทำงาน (พอสำหรับ MVP) |
| หลายคนทำงานเดียว | ✅ | ใช้ Sub-item ที่มีอยู่แล้ว (1 ชิ้น 1 คน ตาม D-048) |
| ประวัติรอบแก้ | แถวใหม่ต่อรอบ | `Review Round` + Production Log |
**ทบทวนใหม่เมื่อ:** Traffic ต้องการแบ่งชั่วโมงรายวันไม่เท่ากันบ่อย (วัดในช่วง pilot) → เพิ่ม Allocation เป็น Future (F-60)

### 6.3 Production Log (ประวัติ — reuse รูปแบบ Activity Log)
แท็บ `ProductionLog` ใน Ops sheet ของ Capacity Board · 1 แถว = 1 การเปลี่ยนสถานะ
`timestamp · taskId · memberId · from · to · reason · actor · source(hub/auto/override) · note`
- เขียนในล็อกเดียวกับการอัปเดต Notion · ถ้าเขียน Notion ไม่สำเร็จ → ไม่เขียน log และแจ้งผู้ใช้ (ข้อความตรงกับผลจริง)
- ตั้ง sheet เป็น Restricted (มีชื่อคน) · ไม่เก็บเนื้อหาบรีฟ
- สถานะ "คน" (เริ่มวัน / ว่าง / ปิดวัน / ลา) เก็บใน log เดียวกัน (`taskId` ว่าง)

---

## 7. Task State Model & Resource Availability Model

### 7.1 Production Status (ระดับงาน)
```mermaid
stateDiagram-v2
  [*] --> Unassigned: สร้างงาน
  Unassigned --> Queued: Traffic assign
  Queued --> Active: Start
  Active --> Paused: Pause / เริ่มงานอื่น (อัตโนมัติ) / ปิดวัน
  Paused --> Active: Resume
  Queued --> Blocked: Blocked
  Active --> Blocked: Blocked
  Paused --> Blocked: Blocked
  Blocked --> Queued: แก้ Blocker แล้ว (กลับเข้าคิว)
  Active --> InReview: ส่งตรวจ
  Paused --> InReview: ส่งตรวจ
  InReview --> Revision: ขอแก้ (Round+1)
  Revision --> Active: Start
  InReview --> Approved: อนุมัติ
  Approved --> [*]
  Queued --> Unassigned: Traffic ถอนงาน
```
| Production Status | ความหมาย | `Status` เดิม (ตั้งอัตโนมัติ) | นับ Capacity วันนี้/อนาคต? |
|---|---|---|---|
| Unassigned | ยังไม่มีคนรับ (= คิว "งานรอ assign" เดิม) | Not started | ไม่ (อยู่ในคิว Traffic) |
| Queued | มีคนรับแล้ว ยังไม่เริ่ม | Not started | ✅ |
| Active | กำลังลงมือ (≤ 1 งาน/คน) | In progress | ✅ |
| Paused | เริ่มแล้ว พักไว้ (รวมกรณีรอ render — §7.4) | In progress | ✅ |
| Blocked | ทำต่อไม่ได้ มีเหตุผล + เจ้าของ | Pending | **ไม่** — แสดงเป็น "จองไว้แต่ใช้ไม่ได้" |
| In Review | ส่งตรวจแล้ว | In progress | **ไม่** — ชั่วโมงที่เหลือคืนทันที |
| Revision | ผู้ตรวจขอแก้ | In progress | ✅ (ชั่วโมงแก้ตามที่ Traffic ตั้ง ค่าเริ่มต้น 25% ของ Estimated — Q5) |
| Approved | ผ่านตรวจภายใน | Done | ไม่ |
| Cancelled | ยกเลิก | Done* | ไม่ |
\* ปัจจุบันไม่มีค่า Cancelled ใน `Status` → ใช้ Done + Production Status = Cancelled (ไม่ต้องเพิ่มค่าใน `Status`)

- "พร้อมทำ" (Ready-to-work Queue) = Queued/Revision ที่ `Brief Ready` = ✅ และไม่ Blocked — **เป็นมุมมอง ไม่ใช่สถานะ** (ลดจำนวนสถานะ)
- "ส่งลูกค้า/ปิดงานกับลูกค้า" เป็นความรับผิดชอบ PM ใน Task Hub/Project — ไม่เพิ่มสถานะใน Production Hub (Q6)

### 7.2 Resource Availability (ระดับคน ต่อวัน — คำนวณจาก log ไม่ต้องเก็บแยก)
| สถานะคน | มาจาก | แสดงบน Dashboard |
|---|---|---|
| **ยังไม่เริ่มวัน** | ยังไม่กด "เริ่มวัน" หลังเวลาเริ่มงาน | เทา + "ยังไม่ยืนยัน" |
| **กำลังทำ** | มี Active 1 งาน | เขียว + ชื่องาน |
| **ว่าง (แจ้งแล้ว)** | กด "ว่างรับงาน" หรือไม่มีงานพร้อมทำ | ฟ้า + นาฬิการอ Traffic เริ่มเดิน |
| **ไม่ทราบ (Unconfirmed)** | เริ่มวันแล้ว แต่ไม่มี Active และไม่ได้แจ้งว่าง เกินเกณฑ์ | เหลือง |
| **ติดทุกงาน** | งานที่เหลือ Blocked ทั้งหมด | แดง |
| **ลา / ไม่อยู่** | ติ๊ก "ลาวันนี้" (MVP) | ไม่นับ capacity |
| **ปิดวันแล้ว** | กด "ปิดวัน" | เทาเข้ม |

### 7.3 Single Active Task, Multiple Open Tasks
- งานเปิด (Queued/Paused/Blocked/In Review/Revision) ต่อคน: **ไม่จำกัด**
- **Active ≤ 1 ต่อคน** — บังคับที่ server ด้วย `LockService` ต่อคน:
  1. กด Start งาน B → ล็อก → ถ้ามี A เป็น Active → A = Paused (reason `switch`) → B = Active → เขียน log 2 แถว → ปลดล็อก
  2. กดซ้ำ/เน็ตหลุด → requestId เดิมไม่ทำซ้ำ (pattern เดิมของ Task Hub)
  3. Resume A = กดปุ่มเดียวที่การ์ด A (B ถูกพักอัตโนมัติแบบเดียวกัน)
- ไม่ต้องกดอะไรเมื่อสลับหน้าจอ/ตอบแชตสั้น ๆ — ระบบไม่เฝ้าหน้าจอ
- Graphic เลือกงานจากคิว "พร้อมทำ" ที่เรียงโดย Traffic · ถ้าเริ่มงานที่ไม่ใช่อันดับแรก → ทำได้ แต่ต้องเลือกเหตุผลสั้น (ด่วนกว่า / รอ render / อื่น ๆ) → Traffic เห็นได้ (ไม่บล็อก)

### 7.4 งานที่รันเบื้องหลัง (Render / Export / Upload)
**ไม่เพิ่มสถานะ** — กด Pause แล้วเลือกเหตุผล "⏳ รอ render/export" → การ์ดแสดงไอคอนนาฬิกาทราย · ไม่นับเป็นว่าง · Graphic เริ่มงานอื่นได้ทันที · กลับมากด Resume หรือ ส่งตรวจ ได้ตรง ๆ

---

## 8. Capacity Calculation & Immediate Submission

### 8.1 สูตร (deterministic — ค่าเกณฑ์ตั้งได้)
ต่อคน ต่อวัน `d`:
- **Capacity(d)** = `Daily Capacity Hr` (0 ถ้าลา)
- **ชั่วโมงที่วางแผนของงาน t ในวัน d** = (`Estimated Hour` ของ t) ÷ (จำนวนวันทำงานในช่วง `Scheduled Start…End` ที่ยังไม่ผ่าน) · ถ้าไม่มีช่วงวัน = ลงวันที่ `Scheduled Start` หรือวันนี้
- **Committed(d)** = Σ งานสถานะ Queued/Active/Paused/Revision
- **Reserved-unusable(d)** = Σ งาน Blocked (แสดงแยก ไม่รวมใน Committed)
- **Free(d)** = Capacity − Committed → สี: เขียว < 80% · เหลือง 80–100% · แดง > 100% (เกณฑ์ตั้งได้ — Q2)
- ไม่ใช้ "เวลาตามสถานะที่รายงาน" ในสูตร capacity (ใช้เพื่อดูแนวโน้มอนาคตเท่านั้น)

### 8.2 Immediate Submission (CEO Concern #1)
| ขั้น | ระบบทำ |
|---|---|
| Graphic กด "ส่งตรวจ" (ปุ่มใหญ่บนการ์ด Active/Paused) | ใส่ลิงก์ไฟล์ (ถ้าต้องการ) → `Production Status` = In Review · `Submitted At` = ตอนนี้ |
| ทันที | **ชั่วโมงที่เหลือของงานคืนเป็น Free** (เพราะ In Review ไม่นับ — ไม่ต้องมีใครกด) |
| ทันที | แจ้ง Reviewer (in-app + Web Push) "มีงานรอตรวจ: <ชื่องาน>" |
| ทันที | การ์ด "งานถัดไป" ขึ้นบนหน้าจอ Graphic (อันดับแรกของคิวพร้อมทำ) + ปุ่ม Start · ถ้าไม่มี → ถาม "แจ้งว่างรับงาน?" (1 คลิก) |
| ขอแก้ | Reviewer กด "ขอแก้" + ความเห็น → Revision · Round+1 · กลับคิวของคนเดิม **บนสุดของงานที่ Priority เท่ากัน** (กติกา: แก้งานเดิมก่อนเริ่มงานใหม่ระดับเดียวกัน — Q5) · แจ้ง Graphic |
| อนุมัติ | Approved → `Status` = Done · แจ้ง PM |

ไม่มีการแสดง "ส่งก่อนกำหนด X ชั่วโมง" รายคนใน MVP — เก็บ timestamp ไว้ทำ Analytics (Future) ที่ต้องอ่านร่วมกับคุณภาพ/รอบแก้ ตามหลักไม่ลงโทษคนทำเร็ว

---

## 9. Proactive Exception Detection (กฎ deterministic)

ตัวตรวจ = time trigger ของ GAS **ทุก 15 นาที เฉพาะวันทำงาน/เวลางาน** · อ่านงานเปิดทั้งหมดรอบเดียว + log ของวันนี้ · เกณฑ์ทั้งหมดอยู่ในชีท Config (ปรับได้ไม่ต้องแก้โค้ด)

| # | สถานการณ์ | เกณฑ์เริ่มต้น (ปรับได้) | แจ้งใครก่อน → Escalate | MVP |
|---|---|---|---|:-:|
| E1 | ถึงเวลาเริ่มงานแล้วยังไม่กด "เริ่มวัน" | เริ่มงาน + 30 นาที | Graphic → +30 นาที Traffic | ✅ |
| E2 | เริ่มวันแล้ว ไม่มี Active และไม่แจ้งว่าง (Unconfirmed) | 45 นาที | Graphic → +30 นาที Traffic | ✅ |
| E3 | แจ้งว่าง/ส่งตรวจแล้ว ยังไม่มีงานถัดไป | 30 นาที | Traffic → +60 นาที COO (accountability ที่ Traffic) | ✅ |
| E4 | Active นานเกินแผนไม่มีอัปเดต | > Estimated × 1.5 หรือ > 3 ชม. ต่อเนื่อง | Graphic ("ยังทำอยู่ไหม / เสี่ยงไม่ทัน?") | ✅ |
| E5 | Blocked ไม่มีเจ้าของ หรือค้างนาน | ไม่มีเจ้าของ = ทันที · ค้าง > 4 ชม.งาน | Blocker Owner → +4 ชม. COO | ✅ |
| E6 | รอตรวจนานเกิน | > 4 ชม.งาน | Reviewer → +4 ชม. COO | ✅ |
| E7 | ไม่ปิดวัน | เลิกงาน + 30 นาที เตือน · 23:00 ระบบปิดให้: Active → Paused (reason `auto-close`) + ธง Unconfirmed วันนั้น | Graphic → สรุปเช้าของ Traffic | ✅ |
| E8 | เสี่ยงไม่ทัน Deadline | ชั่วโมงที่เหลือ > ชั่วโมงทำงานที่เหลือก่อน Due | Graphic (ยืนยัน) → PM | ◐ เริ่มจากแสดงบน Dashboard |
| E9 | ตารางเต็มแต่ไม่มีงานพร้อมทำจริง | Committed ≥ 80% แต่งานพร้อมทำ = 0 | Traffic + PM | Future |
| E10 | งานเสร็จ (Approved) ยังไม่ได้งานถัดไปของ Project | — | — | Future |

- เงียบช่วง 20:00–08:00 และเสาร์–อาทิตย์ (ตามกติกา Web Push เดิม D-060)
- แจ้งเรื่องเดิมซ้ำไม่เกิน 1 ครั้งต่อขั้น (dedupe key = กฎ + งาน/คน + วัน)
- ทุก exception แสดงบนแผง "ต้องจัดการ" ของ Dashboard เสมอ แม้ push ไม่ถึง

---

## 10. End-to-end Workflow

```mermaid
sequenceDiagram
  participant PM
  participant TR as Traffic
  participant G as Graphic
  participant RV as Reviewer
  participant PH as Production Hub
  PM->>PH: สร้างงาน (Project, Estimated, Due, Priority) + ติ๊ก Brief Ready
  PH-->>TR: เข้าคิว "รอ assign"
  TR->>PH: Assign + Scheduled + เรียงคิว (เห็นชั่วโมงว่างรายคน)
  PH-->>G: แจ้ง "ได้งานใหม่"
  G->>PH: เริ่มวัน → Start งานแรก
  G->>PH: (งานด่วน) Start งาน B → A พักอัตโนมัติ
  G->>PH: Blocked: รอไฟล์ลูกค้า
  PH-->>PM: แจ้ง Blocker Owner · capacity ของงานนั้นถูกพัก
  PM->>PH: แก้ Blocker → งานกลับคิว
  G->>PH: ส่งตรวจทันทีเมื่อพร้อม
  PH-->>RV: แจ้งมีงานรอตรวจ · ชั่วโมงที่เหลือคืน Traffic
  PH-->>G: เสนองานถัดไป / ถาม "ว่างรับงาน?"
  RV->>PH: ขอแก้ (Round+1) หรือ อนุมัติ
  G->>PH: ปิดวัน: ยืนยันงานค้าง + Blocker ที่ยังเปิด
```

### วันของ Graphic (My Production)
| ช่วง | หน้าจอ | กดอะไร |
|---|---|---|
| เริ่มวัน | การ์ดสรุป: งานค้างจากเมื่อวาน · คิววันนี้ (Priority/Due/Brief พร้อมไหม) · Blocker ที่ยังเปิด | **"เริ่มวัน"** 1 คลิก (หรือ "เริ่มไม่ได้ — เพราะ…") |
| ระหว่างวัน | บนสุด = งาน Active ใหญ่ ๆ + ปุ่ม Pause / Blocked / **ส่งตรวจ** · ถัดไป = คิวพร้อมทำ (ปุ่ม Start) · งานพัก · งาน Blocked · งานรอตรวจ | 1 คลิกต่อการกระทำ |
| ไม่มีงาน | แถบ "ไม่มีงานพร้อมทำ" + ปุ่ม **"ว่างรับงาน"** | 1 คลิก |
| สิ้นวัน | สรุปอัตโนมัติ: เริ่ม/ส่ง/พัก/ติด วันนี้ · ให้ยืนยันงานค้าง (ทำต่อพรุ่งนี้ / ติดเพราะ…) | **"ปิดวัน"** |
| ได้งานนอกระบบ | ปุ่ม "+ งานที่ได้รับตรง" (ชื่อ, ใครสั่ง, Due) → สร้างเป็นงานของตัวเอง ธง "รอ PM ยืนยัน" | ≈ 20 วินาที |

---

## 11. ผลกระทบต่อ API · Dashboard · Notification

| ส่วน | เปลี่ยนอะไร | ประเภท |
|---|---|---|
| **API (Capacity Board GAS → JSON `doPost` ตรวจ session)** | เพิ่ม: `prodMyBoard`, `prodTransition` (start/pause/resume/block/submit/available/checkin/checkout), `prodReview` (approve/revise), `prodTrafficBoard`, `prodAssign`, `prodResolveBlocker`, `prodOverride`, `prodExceptions` · ทุก action ตรวจสิทธิ์ฝั่ง server (deny-by-default) · ฟังก์ชันภายในลงท้าย `_` | N |
| ของเดิม | `handleAssign_`/relocate/unassign/markDone: **เลิกเขียนชีท** (ปิดด้วย flag เพื่อ rollback ได้) · `getCapacityData_`: อ่าน Notion แทนชีท | R |
| **Dashboard** | หน้า Production Hub มี 3 มุมมองตามสิทธิ์: **My Production** (Graphic) · **Traffic Board** (คิวรอ assign + แถวคน: ชั่วโมงว่าง/Committed/Blocked + สถานะคน) · **รอตรวจ** (Reviewer) · บนสุดทุกมุมมอง = แผง "ต้องจัดการ" (exception) — ตอบ 10 คำถามใน Requirement §11 | N |
| **Notification** | Production Hub เป็น "ต้นทาง" ที่ตัดสินกฎ (D-023) แล้วเขียนเหตุการณ์ลงฟีด · `gem-edge` poll ฟีดนี้เพิ่มอีกแหล่ง ส่ง Web Push (dedupe/quiet hours เดิม) · event ใหม่: `prod_assigned`, `prod_review_requested`, `prod_revision`, `prod_blocked`, `prod_exception` | R (ขยาย D-060 — ต้องอนุมัติ) |
| Review Queue GAS + LINE กลุ่ม | ปิดเมื่อ cutover (แทนด้วย In Review + push) | R |
| Content Planner / Task Hub | ไม่กระทบ | — |

**ความเสี่ยงสำคัญ:** Web Push ตอนนี้มีเครื่องลงทะเบียน 1 เครื่อง · assigned push ยังไม่มีหลักฐานถึงเครื่องคนจริง (Status §10.1) → Exception จะไม่มีผลถ้าทีมไม่เปิด 🔔 → **"Graphic/Traffic/Reviewer ทุกคนเปิด 🔔 แล้ว" เป็นเงื่อนไข Go-live**

---

## 12. Migration & Cutover Plan

| ขั้น | ทำอะไร | ใคร | ออกจากขั้นเมื่อ |
|---|---|---|---|
| 0. อนุมัติ | D-081…D-086 + schema 13 property + ตอบ Q1–Q6 | COO/CEO | อนุมัติครบ |
| 1. Inventory (อ่านอย่างเดียว) | สคริปต์อ่านแถวที่ยังไม่ Done ใน 7 ชีท → จับคู่ Notion ด้วย Job Number/ชื่อ → รายงาน 3 กลุ่ม: ตรงกัน · **อยู่ในชีทแต่ไม่มีใน Notion (= งานล่องหน)** · อยู่ใน Notion แต่ไม่มีในชีท | Claude (สคริปต์) → PM ตรวจ | PM ยืนยันรายการ |
| 2. Backfill | สร้างงานล่องหนใน Notion + ตั้ง Assignee/Scheduled/Estimated ให้งานเปิดทั้งหมด (dry-run ก่อน) | Claude + PM | ทุกงานเปิดมีใน Notion (นับตรงกับชีท) |
| 3. สร้าง MVP | หน้า + API + กฎ + test (หลังผ่าน Mockup + POC-PH1) | Claude | test ผ่าน + COO ดู mockup แล้ว |
| 4. Pilot (2 สัปดาห์) | Graphic 2 คน ใช้ Production Hub อย่างเดียว · **ชีทของ 2 คนนี้ล็อกอ่านอย่างเดียว** · คนอื่นใช้ชีทเดิม · Traffic Board แสดงทั้งสองแหล่งช่วงนี้ | ทีม | ผ่าน Acceptance §14 กับ 2 คน |
| 5. ทั้งทีม (1 สัปดาห์) | ทุกคนเข้าระบบ · `writeToPersonSheet_` ปิด · ห้ามสร้างงานลงชีท (D-080) | ทีม | Go-live checklist ครบ |
| 6. Cutover | ชีททั้ง 7 + Master → Protected/อ่านอย่างเดียว (archive) · ปิด trigger Review Queue · เปิด SOP ทีม | COO | **ภายใน 3 สัปดาห์นับจากวันเริ่ม pilot** |
| Rollback | เปิด flag `writeToPersonSheet_` กลับ + สคริปต์ export งานเปิดลงชีท · Notion ไม่ถูกลบอะไร | Claude | — |

- **ประวัติ 2024–2026 (Q-P3):** ไม่ import เข้า Notion ใน MVP — ชีท Master เป็น archive อ่านอย่างเดียวสำหรับ benchmark
- ห้ามแก้ชีทระหว่างขั้น 4–6 ยกเว้นคนที่ยังไม่อยู่ใน pilot

### Go-live Checklist (ตาม Requirement §13 — วัดได้)
1. งานเปิดใน 7 ชีท = งานเปิดใน Notion (รายงานจับคู่ 0 รายการค้าง)
2. ไม่มีงานซ้ำ (Task ID ไม่ซ้ำ, ชื่อ+Project+Due ไม่ซ้ำ)
3. ทุก Graphic เปิด My Production ได้ + เปิด 🔔 แล้ว (D1 นับเครื่อง ≥ จำนวนคน)
4. PM สร้างงานปกติ/ด่วนได้ ≤ 1 นาที
5. Traffic assign/ย้าย/เรียงคิวได้ และเห็นชั่วโมงว่าง
6. Start / Switch / Blocked / Submit / Available / ปิดวัน ผ่าน e2e + UAT
7. ทุก transition ตรงกับ Task ใน Notion (สุ่ม 20 log เทียบ Notion)
8. Exception E1–E7 ยิงจริงอย่างน้อย 1 ครั้งระหว่าง pilot
9. สิทธิ์ + Audit (override มีเหตุผลทุกครั้ง) ผ่าน test
10. SOP ทีม (กติกา 7 ข้อ) สื่อสารแล้ว
11. ชีทเป็นอ่านอย่างเดียว/ปิดตามแผน

---

## 13. MVP vs Future

| ID | รายการ | ประเภท | MVP? | ประมาณ (วัน, Claude) |
|---|---|---|:-:|:-:|
| PH-1 | Schema 13 property + mapping `Status` อัตโนมัติ | R | ✅ | 0.5 |
| PH-2 | API transitions + Single Active (LockService) + Production Log | N | ✅ | 2 |
| PH-3 | My Production (เริ่มวัน, การ์ด Active, คิวพร้อมทำ, ปุ่ม 7 ปุ่ม, ปิดวัน, งานนอกระบบ) | N | ✅ | 3 |
| PH-4 | Traffic Board (ชั่วโมงแทนแถว, สถานะคน, assign/เรียงคิว, Blocker) | R+N | ✅ | 2.5 |
| PH-5 | รอตรวจ (อนุมัติ/ขอแก้, Round) | R | ✅ | 1 |
| PH-6 | Exception E1–E7 + ชีท Config + แผง "ต้องจัดการ" | N | ✅ | 2 |
| PH-7 | Web Push event ใหม่ (gem-edge + ฟีด) | R | ✅ | 1 |
| PH-8 | Migration: inventory + backfill + read-only + ปิด Review Queue | R | ✅ | 1.5 |
| PH-9 | Override + audit + ตัวชี้วัด "PM แก้แทน" | R | ✅ | 0.5 |
| | **รวม MVP** | | | **≈ 14 วัน** (ประมาณการ) |
| F-60 | Allocation รายวันแบบไม่เท่ากัน | N | Future | — |
| F-61 | Analytics: ส่งกระจุกก่อนเลิกงาน, Estimated vs Reported, Review Wait, Rework Rate, Released Capacity (อ่านร่วมคุณภาพ ไม่จัดอันดับคน) | N | Future | — |
| F-62 | E8 แจ้งเตือนเต็ม · E9 · E10 | N | Future | — |
| F-63 | ปฏิทินลา/วันหยุด | N | Future | — |
| F-64 | Role อื่น (Video Editor, Copywriter) ใช้บอร์ดเดียวกัน — data model รองรับแล้ว เปิดเมื่อ Graphic เสถียร | R | Future | — |
| F-65 | LINE เป็นช่องแจ้งเตือน (F-13) | N | Future | — |
| F-66 | Traffic ขั้นสูง: จำลองผลกระทบงานด่วนต่อคิว (Roadmap Phase 4 / F-31) | N | Future | — |

**ขอบเขต Roadmap:** ทั้งหมดอยู่ใน Phase 2 Priority 4 เดิม · ส่วน Traffic ขั้นสูง (F-66) ยังเป็น Phase 4 · Exception E1–E7 เป็นส่วนจำเป็นของ "Graphic-owned status" จึงอยู่ใน MVP — **ไม่เพิ่ม Phase**

---

## 14. Acceptance Criteria & Test Scenarios

| # | Scenario | ผลที่ต้องได้ | ระดับ test |
|---|---|---|---|
| T1 | Start งาน B ขณะ A Active | A = Paused (switch), B = Active, log 2 แถว, ไม่มี Active ซ้อน | unit + e2e |
| T2 | กด Start 2 แท็บพร้อมกัน | Active เดียว · อีกแท็บได้ข้อความตามจริง | unit (lock) |
| T3 | กดซ้ำ/เน็ตหลุด | ไม่มี transition ซ้ำ (requestId) | unit |
| T4 | ส่งตรวจก่อนวัน Scheduled End | In Review · Submitted At ถูก · Free ของวันที่เหลือเพิ่มเท่าชั่วโมงที่เหลือ · Reviewer ได้แจ้ง · การ์ดงานถัดไปขึ้น | unit + e2e |
| T5 | Blocked ไม่เลือกเหตุผล | ถูกปฏิเสธ (ต้องมีเหตุผล) | e2e |
| T6 | Blocked เหตุ "Brief ไม่ครบ" | Blocker Owner = PM ของ Project · capacity ย้ายไป Reserved-unusable · PM ได้แจ้ง | unit |
| T7 | PM แก้ Blocker | งานกลับ Queued ที่ลำดับเดิม · ไม่ถูกนับ capacity ซ้ำ | unit |
| T8 | ขอแก้ | Round+1 · Revision อยู่บนสุดของ Priority เดียวกัน · Graphic ได้แจ้ง | unit |
| T9 | ไม่กดเริ่มวันถึง +30 นาที | E1 แจ้ง Graphic · +60 นาที แจ้ง Traffic · ไม่แจ้งซ้ำ | unit (เวลาจำลอง) |
| T10 | แจ้งว่างแล้ว 30 นาทีไม่มีงาน | E3 ไปที่ Traffic (ไม่ไปที่ Graphic) | unit |
| T11 | ไม่ปิดวัน | 23:00 Active → Paused (auto-close) · วันนั้นธง Unconfirmed | unit |
| T12 | Graphic พยายามเปลี่ยนสถานะงานคนอื่น | ถูกปฏิเสธที่ server | unit (auth) |
| T13 | PM แก้แทนไม่ใส่เหตุผล | ถูกปฏิเสธ · ใส่แล้ว log มี actor ≠ owner | unit |
| T14 | คนที่ไม่มีสิทธิ์ `production` เปิดหน้า | ถูกปฏิเสธ (deny-by-default) | unit + browser |
| T15 | assign งาน | ไม่มีการเขียนชีท (flag ปิด) · Graphic ได้ push | unit |
| T16 | `Status` เดิมตาม mapping ทุกสถานะ | ตรงตาราง §7.1 · view ของ PM ใน Notion ไม่พัง | unit |
| T17 | Notion ตอบ error ระหว่าง transition | ไม่มี log ครึ่งเดียว · ข้อความแจ้งผลตรงกับจริง | unit |
| T18 | งานรอ render | Pause + เหตุผล background · คนนั้นไม่ขึ้น Unconfirmed · เริ่มงานอื่นได้ | unit |
| T19 | Graphic สร้าง "งานที่ได้รับตรง" ชื่อคล้ายงานที่มี | เตือนงานคล้าย · สร้างแล้วธง "รอ PM ยืนยัน" | e2e |
| T20 | Dashboard ตอบ 10 คำถาม | ทุกคำถามมีตัวเลข/รายการคลิกได้ในหน้าจอเดียว | browser + COO UAT |
| POC-PH1 | เวลาตอบของ Start (GAS + Notion) | **p90 ≤ 3 วินาที** ใน 30 ครั้ง — ไม่ผ่าน → เสนอทางเลือก D1 | วัดจริงบน deployment ทดสอบ |

ชุด test เดิมต้องผ่าน: Capacity Board `auth.test.js`, `leadprojects.test.js`, `statusboard.browser.js`, Task Hub `run-all.sh`, `hub.browser.js`, `check-site-files`

---

## 15. คำถามที่ต้องให้ COO/CEO ตัดสิน (เรียงตามผลกระทบ)
| # | คำถาม | ข้อเสนอของผม | ทำไมสำคัญ |
|---|---|---|---|
| Q1 | **ใครคือ Traffic?** (ตอนนี้ไม่มี Role นี้ · D-005/D-006 ให้ PM คุมคิว/งานด่วน) | **Traffic = Role ใหม่ใน GEM Team Member** ให้ 1 คนถือ (เช่น AD หรือ PM ที่ได้รับมอบหมาย) · PM ยังแทรกงานด่วนของ Project ตัวเองได้ (คง D-006) · CEO ยังกำหนด Creative owner (คง D-005) | ถ้า Traffic ไม่ใช่ PM = เปลี่ยน D-005/D-006 ต้อง supersede |
| Q2 (Q-P1) | ชั่วโมงที่วางแผนได้ต่อวัน + เกณฑ์สี | **6 ชม./วัน** (เผื่องานแทรก/ประสาน) · เขียว < 80% · เหลือง 80–100% · แดง > 100% | ใช้ทุกสูตร capacity |
| Q3 (Q-P2) | ชั้นรีวิว | **ชั้นเดียวภายใน (AD/CD)** ใน MVP · ลูกค้ารีวิวอยู่ฝั่ง PM | กำหนดสถานะ In Review/Revision |
| Q4 | เวลาเริ่ม–เลิกงาน (สำหรับ E1/E7) | 09:00–18:00 จันทร์–ศุกร์ ตั้งรายคนได้ | เกณฑ์ exception |
| Q5 | Revision กลับเข้าคิวที่ไหน + ชั่วโมงแก้เริ่มต้น | บนสุดของ Priority เดียวกัน · 25% ของ Estimated (Traffic แก้ได้) | CEO Concern #1 ข้อ revision |
| Q6 | "Done" ของงานผลิต = อนุมัติภายใน หรือ ส่งลูกค้าแล้ว | **อนุมัติภายใน** · การส่งลูกค้าเป็นงานของ PM | mapping `Status` |
| Q-P4 | วิดีโอใช้ระบบเดียวกันไหม | ใช่ (data model รองรับ) แต่เปิดหลัง Graphic เสถียร (F-64) | ขอบเขต pilot |

---

## 16. Business / Technical Impact & Dependencies

**Business:** PM เลิกอัปเดตสถานะแทน Graphic · เห็นชั่วโมงว่างจริงรายวัน · งานล่องหนจากชีทหายไป (ขั้น Inventory จะบอกตัวเลขจริงครั้งแรก) · ส่งตรวจทันทีคืน capacity · รู้ว่าใครเป็นคอขวด (Graphic / Traffic / PM / Reviewer) อย่างเป็นธรรม · **ต้นทุนการเปลี่ยนแปลง:** ทีมต้องเปลี่ยนนิสัยจากชีท 5–6 ปี → ต้องมี SOP + ช่วง pilot สั้นและมีวันจบ
**Technical:** Notion +13 property · Capacity Board GAS เพิ่ม API + trigger 15 นาที (quota GAS ใช้น้อย) · gem-edge เพิ่มแหล่งฟีด 1 แหล่ง · หน้าใหม่ 1 หน้าใน `site-files.txt` · ปิด Review Queue GAS + `writeToPersonSheet_`
**Dependencies:**
| ขึ้นกับ | ทำไม | สถานะ |
|---|---|---|
| Phase 1 Gate (Status §10.1) | Implementation เป็น NO-GO จนผ่าน | ⬜ ค้าง blocker #1–#4 |
| พิสูจน์ assigned push + onboarding 🔔 | Exception ไร้ผลถ้า push ไม่ถึง | ⬜ |
| หน้า user-admin (Access Management) | ตั้ง Role Traffic/Reviewer + ติ๊ก `production` | ⬜ (Mock ค้าง) |
| อนุมัติ schema Notion | CLAUDE.md: ถามก่อนแก้ schema | ⬜ |
| Q1–Q6 | สูตรและสิทธิ์ | ⬜ |
| D-023 (rules ที่ต้นทาง) | Notification design ใช้หลักนี้ | Proposed — แนะนำอนุมัติพร้อมกัน |

---

## 17. ข้อเสนอแก้เอกสารหลัก (รออนุมัติ — ยังไม่แก้จนกว่า COO อนุมัติ)

### Decision Log
| ID | สถานะที่เสนอ | สาระ |
|---|---|---|
| D-079 | **Accepted** (COO ยืนยัน 2026-12-20) | Graphic เป็นเจ้าของสถานะการทำงานของตัวเอง · PM แก้แทนได้ตามสิทธิ์ + เหตุผล + Audit |
| D-080 | **Accepted** (COO ยืนยัน 2026-12-20) | งานผลิตทุกชิ้นต้องอยู่ใน Production Tasks DB · เลิกสร้างงานลงชีทกราฟิกโดยตรงเมื่อ Production Hub Go-live · ชีทระหว่างเปลี่ยนผ่าน = อ่านอย่างเดียว/รายงาน |
| D-081 | Proposed | **ตอบ Q-A1 / D-008:** ระบบหลัก = Notion Production Tasks DB **ที่ขยาย property** (ไม่สร้าง Allocation DB, ไม่ใช้ D1 เก็บข้อมูลธุรกิจ) · UI = หน้า Hub · backend = Capacity Board GAS · ทบทวนเมื่อ POC-PH1 ไม่ผ่าน |
| D-082 | Proposed | State model §7.1 + mapping `Status` เดิมอัตโนมัติ · ไม่มีสถานะแยกสำหรับ render (ใช้ Pause + เหตุผล) |
| D-083 | Proposed | Single Active Task, Multiple Open Tasks · สลับงาน = พักงานเดิมอัตโนมัติ |
| D-084 | Proposed | Capacity = ชั่วโมงวางแผน (§8.1) · In Review/Blocked ไม่นับ → คืน capacity อัตโนมัติ · เวลาที่รายงานไม่ใช้ประเมินรายคนโดยลำพัง |
| D-085 | Proposed | Exception E1–E7 + เกณฑ์ใน Config · Daily Check-in/Check-out เพื่อ workflow ไม่ใช่ลงเวลา · auto-close 23:00 |
| D-086 | Proposed | Role Traffic (ตาม Q1) — ถ้าไม่ใช่ PM ต้อง supersede ส่วนที่เกี่ยวของ D-005/D-006 |

### Master Design
- §1 นิยาม D-042: เพิ่มว่า Production Hub ใช้ Production Tasks DB เป็นข้อมูลเดียว (D-081)
- §6 Notification: เพิ่มแหล่งฟีดงานผลิต + event 5 ชนิด
- §12 Supporting Specs: เพิ่มไฟล์นี้ (13)

### Feature Backlog
- P-06: เปลี่ยนคำอธิบายเป็น "ดู 13 — MVP PH-1…PH-9" · เพิ่ม F-60…F-66

### Roadmap
- ไม่เปลี่ยน Phase/Gate · §1 Priority 4 ชี้มาไฟล์นี้หลังอนุมัติ

---

## 18. ขั้นถัดไป (ยังไม่ implement)
1. COO ตอบ Q1–Q6 + อนุมัติ/แก้ D-081…D-086
2. Claude ทำ **Mockup 3 มุมมอง** (My Production · Traffic Board · รอตรวจ) ด้วยข้อมูลสมมติ → Artifact ส่วนตัว + ภาพหน้าจอ
3. หลัง Phase 1 Gate ผ่าน: POC-PH1 (วัดความเร็ว) → Inventory ชีท (อ่านอย่างเดียว) → Implementation ตาม §13
