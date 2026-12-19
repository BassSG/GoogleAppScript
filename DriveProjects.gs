function getCacheBuster_() {
  var properties = PropertiesService.getScriptProperties();
  var value = properties.getProperty(APP_CONFIG.BUSTER_KEY);
  if (!value) {
    value = String(Date.now());
    properties.setProperty(APP_CONFIG.BUSTER_KEY, value);
  }
  return value;
}

function bumpCacheBuster_() {
  PropertiesService.getScriptProperties().setProperty(APP_CONFIG.BUSTER_KEY, String(Date.now()));
}

function makeCacheKey_(name, payload) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(payload || {})
  );
  var digest = bytes.map(function (byte) {
    return ('0' + (byte & 255).toString(16)).slice(-2);
  }).join('');
  return APP_CONFIG.CACHE_PREFIX + name + '|' + getCacheBuster_() + '|' + digest;
}

function mapDriveFileToDTO_(file) {
  var id = validateProjectId_(file && file.id);
  var modified = file.modifiedTime || file.modifiedDate || '';
  var created = file.createdTime || file.createdDate || '';
  var owner = file.owners && file.owners[0] ? (file.owners[0].displayName || '') : '';
  var modifiedTime = modified ? new Date(modified).getTime() : 0;
  var createdTime = created ? new Date(created).getTime() : null;

  return {
    id: id,
    name: String(file.name || file.title || ''),
    url: 'https://script.google.com/d/' + id + '/edit',
    modifiedTime: isFinite(modifiedTime) ? modifiedTime : 0,
    createdTime: createdTime !== null && isFinite(createdTime) ? createdTime : null,
    starred: !!(file.starred || (file.labels && file.labels.starred)),
    owner: String(owner),
    size: Number(file.size || file.fileSize || 0) || 0
  };
}

function listProjects(options) {
  var normalized = normalizeListOptions_(options);
  var cache = CacheService.getUserCache();
  var cacheKey = makeCacheKey_('listProjects', normalized);
  var cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (ignored) {}
  }

  var result;
  var hasDriveApi = typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.list === 'function';
  if (hasDriveApi) {
    result = listProjectsWithDriveApi_(normalized);
  } else {
    result = listProjectsWithDriveApp_(normalized);
  }

  cache.put(cacheKey, JSON.stringify(result), APP_CONFIG.CACHE_TTL_SECONDS);
  return result;
}

function listProjectsWithDriveApi_(options) {
  var queryParts = ["mimeType = '" + APP_CONFIG.MIME_GAS + "'", 'trashed = false'];
  if (options.starredOnly) queryParts.push('starred = true');
  if (options.search) queryParts.push("name contains '" + escapeDriveQueryValue_(options.search) + "'");

  var parameters = {
    q: queryParts.join(' and '),
    pageSize: options.pageSize,
    orderBy: options.sort,
    fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,createdTime,starred,owners(displayName),size)',
    supportsAllDrives: true
  };
  if (options.pageToken) parameters.pageToken = options.pageToken;
  if (options.includeSharedDrives) {
    parameters.corpora = 'allDrives';
    parameters.includeItemsFromAllDrives = true;
  }

  try {
    var response = Drive.Files.list(parameters) || {};
    return {
      files: (response.files || []).map(mapDriveFileToDTO_),
      nextPageToken: response.nextPageToken || ''
    };
  } catch (ignored) {
    throw new Error('ดึงรายการโปรเจกต์ไม่สำเร็จ กรุณาตรวจสิทธิ์ Drive API และลองใหม่');
  }
}

function listProjectsWithDriveApp_(options) {
  if (options.includeSharedDrives) {
    throw new Error('การค้นหา Shared Drives ต้องเปิด Drive API v3 ในการตั้งค่าโปรเจกต์');
  }

  var token = options.pageToken;
  var start = token ? Number(token) : 0;
  if (!isFinite(start) || start < 0 || Math.floor(start) !== start || start > 1000000) {
    throw new Error('โทเคนแบ่งหน้าไม่ถูกต้อง');
  }

  try {
    var iterator = DriveApp.getFilesByType(APP_CONFIG.MIME_GAS);
    var files = [];
    while (iterator.hasNext()) {
      var file = iterator.next();
      var dto = mapDriveFileToDTO_({
        id: file.getId(),
        name: file.getName(),
        modifiedTime: file.getLastUpdated(),
        starred: file.isStarred(),
        owners: [{ displayName: file.getOwner() ? file.getOwner().getName() : '' }]
      });
      if (options.starredOnly && !dto.starred) continue;
      if (options.search && dto.name.toLowerCase().indexOf(options.search.toLowerCase()) === -1) continue;
      files.push(dto);
    }

    files.sort(function (left, right) {
      if (options.sort.indexOf('name') === 0) {
        var nameOrder = left.name.localeCompare(right.name);
        return options.sort.indexOf('desc') !== -1 ? -nameOrder : nameOrder;
      }
      var timeOrder = left.modifiedTime - right.modifiedTime;
      return options.sort.indexOf('desc') !== -1 ? -timeOrder : timeOrder;
    });

    var end = Math.min(start + options.pageSize, files.length);
    return {
      files: files.slice(start, end),
      nextPageToken: end < files.length ? String(end) : ''
    };
  } catch (ignored) {
    throw new Error('ดึงรายการโปรเจกต์ไม่สำเร็จ กรุณาตรวจสิทธิ์ Drive และลองใหม่');
  }
}

function getProjectDetail(projectId) {
  var id = validateProjectId_(projectId);
  var file;
  if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.get === 'function') {
    try {
      file = Drive.Files.get(id, {
        fields: 'id,name,mimeType,modifiedTime,createdTime,starred,owners(displayName),size'
      });
    } catch (ignored) {
      throw new Error('เปิดรายละเอียดโปรเจกต์ไม่สำเร็จ กรุณาตรวจสิทธิ์ Drive');
    }
    if (!file || file.mimeType !== APP_CONFIG.MIME_GAS) throw new Error('ไม่พบ Apps Script โปรเจกต์นี้');
    return mapDriveFileToDTO_(file);
  }

  try {
    file = DriveApp.getFileById(id);
    if (file.getMimeType() !== APP_CONFIG.MIME_GAS) throw new Error('not-script');
    return mapDriveFileToDTO_({
      id: file.getId(),
      name: file.getName(),
      modifiedTime: file.getLastUpdated(),
      starred: file.isStarred(),
      owners: [{ displayName: file.getOwner() ? file.getOwner().getName() : '' }],
      size: file.getSize()
    });
  } catch (ignored) {
    throw new Error('ไม่พบ Apps Script โปรเจกต์นี้ หรือไม่มีสิทธิ์เข้าถึง');
  }
}

function toggleStar(projectId) {
  var id = validateProjectId_(projectId);
  var file;
  try {
    file = DriveApp.getFileById(id);
    if (file.getMimeType() !== APP_CONFIG.MIME_GAS) throw new Error('not-script');
    var starred = !file.isStarred();
    file.setStarred(starred);
    bumpCacheBuster_();
    return { success: true, starred: starred, message: starred ? 'ติดดาวโปรเจกต์แล้ว' : 'นำดาวออกแล้ว' };
  } catch (ignored) {
    throw new Error('เปลี่ยนสถานะดาวไม่สำเร็จ กรุณาตรวจสิทธิ์ Drive');
  }
}

function trashProject(projectId) {
  var id = validateProjectId_(projectId);
  try {
    var file = DriveApp.getFileById(id);
    if (file.getMimeType() !== APP_CONFIG.MIME_GAS) throw new Error('not-script');
    file.setTrashed(true);
    bumpCacheBuster_();
    return { success: true, message: 'ย้ายโปรเจกต์ไปถังขยะแล้ว' };
  } catch (ignored) {
    throw new Error('ย้ายโปรเจกต์ไปถังขยะไม่สำเร็จ กรุณาตรวจสิทธิ์ Drive');
  }
}
