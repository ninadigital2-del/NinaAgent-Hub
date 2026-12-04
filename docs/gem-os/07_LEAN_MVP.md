# 07 — Lean Production-Ready MVP (COO Direction, 2026-12-04)

> ไฟล์นี้ **แทนที่** ลำดับ Phase และขอบเขตใน 02/04 สำหรับ release แรก — เอกสาร 01–06 เก็บไว้เป็นทิศทางระยะยาว
> Priority (COO): 1 Task Hub pilot → 2 LINE Quick Capture → 3 Web Push MVP → 4 Production Hub → 5 Unified Visibility → 6 Traffic

## 1. การเปลี่ยนจาก architecture ที่เสนอเดิม (เหตุผล · ประโยชน์ · trade-off · ผลต่อการย้าย)

| # | เดิม | MVP | เหตุผล / ประโยชน์ | Trade-off | Migration impact |
|---|---|---|---|---|---|
| C-1 | 3 Workers (`gem-notify`, `gem-intake`, `gem-line`) | **1 Worker `gem-edge`** + 1 D1, แยก module ในโค้ด (`line/`, `push/`, `ai/`, `taskhub/`) | ทีม 14 คน — deploy/secret/monitor ชุดเดียว, ลดงานดูแล | secret ทั้งหมดอยู่ใน Worker เดียว (blast radius ใหญ่ขึ้น) → ชดเชยด้วย 2FA + scope ของ agent key | แยก Worker ภายหลังได้โดยย้าย module, ไม่กระทบ D1 schema |
| C-2 | GAS เขียน Outbox ทุกครั้งที่ write + job ส่งออก | **Worker ดึง (pull)** event จาก Activity log ที่มีอยู่แล้ว ผ่าน action อ่านใหม่ `notifyFeed` ทุก 2 นาที | ไม่แตะ write path ของ Task Hub เลย → การแจ้งเตือนล้ม **ไม่มีทางทำให้สร้างงานล้ม**; Activity log เขียนหลังบันทึกสำเร็จ + `repairLogs` ซ่อมอยู่แล้ว | ดีเลย์ ≤ ~2–3 นาที; ถ้า Activity log พลาด แจ้งช้าจนกว่า repair รอบถัดไป (≤1 ชม.) | ถ้าต้องการ real-time ภายหลังค่อยเพิ่ม Outbox (interface ของ Worker เดิม) |
| C-3 | Web capture บน Hub ก่อน | **LINE ก่อน** (ตาม priority) | ตรงกับพฤติกรรมทีม | ไม่มี capture บนเว็บใน release แรก | ใช้ module `ai/` เดิมเมื่อเปิดบนเว็บ |
| C-4 | LINE identity ใน Notion (LINE Identities) | **D1 `line_links`** (infrastructure data) | ไม่แตะ DB ที่ Make ใช้อยู่, ไม่ต้องแก้ GAS เพื่อผูกบัญชี | mapping ไม่อยู่ใน Notion | export ไป Notion ได้ถ้าต้องการภายหลัง |

## 2. ขอบเขตขั้นต่ำ

### LINE Quick Capture
1. Hub (ล็อกอินแล้ว) กด "ผูก LINE" → Worker เรียก `whoami` → ออกรหัส 6 หลัก (เก็บ hash, 10 นาที, ใช้ครั้งเดียว, ผิด 5 ครั้ง/ชม. ล็อก 1 ชม.)
2. ส่งรหัสใน LINE OA ใหม่ (1:1 เท่านั้น) → `line_links(line_user_id → member_id)`
3. ทุก webhook: ตรวจ `X-Line-Signature` จาก raw body ก่อน parse → dedupe `webhookEventId` → ผู้ส่งต้องผูกแล้ว
4. ข้อความ / เสียง (≤3 นาที) / รูป (≤3) → Gemini → การ์ดร่าง (Flex) + ปุ่ม ยืนยัน / แก้ / ยกเลิก; owner/due ไม่ชัด = ว่าง; `production` = สร้างไม่ได้
5. ยืนยัน → `createTask` ผ่าน agent key แบบ delegate (`actAs` = member ที่ผูก) + `requestId = line:<draftId>:<i>`
6. ตอบ "สร้างแล้ว HUB-xx" **เฉพาะเมื่อ API ตอบ ok**; timeout → `getRequestStatus` แล้วตอบผลจริง; ล้ม → แจ้งเหตุผล
7. ร่างเก็บใน D1 ไม่เกิน 24 ชม. แล้วลบ; ไม่เก็บเสียง/รูป

### Web Push
`sw.js` + manifest + icons · ปุ่มเปิดการแจ้งเตือน + ทดสอบ (หน้า Task Hub) · ลงทะเบียน device ด้วย session (`whoami`) · **งานใหม่ถึงคุณ** (`notifyFeed`) · **สรุปงานครบกำหนดวันนี้** 08:30 (`dueDigest`) · deep link `task-hub.html#task=` · revoke (logout / ปุ่ม / 404-410) · ตาราง `push_deliveries` + retry 3 ครั้ง

### GAS (re-paste 1 ครั้ง ใช้ร่วมกันทั้ง LINE และ Push)
- agent key รองรับ `delegate: true` + `actAs` (ตรวจ Active + pilot ตามปกติ; log ว่าผ่าน agent ไหน)
- read actions: `notifyFeed(cursor)`, `dueDigest(date)` — agent เท่านั้น
- `source = 'LINE'` สำหรับงานจาก LINE

## 3. Deferred
Notification preferences / quiet hours / categories · reassigned, completed, overdue, ack events · members sync · Outbox · FCM fallback · R2 · Queues · displayed beacon · web capture · Production Hub redesign (ลำดับ 4) · custom domain (ปิด Q-N1: ใช้ github.io)

## 4. Rollback
| ส่วน | วิธี |
|---|---|
| Worker | Cloudflare deployments → rollback version ก่อนหน้า (วินาที) |
| LINE | ปิด webhook ใน LINE console → บอทเงียบ ไม่กระทบ Task Hub |
| Push | Worker หยุด cron; ฉุกเฉิน: `sw.js` เวอร์ชัน kill-switch (unregister ตัวเอง) |
| GAS | Manage deployments → เลือก version ก่อนหน้า; action ใหม่เป็นแบบเพิ่ม (additive) ไม่เปลี่ยนของเดิม |
