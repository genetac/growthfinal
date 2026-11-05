# Private operator runbook

These commands initialize a review installation, not a production approval. Use Node 24.22.1 on a reviewed Linux local filesystem. Run from the extracted source folder. Replace `/srv/growthfinal-private` with a private absolute directory **outside this source tree**, owned by the service user. Create that directory and a separate private ledger directory with restrictive permissions before running these commands. The ledger must survive restoration of an older application snapshot; putting both under one overwritten snapshot is insufficient.

## Keys, installation and selection

```sh
node bin/operator.mjs keys --out /srv/growthfinal-private/keys.json
node bin/operator.mjs backup-key --out /srv/growthfinal-private/backup.key
node bin/operator.mjs init --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --tenant client1 --site installation1 --actor operator1 --name "Review installation"
node bin/operator.mjs ledger-init --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --ledger /srv/growthfinal-privacy/erasures.sqlite
node bin/operator.mjs select-module --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --tenant client1 --site installation1 --actor operator1 --module delivery-quality --enabled true --expected-revision 0 --command-key enable-delivery-1
```

Key generation and initialization refuse existing output paths. No default secret is present. Key files contain an active encryption keyring and an independent stable fingerprint key; backup encryption uses the separate raw 32-byte backup key. Back up keys through a reviewed independent custody process. Losing them makes encrypted data unrecoverable.

Generated secret files use mode 0600. A private parent directory, filesystem ownership, umask and service account remain necessary. Windows ACLs and platform durability are not qualified by these Linux tests.

## Per-actor credentials

Start from `integration/operator-grants.template.json` and save a reduced private grant file. The template intentionally grants every operation/module/action; it is for a trusted installation operator, not ordinary staff. Set the exact operation list, selected modules, record scope, `installationAdmin` and per-module `workflowActions`. There are no wildcard permissions.

```sh
node bin/operator.mjs issue-token --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --tenant client1 --site installation1 --actor operator1 --grants /srv/growthfinal-private/operator-grants.json --expires-hours 24 --out /srv/growthfinal-private/operator1.json
```

The token is written once to a private file; stdout contains only its ID, path and expiry. Give each real actor a separate token and role. For host integration, place credential files in a private directory as `<opaque-host-actor-id>.json`. The actor mapping comes from trusted host sign-in, never an HTTP payload. The local operator may provision identities but that does not independently prove who a human is.

```sh
node bin/operator.mjs revoke-token --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --token-id TOKEN_ID_FROM_OPERATOR_RESULT
```

## Start and call the private service

```sh
GF_DB_PATH=/srv/growthfinal-private/modules.sqlite GF_KEYFILE=/srv/growthfinal-private/keys.json GF_ERASURE_LEDGER=/srv/growthfinal-privacy/erasures.sqlite node bin/serve.mjs
```

The service requires all three absolute private paths: `GF_DB_PATH`, `GF_KEYFILE` and `GF_ERASURE_LEDGER`. It registers an empty ledger only for an installation with no previously registered ledger; a missing registered ledger fails startup. The default address is `127.0.0.1:4178`. The server exposes `GET /health` and `POST /v1/command`. It accepts `Authorization: Bearer <private-token>` and exactly `Content-Type: application/json`. Keep the token on a trusted server/BFF. Requests with an Origin header are rejected; this is not a browser cookie/SSO endpoint. Do not paste credentials into public terminals, screenshots or committed scripts.

Request shape:

```json
{
  "operation": "createWorkflow",
  "commandKey": "unique-operation-1",
  "input": {
    "moduleId": "delivery-quality",
    "recordId": "job1",
    "expectedRevision": 0,
    "config": {"checkpoints": [{"checkpointId": "quality", "title": "Final inspection"}]}
  }
}
```

Create the source record first. For reads, use `commandKey:null`. A mutation retry must use the same key, actor and identical payload. A changed payload with the same key fails. Read the current workflow after a mutation; replayed receipts preserve their original time and state.

Startup, authenticated operations and the worker reconcile outstanding approved erasure intents before proceeding. The worker evaluates up to 100 due internal monitors every five seconds. Missed intervals coalesce into a current check. It never sends notifications or performs provider actions. A worker failure makes health unavailable; alert on that health condition externally and investigate storage/keys. Stop on SIGINT/SIGTERM; the service drains requests before closing SQLite.

Non-loopback binding requires explicit `GF_PRIVATE_PROXY=configured` and a reviewed private network/TLS reverse proxy. The templates in `deploy/` bind the published port to host loopback. Resolve and record the actual image digest, filesystem UID/mode, health, volume, memory, backup and restart behavior on the target host. The container templates were not built or deployed here.

## Inspect, convert and rotate

```sh
node bin/operator.mjs inspect --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --ledger /srv/growthfinal-privacy/erasures.sqlite
```

Version-1 and version-2 workspaces migrate to schema 3 with checksum checks; plaintext workspaces can migrate while still opened in the explicit offline prototype profile. Stop all writers, preserve an encrypted recovery copy through an approved process, then run `operator convert --db ABSOLUTE_DB --keys ABSOLUTE_NEW_KEYFILE`. Conversion is explicit; encrypted service startup rejects plaintext storage. Legacy receipt replays are disabled to avoid reapplying old commands under a changed fingerprint policy.

For encryption-key rotation, prepare a transition keyring containing both old and new encryption keys, initially selecting the old key, and a next keyring containing the same keys but selecting the new key. Both keep the **same fingerprint key**. Stop writers and run `operator rotate --db ABSOLUTE_DB --keys TRANSITION_CURRENT_KEYFILE --next-keys NEXT_KEYFILE --ledger ABSOLUTE_LEDGER`. Both keyrings must decrypt the other phase before rotation begins. The ledger rotates first and the application store second; keep both keys and the transition files until both phases and recovery checks succeed. A failure between stores requires operator reconciliation, not automatic key deletion. Start with the new active keyfile and verify old records/tokens. Keep old keys according to backup retention. The local tests exercise conversion, rotation and reopen; the actual custody/rollback drill is still required.

## Privacy and recovery

Register opaque subject-to-record references, export the index and page each advertised component. Review actual record revisions and all retention holds before calling `eraseSubject` with the exact `expectedRecords` set. It removes the whole reviewed record and owned child data; consider shared business records and other subjects before approving that scope. Host/provider/file copies and legal identity/basis decisions are separate.

The separate encrypted ledger records each approved erasure intent durably **before** the application deletion. If the application write fails or the process stops, recovery applies outstanding intents, redacts owned data/receipts, advances the application watermark and reconstructs the original erasure receipt. A command key reserved by that intent remains reserved. The source export is a signed recovery representation of this current ledger, not a replacement for the live ledger. Durably replicate the current ledger independently of ordinary snapshots. This package does not supply an offsite replication service. **A stale or lost offsite ledger cannot preserve erasures that occurred after its last durable copy.** The operator must know the latest authoritative erasure sequence; the restore command cannot discover a lost external journal.

```sh
node bin/operator.mjs journal --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --ledger /srv/growthfinal-privacy/erasures.sqlite --out /srv/growthfinal-private/current-journal-0001.json
node bin/operator.mjs backup --db /srv/growthfinal-private/modules.sqlite --keys /srv/growthfinal-private/keys.json --backup-key /srv/growthfinal-private/backup.key --backup-key-id backup1 --ledger /srv/growthfinal-privacy/erasures.sqlite --out /srv/growthfinal-private/snapshot-0001.gfb
node bin/operator.mjs restore --source /srv/growthfinal-private/snapshot-0001.gfb --out /srv/growthfinal-private/restored.sqlite --keys /srv/growthfinal-private/keys.json --backup-key /srv/growthfinal-private/backup.key --journal /srv/growthfinal-private/current-journal-0001.json --minimum-sequence 1
```

Use the real latest sequence; an empty journal has sequence 0. Restore requires a new path, authenticates the snapshot, checks keys/schema/integrity, applies the signed current journal and revokes all restored credentials. A snapshot with a registered ledger cannot resume through the authenticated runtime without that same current ledger identity. Restore/replicate the authoritative ledger to its own location, then inspect the restored installation and reconcile pending intents/receipts. Compare approved business totals and records, reissue actor credentials and test monitoring before changing the serving path. Never restore over an active database.

Snapshots have a 256MiB bound and currently stage in memory/files. Restore covers this one module database, not the existing Growthfinal database, separate legacy care database, attachments, uploaded sites, providers, configuration or keys. Coordinate those resources and complete a real offsite restore/key-loss drill before production use. Logical erasure/page cleanup does not delete historical replicas or backups; use retention and tombstone replay.

## Source corrections and exception workflows

Use `proposeAmendment` with the full replacement record/configuration, expected source/workflow revisions and a reason. A different actor uses `approveAmendment` with independently verified approval evidence created after the proposal. It applies only to an untouched initial workflow. The old source and workflow stay in `listRecordHistory`; `listAmendments` shows the proposal and decision. Business work that progressed after proposal, changed cash inputs, old proof or a source identity change rejects the correction. Source revision counters remain monotonic.

After work starts, use the specific workflow action declared by that module. Spend supports partial invoices, commitment increases, credit notes and reviewed reopening. Orders support requested/approved partial return receipts and replacement fulfillment. Quality jobs support reviewed rework with new checkpoints. Continuity supports retesting after a failed exercise. Suspicion can be dismissed only after a manual false-positive triage and independent review. These actions record facts and approvals; they do not refund, pay, send a carrier request or synchronize stock.

A new control/evidence cycle retains prior proof and outcomes as history while requiring fresh proof for current work. A denied return restores the prior proof references, including their actual expired/revoked status. Do not label retired historical proof as currently fresh. Care uses the same financial projection as the spend workflow. Checks become unknown if their source currency, unit, period or bound authority changes; create reviewed replacement definitions rather than reinterpreting the old threshold. The source-correction form and care list are available through the supplied host adapter, subject to actual host build/permission/UI acceptance.
