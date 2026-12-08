# GEM Task Hub — C. Implementation Plan (V1)

**สถานะ:** Rev 2 — **Approved** (COO, 2026-12-02: ADR-013, retention 24 เดือน, note ≥ 5 ตัวอักษร, pilot 2 สัปดาห์ COO คนเดียว, Notion Plus)

## ความคืบหน้า (อัปเดต 2026-12-02)

| ขั้น | สถานะ | หลักฐาน |
|---|---|---|
| 1 Staging DB | ✅ | Notion `GEM Task Hub (Staging)` ใต้ Projects Manager · prefix `HUBSTG` · views Inbox / Waiting / By Status |
| 2 Rules | ✅ | `test/rules.test.js` 23 ผ่าน |
| 3 Auth / Principal / Permissions | ✅ | `test/auth.test.js` 27 ผ่าน (รวม token ปลอม, alg none, nonce ซ้ำ, revoke, role change, agent key) |
| 4 Idempotency / Notion / Service / Logs | ✅ | `test/service.test.js` 37 ผ่าน |
| 5 Jobs + watchdog | ✅ | อยู่ใน service tests (#17, #27, #29, #30) |
| 6 Deploy staging | ⏳ รอ COO | ต้องมี integration, OAuth Client ID, Script ID → `GEM_Task_Hub_API/SETUP.md` |
| 7 Frontend | ✅ (โค้ด) | `task-hub.html/js/css` · `test/e2e.browser.js` 8 ผ่าน (desktop, iframe, iPhone) · รอใส่ API URL หลังขั้น 6 |
| 8 Hermes | ✅ (client) | `tools/hermes-taskhub/` · `test/hermes-client.test.js` 3 ผ่าน · ทดสอบจริงหลังขั้น 6 |
| 9 Acceptance บน staging | ✅ | COO ทดสอบบนระบบจริงผ่านหมด 2026-12-08 — ข้อที่ต้องทำบนระบบจริง: #2, #3, #15, #21, #32 (Google Sign-In จริง), #34 (สิทธิ์ Notion) |
| 10–11 Production + Pilot | ⏳ | ขออนุมัติแยก |

---

## 1. Files to Create

| Path | หน้าที่ |
|---|---|
| `GEM_Task_Hub_API/appsscript.json` | `Asia/Bangkok`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`, V8 |
| `GEM_Task_Hub_API/.clasp.json` | scriptId (ได้ตอนสร้างโปรเจกต์) |
| `GEM_Task_Hub_API/Router.js` | `doGet`/`doPost` ที่เดียว |
| `GEM_Task_Hub_API/Config.js` | Script Properties + tab `Config` (thresholds, holidays, permissions) |
| `GEM_Task_Hub_API/Guard.js` | ปฏิเสธเร็ว, จำกัดขนาด payload, global throttle |
| `GEM_Task_Hub_API/Jwt.js` | ตรวจ RS256 ด้วย BigInt + JWKS cache + ตรวจ claims |
| `GEM_Task_Hub_API/Auth.js` | nonce, login, session store, logout, revoke, agent key |
| `GEM_Task_Hub_API/Principal.js` | สถานะสมาชิกปัจจุบัน (cache 5 นาที) + invalidate |
| `GEM_Task_Hub_API/Permissions.js` | `canSeeTask`, `canDo` จากตาราง role → permission |
| `GEM_Task_Hub_API/Rules.js` | pure: flags, `windowExpired`, deadline semantics, meaningful progress, transitions |
| `GEM_Task_Hub_API/Idempotency.js` | Requests ledger + cache + payload hash |
| `GEM_Task_Hub_API/NotionRepo.js` | Notion I/O, retry, ambiguous-create lookup, page-body progress notes |
| `GEM_Task_Hub_API/TaskService.js` | action handlers |
| `GEM_Task_Hub_API/Logs.js` | log พร้อม `redact()` + fallback queue |
| `GEM_Task_Hub_API/Jobs.js` | dailyCheck, reconcile, repairLogs, retention, watchdog, `installTriggers()` |
| `GEM_Task_Hub_API/Setup.js` | `setupOpsSheet()` ครั้งเดียว |
| `GEM_Task_Hub_API/test/mock-gas.js` + `test/*.test.js` | Node tests (pattern เดียวกับ `Content_Planner_GAS/test/`) |
| `GEM_Task_Hub_API/SETUP.md` | ขั้นตอน deploy + Script Properties + การตั้ง trigger |
| `tools/hermes-taskhub/` | client อ้างอิงขนาดเล็ก (Node script ไม่มี dependency) + README สำหรับเชื่อม Hermes |
| `task-hub.html`, `task-hub.js`, `task-hub.css` | หน้า Task Hub |

## 2. Files to Modify

| Path | การเปลี่ยน | เมื่อไร |
|---|---|---|
| `index.html` | เพิ่มเมนู "Task Hub" 1 บรรทัด | ขั้น 10 (production) เท่านั้น |

**ไม่แก้** เครื่องมือเดิมใน V1 รวมถึง Capacity Board, Content Planner, Meeting Agent, Tasks/Projects/Team Member DB และระบบ login ของเครื่องมืออื่นใน Hub

## 3. Dependencies

- ไม่มี npm runtime dependency
- Google Identity Services script `https://accounts.google.com/gsi/client` (ทั้ง frontend)
- Google JWKS `https://www.googleapis.com/oauth2/v3/certs` (ฝั่ง server)
- Node ใช้รัน test เท่านั้น

## 4. Implementation Sequence

| # | งาน | ผลลัพธ์ที่ตรวจได้ | ขนาด |
|---|---|---|---|
| 0 | **Final Approval** + COO ทำ setup (§8) | integration, OAuth Client ID, Apps Script project พร้อม | — |
| 1 | สร้าง Notion DB **Staging** ตาม schema Rev 2 + Fallback views | DB พร้อม, ตรวจ relation Company/Brand | S |
| 2 | `Rules.js` + tests (flags ทั้งหมด, business days, deadline, meaningful progress) | tests ผ่าน | M |
| 3 | `Jwt.js` + `Auth.js` + `Principal.js` + `Permissions.js` + tests (ตรวจกับ key ที่สร้างใน Node `crypto`) | tests ผ่าน รวมถึง token ปลอม/หมดอายุ/ผิด aud/nonce ซ้ำ | L |
| 4 | `Idempotency.js` + `NotionRepo.js` + `TaskService.js` + `Logs.js` + tests (Notion/Sheet mock แบบสั่งให้ล้มได้) | tests ผ่าน รวม partial failure ทุกแถวใน Architecture §8.3 | L |
| 5 | `Jobs.js` + watchdog + tests | tests ผ่าน | M |
| 6 | Deploy API **staging** + `health` | `health` ผ่าน, sheet เป็น private | S |
| 7 | `task-hub.html` (UI ขั้นต่ำ: Board, Team summary, Views, Quick Capture, Drawer, แถบรายการรอยืนยัน) | ใช้ได้บน staging ทั้งใน iframe และมือถือ | L |
| 8 | **Hermes integration บน staging** (ย้ายมาก่อน pilot ตาม Review §9): key, client อ้างอิง, ทดสอบ 7 capability | Hermes สร้าง/ค้น/อัปเดต/ปิดงานบน staging ได้ | M |
| 9 | **Acceptance บน staging** ครบ §6 | ผลทดสอบบันทึกใน PR | M |
| 10 | Final go-live approval → สร้าง DB production, deploy API production, ตั้งสิทธิ์ Notion, เพิ่มเมนูใน Hub, ออก Hermes key production | production พร้อม | S |
| 11 | **COO Pilot 2 สัปดาห์** | ใช้งานจริง + ทบทวน | — |

Backlog แยก (สำคัญสูง ไม่อยู่ใน V1): ตรวจซ้ำและแก้ security findings ของเครื่องมือเดิม (Audit §7)

## 5. Expected Recurring Costs
0 บาท (GAS, Sheet, MailApp, GitHub Pages, Google Sign-In ฟรี · Notion ใช้ plan เดิม)

## 6. Testing Plan

**Brief §19 (เดิม)**

| # | Test | วิธี |
|---|---|---|
| 1 | สร้างงานด้วย Subject อย่างเดียว | unit + staging → Inbox |
| 2 | สร้างผ่าน Hub โดยไม่ใช้ Hermes | staging |
| 3 | งานจาก Hermes ปรากฏใน Hub | staging ขั้น 8 |
| 4 | Retry ไม่สร้างซ้ำ | unit + staging |
| 5 | Assign / Reassign | unit: Assigned By, Assigned At ใหม่, ล้าง Ack |
| 6 | Waiting ไม่มี Follow-up | unit R05 (ปฏิเสธ + flag เมื่อมาจาก Notion) |
| 7 | Active ไม่มี Next Action | unit |
| 8 | Overdue ถูกต้อง | unit: date-only และ datetime ที่ 23:59/00:00 เวลาไทย |
| 9 | แก้ metadata ไม่ reset Stale | unit ทุกแถว ✗ ใน Architecture §6.4 |
| 10 | ปิดงานไม่มีผลลัพธ์ไม่ได้ | unit |
| 11 | Production Task Done ไม่ปิด Commitment | unit + ตรวจโค้ด |
| 12 | API failure ไม่แสดง false success | unit + staging (ตัด network) |
| 13 | Dashboard ไม่แสดงข้อมูลผิดเมื่อ API ล้ม | staging |
| 14 | Unauthorized อ่าน/แก้ไม่ได้ | unit ทุก action + lookup + getRequestStatus |
| 15 | ระบบเดิมของ Hub ปกติ | staging + หลังขั้น 10 |
| 16 | ใช้งานได้เมื่อ Hermes ล่ม | staging: ปิด agent key |

**เพิ่มตาม Review §10**

| # | Test | วิธี |
|---|---|---|
| 17 | Inbox aging + escalation | unit `staleInbox` (ศุกร์→อังคาร, วันหยุด) + staging: อีเมล dailyCheck |
| 18 | Pending acknowledgement เห็นทันที | unit + staging: assign แล้ว Board ของผู้ assign และ Owner แสดงทันที |
| 19 | Assign โดยคนที่ไม่ใช่ผู้สร้าง | unit: Assigned By = ผู้ assign, ขึ้นใน Delegated ของผู้ assign ไม่ใช่ของผู้สร้าง |
| 20 | Manager acknowledge แทนไม่ได้ | unit: COO ack งานของคนอื่น → `FORBIDDEN` |
| 21 | Session ถูก revoke เมื่อ member ถูกปิด Active | unit + staging (ภายใน 5 นาที / ทันทีด้วย invalidate) |
| 22 | Role เปลี่ยนระหว่าง session | unit: สิทธิ์ตาม role ใหม่ใน request ถัดไปหลัง cache หมดอายุ |
| 23 | Cache ไม่รั่วข้ามผู้ใช้ | unit: ผู้ใช้ A เรียก board → ผู้ใช้ B ที่สิทธิ์น้อยกว่าเรียกทันที → ไม่เห็นงานของ A |
| 24 | Retry ซ้ำหลัง cache หมดอายุ | unit: ล้าง CacheService แล้ว retry → ได้ผลเดิมจาก ledger |
| 25 | requestId เดิม payload ต่าง | unit → `IDEMPOTENCY_MISMATCH` |
| 26 | Notion สร้างสำเร็จแต่ response หาย | unit: mock สร้างแล้ว throw timeout → lookup เจอ → ไม่สร้างซ้ำ |
| 27 | Notion สำเร็จแต่ log ล้ม | unit: `ok:true` + `LOG_DEFERRED` → repairLogs สร้าง log |
| 28 | Update พร้อมกัน | unit: 2 update ด้วย expectedVersion เดียวกัน → ตัวที่ 2 `CONFLICT` · staging: 2 แท็บ |
| 29 | Reconciliation หลังแก้ใน Notion | staging: แก้ Status เป็น Done ใน Notion → `editedOutsideHub` + `invalidClosure` · log ครั้งเดียว |
| 30 | Scheduled job ไม่รัน | unit: heartbeat เก่า / trigger หาย → alert + แถบบน Board |
| 31 | กู้คืนหลัง refresh | staging: ตัด network ระหว่างสร้าง → refresh → แถบรอยืนยัน → retry ไม่ซ้ำ |
| 32 | Google Sign-In: desktop iframe และ mobile | staging: Chrome desktop ใน Hub, Safari iOS, Chrome Android |
| 33 | Logout | staging: session ใช้ไม่ได้ทันที |
| 34 | Notion read-only ใช้ได้จริง | บัญชีทดสอบที่ไม่ใช่ admin แก้ DB ไม่ได้ |
| 35 | Log ไม่มี secret | unit `redact()` + ตรวจ sheet หลังทดสอบทั้งหมด |
| 36 | Hermes key: action นอก allowlist / member ถูกปิด | unit → `FORBIDDEN` / `UNAUTHENTICATED` |

## 7. Rollback Plan
- **Frontend:** revert commit เมนูใน `index.html`
- **API:** ชี้ deployment กลับ version ก่อนหน้า หรือปิด deployment
- **Data:** Notion DB อยู่ครบ เปิดผ่าน Fallback views ได้ · ไม่มีการแก้ DB เดิม
- **Sessions/Hermes:** `revokeSessions` ทั้งหมด · ปิด `AGENT_KEYS`

## 8. Setup ที่ COO ต้องทำ (ก่อนขั้น 1)

### 8.1 Notion integration
1. เปิด **notion.so/profile/integrations** → **+ New integration**
2. Name `GEM Task Hub API` · Associated workspace = GEM · Type **Internal** → Save
3. แท็บ **Capabilities**: ✅ Read content ✅ Update content ✅ Insert content · User information = **No user information** → Save
4. แท็บ **Configuration** → **Internal Integration Secret** (`ntn_…`) — **ห้ามส่งในแชท/อีเมล/Slack** เก็บไว้ใส่ใน Script Properties `NOTION_API_KEY` ตอน deploy เอง
5. แท็บ **Access** (หรือในแต่ละหน้า: ··· → Connections → `GEM Task Hub API`) ให้สิทธิ์:
   - หน้า **Projects Manager** (ครอบ Tasks, Projects, GEM Team Member)
   - **Brand** และ **Companies** (ถ้าไม่อยู่ใต้ Projects Manager)
   - หน้าที่จะสร้าง Task Hub DB (Staging และ Production) — ผมจะแจ้งตำแหน่งในขั้น 1
6. แจ้งผมว่าเสร็จแล้ว (ไม่ต้องส่งรหัส) → ผมตรวจผ่าน `health` หลัง deploy

### 8.2 Google OAuth Client ID
1. **console.cloud.google.com** → สร้างโปรเจกต์ใหม่ชื่อ `GEM Task Hub` (หรือใช้โปรเจกต์ที่ผูกกับ Apps Script เดิม)
2. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding/Audience)
   - User type **External** (บัญชี gmail ทั่วไป) · App name `GEM Task Hub` · support email = อีเมล COO
   - Scopes: ไม่ต้องเพิ่ม (Sign-In ใช้ `openid email profile` ซึ่งไม่ต้องผ่าน verification)
   - Publishing status: **In production** · ถ้าเลือก Testing ต้องเพิ่มอีเมลผู้ใช้ทุกคนเป็น Test users
3. **Credentials → Create credentials → OAuth client ID** · Application type **Web application** · Name `Task Hub Web`
4. **Authorized JavaScript origins:** origin ของ Hub เช่น `https://ninadigital2-del.github.io` (ใส่แค่ scheme + domain ไม่มี path ไม่มี `/` ท้าย) — **COO ยืนยันจาก address bar** ตอนเปิด Hub
5. Authorized redirect URIs: เว้นว่าง
6. Create → ส่ง **Client ID** (`….apps.googleusercontent.com`) มาให้ผมได้ เป็นค่าสาธารณะ · **ไม่ต้องส่ง Client secret** (ไม่ได้ใช้)

### 8.3 Apps Script project
1. **script.google.com** ด้วยบัญชีที่จะเป็นเจ้าของระบบ → New project ชื่อ `GEM Task Hub API`
2. Project Settings → ส่ง **Script ID** มาให้ผม
3. ตอน deploy (ขั้น 6) จะมีคู่มือ `SETUP.md` ให้ใส่ Script Properties ทีละตัว
