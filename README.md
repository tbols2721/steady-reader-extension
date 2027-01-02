# Steady Reader

A local Chrome extension for Linux. Articles appear as stationary, selectable pages of green text on black. Page turns replace the content immediately. The source tab stays open.

## Load in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Clone this repository once. Drag the clone folder onto the extensions page, or select **Load unpacked** and choose the clone folder itself (the directory containing `manifest.json`).
3. Pin **Steady Reader** in Chrome’s Extensions menu.
4. Open an HTML article and click the extension button. A dedicated reader tab opens. `Alt+Shift+R` also opens the reader if that shortcut is available.

To read a selection, select text on the source webpage and choose **Read selected text in Steady Reader** from the browser context menu, or press `Alt+Shift+S`. Selection mode preserves literal text and line breaks. It has its own saved position and bookmarks. Browser shortcuts can be changed at `chrome://extensions/shortcuts`.

No build, npm installation, account, or server is required to use the extension. Dependencies are checked into Git in `vendor/`. If using the ZIP release, extract it before selecting its `steady-reader` directory.

## Update in place

In the same clone folder, run `git pull --ff-only`, open `chrome://extensions`, and click **Reload** on the Steady Reader card. Reopen any expired reader tabs from the source article. Keep the same folder and Chrome profile to retain local settings, positions, and bookmarks. Do not remove and reinstall the extension just to update it. No build or copy step is needed.

The [GitHub Releases](https://github.com/tbols2721/steady-reader-extension/releases) page provides tested ZIP releases. The main-branch pipeline publishes a new release when the manifest, package and lockfile share a new version. Pull requests only test and package; previously published releases are not overwritten.

## Release history

Open **Settings**, then **What’s new**. It opens a local offline tab showing the installed release and verified earlier notes. Close it to return to the same article and page. The repository [CHANGELOG.md](CHANGELOG.md) uses the same checked ledger.

## Controls

Click the text to focus the reading area. Previous and Next buttons also return focus to it.

| Key | Action |
| --- | --- |
| Space, Page Down, Right Arrow, `j`, `l` | Next page |
| Shift+Space, Page Up, Left Arrow, `k`, `h` | Previous page |
| Home, `gg` | First page |
| End, `G` (Shift+G) | Last page |
| `/` | Search the complete article |
| `n` / `N` | Next / previous search match |
| `t` | Table of contents |
| `m` | Save or open bookmarks for this article |
| `u` / `U` | Return / forward through search, section, and bookmark jumps |
| `?` | Keyboard reference |
| Escape | Close a dialog; in the reading area, clear search highlights |

Held keys do not repeat page turns. Navigation keys in settings and focused links keep their normal behavior. Mouse-wheel and trackpad motion do not scroll or turn pages. The footer shows the current page and total. **Original article** opens the source in a separate tab.

Press the two lowercase `g` keys within one second. Another key, a focus change, or a layout change cancels the sequence. Vim keys turn complete pages; they do not scroll individual lines. Ctrl, Alt, and Meta shortcuts retain their browser behavior.

The **Tools** button provides the same reading commands without keyboard shortcuts. Dialogs overlay the article without changing its dimensions. Long contents and bookmark lists can scroll within their dialogs; the article remains stationary.

Search is literal and case-insensitive. Type a query, then press Enter for the next match or Shift+Enter for the previous match. The search dialog closes to show the matching page. `n` and `N` wrap through the results. Search covers detached pages and matches across page boundaries. Highlights use text ranges and do not change page layout. After moving away from a match, the next search starts near the current reading position.

The contents dialog lists article headings and their current page numbers. Known internal section links also jump within the reader. Links to targets missing from the extracted article open the source website. Each section, search, or bookmark jump records its origin for `u`; `U` moves forward again. Jump history lasts for the reader session and holds up to 50 positions.

Bookmarks have names and store text anchors. Open `m`, name the position, and select **Save current position**. Saved bookmarks remain available after repagination and reopening the article. Select **Remove** to delete one. The limit is 100 bookmarks per article.

Settings adjust brightness, font size, line spacing, and column width. Defaults are `#000000` background, `#66CC88` text, `#99EEAA` headings, and `#559966` secondary controls. Fonts come from a local monospace stack. There are no animations or downloaded fonts.

## Architecture and pagination

The extension uses Manifest V3 and plain JavaScript, HTML, and CSS. Its permissions are `activeTab`, `scripting`, `storage`, and `contextMenus`. The context-menu permission supplies the selected-text command. It requests no persistent website access. The service worker injects Mozilla Readability into the selected tab and extracts from a document clone. The reader sanitizes the result with DOMPurify before rendering it. Article processing stays on the device.

Explicit page construction was selected over CSS columns. A hidden, inert measurement area uses the same width and typography as the visible page. DOM ranges produce complete HTML fragments. A measured search finds the largest fitting text prefix, prefers word and block boundaries, and keeps headings with following text where practical. Long tokens can split between complete graphemes. Each page has a disjoint text interval; the intervals cover the prepared article exactly once.

All pages are prepared before navigation. A page turn inserts an existing fragment and updates the footer. It does not fetch, extract, or paginate content. Only the current page enters the visible accessibility tree. Native HTML supports selection, copying, links, and reading order. Selection is limited to the displayed page.

Font and window changes rebuild pages after a short resize debounce. Restoration uses a text offset, not the old page number. Reopening an article also uses nearby text to recover the location when the article has changed. Local fonts are ready before measurement. Publisher styles and remote media cannot alter the prepared layout.

## Content policies and limitations

- **Images:** All images become their available descriptions and links to the originals. Images are replaced before entering the reader document. This includes oversized images. Image links open separately.
- **Tables:** Each row becomes a group of labeled fields in source order. Captions, cell content, links, and span information remain available. The original grid layout is not retained. Complex merged-cell labels may be approximate.
- **Code:** Whitespace is retained. Long lines wrap, and long blocks continue across pages. No nested or horizontal scroll area is used.
- **Extraction:** Readability can omit content on unusual, interactive, login-only, or dynamically incomplete pages. Open the full article and wait for it to load. Failures display an explanation. Publisher scripts, forms, embedded players, and custom layouts are removed.
- **Scope:** HTML articles and text-heavy documentation. PDF, EPUB, local files, embedded frames, equations requiring MathML, interactive diagrams, and application interfaces are outside this version’s scope.
- **Storage:** Article HTML is kept in Chrome session storage and removed when its reader tab closes. Browser restart or extension reload expires these copies. Settings, position records for up to 100 recently read articles without bookmarks, and bookmarks with their reading position for up to 200 recently read bookmarked articles stay in local extension storage. Older records are removed when a reader opens. Positions and bookmarks include short surrounding text excerpts. Search queries and jump history remain in the current reader session. No synchronization, telemetry, analytics, AI service, or backend is used.
- **Window size:** A window too small for a complete line produces an explanation. Very large articles can exceed Chrome session storage or require longer initial preparation. Reading can resume after a suitable window size is restored.

## Development and verification

Use Node.js 20 or later and an installed Linux Chrome. Tests use isolated temporary profiles.

```sh
npm ci
npm run vendor       # Refresh the checked-in dependencies after installation
npm run prototype    # http://127.0.0.1:4173/reader.html?demo=long
npm test             # Local continuity, geometry, keyboard, and settings checks
npm run test:extension
npm run test:reload      # Fresh clone, git pull, Chrome reload and storage check
HEADED=1 npm run test:live
npm run test:selection # Optional native shortcut check; requires an X11 desktop
npm run package      # Ready-to-load folder and ZIP in dist/; requires Python 3
```

Set `CHROME_PATH` if Chrome is not at `/usr/bin/google-chrome`. The integration harness uses recent Chrome’s extension-debugging protocol to load the unchanged manifest and invoke its toolbar action. Chrome 120 is the extension’s minimum version; the test harness requires a recent Chrome with `Extensions.triggerAction` support.

The optional selection test uses native X11 keyboard events because page-level Playwright events do not activate Chrome extension commands. It requires `python3`, `xwininfo`, `xprop`, and the system X11/XTest libraries. It targets only the temporary test browser’s window, identified by its process ID. The normal local and extension tests do not require these native input tools.

[VERIFICATION.md](VERIFICATION.md) records the browser checks, timing method, results, and remaining verification limits. [THIRD_PARTY.md](THIRD_PARTY.md) identifies the bundled dependencies and licenses.

## License

The original Steady Reader project code is available under the [MIT License](LICENSE). Bundled third-party software remains under its own licenses; see [THIRD_PARTY.md](THIRD_PARTY.md). The install ZIP includes the MIT license and the original vendor notices.

## Release security checks

Pull requests and pushes to `main` run a redacted Gitleaks scan of the tracked snapshot (not Git history), an npm advisory audit of the full lockfile, and CodeQL analysis of first-party JavaScript. High or critical advisories and high-severity or error-level static findings block publication. CI checks bundled libraries against locked packages. Browser checks still exercise the unpacked extension. Only a successful push on this repository’s current `main` can publish; existing release assets are not replaced.
