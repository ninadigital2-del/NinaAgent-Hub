# GEM Task Hub — A. Existing System Audit

**สถานะ:** Draft รออนุมัติ · **วันที่ตรวจ:** 2026-12-01
**ขอบเขตที่ตรวจได้จริง:** repository `ninadigital2-del/NinaAgent-Hub` (branch `main` ณ commit `f31001d`) และ Notion schema ของ GEM Team Member, Tasks, Projects ผ่าน Notion connector (อ่านอย่างเดียว)

> ทุกข้อในเอกสารนี้มาจากสิ่งที่เปิดดูจริง ข้อที่ตรวจไม่ได้อยู่ในหัวข้อ 8 "Blockers"

---

## 1. Current Architecture (ตามที่พบใน repo)

| ชั้น | สิ่งที่มีอยู่ | หลักฐาน |
|---|---|---|
| Hub frontend | Static HTML/CSS/JS (ไม่มี framework) deploy ขึ้น **GitHub Pages** จาก root ของ repo ทุกครั้งที่ push `main` | `index.html`, `app.js`, `style.css`, `.github/workflows/deploy.yml` |
| เครื่องมือแต่ละตัว | แต่ละตัวเป็น **Google Apps Script (GAS) web app แยกโปรเจกต์** Hub เปิดใน iframe (`loadToolInFrame`) หรือเปิดแท็บใหม่บนมือถือ (`openToolAdaptive`) | `index.html` sidebar |
| หน้า static ใน Hub | `content-planner.html`, `content-performance.html` เป็นหน้า static ใน repo เรียก GAS backend ด้วย `fetch` POST แบบ `text/plain` เพื่อเลี่ยง CORS preflight | `content-planner.html:769` |
| Data หลัก | **Notion** (Tasks, Projects, Brands, Contacts, GEM Team Member, Scope Baseline, Service Type) | `GEM_Capacity_Board/Code.js` |
| Data รอง | Google Sheets (Graphic capacity ต่อคน, Content Planner `Content`/`FollowUps`, Hub access log) | `Content_Planner_GAS/Code.gs`, `NinaAgent_Hub/Code.gs` |
| Secrets | เก็บใน **Script Properties** ของแต่ละ GAS (`NOTION_API_KEY`, `NOTION_TOKEN`, `GEMINI_API_KEY`) ไม่พบ secret ใน frontend | grep ทั้ง repo |
| Automation อื่น | Make.com scenarios (blueprint ใน repo), LINE Lead Follow-up SLA | `Agent แจ้งเตือน/*.blueprint.json`, view "🤖 Make.com Edits" ใน Tasks DB |

## 2. Notion Schemas ที่เกี่ยวข้อง (ตรวจแล้ว)

**GEM Team Member** (`092e35e9…`) — แหล่งเดียวที่ map คน ↔ email ↔ LINE ได้
`Name` (title) · `ชื่อเล่น` · `Email` · `Role` (multi: CEO, COO, PM, Creative, Graphic Designer, …) · `Active` · `LINE_Identities` (relation) · `Bot Inbox Project` (relation → Projects) · `Web Approval Code`

**Tasks** (`2e69dccd…c7d5`) — Production & Deliverables
`Name` · `Task ID` (auto-increment) · `Status` (Not started / In progress / Pending / Done) · `Project` (relation) · `Owner` (rollup จาก Project.Owner) · `Work By` (multi-select ชื่อคน) · `Graphic Assignee` (select) · `Due Date` · `Reminder Date` · `Priority` (Low/Medium/High) · `Task Type` (Internal/Client/External) · `Work Type` · `Notes` · `Billed` · `Financial Risk` · `Parent item`/`Sub-item`

**Projects** (`2e69dccd…6e72`)
`Project Name` · `Brand` (relation → Brands `collection://2eb9dccd-181d-80de-bb97-000b71806eef`) · `Company` (rollup ผ่าน Contacts) · `Owner` (multi-select "PM - ชื่อเล่น") · `Status` · `Lead Status` · `Deadline` · `Priority` (Low/Medium/High/Urgent) · `Tasks` (relation)

## 3. Reusable Components

| ของเดิม | นำมาใช้กับ Task Hub อย่างไร |
|---|---|
| `notionFetch()` + pattern การ query แบบ paginate (`queryAllNotionDatabasePages_`) | ใช้แนวทางเดียวกันใน Task Hub API (คัดลอกฟังก์ชันเล็กๆ มา ไม่ import ข้ามโปรเจกต์) |
| GEM Team Member DB | ใช้เป็น **ตาราง identity กลาง**: Owner/Created By = relation ไปที่นี่ และใช้ `Email` ตรวจสอบตัวตน |
| Brands DB / Projects DB | ใช้เป็น relation ของ Company/Brand และ Related Project |
| Hub shell (`openToolAdaptive`, iframe auto-height ผ่าน `postMessage`) | Task Hub เป็นหน้า static ใหม่ใน Hub ใช้ pattern เดียวกับ Content Planner |
| `fetch` แบบ `text/plain` ไป GAS | ใช้ pattern เดิม ไม่ต้องตั้ง CORS proxy |
| HMAC-signed client link ของ Content Planner (`clientSig`) | ใช้แนวคิดเดียวกันตอนออก session token ฝั่ง server |
| Router discipline ของ Capacity Board (`Router.js`: doGet/doPost มีที่เดียว) | ใช้กฎเดียวกันในโปรเจกต์ใหม่ |

## 4. Existing Workflows ที่เกี่ยวกับ Commitment

1. **Meeting Agent** → แยก Project/Task จากประชุม แล้วสร้างใน **Tasks DB** (Task ไม่มี Project ไปอยู่ "Bot Inbox Project" ของ PM)
2. **Capacity Board** → PM สร้าง/assign Task ให้ Graphic และ sync Sheet ↔ Notion
3. **PM Task Status Board** → bulk update Status ของ Tasks
4. **Content Planner FollowUps** → งานค้างผูกกับคอนเทนต์ แยกฝั่ง Us/Client เก็บใน Google Sheet (**implement แล้ว** ใน `Content_Planner_GAS/Code.gs`)
5. **Notion views ของ COO** → "🚨 COO Weekly Briefing", "⚠️ Tasks ไม่มี Deadline", "📥 Inbox — งานไม่มี Due Date (อ้อ/ยู้)", "🔔 ต้องเริ่มเตรียมงาน" — คือ accountability แบบ manual ที่ Task Hub จะมาแทนในส่วน commitment

## 5. Potential Duplication (ต้องระวัง)

| จุดซ้อน | ข้อเสนอ |
|---|---|
| Tasks DB มี `Status`, `Due Date`, `Reminder Date`, `Priority` อยู่แล้ว | Task Hub **ไม่เก็บ** งานผลิต ใช้ relation `Related Tasks` ชี้ไปแทน (R10) |
| Content Planner FollowUps = งานค้างระดับคอนเทนต์ | V1 **ไม่ย้าย ไม่ซ้ำ** Phase 4 ค่อยดึงมาแสดงแบบอ่านอย่างเดียวใน Morning Board |
| Bot Inbox Project ของ Meeting Agent | ยังใช้ต่อสำหรับ Task ผลิต; Commitment จากประชุมจะเข้า Task Hub ใน Phase ถัดไป |
| Priority มี 2 ชุด (Tasks: Low/Medium/High · Projects: +Urgent · Brief: Normal) | Task Hub ใช้ Low/Normal/High/Urgent ตาม brief และบันทึกใน Decisions ว่าตั้งใจต่างจาก Tasks |
| Owner เป็น text ชื่อเล่นหลายรูปแบบ ("PM-อ้อ", "PM - อ้อ") | Task Hub ใช้ **relation ไป GEM Team Member** เท่านั้น ไม่ใช้ text |

## 6. Technical Constraints

- **GAS quotas:** URL Fetch 20,000 ครั้ง/วัน (consumer) · script runtime 6 นาที/ครั้ง · trigger รวม 90 นาที/วัน (consumer) — พอสำหรับทีมขนาดนี้
- **Notion API:** ประมาณ 3 requests/วินาที ต่อ integration · query ได้ทีละ 100 แถว → Morning Board ต้อง cache สั้นๆ
- **GAS web app ไม่มี custom headers/status code** → ต้องส่ง error ใน JSON body เสมอ (pattern เดิมทำแบบนี้อยู่แล้ว)
- **`Session.getActiveUser()` ใช้ไม่ได้กับ executeAs=USER_DEPLOYING เมื่อผู้ใช้เป็นบัญชี gmail ทั่วไป** → ต้องยืนยันตัวตนด้วยวิธีอื่น (ดู Architecture §5)
- `appsscript.json` ของ Capacity Board ตั้ง timezone เป็น `America/New_York` → โปรเจกต์ใหม่ต้องตั้ง `Asia/Bangkok`
- `GEM_Capacity_Board/Code.js` ยาว 4,437 บรรทัด และมีประวัติ route หายจากการ paste ทับ → **ไม่ควรเพิ่ม Task Hub เข้าไปในโปรเจกต์นี้**

## 7. Security Risks (พบในระบบเดิม — ไม่อยู่ในขอบเขตแก้ของ V1 แต่ต้องรู้)

| ระดับ | ความเสี่ยง | หลักฐาน |
|---|---|---|
| สูง | Capacity Board deploy เป็น `ANYONE_ANONYMOUS` + `USER_DEPLOYING` และ `doPost` รับ `deletePermanent`, `deleteNotion`, `editNotion` **โดยไม่ตรวจตัวตน** ใครมี URL ก็ลบ/แก้ Task ใน Notion ได้ | `GEM_Capacity_Board/appsscript.json`, `Router.js` |
| สูง | URL ของ GAS ทุกตัวอยู่ใน `index.html` ที่เป็น public GitHub Pages | `index.html` |
| กลาง | Content Planner เป็น `ANYONE_ANONYMOUS`; ฝั่ง team mode ไม่มีการยืนยันตัวตน (มีแค่ client link ที่ลงลายเซ็น) | `Content_Planner_GAS/appsscript.json` |
| ต่ำ | Hub access log บันทึกผู้ใช้เป็น "Anonymous" ทั้งหมด จึงใช้ audit ไม่ได้ | `NinaAgent_Hub/Code.gs` |

**ผลต่อ Task Hub:** ห้ามใช้ pattern "URL ลับ = สิทธิ์" ของระบบเดิม Task Hub ต้องตรวจ identity ฝั่ง server ทุก request ตั้งแต่ COO Pilot (brief §11)
**ข้อเสนอแยก:** ทำ hardening ให้ Capacity Board และ Content Planner เป็นงานแยกต่างหาก ไม่ผูกกับ Task Hub

## 8. Blockers (ตรวจไม่ได้ — ห้ามถือว่าตรวจแล้ว)

| # | เรื่อง | ผลกระทบ | ต้องการจากใคร |
|---|---|---|---|
| B1 | **Hermes** — อัปเดต 2026-12-01: รันบน MacBook Air M5 ของ COO (อาจย้ายไปเครื่องที่เปิดตลอดเวลา) · ยังไม่ทราบวิธีเพิ่ม tool (HTTP / MCP / script) | ออกแบบแบบ host-independent แล้ว (ADR-005) เหลือรายละเอียดวิธีต่อ | COO: Hermes เพิ่ม tool แบบไหน |
| B2 | Deployment จริงของ GAS แต่ละตัว (access mode ปัจจุบัน, เจ้าของบัญชี) — เห็นแค่ไฟล์ใน repo | อาจต่างจาก production | ผู้ดูแล GAS |
| B3 | ~~บัญชี Google ของทีมเป็น Workspace หรือ gmail~~ **ปิดแล้ว 2026-12-01: gmail ทั่วไป** → ใช้ ADR-004 ตามเดิม | — | — |
| B4 | Schema ของ Brands, Companies, Contacts — เห็นแค่ผ่าน relation/rollup ยังไม่ได้ fetch ตรง | relation Company/Brand อาจต้องปรับ | ตรวจเพิ่มได้ทันทีเมื่ออนุมัติ |
| B5 | ~~Notion integration~~ **ตัดสินแล้ว 2026-12-01: สร้างใหม่ "GEM Task Hub API"** รอ COO สร้าง | — | COO |
| B6 | Google Cloud OAuth Client ID สำหรับ Google Sign-In | จำเป็นถ้าเลือกแนวทาง login ที่เสนอ | ผู้ดูแลบัญชี Google |
| B7 | Meeting Agent ใน production ตรงกับโค้ดใน repo หรือไม่ | Phase Meeting Agent integration | ผู้ดูแล |
