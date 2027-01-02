# NinaAgent Hub / GEM OS — กติกาการทำงานกับ Claude

> ⚠️ Repo นี้เป็น **Public** (ใครก็อ่านบน github.com ได้) — ไฟล์นี้จึงเก็บแค่กติกาการทำงาน
> **ห้ามใส่:** secret / key / token, อีเมล, deployment ID, URL `/exec` ของ Apps Script, Notion DB ID, ช่องโหว่ที่ยังไม่ปิด

## เริ่มงานทุกครั้ง
1. อ่าน `docs/gem-os/GEM_OS_PROJECT_STATUS.md` — งานถึงไหน, ค้างอะไร, ติดอะไร
2. การตัดสินใจที่อนุมัติแล้วอยู่ใน `docs/gem-os/GEM_OS_DECISION_LOG.md` (D-xxx) — ห้ามตัดสินใจขัดโดยไม่ถาม
3. แผนอยู่ใน `docs/gem-os/GEM_OS_ROADMAP.md`
4. ทำ UI ทุกครั้ง → ใช้ skill `ninaagent-ui-rules`

## ผู้ใช้และวิธีสื่อสาร
- ผู้ใช้คือ COO (กำลังขึ้นเป็น CEO) — ตอบ **ภาษาไทย**, มีโครงสร้าง (สรุปก่อน → ขั้นตอน → ตัวอย่าง), ระดับผู้บริหาร, **แนะนำทางเดียวที่ชัด** ไม่โยนหลายตัวเลือกลอย ๆ
- ใช้ Design Thinking, สั้น ตรง ไม่ทฤษฎี
- ให้ลิงก์เป็น **ลิงก์ GitHub** เสมอ (ไฟล์ที่ต้อง re-paste ให้ลิงก์รายไฟล์)

## กติกาที่ตกลงกันแล้ว
- **ชื่อเรียก (D-113):** ผู้ใช้เห็นคำว่า **My Task** (เมนู Hub, การ์ด, หัว/แท็บหน้า, ล็อกอิน) · ระบบ/โค้ด/เอกสาร/API/LINE/push ยังเรียก **Task Hub** — คือตัวเดียวกัน ห้ามเปลี่ยนชื่อภายใน
- **Mock ก่อนเสมอ** สำหรับการเปลี่ยน UI — ส่งภาพหน้าจอ (Playwright, deviceScaleFactor 2) ให้ดูก่อนลงมือจริง
- **Merge PR เฉพาะเมื่อผู้ใช้พิมพ์ "merge"** เท่านั้น
- ทุกครั้งที่ส่งงาน **บอกชัดว่าต้อง re-paste Apps Script หรือไม่** (โปรเจกต์ไหน ไฟล์ไหน + "Deploy → Manage deployments → Edit → New version")
- Task Hub API re-paste ไฟล์เดียว: `GEM_Task_Hub_API/dist/TaskHubAPI.gs` (build: `node scripts/build-task-hub-gas.mjs`) — แนะนำให้ copy จากหน้า Raw เพราะไฟล์ยาว
- **ถามก่อนแก้ schema ใน Notion** (เพิ่ม/ลบ property, database)
- Secret ทั้งหมดอยู่ใน Script Properties / Cloudflare Secrets เท่านั้น — **ห้าม**อยู่ในแชท, repo, log, frontend
- อีเมลของผู้ใช้และทีมเป็นข้อมูลส่วนตัว
- เมื่อผู้ใช้อนุมัติการตัดสินใจใหม่ → บันทึก D-xxx ใน Decision Log (เช็กเลขล่าสุดก่อน ห้ามซ้ำ) และอัปเดต Project Status

## รักษาความลับ (repo เป็น Public)
- **เว็บ (GitHub Pages) เผยแพร่เฉพาะไฟล์ใน `site-files.txt`** — หน้าใหม่/asset ใหม่ต้องเพิ่มเข้ารายการอย่างตั้งใจ · `node scripts/check-site-files.mjs` ต้องผ่าน (deploy จะล้มถ้าหน้าเว็บลิงก์ไฟล์ที่ไม่อยู่ในรายการ)
- **ห้าม commit:** ข้อมูลจริงของลูกค้า, ไฟล์ export / dump (เช่น `*.json` จาก Notion/Sheet), อีเมลจริง, ภาพหน้าจอที่มีข้อมูลลูกค้า — ใช้ข้อมูลสมมติใน test/mockup
- เอกสารใน `docs/` อ่านได้บน github.com — เขียนช่องโหว่แบบไม่บอกวิธีโจมตี
- **Mockup ให้ COO ดู:** เผยแพร่เป็น **Artifact ส่วนตัวบน claude.ai** + ส่งภาพหน้าจอ (ไม่ใช้ลิงก์ Pages)
- ก่อน commit ไฟล์ใหม่ที่ไม่ใช่โค้ด ให้เช็กว่าไม่มีอีเมล / key: `git diff --cached | grep -nE '@gmail|secret_|ntn_|AIza'`

## Git
- ทำงานบน branch ที่ระบบกำหนด, ไม่ force push
- หลัง squash-merge: `git checkout -B <branch> origin/main` → `git merge -s ours origin/<branch>` → push
- รัน test ก่อน commit: Task Hub `bash GEM_Task_Hub_API/test/run-all.sh` (และ `TEST_BUNDLE=1`), Capacity Board `node --test GEM_Capacity_Board/test/auth.test.js` (+ `production.test.js`, `ph5.test.js`, `lifecycle.test.js`), Meeting Agent `node --test "คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/test/"*.js`, Hub (สลับเมนู) `node test/hub-keepalive.browser.js`

## สถาปัตยกรรมย่อ
- Hub = GitHub Pages (`index.html`, `app.js`, `hub-auth.js`) · login ครั้งเดียวด้วย Task Hub session แล้วส่งให้เครื่องมืออื่นผ่าน postMessage
- Backend = Google Apps Script แยกโปรเจกต์: Task Hub API, Capacity Board (+ PM Task Status Board), Meeting Agent, Content Planner, ฯลฯ · Notion = source of truth
- สิทธิ์รายหน้า: `GEM_Task_Hub_API/Access.js` (`TOOLS`) — ตั้งในหน้า `user-admin.html`
- ใน Apps Script ฟังก์ชันที่ไม่ลงท้ายด้วย `_` เรียกจากภายนอกได้ → endpoint สาธารณะต้องรับ session เป็น argument แรกและตรวจสิทธิ์
