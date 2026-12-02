# GEM Task Hub — Zero Lost Tasks

> Every commitment has an owner. Every open task has a next action. Nothing gets lost.

**สถานะ:** Design Rev 2 (แก้ตาม Technical Design Review — Conditional Approval 2026-12-01) **รอ Final Approval** · ยังไม่มีการสร้าง Database แก้ production code หรือ deploy

**Backlog แยก (สำคัญสูง):** ตรวจซ้ำและแก้ security findings ของเครื่องมือเดิม — [Audit §7](GEM_TASK_HUB_AUDIT.md)

| เอกสาร | เนื้อหา |
|---|---|
| [GEM_TASK_HUB_SPEC.md](GEM_TASK_HUB_SPEC.md) | Development Brief ฉบับเต็ม (Working Specification V1) |
| [GEM_TASK_HUB_AUDIT.md](GEM_TASK_HUB_AUDIT.md) | A. ระบบที่มีอยู่, ส่วนที่นำกลับมาใช้ได้, จุดที่ซ้ำซ้อน, ข้อจำกัด, ความเสี่ยงด้านความปลอดภัย, Blockers |
| [GEM_TASK_HUB_ARCHITECTURE.md](GEM_TASK_HUB_ARCHITECTURE.md) | B. Components, Data Flow, Schema, API Contract, Identity, Rules, Error Handling, Deployment |
| [GEM_TASK_HUB_IMPLEMENTATION_PLAN.md](GEM_TASK_HUB_IMPLEMENTATION_PLAN.md) | C. ไฟล์ที่จะสร้าง/แก้, ลำดับงาน, ต้นทุน, Testing, Rollback, Checklist ก่อนอนุมัติ |
| [GEM_TASK_HUB_DECISIONS.md](GEM_TASK_HUB_DECISIONS.md) | D. Architectural Decision Records (ADR-001 – 014) |

**Working Specification:** [GEM_TASK_HUB_SPEC.md](GEM_TASK_HUB_SPEC.md)
ส่วนที่ Design ปรับจาก brief มีบันทึกไว้ใน ADR ทั้งหมด:
- Owner / Created By เป็น relation ไป GEM Team Member (ADR-003)
- เพิ่ม property `Request ID`, `Last Hub Write`, `Source Ref` และ Notion Flags formula สำหรับ fallback (Architecture §4)
- Task ID ใช้ prefix `HUB-` เพื่อไม่ให้ชนกับ Task ID ของ Tasks DB
