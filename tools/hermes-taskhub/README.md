# Hermes ↔ GEM Task Hub

`taskhub.mjs` เป็น client ขนาดเล็ก (Node 18+, ไม่มี dependency) ให้ Hermes เรียกเป็น shell tool ได้บนเครื่องใดก็ได้ ย้ายเครื่องได้โดยติดตั้ง key ใหม่ใน Keychain ของเครื่องนั้น (ดู `GEM_Task_Hub_API/SETUP.md` §6)

```bash
export TASK_HUB_API_URL="https://script.google.com/macros/s/<staging-id>/exec"
```

| Capability | คำสั่ง |
|---|---|
| Create task | `taskhub.mjs createTask '{"subject":"ตาม Feedback Artwork AIS","ownerId":"<memberId>","dueDate":"2026-12-05","followUpDate":"2026-12-03","nextAction":"ทักไลน์คุณเอ","taskType":"Follow-up"}'` |
| Search task | `taskhub.mjs searchTasks '{"q":"AIS"}'` |
| List my tasks | `taskhub.mjs listTasks '{"view":"my"}'` |
| List delegated tasks | `taskhub.mjs listTasks '{"view":"delegated"}'` |
| List needing attention | `taskhub.mjs listTasks '{"view":"attention"}'` |
| Update progress | `taskhub.mjs updateProgress '{"taskId":"HUB-12","note":"โทรตามแล้ว ลูกค้าจะตอบพรุ่งนี้"}'` |
| Complete task | `taskhub.mjs completeTask '{"taskId":"HUB-12","completionNote":"ลูกค้าอนุมัติแล้ว"}'` |
| Check an earlier write | `taskhub.mjs getRequestStatus '{"requestId":"<id>","action":"createTask"}'` |

## กติกาสำหรับ Hermes
1. **รายงานว่าบันทึกสำเร็จได้เฉพาะเมื่อผลลัพธ์มี `"ok": true`** และอ้าง `taskId` จากผลลัพธ์นั้น
2. ถ้า `ok:false` ให้แจ้งผู้ใช้ตาม `error.message` · ถ้ามี `requestId` ในผล แปลว่ายังไม่แน่ใจ ให้เช็กด้วย `getRequestStatus` หรือรันซ้ำโดยตั้ง `TASK_HUB_REQUEST_ID=<requestId เดิม>` (ไม่สร้างซ้ำ)
3. ระบุผู้รับผิดชอบไม่ได้ → ไม่ต้องส่ง `ownerId` (งานจะเข้า Inbox) ถามผู้ใช้เฉพาะเมื่อจำเป็น
4. หา `ownerId` จาก memberId ของ GEM Team Member — Hermes ไม่มีสิทธิ์ `lookup` จึงควรเก็บตารางชื่อเล่น → memberId ไว้ใน config ของ Hermes
5. Hermes ทำได้เฉพาะ 6 action ข้างบน (server บังคับ) และทำในนาม COO เสมอ
6. Hub ไม่ต้องพึ่ง Hermes: ถ้า Hermes ใช้ไม่ได้ ให้ใช้ NinaAgent Hub → Task Hub ตามปกติ
