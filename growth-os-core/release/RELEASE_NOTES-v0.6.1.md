# Growth OS Unified v0.6.1

This release aligns the deployed SaaS and Chrome extension around one guided
growth-scan contract.

Implemented:

- Google Maps discovery by business type, city, and country;
- direct website URL intake that creates or reuses the matching dossier;
- one evidence pipeline for Maps candidates, URLs, scans, findings, and tasks;
- five ordered growth commands after every new scan;
- metric-specific truth labels for visibility, website, local, and authority;
- Google Places Text Search adapter with explicit unconfigured/error states;
- prepared Google Maps search handoff when Places credentials are absent;
- Chrome extension v9.6.1.0 with deterministic Maps query launch;
- MV3 Side Panel activation on worker evaluation, install, and startup;
- packaged extension download with `manifest.json` at ZIP root;
- 94/94 extension tests plus SaaS type, lint, and build gates.

Operator gates remain:

- add production provider credentials;
- complete the manual Chrome checklist on the target desktop browser;
- submit the verified ZIP through the Chrome Web Store developer account.
