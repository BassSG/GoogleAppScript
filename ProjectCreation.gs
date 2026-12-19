function createNewProject(projectName) {
  var name = required_(projectName, 'ชื่อโปรเจกต์').trim();
  if (name.length > 100) throw new Error('ชื่อโปรเจกต์ต้องไม่เกิน 100 ตัวอักษร');

  var response;
  try {
    response = UrlFetchApp.fetch(APP_CONFIG.SCRIPT_API_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify({ title: name }),
      muteHttpExceptions: true
    });
  } catch (ignored) {
    throw new Error('สร้างโปรเจกต์ไม่สำเร็จ กรุณาตรวจสิทธิ์ Apps Script API');
  }

  var status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    throw new Error('สร้างโปรเจกต์ไม่สำเร็จ กรุณาตรวจสิทธิ์ Apps Script API');
  }

  var project;
  try {
    project = JSON.parse(response.getContentText() || '{}');
  } catch (ignored) {
    throw new Error('บริการสร้างโปรเจกต์ส่งผลลัพธ์ที่อ่านไม่ได้');
  }

  var id = validateProjectId_(project.scriptId);
  bumpCacheBuster_();
  return {
    success: true,
    id: id,
    url: 'https://script.google.com/d/' + id + '/edit',
    message: 'สร้างโปรเจกต์สำเร็จ'
  };
}
