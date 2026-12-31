// Runs in the isolated extension world. Readability only mutates this clone.
(() => {
  try {
    if (document.contentType !== 'text/html' && document.contentType !== 'application/xhtml+xml') {
      return { ok:false, error:'This document is not an HTML article. PDF and EPUB reading are outside the current scope.' };
    }
    const clone = document.cloneNode(true);
    // Resolve relative URLs before Readability serializes the clone.
    for (const element of clone.querySelectorAll('a[href],img[src]')) {
      const attribute = element.tagName === 'A' ? 'href' : 'src';
      try { element.setAttribute(attribute, new URL(element.getAttribute(attribute), document.baseURI).href); }
      catch { element.removeAttribute(attribute); }
    }
    const article = new Readability(clone, { charThreshold:80, maxElemsToParse:100000 }).parse();
    if (!article?.textContent?.trim()) return { ok:false, error:'No readable article text was found. Open the full article, wait for it to load, then try again. Login screens, image-only pages, and interactive applications may not contain an extractable article.' };
    return { ok:true, article:{ title:article.title || document.title, byline:article.byline || '', content:article.content, url:location.href, lang:article.lang || document.documentElement.lang || '', dir:article.dir || '' } };
  } catch (error) { return { ok:false, error:`Article extraction failed: ${error.message}. Try a text-heavy HTML article or documentation page.` }; }
})();
