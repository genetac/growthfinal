import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
for (const folder of ["expansion-kit", "universal-engine"]) {
  const cwd = fileURLToPath(new URL("../" + folder + "/", import.meta.url));
  console.log("\nRunning " + folder);
  const result = spawnSync("npm", ["test"], {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
