# 08 — Central User & Access Management (Lean MVP)

> **Supporting spec** — Master Design ชนะเมื่อขัดกัน · §2–3 = **Accepted** (D-032 + D-069, COO 2026-12-13) · §6 LINE binding = **Accepted** (D-031) · สถานะงาน → [Project Status](GEM_OS_PROJECT_STATUS.md)

> One Identity. Multiple Systems. Appropriate Access.
> สถานะ: **Accepted (D-032 / D-069) — Backend MVP ทำแล้ว; หน้า user-admin ใหม่ต้อง mock ก่อน**
> ใช้ `Access.js` + หน้า user-admin เดิมเป็นฐาน ไม่สร้างระบบซ้ำ · Module Access ไม่ย้ายไป Notion

## 1. Current User & Authentication Audit (เฉพาะส่วนที่เกี่ยวข้อง — ส่วนที่ตรวจแล้วไม่ตรวจซ้ำ)

| องค์ประกอบ | มีอยู่แล้ว [Confirmed] | ใช้ต่อ? |
|---|---|---|
| User directory | Notion **GEM Team Member**: Name, ชื่อเล่น, Email, `Role` (multi-select), `Active`, `LINE_Identities` (relation), `Web Approval Code`, `Bot Inbox Project` | ✔ เป็น Central Directory |
| Google Authentication | Task Hub: ตรวจ Google ID token ฝั่ง server, ผูก Google `sub` ↔ member ใน Ops tab `Identity`, server session (hash, idle 4 ชม./abs 12 ชม.) | ✔ ใช้เป็น login เดียวของ Hub |
| Re-check ทุก request | `Principal.resolve`: Active + pilot + role → permissions (cache 5 นาที); inactive → `revokeSessions` อัตโนมัติ | ✔ |
| Permissions | `Config.PERMISSIONS` (role → permission), ตรวจที่ backend ทุก action (`Permissions.js`) — UI เป็นแค่ view | ✔ ปรับ key จาก Job Role เป็น Access Level |
| System admin | Script Property `SYSTEM_ADMIN_MEMBER_IDS` | ✔ คงไว้ (ไม่ย้ายเข้า Notion — กันการยกสิทธิ์ตัวเองผ่าน Notion) |
| Pilot gate | Script Property `PILOT_MEMBER_IDS` | ↻ แทนด้วย `Module Access` ใน Notion |
| Agent | agent key (hash) + `allowedActions` + ผูก member | ✔ + เพิ่มโหมด delegate สำหรับ LINE |
| LINE identity | Notion **LINE Identities**: `LINE_UserId`, `OA_Channel` (6 OA ของ Make), `Member`, `Member_Active` | ✘ ไม่แตะ (COO Decision 4) — Task Hub OA ใช้ D1 binding |
| Content Planner (team) | ใช้ Task Hub session แล้ว (PR #95) | ✔ |
| Content Performance PM Review | `Web Approval Code` (รหัสคงที่ใน Notion) | ⚠ อ่อนกว่า Google login → ย้ายมาใช้ Task Hub session ภายหลัง (Deferred) |
| Capacity Board | **ไม่มี authentication** (`ANYONE_ANONYMOUS`) | 🔴 ต้องใช้ Task Hub session ก่อน production (ดู 07) |

**ปัญหาเชิงโครงสร้างที่พบ:** `Role` ปนกันระหว่าง **Job Role** (Graphic Designer, Copywriter…) กับ **ระดับสิทธิ์** (CEO, COO, `Admin`) — โดยเฉพาะ `Admin` อาจหมายถึงตำแหน่งธุรการ แต่อ่านแล้วเหมือน "ผู้ดูแลระบบ" → ต้องแยก

## 2. Proposed Role Structure (เพิ่ม 2 property ใน GEM Team Member — ไม่สร้าง DB ใหม่)

| Property | Type | ความหมาย | ใครแก้ได้ |
|---|---|---|---|
| `Role` (มีอยู่) | multi-select | **Job Role** — งานที่ทำ (Creative + Graphic ได้) ใช้สำหรับรายชื่อ/จัดงาน **ไม่ใช้ให้สิทธิ์** | CEO/COO |
| `Access Level` (ใหม่) | select (1 ค่า) | **System Access**: `Executive` · `Manager` · `Member` (ว่าง = ไม่มีสิทธิ์เข้าระบบ) | CEO/COO |
| `Module Access` (ใหม่) | multi-select | `Task Hub` · `Production Hub` · `Traffic` · `Executive Dashboard` · `Administration` | CEO/COO |
| `Active` (มีอยู่) | checkbox | สวิตช์เดียวสำหรับ offboarding — ปิดแล้วทุกระบบหยุดทันที (≤5 นาที) | CEO/COO |
| System Admin | Script Property (คงเดิม) | ดูแลระบบ/health/config — ไม่อยู่ใน Notion | เจ้าของ Apps Script |

- ข้อเสนอค่าเริ่มต้น: CEO, COO → `Executive`; PM, Art Director/หัวหน้าทีม → `Manager`; คนอื่น → `Member`
- ข้อเสนอเปลี่ยนชื่อ option `Admin` ใน `Role` เป็น `Office Admin` เพื่อไม่สับสนกับสิทธิ์ [Open Q-U2]
- ช่วงเปลี่ยนผ่าน: ถ้า `Access Level` ว่าง ระบบอนุมานจาก `Role` เดิม (CEO/COO → Executive) และถ้า `Module Access` ว่างใช้ `PILOT_MEMBER_IDS` เดิม → deploy ได้โดยไม่ต้องกรอก Notion ให้ครบก่อน

## 3. Permission Matrix (รออนุมัติ)

✔ = ได้ · ◐ = เฉพาะงานที่เกี่ยวข้องกับตัวเอง (owner / ผู้สร้าง / ผู้มอบหมาย) · — = ไม่ได้ · **ตัวหนา** = ต่างจากระบบปัจจุบัน

### Task Hub (ต้องมี `Module Access` ∋ Task Hub)
| Action | Member | Manager | Executive | System Admin |
|---|---|---|---|---|
| ดู / แก้ / ปิดงาน | ◐ | ◐ | ✔ ทั้งหมด | ✔ |
| สร้างงาน (ให้ตัวเองหรือคนอื่น) | ✔ | ✔ | ✔ | ✔ |
| มอบหมาย / เปลี่ยน owner | ◐ | ◐ | ✔ | ✔ |
| รับทราบงาน (Acknowledge) | owner เท่านั้นทุกระดับ | | | |
| Quick Capture (AI, PDF/เสียง/รูป) | ✔ (quota/วัน) | ✔ | ✔ | ✔ |
| ดู/จัดสรร Inbox ที่ยังไม่มี owner (triage) | — | **✔** (ปัจจุบัน COO เท่านั้น) | ✔ | ✔ |
| ภาพรวมทีม / Insights | — | — [Open Q-U1] | ✔ | ✔ |
| Health banner, admin actions | — | — | — | ✔ |

### Administration (ต้องมี `Module Access` ∋ Administration)
| Action | Manager | Executive | System Admin |
|---|---|---|---|
| เพิ่ม/แก้สมาชิก, Access Level, Module, Active | — (ทำใน Notion — จำกัดสิทธิ์แก้ DB ไว้ที่ CEO/COO) | ✔ | ✔ |
| ระงับทันที (revoke sessions ทุกเครื่องของคนหนึ่ง) | — | ✔ | ✔ |
| ถอน LINE link / push device ของคนอื่น | — | ✔ | ✔ |
| ดู audit log | — | ✔ | ✔ |
| แก้ Config / secrets | — | — | ✔ |

### Future modules (ค่าเริ่มต้นที่เสนอ — ยืนยันอีกครั้งตอนออกแบบโมดูล)
| Module | Member | Manager | Executive |
|---|---|---|---|
| Production Hub | ดูงานที่ได้รับ, อัปเดตสถานะ/ชั่วโมงจริง | สร้าง/มอบหมาย/รีวิวงานผลิต | ✔ ทั้งหมด |
| Traffic Management | ดูตารางตัวเอง | จัดตาราง | ✔ |
| Executive Dashboard | — | — [Open] | ✔ |

## 4. Module Access Control & Backend Authorization Strategy
1. **ทุก request ผ่าน `Principal.resolve`** (มีอยู่แล้ว): member มีอยู่ → `Active` → `Module Access` ∋ module ของ action → สร้างชุด permission จาก `Access Level` (+ System Admin)
2. **ทุก action ตรวจ permission ที่ backend** (`Permissions.js`) — เมนูที่ซ่อนบน frontend เป็นแค่ UX ไม่ใช่ security
3. แต่ละ action ประกาศ module ของตัวเอง (`ACTION_MODULE` map) → action ใหม่ที่ไม่ประกาศ = ปฏิเสธ (deny by default)
4. `Config.PERMISSIONS` เปลี่ยน key จากชื่อ Job Role เป็น Access Level: `{ 'task.read.all': ['Executive'], 'inbox.triage': ['Manager','Executive'], ... }`
5. ระบบนอก GAS (Cloudflare Worker) **ไม่ตัดสินสิทธิ์เอง** — ถาม `whoami` หรือให้ GAS ตรวจผ่าน delegate agent key
6. ระบบเก่าที่ยังไม่มี auth (Capacity Board) ต้องเรียก `whoami` ด้วย session ก่อนทำ action ที่เขียนข้อมูล

## 5. Onboarding / Offboarding

**Onboarding (COO ~3 นาที)**
1. เพิ่มแถวใน GEM Team Member: Name, ชื่อเล่น, Email (บัญชี Google ที่ใช้ login), Role, Access Level, Module Access, ✔ Active
2. พนักงานเปิด Hub → Sign in with Google → ระบบผูก Google `sub` กับ member อัตโนมัติจาก Email (มีอยู่แล้ว)
3. (ถ้าใช้) กด "ผูก LINE" ใน Hub แล้วส่งรหัสให้บอท · กด "เปิดการแจ้งเตือน" บนแต่ละอุปกรณ์

**Offboarding (COO ~2 นาที + โอนงาน)**
1. เอา ✔ `Active` ออก → ภายใน ≤5 นาที: session ทุกเครื่องถูกปฏิเสธและลบ, LINE bot ปฏิเสธ (GAS ตรวจ Active ทุกครั้ง), แจ้งเตือนไม่ถูกส่ง, push device ถูกถอนในรอบ sync ถัดไป
2. ถ้าต้องการให้มีผลทันที: กด "ระงับทันที" (admin action ใหม่ = invalidate cache + revokeSessions)
3. โอนงานที่ค้าง: Task Hub แสดงงานของ owner ที่ inactive เป็น flag ให้ Executive มอบหมายใหม่
4. นอกระบบ (checklist): ถอนจาก Notion workspace, Google Drive ที่แชร์, LINE group
5. ข้อมูลประวัติ (Activity log, LINE Identities record) เก็บไว้เพื่อ audit — `Member_Active` rollup แสดงว่าไม่ active แล้ว

## 6. LINE & Web Push Identity Integration (ตาม COO Decision 4, 2026-12-04)

หลัก: **Notion GEM Team Member = Master Directory และผู้ตัดสิน Active/สิทธิ์** · D1 เก็บแค่ *technical binding* (LINE userId / push device → memberId) ไม่มี role, permission หรือ active ใน D1

| | ที่เก็บ | การผูก | การตรวจสิทธิ์ตอนใช้ |
|---|---|---|---|
| **LINE** | D1 `line_bindings(line_user_id PK, member_id, channel, verified_at, revoked_at, revoked_by)` | Hub (login) → `gem-edge` เรียก `whoami` → ออกรหัส 6 หลัก (เก็บ hash, 10 นาที, ครั้งเดียว, ผิด 5 ครั้ง/ชม. ล็อก 1 ชม.) → ผู้ใช้ส่งรหัสในแชท 1:1 ของ OA ใหม่ → binding ที่อ้าง memberId ที่ verified แล้ว | ทุกคำสั่งจาก LINE: Worker ส่ง memberId จาก binding ให้ GAS ผ่าน scoped delegate key → GAS `Principal.resolve` ตรวจ Active / Module Access / Access Level **จาก Notion ทุกครั้ง** |
| **Web Push** | D1 `devices` | ลงทะเบียนด้วย session → `whoami` | GAS ส่งเฉพาะผู้รับที่ยังมีสิทธิ์; Worker ตรวจซ้ำกับรายชื่อ active ก่อนส่ง |

- **Unlink / revoke:** ผู้ใช้กด "ยกเลิกการผูก LINE" ใน Hub หรือพิมพ์ `ยกเลิกการผูก` ในบอท · Executive/System Admin ถอนของคนอื่นได้ · ทุกครั้งบันทึก audit
- **Offboarding:** ปิด `Active` ใน Notion → GAS ปฏิเสธทุกคำสั่งจาก binding นั้นทันที (≤5 นาที) โดยไม่ต้องแก้ D1; Worker sync รายชื่อ active รายวันแล้ว revoke binding/device ที่ค้าง (ทำความสะอาด ไม่ใช่กลไกหลักของความปลอดภัย)
- **ความขัดแย้งกับ LINE Identities เดิม (ตรวจแล้ว):** DB เดิมผูกกับ 6 OA ที่ Make ใช้ (สรยุทธ สรุปยอด, เลขาคิม, น้องกุ๊กกิ๊ก PMAgent ฯลฯ) — `gem-edge` ไม่อ่าน/ไม่เขียน DB นี้และ OA ใหม่ไม่ต่อกับ Make → ไม่มีผลกระทบ · ข้อควรระวัง: ถ้า OA ใหม่อยู่ใต้ LINE Provider เดียวกับ OA เดิม `userId` จะเป็นค่าเดียวกัน — ไม่เป็นปัญหาเพราะเราไม่เชื่อ record เดิม แต่ห้ามนำ record เดิมมาใช้ข้ามการยืนยันด้วยรหัส
- Trade-off ที่ยอมรับ: GAS เชื่อ memberId ที่ `gem-edge` ส่งมา (เพราะ binding อยู่ใน D1) → ชดเชยด้วย key เฉพาะหน้าที่ที่ทำได้แค่ไม่กี่ action, GAS ยังตรวจ Active/สิทธิ์ทุกครั้ง, และ log ทุกคำสั่งว่ามาจาก `edge-line`

## 7. Minimum Implementation Scope
| # | งาน | ที่ | ขนาด |
|---|---|---|---|
| U-1 | COO เพิ่ม property `Access Level`, `Module Access` ใน GEM Team Member และกรอก 14 คน; จำกัดสิทธิ์แก้ DB เป็น CEO/COO | Notion | COO 20 นาที |
| U-2 | `Principal`: อ่าน Access Level / Module Access (fallback เดิม), `PERMISSIONS` ตาม Access Level, `ACTION_MODULE` deny-by-default | GAS | 1 วัน + tests |
| U-3 | Admin action `suspendMember` (invalidate + revokeSessions) | GAS | 0.5 วัน |
| U-4 | Scoped delegate agent key (`actAs` memberId) — การผูก LINE อยู่ใน `gem-edge` + D1 | GAS + Worker | นับรวมในงาน LINE |
| U-5 | Flag "owner inactive" บน board | GAS + UI | 0.5 วัน |
| — | ไม่ทำ: Admin panel, role builder, permission editor, custom role | | |

## 8. Open Questions
| ID | คำถาม | ข้อเสนอ |
|---|---|---|
| Q-U1 | Manager (PM) ควรเห็นงานของทีมทั้งหมด / insights ไหม | **ตอบแล้ว (D-069): ใช่ — อ่านอย่างเดียว** ตาม D-052 |
| Q-U2 | `Admin` ใน Role คือตำแหน่งธุรการใช่ไหม → เปลี่ยนชื่อเป็น `Office Admin` | ใช่ |
| Q-U3 | ใครบ้างเป็น `Manager` | **ตอบแล้ว (D-069): PM + Art Director** (ปรับรายคนได้ด้วย `Access Level`) |
| Q-U4 | Manager ได้สิทธิ์ triage Inbox (ปัจจุบัน COO คนเดียว) | **ตอบแล้ว (D-069): ได้** — แก้ข้อยกเว้นใน D-052 |
