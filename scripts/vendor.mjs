import { copyFile, mkdir } from 'node:fs/promises';
await mkdir('vendor', { recursive: true });
for (const [source, target] of [
  ['@mozilla/readability/Readability.js', 'Readability.js'],
  ['@mozilla/readability/LICENSE.md', 'Readability-LICENSE.md'],
  ['dompurify/dist/purify.min.js', 'purify.min.js'],
  ['dompurify/LICENSE', 'DOMPurify-LICENSE'],
]) await copyFile(`node_modules/${source}`, `vendor/${target}`);
