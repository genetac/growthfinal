# Human rewrite checklist

The ownership statement says the product's prose is written by a person. Every document below was drafted by an AI assistant (Claude, 2026-10-28) and **doesn't yet meet that bar.**

For each file, a person rewrites the text in their own words, keeping the technical facts, and then fills in the row. After rewriting, run `npm run check:provenance`.

Code comments are short and technical. They are included, so rewrite or approve them as well.

| File | Drafted by | Rewritten by | Date | Reviewed by |
|---|---|---|---|---|
| README.md | Claude | | | |
| PROVENANCE.md | Claude | | | |
| docs/architecture.md | Claude | | | |
| docs/integration-growth-os.md | Claude | | | |
| docs/decisions/ADR-001 … ADR-015 | Claude | | | |
| diagrams/*.mmd (labels) | Claude | | | |
| Comments in packages/**/src/*.ts | Claude | | | |
| Comments in adapters/**/*.ts and *.sql | Claude | | | |
| packages/contracts/events/*.json (descriptions) | Claude | | | |
| preview/ledger-lab.src.html (all on-screen text and the layout) | Claude | | | |

Until every row is complete, describe the documentation as "drafted with AI assistance and reviewed by …", not as "written by our team".
