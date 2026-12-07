# GEM Task Hub API — คู่มือ Deploy

ทำตามลำดับ ใช้เวลาประมาณ 30–40 นาที **ห้ามวาง secret ลงในแชท อีเมล หรือไฟล์ใน repo** ใส่ใน Script Properties เท่านั้น

## 0. สิ่งที่ต้องมีก่อน (Implementation Plan §8)
- Notion integration `GEM Task Hub API` + ให้สิทธิ์หน้า **Projects Manager** (ครอบ `GEM Task Hub (Staging)`, Tasks, Projects, GEM Team Member) และ **Brand**, **Companies**
- Google OAuth Client ID (Web application) ที่มี Authorized JavaScript origin = origin ของ Hub
- Apps Script project เปล่าชื่อ `GEM Task Hub API (Staging)`

## 1. ใส่โค้ด
**ทางที่ 1 (แนะนำ) — clasp**
```bash
npm install -g @google/clasp
clasp login
```
```bash
cd GEM_Task_Hub_API
```
สร้างไฟล์ `.clasp.json` (ไม่ต้อง commit):
```json
{ "scriptId": "<Script ID ของโปรเจกต์ staging>", "rootDir": "." }
```
```bash
clasp push
```
**ทางที่ 2 — วางเอง:** สร้างไฟล์ใน Apps Script editor ชื่อเดียวกับไฟล์ `.js` ทุกไฟล์ในโฟลเดอร์นี้ (ยกเว้น `test/`) และวาง `appsscript.json` (เปิด Project Settings → Show "appsscript.json")

## 2. Script Properties (Project Settings → Script Properties)

| Key | ค่า |
|---|---|
| `NOTION_API_KEY` | Internal Integration Secret (`ntn_…`) — พิมพ์เองตรงนี้เท่านั้น |
| `TASK_HUB_DB_ID` | `42a9dccd181d811b9de2deba3eb14cb5` (`GEM Task Hub`) |
| `TEAM_MEMBER_DB_ID` | `092e35e997424e4a9b20d7df03c31dc6` |
| `GOOGLE_CLIENT_ID` | `….apps.googleusercontent.com` |
| `ADMIN_ALERT_EMAIL` | อีเมลที่รับ alert ของระบบ |
| `PILOT_MEMBER_IDS` | `["3669dccd-181d-8037-ab23-eb01c4e8a17f","3b59dccd-181d-80d4-970c-c335469c96b7","3b59dccd-181d-8179-865c-caa22a96e193"]` (ชัย, Ning, ยู้) — หรือ `ALL` = ทุกคนที่ Active ใน Notion และมีอีเมลในแท็บ Logins |
| `SYSTEM_ADMIN_MEMBER_IDS` | `["3669dccd-181d-8037-ab23-eb01c4e8a17f"]` — คนที่เห็นเมนู **จัดการผู้ใช้** ใน Hub |
| `TRIAGE_ALERT_EMAILS` | (ไม่บังคับ) อีเมลรับสรุปรายวัน คั่นด้วย comma — ว่าง = ใช้ `ADMIN_ALERT_EMAIL` |
| `NOTION_BOT_ID` | ไม่ต้องใส่เอง — ขั้น 3 ตั้งให้ |
| `OPS_SHEET_ID` | ไม่ต้องใส่เอง — ขั้น 3 สร้างให้ |
| `AGENT_KEYS` | ไม่ต้องใส่เอง — ขั้น 6 |

## 3. รันฟังก์ชันตั้งค่า (เลือกชื่อฟังก์ชันด้านบน editor → Run, อนุญาตสิทธิ์ครั้งแรก)
1. `setupOpsSheet` — สร้าง Sheet "GEM Task Hub — Ops" (private) และตั้ง `OPS_SHEET_ID`
   → เปิด Sheet นั้น แท็บ **Logins** เพิ่มแถว: `email` = อีเมล Google ที่จะใช้ login Task Hub · `memberId` = ID ใน GEM Team Member (COO: `3669dccd-181d-8037-ab23-eb01c4e8a17f`) · `note` = ชื่อ
2. `detectNotionBotId` — ตั้ง `NOTION_BOT_ID`
3. `installTriggers` — ตั้งงานอัตโนมัติ 5 ตัว
4. `healthCheck` — ดูผลใน Execution log ต้องได้ `missingProps: []`, `missingTriggers: []`, `opsSheetPrivate: true`
   (`staleJobs` จะยังมีรายการจนกว่างานแต่ละตัวจะรันครั้งแรก — ปกติ)

> **อย่าแชร์** Ops sheet หรือไฟล์ archive กับใคร ระบบตรวจทุกวันและจะส่ง alert ถ้าถูกแชร์

## 4. Deploy เป็น Web app
Deploy → New deployment → Select type: **Web app**
- Description: `staging v1`
- Execute as: **Me**
- Who has access: **Anyone** (จำเป็นเพื่อให้หน้า Hub เรียกได้ — ระบบตรวจ session/key ทุก request)

กด Deploy → copy **Web app URL** (`https://script.google.com/macros/s/…/exec`) ส่งให้ผู้พัฒนาใส่ใน `task-hub.js` (`API_URLS.staging`) — URL นี้ไม่ใช่ secret

**อัปเดตโค้ดครั้งถัดไป:** Deploy → Manage deployments → ✏️ → Version: New version (URL เดิม)

## 5. เปิดใช้
`https://<origin ของ Hub>/task-hub.html?env=staging` → Sign in with Google ด้วย **บัญชีที่กรอกไว้ในแท็บ Logins**

## 6. Hermes (บนเครื่องที่รัน Hermes)
```bash
KEY=$(openssl rand -hex 32)
```
```bash
security add-generic-password -s gem-task-hub -a hermes -w "$KEY"
```
```bash
printf %s "$KEY" | shasum -a 256
```
นำ hash (64 ตัวอักษร) ไปรันใน Apps Script editor (แก้ฟังก์ชันชั่วคราวหรือใช้ Run with arguments):
`registerAgentKeyHash('hermes-coo', '3669dccd-181d-8037-ab23-eb01c4e8a17f', '<hash>')`
แล้ว `unset KEY` ในเทอร์มินัล · ตัว key จริงอยู่ใน Keychain เท่านั้น ไม่ผ่าน server, editor หรือ log
วิธีเรียกใช้: `tools/hermes-taskhub/README.md`

## จัดการผู้ใช้ (หน้า `user-admin.html`)
เมนู **ผู้ดูแลระบบ → จัดการผู้ใช้** ใน Hub แสดงเฉพาะคนใน `SYSTEM_ADMIN_MEMBER_IDS` (API ปฏิเสธคนอื่นทุกคำสั่ง, agent key เรียกไม่ได้)
- แสดงสมาชิกทุกคนจาก GEM Team Member + อีเมล login จากแท็บ **Logins** + สถานะ (ใช้งานได้ / ยังไม่มีอีเมล / ไม่อยู่ในรายชื่อทดลอง / ปิดใช้งาน)
- **เพิ่มอีเมล:** 1 อีเมล = 1 คน · เก็บเป็นตัวพิมพ์เล็ก · log ใน Activity (`admin.loginAdd`, อีเมลถูก mask)
- **ลบอีเมล:** ลบแถวใน Logins + ปลดการผูก Google (Identity) ของอีเมลนั้น · ถ้าคนนั้นไม่เหลืออีเมลเลย → ออกจากระบบทุกเครื่องทันที · ลบอีเมลสุดท้ายของตัวเองไม่ได้
- **Active / Role** ยังแก้ที่ Notion เท่านั้น (หน้านี้มีลิงก์ไป)

## ฟังก์ชันผู้ดูแล
| ฟังก์ชัน | ใช้เมื่อ |
|---|---|
| `revokeSessionsFor('<memberId>')` | ถอดสิทธิ์คนใดคนหนึ่งทันที (ปิด Active ใน Team Member แล้วรันอันนี้) |
| `revokeAllSessions()` | บังคับทุกคน login ใหม่ |
| `disableAgent('hermes-coo')` | ปิด Hermes ทันที |
| `healthCheck()` | ตรวจสุขภาพระบบ |
| `installTriggers()` | ถ้า watchdog แจ้งว่า trigger หาย (รันซ้ำได้ ไม่สร้างซ้ำ) |

## เชื่อม Content Planner (แสดงงานตามแบรนด์)

- ใน Notion GEM Task Hub DB ต้องมี property checkbox ชื่อ **Client Visible** (DB จริงเพิ่มแล้ว; ถ้ามี DB ทดสอบแยก ต้องเพิ่มเองด้วย)
- Content Planner เรียก `brandTasks` ด้วย agent key ของตัวเอง ซึ่งใช้ได้แค่ action นี้ action เดียว และตรวจ login ของทีมผ่าน `whoami`
- ตั้งค่า: ฝั่ง Planner รัน `setupTaskHubLink()` → คัด hash ที่ log ออกมา → ที่นี่รัน `registerContentPlannerKeyHash('<memberId>', '<hash>')` (ถ้ารันซ้ำ key เก่าจะถูกแทนที่). ขั้นตอนเต็มอยู่ใน `Content_Planner_GAS/SETUP.md` §11

## ทดสอบในเครื่อง (ไม่ต้อง deploy)
```bash
GEM_Task_Hub_API/test/run-all.sh
```
```bash
node GEM_Task_Hub_API/test/e2e.browser.js
```

## สิทธิ์เข้าหน้า (per-page access)

หน้า **จัดการผู้ใช้** มี 3 แท็บ: อีเมล login · สิทธิ์เข้าหน้า (รายคน) · ค่าเริ่มต้นตาม Role

- ค่าเริ่มต้น: ทุกคนเห็นทุกหน้า ยกเว้น **Meeting Agent = PM / COO / CEO** · ผู้ดูแลระบบเห็นทุกหน้าเสมอ
- เก็บใน Ops sheet แท็บ `AccessRoles` และ `AccessMembers` (ระบบสร้างให้เอง) — ห้ามแก้ในชีทตรงๆ ให้แก้ผ่านหน้าเว็บ
- มีผลภายใน 5 นาที (แคช) · ทุกการเปลี่ยนเขียนลง activity log (`admin.accessRole`, `admin.accessMember`)
- 🔒 ตรวจที่ server จริง: Task Hub, Capacity Board, PM Status Board, Meeting Agent, Content Planner
- 👁 ซ่อนเมนูอย่างเดียว: GEM คิวงาน, Content Performance

### Meeting Agent (SEC-4)
Script Properties ของ Meeting Agent ต้องมี `TASK_HUB_API_URL` = URL /exec ของ Task Hub (ตัวเดียวกับที่ Capacity Board ใช้) แล้ว re-paste ไฟล์ `Auth.js`, `AuthClient.html`, `Code.js`, `Index.html`, `MeetingAnalyze.js`, `MeetingInputs.js`, `CapacityStandards.js` และ Deploy → Manage deployments → Edit → New version (URL เดิม)
