# Bundled dependencies

The root [MIT License](LICENSE) applies to the original Steady Reader project code. It does not relicense these bundled dependencies. Their original notices remain included in the install ZIP.

| Dependency | Version | Source | License copy |
| --- | --- | --- | --- |
| Mozilla Readability | 0.6.0 | https://github.com/mozilla/readability | [Apache 2.0](vendor/Readability-LICENSE.md) |
| DOMPurify | 3.5.3 | https://github.com/cure53/DOMPurify | [Apache 2.0 (bundled copy)](vendor/DOMPurify-LICENSE); upstream dual-license declaration also permits MPL 2.0 |

`npm run vendor` copies these dependencies from the exact versions in `package-lock.json`. The installed extension uses the local copies and does not contact a CDN.

Readability’s [security guidance](https://github.com/mozilla/readability#security) recommends sanitizing extracted markup. Steady Reader applies DOMPurify with a tag and attribute allowlist, validates link protocols, removes remote media, and applies an extension Content Security Policy.
