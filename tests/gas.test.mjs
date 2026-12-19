import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'unit-project-id-0001';
const scriptMime = 'application/vnd.google-apps.script';
const sourceNames = (await readdir(root)).filter((name) => name.endsWith('.gs')).sort();
const gasSources = [];
for (const name of sourceNames) gasSources.push({ name, source: await readFile(path.join(root, name), 'utf8') });

function createHarness(options = {}) {
  const files = new Map();
  const initial = options.files || [{
    id: projectId,
    name: 'Quarterly Report',
    mimeType: scriptMime,
    modifiedTime: '2026-12-01T08:00:00.000Z',
    createdTime: '2026-01-01T08:00:00.000Z',
    starred: false,
    owners: [{ displayName: 'Test Owner' }],
    size: '128'
  }];
  for (const file of initial) files.set(file.id, structuredClone(file));

  const cacheValues = new Map();
  const properties = new Map();
  const calls = { list: [], fetch: [], starred: [], trashed: [] };
  const listResponse = options.listResponse || { files: [...files.values()], nextPageToken: 'next-page' };
  const advancedDrive = options.withDriveApi === false ? undefined : {
    Files: {
      list(parameters) {
        calls.list.push(structuredClone(parameters));
        return structuredClone(listResponse);
      },
      get(id) {
        const file = files.get(id);
        if (!file) throw new Error('not found');
        return structuredClone(file);
      }
    }
  };

  const fakeFile = (id) => {
    const file = files.get(id);
    if (!file) throw new Error('not found');
    return {
      getId: () => file.id,
      getName: () => file.name,
      getMimeType: () => file.mimeType,
      getLastUpdated: () => new Date(file.modifiedTime),
      getSize: () => Number(file.size || 0),
      isStarred: () => !!file.starred,
      setStarred(value) { file.starred = value; calls.starred.push({ id, value }); },
      setTrashed(value) { file.trashed = value; calls.trashed.push({ id, value }); },
      getOwner: () => ({ getName: () => (file.owners?.[0]?.displayName || '') })
    };
  };

  const context = {
    APP_CONFIG: undefined,
    Drive: advancedDrive,
    DriveApp: {
      getFilesByType() {
        const all = [...files.values()].filter((file) => !file.trashed && file.mimeType === scriptMime);
        let index = 0;
        return { hasNext: () => index < all.length, next: () => fakeFile(all[index++].id) };
      },
      getFileById: fakeFile
    },
    CacheService: { getUserCache: () => ({
      get: (key) => cacheValues.get(key) || null,
      put: (key, value) => cacheValues.set(key, value),
      remove: (key) => cacheValues.delete(key)
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key) => properties.get(key) || null,
      setProperty: (key, value) => properties.set(key, value)
    }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeDigest: (_algorithm, value) => [...createHash('sha256').update(String(value)).digest()],
      getUuid: () => '123e4567-e89b-12d3-a456-426614174000'
    },
    UrlFetchApp: { fetch: (url, request) => {
      calls.fetch.push({ url, request: structuredClone(request) });
      const response = options.fetchResponse || { status: 200, body: JSON.stringify({ scriptId: 'created-project-id-0001' }) };
      return { getResponseCode: () => response.status, getContentText: () => response.body };
    } },
    ScriptApp: { getOAuthToken: () => 'mock-auth-value' },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (content) => ({ content, mimeType: '', setMimeType(type) { this.mimeType = type; return this; } })
    },
    HtmlService: {
      XFrameOptionsMode: {},
      createTemplateFromFile: () => ({ evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; } }) })
    },
    console
  };
  vm.createContext(context);
  for (const { name, source } of gasSources) vm.runInContext(source, context, { filename: name });
  return { context, files, calls, cacheValues, properties };
}

test('Drive API listing uses v3 fields, safe query escaping, bounded page size, and token pagination', async () => {
  const { context, calls } = await createHarness();
  const result = context.listProjects({
    pageSize: 1000,
    search: "O'Reilly",
    starredOnly: true,
    includeSharedDrives: true,
    sort: 'modifiedDate desc'
  });

  assert.equal(result.files.length, 1);
  assert.equal(result.nextPageToken, 'next-page');
  assert.equal(calls.list[0].pageSize, 100);
  assert.equal(calls.list[0].corpora, 'allDrives');
  assert.equal(calls.list[0].includeItemsFromAllDrives, true);
  assert.match(calls.list[0].q, /starred = true/);
  assert.match(calls.list[0].q, /name contains 'O\\'Reilly'/);
  assert.match(calls.list[0].fields, /files\(id,name,mimeType,modifiedTime/);
});

test('DriveApp fallback filters, sorts, paginates, and refuses unsupported Shared Drives', async () => {
  const files = [
    { id: 'unit-project-id-0001', name: 'Beta', mimeType: scriptMime, modifiedTime: '2026-12-01T00:00:00Z', starred: true },
    { id: 'unit-project-id-0002', name: 'Alpha', mimeType: scriptMime, modifiedTime: '2026-11-01T00:00:00Z', starred: false }
  ];
  const { context } = await createHarness({ withDriveApi: false, files });
  const page = context.listProjects({ pageSize: 1, sort: 'name', pageToken: '1' });
  assert.equal(page.files.length, 1);
  assert.equal(page.files[0].name, 'Beta');
  assert.equal(page.nextPageToken, '');
  assert.throws(() => context.listProjects({ includeSharedDrives: true }), /Drive API v3/);
});

test('project details reject malformed IDs and non Apps Script files', async () => {
  const { context } = await createHarness({
    listResponse: { files: [] },
    files: [{ id: projectId, name: 'Document', mimeType: 'application/vnd.google-apps.document' }]
  });
  assert.throws(() => context.getProjectDetail('bad id'), /รหัสโปรเจกต์ไม่ถูกต้อง/);
  assert.throws(() => context.getProjectDetail(projectId), /ไม่พบ Apps Script/);
});

test('star and trash actions only mutate validated Apps Script files', async () => {
  const { context, files, calls } = await createHarness();
  const star = context.toggleStar(projectId);
  assert.equal(star.success, true);
  assert.equal(files.get(projectId).starred, true);
  assert.deepEqual(calls.starred, [{ id: projectId, value: true }]);
  const trash = context.trashProject(projectId);
  assert.equal(trash.success, true);
  assert.equal(files.get(projectId).trashed, true);
  assert.deepEqual(calls.trashed, [{ id: projectId, value: true }]);
});

test('project creation validates the title and never returns the OAuth token', async () => {
  const { context, calls } = await createHarness();
  assert.throws(() => context.createNewProject('   '), /กรุณาระบุชื่อโปรเจกต์/);
  assert.throws(() => context.createNewProject('x'.repeat(101)), /ไม่เกิน 100/);
  const result = context.createNewProject('New Script');
  assert.equal(result.success, true);
  assert.equal(result.id, 'created-project-id-0001');
  assert.equal(calls.fetch.length, 1);
  assert.equal(calls.fetch[0].request.headers.Authorization, 'Bearer mock-auth-value');
  assert.equal(JSON.stringify(result).includes('mock-auth-value'), false);
});

test('GET API requests cannot perform mutations', async () => {
  const { context, files, calls } = await createHarness();
  const response = context.doGet({ parameter: { api: 'trash', id: projectId } });
  assert.equal(response.mimeType, 'application/json');
  assert.match(response.content, /POST/);
  assert.equal(files.get(projectId).trashed, undefined);
  assert.equal(calls.trashed.length, 0);
});

test('POST API requires a one-time CSRF token before changing Drive files', async () => {
  const { context, files, calls } = await createHarness();
  const denied = context.doPost({ parameter: { api: 'trash', id: projectId } });
  assert.match(denied.content, /โทเคนความปลอดภัย/);
  assert.equal(files.get(projectId).trashed, undefined);

  const token = context.createCsrfToken_();
  const accepted = context.doPost({ parameter: { api: 'trash', id: projectId, csrfToken: token } });
  assert.match(accepted.content, /ย้ายโปรเจกต์ไปถังขยะแล้ว/);
  assert.equal(files.get(projectId).trashed, true);

  const replay = context.doPost({ parameter: { api: 'trash', id: projectId, csrfToken: token } });
  assert.match(replay.content, /โทเคนความปลอดภัย/);
  assert.equal(calls.trashed.length, 1);
});

test('UI source uses text nodes, has no external assets, and identifies its local mock mode', async () => {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /\b(?:innerHTML|outerHTML|document\.write|eval\s*\()/);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=|<link\b[^>]*\bhref\s*=\s*["']https?:/i);
  assert.match(html, /โหมดตัวอย่าง/);
  assert.match(html, /google\.script\.run/);
});
