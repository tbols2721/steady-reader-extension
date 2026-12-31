import { selectionArticle } from './src/reading-tools.js';

// Runs in the page. Unlike contextMenus' info.selectionText, this keeps line breaks.
function pageSelection() {
  const field = document.activeElement;
  const textInput = field?.tagName === 'INPUT' && ['text','search','url','tel'].includes(field.type);
  if ((field?.tagName === 'TEXTAREA' || textInput) && typeof field.selectionStart === 'number' && field.selectionEnd > field.selectionStart) {
    return field.value.slice(field.selectionStart, field.selectionEnd);
  }
  return window.getSelection()?.toString() || '';
}
async function selectedText(tabId, frameId = 0, fallback) {
  try {
    const [injection] = await chrome.scripting.executeScript({ target:{tabId,frameIds:[frameId]}, func:pageSelection });
    if (injection?.result?.trim()) return injection.result;
  } catch (error) {
    // Cross-origin frames may be outside activeTab access; the menu's flattened text is still usable.
    if (fallback === undefined) throw error;
  }
  return fallback ?? '';
}
async function openReader(tab, selection = false, { frameId, fallbackText } = {}) {
  const id = crypto.randomUUID();
  const key = `article:${id}`;
  let record = { url:tab.url || '', title:tab.title || 'Article', created:Date.now() };
  try {
    if (!tab.id || !/^https?:\/\//i.test(tab.url || '')) {
      // Chrome hides the URL of restricted pages and of tabs without activeTab access alike.
      const retry = tab.url ? '' : ' If this is a normal article, click inside the page and try again.';
      throw new Error(`Chrome cannot extract this page. Open an HTML article on an http or https website. Browser settings, the Chrome Web Store, local files, PDF files, and other extension pages are not supported.${retry}`);
    }
    if (selection) {
      const text = await selectedText(tab.id, frameId, fallbackText);
      record = {...record,...selectionArticle(text,tab.title,tab.url)};
    } else {
      await chrome.scripting.executeScript({ target:{tabId:tab.id}, files:['vendor/Readability.js'] });
      const results = await chrome.scripting.executeScript({ target:{tabId:tab.id}, files:['src/extract.js'] });
      const result = results[0]?.result;
      if (!result?.ok) throw new Error(result?.error || 'No readable article was found on this page. Open the full article and try again.');
      record = { ...record, ...result.article };
    }
    await chrome.storage.session.set({ [key]:record });
  } catch (error) {
    record.error = /quota/i.test(error.message)
      ? 'Local article session storage is full. Close other Steady Reader tabs and try again. A very large document may exceed Chrome’s session storage limit.'
      : /cannot access|cannot be scripted|extensions gallery/i.test(error.message)
      ? 'Chrome restricts access to this page. Try a normal article page outside browser settings and the Chrome Web Store.'
      : error.message;
    delete record.content;
    try { await chrome.storage.session.set({ [key]:record }); }
    catch {
      // Session quota failures still produce a useful reader tab.
      await chrome.tabs.create({ url:chrome.runtime.getURL('reader.html?error=storage'), openerTabId:tab.id });
      return;
    }
  }
  try {
    const reader = await chrome.tabs.create({ url:chrome.runtime.getURL(`reader.html?id=${id}`), openerTabId:tab.id });
    await chrome.storage.session.set({ [`reader:${reader.id}`]:key });
  } catch (error) {
    await chrome.storage.session.remove(key);
    throw error;
  }
}
chrome.action.onClicked.addListener(tab => { openReader(tab).catch(error => console.error('Steady Reader could not open:', error)); });
chrome.runtime.onInstalled.addListener(()=>{
  chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'read-selection',title:'Read selected text in Steady Reader',contexts:['selection'],documentUrlPatterns:['http://*/*','https://*/*']}));
});
chrome.contextMenus.onClicked.addListener((info,tab)=>{
  if (info.menuItemId === 'read-selection' && tab) openReader(tab,true,{frameId:info.frameId,fallbackText:info.selectionText}).catch(error=>console.error('Steady Reader could not open selection:',error));
});
chrome.commands.onCommand.addListener(async (command, tab)=>{
  if (command !== 'read-selection') return;
  // Chrome passes the tab that received the shortcut and grants activeTab for it. A separate
  // "last focused window" query can return another window's tab, whose URL is then hidden.
  tab ??= (await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
  if (tab) await openReader(tab,true).catch(error=>console.error('Steady Reader could not open selection:',error));
});
chrome.tabs.onRemoved.addListener(async tabId => {
  const key = `reader:${tabId}`;
  const record = await chrome.storage.session.get(key);
  if (record[key]) await chrome.storage.session.remove([key, record[key]]);
});
