# 03 — Technology Evaluation & Estimated Monthly Cost

> **Supporting spec** — ใช้เป็นเหตุผลการเลือกเทคโนโลยี · ตัวเลข limit/ราคาที่ยืนยันแล้ว (2026-12-06) และค่าใช้จ่ายปัจจุบันอยู่ที่ [Master Design §9](GEM_OS_MASTER_DESIGN.md) · ตาราง §2–3 ด้านล่างเป็นฉบับก่อนยืนยัน (Queues มีใน Free plan แล้ว)

> ⚠️ **ตัวเลขราคา/limit ทั้งหมดในไฟล์นี้เป็น [Assumption]** — environment ที่ใช้ทำเอกสารนี้เข้า `developers.cloudflare.com` ไม่ได้ (network policy) จึงใช้ข้อมูลที่ทราบล่าสุด ต้องยืนยันกับหน้า pricing จริงใน POC (ขั้นตอน P-0 ใน [GEM_OS_ROADMAP.md](GEM_OS_ROADMAP.md)) ก่อนถือเป็น Final
> อัตราแลกเปลี่ยนที่ใช้: 1 USD ≈ 35 THB

## 1. Cloudflare Workers + Standard Web Push vs FCM vs OneSignal

| เกณฑ์ | **A. Cloudflare Workers + Web Push (VAPID)** | B. Firebase Cloud Messaging | C. OneSignal |
|---|---|---|---|
| Implementation complexity | กลาง — ต้องเขียน encryption RFC 8291 + VAPID JWT ด้วย WebCrypto (~200 บรรทัด) หรือใช้ library ที่ไม่พึ่ง Node | ต่ำ–กลาง — ใส่ Firebase SDK + `firebase-messaging-sw.js`; server ส่งผ่าน HTTP v1 (ต้อง service account OAuth) | ต่ำ — SDK + dashboard |
| Browser compatibility | ทุก browser ที่รองรับ Push API (Chrome, Edge, Firefox, Safari 16+) — เพราะเป็นมาตรฐาน | ดี (FCM ใช้ Web Push ข้างใต้) | ดี |
| iOS (Home Screen web app) | รองรับ (iOS 16.4+) ผ่าน `web.push.apple.com` โดยตรง | รองรับ แต่ผ่านชั้น SDK เพิ่ม | รองรับ |
| GAS integration | ง่าย — GAS ส่ง HMAC event ไป Worker; GAS ไม่ต้องทำ crypto | GAS เรียก FCM ได้ตรง แต่ต้องเก็บ service account key ใน GAS + ทำ logic device/pref/retry เองใน GAS (ช้า, quota) | GAS เรียก REST API ได้ (ต้องเก็บ API key) |
| LINE integration | **Worker เดียวกันใช้เป็น LINE gateway ได้** (จำเป็นอยู่แล้วเพราะ GAS อ่าน header ไม่ได้) | ไม่ช่วยเรื่อง LINE — ยังต้องมี gateway แยก | ไม่ช่วย |
| Security / privacy | ข้อมูล device/preference อยู่ใน account ของ GEM; payload เข้ารหัส end-to-end ถึง browser | Google project; ต้องให้ SDK เก็บ token ฝั่ง client | **ข้อมูลผู้ใช้/อุปกรณ์อยู่ที่ vendor ภายนอก** + ส่ง user ID ให้ third party |
| Reliability | ขึ้นกับ push services ของ browser (เหมือนกันทุกตัว) + D1 retry | สูง | สูง |
| Maintenance | ต่ำ (serverless, ไม่มีเครื่อง) แต่โค้ด crypto เป็นของเราเอง | ต่ำ; ต้องตาม SDK version | ต่ำสุด |
| Monthly cost (15–50 คน) | ≈ 0 บาท (Free) — สำรอง $5/เดือนถ้า CPU ไม่พอ | 0 บาท | 0 บาท (free tier web push) — ฟีเจอร์ขั้นสูงเสียเงิน |
| Vendor dependency | ต่ำ — มาตรฐานเปิด ย้ายไป host อื่นได้ (โค้ดเป็น JS มาตรฐาน) | กลาง (Firebase) | สูง |
| Scalability | เกินพอสำหรับ GEM (หลักพันคน) | สูง | สูง |
| ใช้ซ้ำกับ GEM OS อื่น | ✔ Intake, LINE, cron, future R2 อยู่ที่เดียว | ✗ push อย่างเดียว | ✗ push อย่างเดียว |

**ข้อเสนอ: A (Proposed, รอ POC)** — เหตุผลหลักไม่ใช่แค่ push แต่เพราะ Cloudflare เป็น edge ที่ **ต้องมีอยู่แล้ว** สำหรับ LINE signature และ media intake; การเพิ่ม FCM/OneSignal จะเพิ่ม vendor อีกตัวโดยไม่ลดงาน
**Fallback:** ถ้า POC พบว่า iOS delivery ผ่านการเข้ารหัสที่เขียนเองไม่เสถียร → ใช้ FCM HTTP v1 เป็น delivery channel ภายใต้ `gem-notify` เดิม (engine/ D1/ settings ไม่เปลี่ยน — นี่คือเหตุผลของ Delivery Channel Abstraction)

### Web Push library กับ Workers runtime
- npm `web-push` พึ่ง Node `https`/`crypto` → **ไม่แนะนำบน Workers** แม้มี `nodejs_compat` [Assumption — ทดสอบใน POC]
- ทางเลือก: library ที่ใช้ WebCrypto ล้วน (เช่น `@block65/webcrypto-web-push` หรือเทียบเท่า) หรือเขียน RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256) เอง — POC ต้องทดสอบทั้ง Chrome, Safari macOS, iOS, Android
- ตัวอย่าง Cloudflare (`cloudflare/agents` push-notifications) อิง Agents SDK/Durable Objects — **ใช้เป็นแนวทางเรื่อง encryption ได้ แต่ไม่จำเป็นต้องใช้ SDK** [Assumption — เปิดหน้าเอกสารไม่ได้จาก environment นี้, ต้องตรวจใน P-0]

## 2. Cloudflare limits ที่เกี่ยวข้อง [Assumption — ยืนยันใน P-0]

| บริการ | Free | Paid ($5/เดือน) | ผลกับการออกแบบ |
|---|---|---|---|
| Workers requests | 100,000 / วัน | 10 ล้าน/เดือนรวม | ใช้จริง < 2,000/วัน |
| Workers CPU | **10 ms / invocation** | สูงสุด 30 s (default), 30 ล้าน CPU-ms/เดือนรวม | **จุดเสี่ยง**: encrypt push หลายข้อความต่อ invocation หรือ parse ไฟล์ใหญ่ อาจเกิน 10 ms → ส่ง push ทีละไม่กี่ข้อความต่อ invocation + stream ไฟล์ ไม่ base64 |
| Subrequests | 50 / invocation | 1,000 | cron batch ≤ 40 push ต่อรอบ |
| Request body | 100 MB | 100 MB | ไฟล์เสียง 10 MB ผ่าน |
| Cron Triggers | 5 / account | มากกว่า | ใช้ 2 (`*/5` dispatch, รายวัน cleanup) |
| D1 | 5 ล้าน rows read/วัน, 100,000 rows written/วัน, 5 GB | 25 พันล้าน read, 50 ล้าน write /เดือน | ใช้จริง < 5,000 writes/วัน |
| Queues | ไม่แน่ใจว่าอยู่ใน Free plan | มี | **ไม่ใช้ใน Phase แรก** (ใช้ D1 + cron แทน) |
| R2 (Future) | 10 GB-month, 1 ล้าน Class A, 10 ล้าน Class B, egress ฟรี | — | เก็บ media ชั่วคราว ≤ 24 ชม. ถ้าจำเป็น |

## 3. Estimated Monthly Cost

สมมติฐานการใช้งาน: 2.5 อุปกรณ์/คน, 12 notification/คน/วัน, 22 วันทำงาน, AI intake 6 ครั้ง/คน/วัน (เฉพาะคนที่ใช้งานจริง 60%)

| รายการ | 15 users | 30 users | 50 users |
|---|---|---|---|
| Push messages / วัน | ~450 | ~900 | ~1,500 |
| Worker requests / วัน (events + push + cron + API) | ~1,200 | ~2,300 | ~3,800 |
| D1 rows written / วัน | ~2,000 | ~4,000 | ~6,500 |
| **Infrastructure (Cloudflare)** | **0 บาท** (Free) | **0 บาท** (Free) | **0 บาท** (Free) — ถ้า CPU 10 ms ไม่พอ: **~175 บาท** (Workers Paid $5) |
| AI (Gemini 2.5 Flash, paid tier — ไม่ใช้ข้อมูลเทรน) | ~60–150 บาท | ~120–300 บาท | ~200–500 บาท (ต้องคุมด้วย quota) |
| LINE Messaging (Future) | reply = ฟรี; push ใช้โควตาแพ็กเกจ OA (แพ็กเกจฟรีมีโควตาจำกัดต่อเดือน) → ใช้ LINE เฉพาะเรื่อง mandatory/briefing | ต้องประเมินแพ็กเกจ | ต้องประเมินแพ็กเกจ |
| Google (GAS, Ops sheet) | 0 (มีอยู่แล้ว) | 0 | 0 |
| **รวมช่วง Pilot (15 คน)** | **≈ 60–150 บาท** (สำรองสูงสุด ~325 บาทถ้าต้องใช้ Workers Paid) | | |

- **ยังอยู่ในกรอบ ≤ 500 บาท/เดือน** ที่ 15 และ 30 คน; ที่ 50 คน AI อาจชนเพดาน → ต้องตั้ง quota ต่อคน/รวม (ออกแบบไว้แล้ว)
- แนะนำตั้ง: Google Cloud budget alert 300 บาท, AI hard stop 500 บาท, Cloudflare usage notification (ถ้าอัปเกรด Paid)
