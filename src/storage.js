const extension = globalThis.location?.protocol === 'chrome-extension:';
export async function read(key) {
  if (extension) return (await chrome.storage.local.get(key))[key];
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
export async function write(key, value) {
  if (extension) await chrome.storage.local.set({ [key]:value });
  else localStorage.setItem(key, JSON.stringify(value));
}
export async function positionKey(url) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return `position:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('')}`;
}
export function restoreAnchor(saved, text) {
  if (!saved || !Number.isFinite(saved.offset) || typeof saved.after !== 'string' || typeof saved.before !== 'string') return 0;
  const sameAfter = text.slice(saved.offset, saved.offset + saved.after.length) === saved.after;
  const sameBefore = text.slice(Math.max(0, saved.offset - saved.before.length), saved.offset) === saved.before;
  if (sameAfter && sameBefore) return saved.offset;
  const context = saved.before + saved.after;
  const match = text.indexOf(context);
  // Repeated following text at the old offset can conceal a moved passage.
  // Prefer its full context only when that context identifies one occurrence.
  if (sameAfter && (match < 0 || text.indexOf(context, match + 1) >= 0)) return saved.offset;
  if (match >= 0) return match + saved.before.length;
  return Math.max(0, Math.min(text.length - 1, Math.floor((saved.ratio || 0) * text.length)));
}
export async function savePosition(key, offset, text) {
  await write(key, positionSnapshot(offset,text));
}
// Returns the local records to remove. Each article (one hash) owns a position record and
// optionally a bookmark list. Bookmarked articles keep both records for the most recent
// bookmarkedLimit articles; other articles keep their position for the most recent positionLimit.
// Article HTML is stored only in the session, so it is never pruned here.
export function staleKeys(entries, { keep, positionLimit = 100, bookmarkedLimit = 200 } = {}) {
  const articles = new Map(), stale = [];
  const timeOf = value => Number.isFinite(value?.updated) ? value.updated : 0;
  for (const [name, value] of entries) {
    const match = /^(position|bookmarks):(.+)$/.exec(name);
    if (!match) continue;
    const article = articles.get(match[2]) || { hash:match[2], keys:[], updated:0, bookmarked:false };
    article.keys.push(name);
    if (match[1] === 'position') article.updated = Math.max(article.updated, timeOf(value));
    else if (Array.isArray(value) && value.length) {
      article.bookmarked = true;
      for (const bookmark of value) article.updated = Math.max(article.updated, timeOf(bookmark?.position));
    } else stale.push(name); // An empty list is left behind after removing the last bookmark.
    articles.set(match[2], article);
  }
  const keepHash = keep?.replace(/^(position|bookmarks):/, '');
  const newest = (a, b) => b.updated - a.updated;
  const candidates = [...articles.values()].filter(article => article.hash !== keepHash);
  for (const article of candidates.filter(article => article.bookmarked).sort(newest).slice(bookmarkedLimit)) stale.push(...article.keys);
  for (const article of candidates.filter(article => !article.bookmarked).sort(newest).slice(positionLimit)) stale.push(...article.keys.filter(name => name.startsWith('position:')));
  return [...new Set(stale)].filter(name => !keepHash || !name.endsWith(`:${keepHash}`));
}
// Runs once per reader session, so page turns write a single record without scanning storage.
export async function pruneStorage(keep) {
  if (!extension) return;
  const stale = staleKeys(Object.entries(await chrome.storage.local.get(null)), { keep });
  if (stale.length) await chrome.storage.local.remove(stale);
}
export function positionSnapshot(offset,text) {
  return {offset,before:text.slice(Math.max(0,offset-40),offset),after:text.slice(offset,offset+100),ratio:offset/text.length,updated:Date.now()};
}
