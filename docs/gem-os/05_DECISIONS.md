# 05 — Architecture Decision Records (GEM OS Edge & Notification)

ต่อจาก Decision Log ใน Master Brief (D-001 – D-010) และข้อเสนอ Multimodal Intake (D-011 – D-016)
**อัปเดต 2026-12-04 (COO):** อนุมัติ direction — ADR-OS-001, 002, 003 (Web Push/VAPID), 005, 008, 009, 011 = **Accepted**
ADR-OS-004 (3 Workers) และ ADR-OS-006 (Outbox) = **Superseded** โดย C-1/C-2 ใน [07_LEAN_MVP.md](07_LEAN_MVP.md) · ADR-OS-010 = **Superseded** โดย priority ของ COO (LINE ก่อน web capture)
FCM fallback และ Delivery-channel abstraction เต็มรูปแบบ = Deferred

| ADR | Decision Log | เรื่อง |
|---|---|---|
| ADR-OS-001 | D-017 | Cloudflare เป็น Edge layer ของ GEM OS |
| ADR-OS-002 | D-018 | Notion/GAS เป็น business layer; D1 เก็บเฉพาะ infrastructure data |
| ADR-OS-003 | D-019 | Web Push มาตรฐาน (VAPID) บน Workers; FCM เป็น fallback channel |
| ADR-OS-004 | D-020 | แยก 3 Worker ตาม service boundary |
| ADR-OS-005 | D-021 | Identity = Task Hub session ผ่าน `whoami` |
| ADR-OS-006 | D-022 | Outbox ใน Ops sheet + HMAC event API |
| ADR-OS-007 | D-023 | Business rules อยู่ที่ระบบต้นทาง, engine ตัดสินเฉพาะ delivery |
| ADR-OS-008 | D-024 | Privacy-safe payload เป็นค่าเริ่มต้น |
| ADR-OS-009 | D-025 | Service Worker ไม่มี fetch handler ใน Phase 1 |
| ADR-OS-010 | D-026 | Multimodal Capture ก่อน Notification; Intake fast path ไม่แก้ GAS |
| ADR-OS-011 | D-027 | ไม่ใช้ Queues / Durable Objects / Agents SDK ใน Phase แรก |

---

### ADR-OS-001 — Cloudflare เป็น Edge layer ของ GEM OS
- **Context:** GAS อ่าน header ขาเข้าไม่ได้ (LINE signature), payload Task Hub จำกัด 32 KB, ไม่มีที่เก็บ VAPID private key ที่เหมาะสม, trigger ขั้นต่ำ 1 นาที
- **Decision:** ใช้ Cloudflare Workers เป็นชั้น edge สำหรับ Notification, LINE gateway, Media/AI gateway — คง GitHub Pages เป็น hosting
- **Consequences:** + ไม่ต้องเปิดเครื่อง/เซิร์ฟเวอร์, free tier เพียงพอ; − เพิ่ม vendor 1 ราย, ต้องมีคนดูแล account

### ADR-OS-002 — D1 ไม่ใช่ task database
- **Decision:** D1 เก็บ devices, preferences, events (ไม่มีข้อมูลลับ), deliveries, audit, LINE mapping, AI usage เท่านั้น; Task อยู่ใน Notion อย่างเดียว
- **Consequences:** ไม่มี sync สองทาง; ถ้า D1 หายทั้งหมด สูญเสียแค่การลงทะเบียนอุปกรณ์ (ลงทะเบียนใหม่ได้)

### ADR-OS-003 — Standard Web Push บน Workers
- **Alternatives:** FCM, OneSignal (ดู 03)
- **Decision:** Web Push + VAPID ผ่าน WebCrypto บน Workers; FCM HTTP v1 เป็น fallback **channel** ภายใต้ engine เดิม ถ้า POC iOS ไม่ผ่าน
- **Gate:** POC P-4/P-5 ผ่านครบ 4 แพลตฟอร์ม

### ADR-OS-004 — แยก Worker ตาม boundary
- **Decision:** `gem-notify`, `gem-intake`, `gem-line` deploy และถือ secret แยกกัน, คุยกันผ่าน Service Binding
- **Consequences:** Worker ที่ถูกเจาะได้ secret ของตัวเองเท่านั้น; deploy อิสระ; มี config 3 ชุด (ยอมรับได้)

### ADR-OS-005 — Identity ผ่าน `whoami`
- **Decision:** ทุก request จาก browser มาพร้อม Task Hub session; Worker เรียก `whoami` (cache ≤5 นาทีด้วย hash ของ session) — ไม่รับ memberId/email จาก client
- **Consequences:** ไม่ต้องมีระบบ login ที่สอง; inactive member ถูกตัดสิทธิ์อัตโนมัติ (Principal ตรวจ Active)

### ADR-OS-006 — Outbox + HMAC event API
- **Decision:** TaskService เขียน event ลง Ops sheet tab `Outbox` หลัง Notion write สำเร็จ; job ทุก 1 นาทีส่งไป `/v1/events` พร้อม HMAC + timestamp; eventId deterministic สำหรับ dedupe
- **Consequences:** Notification ไม่ทำให้ task ล้ม; ดีเลย์ 1–2 นาที

### ADR-OS-007 — Rules ที่ต้นทาง, Delivery ที่ engine
- **Decision:** ระบบต้นทางระบุ recipients/mandatory/deep link; engine ตัดสินแค่ active, preference, quiet hours, device, flood, retry
- **Consequences:** ระบบใหม่ (Production Hub, Traffic) เพิ่ม notification ได้โดยส่ง event อย่างเดียว

### ADR-OS-008 — Privacy-safe payload
- **Decision:** ค่าเริ่มต้นแสดง Task ID + ประเภทเหตุการณ์เท่านั้น; subject/ชื่อลูกค้าไม่เก็บใน D1 และไม่อยู่บน lock screen เว้นแต่ผู้ใช้เปิดเอง

### ADR-OS-009 — Service Worker ขั้นต่ำ
- **Decision:** `sw.js` จัดการ push/notificationclick/pushsubscriptionchange เท่านั้น ไม่ cache response/credential
- **Consequences:** ไม่มี offline mode; ไม่เสี่ยงเสิร์ฟข้อมูลเก่า/ข้อมูลลูกค้าจาก cache

### ADR-OS-010 — Capture ก่อน Notify
- **Context:** COO ต้องการระบบบันทึกงานหลาย input ใช้ได้เร็วที่สุด
- **Decision:** Phase 1 = `gem-intake` + UI capture ที่ใช้ `createTask` เดิมด้วย session ผู้ใช้ (ไม่แก้ GAS); Web Push POC ทำคู่ขนาน
- **Consequences:** ส่งมอบเร็ว ความเสี่ยงต่ำ; capture rate แยก source ได้หลัง G-8

### ADR-OS-011 — Minimal dependencies
- **Decision:** ไม่ใช้ Queues, Durable Objects, Agents SDK, framework; ใช้ D1 table เป็น durable queue + Cron
- **Revisit when:** push > 50,000/วัน หรือ retry ใน cron ไม่ทัน

---

## COO Architecture Refinement — 2026-12-04 (Approved)

| ADR | Decision Log | เรื่อง | สถานะ |
|---|---|---|---|
| ADR-OS-012 | D-028 | Worker เดียว `gem-edge` — module แยก, auth ตาม route, scoped keys, secrets staging/prod แยก, แยก Worker ได้ภายหลัง (แทน ADR-OS-004) | **Accepted** |
| ADR-OS-013 | D-029 | Notification polling Activity Log ทุก 2 นาที ด้วย cursor/lease/dedupe ใน D1; ไม่รับประกันเวลา (แทน ADR-OS-006) | **Accepted** |
| ADR-OS-014 | D-030 | LINE-first: Release 1A LINE (รวม PDF), 1B Hub Quick Capture (แทน ADR-OS-010) | **Accepted** |
| ADR-OS-015 | D-031 | LINE identity binding ใน D1; Notion GEM Team Member เป็น master + ผู้ตัดสิน Active/สิทธิ์; ไม่แตะ LINE Identities/Make | **Accepted** |
| ADR-OS-016 | D-032 | แยก Job Role (`Role`) กับ System Access (`Access Level`, `Module Access`) ใน GEM Team Member; System Admin อยู่ใน Script Properties | Proposed — รออนุมัติ Permission Matrix |
| ADR-OS-017 | D-033 | PDF Capture อยู่ใน Phase 1 (Release 1A ผ่าน LINE); ไม่มี service แยก; ไม่เก็บ PDF ดิบ | **Accepted** (ตาม Addendum) — limit รอ POC |
| ADR-OS-018 | D-034 | รายการผลิตจาก capture → สร้าง "งานติดตาม" 1 งานใน Task Hub ให้ PM แทนการทิ้งหรือสร้างผิดที่ | Proposed |
| ADR-OS-019 | D-035 | Workers Paid + Queues เมื่อ POC ยืนยันว่างาน PDF/เสียงเกินเวลาของ Free plan | Proposed (conditional) |
