# ลงเวลานักศึกษาฝึกประสบการณ์วิชาชีพครู โรงเรียนผดุงนารี

- `index.html` หน้านักศึกษา: เลือกสถาบัน เลือกชื่อ ถ่าย selfie แล้วลงเวลามา/กลับ
- `dashboard.html` หน้าครู: ดูสถานะและรูปรายวัน (ใช้รหัสครู)
- `apps-script/` หลังบ้าน: เก็บเวลาใน Google Sheet และรูปใน Google Drive แบบส่วนตัว

ไม่มีรายชื่อ รูป หรือรหัสครูอยู่ใน repository นี้

## ติดตั้งหลังบ้าน (ครั้งเดียว)
1. เปิด https://script.google.com สร้างโปรเจกต์ใหม่ แล้ววาง `apps-script/Code.gs`
2. เพิ่มไฟล์สคริปต์ชื่อ `Config` ตามตัวอย่าง `Config.example.gs` ใส่ ID ชีทใบลา
3. เลือกฟังก์ชัน `setup` กด Run และอนุญาตสิทธิ์ ลิงก์ชีทและรหัสครูจะแสดงใน Execution log
4. Deploy > New deployment > Web app: Execute as **Me**, Who has access **Anyone**
5. คัดลอก URL ที่ลงท้าย `/exec` ไปใส่ใน `config.js`

## เปิดหน้าเว็บ
Settings > Pages > Deploy from a branch > `main` / `(root)`

ถ้าส่งลิงก์ทาง LINE ให้ต่อท้ายด้วย `?openExternalBrowser=1` เพื่อเปิดในเบราว์เซอร์ที่ใช้กล้องได้

## ปรับแต่ง
- เวลาสาย: `LATE_AFTER` ใน `Code.gs` (ค่าเริ่มต้น 08:00) แล้ว Deploy เวอร์ชันใหม่
- เพิ่ม/แก้ชื่อ: แก้ในแท็บ "รายชื่อ" ของชีทลงเวลา ใส่ "ไม่" ในช่อง "ใช้งาน" เพื่อซ่อนชื่อ
- เปลี่ยนรหัสครู: Apps Script > Project Settings > Script Properties > `TEACHER_CODE`
