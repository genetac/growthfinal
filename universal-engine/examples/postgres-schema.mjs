import { createRequire } from "node:module";
const { Pool } = createRequire(
  new URL("../package.json", import.meta.url),
)("pg");
import { PostgresDriver } from "../src/store.mjs";
import { privateRead } from "../src/runtime.mjs";
const [file] = process.argv.slice(2);
if (!file) throw Error("Private migration-credential JSON path required");
const config = JSON.parse(await privateRead(file));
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
);
try {
  await driver.migrate();
  console.log(
    "UE schema migrated. Use a non-superuser, non-BYPASSRLS application role and grant only required table privileges.",
  );
} finally {
  await driver.close();
}
