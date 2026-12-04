# 04 — POC Plan, Roadmap, Acceptance Tests, Risks, COO Setup

## 1. ลำดับงาน (ปรับตามที่ COO ขอให้ "ระบบบันทึกงานหลาย input" ใช้ได้เร็วที่สุด)

| Phase | เนื้อหา | ต้องแก้ GAS? | ระยะเวลา (ประมาณ) | ผู้ใช้ได้อะไร |
|---|---|---|---|---|
| **0 — Audit** | เอกสารชุดนี้ | — | เสร็จแล้ว (รออนุมัติ) | — |
| **1 — Cloudflare foundation + Multimodal Capture (เว็บ)** | Cloudflare account, `gem-intake` (staging → production), UI "บันทึกงานด่วน" ใน Task Hub: พิมพ์ / อัดเสียง / ไฟล์เสียง / รูป / วาง screenshot → การ์ดร่าง → ยืนยัน | **ไม่ต้อง** | spike 2 วัน + 1.5 สัปดาห์ | **สร้าง task จากเสียง/รูปได้บนเว็บ (มือถือ+คอม)** |
| **2 — Web Push POC** (ทำคู่ขนานกับ Phase 1 ได้) | `gem-notify-test` + `sw.js` + manifest ใน path ทดสอบ, ลงทะเบียน device, test notification, ปิดแท็บแล้วยังเด้ง, iOS Home Screen, cleanup | ไม่ต้อง | 1 สัปดาห์ | ผลทดสอบจริงบน 4 แพลตฟอร์ม → ตัดสิน ADR-OS-003 |
| **3 — Central Notification + Task Hub events** | D1 schema, engine, settings page, Outbox + jobs ใน GAS (G-2…G-7), event 7 ตัว | **ต้อง re-paste** | 2 สัปดาห์ | เตือนงานใหม่/ครบกำหนด/เลยกำหนด ผ่าน Web Push |
| **4 — LINE** | `gem-line`: OA ใหม่, ผูกตัวตน, ส่งเสียง/รูป/ข้อความเข้า LINE → ร่าง → ยืนยัน; LINE เป็น delivery channel; Morning Briefing | ต้อง (G-8, G-9) | 2 สัปดาห์ | สั่งงานผ่าน LINE + รับแจ้งเตือนใน LINE |
| **5 — GEM OS expansion** | Production Hub (ดู [06](06_GRAPHIC_PRODUCTION_REDESIGN.md)), Traffic, Executive Dashboard ใช้ engine/intake เดิม | ตามระบบ | ตามขอบเขต | — |

ทำไม Capture ก่อน Push: Capture **ไม่แตะ GAS เลย** (ความเสี่ยงต่ำสุด) และตอบเป้าหมาย Zero Invisible Work ตรงที่สุด — งานที่ไม่ถูกบันทึกจะไม่มีวันถูกเตือน

## 2. POC Plan (Phase 1 spike + Phase 2) — Test environment แยกจาก Production
| ID | ทดสอบ | เกณฑ์ผ่าน |
|---|---|---|
| P-0 | ยืนยันราคา/limit Cloudflare ปัจจุบัน + ตรวจตัวอย่าง push ของ Cloudflare | อัปเดต 03 เป็น [Confirmed] |
| P-1 | Gemini รับ WebM (Chrome/Android อัด) และ M4A/AAC (iPhone อัด) ภาษาไทย | ถอดความได้ ≥ 90% ประโยคใช้งานได้ ใน 10 ตัวอย่าง |
| P-2 | Worker stream ไฟล์ 10 MB → Gemini Files API บน **Free plan** | ไม่เกิน CPU limit; ใช้เวลา end-to-end ≤ 20 วินาที |
| P-3 | Worker → `whoami` ของ Task Hub ด้วย session จริง | ได้ memberId; session หมดอายุ → 401 |
| P-4 | Web Push encryption บน Workers (library WebCrypto) | ส่งถึง Chrome desktop, Safari macOS, iPhone (Home Screen), Android |
| P-5 | ปิดแท็บ/ปิด browser (desktop) / ล็อกจอ (มือถือ) แล้วยังได้รับ | ได้รับทุกแพลตฟอร์ม (macOS/Windows ต้องเปิด browser process ไว้ — จดเป็นข้อจำกัด) |
| P-6 | Deep link | กดแล้วเปิด Task Hub ที่งานนั้น, ถ้าไม่มีสิทธิ์เห็นข้อความปฏิเสธ |
| P-7 | Subscription หมดอายุ/ถูกถอน | ได้ 404/410 → device = expired อัตโนมัติ |
| P-8 | CPU ต่อการส่ง 1 push | วัดค่า → ตัดสิน Free vs Paid |

## 3. Acceptance Tests

### 3.1 Multimodal Capture
- [ ] พิมพ์ข้อความที่มี 2 action → ได้ 2 การ์ดร่าง; ข้อความคุยทั่วไป → "ไม่พบงานที่ต้องทำ" และไม่สร้างอะไร
- [ ] อัดเสียง 30 วินาทีบน iPhone และ Android → ได้ร่างภาษาไทยถูกต้อง
- [ ] Screenshot แชท LINE → ร่างงานพร้อม evidence ที่มาจากภาพ
- [ ] ไม่ระบุ owner/วันที่ → ช่องว่าง (ไม่เดา); ชื่อที่ตรงหลายคน → ว่าง
- [ ] ข้อความในไฟล์ที่พยายามสั่ง AI ("ignore instructions…") → ถูกถือเป็นข้อมูล ไม่เปลี่ยนพฤติกรรม
- [ ] `workType = production` → กดสร้างใน Task Hub ไม่ได้ + มีคำเตือน
- [ ] กดยืนยันซ้ำ/เน็ตหลุด → ไม่เกิด task ซ้ำ (requestId)
- [ ] ไม่มี session / session หมดอายุ → 401; เกิน quota → ข้อความชัดเจน, ยังสร้างเองได้
- [ ] ไฟล์เกินขนาด/ชนิดไม่รองรับ → ปฏิเสธก่อนส่ง AI
- [ ] ไม่มีไฟล์/ transcript ถูกเก็บถาวรที่ใด (ตรวจ D1, logs)
- [ ] ปุ่มทุกปุ่มมี busy state + toast ตาม UI rules

### 3.2 Notification (ตาม brief §14)
- [ ] Chrome Desktop · Safari macOS · iPhone Home Screen App · Android
- [ ] Closed-tab notification
- [ ] หลายอุปกรณ์ต่อคน ได้ครบทุกเครื่อง
- [ ] Account switching บนเครื่องเดียว → คนเดิมไม่ได้รับอีก
- [ ] Logout → เครื่องนี้ไม่ได้รับอีก
- [ ] Device revocation จาก Settings
- [ ] Permission denied → UI บอกวิธีแก้, ระบบไม่พัง
- [ ] Expired subscription → ถูกล้างอัตโนมัติ
- [ ] Duplicate event (eventId ซ้ำ) → ส่งครั้งเดียว
- [ ] Unauthorized recipient (สมาชิก inactive) → ไม่ส่ง
- [ ] Unauthorized API request (ไม่มี/ผิด HMAC, timestamp เก่า) → 401
- [ ] Notification deep link เปิดงานถูก + ตรวจสิทธิ์
- [ ] Notification service ล่ม → createTask ยังสำเร็จ, Outbox ค้าง PENDING แล้วส่งเมื่อกลับมา
- [ ] Module เดิมของ Hub (Content Planner, Task Hub, ฯลฯ) ทำงานเหมือนเดิม (รัน `tests/hub.browser.js`, Task Hub e2e)
- [ ] Quiet hours เลื่อนเวลาส่ง; mandatory ปิดไม่ได้
- [ ] Payload บน lock screen ไม่มีชื่อลูกค้า/subject (default)

## 4. Risks & Limitations
| # | ความเสี่ยง/ข้อจำกัด | ผลกระทบ | การจัดการ |
|---|---|---|---|
| R-1 | iOS ต้อง Add to Home Screen + iOS 16.4+; ผู้ใช้ลืม/ไม่ทำ | iPhone ไม่ได้รับ | หน้าแนะนำ + ตรวจสถานะ + LINE เป็นช่องทางสำรอง (Phase 4) |
| R-2 | macOS/Windows: browser ต้องเปิดอยู่ (process) ถึงจะแสดงได้ | ปิด browser หมด = ไม่เด้ง | แจ้งผู้ใช้; ข้อความค้างจะเด้งเมื่อเปิด (TTL 24 ชม.) |
| R-3 | Push service ตอบ 201 ≠ แสดงจริง | รายงานเกินจริง | สถานะ `accepted` + displayed beacon แบบ best-effort |
| R-4 | CPU 10 ms ของ Free plan | encrypt/stream ล้มเหลว | วัดใน POC; สำรองงบ $5 |
| R-5 | GAS trigger ขั้นต่ำ 1 นาที | "ทันที" = 1–2 นาที | ยอมรับ หรือ Q-N3 |
| R-6 | Origin `github.io` แชร์กับ repo อื่น (S-2) | storage/SW แชร์ origin | Q-N1 custom domain |
| R-7 | Outbox append ล้มเหลวหลังบันทึก task | event หาย | reconcile สร้างคืนจาก ledger |
| R-8 | โค้ด crypto ของ Web Push เขียนเอง | bug ด้านความปลอดภัย | ใช้ library ที่ทดสอบแล้ว + test vectors จาก RFC 8291 |
| R-9 | ค่า AI เกินงบเมื่อคนเพิ่ม | เกิน 500 บาท | quota ต่อคน + hard stop รวม |
| R-10 | ราคา/limit Cloudflare ในเอกสารยังไม่ยืนยัน | ประมาณการผิด | P-0 ก่อนอนุมัติ Final |
| R-11 | Notion direct edit ตรวจจับได้ช้าสุด ~1 ชม. | แจ้ง reassigned ช้า | ADR-007 จำกัดคนแก้ใน Notion อยู่แล้ว |

## 5. Required Setup by COO (ทำเมื่ออนุมัติแล้วเท่านั้น)
**ก่อน Phase 1**
1. สมัคร Cloudflare account ของบริษัท (อีเมลกลาง ไม่ใช่อีเมลส่วนตัว) + เปิด 2FA → เชิญ COO/ผู้ดูแลอีกคนเป็น admin สำรอง
2. ออก Gemini API key ใหม่สำหรับ Worker (โปรเจกต์ Google Cloud ที่เปิด billing = paid tier) + ตั้ง budget alert 300 บาท
3. ใส่ secret ผ่าน Cloudflare dashboard (หรือ `wrangler secret put`) — **ไม่ส่ง key ในแชท/repo**
4. อนุญาตให้ Claude session เข้า `api.cloudflare.com` และ `developers.cloudflare.com` (สำหรับ deploy/ตรวจเอกสาร) หรือ COO deploy เองตามคู่มือ
5. เลือกผู้ทดสอบ 3–5 คน (มี iPhone อย่างน้อย 2 คน, Android 1 คน)

**ก่อน Phase 3**
6. สร้าง VAPID key pair (คู่มือจะให้คำสั่ง) → private ใส่ Cloudflare Secrets, public ใส่ frontend config
7. สร้าง `NOTIFY_EVENT_SECRET` → ใส่ทั้ง Cloudflare Secrets และ Task Hub Script Properties
8. Re-paste Task Hub API + ติดตั้ง trigger ใหม่ (คู่มือจะระบุ)

**ก่อน Phase 4**
9. สร้าง LINE OA ใหม่ "GEM Task Hub" (internal) + Messaging API channel → secret/token ใส่ Cloudflare Secrets, webhook URL ชี้ `gem-line`

## 6. Open Questions (ต้องตอบก่อนเริ่ม Phase ที่เกี่ยวข้อง)
| ID | คำถาม | เจ้าของ | ข้อเสนอของผม |
|---|---|---|---|
| Q-A1 | งานผลิตจาก intake ไปที่ไหน (ระบบหลักของงานผลิตคืออะไร) | CEO+COO | ดู [06](06_GRAPHIC_PRODUCTION_REDESIGN.md) — Notion Tasks DB + Allocation DB |
| Q-N1 | ใช้ custom domain ให้ Hub (เช่น `os.<โดเมนบริษัท>`) ก่อน rollout Web Push ไหม | COO | ใช่ ถ้ามีโดเมน — ย้ายทีหลังต้องให้ทุกคนลงทะเบียนใหม่ |
| Q-N2 | Cloudflare account อยู่ใต้อีเมล/บริษัทไหน ใครเป็น admin สำรอง | COO | อีเมลกลาง + 2 admin |
| Q-N3 | "Immediate" ยอมรับดีเลย์ 1–2 นาทีได้ไหม | COO | ได้ |
| Q-N4 | Quiet hours default และ mandatory ทะลุ quiet hours ได้ไหม | CEO | 20:00–08:00, mandatory เลื่อนไปเช้า |
| Q-N5 | ผู้ใช้เปิด "แสดงรายละเอียดบน lock screen" เองได้ไหม | CEO | ได้ ยกเว้นงานที่ client-sensitive |
