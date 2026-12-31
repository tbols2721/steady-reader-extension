# Verification record

Verified on November 12, 2026, on Linux with installed Google Chrome `157.0.8103.50`, Node.js `20.19.2`, and Playwright `1.65.0`. The Browser plugin was not available. Playwright controlled the installed Chrome instead. The extension used its production manifest, with no added host permissions or test hooks.

The tested flow was: open an HTML article, invoke the extension toolbar action, read a stationary page, navigate through prepared pages, change settings or window size, and resume at the same content position.

| Check | Result and evidence |
| --- | --- |
| Page identity | Reader URL used the loaded extension’s origin. Its document title identified the article. |
| Nonempty rendering | Short and long fixtures and two live articles produced readable text and page counts. |
| Runtime failure screen | No framework is used. Empty extraction, restricted Chrome pages, and expired sessions produced explicit error messages. |
| Console health | No ordinary reader errors. The hostile HTML fixture produced expected CSP blocks for inline event handlers; sanitized output contained no executable markup. |
| Visual inspection | Screenshots from visible Chrome were inspected for monospace typography, green-on-black colors, fixed controls, wrapped code, table rows, and image descriptions. |
| Interaction | Actual toolbar invocation granted `activeTab`; source HTML remained unchanged. Page keys, buttons, focused settings, links, and boundary behavior were exercised. |
| Continuity | Concatenated page text equaled the prepared article text exactly. All page intervals were adjacent, disjoint, and exhaustive. |
| Line geometry | Text rectangles stayed within the reading area. Checks included long paragraphs, lists, quotations, code, URLs, Unicode graphemes, and narrow windows. |
| Motion | Reading-area coordinates stayed fixed across navigation. Wheel input did not change the page or document scroll position. CSS contains no transitions, animations, or smooth scrolling. |
| Repagination | Window dimensions, font size, line spacing, and column width were changed. The saved text anchor remained within the displayed page. |
| Persistence | Settings and reading position survived reader reload. Reopening used the saved position. Closed reader tabs removed their session article copies. |
| Network | No remote requests originated from the reader during the integration run. Explicitly opened source and article links are separate browser tabs. |

The local test fixtures include a short article; a long article; headings near boundaries; a paragraph longer than one page; nested and reversed lists; links; emphasis; quotations; long code blocks; large tables; oversized images; and combining characters and emoji. Tests compare page content as well as visible geometry. The prototype was verified before extension integration.

The visible Chrome run also extracted the official [Chrome activeTab documentation](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and Paul Graham’s [What I Worked On](https://www.paulgraham.com/worked.html). The reader produced approximately 3,215 and 74,722 prepared characters, respectively. Three source passages spread through each article were retained. Page counts depend on window dimensions and font settings.

For the local long article at 1280 × 900, 30 prepared keyboard turns gave a 0.3 ms 95th percentile and 0.5 ms maximum for synchronous DOM replacement plus forced style/layout. The maximum time to the next animation-frame callback was 16.6 ms. Initial pagination took about 73 ms in that run. These are observed samples on this machine, not performance guarantees.

The reader records `performance.now()` at the start of page replacement. It forces layout with `getBoundingClientRect()` after insertion and footer updates. A subsequent `requestAnimationFrame` callback records a scheduling proxy. This does not measure OS input delivery, paint completion, compositor presentation, monitor scanout, or input-to-photon latency. Inspect `steadyReader.state.metrics` in the reader’s DevTools to repeat the measurements. The target is below 50 ms after preparation; actual display latency was not measured.

Commands used: `npm test`, `npm run test:extension`, and `HEADED=1 LIVE=1 npm run test:extension`. Local screenshots were saved under `/tmp/steady-reader-*.png`; they are not extension assets.

The packaged directory was also loaded and tested with `HEADED=1 EXTENSION_PATH=dist/steady-reader npm run test:extension`. This run passed the toolbar, navigation, content, settings, saved-position reopening, sanitization, and failure checks. Its 30 prepared turns had a 0.4 ms 95th percentile and a 0.5 ms maximum for DOM replacement plus forced layout. ZIP integrity and JavaScript syntax checks passed. `npm audit --omit=dev` reported no known dependency vulnerabilities at verification time.

No physical trackpad or assistive-technology session was available. Wheel events and keyboard focus were tested in Chrome, but hardware trackpad behavior and screen-reader usability still need user testing. Chrome 120 and other Chrome versions were not run. Loading into the user’s existing Chrome profile was not performed. All browser runs used isolated profiles.

## Vim navigation update, version 1.1.0

The new bindings were checked with `npm test` and `HEADED=1 npm run test:extension` in the same Linux Chrome environment. All four local tests and the extension integration checks passed. The tested flow was: open an article, focus the reading area, navigate with `j`, `l`, `k`, `h`, `gg`, and `G`, then move focus to settings or a link and confirm that reader navigation stops.

Unit checks cover the one-second `gg` interval, cancellation, and first-page and last-page boundaries. Browser checks cover separate key presses, held keys, unrelated keys, focus changes, Ctrl/Alt/Meta modifiers, input composition, settings, and focused article links. Reading-area dimensions and document scroll position stayed fixed. The Settings help text was visually inspected in visible Chrome; a screenshot is available at `/tmp/steady-reader-vim-settings.png`.

The integration test also exposed a redundant startup layout rebuild that could discard early key presses. The resize observer now schedules pagination only when the measured dimensions differ from the reading area. Existing continuity, geometry, resize, settings, restoration, extraction failure, console, and network checks passed with this change. Live publisher extraction was not repeated for this keyboard update.

## Reading tools update, version 1.2.0

The updated flow includes whole-article search, cross-page matches, heading navigation, internal section links, local bookmarks, jump history, a keyboard reference, and selected-text reading. `npm test` passed eight tests. The extension harness passed in visible Chrome with the production manifest and no additional host permissions. Search highlights left the prepared text and reading-area geometry unchanged. Existing pagination, settings, resizing, restoration, failure, console, and remote-request checks also passed.

Focused browser checks covered immediate Enter after replacing a search query, forward and reverse match navigation, no-match behavior, clearing highlights, text offsets across page boundaries, returning to the origin of a jump, contents links, internal article anchors, named bookmark persistence across reloads, bookmark deletion, and text-position preservation after font changes. Help, contents, bookmark, and highlighted-page screenshots were inspected. Search uses the [CSS Custom Highlight API](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/highlight-text-ranges) so highlighting does not insert markup into the article.

`npm run test:selection` verified the real `Alt+Shift+S` extension command through native X11 input in an isolated Chrome process. The command received temporary access on a fresh source page, preserved source HTML, retained selected text and line breaks, treated markup characters literally, and displayed a useful empty-selection error. The selection context-menu item is registered with Chrome's `contextMenus` API; its native mouse activation was not exercised. The extra `contextMenus` permission is limited to providing this entry point. No persistent website permission was added.

This update did not repeat physical trackpad or screen-reader checks. The live publisher extraction results above are from the initial implementation. All new tool checks used original local article fixtures. Linux Chrome `157.0.8103.50` remains the verified browser version.

The ready-to-load package was checked with `HEADED=1 EXTENSION_PATH=dist/steady-reader npm run test:extension` and `EXTENSION_PATH=dist/steady-reader npm run test:selection`. Both passed. A pending startup resize timer found during package testing is now canceled when pagination begins, so it cannot invalidate pages that have just been prepared. Prepared page turns in the package run measured a 0.5 ms 95th percentile and a 0.6 ms maximum for DOM replacement plus forced layout; the next-frame scheduling proxy reached 15 ms. These remain rendering measurements, not actual display latency.

## Review fixes

Five code-review findings were fixed: context-menu selections lost line breaks, anchors such as `id="title"` were removed by DOMPurify's `SANITIZE_DOM`, anchors on table captions, rows, and cells were dropped when tables were flattened, bookmark records were never pruned while every page turn scanned local storage, and a failed optional storage read blocked the whole article.

`npm test` passed 12 tests, including new `staleKeys` pruning cases and a `prepareContent` check for colliding and table anchors. `npm run test:extension` passed in headless Chrome `157.0.8103.78`, including a new case where settings, position, and bookmark reads reject. Against the previous code, the anchor check and the storage-failure case both failed. The harness now waits for the extension service worker before invoking the toolbar action. Before this, the first invocation intermittently opened no reader tab. One timeout of this kind still occurred in seven runs after the change.

`npm run test:selection` was not rerun, because it drives native X11 input on the active display. The context-menu path reads the selection in the clicked frame with `chrome.scripting` and falls back to `info.selectionText`. After the fix was merged, the user confirmed by hand in Chrome that choosing **Read selected text in Steady Reader** from the context menu opens the selection in the reader.


The `Alt+Shift+S` command used to look up the active tab in the last focused window. Without a prior toolbar invocation, that lookup could return a tab with no URL access, which produced "Chrome cannot extract this page". The command now uses the tab Chrome passes to `commands.onCommand`. After reloading the extension, the user confirmed by hand that `Alt+Shift+S` works on a freshly loaded article without pressing `Alt+Shift+R` first. `npm test` and `npm run test:extension` passed. Chrome also hides the URL of restricted pages such as `chrome://settings` when activeTab is granted, so a missing URL keeps the original message and adds a hint to retry.
