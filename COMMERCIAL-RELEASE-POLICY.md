# Growth OS Commercial Release Policy

## Product ownership statement

Use this formulation:

> Growth OS is proprietary application software developed for the Growth OS product. Third-party components remain under their respective licenses.

Do not claim that every line, dependency, protocol, algorithm, standard, or general software concept is exclusively owned by Growth OS.

## Independent implementation boundary

The commercial source tree must not contain or import third-party reference implementations that are not licensed for the intended proprietary distribution.

General ideas, workflows, and product requirements may be independently implemented. Mechanically renamed, translated, reformatted, or source-to-source rewritten third-party code is not treated as an independent implementation merely because its syntax or identifiers changed.

## Internal compliance records

Development-history, provenance, architecture-reference, and migration-review documents are maintained in a private compliance archive. They are not runtime dependencies and are not required in the customer-facing source package.

Separating those records from the commercial package does not change the copyright status of code; it keeps due-diligence evidence private and the sellable product focused.

## Pre-sale gate

Before selling the project or offering it as proprietary SaaS/source:

1. Run the private provenance/commercial-boundary review.
2. Run `npm ci` from the committed lockfile.
3. Run the complete `npm test` / build / typecheck / lint gate.
4. Generate a fresh dependency-license inventory from the exact install used for release.
5. Replace any source whose provenance cannot be demonstrated with an independently implemented version based on product requirements and behavioral tests.
6. Obtain qualified open-source/IP legal review if proprietary status is material to the transaction.
