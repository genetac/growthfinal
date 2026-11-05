import { privateRead } from "../src/runtime.mjs";
import { R2Objects } from "../src/r2.mjs";
import { randomBytes } from "node:crypto";
import { digest } from "../src/core.mjs";
if (process.env.UE_R2_ROUNDTRIP !== "I-authorize-this-private-test")
  throw Error(
    "Explicit UE_R2_ROUNDTRIP=I-authorize-this-private-test and private credential file are required",
  );
const [file] = process.argv.slice(2);
const client = new R2Objects(JSON.parse(await privateRead(file))),
  key = "ue-private-acceptance/" + randomBytes(12).toString("hex"),
  bytes = randomBytes(64);
let written = false;
try {
  const health = await client.health();
  if (!health.healthy) throw Error("Bucket probe failed");
  await client.put(key, bytes);
  written = true;
  const result = await client.get(key);
  if (digest(result) !== digest(bytes))
    throw Error("Roundtrip content differs");
  console.log(
    JSON.stringify({
      roundtrip: "passed",
      contentSha256: digest(bytes),
      bucketManagementOrBillingTested: false,
    }),
  );
} finally {
  if (written) await client.delete(key);
}
