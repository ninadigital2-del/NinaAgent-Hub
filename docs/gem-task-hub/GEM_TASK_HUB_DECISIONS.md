# GEM Task Hub — Architectural Decision Records

รูปแบบ: Context → Decision → Consequences · สถานะ: **Proposed** จนกว่าจะอนุมัติ

---

### ADR-001 — Task Hub เป็น Accountability Layer ไม่ใช่ระบบ Task ใหม่
**Context:** Tasks DB จัดการงานผลิตอยู่แล้ว แต่สิ่งที่รับปาก งานติดตาม และงานประสานงานไม่มีที่อยู่
**Decision:** สร้าง Notion DB ใหม่ "GEM Task Hub" สำหรับ Commitment เท่านั้น เชื่อมกับ Tasks DB ด้วย relation `Related Tasks`
**Consequences:** งานผลิตไม่ซ้ำ · Commitment ไม่ปิดเองเมื่อ Task ผลิตเสร็จ (R10) · Capacity Board ไม่ได้รับผลกระทบ

### ADR-002 — Service Layer เป็น GAS โปรเจกต์ใหม่ ไม่ใส่ใน Capacity Board
**Context:** Capacity Board `Code.js` ยาว 4,437 บรรทัด มีประวัติ route หายจากการ paste ทับ และ deploy แบบ anonymous โดยไม่ตรวจตัวตน
**Decision:** สร้าง `GEM_Task_Hub_API` แยก ใช้ stack เดิม (GAS + clasp)
**Consequences:** แยก failure domain และสิทธิ์ · ต้องคัดลอก helper Notion เล็กน้อย (ยอมรับได้)

### ADR-003 — Owner และ Created By เป็น Relation ไป GEM Team Member (ไม่ใช่ Person)
**Context:** ระบบเดิมเก็บคนเป็น text หลายรูปแบบ ("PM-อ้อ", "PM - อ้อ") ส่วน GEM Team Member มี Email, Role, LINE_Identities อยู่แล้ว
**Decision:** ใช้ relation ไป GEM Team Member เป็น identity กลาง
**Consequences:** login, Hermes และ LINE ในอนาคต map มาที่ตารางเดียว · คนที่ไม่มี Notion seat ก็เป็น Owner ได้ · Notion จะไม่แจ้งเตือน @mention อัตโนมัติ (ใช้ LINE/อีเมลใน Phase 5)

### ADR-004 — Login ด้วย Google Sign-In + session token ที่ server ลงลายเซ็น
**Context:** GAS ที่รันในนามเจ้าของไม่รู้ email ของผู้ใช้ gmail · brief ห้ามเปิด write endpoint โดยไม่มี auth และห้ามใช้ self-reported identity
**Decision:** Verify Google ID token ฝั่ง server → map email กับ GEM Team Member ที่ Active → ออก HMAC session 12 ชม. แล้วตรวจทุก request
**Consequences:** ไม่ต้องมีระบบ password · ใช้ได้ทั้ง gmail และ Workspace · ต้องมี OAuth Client ID 1 ตัว · ต้องดูแลให้ Email ใน Team Member ถูกต้อง
**Alternatives ที่ไม่เลือก:** (a) `access: DOMAIN` + `getActiveUser()` ใช้ได้เฉพาะ Workspace และ fetch ข้าม origin จาก GitHub Pages ไม่ได้ (b) รหัสส่วนตัวแบบ `Web Approval Code` เดิม เป็น shared secret ที่ไม่มีวันหมดอายุ

### ADR-005 — Hermes ใช้ API key ต่อ agent ที่ผูกกับ member และ allowlist action
**Context:** brief ห้ามให้ AI ระบุเองว่าทำในนามใคร และไม่ควรให้ Hermes เข้าถึง Notion แบบไม่จำกัด
**Decision:** server เก็บเฉพาะ hash ของ key ผูกกับ `memberId` และ `allowedActions` ส่วน `Created By` มาจาก key เสมอ
**Consequences:** ยกเลิกสิทธิ์ได้ทันที · Hermes ทำได้เฉพาะ action ที่อนุญาต · รายละเอียดการเชื่อมต่อรอ Blocker B1

### ADR-006 — Logs และ Config อยู่ใน Google Sheet แยก 1 ไฟล์
**Context:** brief ไม่ต้องการ Notion DB สำหรับทุก log · Notion มี rate limit และไม่เหมาะกับข้อมูลแบบ append จำนวนมาก
**Decision:** ใช้ Sheet "GEM Task Hub — Logs" มี tabs Intake, Activity, Reminder, Error และ Config
**Consequences:** ค้นและกรองง่าย ไม่มีค่าใช้จ่าย · ต้องมี job archive เมื่ออายุเกิน 180 วัน · Sheet ไม่ใช่ master ของ task

### ADR-007 — แก้ข้อมูลผ่าน API เป็นหลัก ส่วน Notion ให้คนทั่วไปอ่านอย่างเดียว พร้อม reconciliation ทุกคืน
**Context:** ถ้าแก้ใน Notion ตรงๆ จะข้าม Business Rules ได้ (brief §13)
**Decision:** ตั้งสิทธิ์ DB ให้คนทั่วไปเป็น "Can view" · integration และ System Admin แก้ได้ · job 02:00 ตรวจงานที่ถูกแก้นอก Hub แล้ว flag `editedOutsideHub`
**Consequences:** กฎถูกบังคับใช้จริง · System Admin ยังแก้ฉุกเฉินได้และถูกตรวจจับ

### ADR-008 — Attention Flags คำนวณสด ไม่เก็บเป็น property
**Context:** brief §9 กำหนดว่า Overdue, Stale, Unacknowledged ไม่ใช่ status และเกิดพร้อมกันได้
**Decision:** `Rules.computeFlags()` เป็นฟังก์ชัน pure เรียกตอนอ่านทุกครั้ง · มี Notion formula แบบย่อไว้สำหรับ Fallback view เท่านั้น
**Consequences:** ไม่มีค่าค้างที่ผิด · test ได้ด้วย Node · ถ้าเปิดดูใน Notion ตรงๆ จะเห็น flag ไม่ครบ (ไม่มี Stale/Unacknowledged)

### ADR-009 — Meaningful Progress นับจาก action ไม่ใช่ last_edited_time
**Context:** R08 ห้ามใช้ Last Edited Time เพียงอย่างเดียว
**Decision:** API set `Last Progress Update` เฉพาะ action ในรายการ (Architecture §6)
**Consequences:** การแก้ metadata และงานของ automation ไม่ reset Stale timer · การแก้ใน Notion ตรงๆ ไม่นับเป็นความคืบหน้า

### ADR-010 — Priority ใช้ Low / Normal / High / Urgent ตาม brief แม้ต่างจาก Tasks DB
**Context:** Tasks DB ใช้ Low/Medium/High ส่วน Projects ใช้ Low/Medium/High/Urgent
**Decision:** ใช้ชุดตาม brief และ map Normal ↔ Medium ตอนสร้าง Production Task ในอนาคต
**Consequences:** ต้องจำ mapping นี้ตอนทำ Phase 4
