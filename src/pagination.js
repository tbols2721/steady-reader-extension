// Each output page contains a disjoint, exhaustive text interval [start, end).
// Range cloning preserves inline semantics and the source ancestor structure.
export function indexContent(root) {
  let offset = 0;
  const nodes = [];
  function walk(node) {
    const start = offset;
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push({ node, start, end: offset + node.length }); offset += node.length;
    } else {
      for (const child of node.childNodes) walk(child);
      if (node.nodeType === Node.ELEMENT_NODE) {
        node.dataset.start = start; node.dataset.end = offset;
      }
    }
  }
  walk(root);
  return { root, nodes: nodes.filter(item => item.end > item.start), text: root.textContent, length: offset };
}
function position(index, offset, end) {
  const nodes = index.nodes;
  let lo = 0, hi = nodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (nodes[mid].end < offset || (!end && nodes[mid].end === offset)) lo = mid + 1;
    else hi = mid;
  }
  return [nodes[lo].node, offset - nodes[lo].start];
}
export function sliceContent(index, start, end) {
  const range = document.createRange();
  range.setStart(...position(index, start, false));
  range.setEnd(...position(index, end, true));
  let fragment = range.cloneContents();
  let ancestor = range.commonAncestorContainer;
  if (ancestor.nodeType === Node.TEXT_NODE) ancestor = ancestor.parentNode;
  while (ancestor !== index.root) {
    const wrapper = ancestor.cloneNode(false); wrapper.append(fragment); fragment = wrapper;
    ancestor = ancestor.parentNode;
  }
  const page = document.createElement('div'); page.className = 'page';
  page.append(fragment);
  for (const el of page.querySelectorAll('[data-start]')) {
    if (Number(el.dataset.start) < start) el.classList.add('continued');
    delete el.dataset.start; delete el.dataset.end;
  }
  return page;
}
export function pageForAnchor(pages, anchor) {
  let lo = 0, hi = pages.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (pages[mid].end <= anchor) lo = mid + 1; else hi = mid; }
  return lo;
}
export async function paginate(root, measurer, { signal } = {}) {
  const index = indexContent(root);
  const width = measurer.clientWidth, height = measurer.clientHeight - 2;
  if (width < 100 || height < 90) throw new Error('This window is too small for a complete page. Increase the window height or width.');
  const pages = [];
  // Grapheme boundaries prevent splits inside surrogate pairs, combining marks, or emoji.
  const boundaries = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(index.text), part => part.index);
  boundaries.push(index.length);
  const headings = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(el => ({ start: Number(el.dataset.start), end: Number(el.dataset.end) }));
  const blockBreaks = [...new Set([...root.querySelectorAll('p,div,section,article,h1,h2,h3,h4,h5,h6,ul,ol,li,dl,dt,dd,blockquote,pre,figure,figcaption')].flatMap(el => [Number(el.dataset.start),Number(el.dataset.end)]))].sort((a,b)=>a-b);
  const graphemeBreaks = new Set(boundaries);
  function fits(start, end) {
    const page = sliceContent(index, start, end);
    measurer.replaceChildren(page);
    return page.getBoundingClientRect().height <= height && page.scrollWidth <= width;
  }
  let start = 0, cursor = 0;
  while (start < index.length) {
    signal?.throwIfAborted();
    // Exponential search avoids repeatedly laying out the entire remainder of a long article.
    let lo = cursor, stride = 512, hi = Math.min(boundaries.length - 1, cursor + stride);
    while (fits(start, boundaries[hi])) {
      lo = hi;
      if (hi === boundaries.length - 1) break;
      stride *= 2; hi = Math.min(boundaries.length - 1, cursor + stride);
    }
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (fits(start, boundaries[mid])) lo = mid; else hi = mid;
    }
    let end = boundaries[lo];
    if (end <= start) throw new Error('The selected font cannot fit in this window. Reduce the font size or increase the window size.');
    if (end < index.length) {
      // Prefer a complete word; a very long word may wrap and split at a grapheme boundary.
      const prefix = index.text.slice(start, end);
      const spaces = [...prefix.matchAll(/\s+/gu)];
      const wordEnd = spaces.at(-1);
      const blockEnd = blockBreaks.findLast(point => point > start && point <= end) || start;
      const wordBoundary = wordEnd && /\S/u.test(prefix.slice(0, wordEnd.index)) ? start + wordEnd.index + wordEnd[0].length : start;
      const candidate = Math.max(blockEnd, wordBoundary);
      // A URL or identifier may fill most of a page. Do not waste that page by retreating
      // all the way to the whitespace before the token. Block edges are word boundaries too.
      if (candidate > start && graphemeBreaks.has(candidate) && (candidate-start) / (end-start) > .7) end = candidate;
      // Keep a heading with roughly one line of following text when it fits on a fresh page.
      const heading = headings.find(h => h.start > start && h.start < end && end < h.end + 70);
      if (heading && /\S/u.test(index.text.slice(start, heading.start))) end = heading.start;
    }
    // A shorter prefix can lose an ancestor at a boundary; verify its final layout as well.
    while (!fits(start, end)) { end = boundaries[--lo]; if (end <= start) throw new Error('Unable to fit a complete line. Increase the window size.'); }
    const element = sliceContent(index, start, end);
    pages.push({ start, end, element });
    start = end;
    while (boundaries[cursor] < start) cursor++;
    if (pages.length % 6 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  measurer.replaceChildren();
  return { pages, text: index.text };
}
