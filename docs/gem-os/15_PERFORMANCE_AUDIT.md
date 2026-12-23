# 15 — Performance Audit & Benchmark Plan (NinaAgent Hub)

> **สถานะ:** Draft for review · 2026-12-21 · **ทำเฉพาะ Audit และ Benchmark Plan** (ไม่แก้ production code / ไม่เปลี่ยน architecture / ไม่เพิ่ม Phase)
> **รอ:** Independent Review → COO Approval ก่อนเริ่ม Quick Win ใด ๆ
> **อ่านแล้ว:** Master Design, Roadmap, Decision Log (main ถึง D-078), Project Status (2026-12-20) และเอกสาร Production Hub / PM Workspace (13, 14, D-079…D-092 บน branch ที่ยังไม่ merge)
> **ไม่พบใน repo:** "GEM Engineering Kit" — ไม่มีไฟล์ชื่อนี้ใน `main` หรือ branch ใด → ใช้กติกาใน `CLAUDE.md` + skill `ninaagent-ui-rules` แทน (ถ้ามีไฟล์จริง ขอให้แนบมาเพื่อตรวจซ้ำ)
>
> **สัญลักษณ์:** **[F]** = ข้อเท็จจริงจาก source code (มีไฟล์:บรรทัด) · **[H]** = สมมติฐาน/ประมาณการ ต้องวัดด้วย Benchmark ก่อนเชื่อ

---

## 0. สรุปสำหรับผู้บริหาร

**คำตอบตรง ๆ:** ทำ 10X ได้จริงใน **3 workflow** (สลับกลับมาที่ module เดิม, ดูงานหลังบันทึก, โหลดข้อมูลซ้ำ) แต่ **ไม่ได้ 10X ทุกจุด** — การเรียก Apps Script แต่ละครั้งมีเวลาขั้นต่ำของ Google (~0.3–1 วินาที [H]) ที่เราลดไม่ได้ถ้าไม่เปลี่ยน architecture

**ต้นเหตุหลัก 3 ข้อ (จาก code ทั้งหมด):**
1. **แคชของ Task Hub ไม่ทำงานแล้วในตอนนี้ (ยืนยันด้วยข้อมูลจริง 2026-12-21 — §3.5)** — แคช "working set" จะไม่ถูกเก็บถ้า JSON ≥ 95,000 ตัวอักษร [F] = เกิน **~77 งาน** ที่ขนาดข้อความจริง · วันนี้มีงานเปิด **83 งาน** + ปิดใน 7 วัน 8 งาน → ทุกคำขอดึงข้อมูลจาก Notion ใหม่ทั้งชุด และจะหนักขึ้นเมื่อ PM เริ่มใส่งานทุกคน
2. **ทำงานซ้ำเกินจำเป็น** — เปิด Task Hub 1 ครั้ง = **6 คำขอ** (4 คำขอดึงข้อมูลชุดเดียวกัน) · บันทึกงาน 1 ครั้ง = **คำขอบันทึก + อีก 5 คำขอ reload** [F] · ทุกคำขอเปิด Google Sheet เพื่ออ่าน Config [F]
3. **ไม่มีแคชเลยใน Capacity Board** — ทุก 60 วินาทีต่อคนที่เปิดหน้าไว้ เปิดชีทกราฟิก **7 ไฟล์** ทีละไฟล์ + ดึงงานผลิตจาก Notion ทุกหน้า [F] · และ Hub **ทำลาย iframe ทุกครั้งที่สลับ module** [F]

**แนะนำทางเดียว:** Baseline ส่วนที่ไม่ต้องใช้คนกดเสร็จแล้ว (§3.5) · เหลือเวลาจริงจาก Apps Script Executions (COO เปิดดู ไม่แตะ code) → ทำ **Quick Win ชุดแรกของ Task Hub API (QW-1, 2, 3, 4) ใน re-paste ครั้งเดียว** → Hub iframe keep-alive (QW-6, เว็บอย่างเดียว) → Capacity Board cache (QW-7) · **ไม่แนะนำให้เปลี่ยน architecture ตอนนี้** (ขัด D-018 และยังไม่มีตัวเลขยืนยัน)

| ตัวเลขคาดการณ์ [H — ต้องยืนยันด้วย Benchmark] | วันนี้ (ประมาณ) | หลัง Quick Wins | เท่า |
|---|---|---|---|
| สลับกลับไป module ที่เคยเปิด (Hub) | 2–6 วินาที (โหลดใหม่ทั้งหน้า) | < 0.2 วินาที | **10X+** |
| บันทึกงาน → เห็นผลในหน้าต่างงาน | 3–8 วินาที | 1–2.5 วินาที (แสดงจากคำตอบของการบันทึก) | 3–4X |
| คำขออ่านของ Task Hub (server) | 1.5–4 วินาที | 0.3–0.8 วินาที (แคชทำงาน + ไม่เปิดชีท) | 4–6X |
| เปิด Task Hub ครั้งแรกของวัน | 3–6 วินาที | 1.5–3 วินาที | 2X |
| จำนวนครั้งที่ดึง Notion แบบเต็มชุด ต่อ 1 การบันทึก | ~5 | ≤ 1 | **5X** |

---

## 1. Current Architecture & Request Flow [F]

```
Browser (GitHub Pages)
 ├─ index.html + app.js  ── Hub shell · iframe เดียว (#tool-frame) · เปลี่ยน src ทุกครั้งที่สลับ module
 │    ├─ task-hub.html/js ──POST──► GAS: Task Hub API (doPost)
 │    │                               ├─ Config.load()  → เปิด Ops Sheet อ่านแท็บ Config  (ทุกคำขอ)
 │    │                               ├─ Auth (session: Cache 60s → Script Properties)
 │    │                               ├─ Principal (Cache 300s → Notion pages/{member})
 │    │                               ├─ Access.toolsFor (Cache → Ops Sheet)
 │    │                               ├─ READ:  workingSet() → Cache (ถ้า < 95k chars) → Notion query ทุกหน้า
 │    │                               └─ WRITE: ScriptLock → Idempotency (Sheet) → Notion GET+PATCH → Sheet logs → bump version
 │    ├─ Capacity Board / PM Task Status Board (iframe GAS HtmlService) ── google.script.run
 │    │                               ├─ getAllData(): ชีทกราฟิก 7 ไฟล์ (openById ทีละไฟล์) + Notion Production Tasks ทุกหน้า  (ไม่มีแคช)
 │    │                               └─ auth: whoami → Task Hub API (Cache 300s)
 │    └─ content-planner.html ──fetch──► GAS: Content Planner ── brandTasks (agent key) → Task Hub API → workingSet()
 └─ hub-push.js ──► gem-edge (Cloudflare Worker + D1) ── cron */2 นาที → Task Hub API notifyFeed → workingSet()
```

**Request flow ของ Core Workflows (นับจาก code)**

| Workflow | คำขอจาก browser | งานฝั่ง server ต่อคำขอ |
|---|---|---|
| W1 เปิด Task Hub | `lookup(members)` · `getBoard` · `listTasks` · `lookup(brands)` · `listTasks×2` (ตัวเลขบนแท็บ) = **6** (`task-hub.js:1464-1474`, `:285-305`, `:591-602`) | ทุกคำขอ: เปิด Ops Sheet (Config) · 4 คำขอเรียก `workingSet()` · `getBoard` อ่านแท็บ Drafts ทั้งแท็บ (`TaskService.js:117`, `Drafts.js:22-24`) |
| W2 เปิดหน้าต่างงาน | `getTask` = 1 (`task-hub.js:930-940`) | Notion **query DB** ด้วย Task ID (ไม่ใช่ GET ตาม pageId) + อ่าน blocks (progress notes) (`NotionRepo.js:getTask`, `TaskService.js:268-292`) |
| W3 บันทึกงาน (1 ช่อง) | write 1 + `getBoard` + `listTasks` + `listTasks×2` + `getTask` = **6** (`task-hub.js:219-222`) | write: ScriptLock → ledger (Sheet append + สแกนคอลัมน์) → Notion query + PATCH → Sheet log ×1–2 → **bump version = แคชทุกคนหมดอายุ** |
| W3b บันทึกหลายช่องในฟอร์มเดียว | write ทีละขั้น (สูงสุด 3) ต่อกัน แล้ว reload 5 (`task-hub.js:1220-1245`) | แต่ละขั้นต่อคิว ScriptLock |
| W4 สลับ module | iframe `src=''` แล้วตั้ง `src` ใหม่ (`app.js:95`, `:349`) | หน้า GAS: doGet + render HTML + `getAllData` ใหม่ทั้งหมด |
| W5 Capacity Board | `getAllData` ตอนเปิด + **ทุก 60 วินาที** (`Code.js:2796`) + หลังทุกการแก้ไข (12 จุด) | ชีท 7 ไฟล์ + Notion ทุกหน้า + Dropdown settings (`Code.js:47-83`, `:376-450`, `:196-275`) |
| W6 PM Status Board bulk | 1 คำขอ | PATCH Notion **ทีละงานต่อกัน** (`Router.js:122-139`) |
| W7 Content Planner งานแบรนด์ | `tasks` → `brandTasks` | `workingSet()` ของ Task Hub (Cache 300s เฉพาะ auth) |
| Background | Task Hub tab: `getVersion` ทุก 60s · Capacity Board: `getAllData` ทุก 60s · gem-edge: `notifyFeed` ทุก 2 นาที (720 ครั้ง/วัน) | `getVersion` ถูกแต่ยังเปิด Ops Sheet (Config) ทุกครั้ง · `notifyFeed` เรียก `workingSet()` |

---

## 2. Performance Bottlenecks พร้อมหลักฐาน

เรียงตามผลกระทบ (สูง → ต่ำ) · ✅ = ยืนยันข้อสังเกตของ Independent Review (ChatGPT)

| # | Bottleneck | หลักฐาน [F] | ผลกระทบ [H] |
|---|---|---|---|
| B-1 ✅ | **Working Set Cache ไม่ถูกบันทึกเมื่อ JSON ≥ 95,000 ตัวอักษร** — ไม่มี fallback (ไม่แบ่งชิ้น/ไม่บีบอัด) → ดึง Notion ทุกหน้าใหม่ทุกคำขอ | `TaskService.js:59` (`if (s.length < 95000) c.put(...)`) · เช่นเดียวกันที่ `:170` (insights), `:318` (lookup) | วัดขนาด 1 งานจาก shape ของ `toTask()` ได้ 1,310–2,110 ตัวอักษร → เกิน 95k ที่ **~45–72 งาน** · ข้อมูลรวมใน Status บอกว่าวันที่ 10 ธ.ค. สร้างงานจาก AI 65 งานในวันเดียว → มีโอกาสสูงที่แคช **ไม่เคยทำงานเลย** · ข้อสังเกตเพิ่ม: เช็ก "ตัวอักษร" แต่ข้อความไทยใน UTF-8 ใช้ 3 bytes/ตัว — ถ้าเพดาน 100KB ของ CacheService นับเป็น bytes อาจ put ไม่ผ่านตั้งแต่ ~48 งาน (ต้องยืนยัน) |
| B-2 ✅ | **getBoard + listTasks หลายครั้งต่อการโหลด** — 4 คำขอขนานเรียก `workingSet()` ชุดเดียวกัน | `task-hub.js:1472` (`loadBoard(); loadList()`), `:304` (`loadMyNewCount` → `listTasks` 2 ครั้ง) | ถ้าแคชไม่ทำงาน (B-1) = ดึง Notion เต็มชุด 4 รอบพร้อมกันต่อคน → ชน rate limit ของ Notion (เฉลี่ย 3 คำขอ/วินาที/integration) → retry 1s/2s/4s (`NotionRepo.js` `read`) → p95 กระโดด |
| B-3 ✅ | **Reload Board, List และ Task Detail หลังแก้ไขงาน** ทั้งที่คำตอบของการบันทึกมีข้อมูลงานล่าสุดอยู่แล้ว | `task-hub.js:219-222` (`afterWrite`) · คำตอบ write คืน `view(task)` (`TaskService.js:607`) | 5 คำขอหลังบันทึก และทั้งหมดเป็น cache miss เพราะ `bumpVersion()` เพิ่งล้างแคช (`TaskService.js:593`) |
| B-4 | **Config.load() เปิด Google Sheet ทุกคำขอ** (memo แค่ภายใน execution เดียว) — รวมถึง `getVersion` ที่ตั้งใจให้ "ถูก" | `Config.js:64-79`, `Router.js:22` | `SpreadsheetApp.openById` + อ่าน range ≈ 0.3–1 วินาทีต่อคำขอ · คูณทุกคำขอ ทุกคน ทุกนาที |
| B-5 ✅ | **Script Lock ใน Write Path ครอบ Notion + Sheets ทั้งหมด** — ScriptLock เป็น lock เดียวของทั้งระบบ = การบันทึกของทุกคนต่อคิวกัน | `TaskService.js:555-587` — ภายใน lock: ledger lookup (Sheet scan) → `begin` (append) → Notion query (`getTask`) → PATCH → `Idempotency.save` (สแกนคอลัมน์หา row อีกรอบเพราะ `begin` ไม่จำเลขแถว, `Idempotency.js:41-61`) → Activity log append → save อีกครั้ง | lock ค้าง ~2–5 วินาทีต่อการบันทึก · 3 คนกดพร้อมกัน → คนที่ 3 รอ ~6–15 วินาที · รอเกิน 20s → `BUSY` |
| B-6 ✅ | **ทำลายและโหลด iframe ใหม่เมื่อสลับ Module** | `app.js:93-95` (`toolFrameEl.src = ''` "to save memory"), `:349` | หน้า GAS ต้อง doGet + render + โหลดข้อมูลใหม่ทุกครั้ง แม้เพิ่งเปิดเมื่อ 10 วินาทีก่อน |
| B-7 ✅ | **Capacity Board อ่าน Graphic Sheets 7 ไฟล์ทีละไฟล์ ไม่มีแคช** + refresh ทุก 60 วินาทีต่อหน้าที่เปิด (แม้แท็บถูกซ่อน) | `Code.js:399-450` (`openById` ในลูป), `Code.js:2796` (`setInterval(autoRefresh, 60000)`) · ไม่มี `CacheService` ใน `Code.js` เลย | 7 × (openById + read) + Notion ทุกหน้า ≈ 4–10 วินาทีต่อรอบ · 5 คนเปิดทิ้งไว้ 8 ชม. = ~2,400 รอบ/วัน ใช้โควตา Apps Script โดยไม่มีใครดู |
| B-8 | **Capacity Board ดึงงานผลิตแบบไม่จำกัดช่วงเวลา** — กรองแค่ `Status ≠ Done` (Cancelled และงานค้างเก่าทั้งหมดยังมา) สูงสุด 2,000 รายการ | `Code.js:196-215`, `:276-296` | ขนาดโตตามเวลา → ช้าลงเรื่อย ๆ |
| B-9 ✅ | **lookup หลายครั้ง** — brands/projects/members ถูกโหลดใหม่ทุกครั้งที่เปิดหน้า (แคชฝั่ง browser มีแค่ในหน่วยความจำ) และ `getInsights` เรียก `lookup(brands)` ซ้ำ | `task-hub.js:1382-1448`, `TaskService.js:166` | ฝั่ง server มี Cache 10 นาที (ถ้า < 95k) จึงเสียไม่มาก — แต่ยังเป็น 1–2 คำขอ GAS ต่อการเปิดหน้า |
| B-10 | **getTask ใช้ Notion DB query (filter ด้วย Task ID)** แทน `GET pages/{id}` ทั้งใน W2 และใน write ทุกครั้ง (`loadVisible`) | `NotionRepo.js` `getTask()`, `TaskService.js:260-266` | DB query ช้ากว่า page GET (ต้องวัด) · progress notes อ่าน blocks ต่ออีก 1 คำขอแบบต่อกัน |
| B-11 | **getBoard อ่านแท็บ Drafts ทั้งแท็บ** (รวมคอลัมน์ payload) ทุกครั้ง เพื่อหาแบนเนอร์ร่างใกล้หมดอายุ | `TaskService.js:117`, `Drafts.js:22-24` | ช้าขึ้นตามจำนวนร่าง (เก็บ 30 วัน) |
| B-12 ✅ | **Bulk status ใน PM Task Status Board PATCH ทีละงานต่อกัน** | `Router.js:122-139` | 20 งาน × ~0.5–1s = 10–20 วินาที |
| B-13 | **Polling พื้นหลังดึงเต็มชุด**: gem-edge `notifyFeed` ทุก 2 นาที → `workingSet()` | `wrangler.toml` crons, `TaskService.js:384-405` | ถ้า B-1 จริง = ดึง Notion เต็มชุด 720 ครั้ง/วัน แม้ไม่มีใครใช้งาน · แย่ง rate limit ของ Notion กับผู้ใช้จริง |
| B-14 | **Activity Log ของ Capacity Board ใช้ ScriptLock + openById ทุกการแก้ไข** | `ActivityLog.js:28-36` | ต่อคิวกันเมื่อแก้พร้อมกัน (ผลกระทบน้อยกว่า B-5) |
| B-15 | ~~Frontend rendering~~ **(วัดแล้ว 2026-12-21: ไม่เป็นปัญหา — §3.5)** Frontend rendering: ล้างและสร้างรายการใหม่ทั้งชุดทุกครั้ง (สูงสุด 100 แถว) · Hub โหลด Google Fonts + Font Awesome จาก CDN แบบ render-blocking ไม่มี `preconnect` | `task-hub.js:740-760`, `index.html:9-11` | **น่าจะเล็ก** เมื่อเทียบกับ network — วัดก่อน ไม่ทำถ้า long task < 50ms |

**ตรวจครบ 12 มิติที่ขอ (สรุปสั้น)**

| มิติ | ผล |
|---|---|
| 1 Frontend Rendering | B-15 — ไม่ใช่คอขวดหลัก [H] |
| 2 Module Loading / iframe | B-6 |
| 3 API Calls / Duplicate | B-2, B-3, B-9 |
| 4 GAS Execution | B-4, B-5 · ทุกคำขอมีค่าเปิด execution ของ Google [H 0.3–1s] |
| 5 Google Sheets I/O | B-4, B-5 (ledger + logs), B-7, B-11, B-14 |
| 6 Notion API / Pagination | B-1, B-8, B-10 · pagination 100/หน้า ต่อกัน (ไม่ขนานได้ เพราะ cursor) |
| 7 Cache / Invalidation / Hit-Miss | B-1 (miss เพราะขนาด), B-3 (bump ทุก write = ทุกคน miss) · **ไม่มีตัวนับ hit/miss เลย** → ต้องเพิ่มใน Benchmark |
| 8 DB Query / Indexing | Notion: ไม่มี index ที่เราคุมได้ → ลดจำนวน/ขนาด query แทน (B-8, B-10) · D1: index ครบสำหรับ query ปัจจุบัน (`devices_member`, `events_status`, `deliveries_retry`) — ไม่มีปัญหา · Ops Sheet: `findBy` สแกนทั้งคอลัมน์ (Requests เก็บ 30 วัน) |
| 9 Concurrency / Lock | B-5, B-14 · โควตา Apps Script: execution พร้อมกันจำกัดต่อสคริปต์ [H ต้องยืนยันตัวเลขปัจจุบันจากเอกสาร Google] |
| 10 Workers / D1 | gem-edge ไม่อยู่ใน hot path ของผู้ใช้ · auth cache ใน D1 5 นาทีดีแล้ว · ไม่มีงานต้องทำ |
| 11 Background / Polling / Sync | B-7, B-13 · `getVersion` 60s ดีโดยหลักการ แต่โดน B-4 |
| 12 Reload หลัง CUD | B-3 (Task Hub), Capacity Board เรียก `getAllData` เต็มชุดหลังทุกการแก้ไข 12 จุด |

---

## 3. Benchmark Plan (วัด Baseline จริง — ไม่ต้องแก้ production code)

**เป้าหมาย:** ได้ตัวเลข p50/p95 ของ 7 workflow + ยืนยัน/ล้มสมมติฐาน B-1…B-13 ก่อนลงมือ

### 3.1 เครื่องมือ (มีอยู่แล้ว ไม่ต้อง build)
| เครื่องมือ | ใช้วัดอะไร | หมายเหตุ |
|---|---|---|
| **Apps Script → Executions** (Task Hub API, Capacity Board) | เวลา server ต่อคำขอ (Duration) แยกตาม function | มีอยู่แล้ว · Capacity Board log `getCapacityData`/`getNotionTasks` ms ไว้แล้ว (`Code.js:52-58`) และโชว์ ms บนหน้าจอ |
| **Chrome DevTools → Network (HAR) + Performance** | จำนวนคำขอ, เวลาจนเห็นข้อมูล, long tasks | เปิด `task-hub.html` ตรง (นอก iframe) เพื่อดูชัด |
| **Console snippet วัดเวลา** (วางใน DevTools เอง ไม่ commit) | เวลาของแต่ละ action ฝั่ง browser | ห่อ `fetch` แล้ว log `action` + ms — ส่งให้ COO เมื่ออนุมัติ |
| **Cloudflare dashboard (gem-edge observability)** | เวลา `notifyFeed` ที่ gem-edge รอ Task Hub | เปิดอยู่แล้ว (`[observability] enabled`) |
| **Test harness เดิม** (`GEM_Task_Hub_API/test/harness.js`) | นับจำนวนครั้งที่เรียก Notion / Sheets ต่อ action (deterministic) | ใช้ทำ "call budget test" ตอน implement เพื่อกันถดถอย |

### 3.2 สิ่งที่ต้องรู้แต่ตอนนี้วัดไม่ได้ (ต้อง COO ตัดสิน)
- **ขนาด working set จริง** และ **cache hit/miss** — ไม่มี log → ทางเลือก: (ก) นับจาก Notion view (งานเปิด + แก้ใน 7 วัน) ด้วยมือ — ไม่แตะ code · (ข) เพิ่ม log 1 บรรทัด `console.log(size, hit)` ใน `workingSet()` = แก้ production code (ต้องอนุมัติ + re-paste) · **แนะนำ (ก) ก่อน** ถ้าจำนวน > 45 งาน ถือว่า B-1 ยืนยัน

### 3.3 Workflow ที่วัด + วิธีวัด
ทำวันทำการปกติ ช่วง 10:00–11:00 และ 15:00–16:00 · แต่ละรายการ **n = 10 ครั้ง** · บันทึก p50/p95 · แยก **cold** (คำแรกหลังบันทึกงาน = แคชเพิ่งถูกล้าง) กับ **warm** (กดซ้ำภายใน 60 วินาที)

| ID | Workflow | เริ่มจับเวลา → หยุด | บันทึก |
|---|---|---|---|
| BM-1 | เปิด Task Hub (login อยู่แล้ว) | กดเมนู → ตัวเลข Board + รายการขึ้นครบ | เวลา, จำนวนคำขอ, Duration ของแต่ละ doPost |
| BM-2 | เปิดหน้าต่างงาน | คลิกแถว → เนื้อหาขึ้น | เวลา, Duration `getTask` |
| BM-3 | บันทึก 1 ช่อง (เช่น Next Action) | กดบันทึก → toast "บันทึกแล้ว" → รายการ refresh เสร็จ | เวลา 2 จุด, จำนวนคำขอ, Duration write |
| BM-4 | บันทึกพร้อมกัน 3 คน | 3 คนกดบันทึกภายใน 2 วินาที | เวลารอของคนที่ 3, มี `BUSY` หรือไม่ |
| BM-5 | สลับ module | Task Hub → Capacity Board → Task Hub | เวลาแต่ละครั้งจนใช้งานได้ |
| BM-6 | Capacity Board | เปิด → บอร์ดขึ้น / assign 1 งาน → บอร์ดอัปเดต | ms ที่หน้าจอโชว์ + Executions |
| BM-7 | PM Status Board bulk | เปลี่ยนสถานะ 10 งาน (งานทดสอบ) | เวลารวม |
| BM-8 | พื้นหลัง (ไม่มีคนใช้) | 1 ชั่วโมง | จำนวน execution ของ Task Hub API + Capacity Board ใน Executions |

### 3.5 ผล Baseline รอบที่ 1 (2026-12-21) — วัดได้โดยไม่แตะ production

**A. ขนาด working set จริง (Notion GEM Task Hub — นับจำนวน + ความยาวข้อความเท่านั้น ไม่คัดลอกเนื้อหา) [F]**

| สถานะ | จำนวน | ข้อความเฉลี่ย/งาน (ตัวอักษร) |
|---|--:|--:|
| Open | 77 (เลยกำหนด 52) | 85 |
| Waiting / Inbox / In Progress | 3 / 2 / 1 | 63–176 |
| **งานที่ยังเปิดรวม** | **83** | |
| Done / Cancelled (ปิดใน 7 วัน: 8) | 12 / 4 | 95–140 |

→ working set ≈ **91–99 งาน** · ขนาด JSON ต่องาน ≈ 1,229 ตัวอักษร (1,411 bytes) → **≈ 112,000–122,000 ตัวอักษร > 95,000** → แคชไม่ถูกเก็บ (เพดานอยู่ที่ ~77 งาน) · ทุกงานเปิดสร้างภายใน 14 วันที่ผ่านมา (ย้ายงานค้างเข้ามา) · COO ยืนยัน: จากนี้ PM ทุกคนต้องใช้ระบบ → จำนวนงานจะโตต่อ · เกิน 100 งาน = Notion ต้องอ่าน 2 หน้าต่อกันต่อการดึง 1 ครั้ง

**B. จำนวนงานต่อ workflow — รัน `task-hub.html` จริง + backend GAS จริงใน Node (Notion/Sheets จำลอง ด้วย test harness เดิม) จำลอง 1 คำขอ = 1 execution [F]**

| Workflow | คำขอจาก browser | ดึง Task Hub DB เต็มชุด | Cache hit/miss | เปิด Ops Sheet | เขียน Sheet |
|---|--:|--:|--:|--:|--:|
| W1 เปิด Task Hub — **70 งาน** (ต่ำกว่าเพดาน) | 6 | **1** | 3 / 1 | 6 | 0 |
| W1 เปิด Task Hub — **91 งาน (วันนี้)** | 6 | **4** | **0 / 4** | 6 | 0 |
| W1 เปิด Task Hub — 150 งาน (หลัง PM ใช้ครบ) | 6 | 4 (= 8 รอบอ่าน Notion เพราะเกิน 100) | 0 / 4 | 6 | 0 |
| W2 เปิดหน้าต่างงาน | 1 | 1 (query ด้วย Task ID) + อ่าน blocks 1 | — | 1 | 0 |
| W3 บันทึก 1 ช่อง — 70 งาน | 6 | 3 | 3 / 1 | 6 | 4 |
| W3 บันทึก 1 ช่อง — **91 งาน (วันนี้)** | **6** | **6** | **0 / 4** | **6** | **4** |
| W4 poll `getVersion` (ทุก 60 วินาที/แท็บ) | 1 | 0 | — | **1** | 0 |

- **ยืนยัน B-1, B-2, B-3, B-4:** จาก 70 → 91 งาน การเปิดหน้าเดียวกันดึง Notion เพิ่มจาก 1 เป็น 4 ครั้ง (หน้าผาของแคช) · บันทึก 1 ช่องดึง Notion เต็มชุด 6 ครั้ง · ทุกคำขอ (แม้ `getVersion`) เปิด Ops Sheet
- ผลนี้เป็น **กรณีดีที่สุด** — ในระบบจริง 4 คำขอแรกของ W1 ยิงพร้อมกัน จึง miss พร้อมกันได้แม้แคชทำงาน
- **Frontend rendering ไม่ใช่คอขวด [F]:** สร้างรายการใหม่ ~26–32 ms ที่ 70–150 งาน · ไม่มี long task (> 50 ms) → **ตัด B-15 ออกจากลำดับงาน**

**C. ที่ยังต้องวัดบนระบบจริง (ไม่แตะ code — COO ทำได้ ~15 นาที)**
1. Apps Script → โปรเจกต์ Task Hub API → **Executions** → กรอง `doPost` 7 วันล่าสุด → ส่งภาพหน้าจอ (ต้องการแค่คอลัมน์ Duration ไม่ต้องเห็นข้อมูลงาน) — ได้ p50/p95 เวลา server จากประวัติจริงทันที
2. ทำเช่นเดียวกันกับ Capacity Board (`getAllData`)
3. จับเวลาด้วยมือ (นาฬิกาจับเวลามือถือ) 3 ครั้ง/ข้อ: W1 เปิด Task Hub · W3 กดบันทึก → เห็น "บันทึกแล้ว" · W5 สลับ Task Hub → Capacity Board → Task Hub

### 3.6 ผลหลังทำ QW-1 (2026-12-22 — อยู่บน branch, รอ re-paste) [F จากชุดวัดเดียวกับ §3.5]

| Workflow | ก่อน (91 งาน) | **หลัง (91 งาน)** | หลัง (150 งาน) |
|---|--:|--:|--:|
| W1 เปิด Task Hub — ดึง Notion เต็มชุด | 4 | **1** | 1 |
| W1 — cache hit/miss | 0 / 4 | **3 / 1** | 3 / 1 |
| W3 บันทึก 1 ช่อง — ดึง Notion | 6 | **3** | 3 |
| W3 — cache hit/miss | 0 / 4 | **3 / 1** | 3 / 1 |

- **พบระหว่างทำ:** ข้อความไทยทำให้ข้อมูลที่ < 95,000 ตัวอักษรเกิน 100 KB ได้ → ถ้า Apps Script นับเพดานเป็น bytes โค้ดเดิม **error ทั้งคำขอ** ในช่วง ~70–84 งาน (ในชุดทดสอบ สร้างงานไม่ได้ตั้งแต่งานที่ 84) · QW-1 ปิดช่องนี้แล้ว (แต่ละชิ้น ≤ 30,000 ตัวอักษร < 100 KB เสมอ)
- ที่เหลือใน W3 (3 ครั้ง) = query หางานด้วย Task ID ก่อนเขียน + `getTask` หลังเขียน + อ่านใหม่ 1 ครั้งหลัง version เปลี่ยน → เป็นงานของ QW-3/QW-4
- ยังเปิด Ops Sheet ทุกคำขอ (QW-2 ยังไม่ทำ)

### 3.7 ผลหลังทำ QW-2 (2026-12-22) [F จากชุดวัดเดียวกัน, 91 งาน]

| Workflow — จำนวนครั้งที่เปิด Ops Sheet | ก่อน | หลัง QW-1 | **หลัง QW-2** |
|---|--:|--:|--:|
| W1 เปิด Task Hub (6 คำขอ) | 6 | 6 | **1** (ครั้งแรกหลังแคชหมดอายุเท่านั้น) |
| W3 บันทึก 1 ช่อง | 6 | 6 | **2** (เหลือการเขียน log / กันบันทึกซ้ำ — ตั้งใจคงไว้) |
| W4 poll ทุก 60 วินาที | 1 | 1 | **0** |

- แท็บ Config ถูกจำในแคช 5 นาที → แก้ค่าในแท็บ Config มีผลภายใน ≤ 5 นาที (รวมค่าสิทธิ์ `PERMISSIONS` ถ้ามีการ override ในแท็บนี้)
- อ่าน Sheet ไม่สำเร็จ → ใช้ค่า default เฉพาะคำขอนั้น ไม่จำค่าผิดไว้ในแคช

### 3.8 ผลหลังทำ QW-7 — Capacity Board (2026-12-22) [F จาก test `GEM_Capacity_Board/test/cache.test.js`]

| การเปิด / refresh Board | ก่อน | **หลัง QW-7** |
|---|---|---|
| เปิดซ้ำ หรือ auto-refresh ภายใน 60 วินาทีโดยไม่มีใครแก้ | เปิด Graphic Sheets 7 ไฟล์ + ดึงงาน Notion ทั้งหมด ทุกครั้ง | **0** (อ่านจากแคช) |
| ครั้งแรกหลังมีการแก้ผ่าน Board | อ่านใหม่ | อ่านใหม่ (เหมือนเดิม — ล้างแคชใน `cbDo_`) |
| แท็บเบราว์เซอร์ถูกซ่อน | refresh ทุก 60 วินาทีต่อไป | **หยุด** · กลับมาแสดง → refresh ทันทีถ้าเกิน 60 วินาที |

- หลายคนเปิด Board พร้อมกัน → คนแรกอ่านจริง คนที่เหลือภายใน 60 วินาทีใช้แคช (ภาระ Apps Script ไม่โตตามจำนวนคน)
- แก้ใน Graphic Sheet หรือ Notion โดยตรง (ไม่ผ่าน Board) → เห็นภายใน ≤ 60 วินาที (เท่ากับ auto-refresh เดิม)
- **ไม่ได้ทำ** ส่วน "จำกัดงานผลิตด้วยช่วงวันที่" ใน QW-7 เดิม — เปลี่ยนข้อมูลที่ Board แสดง ต้องให้ COO ตัดสินก่อน
- ยังไม่มีตัวเลขเวลาจริง → ดู Executions ของ `getAllData` ก่อน/หลัง re-paste

### 3.9 ผลหลังทำ QW-5 / QW-6 / QW-9 — หน้าเว็บเท่านั้น ไม่ต้อง re-paste (2026-12-23) [F จาก test]

| สิ่งที่ผู้ใช้ทำ | ก่อน | **หลัง** |
|---|---|---|
| กลับไป Task Hub หลังเปิดเมนูอื่น (QW-6) | โหลดหน้าใหม่ทั้งหมด + เรียกเซิร์ฟเวอร์ ~6 คำขอ | **แสดงทันที ไม่โหลดใหม่** · หน้าเช็กว่ามีอะไรเปลี่ยนไหม 1 คำขอ (`getVersion`) |
| กลับไป Content Planner | โหลดใหม่ทั้งหมด | **แสดงทันที** · โหลดงานค้างใหม่ถ้าเกิน 20 วินาที |
| หน้าที่ถูกเก็บไว้ขณะเปิดเมนูอื่น | — | **ไม่ poll** (Task Hub เช็กว่าตัวเองถูกซ่อน) |
| เปิด Task Hub ใหม่ภายใน 10 นาที (QW-5) | ขอรายชื่อแบรนด์ + ทีม ทุกครั้ง | **ไม่ขอ** (เก็บในเบราว์เซอร์ 10 นาที ผูกกับคนที่ login · ล้างตอนออกจากระบบ) |
| เปิด Hub (QW-9) | ต่อ fonts/icons หลังอ่าน HTML | เปิดการเชื่อมต่อล่วงหน้า |

- เก็บได้สูงสุด 3 หน้า (มือถือ 2) · เปลี่ยนคน login / ออกจากระบบ → ทิ้งทุกหน้าที่เก็บไว้ · ปุ่มรีเฟรชเดิมยังโหลดใหม่ได้
- ลิงก์ที่ระบุแบรนด์ (`?brand=` จาก Content Planner) ขอรายชื่อแบรนด์จากเซิร์ฟเวอร์เสมอ (แบรนด์อาจเพิ่งสร้าง)
- **ยังไม่ทำ (รอบนั้น):** เก็บหน้า Apps Script → ทำแล้วใน §3.11 (Capacity Board + PM Task Status Board) · Meeting Agent ยังโหลดใหม่ทุกครั้ง
- **ยังไม่ทำ (QW-5 ส่วน Drafts banner):** ต้องแก้ Task Hub API → รวมกับ QW-3/QW-4
- Test: `node test/hub-keepalive.browser.js` (7 ข้อ, ล้ม 5 ข้อกับโค้ดเดิม) · e2e Task Hub test QW-5 (ล้มกับโค้ดเดิม)

**QW-7 ส่วน "จำกัดงานผลิตด้วยช่วงวันที่" — ไม่ทำ (COO ยืนยัน 2026-12-23):** จะซ่อนงานที่เลยกำหนดแต่ยังไม่เสร็จ (ลดความถูกต้อง) และหลังมีแคช QW-7 ประหยัดได้น้อย · ถ้า Board ช้าเพราะงานเยอะ → ปิดงานเก่าใน Notion แทน

### 3.10 ผลหลังทำ QW-3 / QW-4 (2026-12-23 — ต้อง re-paste Task Hub API) [F จากชุดวัดเดียวกัน, 91 งาน]

| W3 บันทึก 1 ช่องจากหน้าต่างงาน | ก่อน | **หลัง** |
|---|--:|--:|
| คำขอจากหน้าเว็บ (บันทึก + โหลดหน้าใหม่) | 6 | **3** |
| เรียก Notion รวม | 5 | **3** |
| — query ฐานข้อมูล (ช้ากว่า GET หน้าเดียว) | 3 | **1** |
| สแกนคอลัมน์ ledger ขณะถือ lock | 2 | **1** |

- **QW-3:** หน้าต่างงานแสดงงานจากคำตอบของการบันทึกทันที (ไม่ `getTask` ซ้ำ) · บันทึกที่มี note (ความคืบหน้า / เหตุผล) ยังอ่านงานใหม่ 1 ครั้งเพื่อแสดงบรรทัด note · ตัวเลขแท็บ "งานใหม่ของฉัน" / "ต้องจัดการ" มากับ `getBoard` (ตัวเลขเดียวกับ `listTasks` — test ยืนยัน) แทน `listTasks` 2 ครั้ง ทุกครั้งที่โหลด Board
- **QW-4:** หน้าเว็บส่ง `pageId` มากับ Task ID → server อ่านหน้านั้นตรง ๆ แต่ใช้เฉพาะเมื่อหน้านั้นอยู่ในฐานข้อมูล Task Hub **และ** Task ID ตรงกัน ไม่งั้นกลับไปหาด้วย Task ID เหมือนเดิม · สิทธิ์ตรวจเหมือนเดิม (คนที่มองไม่เห็นงานได้ "ไม่พบงานนี้" เหมือนเดิม) · ledger จำเลขแถวตอน `begin` และตรวจว่าแถวนั้นยังเป็นคำขอเดิมก่อนเขียน (แถวเลื่อนเพราะ retention → หาใหม่)
- **เข้ากันได้สองทาง:** หน้าใหม่ + API เดิม → ไม่มี `tabCounts` ก็ถาม `listTasks` แบบเดิม · API ใหม่ + หน้าเดิม → ไม่มี `pageId` ก็ query แบบเดิม
- **ยังไม่ทำ:** ส่วน Drafts ของ QW-5 (B-11) — ไว้รอบถัดไป
- Test: service 92/92 (+6) · bundle ผ่าน · e2e 56/56 (+1 · ล้มกับ `task-hub.js` เดิม)

### 3.11 ผลหลังทำ QW-8 + เก็บหน้า Capacity Board / PM Task Status Board (2026-12-23 — ต้อง re-paste Capacity Board) [F จาก test]

| | ก่อน | **หลัง** |
|---|--:|--:|
| Bulk status 20 งาน (PATCH Notion) | ทีละงาน ≈ 10–20 วินาที | **ชุดละ 3 พร้อมกัน ≈ 7 วินาที** (ชุดละ ≥ 1 วินาที ตาม rate limit Notion) |
| กลับไป Capacity Board / Status Board | โหลดหน้า + ข้อมูลใหม่ทั้งหมด | **แสดงทันที** (หน้าเดิม) |
| Capacity Board ถูกซ่อนใน Hub | ยัง refresh ทุก 60 วินาที | **ไม่ refresh** · กลับมาแล้วข้อมูลเก่ากว่า 60 วินาที → refresh 1 ครั้ง |

- **QW-8 (`Router.js`):** `UrlFetchApp.fetchAll` ชุดละ 3 · 429 / 5xx ลองใหม่ 1 ครั้ง (ใช้ `Retry-After` ของ Notion สูงสุด 10 วินาที) · 400 ไม่ลองซ้ำ · คำตอบรูปแบบเดิม (partial success บอกงานที่ไม่สำเร็จ)
- **หน้า Capacity Board (`Code.js`):** ตรวจว่าอยู่บนจอหรือไม่ด้วย `IntersectionObserver` (หน้าอยู่บนโดเมน Google ถาม Hub ไม่ได้) · test รันโค้ดจริงใน iframe ซ้อน 2 ชั้นต่างโดเมนแบบเดียวกับ Apps Script
- **Hub (`app.js`):** เก็บ Capacity Board และ PM Task Status Board (นับรวมเพดาน 3 หน้า / มือถือ 2) · Meeting Agent ยังโหลดใหม่ทุกครั้ง · หน้าที่เก็บไว้ยังขอ login จาก Hub ได้เมื่อแสดงอีกครั้ง · ออกจากระบบ / เปลี่ยนคน → ทิ้งทั้งหมด
- PM Task Status Board ไม่มี auto-refresh → ข้อมูลเป็นของตอนเปิดครั้งแรก กดปุ่มรีเฟรชของ Hub ถ้าต้องการข้อมูลใหม่ (เหมือนตอนเปิดค้างไว้เดิม)
- Test: Capacity `bulkstatus` 6/6 (ใหม่) · `auth` / `cache` / `leadprojects` / `plannerask` ผ่าน · browser `statusboard` 5/5, `brandmodal`, `plannerask` ผ่าน · Hub `hub-keepalive` 10/10 (+4 · ล้ม 4 ข้อกับ `app.js` เดิม)

### 3.4 เกณฑ์ผ่าน (เสนอ)
- เทียบก่อน/หลังด้วยชุดวัดเดียวกัน · ประกาศ "10X" เฉพาะ workflow ที่ p50 ลดลง ≥ 10 เท่าจริง
- **ไม่ยอมรับ** การเร็วขึ้นที่แลกกับ: สิทธิ์ (`Permissions.canSeeTask` ต้องกรองทุกคำตอบเหมือนเดิม), idempotency (requestId/ledger), ข้อมูลเก่าเกิน 60 วินาที (เท่าเดิม), หรือ regression ใน `run-all.sh` / `TEST_BUNDLE=1` / e2e

**เวลา:** ~1–2 วันทำการ (คน 1–3 คนช่วยกด) · **ค่าใช้จ่าย:** 0

---

## 4. Quick Wins (ไม่เปลี่ยน Architecture)

ทุกข้อคง: Notion = SoT · การตรวจสิทธิ์ต่อคำขอ · requestId/ledger · โครงสร้าง GAS เดิม

| ID | สิ่งที่ทำ | แก้ B | Impact [H] | Effort | Risk | Cost | Re-paste |
|---|---|---|---|---|---|---|---|
| **QW-1** ✅ ทำแล้ว (branch) | **แก้แคช working set ให้เก็บได้จริง:** บีบอัด (`Utilities.gzip` + base64) และ/หรือแบ่งเป็นหลายชิ้น (`putAll` ชิ้นละ < 90KB + key ตาม version เดิม) · ตัดฟิลด์ที่ไม่ใช้ในแคช · ใส่ memo ใน execution · ใช้กับ insights/lookup ด้วย | B-1, B-13 | อ่าน Task Hub เร็วขึ้น 3–6X เมื่อ warm · ลดการดึง Notion 70–90% | S (0.5–1 วัน) | ต่ำ — key ยังผูก version เดิม, TTL เดิม 60s, ถ้า put ไม่ได้ก็ทำงานแบบเดิม | 0 | Task Hub API |
| **QW-2** ✅ ทำแล้ว (branch) | **แคช Config แทนการเปิด Ops Sheet ทุกคำขอ** (CacheService 5 นาที; ล้างเมื่อ admin แก้ผ่านระบบ) | B-4 | −0.3–1s ทุกคำขอ รวม `getVersion` | S (2–4 ชม.) | ต่ำ — แก้ค่าใน Config tab มีผลช้าสุด 5 นาที (บอก COO) | 0 | Task Hub API |
| **QW-3** ✅ | **ลดคำขอหลังบันทึก:** ใช้ task จากคำตอบ write แสดงในหน้าต่างงานทันที (ไม่ `getTask` ซ้ำ ยกเว้น progress note ใหม่) · ส่งตัวเลขแท็บ (myNew, attention) มากับ `getBoard` แทน `listTasks×2` | B-2, B-3 | หลังบันทึก 5 → 2 คำขอ · เปิดหน้า 6 → 4 | S–M (1 วัน) | ต่ำ — ข้อมูลมาจาก server เหมือนเดิม ผ่าน permission เดิม | 0 | Task Hub API (+ เว็บ) |
| **QW-4** ✅ | **Write path: จำเลขแถว ledger ตอน `begin`** (ไม่สแกนคอลัมน์ซ้ำ) · โหลดงานด้วย `pageId` เมื่อมี (GET page แทน DB query) | B-5 (บางส่วน), B-10 | lock สั้นลง 0.5–1.5s ต่อการบันทึก | S (0.5 วัน) | ต่ำ — test idempotency เดิมครอบ | 0 | Task Hub API |
| **QW-5** ✅ ทำแล้ว (branch, ดู §3.9) | **แคช lookup + me ฝั่ง browser** (localStorage + version, แสดงของเดิมก่อนแล้วตรวจใหม่เบื้องหลัง) · แบนเนอร์ Drafts อ่านเฉพาะคอลัมน์ที่ต้องใช้ | B-9, B-11 | เปิดหน้า −1–2 คำขอ | S | ต่ำ — ไม่ใช่ข้อมูลลับ (ชื่อแบรนด์/ชื่อเล่น) · ล้างตอน logout | 0 | เว็บ (+ Task Hub API สำหรับ Drafts) |
| **QW-6** ✅ ทำแล้ว (branch, ดู §3.9) | **Hub iframe keep-alive:** เก็บ iframe ของ module ที่เคยเปิด (สูงสุด 3, LRU) ซ่อนแทนทำลาย · ส่ง `postMessage` "กลับมาแสดง" ให้ tool ตรวจ version · logout = ทำลายทั้งหมด · ปุ่ม refresh เดิมคงไว้ | B-6 | สลับกลับ **10X+** (2–6s → < 0.2s) | M (1–1.5 วัน + mock/UAT มือถือ) | กลาง — ใช้หน่วยความจำมากขึ้นบนมือถือ (จำกัด 3 / ปิดบนจอเล็กได้) · ต้องแน่ใจว่าข้อมูลไม่ค้าง (tool ตรวจ version ตอนกลับมา) | 0 | ไม่ต้อง (เว็บเท่านั้น) |
| **QW-7** ✅ ทำแล้ว (branch, ยกเว้นจำกัดช่วงวันที่) | **Capacity Board cache:** แคชผล `getCapacityData_` + งาน Notion 60s พร้อม version key ที่ bump ในทุก handler ที่เขียน · หยุด auto-refresh เมื่อแท็บถูกซ่อน · จำกัดงานผลิตด้วยช่วงวันที่ (ตามกติกา D-084 เดิม: today − 14) | B-7, B-8 | เปิด/refresh เร็วขึ้น 3–5X เมื่อ warm · execution พื้นหลังลดลง 50–80% | M (1 วัน) | กลาง — ข้อมูลที่แก้ในชีทกราฟิกโดยตรงเห็นช้าสุด 60s (เท่ารอบ refresh เดิม) · ลงทุนพอดี เพราะชีทจะถูกแทนด้วย Production Hub (D-080) | 0 | Capacity Board |
| **QW-8** ✅ | **Bulk status ขนาน** (`UrlFetchApp.fetchAll` ชุดละ 3 + retry 429) | B-12 | bulk 20 งาน 10–20s → 4–7s | S | กลาง — ต้องเคารพ rate limit Notion และคืนผล partial success เหมือนเดิม | 0 | Capacity Board |
| **QW-9** ✅ ทำแล้ว (branch, ดู §3.9) | Hub: `preconnect` ฟอนต์/CDN | B-15 | เล็ก (−100–300ms first paint) | XS | ต่ำ | 0 | ไม่ต้อง |

**ไม่แนะนำเป็น Quick Win:** ย่อ Script Lock ให้ครอบแค่ ledger (เอา Notion ออกนอก lock) — ได้มากเมื่อบันทึกพร้อมกัน แต่แตะ idempotency โดยตรง → ย้ายไปเป็น A-2 ให้ Independent Review ก่อน

---

## 5. Architecture Improvement Candidates (ต้อง COO อนุมัติ — ยังไม่เสนอให้ทำ)

| ID | แนวคิด | ได้อะไร | ติดอะไร | คำแนะนำ |
|---|---|---|---|---|
| A-1 | **Read cache ที่ edge** (gem-edge KV/D1 เก็บ working set, ตอบอ่านจาก Worker) | อ่าน 50–150ms แทน 1–3s = **10X จริง** | **ขัด D-018** (D1 ไม่เก็บข้อมูลงาน) · D-081 ที่เสนอให้ D1 เก็บ "แคชได้ ไม่ใช่ SoT" ยัง **Proposed** · ต้องย้ายการกรองสิทธิ์ไป Worker = จุดเสี่ยงความปลอดภัยใหม่ | **ไม่ทำตอนนี้** · ทบทวนหลัง Benchmark + เมื่อ D-081 ได้ข้อสรุป |
| A-2 | **Write path แบบ lock แคบ** — lock เฉพาะการจอง requestId ใน ledger; Notion + log ทำนอก lock | การบันทึกพร้อมกันไม่ต่อคิว (BM-4 ดีขึ้น 3–5X) | ต้องพิสูจน์ว่า requestId ซ้ำ/พร้อมกันยังไม่สร้างงานซ้ำ (ADR-011) | ทำหลัง QW ถ้า BM-4 แสดงว่ามีปัญหาจริง |
| A-3 | **Notion webhook → ล้างแคชทันที** แทน TTL 60s | ข้อมูลสดขึ้น + polling น้อยลง | ต้องมี endpoint รับ webhook (gem-edge) + ตรวจลายเซ็น | ทีหลัง — ไม่ใช่เรื่องความเร็วหลัก |
| A-4 | **Read Model กลางต่อ Notion DB** ที่ทุกหน้าจอใช้ร่วม (Task Hub, PM Workspace, Content Planner, gem-edge) | กันไม่ให้ PM Workspace เพิ่มการดึงเต็มชุดอีกหลายเท่า | เป็นหลักการออกแบบมากกว่างานใหม่ — QW-1 คือจุดเริ่ม | **ใส่เป็นข้อกำหนดใน design ของ PM Workspace** (ไม่ใช่ Phase ใหม่) |

---

## 6. ผลกระทบต่อ Production Hub และ PM Workspace (กำลังพัฒนา)

- **PM Workspace (D-088, Accepted business direction):** ทุกหน้าจอเรียก Service Layer ของเจ้าของข้อมูล = Task Hub API / Capacity Board เดิม → ถ้าไม่แก้ B-1/B-4 ก่อน PM Workspace จะ **เพิ่มการดึง Notion เต็มชุดตามจำนวนหน้าจอ** และ Bulk Update ผ่าน `runWrite` จะ **ต่อคิว ScriptLock เดียวกับ Task Hub** (B-5) → **QW-1, QW-2, QW-4 เป็นเงื่อนไขก่อนเริ่ม PM Workspace** · Bulk ต้อง preview→confirm→partial success ตาม D-088 → QW-8 คือรูปแบบที่ใช้ได้
- **Production Hub (D-079…D-092 — ส่วนใหญ่ Proposed):** execution อยู่ใน D1 (ถ้า D-081 ผ่าน) = เร็วโดยออกแบบ · ระหว่างนี้ Capacity Board ยังอ่านชีทกราฟิก → QW-7 ลงทุนแค่แคช **ไม่ปรับปรุงการอ่านชีทเกินนั้น** (ชีทจะเลิกใช้ตาม D-080)
- **Production Hub ณ วันนี้:** QW ทั้งหมดไม่เปลี่ยนพฤติกรรมที่ผู้ใช้เห็น ยกเว้น QW-6 (สลับ module เร็วขึ้น) → ต้อง Mock + UAT มือถือตามกติกา
- **Apps Script re-paste ที่จะเกิด (เมื่ออนุมัติ):** Task Hub API 1 ครั้ง (`GEM_Task_Hub_API/dist/TaskHubAPI.gs` — QW-1…QW-5 รวมกัน) · Capacity Board 1 ครั้ง (QW-7 + QW-8) · Hub/Task Hub เว็บ deploy อัตโนมัติ

---

## 7. ลำดับความสำคัญ (แนะนำ)

| ลำดับ | งาน | เหตุผล | ต้องการจาก COO |
|---|---|---|---|
| **0** | Benchmark Baseline (§3) | ไม่มีตัวเลข = ไม่รู้ว่าได้ผลจริงไหม | อนุมัติแผน + 1–3 คนช่วยกด 1–2 วัน + นับขนาด working set ใน Notion |
| **1** | QW-1 + QW-2 + QW-4 (Task Hub API) | แก้รากของความช้าทุกหน้าที่ใช้ Task Hub (รวม Content Planner, gem-edge) · เสี่ยงต่ำ | re-paste Task Hub API 1 ครั้ง |
| **2** | QW-3 + QW-5 (ลดคำขอ) | รวมใน re-paste เดียวกับลำดับ 1 ได้ | — |
| **3** | QW-6 iframe keep-alive | ได้ 10X ที่ผู้ใช้รู้สึกชัดที่สุด · เว็บล้วน | ดู Mock/ทดสอบบนมือถือ |
| **4** | QW-7 + QW-8 (Capacity Board / PM Board) | ลดโควตาพื้นหลัง + bulk เร็วขึ้น | re-paste Capacity Board 1 ครั้ง |
| **5** | วัดซ้ำ (§3) → ตัดสิน A-2 / A-1 | ตัดสินด้วยตัวเลข ไม่ใช่ความรู้สึก | ตัดสินหลังเห็นผล |

**ความเสี่ยงที่ต้องเฝ้า:** (1) แคชไม่ถูกล้างหลังเขียน → ใช้ version key เดิมทุกแคช + test ที่ assert ว่าเขียนแล้ว version เปลี่ยน · (2) แคชข้ามคน → แคชเฉพาะ "ข้อมูลดิบที่ใช้ร่วม" แล้วกรองสิทธิ์ต่อคำขอเหมือนเดิม (ไม่แคชคำตอบรายบุคคลร่วมกัน) · (3) หน่วยความจำมือถือจาก QW-6 → จำกัดจำนวน iframe

---

## 8. ขอบเขตงานนี้
- ✅ อ่าน code ทั้ง repo ส่วนที่เกี่ยวข้อง + เอกสาร GEM OS · ✅ วัดขนาด JSON ต่อ 1 งานจาก shape ของ `toTask()` (ข้อมูลสมมติ)
- ❌ ไม่ได้แก้ production code · ❌ ไม่ได้เรียกระบบจริง/Notion จริง (ตัวเลขเวลาทั้งหมดใน §0, §2, §4 เป็น **[H]** จนกว่าจะวัด §3)
- ❌ ไม่สร้าง Decision ใหม่ใน Decision Log (รอ COO อนุมัติก่อน) · ไม่เพิ่ม Phase / ไม่แก้ Roadmap
