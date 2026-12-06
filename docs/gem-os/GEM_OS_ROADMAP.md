# GEM OS — Master Roadmap

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06 · ขอบเขตตาม COO Lean MVP + Decisions 1–4 (2026-12-04) · **ไม่มี phase ใหม่ ไม่ขยาย MVP**
> สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · ความคืบหน้าจริง: [Project Status](GEM_OS_PROJECT_STATUS.md) · สิ่งที่ยังไม่อยู่ในแผน: [Feature Backlog](GEM_OS_FEATURE_BACKLOG.md)

## 1. Phases (Master Brief) × COO Priority

| Brief Phase | COO Priority | สิ่งที่ส่งมอบ | Gate ก่อนเริ่ม/ปิด |
|---|---|---|---|
| **1 — Capture** | 1. Task Hub acceptance + pilot | Task Hub ใช้งานจริงกับทีม | Pilot gate |
| | 2. LINE Quick Capture — **Release 1A** | LINE: text/voice/audio/image/PDF → ร่าง → ยืนยัน → Task Hub | Scope ✅ · Data · Workflow · Pilot |
| | 2b. Hub Quick Capture — **Release 1B** (ไม่ block 1A) | capture บน Hub ด้วย intake เดียวกัน | Pilot |
| | 3. Web Push MVP | assigned + due digest ผ่าน Web Push | Pilot |
| | (ทำร่วม) Access Management MVP | Access Level/Module Access, suspend | อนุมัติ Permission Matrix |
| **2 — Compliance** | 4. Production Hub Redesign | งานผลิตอยู่ในฐานข้อมูลกลาง + มุมมองส่วนตัว (D-008) | Discovery · Data (Q-A1) |
| **3 — Visibility** | 5. Unified Work Visibility | ภาพรวมงานทุกประเภทต่อคน/ทีม | Data · Workflow |
| **4 — Control** | 6. Traffic | คิว/ลำดับงานผลิต (PM ตัดสิน — D-006) | Traffic gate |
| **5 — Optimization** | — (deferred, D-010) | AI recommendation/allocation | Automation gate |

Review gates (Brief): Discovery → Scope → Data → Workflow → Pilot → Traffic → Automation · ทุก handoff ใช้รูปแบบ 9 ส่วน (README)

## 2. Phase 1 — รายละเอียดงาน

### 2.1 Priority 1 — Task Hub pilot
| งาน | สถานะ |
|---|---|
| Build + deploy production + pilot UI (PR #89–#96) | ✅ |
| Acceptance บนระบบจริงที่ค้าง: #2, #3, #15, #21, #32, #34 (ดู [Implementation Plan](../gem-task-hub/GEM_TASK_HUB_IMPLEMENTATION_PLAN.md)) | ⏳ รอ COO (B-1) |

### 2.2 Release 1A — LINE Quick Capture (≈ 12.5 วันพัฒนา, ~3 สัปดาห์รวมทดสอบผู้ใช้)
| # | งาน | ที่ | วัน | สถานะ |
|---|---|---|---|---|
| A-1 | Delegate agent key (`actAs`), source `LINE`, scoped `allowedActions` + tests | GAS | 1 | ✅ (code; ยังไม่ re-paste) |
| A-2 | `gem-edge` skeleton: routing, auth ต่อ route, D1 migrations, staging/prod, `whoami` client + cache | Worker | 1.5 | ⬜ |
| A-3 | LINE: signature, dedupe, link code + binding + unlink, loading, reply/push | Worker | 2 | ⬜ |
| A-4 | Intake: text/voice/audio/image/PDF → Gemini schema + validation + quota + job queue | Worker | 3 | ⬜ |
| A-5 | Review: ≤5 รายการใน LINE (Flex); มากกว่า/PDF → หน้า review ใน Hub; สร้างต่อรายการ + ผลจริง | Worker + Hub | 2.5 | ⬜ |
| A-6 | Hub: ปุ่ม "ผูก LINE / ยกเลิกการผูก" | Hub | 0.5 | ⬜ |
| A-7 | Tests (unit + mock LINE/Gemini/Task Hub) + staging run กับเอกสารจริง | — | 2 | ⬜ |

### 2.3 Release 1B — Hub Quick Capture (≈ 3 วัน)
UI capture ใน Task Hub (พิมพ์, อัดเสียง, ไฟล์, วางรูป, PDF) → `intake/` + หน้า review เดียวกับ 1A

### 2.4 Priority 3 — Web Push MVP (≈ 7 วัน)
| # | งาน |
|---|---|
| W-1 | `sw.js` + manifest + icons (ไม่มี fetch handler) |
| W-2 | หน้าเปิด/ทดสอบ/รายการอุปกรณ์/เพิกถอน + iOS guide (ตาม UI rules) |
| W-3 | GAS read-only: `notifyFeed`, `dueDigest`, `lastFeedPollAt` + watchdog — **ต้อง re-paste** |
| W-4 | `push/`: devices, VAPID send, polling cron + cursor/lease/dedupe/retry/expire |
| W-5 | Deep link + permission re-check + logout/account switch cleanup |

### 2.5 Access Management MVP (≈ 2 วัน — หลัง COO อนุมัติ Permission Matrix)
U-1 property ใน GEM Team Member (COO) · U-2 Principal ตาม Access Level/Module Access, deny-by-default · U-3 `suspendMember` · U-4 = A-1 ✅ · U-5 flag owner inactive

### 2.6 ลำดับและ dependency
```
B-3,B-4,B-5 (setup COO) ─► A-2 ─► A-3 ─► A-4 ─► A-5 ─► A-7 ─► Pilot 1A
                              └─► A-6            └─► 1B
B-6 (Permission Matrix) ─► U-2,U-3,U-5   (ทำคู่กับ 1A)
1A ใช้งานได้ ─► W-1…W-5 (Web Push)
B-7 (PDF ตัวอย่าง) ─► PDF POC ─► A-4 ส่วน PDF
```

## 3. POC (ทำบน staging ก่อน implementation ส่วนที่เกี่ยวข้อง)
| ID | ทดสอบ | เกณฑ์ผ่าน | สถานะ |
|---|---|---|---|
| P-0 | ราคา/limit Cloudflare | ยืนยันจากเอกสารผู้ให้บริการ | ✅ 2026-12-06 (Master Design §9) |
| P-1 | Gemini ถอดเสียงไทย (M4A/AAC จาก LINE, WebM จากเว็บ) | ≥ 90% ประโยคใช้งานได้ใน 10 ตัวอย่าง | ⬜ |
| P-2 | CPU ต่อ invocation: ดึง content จาก LINE → stream เข้า Gemini (รวม Queue consumer) | ≤ 10 ms CPU บน Free → ไม่อัปเกรด | ⬜ |
| P-3 | Worker → `whoami` ด้วย session จริง | ได้ memberId; หมดอายุ → 401 | ⬜ |
| P-4 | Web Push encryption บน Workers | ถึง Chrome desktop, Safari macOS, iPhone (Home Screen), Android | ⬜ |
| P-5 | ปิดแท็บ/ล็อกจอแล้วยังได้รับ | ได้รับ (จดข้อจำกัด desktop) | ⬜ |
| P-6 | Deep link | เปิดงานถูก; ไม่มีสิทธิ์ → ปฏิเสธ | ⬜ |
| P-7 | Subscription หมดอายุ | 404/410 → device expired อัตโนมัติ | ⬜ |
| PDF-1…5 | LINE file event, reply token, งานยาว, PDF สแกนไทย, เลขหน้า | ตาม [09 §8](09_PDF_CAPTURE.md) | ⬜ (รอ B-7) |

## 4. Minimum Acceptance Tests

### Release 1A / 1B — Capture
- [ ] ข้อความ 2 action → 2 ร่าง; ข้อความทั่วไป → "ไม่พบงาน" ไม่สร้างอะไร
- [ ] เสียง 30 วินาที (iPhone + Android) → ร่างภาษาไทยถูก
- [ ] Screenshot แชท → ร่างพร้อม evidence
- [ ] ไม่ระบุ owner/วันที่ → ว่าง (ไม่เดา); ชื่อตรงหลายคน → ว่าง
- [ ] Prompt injection ในไฟล์ → ถูกถือเป็นข้อมูล
- [ ] `production` → ไม่ถูกสร้างใน Task Hub
- [ ] ยืนยันซ้ำ/เน็ตหลุด/LINE ส่ง webhook ซ้ำ → ไม่มีงานซ้ำ
- [ ] LINE ที่ไม่ผูก / ผูกแล้วถูก revoke / สมาชิก Inactive → ถูกปฏิเสธ
- [ ] Signature ผิด → 401 ก่อน parse
- [ ] ไฟล์เกินขนาด/ชนิดผิด → ปฏิเสธก่อนส่ง AI
- [ ] ไม่มีไฟล์/transcript เก็บถาวร (ตรวจ D1, logs)
- [ ] ข้อความแจ้งผลตรงกับผลจริงของ server ทุกรายการ
- [ ] งานจาก LINE มี Source = `LINE` และ Activity log
- [ ] PDF: ตาม [09 §10](09_PDF_CAPTURE.md)
- [ ] (1B) ปุ่มทุกปุ่มมี busy state + toast ตาม UI rules

### Web Push MVP
- [ ] Chrome desktop · Safari macOS · iPhone Home Screen · Android
- [ ] ปิดแท็บแล้วยังได้รับ · หลายอุปกรณ์ได้ครบ
- [ ] Logout / สลับบัญชี → คนเดิมไม่ได้รับอีก · เพิกถอนอุปกรณ์ได้
- [ ] Permission denied → UI บอกวิธีแก้
- [ ] Subscription หมดอายุถูกล้าง · event ซ้ำส่งครั้งเดียว · cron ซ้อนไม่ส่งซ้ำ
- [ ] ผู้รับ Inactive → ไม่ส่ง · Worker หยุดนาน → event > 24 ชม. ไม่เด้ง
- [ ] Deep link + ตรวจสิทธิ์ · lock screen ไม่มีชื่อลูกค้า/subject
- [ ] Worker ล่ม → สร้างงานยังสำเร็จ · watchdog แจ้งเมื่อไม่ถูก poll > 15 นาที
- [ ] Module เดิมของ Hub ทำงานเหมือนเดิม (`tests/hub.browser.js`, Task Hub e2e)

## 5. Required Setup by COO
| เมื่อ | งาน |
|---|---|
| ก่อน A-2 | Cloudflare account ของบริษัท (อีเมลกลาง + 2FA + admin สำรอง) · อนุญาตให้ session เข้า `api.cloudflare.com` หรือ COO deploy เองตามคู่มือ |
| ก่อน A-3 | LINE OA ใหม่ + Messaging API channel แยก staging/production → secret/token ใส่ Cloudflare Secrets |
| ก่อน A-4 | Gemini API key จากโปรเจกต์ที่เปิด billing + budget alert 300 บาท |
| ก่อน pilot 1A | Re-paste Task Hub API (มี A-1) + เพิ่ม hash ของ `edge-line` ใน `AGENT_KEYS` · เลือกผู้ทดสอบ 3–5 คน |
| ก่อน Web Push | VAPID key pair (private → Cloudflare Secrets) · Re-paste (W-3) · เพิ่ม hash ของ `edge-notify` |

**ห้ามส่ง key/secret ในแชทหรือ repo** — ใส่ผ่าน dashboard หรือ `wrangler secret put` เท่านั้น

## 6. Out of MVP scope
ดู [Feature Backlog](GEM_OS_FEATURE_BACKLOG.md) — รวม notification preferences, event อื่น, FCM fallback, R2, custom domain, admin panel, multi-database routing, Word/Excel, ไฟล์เสียงยาว
