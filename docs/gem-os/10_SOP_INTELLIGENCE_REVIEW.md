# 10 — SOP Intelligence: Company-Level SOP + Pitching (Technical Review)

> **Supporting spec** — Master Design ชนะเมื่อขัดกัน · สถานะ: **D-068 Accepted (design) 2026-12-13 — ใช้ Lead Status เป็นตัวระบุ Pitch · ผู้เคาะราคา = CEO · Go/No-go รอระบุ** (ยังไม่เปลี่ยน Approved Decisions · ยังไม่เริ่ม implementation) · ตรวจ 2026-12-13
> ที่มา: คำสั่ง "SOP Intelligence Update" (Pitching & Proposal Development SOP — Draft v1.0 ใน Company-Level SOPs) · ตรวจจาก Notion จริง (อ่านอย่างเดียว) + source code ใน `main`
> หลักการ: **Reuse before build** — ไม่สร้าง SOP Database / Workflow Engine ใหม่ · North Star: Zero Invisible Work

## 0. สรุปผู้บริหาร
- **ทำได้โดยไม่สร้างระบบใหม่:** อ่าน SOP จาก Notion โดยตรง (2 ฐานเดิม) แล้วเลือก SOP ตามบริบท · ต้องแก้ D-047 หนึ่งจุด (เดิมผูก SOP ผ่าน Service Type เท่านั้น → ให้เลือกจาก Company-Level SOP ได้ด้วย)
- **ความเสี่ยงใหญ่สุดคือโควตา QT:** สูตรโควตาใน Scope Baseline นับ "ทุก Task ของทุก Project ที่ผูกกับบรรทัด QT" (ยกเว้น Project Management / Operation) → งาน Pitch ที่ผูกบรรทัดส่งมอบจะกินโควตาลูกค้าทันที · ป้องกันได้ด้วยกติกา + guard ฝั่ง server โดยไม่ต้องแก้ schema Notion
- **ยังไม่มีอะไรบล็อก:** D-049 ข้อ 5 อนุญาต SOP สถานะ Draft อยู่แล้ว (Pitching SOP เป็น Draft ใช้ได้)
- **ที่ยังยืนยันไม่ได้:** ว่า Notion integration ของ Meeting Agent ถูกแชร์เข้า SOP Library หรือยัง (ต้องทดสอบ 1 ครั้ง — §1)
- **ไม่กระทบ milestone ปัจจุบัน:** งานนี้ต่อท้ายข้อ "SOP แนะนำขั้นตอน" ใน Roadmap เดิม (D-047/D-049) หลัง Persistent Draft และ Acceptance ของ Phase 1 · ประมาณ 3–4 วัน (เดิม P-10 ≈ 1.5 วัน)

## 1. SOP schema และ Notion API access (ตรวจจริง)
| ฐาน | แถว | Status | ความสัมพันธ์ |
|---|---|---|---|
| **Service Type SOPs** | 11 | Draft 9 · Review 2 · **Active 0** | `Service Type` (relation → ฐาน Service Type, 1 SOP ต่อ 1 Service Type) · property: Criticality, Department, Owner (มีค่าแค่ 2 จาก 11), Status |
| **Company-Level SOPs** | 13 | Active 12 · **Draft 1 (Pitching)** | `Related Service Type` (relation → ฐาน Service Type เดียวกัน) · property: SOP Type, Scope (tag), Objective, Department (Owner), Version, Status (Draft/Review/Active/Archived) |
| **Service Type** | 11 | — | ไม่มีค่า "Pitching" — Pitching SOP ยังไม่ผูก Service Type ใด |

- **เนื้อหา SOP อยู่ใน body ของหน้า** (Core Steps, Critical Points, ตาราง AI Task Recipe) ไม่ใช่ property → ต้องอ่านผ่าน blocks API (หน้าเดียว ≈ 3–10 requests รวมแถวตาราง) หรือ fetch markdown
- **AI Task Recipe มีแล้วเฉพาะ Pitching SOP** (PIT-01…PIT-12: Key · Suggested work · Trigger/Level (Core/Conditional) · Destination (Task Hub/Production) · Role · Definition of Done) · Service Type SOP ทั้ง 11 ยัง **ไม่มี** recipe (ตาม AI Task Recommendation Standard ที่ยังเป็น Draft)
- **Access:** Meeting Agent เรียก Notion API ด้วย `NOTION_API_KEY` อยู่แล้ว และอ่านฐาน Service Type ได้จริง (`getServiceTypeOptions_`) · **ยืนยันแล้ว 2026-12-16 (sopProbe):** integration ถูกแชร์เข้า SOP Library แล้ว — อ่านได้ทั้ง 2 ฐาน (Company-Level 13 แถว: Active 12 / Draft 1 · Service Type 11 แถว: Draft 9 / Review 2) และอ่าน body ของ Pitching SOP ได้ (60 blocks, มีตาราง) · วิธียืนยัน: เพิ่ม action อ่านอย่างเดียว `sopProbe` รายงานแค่จำนวนแถว/สถานะ (ไม่ส่งเนื้อหา) แล้ว COO กดครั้งเดียว — ถ้าไม่ผ่านให้เพิ่ม connection ที่หน้า SOP Library (ไม่ใช่การเปลี่ยน schema)
- **ความสด:** อ่านจาก Notion ทุกครั้งที่ใช้ แต่แคชสั้น ๆ (CacheService ≈ 10 นาที, คีย์ = page id + `last_edited_time`) เพื่อไม่ชนโควตา UrlFetch · ไม่เก็บสำเนา SOP ที่ใดถาวร

## 2. รองรับ Company-Level SOP ร่วมกับ Service Type SOP
ใช้ **2 ขั้น ไม่เพิ่มฐานข้อมูล:**
1. **เลือก SOP (ถูก/เร็ว):** server ดึง "แคตตาล็อก" จาก 2 ฐานเดิม — ชื่อ, ประเภท, Objective, Scope tag, สถานะ, Service Type ที่ผูก (≈ 24 แถว, ไม่รวม body) → ส่งให้ AI พร้อมบริบทงาน (ข้อความ, แบรนด์, Project, Service Type) → AI ตอบ **รหัส SOP 0–2 ตัว + เหตุผลสั้น ๆ** · server ตรวจว่ารหัสอยู่ในแคตตาล็อกจริงเท่านั้น
2. **อ่านและเสนอ (เฉพาะที่เลือก):** ดึง body ของ SOP ที่เลือก → แยก Core Steps / Critical Points / ตาราง Recipe → AI เสนอรายการ **โดยอ้างรหัส recipe (เช่น PIT-05)** · server ตรวจว่ารหัสมีจริง, ตัดเกินเพดาน (ค่าเริ่มต้น 5–8), กันซ้ำกับงานเดิมใน Project
- **เลือกตามบริบท ไม่ใช่ Service Type อย่างเดียว:** ตัวอย่าง "Pitching สำหรับ Event" → เลือก Pitching SOP (หลัก) และอ่าน Event SOP เป็น **ข้อมูลอ้างอิงของเนื้อหา Pitch เท่านั้น** ห้ามแตกขั้นตอนจัดงานจริง (ก่อนลูกค้าอนุมัติ) · ผู้ใช้เห็นและเปลี่ยน "บริบทงาน" ได้บนการ์ด: **ก่อนขาย (Pitch)** / ส่งมอบ — AI เสนอค่าเริ่มต้น, คนยืนยัน
- **แยกประเภทรายการ:** Mandatory (Core) / Conditional (ต้องมี trigger) / Checklist (ลงรายละเอียดงานเดียว) / Recurring (เป็น checklist หรือตั้งงานประจำ ไม่แตกเป็น Task ครั้งเดียว — D-049 ข้อ 3) · ใช้ระดับที่เขียนใน recipe ของ SOP · ถ้า recipe ไม่ระบุ → ถือเป็น Conditional และไม่ติ๊ก
- **แสดงแยก 2 กลุ่ม** ตาม D-047: "ลูกค้าสั่ง" (จาก QT/บรีฟ ติ๊กไว้) กับ "AI แนะนำตาม SOP" (ไม่ติ๊ก) + เหตุผล trigger ต่อรายการ

## 3. Project Workflow ปัจจุบันสำหรับ Pitching ก่อนมี QT
| หัวข้อ | สถานะจริงในระบบ |
|---|---|
| สร้าง Project | ต้องมี ชื่อ · Brand · PM Owner · **Service Type** — ถ้าไม่เลือกระบบ **ใช้ "Content / Graphic Design Production" เป็นค่า fallback** (`createNotionProject_`) → Pitch ที่ไม่ได้เลือกจะถูกจัดเป็นงานผลิตทั่วไป |
| QT / Scope Item | เป็น **ตัวเลือก** — D-045 อนุญาต "ยืนยันว่าไม่มี QT" → Pitch ก่อนมี QT สร้างได้แล้ววันนี้ |
| งานผลิต (Graphic/Content/Video) | เข้า Production Tasks ผูก Project · ไม่ใส่ผู้รับ → ขึ้นคิว "งานรอ assign" ของ Capacity Board (ไม่เขียนชีทกราฟิก) |
| งานประสาน (PM/ติดตาม) | เข้า Task Hub ได้โดยไม่ต้องมี Project/Brand |
| ภาระงานใน Capacity Board | เห็นเหมือนงานทั่วไป (ตามผู้รับ/วันกำหนด) — **ยังไม่มีเครื่องหมายแยก "ก่อนขาย"** ใน Capacity Board (ดู §6 ข้อเสนอ) |
| ผล Pitch Win/Lose | ยังไม่มี flow — Win → Project Execution ตามระบบเดิม (สร้าง/ผูก QT เอง) |
| **ยังไม่ยืนยัน** | ว่าฐาน Projects มี property "Tags" / สถานะ "Pitching" ที่ใช้ได้หรือไม่ (โค้ดปัจจุบันไม่ได้เขียน) |

## 4. ป้องกันการนับโควตาผิดประเภท
**ต้นเหตุ (จากสูตรจริง):** โควตา = สูตร Scope Baseline นับ *ทุก Task ของทุก Project ที่ผูกกับบรรทัด QT* (ไม่รวมงาน Project Management / Operation) · หน้าจอ Capture **แค่อ่านค่า** แล้วบวกแถวที่กำลังจะสร้าง → ถ้า Pitch ผูกบรรทัดส่งมอบ งาน Pitch จะถูกนับเข้าโควตาลูกค้าทันที และโควตา "หายก่อนได้งาน"

**ชั้นป้องกัน (เรียงตามความเสี่ยงที่ลดได้ ไม่ต้องแก้ schema Notion):**
1. **กติกา (ไม่ใช้โค้ด):** Pitch ใช้ **Project แยก** ไม่ผูก Scope Item ใด ๆ → สูตรไม่เห็นงานเหล่านี้ · ใช้ได้วันนี้ด้วยทางเลือก "ไม่มี QT" (D-045)
2. **Guard ฝั่ง server (โค้ดเล็ก):** การ์ดที่ตั้งบริบท "ก่อนขาย" → ซ่อน/ปิดช่องเลือก QT และแผงโควตา, แสดง "งาน Pitch — ไม่นับโควตา QT" · `meetingCreate` **ปฏิเสธ** ถ้าบริบท Pitch แต่มี Scope Item (ตรวจที่ server ไม่ใช่แค่ UI) · และเตือนเมื่อเลือก Project เดิมที่ผูก QT อยู่แล้ว (งานจะถูกนับ)
3. **Win → ส่งมอบ:** สร้าง/ผูก **Project ส่งมอบใหม่** ที่มี Scope Item ตาม workflow เดิม (ไม่ย้ายงาน Pitch ที่ทำไปแล้วเข้าโควตาโดยอัตโนมัติ) · ถ้า COO ต้องการให้งาน Pitch ที่ชนะนับเป็นส่วนหนึ่งของส่งมอบ ให้ตัดสินใจเป็นรายกรณี (คน ไม่ใช่ AI)
4. **ทางเลือกที่ไม่แนะนำตอนนี้:** แก้สูตร Scope Baseline ให้ข้าม Project ที่เป็น Pitch (= เปลี่ยน schema/สูตรใน Notion → ต้องถาม COO และเสี่ยงกระทบรายงานเดิม) · เชื่อมกับ F-43 (Scope Item ใน Tasks DB) ไว้พิจารณาภายหลัง

## 5. Minimum Viable Implementation (ไม่เพิ่ม Phase)
| # | งาน | ที่ | ขนาด |
|---|---|---|---|
| 1 | `sopProbe` + อ่านแคตตาล็อก 2 ฐาน (read-only, cache) | Meeting Agent GAS | 0.5 วัน |
| 2 | อ่าน body SOP → แยก Core Steps / Critical Points / Recipe (parser ทนต่อตารางว่าง/ไม่มี recipe) | Meeting Agent GAS | 1 วัน |
| 3 | Prompt 2 ขั้น (เลือก SOP → เสนอตาม recipe) + validator (รหัสต้องมีจริง, เพดาน, ไม่ meta-step, ไม่ซ้ำ Project เดิม) | Meeting Agent GAS | 1 วัน |
| 4 | UI การ์ด: ตัวเลือกบริบท (ก่อนขาย/ส่งมอบ), กลุ่ม "AI แนะนำตาม SOP" (ไม่ติ๊ก), เหตุผล trigger, guard โควตา | Task Hub | 1 วัน |
| 5 | Tests: บริบท 4 กรณีของ Pitching SOP §8 (แคมเปญใหม่ครบวงจร / ขอ QT อย่างเดียว / แก้หน้าเดียว / ผล Win-Lose-Pending), ไม่แตก SOP ทั้งชุดเมื่อแก้ชิ้นเดียว, guard โควตา, prompt injection ใน SOP body | — | รวมในข้างบน |
- **Human review & confirm ก่อนสร้างทุกครั้ง** · AI เสนอเท่านั้น (Read / Draft / Recommend) · ไม่เปลี่ยนสถานะ SOP · ไม่มี dependency engine / auto due date (ตาม SOP §7)
- **ต้อง re-paste:** Meeting Agent (ไฟล์ใหม่ + `MeetingAnalyze.js`) และ Task Hub หน้าเว็บ (GitHub Pages) · Task Hub API ไม่ต้อง (ถ้ากติกาโควตาใช้เฉพาะ Meeting Agent) — ยืนยันตอนลงมือ

## 5.1 SOP ที่ไม่มี AI Task Recipe (ยืนยันแล้ว — ไม่ต้องรอแก้ SOP ครบ)
**Recipe เป็นส่วนเสริม ไม่ใช่เงื่อนไขบังคับ** ตาม D-047 (อ่าน Core Steps · Critical Points เป็น checklist) และ D-049 ข้อ 5 (SOP สถานะ Draft ใช้ได้) — ปัจจุบันมี Recipe เฉพาะ Pitching SOP แต่ Service Type SOP อีก 11 ฉบับใช้งานได้ทันทีด้วยกติกานี้:
| มี Recipe? | AI ทำอะไร | หมายเหตุ |
|---|---|---|
| มี (เช่น PIT-01…12) | เสนอตาม Recipe: รหัส · Core/Conditional · ปลายทาง · บทบาท | validator ตรวจรหัสต้องมีจริง |
| **ไม่มี / ตารางว่าง** | เสนอจาก **Core Steps** เป็นกลุ่ม "AI แนะนำตาม SOP" (ไม่ติ๊กเป็นค่าเริ่มต้น, ป้าย "จาก Core Steps — ไม่มี Recipe") · **Critical Points** ใส่เป็น checklist ในรายละเอียดงาน ไม่แตกเป็น Task | ปลายทาง Task Hub/งานผลิต ใช้กติกา work type เดิม (`effectiveTarget`) · ไม่มีระดับ Core/Conditional → ถือเป็นข้อเสนอทั้งหมด ผู้ใช้ติ๊กเอง |
| ไม่มี Core Steps เลย | ไม่เสนอ และบอกว่า "SOP นี้ยังไม่มีขั้นตอนให้ AI อ่าน" (ไม่เดา) | |
guardrail ของ D-049 ใช้เหมือนกันทุกกรณี: เสนอเฉพาะตอนสร้าง Project ใหม่หรือกด "แนะนำขั้นตอน" · ไม่เสนอ meta-step · ขั้นตอนต่อเนื่อง = checklist · Human review ก่อนสร้าง · **ไม่ต้องมีการตัดสินใจใหม่ ไม่ต้องแก้ Notion**
Test ที่ต้องมีตอนลงมือ: SOP ไม่มีตาราง Recipe · ตาราง Recipe ว่าง · ไม่มี Core Steps · ผลลัพธ์ต้องไม่ error และไม่เกินเพดาน

## 6. ผลกระทบต่อ D-047 / D-049 และ Milestones
| รายการ | ผล |
|---|---|
| **D-047** ("อ่าน Core Steps ของ SOP ที่ผูกกับ Service Type") | ต้องขยายให้เลือกจาก Company-Level SOP ได้ → **D-068 (Accepted — design)** · ไม่แก้แถวเดิม |
| **D-049** (5 ข้อ) | ใช้ต่อได้ทั้งหมด — ข้อ 1 (เสนอตอนสร้าง Project ใหม่/กดแนะนำ), 2 (ไม่มี meta-step), 5 (Draft ใช้ได้) ตรงกับ guardrail ใน Pitching SOP · ข้อ 4 (Marketplace) ไม่เกี่ยว |
| **D-045 / D-046 / D-050 / D-057** (Project, QT, โควตา) | ไม่เปลี่ยน — เพียงเพิ่มบริบท "ก่อนขาย" ที่ปิดโควตา |
| **Capacity Board** | งานผลิต Pitch ขึ้นคิว "งานรอ assign" และภาระงานตามปกติ → ตรงกับข้อกำหนด "แสดงภาระงานก่อนขาย" · ข้อเสนอ: ใช้ชื่อ Project ขึ้นต้น `[Pitch]` เพื่อแยกในมุมมอง (ไม่ใช่การเปลี่ยน schema) |
| **Milestones** | ไม่ขยับ Priority ปัจจุบัน: Persistent Draft → Acceptance Phase 1 → SOP Intelligence · ไม่เพิ่ม Phase · เนื้อหา SOP ที่ต้อง COO: อนุมัติ Pitching SOP (Draft→Active/Review) และเพิ่ม Recipe ให้ Service SOP แรก (Event & Roadshow / Influencer & KOL) |

### 6.1 SOP Implementation Gate (ชี้แจง — กัน circular dependency)
**Gate = Core Capture Acceptance** เท่านั้น คือ (1) Persistent Draft ปิด (Deployed + COO ลองจริงผ่าน) และ (2) Intelligent Capture acceptance ของหน้า "ให้ AI อ่าน" (งานผลิตขึ้นคิว "งานรอ assign" จริง ฯลฯ) · **ไม่ได้หมายถึงการปิด Phase 1 ทั้งหมด** — LINE (B-4), staging/rate limit (S-1), Permission Matrix (B-6), Web Push 4 แพลตฟอร์ม และ POC ลายมือ/PDF/เสียง (B-7) ไม่ใช่เงื่อนไขของ SOP Intelligence เพราะ SOP Intelligence เป็นส่วนของ Capture เอง · ไม่เพิ่ม Phase และไม่เปลี่ยน Priority/Roadmap

## 7. คำตอบของ COO (2026-12-13)
1. อนุมัติ D-068 ✅
2. Pitch = Project แยกไม่ผูก QT · Win → สร้าง Project ส่งมอบใหม่ ✅
3. **ผู้เคาะราคา = CEO** · **ผู้อนุมัติ Go/No-go = CEO** ✅ (COO ตอบ 2026-12-16, D-075) — งานอนุมัติ Go/No-go กำหนดผู้รับผิดชอบเริ่มต้นเป็น CEO
4. ใช้ฟิลด์ **Lead Status** ของ Project (ค่า: Lead - Initial Brief / Planning / Awaiting Presentaion / Presented / Pending Decision / Won / Lost) เป็นตัวระบุ Pitch แทน prefix `[Pitch]` — ไม่แก้ schema · ก่อนลงมือต้องเช็กว่าทีมใช้ฟิลด์นี้ความหมายเดียวกันอยู่แล้ว
5. แชร์ SOP Library ให้ integration แบบอ่านอย่างเดียว ✅ (ต้องทำก่อนทดสอบจริง)

## 8. สิ่งที่ยังไม่ได้ทำ/ไม่ได้ตรวจ
- ไม่ได้ทดสอบการเรียก Notion API จากฝั่ง Apps Script ไปยัง SOP Library (ตรวจได้เฉพาะผ่านเครื่องมืออ่านอย่างเดียวในรอบนี้)
- ไม่ได้ตรวจสูตรใน Scope Baseline โดยตรง — ใช้คำอธิบายที่บันทึกไว้ใน `MeetingQuota.js` (D-057, COO ตรวจ 2026-12-08)
- ไม่ได้ตรวจว่า Projects มี property Tags/สถานะ Pitching
