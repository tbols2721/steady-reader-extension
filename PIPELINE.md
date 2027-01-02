# Steady Reader: pipeline and maintenance runbook

This is the repository-specific build, test, security, release and deployment contract. User-facing installation and operation remain in [README.md](README.md); maintenance behavior is governed by [AGENTS.md](AGENTS.md).

**Verified configuration snapshot:** January 1, 2027; default branch main; source commit [1a967f42dd40](https://github.com/tbols2721/steady-reader-extension/tree/1a967f42dd40aee21156d8f9430908baeb966fe7). These instructions describe the checked workflow and scripts, not a claim that every platform, extension interaction or external service was tested by this documentation change. If the workflow differs after this snapshot, the current committed workflow takes precedence and this runbook must be reviewed.

## Runtime design and versioned inputs

The root is an installable MV3 extension (Chrome 120+), not a build output. [manifest.json](manifest.json) declares activeTab, scripting, storage and contextMenus, a module service worker and a restrictive extension-page CSP (no network requests or remote images). background.js injects local Mozilla Readability into the invoked page; reader.html, reader.css and src/ sanitize via DOMPurify before rendering. Prepared content is split into stationary pages via local measurement and DOM ranges. Page turns reuse prepared fragments; settings/resize repaginate and recover text anchors rather than trusting old page numbers. Local bookmarks, position/context and selection have separate lifecycles. Source article data is scoped to session storage; settings and bounded bookmark/position records remain local. No backend, AI, synchronization or persistent website access.

The root vendor/ contains bundled @mozilla/readability 0.6.0 and dompurify 3.5.3 matching the lockfile. [THIRD_PARTY.md](THIRD_PARTY.md) and licenses are included in the ZIP. Preserve selectable text, context anchors, security sanitization, stationary page geometry and permission scope. Browser input/fixture data must stay synthetic by default.

## CI stages

[Reader browser tests](.github/workflows/reader-browser.yml) runs on pull requests and pushes to main. No manual dispatch in the checked workflow. Three jobs:

| Job | Runner / timeout | Operations |
| --- | --- | --- |
| reader | ubuntu-24.04 / 15 min | Full-history checkout, Node 24, npm ci without scripts, complete locked advisory audit, redacted secret scan, static gate self-test, installed runner Chrome detection. npm test; verify aligned version and exact vendor output; refuse runtime changes without higher version. Test actual unpacked extension, fresh clone pull+Chrome Reload behavior, package, validate ZIP, then actual packaged extension test. Capture ZIP SHA-256 and artifact. |
| CodeQL source analysis | ubuntu-24.04 / 30 min | Full scoped JS/TS static analysis and strict SARIF gate. |
| release | ubuntu-24.04 / 5 min | Owner main push only; needs reader and static; serialize release jobs, narrowly scoped write token, exact current main verification, downloaded artifact digest, safe tag/release query and immutable package publication. |

## Local verification

CI uses Node 24; README documents Node 20+, installed recent Chrome/Linux, Python 3 packaging. Use disposable profiles and checkout, not the owner's regular Chrome. If runner Chrome is not automatically located, set CHROME_PATH to the compatible test executable; the extension debugging protocol must support Extensions.triggerAction for integration tests.

~~~sh
npm ci --ignore-scripts
npm audit --audit-level=high --registry=https://registry.npmjs.org
npm run vendor
git diff --exit-code -- vendor/
npm test
npm run test:extension
npm run test:reload
npm run package
python3 -m zipfile -t dist/steady-reader.zip
EXTENSION_PATH=dist/steady-reader npm run test:extension
~~~

Unit/local browser tests cover continuity, page geometry, keyboard navigation, reading tools, literal selection, anchor recovery and storage. Actual extension tests exercise clean unpacked source and the extracted packaged runtime; reload test creates an isolated clone and verifies actual Chrome Reload/storage retention. The optional native selection/keyboard harness uses X11 input and a temporary test browser PID; it is not required by normal CI. Optional live article tests require separate approval and are not a substitute for controlled fixtures. See [VERIFICATION.md](VERIFICATION.md) for detailed scenarios and limits. npm run prototype is only a local preview, not a distribution method.

## Version, ZIP and release promotion

[scripts/package.mjs](scripts/package.mjs) builds dist/steady-reader/ with manifest/background/reader files, src/, vendor/, README.md, VERIFICATION.md, THIRD_PARTY.md and LICENSE; Python zipfile creates dist/steady-reader.zip. It validates the archive's original and third-party notice files exactly. PIPELINE.md is outside the packaged set. Because README.md and other named documentation are packaged, edits to them can change release payload and require a version bump even when behavior is unchanged; review actual packaged file set rather than assuming every Markdown edit is outside it.

reader verifies manifest, package.json, top-level package-lock version and root package entry agree, with X.Y.Z. With a known base, changes to manifest/background/reader HTML/CSS/src/vendor require a higher version. Package-and-published-contents comparisons also detect changes outside those explicit runtime patterns. Confirm version increment and package scope before merging. No build/install step is needed for root usage.

Release downloads the named tested artifact, checks the reader-job SHA-256 output and exact current main. It enumerates releases and tags via paginated API; API errors must not masquerade as absence. Existing release contents are compared by ZIP entry payload via compare-zip.py (rather than Python timestamps). Identical payload is no-op. Mismatch, duplicate entries, invalid ZIP or orphan tag blocks publication. Only a new version at the tested main SHA creates a release; no asset or tag overwrite.
## Security gates and scope

- The workflow has read-only repository contents permission by default. Checkout does not retain credentials in Git configuration. External Actions are pinned to complete commit SHAs, not floating tags. Only explicitly scoped publisher jobs receive write permission when publication is required.
- The tracked snapshot scanner is [secret-scan.sh](.github/ci/secret-scan.sh). It builds a clean Git archive of HEAD and downloads Gitleaks 8.30.1 over HTTPS, validates the pinned SHA-256 checksum before running the binary, uses built-in rules and an empty ignore file, ignores inline allow comments, and fully redacts findings. It scans the checked-in snapshot, not Git history, a developer's untracked files, the installed extension/manual or browser storage. Treat a scanner error as a failed check, not a clean bill of health.
- npm audit --audit-level=high checks the full lockfile, including both runtime libraries and Playwright. npm run vendor checks audited bundled code and notices; the workflow rejects vendor differences. High/critical advisories block.
- The static job runs CodeQL security-extended on first-party JS/TS; excludes vendor, tests, fixtures, downloads and node_modules, with diff-informed queries disabled so the configured scope is analyzed, not merely the pull-request diff. SARIF stays local to the runner; normal CodeQL publication/database upload is disabled. A checked parser rejects security severity of at least 7, error-level findings or invalid/incomplete analysis. A synthetic policy self-test guards that parser. This is source-analysis evidence, not proof of absence of vulnerabilities.

This project uses no custom repository secret. The built-in github.token is used by the current-main release publisher. Do not log the local text anchors or bookmark contents because they may include article excerpts.

### Secrets and least privilege

Use GitHub's short-lived Actions token only in the workflow steps which need it. A shell's GH_TOKEN variable names that token; never print it, copy it to a log, pass it as a URL credential, or commit it. Do not add PATs or broad secrets as a workaround. Never query secret values in diagnostics. Rotate/revoke a credential if it was exposed; deleting a tracked file is not enough to remove its history. Report security findings privately using safe redacted evidence.

For local use, keep credentials and personal content out of Git and disposable test profiles. PRs, source scans and browser/manual tests must not need live production accounts or private files. Repository rules and secret availability can be checked by authorized maintainers without disclosing secret values.
## Main branch and change control

The effective GitHub branch rules queried on January 1, 2027 require the following GitHub Actions contexts on main, with strict up-to-date status checking: **reader**, **CodeQL source analysis**. The rules also block branch deletion and non-fast-forward changes. The rules require a pull request and resolved review threads; the required approval count reported by the rules is zero. An independent maintainer review is still the project practice, not a claim of a platform-enforced human approval count.

- Begin from the latest main in a separate branch. Read the relevant source and existing documentation before changing anything.
- Open a pull request to main. Verify the candidate head SHA, changed paths and exact Actions results. Do not use a successful run from a different SHA. If main advances, bring the PR up to date and validate again. A skipped release job on a pull request is expected; a skipped or missing required test or security job is not.
- Correct the underlying failure rather than disabling checks, suppressing new findings, using administrative override, or force-pushing. Merge only after the actual required checks and independent review. Check the resulting main build separately.
- GitHub rules may evolve. The workflow and current effective rules are the source of truth; do not assume an old check is still required or add bypass rules because a release is blocked.
## End-user deployment and verification

The stable unpacked extension location is the same checkout folder containing the root manifest.json. Keep the absolute path and Chrome profile unchanged so the extension ID and local settings stay associated with the installation.

1. Clone once or extract an official ZIP into a permanent location. Open chrome://extensions, enable Developer mode and choose Load unpacked (or drag the folder where the browser supports it).
2. For an existing checkout, inspect git status, run git pull --ff-only in that folder and click Reload on the existing extension card. Do not move the directory, remove the extension, copy over its state or install a second folder to update it.
3. Refresh or reopen the target pages/reader tabs as appropriate. Exercise the main entry point on a harmless local/synthetic example, then confirm saved settings persist.
4. On a local HTML fixture, open the reader, test stationary page turns, search, literal selection, save a synthetic text anchor and verify settings/position after Reload. Session article content may need reopening. No external article or personal browse history is needed.
5. [GitHub releases](https://github.com/tbols2721/steady-reader-extension/releases) contain versioned downloadable assets. A GitHub release is not a Chrome Web Store deployment; no such store publication occurs in this pipeline. For a release ZIP, load the extracted folder containing manifest.json (steady-reader/).

If a manual test uses a real account or private file, obtain separate permission. Do not use a user's browser profile for CI. The tested clean checkout is the supported update artifact, not an arbitrary partially rebuilt developer tree.
## Failure handling and operational evidence

- If page restoration fails, distinguish text-anchor recovery from a prior page number and test repeated text or changed article content before altering state formats.
- If the extension ID differs, keep the original installed folder and profile intact; reload rather than reinstall.
- If zip entry contents differ for an existing version, inspect the named documentation and vendored runtime set and bump versions appropriately. No release overwrite.
- If Chrome integration does not trigger the action, confirm recent browser support and CHROME_PATH; do not modify the delivered manifest to make a harness pass.
- Record the source and candidate SHA, workflow/run URL, job and failing step, relevant redacted logs, actual tool versions and whether the result was a source, packaged, installer or external-account check. Do not record keys or private content. An unrelated passing test is not a substitute for the failed check.
- A docs-only change must not alter runtime assets, manifests, lockfiles, versions or existing release bytes merely to make a check pass. Rebuild in a disposable branch/worktree, inspect the actual diff, and correct the cause. Keep this document outside the install artifact unless deliberately included in a later release with appropriate version review.

## Canonical release history

Maintain changelog.json with the exact aligned manifest/package/lock version. Run python3 -B scripts/changelog.py --write to regenerate CHANGELOG.md and changelog.html. The package contains the checked offline history and existing notices. Packaging reads an explicit allowlist of regular tracked files from HEAD and writes the exact deterministic ZIP and unpacked folder. Commit candidate source before packaging. Run python3 -B tests/changelog_test.py and python3 -B tests/release_test.py. Browser checks cover root and packaged extension history and reader position. Publication reserves the tested tag, verifies the numeric release and asset IDs, canonical body, SHA-256 and actual downloaded bytes, then promotes and reads back the exact draft. Existing releases are never replaced. An incomplete or mismatched draft stops for review.
