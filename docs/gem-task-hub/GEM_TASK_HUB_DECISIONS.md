# GEM Task Hub — Architectural Decision Records

รูปแบบ: Context → Decision → Consequences · สถานะ: **Approved in principle** (Design Review 2026-12-01, Conditional) · ADR ที่มี "Rev 2" แก้ตาม review · รอ Final Approval

---

### ADR-001 — Task Hub เป็น Accountability Layer ไม่ใช่ระบบ Task ใหม่
**Context:** Tasks DB จัดการงานผลิตอยู่แล้ว แต่สิ่งที่รับปาก งานติดตาม และงานประสานงานไม่มีที่อยู่
**Decision:** สร้าง Notion DB ใหม่ "GEM Task Hub" สำหรับ Commitment เท่านั้น เชื่อมกับ Tasks DB ด้วย relation `Related Tasks`
**Consequences:** งานผลิตไม่ซ้ำ · Commitment ไม่ปิดเองเมื่อ Task ผลิตเสร็จ (R10) · Capacity Board ไม่ได้รับผลกระทบ

### ADR-002 — Service Layer เป็น GAS โปรเจกต์ใหม่ ไม่ใส่ใน Capacity Board
**Context:** Capacity Board `Code.js` ยาว 4,437 บรรทัด มีประวัติ route หายจากการ paste ทับ และ deploy แบบ anonymous โดยไม่ตรวจตัวตน
**Decision:** สร้าง `GEM_Task_Hub_API` แยก ใช้ stack เดิม (GAS + clasp)
**Consequences:** แยก failure domain และสิทธิ์ · ต้องคัดลอก helper Notion เล็กน้อย (ยอมรับได้)

### ADR-003 — Owner, Created By, Assigned By เป็น Relation ไป GEM Team Member
**Context:** ระบบเดิมเก็บคนเป็น text หลายรูปแบบ · GEM Team Member มี Email, Role, Active, LINE_Identities · Review §5 ต้องการ Delegated view ตามผู้ assign
**Decision:** ใช้ relation ไป GEM Team Member ทั้ง 3 ช่อง · `Assigned By` set อัตโนมัติทุกครั้งที่ assign/reassign · Delegated = Assigned By คือฉัน และ Owner ไม่ใช่ฉัน
**Consequences:** identity กลางที่เดียว · ผู้ assign ที่ไม่ใช่ผู้สร้างเห็นงานใน Delegated ได้ถูกต้อง · Notion ไม่แจ้งเตือน @mention อัตโนมัติ (ใช้อีเมล/LINE)

### ADR-004 (Rev 2) — Google ID token ตรวจในเครื่อง + server-side session ที่ revoke ได้
**Context:** Review §2: tokeninfo ใช้สำหรับ debug ไม่เหมาะกับ production · ต้องตรวจ signature/iss/aud/exp, ใช้ `sub`, ตรวจ Active/role/pilot ทุก request, รองรับ logout/revoke · ทีมใช้ gmail ทั่วไป (B3 ปิดแล้ว) · GAS ไม่มีฟังก์ชัน RSA verify ในตัว
**Decision:**
1. ตรวจ JWT RS256 ในเครื่องด้วย JWKS ของ Google (cache ตาม max-age) + BigInt modular exponentiation + เทียบ PKCS#1 v1.5 DigestInfo · ตรวจ `iss`, `aud`, `azp`, `exp`, `iat`, `email_verified` และ `nonce` ที่ server ออกให้ใช้ครั้งเดียว
2. bind ตัวตนด้วย `sub` ใน tab `Identity` ของ Ops sheet (bind ครั้งแรกด้วย verified email ที่ตรงกับ Team Member ที่ Active) · ไม่แก้ Team Member DB
3. Session เป็นค่าสุ่ม server เก็บแค่ hash ใน PropertiesService (absolute 12 ชม., idle 4 ชม.) · ส่งใน body · client เก็บใน sessionStorage · มี logout และ revoke
4. Principal check (Active, role, pilot) ทุก request ด้วย cache ≤ 5 นาที + invalidate ได้ทันที
**Consequences:** ไม่พึ่ง endpoint debug · revoke ได้จริง · ตัวตรวจ JWT เขียนเอง (~80 บรรทัด) จึงต้องมี test เทียบกับ Node `crypto` รวมถึงกรณีโจมตี (alg=none, kid ปลอม, signature สลับ) · สิทธิ์ที่ถูกถอนมีผลช้าสุด 5 นาที (ทันทีถ้า admin invalidate)
**Alternatives ที่ไม่เลือก:** tokeninfo (debug only) · ใส่ library ภายนอกใน GAS (เพิ่ม dependency และตรวจสอบยาก) · Cloud Run/Functions (เพิ่ม infrastructure และค่าใช้จ่าย)

**Addendum 2026-12-02 (Rev 2.1):** อีเมลใน GEM Team Member ใช้กับ workflow อื่นและไม่ใช่อีเมลที่ใช้ login จึงย้ายการจับคู่อีเมล login → member ไปไว้ที่ tab `Logins` ใน Ops sheet ที่มีแต่ผู้ดูแลแก้ได้ · ข้อดี: ไม่แตะ production DB และสมาชิกแก้ข้อมูลเพื่อสวมรอยคนอื่นไม่ได้ (Notion ให้หลายคนแก้ได้ แต่ Ops sheet เป็น private) · ข้อเสีย: ผู้ดูแลต้องเพิ่มแถวเองเมื่อมีผู้ใช้ใหม่

### ADR-005 (Rev 2) — Hermes ใช้ agent key ที่ผูก member + allowlist + ตรวจสิทธิ์ทุก request
**Context:** Hermes รันบน MacBook ของ COO และอาจย้ายไปเครื่องที่เปิดตลอดเวลา · ต้องไม่ผูกกับเครื่องใดเครื่องหนึ่ง และต้องไม่เป็น dependency ของ Hub
**Decision:** key สุ่มต่อ agent (server เก็บ hash) ผูกกับ memberId และ allowlist 5 actions ที่ครอบคลุม 7 capability · ทุก request ตรวจ key + Principal check ของ member · Hermes เรียก HTTPS ออกอย่างเดียว เก็บ key ใน Keychain · rotation ใช้ได้ 2 key พร้อมกัน · ทดสอบ Hermes บน staging ก่อน pilot
**Consequences:** ย้ายเครื่องได้โดยไม่แก้ server · ถ้าปิด member = Hermes หยุดทันที · Hermes acknowledge แทนคนอื่นไม่ได้ (ไม่อยู่ใน allowlist และ ack ได้เฉพาะ Owner)

### ADR-006 (Rev 2) — Ops sheet ส่วนตัว 1 ไฟล์: ledger, identity, logs, config
**Context:** SPEC ไม่ต้องการ Notion DB สำหรับ log ทุกประเภท · Review §7–8 ต้องการ ledger ถาวร, จำกัดสิทธิ์, redact และกำหนด retention
**Decision:** Sheet "GEM Task Hub — Ops" (private) มี tabs Requests, Identity, Reconcile, Intake, Activity, Reminder, Error, Config · ห้าม log credential และข้อความดิบ · เก็บ log 180 วัน → archive → ลบที่ 24 เดือน (รอ COO ยืนยัน) · health ตรวจการแชร์ทุกวัน
**Consequences:** ไม่มีค่าใช้จ่าย · Sheet ไม่ใช่ master ของ task · Sheet ล่ม = write ถูกปฏิเสธชั่วคราว (ตั้งใจ)

### ADR-007 (Rev 2) — Notion read-only สำหรับคนทั่วไป + editedOutsideHub คำนวณสด + reconcile รายชั่วโมง
**Context:** Review §8: ต้องชัดว่า flag เก็บหรือคำนวณ, ห้ามการแก้นอก Hub ซ่อนการผิดกฎ, ต้องยืนยันว่าสิทธิ์ Notion ใช้ได้จริง, ห้าม log ซ้ำ
**Decision:** `editedOutsideHub` คำนวณจาก `last_edited_by` (ไม่ใช่ bot ของเรา) + `last_edited_time` > `Last Hub Write` ทุกครั้งที่อ่าน ไม่เก็บใน Notion · ล้างได้ด้วยการกด "ตรวจแล้ว" · flags ทุกตัวคำนวณจากค่าปัจจุบันจึงเห็นการผิดกฎทันที · log incident ครั้งเดียวต่อ (pageId, editTime) ผ่าน tab `Reconcile` · ยืนยันสิทธิ์ด้วย acceptance test และ health ตรวจทุกวัน
**Consequences:** ไม่ต้องเพิ่ม property · ความแม่นยำของเวลาระดับนาที (ข้อจำกัดของ Notion) · ต้องใช้ Notion plan ที่ตั้งสิทธิ์ราย DB ได้ ถ้าไม่ได้ ระบบยังตรวจจับได้แต่ป้องกันล่วงหน้าไม่ได้

### ADR-008 — Attention Flags คำนวณสด ไม่เก็บเป็น property
**Context:** SPEC §9: flags ไม่ใช่ status และเกิดพร้อมกันได้ · Review §4 เพิ่ม `staleInbox`, `acknowledgementPending`, `unacknowledged`
**Decision:** `Rules.computeFlags()` pure function คำนวณทุกครั้งที่อ่าน · นิยามวันทำการ (`windowExpired`) และ deadline แบบ date-only/datetime ไว้ใน Architecture §6.1–6.2 · มี Notion formula แบบย่อไว้สำหรับ fallback เท่านั้น
**Consequences:** ไม่มีค่าค้างที่ผิด · test ด้วย Node ได้ · ถ้าเปิดดูใน Notion ตรงๆ จะเห็นแค่ flag พื้นฐาน

### ADR-009 (Rev 2) — Stale timer reset เฉพาะเมื่อมี progress note หรือ acknowledge
**Context:** Review §6: แก้ Next Action อย่างเดียวไม่ถือเป็นความคืบหน้า · การเปลี่ยน status ไปมาต้องไม่ซ่อนงานที่หยุดนิ่ง
**Decision:** reset เฉพาะเมื่อมี progress note (≥ 5 ตัวอักษร และไม่ซ้ำกับ note ก่อนหน้า) หรือ acknowledge ครั้งแรกหลังการมอบหมาย · status change ที่ไม่มี note, การแก้ metadata/deadline/Next Action และงาน automation ไม่ reset · stale ใช้กับทุก Active status รวม Waiting · note ต่อท้ายในเนื้อหาหน้า Notion
**Consequences:** ตัวเลข stale สะท้อนงานที่ไม่มีใครรายงานความคืบหน้าจริง · ผู้ใช้ต้องเขียน note สั้นๆ เมื่ออัปเดต (ตั้งใจให้เป็นแบบนี้)

### ADR-010 — Priority ใช้ Low / Normal / High / Urgent ตาม brief แม้ต่างจาก Tasks DB
**Context:** Tasks DB ใช้ Low/Medium/High ส่วน Projects ใช้ Low/Medium/High/Urgent
**Decision:** ใช้ชุดตาม brief และ map Normal ↔ Medium ตอนสร้าง Production Task ในอนาคต
**Consequences:** ต้องจำ mapping นี้ตอนทำ Phase 4

### ADR-011 — Idempotency ledger แบบถาวรใน Ops sheet + lock ทุก write
**Context:** Review §7: key ต้องผูกกับ actor+action, อยู่นานกว่า CacheService, จับ payload ที่ต่างกัน, จัดการ timeout ที่ไม่รู้ผล, ไม่ใช้ queue/บริการเสียเงิน
**Decision:** key = hash(actor|action|requestId) + payloadHash · tab `Requests` (30 วัน) + cache 6 ชม. · เขียน `PENDING` ก่อนเรียก Notion ถ้าเขียนไม่ได้ให้ปฏิเสธ · timeout ตอน create → ค้นหา `Request ID` ก่อน ห้าม retry ทันที · script lock ทุก write · `expectedVersion` กันเขียนทับ · reconcile จับ Request ID ซ้ำเป็นตาข่ายสุดท้าย
**Consequences:** ไม่มี false success และไม่มี write ที่ไม่มีบันทึก · write ช้าขึ้นประมาณ 0.5–1 วินาทีจากการเขียน sheet · throughput ถูกจำกัดด้วย global lock (พอสำหรับทีมนี้)

### ADR-012 — Cache ข้อมูลดิบ ไม่ cache response
**Context:** Review §2: ห้ามข้อมูลรั่วข้ามผู้ใช้ผ่าน cache ที่ใช้ร่วมกัน
**Decision:** CacheService เก็บเฉพาะข้อมูลดิบที่ server ใช้ภายใน · ทุก response กรองด้วย principal ของ request นั้นหลังอ่าน cache · version counter invalidate ทุก write
**Consequences:** ไม่มีทางที่ response ของคนหนึ่งจะไปถึงอีกคน · ต้องกรองทุกครั้ง (CPU เล็กน้อย)

### ADR-013 — Company และ Brand เป็น relation แยกกัน
**Context:** Review §5 ให้ตรวจว่า Brand อย่างเดียวรองรับ commitment ระดับบริษัทได้หรือไม่ · ตรวจแล้ว: Brands ↔ Companies เป็น many-to-many (`Brand.Companies` ↔ `Companies.Brand`) ดังนั้น Brand อย่างเดียวระบุบริษัทไม่ได้เมื่อไม่มีแบรนด์ และระบุไม่ได้แน่นอนเมื่อแบรนด์ผูกหลายบริษัท
**Decision:** เพิ่ม `Company` (relation → Companies, limit 1) คู่กับ `Brand` (limit 1) ทั้งคู่ไม่บังคับ · เลือก Brand ที่ผูกบริษัทเดียว → ระบบเติม Company ให้
**Consequences:** เพิ่ม 1 property ตาม SPEC ที่ระบุ "Company / Brand" · filter ได้ทั้งสองระดับ · **ต้องให้ COO ยืนยัน**

### ADR-014 — Permission ตาม role อยู่ใน Config, UI เดียว
**Context:** Review §3: UI เดียวสำหรับ CEO/COO/PM, สิทธิ์ตรวจที่ server, ห้ามเปิด Inbox ให้ทุกคนอัตโนมัติ, ack ได้เฉพาะ Owner
**Decision:** ตาราง role → permission ใน Config (Architecture §5.1) · Pilot เปิดเฉพาะสิทธิ์ที่ต้องใช้ · `task.acknowledge` ผูกกับ Owner ปัจจุบันเท่านั้น ไม่มี role ใด override ได้
**Consequences:** เพิ่ม CEO/PM ในภายหลังด้วยการแก้ Config + allowlist ไม่ต้องแก้โค้ด

### ADR-015 — ขึ้นระบบจริงโดยตรง ใช้ Apps Script ตัวเดียว (COO, 2026-12-02)
**Context:** COO ต้องการใช้งานจริงทันทีกับ 3 คน (ชัย COO, Ning CEO, ยู้ PM) และไม่ต้องการดูแล Apps Script 2 ตัว
**Decision:** ข้ามการ deploy staging · Apps Script `GEM Task Hub API` ชี้ไปที่ Notion DB ตัวจริง `GEM Task Hub` (prefix `HUB`) · pilot 3 คนแทน COO คนเดียว · DB staging ถูกลบ (ย้ายไป Trash ของ Notion) 2026-12-03 ตามที่ COO สั่ง
**Consequences:** ไม่มีสภาพแวดล้อมทดสอบแยกบน Google · ป้องกันด้วย (1) รัน test ทั้งหมด (rules/auth/service/hermes + browser e2e) ก่อนส่งโค้ดทุกครั้ง (2) Apps Script เก็บทุกเวอร์ชัน ย้อนกลับได้ทันทีผ่าน Manage deployments (3) acceptance ข้อที่ต้องทำบนระบบจริงทำในวันแรกด้วยงานทดสอบแล้วยกเลิก

