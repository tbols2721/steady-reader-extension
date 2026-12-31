const allowedTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'section', 'article', 'span', 'br', 'hr', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'a', 'strong', 'b', 'em', 'i', 's', 'del', 'u', 'sub', 'sup', 'blockquote', 'pre', 'code', 'kbd', 'samp', 'figure', 'figcaption', 'img', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th'];
export function safeURL(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
// Flattened elements keep their anchor names so internal links (for example, table footnotes) still resolve.
function keepSourceId(from, to) { if (from.dataset.sourceId) to.dataset.sourceId = from.dataset.sourceId; }
export function prepareContent(article) {
  const fragment = DOMPurify.sanitize(article.content || '', {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'start', 'value', 'reversed', 'colspan', 'rowspan', 'lang', 'dir', 'id', 'name'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM_FRAGMENT: true,
    // SANITIZE_DOM would drop anchors such as id="title" or name="submit" that collide with
    // document or form properties. Clobbering is impossible here: the fragment is still in
    // DOMPurify's inert document, the loop below moves every id/name into inert data attributes
    // before anything reaches the live page, and form, input, iframe, object and embed are not allowed.
    SANITIZE_DOM: false,
  });
  // Retain anchor names as inert data, never as live IDs or named DOM properties.
  for (const element of fragment.querySelectorAll('[id],[name]')) {
    if (element.hasAttribute('id')) element.dataset.sourceId = element.getAttribute('id');
    if (element.tagName === 'A' && element.hasAttribute('name')) element.dataset.sourceName = element.getAttribute('name');
    element.removeAttribute('id'); element.removeAttribute('name');
  }
  // Never fetch publisher images in the reader. This also fixes layout before pagination.
  // Replace images while the sanitizer's fragment is still in its inert document.
  // Adopting even a disconnected <img src> into the live document can start a request.
  for (const image of fragment.querySelectorAll('img')) {
    const url = safeURL(image.getAttribute('src'), article.url);
    image.removeAttribute('src');
    const replacement = document.createElement('p');
    keepSourceId(image, replacement);
    replacement.className = 'media-note';
    replacement.append(`Image: ${image.alt || 'No description provided.'} `);
    if (url) {
      const link = document.createElement('a');
      link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.textContent = 'Open original image'; replacement.append(link);
    }
    image.replaceWith(replacement);
  }
  const root = document.createElement('div');
  root.append(fragment);
  if (article.mode === 'selection' && root.firstElementChild) root.firstElementChild.classList.add('selection-text');
  for (const link of root.querySelectorAll('a')) {
    const href = safeURL(link.getAttribute('href'), article.url);
    if (href) { link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    else link.removeAttribute('href');
  }
  // Tables become labeled rows. Text, code, and links stay in DOM order; no horizontal scroll.
  for (const table of [...root.querySelectorAll('table')].reverse()) {
    const replacement = document.createElement('section');
    keepSourceId(table, replacement);
    replacement.className = 'table-rows';
    const caption = table.querySelector(':scope > caption');
    if (caption) { const p = document.createElement('p'); keepSourceId(caption, p); p.append(...caption.childNodes); replacement.append(p); }
    const rows = [...table.rows];
    const headings = rows[0] && [...rows[0].cells].every(cell => cell.tagName === 'TH')
      ? [...rows[0].cells].map(cell => cell.textContent.trim()) : [];
    rows.forEach((row, rowIndex) => {
      const group = document.createElement('div'); group.className = 'table-row'; keepSourceId(row, group);
      [...row.cells].forEach((cell, colIndex) => {
        const field = document.createElement('div'); keepSourceId(cell, field);
        const label = document.createElement('strong');
        const span = Number(cell.colSpan) > 1 || Number(cell.rowSpan) > 1;
        label.textContent = `${rowIndex === 0 && headings.length ? 'Column ' + (colIndex + 1) : headings[colIndex] || 'Column ' + (colIndex + 1)}${span ? ` (spans ${cell.colSpan} columns, ${cell.rowSpan} rows)` : ''}: `;
        field.append(label, ...cell.childNodes); group.append(field);
      });
      replacement.append(group);
    });
    table.replaceWith(replacement);
  }
  if (!root.textContent.trim()) throw new Error('No readable article text was found. Try opening the full article on its original website.');
  const heading = document.createElement('h1'); heading.textContent = article.title || 'Untitled article';
  root.prepend(heading);
  if (article.byline) { const author = document.createElement('p'); author.className = 'byline'; author.textContent = article.byline; heading.after(author); }
  // Explicit list ordinals preserve numbering on pages that begin in the middle of a list.
  for (const ol of root.querySelectorAll('ol')) {
    const items = [...ol.children].filter(el => el.tagName === 'LI');
    const step = ol.hasAttribute('reversed') ? -1 : 1;
    let number = ol.hasAttribute('start') ? Number(ol.getAttribute('start')) : step < 0 ? items.length : 1;
    for (const li of items) { if (li.hasAttribute('value')) number = Number(li.getAttribute('value')); li.value = number; number += step; }
  }
  return root;
}
