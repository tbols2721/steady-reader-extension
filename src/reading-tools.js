// Literal search keeps source UTF-16 offsets, including case-insensitive Unicode matches.
export function findMatches(text, query) {
  if (!query) return [];
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...text.matchAll(new RegExp(escaped, 'giu'))].map(match => ({start:match.index,end:match.index + match[0].length}));
}
export function nextMatch(matches, active, direction, anchor) {
  if (!matches.length) return -1;
  if (active >= 0 && active < matches.length) return (active + direction + matches.length) % matches.length;
  if (direction > 0) { const index = matches.findIndex(match => match.start >= anchor); return index < 0 ? 0 : index; }
  const index = matches.findLastIndex(match => match.start <= anchor);
  return index < 0 ? matches.length - 1 : index;
}
export function createJumpHistory(limit = 50) {
  const previous = [], following = [];
  return {
    record(from, to) { if (from === to) return; previous.push(from); if (previous.length > limit) previous.shift(); following.length = 0; },
    back(current) { if (!previous.length) return null; following.push(current); return previous.pop(); },
    forward(current) { if (!following.length) return null; previous.push(current); return following.pop(); },
    get canBack() { return previous.length > 0; },
    get canForward() { return following.length > 0; },
  };
}
export function selectionArticle(text, title, url) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('No text is selected. Select text on the source webpage, then use Read selected text or Alt+Shift+S.');
  const escaped = text.replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  return {title:`Selected text — ${title || 'Untitled page'}`,content:`<div>${escaped}</div>`,url,mode:'selection'};
}
