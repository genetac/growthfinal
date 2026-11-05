import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
const { Pool } = createRequire(
  new URL("../package.json", import.meta.url),
)("pg");
import { openRuntime, privateRead } from "../src/runtime.mjs";
import { Store, PostgresDriver } from "../src/store.mjs";
const [stateDir, targetCredentialFile, minSequence] = process.argv.slice(2);
if (!stateDir || !targetCredentialFile || !/^\d+$/.test(minSequence ?? ""))
  throw Error(
    "Arguments: source-state-directory private-target-credentials.json trusted-minimum-erasure-sequence",
  );
const source = await openRuntime(stateDir),
  config = JSON.parse(await privateRead(targetCredentialFile));
const local =
  config.allowPlaintextLoopback === true &&
  ["127.0.0.1", "localhost", "::1"].includes(config.host);
delete config.allowPlaintextLoopback;
const driver = new PostgresDriver(
    new Pool({
      ...config,
      ssl: local ? false : { rejectUnauthorized: true },
      max: 1,
    }),
  ),
  target = new Store(driver, source.store.codec);
try {
  await driver.validateRole();
  const token = await privateRead(join(stateDir, "owner.token"));
  await source.maintenance.freeze(token, "migration-freeze");
  const archive = await source.maintenance.backup(token);
  const result = await source.maintenance.restore(
    target,
    archive,
    source.maintenance.journal.export(),
    { minimumJournalSequence: Number(minSequence) },
  );
  console.log(
    JSON.stringify(
      {
        ...result,
        source: "frozen",
        target: "staged",
        hostRoutingSwitched: false,
        rollback:
          "Do not reopen the source after any target write; reconcile and review the cutover independently.",
      },
      null,
      2,
    ),
  );
} finally {
  await target.close();
  await source.close();
}
