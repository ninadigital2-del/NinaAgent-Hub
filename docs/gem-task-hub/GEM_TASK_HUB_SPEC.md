# GEM Task Hub — Zero Lost Tasks
## Development Brief for Claude Code

> Working Specification V1 ที่ COO อนุมัติ (บันทึกเมื่อ 2026-12-01) · ส่วนที่ Design ปรับจาก brief นี้บันทึกไว้ใน [GEM_TASK_HUB_DECISIONS.md](GEM_TASK_HUB_DECISIONS.md)

### 1. Your Role

ทำหน้าที่เป็น Senior Software Engineer, System Architect และ Automation Engineer ของ GEM Digital Agency

รับผิดชอบการออกแบบและพัฒนา GEM Task Hub ซึ่งเป็น Company-wide Accountability System โดยเน้นความเรียบง่าย ความเสถียร การควบคุมต้นทุน และความสามารถในการขยายระบบในอนาคต

ให้ถือเอกสารนี้เป็น Working Specification สำหรับ V1 ไม่ใช่ Final Technical Specification หากพบว่าโครงสร้างระบบเดิมมีข้อจำกัด ให้เสนอทางเลือกก่อนเปลี่ยน Architecture หลัก

### 2. Company Background

GEM เป็น Digital Agency โดยมี CEO, COO, Project Managers, Creative Director และ Production Team

ปัจจุบันมีระบบและเครื่องมือดังนี้:

- Notion เป็นระบบบริหารงานหลัก
- Companies Database
- Brands Database
- Contacts Database
- Projects Database
- Tasks Database สำหรับ Production และ Deliverables
- Content Planner ซึ่งมีระบบ FollowUps อยู่แล้ว
- Graphic Capacity Board
- Meeting Agent
- NinaAgent Hub
- Hermes AI Assistant สำหรับ COO
- Obsidian GEM Brain สำหรับจัดเก็บองค์ความรู้

ไม่ต้องการรื้อระบบเดิมหรือสร้างระบบที่มีหน้าที่ซ้ำซ้อนกัน

### 3. Project Objective

สร้างระบบ Accountability ที่ครอบคลุมทั้งบริษัท ตั้งแต่ CEO, COO, PM ไปจนถึงทีมงานที่เกี่ยวข้อง

เป้าหมายหลัก:

- ลดงานตกหล่นให้เป็นศูนย์
- ทุก Commitment มีผู้รับผิดชอบ
- ทุกงาน Active มี Next Action
- มองเห็นงานค้างและงานที่มีความเสี่ยง
- ติดตามสิ่งที่มอบหมายให้ผู้อื่นได้
- ลดการพึ่งพาความจำของแต่ละบุคคล
- ไม่เพิ่มภาระการบันทึกงานซ้ำให้ PM

North Star:

**Every commitment has an owner. Every open task has a next action. Nothing gets lost.**

Zero Lost Tasks เป็นเป้าหมายเชิงกระบวนการ ไม่ใช่การรับประกันจาก Software เพียงอย่างเดียว

### 4. Core Concepts

**One Portal. One Task Pool. Multiple Interfaces. Multiple Roles.**

**AI-Enhanced, Not AI-Dependent.**

GEM Task Hub ไม่ใช่ระบบ Production Task Management ใหม่ แต่เป็น Accountability Layer ที่ทำงานร่วมกับระบบเดิม

- Task Hub = Commitment & Coordination
- Existing Tasks DB = Production & Execution

Task Hub ใช้จัดการ:

- สิ่งที่รับปากกับลูกค้า
- งานติดตาม
- งานประสานงาน
- งานที่ Scope ยังไม่ชัดเจน
- งานบริหารภายใน
- เรื่องที่รอการตัดสินใจ
- งานที่มอบหมายให้บุคคลอื่น
- โอกาสทางธุรกิจ
- เรื่องที่ต้องกลับมาดำเนินการในอนาคต

หาก Workflow เดิมครอบคลุม Commitment นั้นอยู่แล้ว ไม่จำเป็นต้องสร้างรายการซ้ำ

การสร้าง Production Task จาก Commitment ไม่ได้หมายความว่า Commitment นั้นเสร็จสมบูรณ์

### 5. Target Architecture

ใช้ Architecture ดังต่อไปนี้เป็นแนวทางหลัก

**Frontend: NinaAgent Hub**

เพิ่ม GEM Task Hub เป็น Module ใหม่ภายใน NinaAgent Hub ที่มีอยู่แล้ว

**Backend Data: Notion**

สร้าง GEM Task Hub Database ใหม่ โดยใช้ Notion เป็น Single Source of Truth สำหรับสถานะ Commitment

**Service Layer: Task Hub API**

เป็น API หรือ Service กลางสำหรับ:

- Create Task
- Get Task
- Search Tasks
- Update Task
- Assign Task
- Acknowledge Task
- Update Progress
- Change Due Date
- Change Follow-up Date
- Complete Task
- Cancel Task
- Reopen Task

ทุกช่องทางที่พัฒนาขึ้นใหม่ควรเรียกใช้ Service Layer เดียวกัน

**Control Engine**

ใช้ Apps Script หรือ Technology ที่เหมาะกับ Architecture เดิม สำหรับตรวจสอบ Business Rules, Exceptions, Reminders และ Automation Health

Business Rules ต้องเป็น deterministic rules ไม่ใช้ AI เป็นผู้ตัดสินเงื่อนไขหลัก

**Hermes**

AI Interface สำหรับรับคำสั่งภาษาธรรมชาติ ค้นหา สร้าง และอัปเดตงานผ่าน Task Hub API

**LINE**

ช่องทางรับเรื่องและแจ้งเตือนใน Phase ถัดไป

**Obsidian GEM Brain**

ใช้จัดเก็บ SOP, Decision Records, Lessons Learned และองค์ความรู้ระยะยาว ไม่ใช่แหล่งจัดเก็บสถานะ Task

**Google Sheets**

ใช้สำหรับ Analytics หรือ KPI ในอนาคตหากจำเป็น ไม่ใช่ Master Task Database

### 6. Multi-Interface Requirement

ระบบต้องรองรับการทำงานโดยไม่จำเป็นต้องใช้ Hermes

ตัวอย่าง:

- COO สามารถสร้างงานด้วย Hermes หรือ NinaAgent Hub
- CEO ที่ยังไม่มี Hermes สามารถสร้างและจัดการงานผ่าน NinaAgent Hub ได้ครบถ้วน
- PM สามารถรับงาน อัปเดตความคืบหน้า และปิดงานผ่าน NinaAgent Hub
- ในอนาคตสามารถเพิ่ม LINE และ Meeting Agent เป็นช่องทางรับเรื่องได้

ทุกช่องทางต้องอ้างอิง Task ID และข้อมูลชุดเดียวกัน

Hermes เป็น Optional Interface ไม่ใช่ Dependency ของระบบหลัก

กรณี Hermes หรือ AI Service ไม่สามารถใช้งานได้ NinaAgent Hub และ Task Hub ต้องยังทำงานได้ตามปกติ

### 7. NinaAgent Hub — Frontend Requirements

เพิ่ม Module ชื่อ **Task Hub** ใน Navigation ของ NinaAgent Hub

รักษา Design System, Navigation และโครงสร้าง UI เดิมของ NinaAgent Hub

ไม่สร้าง Web App ใหม่โดยไม่จำเป็น

#### 7.1 Morning Board

Dashboard กลางสำหรับ CEO, COO และ PM

แสดง Summary Cards:

- Open Tasks
- Overdue
- Due Today
- Waiting
- Follow-up Due
- Stale Tasks
- Unassigned
- Unacknowledged
- Missing Next Action
- Missing Follow-up

เมื่อกด Summary Card ให้แสดงรายการงานที่เกี่ยวข้อง

เน้น Exception-based Dashboard เพื่อให้เห็นทันทีว่าเรื่องใดต้องการ Attention

#### 7.2 Team Accountability

แสดงภาพรวมแยกตามผู้รับผิดชอบ

ข้อมูลที่ควรแสดง:

- Owner
- Open Tasks
- Overdue
- Due Today
- Waiting
- Follow-up Due
- Stale
- Unacknowledged

ไม่ใช้จำนวนงานค้างเพียงอย่างเดียววัดประสิทธิภาพพนักงาน

#### 7.3 Task Views

รองรับมุมมอง:

- All Tasks
- My Tasks
- Delegated Tasks
- Needs Attention
- Inbox / Unassigned
- Waiting & Follow-up
- Completed Tasks

มี Filters ตาม:

- Owner
- Created By
- Status
- Company / Brand
- Priority
- Task Type
- Due Date

มี Search สำหรับค้นหาจาก Task ID, Subject และข้อมูลที่เกี่ยวข้อง

ใช้ Dashboard Component เดียวกัน ไม่ต้องสร้าง Application หรือ Dashboard Codebase แยกสำหรับ CEO, COO และ PM

#### 7.4 Quick Capture

มีปุ่ม **+ New Task** ที่เข้าถึงง่ายจาก Task Hub

เป้าหมายคือสามารถบันทึกงานทั่วไปได้ภายใน 10–15 วินาที

ฟอร์มหลัก:

- Subject — Required
- Owner — Optional
- Due Date — Optional
- Follow-up Date — Optional
- Context / Details — Optional

Additional Fields:

- Company / Brand
- Priority
- Task Type
- Related Project
- Next Action

หลักการ Capture First:

- Subject เป็นข้อมูลขั้นต่ำที่จำเป็น
- ไม่มี Owner ก็สามารถบันทึกได้
- ไม่มี Deadline ก็สามารถบันทึกได้
- ข้อมูลไม่ครบให้จัดเป็น Inbox หรือแสดง Attention Flag ตามเงื่อนไข
- ห้ามปฏิเสธการบันทึกเพียงเพราะข้อมูลยังไม่ครบ

หลังบันทึกสำเร็จต้องแสดง Task ID และ Confirmation ที่อ้างอิงผลจาก Backend จริง

#### 7.5 Task Detail & Actions

ผู้ใช้งานสามารถ:

- View Task Details
- Edit Task
- Assign / Reassign
- Acknowledge
- Update Next Action
- Update Progress
- Set Waiting For
- Change Due Date
- Set Follow-up Date
- Complete
- Cancel
- Reopen

การปิดงานต้องมี Completion Note หรือผลลัพธ์ของงาน

การยกเลิกงานต้องมีเหตุผล

ควรออกแบบ Task Detail ให้เปิดผ่าน Drawer หรือ Modal ได้โดยไม่ต้องออกจาก Dashboard หากเหมาะกับ UI เดิม

### 8. Proposed Notion Database Schema

Database Name: GEM Task Hub

| Property | Type |
|---|---|
| Task ID | Unique ID |
| Subject | Title |
| Owner | Person หรือ Relation |
| Created By | Person หรือ Relation |
| Created At | Created Time |
| Status | Status |
| Task Type | Select |
| Company / Brand | Relation |
| Context | Rich Text |
| Next Action | Rich Text |
| Priority | Select |
| Due Date | Date |
| Follow-up Date | Date |
| Waiting For | Text |
| Source | Select |
| Assigned At | Date |
| Acknowledged At | Date |
| Last Progress Update | Date |
| Related Project | Relation |
| Related Tasks | Relation |
| Completion Note | Rich Text |

ตรวจสอบ People Mapping และ Database Schema เดิมก่อนเลือกใช้ Person หรือ Relation

Created By ต้องหมายถึงผู้ที่ริเริ่มงานจริง ไม่ใช่ Notion Integration Account ที่เขียนข้อมูล

Properties ที่ระบบสามารถสร้างหรืออัปเดตได้เอง ไม่ควรบังคับให้ผู้ใช้กรอก

Default Priority: Normal

Priority Options:

- Low
- Normal
- High
- Urgent

Initial Task Types:

- Client Commitment
- Follow-up
- Coordination
- Internal Management
- Decision Required
- Business Opportunity
- Other

Task Type สามารถเว้นไว้ได้ระหว่าง Intake

### 9. Task Lifecycle

ใช้ Status หลัก 6 สถานะ:

**Inbox**

งานที่เพิ่งรับเข้าระบบ หรือยังไม่มีข้อมูลเพียงพอที่จะดำเนินการ

**Open**

งานที่ได้รับการจัดระเบียบและพร้อมดำเนินการ

**In Progress**

งานที่กำลังดำเนินการ

**Waiting**

งานที่รอข้อมูล บุคคล การอนุมัติ หรือเหตุการณ์ภายนอก

**Done**

Commitment สำเร็จแล้วและมีผลลัพธ์

**Cancelled**

งานถูกยกเลิกพร้อมเหตุผล

Overdue, Stale และ Unacknowledged ไม่ใช่ Status แต่เป็น Attention Flags ที่สามารถเกิดพร้อมกันได้

### 10. Business Rules

**R01 — Unassigned**

งานที่ยังไม่มี Owner ต้องปรากฏใน Intake / Unassigned View

**R02 — One Accountable Owner**

หนึ่งงานมี Accountable Owner ได้เพียงหนึ่งคน แม้มีผู้เกี่ยวข้องหลายคน

**R03 — Acknowledgement**

งานที่มอบหมายให้ผู้อื่นต้องมีการรับทราบ

เมื่อ Reassign งาน ต้องเริ่มกระบวนการ Acknowledgement สำหรับ Owner ใหม่

**R04 — Missing Next Action**

งาน Active ที่ไม่มี Next Action ต้องถูก Flag

**R05 — Waiting**

งาน Waiting ต้องมี Follow-up Date และรายละเอียดว่ากำลังรออะไร

**R06 — Overdue**

งานที่เลย Due Date และยังไม่ Done หรือ Cancelled ต้องถูก Flag

**R07 — Follow-up Due**

งานที่ถึงหรือเลย Follow-up Date และยังไม่ปิด ต้องปรากฏใน Needs Attention

**R08 — Stale Task**

งานที่ไม่มี Meaningful Progress เกินระยะเวลาที่กำหนดต้องถูก Flag

ห้ามใช้ Last Edited Time เพียงอย่างเดียวเป็นตัววัดความคืบหน้า เพราะการแก้ไข Metadata หรือการทำงานของ Automation ไม่ใช่ความคืบหน้าจริง

**R09 — Valid Closure**

Done ต้องมี Completion Note หรือผลลัพธ์ของงาน

Cancelled ต้องมีเหตุผล

**R10 — Production Integration**

การสร้าง Related Production Task ไม่ถือว่า Commitment เสร็จแล้วโดยอัตโนมัติ

**R11 — Duplicate Prevention**

ป้องกันการสร้างงานซ้ำจาก API Retry, Hermes Retry หรือ Automation Retry โดยใช้ Idempotency Mechanism

รายการที่มีเนื้อหาคล้ายกันควรแจ้งเตือนให้ตรวจสอบ ไม่ควรลบหรือ Merge อัตโนมัติ

**R12 — Automation Health**

หาก Automation ทำงานไม่สำเร็จ ต้องมี Error Log และกลไกแจ้งเตือน

Initial Configurations:

- Acknowledgement Threshold: 1 วันทำการ
- Stale Threshold: 3 วันทำการ
- Timezone: Asia/Bangkok
- Daily Briefing: 08:30

Thresholds ต้องสามารถปรับเปลี่ยนได้โดยไม่แก้ Business Logic หลายจุด

### 11. Authentication & Permissions

ปัจจุบัน NinaAgent Hub ยังไม่มีระบบ Login ตามข้อมูลจากผู้ใช้งาน

ต้องตรวจสอบ Deployment Configuration และ Authentication ที่อาจมีอยู่เดิมก่อน

สำหรับ COO Pilot:

- จำกัดการเข้าถึงเฉพาะผู้ทดลองใช้งาน
- สามารถใช้ Owner Filter เพื่อเปลี่ยนมุมมองงานได้
- หากใช้การเลือก Created By เอง ให้ถือเป็น Self-reported Identity ไม่ใช่ Verified Identity
- ห้ามนำข้อมูลลับของผู้บริหารมาแสดงบน Dashboard ที่ไม่มีการควบคุมสิทธิ์
- ไม่เปิด Production Write Endpoint แบบสาธารณะโดยไม่มี Authentication

ก่อนเริ่ม CEO Collaboration หรือ PM Integration ให้มีระบบยืนยันตัวตนที่เหมาะสม

Preferred Approach:

ใช้ Google Account หรือ Google Workspace Identity หากเหมาะกับ Hosting และ Deployment เดิม

ไม่จำเป็นต้องสร้าง Username / Password System ใหม่หากมีวิธีที่ง่ายกว่าและปลอดภัย

Future Roles:

- CEO
- COO
- PM
- Team Member
- System Admin

Role และ Owner Filter ใช้กำหนดมุมมองได้ แต่ Filter ไม่ใช่ Access Control

Authorization ต้องตรวจสอบฝั่ง Server

Hermes ของ COO ต้องมี Credential และ Identity Mapping ที่ตรวจสอบได้ ไม่ให้ AI ระบุเองอย่างอิสระว่ากำลังดำเนินการในนามใคร

ห้ามเปิดเผย API Keys, Notion Tokens หรือ Service Credentials ใน Frontend, Client JavaScript หรือ Logs

### 12. Hermes Integration

ออกแบบให้ Hermes สามารถเรียกใช้ Task Hub API หรือ Tool Interface ที่กำหนดไว้อย่างชัดเจน

Required Pilot Capabilities:

- Create Task
- Search Task
- List My Tasks
- List Delegated Tasks
- List Tasks Needing Attention
- Update Task
- Complete Task

ตัวอย่างคำสั่ง:

"ฝากยู้ตาม Feedback Artwork จาก AIS ให้หน่อย ขอคำตอบภายในวันศุกร์ ถ้าพรุ่งนี้ยังไม่ได้คำตอบให้ตามอีกที"

Hermes ควรตีความ:

- Subject
- Owner
- Company / Brand
- Due Date
- Follow-up Date
- Next Action
- Task Type

แล้วส่ง Structured Payload ไปยัง Task Hub API

หากระบุ Owner ไม่ได้ ให้บันทึกเป็น Inbox หรือสอบถามเฉพาะกรณีที่จำเป็น

Hermes ต้องไม่รายงานว่าบันทึกงานสำเร็จก่อน Backend ยืนยันผลจริง

หาก API ล้มเหลว ต้องแจ้งผู้ใช้งานและไม่ทำให้งานสูญหายโดยไม่มีการตรวจสอบ

Hermes ไม่ควรมีสิทธิ์เข้าถึง Notion Database แบบไม่จำกัด หากสามารถดำเนินการผ่าน Service Layer ที่ควบคุมขอบเขตได้

### 13. Logging & Reliability

ออกแบบให้รองรับ Logs ต่อไปนี้:

**Intake Log**

- Source
- Raw Input หรือ Reference ที่จำเป็น
- Received At
- Processing Status
- Created Task ID
- Error Reason

**Activity Log**

- Task ID
- Actor
- Action
- Timestamp
- Changed Fields
- Previous / New Values ที่จำเป็น

**Reminder Log**

- Task ID
- Reminder Type
- Recipient
- Sent At
- Delivery Status

**Automation Error Log**

- Component
- Error
- Timestamp
- Retry Count
- Resolution Status

เลือก Storage ที่เหมาะสมกับ Architecture เดิม ไม่จำเป็นต้องสร้าง Notion Database แยกสำหรับทุกประเภท Log หากมีทางเลือกที่มีประสิทธิภาพกว่า

หลีกเลี่ยงการบันทึกข้อมูลส่วนบุคคล ข้อมูลลับ และ Credentials โดยไม่จำเป็น

ต้องรองรับ Retry, Idempotency, API Rate Limits และ Partial Failure

Notion เป็น Single Source of Truth สำหรับสถานะ Task ส่วน Cache และ Logs ไม่ใช่ Master Task Store

หากอนุญาตให้แก้ข้อมูลผ่าน Notion โดยตรง ต้องออกแบบ Reconciliation เพื่อไม่ให้การแก้ไขนั้นข้าม Business Rules โดยไม่มีการตรวจพบ

### 14. Future LINE & Meeting Agent Integration

ยังไม่จำเป็นต้องพัฒนาเต็มรูปแบบใน V1 แต่ต้องออกแบบให้รองรับการเชื่อมต่อในอนาคต

LINE:

- Daily Briefing เวลา 08:30
- New Assignment Notification
- Acknowledgement Reminder
- Overdue Reminder
- Follow-up Reminder
- Stale Task Alert
- Escalation
- Automation Failure Alert

Meeting Agent:

- ตรวจหา Commitment จาก Meeting Notes
- เสนอ Task ที่ควรสร้าง
- ให้ผู้รับผิดชอบตรวจสอบรายการที่ไม่ชัดเจน
- ป้องกันการสร้าง Task ซ้ำ
- เชื่อมกลับไปยัง Meeting Reference

ต้องไม่ทำให้ทุกประโยคใน Meeting กลายเป็น Task โดยอัตโนมัติ

### 15. Minimum Viable System — V1

Must Have:

- Existing System Audit
- Notion GEM Task Hub Database
- Shared Task Hub Service Layer
- NinaAgent Hub Task Hub Module
- Morning Board
- Task List & Filters
- Quick Capture
- Task Detail & Management
- Basic Accountability Rules
- Basic Intake / Activity / Error Logging
- Duplicate Prevention
- Restricted Pilot Access
- COO Pilot

Should Have:

- Hermes Create & Search Integration
- Hermes Task Update
- Basic Automated Exception Checks
- Notion Fallback View

Before Multi-user Rollout:

- Verified User Identity
- Server-side Authorization
- Permission Design
- Verified Acknowledgement
- Multi-user Testing

Not Required in Initial V1:

- Full LINE Bot
- Advanced Analytics
- Employee Performance Scoring
- Complex Workflow Builder
- Full Meeting Agent Automation
- Google Sheets Reporting Dashboard
- Obsidian Integration
- New Standalone Web Application

### 16. Rollout Plan

Phase 1 — COO Pilot

ทดสอบระบบด้วยงานจริงของ COO ผ่าน NinaAgent Hub และ Hermes เมื่อ Integration พร้อม

Phase 2 — CEO Collaboration

เพิ่ม Verified Identity และการมอบหมายงานระหว่าง CEO กับ COO โดย CEO ไม่จำเป็นต้องมี Hermes

Phase 3 — PM Integration

เปิดใช้งานกับ PM พร้อม Acknowledgement, Follow-up และ Accountability Rules

Phase 4 — Projects & Tasks Integration

เชื่อม Notion Projects และ Production Tasks เดิมอย่างเป็นระบบ

Phase 5 — Automation & Early Warning

เพิ่ม LINE Briefing, Reminders, Escalation, Health Monitoring และ KPI

Phase 6 — Company-wide Rollout

ขยายไปยังทีมงานส่วนอื่น

### 17. Success Metrics

- Lost Commitments = 0
- Active Tasks with Owner = 100%
- Active Tasks with Next Action = 100%
- Waiting Tasks with Follow-up = 100%
- Closed Tasks with Outcome = 100%
- Overdue without Attention = 0
- Automation Failure without Alert = 0

Inbox ที่ยังอยู่ระหว่าง Intake ต้องแยกออกจาก Active Task Compliance แต่ต้องสามารถตรวจสอบอายุและจำนวนรายการได้

Lost Commitments ต้องตรวจสอบจากแหล่งต้นทาง เช่น Meeting Notes และการสุ่มตรวจสิ่งที่รับปากไว้ ไม่สามารถวัดจาก Task Hub เพียงอย่างเดียว

วัดประสิทธิภาพของระบบก่อนนำข้อมูลไปประเมินประสิทธิภาพพนักงาน

### 18. Development Principles

- Keep it simple.
- Reuse existing infrastructure.
- Minimize recurring costs.
- Avoid unnecessary dependencies.
- Avoid unnecessary AI calls.
- Maintain backward compatibility.
- Keep secrets server-side.
- Design for failure and recovery.
- Separate business logic from presentation.
- Do not duplicate existing databases or workflows.
- Do not modify unrelated features.
- Do not introduce another framework without justification.
- Maintain usable manual workflows when AI is unavailable.

### 19. Required Implementation Tests

ก่อนถือว่า V1 พร้อมทดลองใช้งาน ต้องทดสอบอย่างน้อย:

- สร้างงานโดยมีเพียง Subject ได้
- สร้างงานผ่าน NinaAgent Hub โดยไม่ใช้ Hermes ได้
- งานที่สร้างผ่าน Hermes ปรากฏใน NinaAgent Hub
- การ Retry ไม่สร้าง Task ซ้ำ
- การมอบหมายและ Reassign ทำงานถูกต้อง
- งาน Waiting ที่ไม่มี Follow-up ถูก Flag
- งาน Active ที่ไม่มี Next Action ถูก Flag
- งาน Overdue แสดงผลถูกต้อง
- การแก้ Metadata ไม่ Reset Stale Timer
- ไม่สามารถปิดงานโดยไม่มีผลลัพธ์
- Production Task เสร็จแล้วไม่ปิด Commitment โดยอัตโนมัติ
- API Failure ไม่แสดง False Success
- Dashboard ไม่แสดงข้อมูลผิดเมื่อ API ล้มเหลว
- Unauthorized Request ไม่สามารถอ่านหรือแก้ข้อมูลที่ไม่มีสิทธิ์
- ระบบเดิมของ NinaAgent Hub ยังทำงานได้ตามปกติ
- ระบบหลักยังใช้งานได้เมื่อ Hermes ไม่พร้อมใช้งาน

### 20. Instructions — Start Here

ก่อนเริ่มเขียนโปรแกรม ให้ตรวจสอบระบบจริงที่สามารถเข้าถึงได้ใน Local Environment และ Repository ปัจจุบัน

ตรวจสอบ:

1. NinaAgent Hub Source Code
2. Existing Tech Stack และ Hosting
3. Existing API / Backend Services
4. Existing Notion Integration
5. Companies, Brands, Contacts, Projects และ Tasks Database Schemas
6. Content Planner FollowUps
7. Graphic Capacity Board
8. Meeting Agent Outputs
9. Hermes Installation และ Available Integration Methods
10. Authentication และ Deployment Configuration

หากข้อมูลหรือระบบใดไม่สามารถเข้าถึงได้ ให้ระบุเป็น Blocker ห้ามสมมติว่าได้ตรวจสอบแล้ว

จากนั้นจัดทำ:

**A. Existing System Audit**

- Current Architecture
- Reusable Components
- Existing Workflows
- Potential Duplication
- Technical Constraints
- Security Risks

**B. Proposed V1 Technical Architecture**

- Components
- Data Flow
- Database Schema
- API Contracts
- Identity Mapping
- Business Rules
- Error Handling
- Deployment Approach

**C. Implementation Plan**

- Files to create
- Files to modify
- Dependencies
- Implementation sequence
- Estimated complexity
- Expected recurring costs
- Testing plan
- Rollback plan

**D. Development Documentation**

เสนอให้สร้างหรือปรับใช้เอกสารภายใน Repository ตามโครงสร้างเดิม เช่น:

- GEM_TASK_HUB_SPEC.md
- GEM_TASK_HUB_ARCHITECTURE.md
- GEM_TASK_HUB_IMPLEMENTATION_PLAN.md
- GEM_TASK_HUB_DECISIONS.md

ให้บันทึก Architectural Decisions และเหตุผลประกอบเพื่อใช้ต่อยอดในอนาคต

เริ่มจากการ Audit และจัดทำ Implementation Plan ก่อน

หลังนำเสนอผล Audit ให้รอการอนุมัติ Architecture และ Database Schema ก่อนสร้าง Database จริง แก้ไข Production Code หรือ Deploy ระบบใหม่

ระหว่างนี้สามารถตรวจสอบ Source Code และเตรียม Technical Design ได้โดยไม่กระทบระบบ Production

Final Objective:

**Build a reliable accountability system that GEM can trust — not another complicated task management tool.**
