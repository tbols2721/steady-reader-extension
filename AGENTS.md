# Agent guide

Read README.md, VERIFICATION.md and THIRD_PARTY.md before changes.

- This MV3 extension is loaded directly from the repository root containing manifest.json, with no build step. Keep that path and the manifest identity stable so `git pull --ff-only` plus Chrome Reload preserves settings, positions and bookmarks.
- Preserve stationary pagination, keyboard navigation, literal selection, contextual anchors and local storage. No new network calls, telemetry or broad permissions without explicit approval. Use local fixtures; live article tests require separate authorization.
- Use `npm ci --ignore-scripts`, `npm test`, `npm run test:extension`, `npm run test:reload` and `npm run package` as applicable. Test source and packaged extensions, including settings retention after Reload.
- Runtime or packaged-content changes require aligned manifest/package/lockfile version bumps and verification; docs-only changes outside the package do not. Keep vendored code/licenses, npm audit, secret scan and CodeQL intact. Never overwrite an existing release or commit browsing data/keys.

- For a new version update changelog.json, run python3 -B scripts/changelog.py --write, commit and package exact tracked files, and verify canonical histories and draft release tests.
