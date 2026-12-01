# GEM Task Hub — C. Implementation Plan (V1)

**สถานะ:** Draft รออนุมัติ · เริ่มขั้น 1 ได้หลังอนุมัติ Architecture + Schema เท่านั้น

---

## 1. Files to Create

| Path | หน้าที่ |
|---|---|
| `GEM_Task_Hub_API/appsscript.json` | timezone `Asia/Bangkok`, webapp `USER_DEPLOYING` / `ANYONE_ANONYMOUS` |
| `GEM_Task_Hub_API/.clasp.json` | scriptId ของโปรเจกต์ใหม่ (สร้างตอน deploy) |
| `GEM_Task_Hub_API/Router.js` | `doGet`/`doPost` ที่เดียว (กฎเดียวกับ Capacity Board `Router.js`) |
| `GEM_Task_Hub_API/Config.js` | อ่าน Script Properties + tab `Config` |
| `GEM_Task_Hub_API/Auth.js` | verify Google ID token, ออก/ตรวจ session, ตรวจ agent key, role check |
| `GEM_Task_Hub_API/NotionRepo.js` | โค้ดเดียวที่เรียก Notion; map page ↔ task object; retry/backoff |
| `GEM_Task_Hub_API/Rules.js` | **pure functions**: `computeFlags`, `validateTransition`, `businessDaysBetween`, `isMeaningfulProgress`, `normalizeSubject` |
| `GEM_Task_Hub_API/TaskService.js` | action handlers ตาม API contract |
| `GEM_Task_Hub_API/Logs.js` | เขียน Intake/Activity/Reminder/Error + ตัด secret |
| `GEM_Task_Hub_API/Jobs.js` | daily check 08:15, reconciliation 02:00, monthly log archive, `installTriggers()` |
| `GEM_Task_Hub_API/Setup.js` | `setupLogSheet()` ครั้งเดียว (ไม่สร้าง Notion DB จากโค้ด — สร้างมือตาม schema ที่อนุมัติ) |
| `GEM_Task_Hub_API/test/mock-gas.js` | mock GAS globals (แบบเดียวกับ `Content_Planner_GAS/test/mock-gas.js`) |
| `GEM_Task_Hub_API/test/*.test.js` | Node tests: rules, auth, idempotency, service (Notion mock) |
| `GEM_Task_Hub_API/SETUP.md` | ขั้นตอน deploy และ Script Properties |
| `task-hub.html`, `task-hub.js`, `task-hub.css` | หน้า Task Hub ใน Hub (root ของ repo เหมือน `content-planner.html`) |
| `docs/manuals/task-hub-manual.md` | คู่มือผู้ใช้ภาษาไทย (หลัง Pilot) |

## 2. Files to Modify

| Path | การเปลี่ยน | ความเสี่ยง |
|---|---|---|
| `index.html` | เพิ่มเมนู "Task Hub" 1 บรรทัดใน sidebar (`openToolAdaptive(this,'Task Hub','task-hub.html')`) | ต่ำ |
| `app.js` | ไม่แก้ (ถ้าจำเป็นต้องเพิ่มการ์ดใน Dashboard ค่อยเสนอแยก) | — |

**ไม่แก้:** Capacity Board, Content Planner, Meeting Agent, Tasks DB, Projects DB ใน V1

## 3. Dependencies

ไม่มี npm runtime dependency · ใช้ Google Identity Services script (`accounts.google.com/gsi/client`) โหลดจาก Google เท่านั้น · Node (มีอยู่แล้ว) ใช้รัน test

## 4. Implementation Sequence

| # | งาน | ผลลัพธ์ที่ตรวจได้ | ขนาด |
|---|---|---|---|
| 0 | **อนุมัติ** Architecture + Schema + ADR · ปิด Blocker B3, B5, B6 | เอกสาร Approved | — |
| 1 | สร้าง Notion DB **Staging** ตาม schema + Fallback views; ตรวจ Brands schema (B4) | DB staging ใช้งานได้ | S |
| 2 | `Rules.js` + tests ครบ R01–R11 (TDD) | `node …/rules.test.js` ผ่านทั้งหมด | M |
| 3 | `NotionRepo.js` + `TaskService.js` + `Logs.js` + tests ด้วย Notion mock (idempotency, partial failure, conflict) | tests ผ่าน | L |
| 4 | `Auth.js` (Google ID token + session + agent key + pilot allowlist) + tests | ปฏิเสธ unauthorized ได้ทุกกรณีใน test | M |
| 5 | Deploy API **staging** + `health` | `health` ตอบ ok | S |
| 6 | `task-hub.html`: login → Morning Board → Task list/filters → Quick Capture → Drawer actions | ใช้งานได้บน staging, desktop และมือถือ | L |
| 7 | `Jobs.js` + triggers + email alert | job รันจริง 1 รอบ, error ทดสอบส่งอีเมล | M |
| 8 | ทดสอบตาม brief §19 ครบทุกข้อบน staging (checklist ใน §7) | ผลทดสอบบันทึกใน PR | M |
| 9 | Production: สร้าง DB จริง, deploy API, เพิ่มเมนูใน `index.html` → **COO Pilot 2 สัปดาห์** | COO ใช้งานจริง | S |
| 10 | Hermes adapter (หลังปิด B1): create/search/list/update/complete | Hermes สร้างงานแล้วเห็นใน Hub | M |

Phase 2+ (CEO, PM, Projects/Tasks integration, LINE, Meeting Agent) วางแผนแยกหลัง Pilot

## 5. Expected Recurring Costs

| รายการ | ค่าใช้จ่าย |
|---|---|
| Google Apps Script, Google Sheet log, MailApp alert | 0 (อยู่ใน quota ฟรี) |
| GitHub Pages | 0 |
| Notion | ใช้ plan เดิม (+1 database, ไม่เพิ่ม seat) |
| Google Sign-In | 0 |
| AI | 0 ใน V1 (Hermes ใช้ของเดิมของ COO) |

## 6. Rollback Plan

- **Frontend:** revert commit ที่เพิ่มเมนูใน `index.html` → Task Hub หายจาก Hub ภายในรอบ deploy ถัดไป ระบบอื่นไม่ถูกแตะ
- **API:** GAS เก็บทุก version → ชี้ deployment กลับ version ก่อนหน้า หรือปิด deployment
- **Data:** Notion DB อยู่ต่อและเปิดใช้ผ่าน Fallback views ได้ ไม่มีข้อมูลหาย · ไม่มีการแก้ DB เดิม จึงไม่ต้อง rollback DB อื่น
- **Hermes:** ยกเลิก key ใน `AGENT_KEYS` → ตัดสิทธิ์ทันที

## 7. Testing Plan (map กับ brief §19)

| # | Test (brief §19) | วิธีทดสอบ |
|---|---|---|
| 1 | สร้างงานด้วย Subject อย่างเดียว | unit + manual staging → Status = Inbox |
| 2 | สร้างผ่าน Hub โดยไม่ใช้ Hermes | manual staging |
| 3 | งานจาก Hermes ปรากฏใน Hub | integration หลังขั้น 10 |
| 4 | Retry ไม่สร้างซ้ำ | unit (requestId เดิม 2 ครั้ง) + manual (ส่งซ้ำตอน timeout) |
| 5 | Assign / Reassign ถูกต้อง | unit: Ack ถูกล้าง, Assigned At ใหม่ |
| 6 | Waiting ไม่มี Follow-up ถูก flag/ปฏิเสธ | unit R05 |
| 7 | Active ไม่มี Next Action ถูก flag | unit R04 |
| 8 | Overdue ถูกต้อง | unit R06 ที่ขอบเวลา 23:59/00:00 Asia/Bangkok |
| 9 | แก้ metadata ไม่ reset Stale | unit `isMeaningfulProgress` |
| 10 | ปิดงานไม่มีผลลัพธ์ไม่ได้ | unit R09 |
| 11 | Production Task Done ไม่ปิด Commitment | unit + ตรวจว่าไม่มีโค้ดใดเขียน Status จาก Tasks DB |
| 12 | API failure ไม่แสดง false success | unit (Notion mock คืน 500) + manual ตัด network |
| 13 | Dashboard ไม่แสดงข้อมูลผิดเมื่อ API ล้ม | manual: Board แสดง error state ไม่ใช่ตัวเลขเก่า |
| 14 | Unauthorized อ่าน/แก้ไม่ได้ | unit Auth: ไม่มี session, session ปลอม, หมดอายุ, ไม่อยู่ pilot, PM แก้งานคนอื่น |
| 15 | ระบบเดิมของ Hub ทำงานปกติ | manual เปิดทุกเมนูเดิมหลังเพิ่มเมนู |
| 16 | ระบบหลักทำงานได้เมื่อ Hermes ล่ม | manual: ปิด agent key แล้วใช้ Hub ต่อ |

## 8. Pre-approval Checklist (ต้องตอบก่อนเริ่มขั้น 1)

- [ ] อนุมัติ schema ใน Architecture §4 (โดยเฉพาะ Owner/Created By = relation ไป GEM Team Member)
- [ ] อนุมัติแนวทาง login: Google Sign-In + session (ADR-004)
- [ ] B3: บัญชีทีมเป็น Google Workspace หรือ gmail
- [ ] B5: ใช้ Notion integration เดิมหรือสร้างใหม่ (แนะนำ: สร้างใหม่ ชื่อ "GEM Task Hub API" ให้สิทธิ์เฉพาะ DB ที่ต้องใช้)
- [ ] B6: ใครสร้าง OAuth Client ID ใน Google Cloud
- [ ] B1: ข้อมูล Hermes (ไม่บล็อกขั้น 1–9)
- [ ] ตั้ง Notion DB ให้คนทั่วไปอ่านอย่างเดียวหรือไม่ (ADR-007)
