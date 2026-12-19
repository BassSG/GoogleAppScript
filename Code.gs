function doGet(e) {
  var parameters = e && e.parameter ? e.parameter : {};
  if (parameters.api) {
    var action = String(parameters.api);
    if (action !== 'list' && action !== 'detail') {
      return json_({ success: false, error: 'คำสั่งที่เปลี่ยนข้อมูลต้องส่งผ่าน POST' });
    }
    return handleApi_(e, 'GET');
  }

  var template = HtmlService.createTemplateFromFile('index');
  template.csrfToken = createCsrfToken_();
  return template.evaluate()
    .setTitle('GAS Project Desk')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  return handleApi_(e, 'POST');
}

function handleApi_(e, method) {
  var parameters = e && e.parameter ? Object.assign({}, e.parameter) : {};
  if (method === 'POST' && e && e.postData && e.postData.contents) {
    try {
      var body = JSON.parse(e.postData.contents);
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        parameters = Object.assign(parameters, body);
      }
    } catch (ignored) {
      return json_({ success: false, error: 'เนื้อหาคำขอต้องเป็น JSON ที่ถูกต้อง' });
    }
  }

  try {
    if (method === 'POST') consumeCsrfToken_(parameters.csrfToken);
    var action = String(parameters.api || '');
    var result;
    switch (action) {
      case 'list': {
        var options = parameters.options || {};
        if (typeof options === 'string') options = JSON.parse(options);
        result = listProjects(options);
        break;
      }
      case 'detail':
        result = getProjectDetail(parameters.id);
        break;
      case 'star':
        requirePost_(method);
        result = toggleStar(parameters.id);
        break;
      case 'trash':
        requirePost_(method);
        result = trashProject(parameters.id);
        break;
      case 'create':
        requirePost_(method);
        result = createNewProject(parameters.name);
        break;
      default:
        return json_({ success: false, error: 'ไม่รู้จักคำสั่งนี้' });
    }
    return json_(result);
  } catch (error) {
    return json_({ success: false, error: error && error.message ? String(error.message) : 'คำขอไม่สำเร็จ' });
  }
}

function createCsrfToken_() {
  var token = Utilities.getUuid();
  CacheService.getUserCache().put('GAS_PM_CSRF_' + token, '1', 300);
  return token;
}

function consumeCsrfToken_(value) {
  var token = String(value || '');
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw new Error('โทเคนความปลอดภัยไม่ถูกต้องหรือหมดอายุ');
  var cache = CacheService.getUserCache();
  var key = 'GAS_PM_CSRF_' + token;
  if (cache.get(key) !== '1') throw new Error('โทเคนความปลอดภัยไม่ถูกต้องหรือหมดอายุ');
  cache.remove(key);
}

function requirePost_(method) {
  if (method !== 'POST') throw new Error('คำสั่งที่เปลี่ยนข้อมูลต้องส่งผ่าน POST');
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
