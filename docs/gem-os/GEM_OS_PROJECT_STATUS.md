# GEM OS — Project Status

> **ณ วันที่:** 2026-12-13 (อาทิตย์) · อัปเดตไฟล์นี้ทุกครั้งที่สถานะเปลี่ยน (ไม่สร้างรายงานสถานะไฟล์ใหม่)
> แผน: [Roadmap](GEM_OS_ROADMAP.md) (ใช้ตามเดิม — **ไม่มีแผนใหม่ ไม่เพิ่ม Phase**) · สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · Decisions: [Decision Log](GEM_OS_DECISION_LOG.md)
> **ที่มาของข้อมูล:** อ่านจาก source code ใน `main`, ผล CI deploy (GitHub Actions), ข้อมูลจริงใน D1 production ของ `gem-edge` (ตรวจ 2026-12-11) และผลรัน test ล่าสุด — รายการที่ตรวจเองไม่ได้ (Apps Script ที่ COO re-paste) อ้างตามที่ COO ยืนยันในแชท และระบุไว้ชัด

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
- **ใช้งานจริงแล้ว:** Task Hub + แท็บ "ให้ AI อ่าน" (ถอดเสียง/อ่านไฟล์ → แยกงานติดตาม/งานผลิต → เลือกผู้รับผิดชอบ → QT/โควตา → ตรวจงานซ้ำ) · Capacity Board ต้อง login · Web Push (ปุ่ม 🔔, ส่งทดสอบถึง iPhone และ Mac) · หน้าต่างงานแบบปุ่มสถานะใหญ่ (D-063)
- **งานรอลูกค้า (D-070) เฟส 1:** เขียนแล้ว (backend `Rules`/`TaskService`/`NotionRepo`, ฟอร์ม+drawer Task Hub, พาเนลงานค้างใน Content Planner จัดกลุ่ม `รอ <แบรนด์>`) · Notion เพิ่ม checkbox `Waiting On Client` แล้ว · **ต้อง re-paste Task Hub API** (`dist/TaskHubAPI.gs`) · **เฟส 2** (แท็บ 'ให้ AI อ่าน' เสนอ 'ลูกค้าเป็นผู้ทำ' ให้คนติ๊กยืนยัน) เขียนแล้ว — **ต้อง re-paste Meeting Agent** (`MeetingAnalyze.js`, `MeetingFollowUp.js`)
- **Add to Home Screen ของลูกค้า:** ลิงก์ลูกค้าจริงของ Content Planner ตั้งไอคอน GEM + ชื่อ `GEM · <แบรนด์>` และเปิดที่ลิงก์เดิมเมื่อกดจากหน้าจอโฮม (iOS ใช้ meta tag, Android/Chrome มี manifest รายแบรนด์) · ไม่ต้อง re-paste Apps Script · ยังไม่ได้ทดสอบบน iPhone/Android จริง
- **ปุ่มบันทึกเดียวในหน้าต่างงาน:** ส่วน 'แก้ไข' (มอบหมาย · แบรนด์ · ลูกค้าเห็น · Due Date · หัวข้อ · Next Action · รายละเอียด) รวมเป็นฟอร์มเดียว บันทึกเฉพาะช่องที่แก้ ช่องที่แก้ขึ้นสีเหลือง · ปุ่มสถานะ (อัปเดตงาน/รอติดตาม/เสร็จแล้ว/ยกเลิก) คงเดิม · เปลี่ยนเฉพาะหน้าเว็บ ไม่ต้อง re-paste Apps Script
- **ยังไม่ได้พิสูจน์บนระบบจริง:** Web Push แบบ "แจ้งงานที่ถูกมอบหมาย" และ "สรุปเช้า" **ยังไม่เคยถึงเครื่องคนจริงสักครั้ง** — เหตุการณ์มอบหมาย 65 งานเมื่อ 2026-12-10 เกิดตอนผู้รับยังไม่ได้เปิดแจ้งเตือน และสรุปเช้าวันศุกร์ 2026-12-11 ไม่ทำงานเพราะตั้ง cron ผิด (แก้แล้ว PR #133, deploy แล้ว) → **ทดสอบจริงครั้งแรก = สรุปเช้าวันจันทร์ 2026-12-14 08:30**
- **ยังไม่เริ่ม:** LINE (L-1…L-3, รอ B-4) · POC ลายมือ/PDF/เสียงมือถือ (รอ B-7) · SOP แนะนำขั้นตอน (D-047/D-049) · Access Management (B-6 อนุมัติแล้ว — backend MVP ทำแล้ว, หน้า user-admin ใหม่รอ mock)
- **ติดอะไร (COO):** B-4 LINE OA ·  B-7 ตัวอย่าง PDF/ลายมือ · ตัดสินใจ 3 เรื่องใน §10 ข้อ 4–6 · เทส Meeting Agent 6 ข้อ (ปิด SEC-4)
- **Apps Script re-paste ค้างอยู่:** ไม่มี (ล่าสุด Task Hub API + Meeting Agent 3 ไฟล์ ถูก paste แล้ว 2026-12-10; รอบ 2026-12-11 แก้เฉพาะ Cloudflare Worker + หน้าเว็บ) · ถ้ายังไม่ได้ทำ: **ลบไฟล์ `MoveMeetingTasks` ใน Apps Script** (สคริปต์ครั้งเดียว รันเสร็จแล้ว)

### ตารางภาพรวม (CC / DP / TS / PR)
| รายการ (อ้าง Roadmap) | CC | DP | TS | PR | สรุปสั้น |
|---|:-:|:-:|:-:|:-:|---|
| Step 0 · S-0 Capacity Board auth | ✅ | ✅ | ✅ | ✅ | scoped key `edge-production` มีโค้ดแต่ยังไม่ตั้ง hash/ไม่ได้ใช้ |
| Step 1 · S-1 `gem-edge` + `auth/` + D1 | ◐ | ✅ | ✅ | ◐ | ใช้ได้กับ Web Push · ไม่มี staging · rate limit เฉพาะปุ่มทดสอบ |
| A · CR-1 แท็บ "ให้ AI อ่าน" (แทน C-1…C-4) | ◐ | ✅ | ◐ | ⬜ | ใช้งานจริงแล้ว · pilot 2 สัปดาห์กำลังรัน · SOP/ร่างถาวร/POC ยังไม่ |
| A · L-1…L-3 LINE | ⬜ | ⬜ | ⬜ | ⬜ | รอ B-4 |
| B · W-1 sw.js + manifest + icons | ✅ | ✅ | ✅ | ◐ | Android / Safari macOS ยังไม่ได้ทดสอบ |
| B · W-2 หน้าเปิด/ทดสอบ/อุปกรณ์/เพิกถอน | ✅ | ✅ | ✅ | ◐ | COO ใช้จริงบน iPhone + Mac |
| B · W-3 GAS `notifyFeed` / `dueDigest` / watchdog | ✅ | ✅ | ✅ | ◐ | ทดสอบครบ: ตัวแจ้งเมื่อไม่ถูกดึง > 15 นาที (service.test) · ยังไม่เคยเกิดจริงบน production |
| B · W-4 ส่ง VAPID + poll 2 นาที + retry/expire | ✅ | ✅ | ◐ | ⬜ | ส่งทดสอบถึงเครื่องจริงแล้ว · assigned/digest จริงยังไม่เคยถึงเครื่อง |
| B · W-5 deep link + สิทธิ์ + logout/สลับบัญชี | ◐ | ✅ | ◐ | ⬜ | ล้างอุปกรณ์ตอน logout ✅ · ไม่ลบอุปกรณ์ของคน Inactive ใน D1 |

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
| L-1…L-3 LINE | — | ⬜ | ⬜ | ⬜ | รอ B-4 (LINE OA) · A-1 (`actAs` delegate key) อยู่ใน dist ที่ paste แล้วแต่ไม่มีใครเรียกใช้ · test 8 กรณีผ่าน |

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
| **W-5** deep link + ตรวจสิทธิ์ซ้ำ + logout/สลับบัญชี/Inactive | ◐ | ✅ | ◐ | ⬜ | คลิกแจ้งเตือน → เปิดงานนั้น (`sw.js`) · ตรวจ permission ตอนเปิดหน้า · **logout ลบอุปกรณ์ก่อนล้าง session — test ผ่าน** · คน Inactive: ถูกกรองไม่ให้ส่ง (ที่ GAS) แต่**ไม่ลบอุปกรณ์ที่ค้างใน D1** · ยังไม่เคยกดแจ้งเตือน "จริง" เพื่อดู deep link |

### หลักฐานจริงจาก D1 production (ตรวจ 2026-12-11)
| รายการ | ผล |
|---|---|
| Cron ฟีด (ทุก 2 นาที) | ทำงานต่อเนื่องตั้งแต่ 2026-12-09 23:14 · สำเร็จมากกว่า 1,150 รอบ · **ล้มเหลว 2 รอบ** (2026-12-11 03:58 และ 04:00 "Task Hub ตอบกลับไม่ถูกต้อง") แล้วกลับมาเองรอบถัดไป |
| ส่งทดสอบ (ปุ่ม 🔔) | ✅ ถึงเครื่องจริง — Mac Chrome + iPhone ของ COO ตอบ HTTP 201 ทั้งคู่ (2026-12-09 และ 2026-12-11 08:34) · มีเครื่องที่ 3 (Windows Chrome, สมาชิกอีกคน) ลงทะเบียนและทดสอบสำเร็จ 2026-12-11 13:40 · Mac: ส่งถึงแต่ macOS ไม่แสดง (ตั้งค่าเครื่อง — ยังไม่ยืนยันว่าแก้แล้ว) |
| แจ้ง "ถูกมอบหมายงาน" | ⬜ **ยังไม่เคยถึงเครื่องคนจริง** — มีเหตุการณ์เดียว: 65 งานที่สร้างจากแท็บ AI 2026-12-10 14:00 ผู้รับยังไม่ได้ลงทะเบียนเครื่อง จึงถูกบันทึกเป็น "sent" โดยมี **0 deliveries** (ลงทะเบียนเครื่องครั้งแรก 2026-12-11 13:40 — หลังเหตุการณ์) |
| สรุปเช้า | ⬜ รันจริง 1 ครั้งเมื่อ 2026-12-10 08:30 → ไม่มีใครมีงานเข้าเงื่อนไข จึงไม่ส่ง (ถูกต้องตามกติกา) · **2026-12-11 08:30 ไม่รัน** เพราะ cron `1-5` ใน Cloudflare = อาทิตย์–พฤหัส (วันเริ่มที่ 1 = อาทิตย์) → แก้เป็น `MON-FRI` + test ล็อกไว้ (PR #133, deploy สำเร็จ 2026-12-11) · **ครั้งแรกที่คาดว่าจะรันถูก = จันทร์ 2026-12-14 08:30** |
| Retry / หมดอายุ / 410 | ทดสอบใน unit test เท่านั้น (ยังไม่เกิดขึ้นจริง) |

### ช่องว่างที่พบ (ยังไม่แก้ — รอตัดสินใจ)
1. ~~มอบหมายหลายงานพร้อมกัน = แจ้งทีละงาน~~ — **แก้แล้วในโค้ด (D-064)**: เกิน 3 งานต่อคนต่อรอบ → push เดียว "มีงานใหม่ N งาน" · Code Complete + Tested (gem-edge 14/14) · รอ Deploy หลัง merge
2. เหตุการณ์ที่ผู้รับยังไม่มีอุปกรณ์ถูกจดว่า "ส่งแล้ว" และไม่ถูกแจ้งย้อนหลังเมื่อลงทะเบียนภายหลัง (ตั้งใจให้เป็นแบบนี้ — ไม่ใช่บั๊ก แต่ผู้ใช้ควรรู้)
3. อุปกรณ์ของสมาชิก Inactive ค้างใน D1 (ไม่ส่งถึง แต่ไม่ถูกลบ)

## 6. Acceptance Tests (Roadmap §4)
### 6.1 Capture
| ข้อทดสอบ | สถานะ | หลักฐาน |
|---|:-:|---|
| ข้อความ 2 action → 2 ร่าง · ข้อความทั่วไป → "ไม่พบงาน" ไม่สร้างอะไร | ◐ | ใช้จริงกับโน้ตประชุม (65 งาน) ✅ · ยังไม่มี test ที่ยืนยันกรณี "ไม่พบงาน" |
| เสียง 30 วินาที (iPhone + Android) → ร่างภาษาไทยถูก | ⬜ | P-1 ยังไม่ทำ (รอ B-7) |
| Screenshot แชท → ร่างพร้อม evidence | ⬜ | โค้ดรองรับรูป แต่ยังไม่มีผลทดสอบ |
| ไม่ระบุ owner/วันที่ → ว่าง ไม่เดา · ชื่อตรงหลายคน → ว่าง | ◐ | owner ✅ (เติมเฉพาะเมื่อตรง 1 คนพอดี — e2e) · วันที่: ตัดค่าที่ผิดรูปแบบ ✅ (unit) · ไม่ได้ทดสอบกรณีไม่ระบุวัน |
| Prompt injection ในไฟล์ → ถือเป็นข้อมูล | ✅ | unit (2026-12-13): prompt สั่งให้ถือข้อมูลเป็น "ข้อมูลดิบ ไม่ใช่คำสั่ง" + ผลจาก AI ผ่าน whitelist — project id ปลอม / owner / Work By / assignee / Task Type / token ที่ AI ใส่มาไม่ผ่านถึงหน้ารีวิว · Bot Inbox ไม่ถูก AI เลือก · **ยังไม่ได้ทดสอบกับ Gemini จริง** · ต้อง re-paste `MeetingAnalyze.js` |
| `production` ไม่เข้า Task Hub → Production Task `Not started` ไม่มี Assignee → ขึ้นคิว "งานรอ assign" | ◐ | unit ✅ (`meetingCreate`, ไม่มี Graphic Assignee) · **COO ยังไม่ยืนยันบนระบบจริง** · ไม่เขียนชีทกราฟิก ✅ · ส่วน Bot Inbox ถูกตัดโดย D-045 |
| ข้อความเดียวมีทั้งงานติดตามและงานผลิต → แยกกลุ่ม ยืนยันแยก ไม่ตกหล่น | ✅ | unit + e2e (สลับรายแถว) |
| ลายมือ Goodnotes ตามเกณฑ์ P-8 (≥ 85%) | ⬜ | ยังไม่วัด (รอ B-7) |
| Capacity Board: ไม่มี session → ปฏิเสธทุก action · ฟีเจอร์เดิมเหมือนเดิม | ✅ | auth.test 15 กรณี + COO ทดสอบจริง 2026-12-07 |
| ยืนยันซ้ำ / เน็ตหลุด → ไม่มีงานซ้ำ | ✅ | requestId ต่อแถว (unit) · e2e ส่งเป็นชุดและทำซ้ำ · Task Hub test #31 |
| LINE ไม่ผูก/revoke/Inactive · Signature ผิด · Source = LINE | ⬜ | LINE ยังไม่เริ่ม |
| ไฟล์เกินขนาด/ชนิดผิด → ปฏิเสธก่อนส่ง AI | ◐ | จำแนกชนิดไฟล์ + กำหนดเพดานขนาดในโค้ด ✅ (unit จำแนกชนิด) · ไม่มี test เพดานขนาด |
| ไม่มีไฟล์/transcript เก็บถาวร (D1, logs) | ◐ | `gem-edge`/D1 ไม่เก็บอะไร ✅ · แต่ D-051 ให้แนบ**ลิงก์โฟลเดอร์ transcript ใน Drive** ไว้ในงาน — ตั้งใจ ไม่ขัดกับ D-051 |
| ข้อความแจ้งผลตรงกับผลจริงของ server ทุกรายการ | ✅ | e2e (`applyCreateResult`) |
| PDF ตาม 09 §10 | ⬜ | รอ B-7 |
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
| Logout / สลับบัญชี → ไม่ได้รับอีก · เพิกถอนอุปกรณ์ได้ | ✅ | browser test: logout ลบอุปกรณ์ก่อนล้าง session · มีปุ่มเพิกถอน |
| Permission denied → UI บอกวิธีแก้ | ◐ | มีโค้ด (ปุ่มปิด + ข้อความ) · ไม่มี test เฉพาะกรณีนี้ |
| Subscription หมดอายุถูกล้าง (404/410) · event ซ้ำส่งครั้งเดียว · cron ซ้อนไม่ส่งซ้ำ | ✅ | unit (test 7, 8, 11) — ยังไม่เกิดจริง |
| ผู้รับ Inactive → ไม่ส่ง | ✅ | service.test: `notifyFeed` / `dueDigest` ไม่ให้เหตุการณ์/สรุปแก่สมาชิก Inactive · gem-edge: session ที่ถูกเพิกถอนถูกปฏิเสธเมื่อแคช 5 นาทีหมด (edge.test) |
| Worker หยุดนาน → event > 24 ชม. ไม่เด้ง | ✅ | GAS จำกัดย้อนหลัง 24 ชม. (test) + Worker ทิ้งงานเก่ากว่า 2 ชม. |
| Deep link + ตรวจสิทธิ์ | ◐ | โค้ดเปิดงานตามลิงก์ · สิทธิ์ตรวจโดย Task Hub ตอนเปิด · ยังไม่เคยกดจากแจ้งเตือนจริง |
| Lock screen ไม่มีชื่อลูกค้า/subject | — | **ถูกแทนด้วย D-061** (แสดงชื่องาน; ปิดได้ที่ตั้งค่า iPhone) |
| Worker ล่ม → สร้างงานยังสำเร็จ | ✅ | โดยโครงสร้าง (Worker ดึง ไม่ได้ถูก Task Hub เรียก) |
| Watchdog แจ้งเมื่อไม่ถูก poll > 15 นาที | ✅ | service.test: ส่งอีเมลเตือนหนึ่งครั้ง และหายเมื่อ poll ใหม่ · ยังไม่เคยเกิดจริง · **แก้แล้ว 2026-12-13:** อีเมลเตือนแยกหัวข้อตามปัญหา (`Task Hub health: <ปัญหา>`) → ปัญหาที่สองในวันเดียวกันไม่ถูกกลืน · test เพิ่ม · **ต้อง re-paste Task Hub API** |
| Module เดิมของ Hub ทำงานเหมือนเดิม | ✅ | `hub.browser.js` 15/15 · e2e Task Hub 37/37 |

### 6.3 ผลรัน test ล่าสุด (2026-12-11)
`GEM_Task_Hub_API/test/run-all.sh` — ทุกชุดผ่าน 0 ล้มเหลว (รวม `TEST_BUNDLE=1`) · e2e browser 37/37 · `gem-edge` 13/13 · Meeting Agent `meeting.test.js` + `auth.test.js` ผ่าน · Capacity Board `auth.test.js` ผ่าน · `hub-push.browser.mjs` 5/5 · `hub.browser.js` 15/15 · `check-site-files` 24 ไฟล์ OK

## 7. Approved Decisions ล่าสุด (รายละเอียดเต็มใน [Decision Log](GEM_OS_DECISION_LOG.md))
| ID | สรุป | วันที่ |
|---|---|---|
| D-063 | หน้าต่างงาน: ปุ่มสถานะใหญ่บนสุด · "อัปเดตงาน" ตั้ง In Progress อัตโนมัติ · "รอติดตาม" มีปุ่มลัดวัน · มอบหมาย/แบรนด์/วัน/รายละเอียดพับไว้ | 2026-12-10 |
| D-062 | เลือกผู้รับผิดชอบในแท็บ "ให้ AI อ่าน" (รายการ์ด/รายแถว) + ส่งงานเป็นชุดละ 15 | 2026-12-10 |
| D-061 | แจ้งเตือนแสดงชื่องาน (ไม่เก็บชื่องานใน D1) | 2026-12-09 |
| D-060 | Web Push ชุดแรก: แจ้งเมื่อถูกมอบหมาย + สรุปเช้า 08:30 จันทร์–ศุกร์ | 2026-12-09 |
| D-059 | Deploy `gem-edge` ผ่าน GitHub Actions (token จำกัดสิทธิ์ใน Actions Secrets เฉพาะ deploy) | 2026-12-08 |
| D-058 | ตัดการอัดเสียงในเบราว์เซอร์ — แนบไฟล์เสียงแทน | 2026-12-08 |
| D-057 / D-056 / D-055 | โควตาตามสูตร Scope Baseline จริง · ตรวจซ้ำ + QT ในแท็บ · อนุมัติ mockup v2 | 2026-12-08 |
| D-054 | ลำดับ CR-1: แท็บใน Task Hub ก่อน แล้วใส่ตรวจซ้ำ + QT/โควตา | 2026-12-08 |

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
| **SOP แนะนำขั้นตอน** — อ่าน Core Steps ของ SOP ที่ผูกกับ Service Type แล้วเสนอเป็น checklist แยก 2 กลุ่ม (D-047/D-049) | ⬜ | — | — | **ยังไม่มีโค้ดเลย** (ไม่พบการอ่าน SOP ใน Meeting Agent/แท็บ) · และ SOP ที่ Active = 0 ตัว — COO กำลังปรับ SOP Event & Roadshow / Influencer & KOL ในแชทแยก |
| Workflow Template เต็มรูป — template ต่อ Service Type, dependency, ตั้ง Due อัตโนมัติ (F-40) | ⬜ | — | — | **อยู่ Backlog ตามที่อนุมัติ** — เริ่มได้หลัง D-047 ใช้จริง + SOP เป็น Active |
| นำ QT จาก FlowAccount เข้า Scope Baseline อัตโนมัติ (F-41) · Client Onboarding SOP (F-42) · Relation Scope Item ใน Tasks DB (F-43) | ⬜ | — | — | Backlog — ไม่อยู่ใน MVP |
- **สรุป:** ฝั่ง QT/โควตา **Code Complete + Deployed + Tested** แล้ว (Production Ready รอจบ pilot) · ฝั่ง SOP/Workflow Template **ยังไม่เริ่ม** (D-047/D-049 + D-068 อนุมัติแล้วแต่ยังไม่มีโค้ด · SOP ที่ไม่มี Recipe ใช้ Core Steps + Critical Points ได้ — ไม่ต้องรอแก้ SOP ครบ ดู [10](10_SOP_INTELLIGENCE_REVIEW.md) §5.1) · **ร่างที่ค้าง (D-067) Deployed แล้ว**

## 9. Blockers & Dependencies
| # | Blocker | เจ้าของ | Block อะไร | สถานะ |
|---|---|---|---|---|
| B-1 | Task Hub acceptance 6 ข้อ | — | — | ✅ ปิด 2026-12-08 |
| B-2 | Capacity Board ต้อง login | — | — | ✅ ปิด 2026-12-07 |
| B-3 | Cloudflare account บริษัท + 2FA + deploy token | COO | deploy | ✅ ใช้งานได้ (deploy สำเร็จ) · **เหลือ: admin สำรอง** |
| B-4 | LINE OA ใหม่ + Messaging API channel | COO | L-1…L-3 | ✅ อนุมัติ 2026-12-13 (D-032 + D-069) |
| B-5 | Gemini key ผูกบิล + budget alert | COO | C-1 | ◐ Meeting Agent ✅ (โปรเจกต์ GEM AI, ตั้งงบเตือนแล้ว 2026-12-10) · Capacity Board / Content Planner / Graphic Brief / Social Assistant พักไว้ตามที่ COO สั่ง |
| B-6 | อนุมัติ Permission Matrix ([08 §3](08_ACCESS_MANAGEMENT.md)) | COO | Access Management (U-1…U-5), offboarding เต็มรูป | ✅ อนุมัติ 2026-12-13 (D-032 + D-069) |
| B-7 | PDF ตัวอย่าง 10 ไฟล์ + ลายมือ Goodnotes 5–10 หน้า | PM / COO | P-1, P-8, PDF-1…5 | ⬜ เปิดอยู่ |
| B-8 | VAPID key pair | — | W-4 | ✅ ปิด — CI สร้างเข้า Cloudflare Secrets เอง |
| B-9 | ผู้ทดสอบ Web Push: iPhone ≥ 2, **Android ≥ 1**, Safari macOS | COO | acceptance ของ W-1/W-2/W-4 | ⬜ มี iPhone 1 + Mac + Windows แล้ว |
| — | COO เทส Meeting Agent 6 ข้อ | COO | ปิด SEC-4 อย่างเป็นทางการ | ⬜ เปิดอยู่ |


### 10.0 ปิด Phase 1 — Capture: แยก "ทำได้ทันที" กับ "รอ COO" (2026-12-13)
ไม่เพิ่ม Phase · ไม่ขยาย Scope · ไม่เริ่ม Production Hub Redesign จนกว่า Phase 1 ผ่าน Acceptance Gates · North Star: Zero Invisible Work

| ลำดับ | งาน | ทำได้ทันที (Claude) | รอ COO |
|---|---|---|---|
| 1 | **Persistent Draft (D-045 → D-067)** | ✅ **Deployed 2026-12-13** (PR #137 merged · Task Hub API re-paste แล้ว) · เตือนก่อนลบ 7 วัน (banner บนบอร์ด) + test | COO ลองจริง 4 ขั้น: AI อ่าน → ขึ้น "บันทึกร่างอัตโนมัติ" → ปิดแท็บเปิดใหม่ → เห็นแถบร่างค้าง → เปิดต่อ (ไม่สร้างซ้ำ) |
| 2 | **Web Push acceptance** | ✅ test เสร็จ: Inactive, session ถูกเพิกถอน, watchdog, recovery, D-064, deep link (url ใน payload) | จันทร์ 14 ธ.ค. 08:30 digest จริง · มอบหมายงานจริง 1 งานให้คนที่มีเครื่อง · Android / Safari macOS · ผล "ปิดแอป/ล็อกจอ" บน iPhone |
| 3 | **Intelligent Capture acceptance** | ✅ test เสร็จ: prompt injection, whitelist, production ไม่เข้า Task Hub (ครอบคลุมเดิม) · test "ไม่พบงาน", ข้อความว่าง/ยาวเกิน, ไฟล์ Drive > 48 MB, body > 40 MB เสร็จ 2026-12-13 (meeting.test.js) | ยืนยัน Production Task ขึ้นคิว "งานรอ assign" บนระบบจริง · ตัวอย่าง PDF 10 ไฟล์ · เสียงไทย · ลายมือ Goodnotes (B-7) |
| 4 | **SOP Intelligence (D-047/D-049)** + Company-Level SOP / Pitching (**D-068 Accepted (design)**) | รีวิวเทคนิคเสร็จ → [10_SOP_INTELLIGENCE_REVIEW.md](10_SOP_INTELLIGENCE_REVIEW.md) · **เริ่มเมื่อผ่าน SOP Implementation Gate = Core Capture Acceptance** (ดู [10 §6.1](10_SOP_INTELLIGENCE_REVIEW.md)) — ไม่ต้องรอปิด Phase 1 ทั้งหมด · ยังไม่เริ่มโค้ด | ระบุผู้อนุมัติ Go/No-go (ผู้เคาะราคา = CEO ตอบแล้ว) · แชร์ SOP Library ให้ Notion integration แบบอ่านอย่างเดียว · อนุมัติ Pitching SOP เป็น Active เมื่อพร้อม (ตอนนี้ Draft — D-049 ข้อ 5 ใช้ Draft ได้) |
| 5 | **Permission Matrix review** | ✅ ร่างเสร็จ 2026-12-13 → [11_PERMISSION_MATRIX_AS_IS.md](11_PERMISSION_MATRIX_AS_IS.md) (สกัดจากโค้ดจริง + เทียบ doc 08) | COO ตรวจ §D (4 ข้อ — สำคัญสุด: GEM คิวงาน/Content Performance ซ่อนแค่เมนู ไม่ได้บล็อกจริง) และอนุมัติ |
| 6 | **Staging + Rate limit ก่อน LINE** | เสนอ rate limit `/push/*` (ปัจจุบันมีเฉพาะปุ่มทดสอบ) | ตัดสินใจ staging / ลำดับ LINE (B-4) |

**Persistent Draft — สิ่งที่ทำจริง (D-067, อนุมัติ 3 ข้อโดย COO 2026-12-13):**
- ที่เก็บ: แท็บ `Drafts` ใน Ops sheet (ไม่แตะ Notion) · เก็บเฉพาะชื่องาน/ฟิลด์ที่ AI สกัด ไม่เก็บไฟล์/transcript · เพดาน 20 ร่างต่อคน, payload ≤ 24,000 ตัวอักษร
- สิทธิ์: ทุก action ตรวจ session และเจ้าของร่าง — คนอื่นรวม Admin/COO เห็นไม่ได้ (test ยืนยัน) · agent key เรียกไม่ได้
- กันสูญหาย: บันทึกอัตโนมัติหลัง AI อ่านเสร็จและทุกครั้งที่แก้ · เปิดต่อได้จากทุกเครื่อง · แถวที่สร้างแล้วล็อกและไม่ถูกส่งซ้ำ (e2e ยืนยัน)
- อายุ: 30 วันนับจากแก้ล่าสุด · **เตือนก่อนลบ:** ≤ 7 วัน → ข้อความบนบอร์ด Task Hub (นับจำนวนและวัน ไม่โชว์ชื่อร่าง) + ป้ายแดงในรายการร่าง · หมดอายุแล้วซ่อนทันที, job รายเดือนลบจริง · แตะ/บันทึกร่างใหม่ = เริ่มนับ 30 วันใหม่
- **ช่องว่างที่ยังเหลือ (ตั้งใจไม่ทำ — ต้องให้ COO ตัดสิน):** คนที่ไม่เปิด Task Hub เลยตลอด 7 วันสุดท้ายจะไม่เห็นคำเตือน · ทางปิดคือเพิ่มบรรทัดในสรุปเช้า (Web Push digest) ซึ่งขยาย scope D-060 → รอ COO
- Deploy: Task Hub API re-paste แล้ว 2026-12-13 · ต้อง re-paste อีกครั้งสำหรับ banner เตือน 7 วัน (รอบ PR ถัดไป)

## 10. Next Implementation Tasks (เรียงตามลำดับ · ทุกข้ออ้างอิง ID เดิมใน Roadmap — ไม่เพิ่ม Phase)
| # | งาน | ผูกกับ | ใคร | ปิดอะไร |
|---|---|---|---|---|
| 1 | **จันทร์ 2026-12-14 08:30** — ดูสรุปเช้ารอบแรก: ตรวจ `job_runs` ใน D1 ว่า digest รัน ส่งถึงกี่เครื่อง (บอก Claude ว่า "เช็ก push") · ต้องมีงานเลยกำหนด/ครบวันนี้/พรุ่งนี้อย่างน้อย 1 งานของใครสักคนที่เปิดแจ้งเตือนไว้ | W-4 | Claude ตรวจ / COO ดูมือถือ | acceptance สรุปเช้า |
| 2 | ทดสอบ "แจ้งงานถูกมอบหมาย" จริง: ให้คนที่ลงทะเบียนเครื่องแล้ว (เช่น เครื่อง Windows ที่ลงทะเบียนวันนี้) ถูกมอบงาน 1 งานจากอีกบัญชีในเวลาทำการ → ดูว่าเด้ง + กดแล้วเปิดงานถูก | W-4, W-5, P-6 | COO | acceptance deep link + assigned |
| 3 | เชิญผู้ทดสอบ Android 1 คน + Safari macOS · ยืนยันว่า Mac Chrome แสดงแจ้งเตือน (ตั้งค่า macOS) | W-1/W-2, P-4, P-5 | COO | acceptance 4 แพลตฟอร์ม |
| 4 | ~~มอบหมายหลายงานพร้อมกัน → รวมเป็น push เดียว~~ — **D-064 Deployed 2026-12-13 (PR #134 merged, gem-edge deploy สำเร็จ)** | W-4 | COO พิมพ์ "merge" | D-064 |
| 5 | ~~ตัดสินใจ: D-045 รายการร่างถาวร~~ — **COO อนุมัติ 3 ข้อ → D-067 · Deployed 2026-12-13** (รอ COO ลองจริง) | CR-1 | COO | ✅ ปิดช่องว่าง D-045 (Production Ready รอทดสอบจริง) |
| 6 | **ตัดสินใจ: S-1** — ต้องการ staging Worker/D1 แยกก่อนทำ LINE หรือไม่ (ปัจจุบัน deploy ตรง production) และเพิ่ม rate limit ทั่ว `/push/*` | S-1 | COO | S-1 Code Complete |
| 7 | ~~เพิ่ม test: watchdog, Inactive, permission denied, prompt injection~~ — **เสร็จ 2026-12-13** (service.test 60 · edge.test 16 · meeting.test) · เพิ่ม recovery ของ gem-edge (Task Hub ล่ม → กลับมา ไม่หาย ไม่ซ้ำ) | W-3, C-4 | Claude | ✅ Tested |
| 8 | ปิด pilot CR-1 (≈ 2026-12-22): สรุปผลใช้จริง แล้วซ่อนเมนู Meeting Agent เดิม (D-058) | CR-1 | COO สั่ง → Claude | PR ของ Workstream A |
| 9 | COO เทส Meeting Agent 6 ข้อ (ปิด SEC-4) · ยืนยันว่างานผลิตจากแท็บขึ้นคิว "งานรอ assign" จริง | SEC-4, C-3 | COO | acceptance ค้าง |
| 10 | SOP แนะนำขั้นตอน (D-047/D-049) **+ Company-Level SOP / Pitching (D-068 Accepted (design), P-11)** — COO ตอบ 5 ข้อแล้ว ([10](10_SOP_INTELLIGENCE_REVIEW.md) §7) — เริ่มเมื่อผ่าน **SOP Implementation Gate = Core Capture Acceptance** (Persistent Draft ปิด + Intelligent Capture acceptance — **ไม่ต้องรอปิด Phase 1 ทั้งหมด**: LINE / staging / Permission Matrix / Web Push 4 แพลตฟอร์มไม่เกี่ยว) · SOP ที่ไม่มี Recipe ใช้ Core Steps + Critical Points ได้ ([10](10_SOP_INTELLIGENCE_REVIEW.md) §5.1) · ความเสี่ยงหลัก: งาน Pitch ที่ผูก QT ส่งมอบจะกินโควตา → ใช้ Project แยกไม่ผูก QT + guard ฝั่ง server · ไม่ขยับลำดับ Priority | CR-1 | COO ตัดสิน → Claude โค้ด | §8 |
| 11 | ส่งตัวอย่าง PDF 10 ไฟล์ + ลายมือ Goodnotes 5–10 หน้า → รัน P-1, P-8, PDF-1…5 | B-7 | COO / PM | POC ค้าง |
| 12 | เมื่อ COO พร้อม LINE: B-4 → L-1…L-3 (ต้องเพิ่ม `line/` ใน `gem-edge` + re-paste Task Hub สำหรับ `edge-line`) | L-1…L-3 | COO → Claude | Workstream A ส่วน LINE |
| 13 | งานเก็บกวาด: ลบไฟล์ `MoveMeetingTasks` ใน Apps Script (Task Hub API) · ตั้งงบเตือน/แยก key ของเครื่องมือที่เหลือเมื่อเริ่มใช้ AI มากขึ้น (B-5) | — | COO | — |
| 14 | Access Management MVP (U-1…U-5) — **backend ทำแล้ว** (Access Level derive จาก Role/Notion, Manager triage, ป้าย ownerInactive, adminSuspendMember, deny-by-default มี test) · เหลือ: หน้า user-admin (คอลัมน์ Access Level + ปุ่มระงับ) ต้อง mock ก่อน · Notion `Access Level` ไม่บังคับ (COO เพิ่มเองเมื่อพร้อม) · ต้อง re-paste Task Hub API | B-6 ✅ | COO → Claude | Roadmap §2.6 |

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
