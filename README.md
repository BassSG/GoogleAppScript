# GAS Project Desk

หน้าเว็บสำหรับค้นหาและจัดการ Google Apps Script โปรเจกต์ใน Google Drive พร้อมตัวอย่างจำลองสำหรับตรวจหน้าจอในเครื่อง

## ต้นฉบับที่ตรวจ

- GAS ต้นฉบับจริงอยู่ใน [`_backup/original/gas/`](./_backup/original/gas/) ส่วนสำเนา repo เดิมอยู่ใน [`_backup/original/github/`](./_backup/original/github/) โฟลเดอร์นี้ถูกละเว้นจาก Git เพื่อป้องกันการเผยแพร่ไฟล์สำรองโดยไม่ตั้งใจ
- GAS เดิมมี `doGet`, JSON API และฟังก์ชัน `listProjects`, `getProjectDetail`, `toggleStar`, `createNewProject`, `trashProject` ใช้ Google Drive เป็นข้อมูลหลัก
- ไม่พบการอ่านหรือเขียน Google Sheets และหน้าจอ Triggers ของโปรเจกต์แสดง 0 รายการ
- repo เดิมมีเพียง `index.html` ที่ฝัง deployment เก่าไว้ใน iframe
- จุดที่แก้ในฉบับทำงาน: โค้ดเดิมเรียก `TextOutput.setHeader()` ซึ่งไม่มีใน API ของ Apps Script และใช้ `ScriptApp.newProject()` ซึ่งไม่มีใน ScriptApp; การสร้างโปรเจกต์ย้ายไปใช้ Apps Script API `projects.create`

## โครงสร้าง

- `Code.gs` เสิร์ฟหน้าเว็บและแยก API อ่านข้อมูลผ่าน GET ออกจากคำสั่งเปลี่ยนข้อมูลผ่าน POST
- `Validation.gs` ตรวจรหัสโปรเจกต์ ตัวเลือกการค้นหา การเรียง และข้อมูลแบ่งหน้า
- `DriveProjects.gs` ดูรายการ รายละเอียด ติดดาว ย้ายลงถังขยะ และจัดการ cache ผ่าน Drive API v3/DriveApp
- `ProjectCreation.gs` สร้าง Apps Script โปรเจกต์ด้วย Apps Script API โดยรับ OAuth token ตอนรันเท่านั้น และไม่บันทึกหรือส่งคืน token
- `index.html` เป็น UI responsive ที่ใช้ DOM `textContent` สำหรับข้อมูลจาก Drive
- `appsscript.json` เป็น manifest ฉบับ local ที่จำกัด web app ไว้ที่ `MYSELF`
- `tests/` และ `tools/` มี unit checks, syntax checker และ local demo server; ไม่มี dependency เพิ่ม

## ตรวจในเครื่อง

ต้องมี Node.js 18 ขึ้นไป ไม่ต้องติดตั้งแพ็กเกจเพิ่ม

```powershell
npm run check
npm test
npm run preview
```

เปิด `http://127.0.0.1:4173/` หลังสั่ง `npm run preview` เพื่อดูหน้าจอตัวอย่าง ข้อมูลบนหน้านี้เป็น mock ในหน่วยความจำ การสร้าง ติดดาว และนำรายการออกใน preview ไม่แก้ Google Drive; ปิดด้วย `Ctrl+C`

Unit tests ใช้ Drive/Apps Script stubs ไม่เรียก Google API หรือแก้ไฟล์ใน Drive จริง

## ข้อกำหนดก่อนนำ manifest นี้ไปใช้บน GAS

- OAuth scope `drive` ใช้กับการติดดาวและย้ายไฟล์ลงถังขยะ; `script.projects` ใช้สร้างโปรเจกต์ใหม่ และ `script.external_request` ใช้เรียก Apps Script API
- เปิด Advanced Drive Service v3 ในโปรเจกต์แล้ว; องค์กรที่ใช้ Cloud project มาตรฐานอาจต้องเปิด Drive API ใน Google Cloud ด้วย
- manifest เปลี่ยนสิทธิ์ Web App เป็น `MYSELF` และคง `USER_DEPLOYING`; ผู้ใช้จะต้องอนุมัติ scope ใหม่เมื่อมีการเผยแพร่ครั้งถัดไป
- งานนี้ยังไม่แก้โปรเจกต์ GAS จริง ไม่ push GitHub และไม่ deploy; ไฟล์ `.clasp.json` ไม่ถูกวางในราก repo เพื่อลดโอกาสส่งโค้ดขึ้นคลาวด์โดยไม่ตั้งใจ

อ้างอิง: [Apps Script projects.create](https://developers.google.com/apps-script/api/reference/rest/v1/projects/create), [Drive API files.list](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list), [Apps Script Drive File scopes](https://developers.google.com/apps-script/reference/drive/file)
