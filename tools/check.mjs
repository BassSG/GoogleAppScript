import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = (await readdir(root)).filter((name) => name.endsWith('.gs')).sort();
if (names.length === 0) throw new Error('No Apps Script source files found.');

for (const name of names) {
  const source = await readFile(path.join(root, name), 'utf8');
  new vm.Script(source, { filename: name });
}

const html = await readFile(path.join(root, 'index.html'), 'utf8');
const inlineScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
if (inlineScripts.length === 0) throw new Error('No inline application script found.');
for (const [index, match] of inlineScripts.entries()) {
  new vm.Script(match[1], { filename: `index.html inline script ${index + 1}` });
}

const manifest = JSON.parse(await readFile(path.join(root, 'appsscript.json'), 'utf8'));
JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
if (manifest.webapp?.access !== 'MYSELF') throw new Error('Expected a private Apps Script web app manifest.');
if (!manifest.oauthScopes?.includes('https://www.googleapis.com/auth/drive')) {
  throw new Error('Full Drive scope is required for star and trash actions.');
}
if (!manifest.oauthScopes?.includes('https://www.googleapis.com/auth/script.projects')) {
  throw new Error('Apps Script projects scope is required for project creation.');
}
if (/\b(?:innerHTML|outerHTML|document\.write|eval\s*\()/.test(html)) {
  throw new Error('Unsafe HTML insertion pattern found in the UI source.');
}
if (/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\bhref\s*=\s*["']https?:/i.test(html)) {
  throw new Error('The local preview must not load external scripts or styles.');
}

console.log(`Syntax OK: ${names.join(', ')}, index.html inline script, appsscript.json, package.json`);
console.log('Static UI checks OK: no dynamic HTML insertion or external script/style dependency.');
