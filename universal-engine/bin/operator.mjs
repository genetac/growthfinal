import {
  initializeDirectory,
  openRuntime,
  privateRead,
} from "../src/runtime.mjs";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { safeError } from "../src/core.mjs";
import { evaluateReadiness } from "../src/readiness.mjs";
const [command, directory, arg] = process.argv.slice(2);
try {
  if (command === "init") {
    console.log(
      JSON.stringify(
        await initializeDirectory(directory, { tenant: arg ?? "tenant" }),
      ),
    );
  } else if (command === "readiness") {
    console.log(JSON.stringify(evaluateReadiness(), null, 2));
    process.exitCode = 2;
  } else {
    if (!directory) throw Error("Private state directory required");
    const r = await openRuntime(directory);
    try {
      const token = await privateRead(join(resolve(directory), "owner.token"));
      if (command === "issue-owner") {
        const issued = await r.engine.security.issue({
          tenant: r.config.tenant,
          actor: r.config.owner,
          grant: { actions: ["*"], businesses: "all" },
          expiresAt: Date.now() + 86400000,
        });
        if (!arg) throw Error("New token file path required");
        await writeFile(arg, issued.token, { flag: "wx", mode: 0o600 });
        console.log(
          JSON.stringify({
            tokenFile: resolve(arg),
            expiresAt: issued.expiresAt,
          }),
        );
      } else if (command === "backup") {
        if (!arg) throw Error("Backup destination required");
        const archive = await r.maintenance.backup(token);
        await writeFile(arg, JSON.stringify(archive), {
          flag: "wx",
          mode: 0o600,
        });
        await writeFile(
          arg + ".erasures.json",
          JSON.stringify(r.maintenance.journal.export()),
          { flag: "wx", mode: 0o600 },
        );
        console.log(
          JSON.stringify({
            backup: resolve(arg),
            journal: resolve(arg + ".erasures.json"),
            scope: archive.scope,
          }),
        );
      } else if (command === "freeze") {
        console.log(
          JSON.stringify(
            await r.maintenance.freeze(token, "operator-freeze-" + Date.now()),
          ),
        );
      } else
        throw Error("Commands: init, issue-owner, backup, freeze, readiness");
    } finally {
      await r.close();
    }
  }
} catch (e) {
  console.error(JSON.stringify(safeError(e)));
  process.exitCode = 1;
}
