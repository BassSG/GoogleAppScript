function required_(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') {
    throw new Error('กรุณาระบุ' + label);
  }
  return String(value).trim();
}

function validateProjectId_(value) {
  var projectId = required_(value, 'รหัสโปรเจกต์');
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(projectId)) {
    throw new Error('รหัสโปรเจกต์ไม่ถูกต้อง');
  }
  return projectId;
}

function normalizeListOptions_(input) {
  var source = input && typeof input === 'object' ? input : {};
  var pageSize = Number(source.pageSize);
  if (!isFinite(pageSize) || pageSize < 1) pageSize = APP_CONFIG.PAGE_SIZE_DEFAULT;
  pageSize = Math.min(Math.floor(pageSize), APP_CONFIG.PAGE_SIZE_MAX);

  var sortInput = String(source.sort || 'modifiedTime desc').trim().toLowerCase();
  var sortMap = {
    'modifiedtime desc': 'modifiedTime desc',
    'modifieddate desc': 'modifiedTime desc',
    'modifiedtime': 'modifiedTime',
    'modifiedtime asc': 'modifiedTime',
    'name': 'name',
    'name asc': 'name',
    'name desc': 'name desc'
  };
  var sort = sortMap[sortInput];
  if (!sort) throw new Error('รูปแบบการเรียงลำดับไม่ถูกต้อง');

  var pageToken = source.pageToken == null ? '' : String(source.pageToken);
  if (pageToken.length > 2048) throw new Error('โทเคนแบ่งหน้ามีขนาดใหญ่เกินไป');

  var search = source.search == null ? '' : String(source.search).trim();
  if (search.length > 100 || /[\u0000-\u001f\u007f]/.test(search)) {
    throw new Error('คำค้นหาต้องไม่เกิน 100 ตัวอักษรและไม่มีอักขระควบคุม');
  }

  return {
    pageToken: pageToken,
    pageSize: pageSize,
    includeSharedDrives: source.includeSharedDrives === true || String(source.includeSharedDrives).toLowerCase() === 'true',
    starredOnly: source.starredOnly === true || String(source.starredOnly).toLowerCase() === 'true',
    sort: sort,
    search: search
  };
}

function escapeDriveQueryValue_(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
