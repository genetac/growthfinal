import { openRuntime } from "../src/runtime.mjs";
import { createService } from "../src/http.mjs";
import { safeError } from "../src/core.mjs";
const directory = process.env.UE_STATE_DIR ?? process.argv[2];
if (!directory)
  throw Error("UE_STATE_DIR or private state directory argument required");
try {
  const runtime = await openRuntime(directory),
    port = Number(process.env.PORT ?? 4188),
    host = process.env.UE_BIND ?? "127.0.0.1";
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid port");
  if (
    !["127.0.0.1", "::1"].includes(host) &&
    process.env.UE_ALLOW_REMOTE !== "explicitly-configured-behind-TLS"
  )
    throw Error("Remote binding requires an explicitly configured TLS proxy");
  const origins = (
    process.env.UE_ALLOWED_ORIGINS ?? `http://127.0.0.1:${port}`
  ).split(",");
  const server = createService({ ...runtime, allowedOrigins: origins });
  server.listen(port, host, () =>
    console.log(
      JSON.stringify({
        address: `http://${host}:${port}`,
        status: "review-candidate",
        approval: "pending",
      }),
    ),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () =>
      server.close(async () => {
        await runtime.close();
        process.exit(0);
      }),
    );
} catch (e) {
  console.error(JSON.stringify(safeError(e)));
  process.exitCode = 1;
}
