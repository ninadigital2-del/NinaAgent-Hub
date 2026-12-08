# GEM OS — Master Roadmap

> **สถานะ:** Baseline ฉบับรวม · อัปเดต 2026-12-06 · ขอบเขตตาม COO Lean MVP + Decisions 1–4 (2026-12-04) + Change Requests D-039–D-042 (2026-12-06) · **ไม่มี phase ใหม่ ไม่ขยาย MVP**
> สถาปัตยกรรม: [Master Design](GEM_OS_MASTER_DESIGN.md) · ความคืบหน้าจริง: [Project Status](GEM_OS_PROJECT_STATUS.md) · สิ่งที่ยังไม่อยู่ในแผน: [Feature Backlog](GEM_OS_FEATURE_BACKLOG.md)

## 1. Phases (Master Brief) × COO Priority

| Brief Phase | COO Priority | สิ่งที่ส่งมอบ | Gate ก่อนเริ่ม/ปิด |
|---|---|---|---|
| **1 — Capture** | 1. Task Hub acceptance + pilot | Task Hub ใช้งานจริงกับทีม | Pilot gate |
| | 2. Intelligent Work Capture — **Web ก่อน แล้ว LINE** (D-039) | text/voice/audio/image/PDF/ลายมือ → ร่าง → ยืนยัน → Task Hub หรือ งานผลิตรอ assign (D-040) | Scope ✅ · Data · Workflow · Pilot |
| | 3. Web Push MVP — **คู่ขนานกับข้อ 2** (D-041) | assigned + due digest ผ่าน Web Push | Pilot |
| | (ทำร่วม) Access Management MVP | Access Level/Module Access, suspend | อนุมัติ Permission Matrix |
| **2 — Compliance** | 4. Production Hub (หน้าใหม่แทนชีทกราฟิก — D-042) | งานผลิตอยู่ในฐานข้อมูลกลาง + มุมมองส่วนตัว เชื่อม Capacity Board (D-008) | Discovery · Data (Q-A1) |
| **3 — Visibility** | 5. Unified Work Visibility | ภาพรวมงานทุกประเภทต่อคน/ทีม | Data · Workflow |
| **4 — Control** | 6. Traffic | คิว/ลำดับงานผลิต (PM ตัดสิน — D-006) | Traffic gate |
| **5 — Optimization** | — (deferred, D-010) | AI recommendation/allocation | Automation gate |

Review gates (Brief): Discovery → Scope → Data → Workflow → Pilot → Traffic → Automation · ทุก handoff ใช้รูปแบบ 9 ส่วน (README)

## 2. Phase 1 — รายละเอียดงาน

### 2.1 Priority 1 — Task Hub pilot
| งาน | สถานะ |
|---|---|
| Build + deploy production + pilot UI (PR #89–#96) | ✅ |
| Acceptance บนระบบจริง: #2, #3, #15, #21, #32, #34 (ดู [Implementation Plan](../gem-task-hub/GEM_TASK_HUB_IMPLEMENTATION_PLAN.md)) | ✅ COO ผ่านหมด 2026-12-08 |

### 2.2 ลำดับที่อนุมัติ (D-039, D-040, D-041 — 2026-12-06)
```
ขั้น 0  Capacity Board auth + scoped key งานรอ assign (1 วัน)
ขั้น 1  โครง gem-edge + auth/ + D1 (1.5 วัน) — ใช้ร่วมทั้งสอง workstream
          ├─ Workstream A — Capture (Priority สูงกว่าเมื่อแย่งทรัพยากร)
          │    C-1 intake → C-2 หน้าเว็บ → C-3 routing → C-4 tests → 🎯 Web Capture ใช้งานจริง
          │    แล้วต่อ L-1…L-3 (LINE)
          └─ Workstream B — Web Push (session พัฒนาแยก, คู่ขนาน)
               W-1…W-5 → 🎯 แจ้งเตือนใช้งานจริง
```

### 2.3 ขั้น 0–1 — ใช้ร่วม
| # | งาน | ที่ | วัน | สถานะ |
|---|---|---|---|---|
| A-1 | Delegate agent key (`actAs`) + source `LINE` + tests (ใช้ตอนทำ LINE) | GAS | 1 | ✅ (code; ยังไม่ re-paste) |
| S-0 | Capacity Board: ทุก action ต้องมี Task Hub session (Active) · ลบ/แก้ = PM/COO · scoped key `edge-production` สร้างได้เฉพาะงานรอ assign · ฟีเจอร์เดิมเหมือนเดิม | GAS (Capacity Board) | 1 | ✅ เสร็จ 2026-12-07 |
| S-1 | `gem-edge` skeleton: routing, `auth/` (`whoami` + cache), CORS, rate limit, D1 migrations, staging/prod config | Worker | 1.5 | ⬜ |

### 2.4 Workstream A — Intelligent Work Capture (Web-first) ≈ 10 วัน + LINE 3 วัน

> ✅ **CR-1 (D-044) อนุมัติ 2026-12-07:** C-1…C-4 เปลี่ยนเป็นแท็บ "ให้ AI อ่าน" ใน Task Hub + ต่อยอด Meeting Agent (~5–6 วัน, ไม่ต้องรอ Cloudflare) · ขั้นแรก = mockup ให้ COO เลือก — ตารางด้านล่างคือแผนเดิม (จะปรับหลังยืนยัน mockup)
> ➕ **Requirements Addendum 2026-12-07 (QT + SOP):** อนุมัติ D-045–D-049 แล้ว → Capture ~8–9 วันทำงาน (เดิม 5–6) · ไม่กระทบ S-0 และ Web Push (คู่ขนาน) · Workflow Template เต็มรูป = Backlog F-40
| # | งาน | ที่ | วัน |
|---|---|---|---|
| C-1 | Intake: text / voice / audio / image / screenshot / PDF / ลายมือ Goodnotes → Gemini schema (class, brand, project, owner, due, follow-up, pages/quote) + validation + quota + job (Queue สำหรับงานยาว — D-035) | Worker | 3.5 |
| C-2 | หน้า "บันทึกงานด่วน" บน Hub (พิมพ์, อัดเสียง, แนบไฟล์, วางรูป) + หน้า Review/Edit/Confirm แยกส่วนงานติดตาม / งานผลิต / ข้อมูล | Hub | 3 |
| C-3 | Routing: งานติดตาม → Task Hub `createTask` (session) · งานผลิต → Capacity Board งานรอ assign (Project ตรงตัว / Bot Inbox ของ PM) · duplicate detection 3 ชั้น · แสดงผลจริงต่อรายการ | Worker + Hub | 1.5 |
| C-4 | Tests (unit + mock Gemini/Task Hub/Capacity Board) + staging กับเอกสารจริง | — | 2 |
| L-1 | LINE: signature, dedupe, reply/push, loading | Worker | 1.5 |
| L-2 | Link code + binding + unlink (D1) + ปุ่มผูก LINE บน Hub | Worker + Hub | 1 |
| L-3 | Review ใน LINE (≤5 รายการ Flex; มากกว่านั้นเปิดหน้าเว็บเดิม) + tests | Worker | 0.5 |

ตัวเลือกส่งเร็ว: C-1/C-2 รอบแรกเฉพาะ text + image/screenshot (~1.5 สัปดาห์) แล้วตามด้วย voice/PDF

### 2.5 Workstream B — Web Push MVP ≈ 7 วัน (คู่ขนาน — D-041)
| # | งาน |
|---|---|
| W-1 | `sw.js` + manifest + icons (ไม่มี fetch handler) · PWA / iOS Home Screen guide |
| W-2 | หน้าเปิด/ทดสอบ/รายการอุปกรณ์/เพิกถอน (ตาม UI rules) |
| W-3 | GAS read-only: `notifyFeed`, `dueDigest`, `lastFeedPollAt` + watchdog — **ต้อง re-paste Task Hub** |
| W-4 | `push/`: devices, VAPID send, polling 2 นาที + cursor/lease/dedupe/retry/expire |
| W-5 | Deep link + permission re-check + logout/account switch/Inactive cleanup |

### 2.6 Access Management MVP (≈ 2 วัน — หลัง COO อนุมัติ Permission Matrix)
U-1 property ใน GEM Team Member (COO) · U-2 Principal ตาม Access Level/Module Access, deny-by-default · U-3 `suspendMember` (offboarding เต็มรูปแบบ) · U-4 = A-1 ✅ · U-5 flag owner inactive
ระหว่างรอ: offboarding ใช้ Active = false ใน GEM Team Member → login, capture และ notification ถูกตัดอัตโนมัติ

### 2.7 Dependency
```
Cloudflare account (B-3) ─► S-1 ─► C-1…C-4 / W-1…W-5
Gemini key (B-5) ─► C-1          VAPID key ─► W-4
S-0 ─► C-3 (งานผลิต)             LINE OA (B-4) ─► L-1…L-3
PDF ตัวอย่าง + ลายมือ (B-7) ─► POC PDF/ลายมือ
B-6 Permission Matrix ─► U-2, U-3, U-5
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
| P-8 | ลายมือไทยจาก Goodnotes (export รูป/PDF) | ≥ 85% รายการถูกใน 5–10 หน้า; ไม่ชัด → ว่าง ไม่เดา | ⬜ (รอ B-7) |

## 4. Minimum Acceptance Tests

### Capture (Web แล้ว LINE)
- [ ] ข้อความ 2 action → 2 ร่าง; ข้อความทั่วไป → "ไม่พบงาน" ไม่สร้างอะไร
- [ ] เสียง 30 วินาที (iPhone + Android) → ร่างภาษาไทยถูก
- [ ] Screenshot แชท → ร่างพร้อม evidence
- [ ] ไม่ระบุ owner/วันที่ → ว่าง (ไม่เดา); ชื่อตรงหลายคน → ว่าง
- [ ] Prompt injection ในไฟล์ → ถูกถือเป็นข้อมูล
- [ ] `production` → ไม่ถูกสร้างใน Task Hub แต่เป็น Production Task `Not started` ไม่มี Assignee ใน Project ที่ตรงตัว (หรือ Bot Inbox ของ PM) และขึ้นในคิว "งานรอ assign" ของ Capacity Board · ไม่ถูกเขียนลงชีทกราฟิก
- [ ] ข้อความเดียวที่มีทั้งงานติดตามและงานผลิต → แสดงแยกกลุ่ม ยืนยันแยกรายการ ไม่มีรายการตกหล่น
- [ ] ลายมือ Goodnotes → ได้รายการตามเกณฑ์ P-8
- [ ] Capacity Board: ไม่มี session → ถูกปฏิเสธทุก action · ฟีเจอร์เดิม (สร้าง Project/Task, assign, ลงชีท) ทำงานเหมือนเดิม
- [ ] ยืนยันซ้ำ/เน็ตหลุด/LINE ส่ง webhook ซ้ำ → ไม่มีงานซ้ำ
- [ ] LINE ที่ไม่ผูก / ผูกแล้วถูก revoke / สมาชิก Inactive → ถูกปฏิเสธ
- [ ] Signature ผิด → 401 ก่อน parse
- [ ] ไฟล์เกินขนาด/ชนิดผิด → ปฏิเสธก่อนส่ง AI
- [ ] ไม่มีไฟล์/transcript เก็บถาวร (ตรวจ D1, logs)
- [ ] ข้อความแจ้งผลตรงกับผลจริงของ server ทุกรายการ
- [ ] งานจาก LINE มี Source = `LINE` และ Activity log
- [ ] PDF: ตาม [09 §10](09_PDF_CAPTURE.md)
- [ ] ปุ่มทุกปุ่มมี busy state + toast ตาม UI rules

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
| ก่อน S-1 | Cloudflare account ของบริษัท (อีเมลกลาง + 2FA + admin สำรอง) · อนุญาตให้ session เข้า `api.cloudflare.com` หรือ COO deploy เองตามคู่มือ |
| ก่อน L-1 | LINE OA ใหม่ + Messaging API channel แยก staging/production → secret/token ใส่ Cloudflare Secrets |
| ก่อน C-1 | Gemini API key จากโปรเจกต์ที่เปิด billing + budget alert 300 บาท |
| หลัง S-0 | ✅ Re-paste Capacity Board แล้ว · ใส่ hash ของ `edge-production` เมื่อเริ่มใช้ Edge |
| ก่อน pilot | เลือกผู้ทดสอบ 3–5 คน (iPhone ≥ 2, Android ≥ 1) · ส่ง PDF ตัวอย่าง 10 ไฟล์ + ลายมือ Goodnotes 5–10 หน้า |
| ก่อน LINE | Re-paste Task Hub API (มี A-1) + เพิ่ม hash ของ `edge-line` ใน `AGENT_KEYS` |
| ก่อน Web Push | VAPID key pair (private → Cloudflare Secrets) · Re-paste (W-3) · เพิ่ม hash ของ `edge-notify` |

**ห้ามส่ง key/secret ในแชทหรือ repo** — ใส่ผ่าน dashboard หรือ `wrangler secret put` เท่านั้น

## 6. Out of MVP scope
ดู [Feature Backlog](GEM_OS_FEATURE_BACKLOG.md) — รวม notification preferences, event อื่น, FCM fallback, R2, custom domain, admin panel, multi-database routing, Word/Excel, ไฟล์เสียงยาว
