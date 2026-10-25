import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { validateLocalProject } from './local-project.mjs';

const productConfig = JSON.parse(
  readFileSync(new URL("../product.config.json", import.meta.url), "utf8"),
);

const root = process.cwd();
const envFile = resolve(root, ".env.local");
const lockFile = resolve(root, "package-lock.json");
const launchLogFile = resolve(root, "GROWTH_OS_LAUNCH.log");
const localCacheDirectory = resolve(root, ".growth-os-cache");
const localInstallMarker = resolve(
  root,
  "node_modules",
  ".growth-os-install.json",
);
const sitesInstallMarker = resolve(root, "node_modules", ".sites-install.json");
const startPort = Number(productConfig.localPortStart || 4173);
const endPort = Number(productConfig.localPortEnd || 4199);

writeFileSync(
  launchLogFile,
  `Growth OS Unified launch · ${new Date().toISOString()}\n`,
  "utf8",
);
const logStream = createWriteStream(launchLogFile, {
  flags: "a",
  encoding: "utf8",
});

function log(message = "") {
  console.log(message);
  logStream.write(`${message}\n`);
}

function logError(message = "") {
  console.error(message);
  logStream.write(`${message}\n`);
}

function loadLocalEnvironment() {
  if (!existsSync(envFile)) return {};
  const values = {};
  for (const rawLine of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const name = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (/^[A-Z][A-Z0-9_]*$/.test(name)) values[name] = value;
  }
  return values;
}

function ensureLocalCredentialVault() {
  const values = loadLocalEnvironment();
  if (values.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY) return values;
  const secret = randomBytes(32).toString("base64url");
  const existing = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
  const separator = existing && !existing.endsWith("\n") ? "\n" : "";
  writeFileSync(
    envFile,
    `${existing}${separator}\n# Generated locally by Growth OS. Preserve this value with your workspace backup.\nGROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=${secret}\n`,
    "utf8",
  );
  log("Local encrypted credential vault initialized.");
  return { ...values, GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY: secret };
}

function pipeOutput(stream, destination) {
  stream?.on("data", (chunk) => {
    destination.write(chunk);
    logStream.write(chunk);
  });
}

function startLoggedProcess(command, args, env = process.env, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ["inherit", "pipe", "pipe"],
    windowsHide: false,
    ...options,
  });
  pipeOutput(child.stdout, process.stdout);
  pipeOutput(child.stderr, process.stderr);
  const done = new Promise((resolveProcess, rejectProcess) => {
    child.once("error", rejectProcess);
    child.once("exit", (code) => resolveProcess(code ?? 1));
  });
  return { child, done };
}

// Spawn helpers must survive Windows paths that contain spaces ("C:\Program
// Files\nodejs", "C:\Users\…\multi billionaire\…"). The previous version used
// spawn(..., { shell: true }), which concatenates the command and arguments
// into one unquoted cmd.exe line, so npm.cmd in "C:\Program Files" was split
// at the first space and Windows failed with "'C:\Program' is not recognized".
//
// Strategy:
//   1. Primary: run npm's JavaScript CLI (npm-cli.js) with the very node.exe
//      that is executing this launcher. No shell is involved at all, so spaces
//      in the Node installation directory and in the project folder are safe.
//   2. Fallback for exotic layouts without npm-cli.js: invoke cmd.exe
//      explicitly with windowsVerbatimArguments and quote every token here,
//      mirroring what Node's own shell implementation wraps for /d /s /c.
function quoteWindowsShellToken(token) {
  if (!/[\s"^&|<>()%!]/.test(token)) return token;
  return `"${token.replace(/"/g, '""')}"`;
}

function startWindowsNpmViaCmd(npmCommand, args, env) {
  const commandLine = [npmCommand, ...args].map(quoteWindowsShellToken).join(" ");
  return startLoggedProcess(
    "cmd.exe",
    ["/d", "/s", "/c", `"${commandLine}"`],
    env,
    { windowsVerbatimArguments: true },
  );
}

function startNpm(args, env = process.env) {
  const npmCli = resolve(
    dirname(process.execPath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
  if (existsSync(npmCli)) {
    // Shell-free: process.execPath is the real node.exe binary, and Node
    // quotes every argument itself when no shell is used.
    return startLoggedProcess(process.execPath, [npmCli, ...args], env);
  }
  if (process.platform === "win32") {
    const adjacentNpm = resolve(dirname(process.execPath), "npm.cmd");
    return startWindowsNpmViaCmd(
      existsSync(adjacentNpm) ? adjacentNpm : "npm.cmd",
      args,
      env,
    );
  }
  const adjacentNpm = resolve(dirname(process.execPath), "npm");
  return startLoggedProcess(
    existsSync(adjacentNpm) ? adjacentNpm : "npm",
    args,
    env,
  );
}

function validateProductLayout() {
  validateLocalProject(root);
  log('Growth OS project verified. Scout and Google Places are optional.');
}

function lockfileHash() {
  return createHash("sha256").update(readFileSync(lockFile)).digest("hex");
}

function readInstallMarker(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function dependenciesAreCurrent(hash) {
  const viteExecutable = resolve(
    root,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "vite.cmd" : "vite",
  );
  if (
    !existsSync(viteExecutable) ||
    !existsSync(resolve(root, "node_modules", "vinext", "package.json")) ||
    !existsSync(
      resolve(root, "node_modules", "@cloudflare", "vite-plugin", "package.json"),
    )
  ) {
    return false;
  }

  const expectedPlatform = `${process.platform}-${process.arch}`;
  const markers = [
    readInstallMarker(localInstallMarker),
    readInstallMarker(sitesInstallMarker),
  ].filter(Boolean);
  return markers.some(
    (marker) =>
      marker.lockfile_sha256 === hash &&
      marker.platform === expectedPlatform &&
      String(marker.node || "").replace(/^v/, "") === process.versions.node,
  );
}

async function runLockedInstall() {
  mkdirSync(localCacheDirectory, { recursive: true });
  const installEnvironment = {
    ...process.env,
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
    npm_config_cache: localCacheDirectory,
  };
  const args = [
    "ci",
    "--no-audit",
    "--no-fund",
    "--prefer-online",
    "--cache",
    localCacheDirectory,
  ];
  let installation = startNpm(args, installEnvironment);
  let code = await installation.done;

  if (code !== 0) {
    log("");
    log("The first dependency download failed. Cleaning only the Growth OS cache and retrying once…");
    rmSync(localCacheDirectory, { recursive: true, force: true });
    mkdirSync(localCacheDirectory, { recursive: true });
    installation = startNpm(args, installEnvironment);
    code = await installation.done;
  }

  if (code !== 0) {
    throw new Error(
      `Dependency setup failed twice. Send the final lines of ${launchLogFile}.`,
    );
  }
}

async function ensureDependencies() {
  const hash = lockfileHash();
  if (dependenciesAreCurrent(hash)) {
    log("Locked dependencies are ready.");
    return;
  }

  log("First launch or product update: installing locked Growth OS dependencies…");
  log("This can take several minutes on a slower PC. Keep this window open.");
  await runLockedInstall();
  writeFileSync(
    localInstallMarker,
    `${JSON.stringify(
      {
        lockfile_sha256: hash,
        node: process.versions.node,
        platform: `${process.platform}-${process.arch}`,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  log("Dependency setup completed.");
}

// The local Cloudflare runtime (workerd) is linked against the Visual C++ 2022
// runtime. Without it Windows refuses to load the binary and Vite only reports
// "write EOF", so check it directly and explain the fix.
function ensureWindowsWorkerdRuntime() {
  if (process.platform !== "win32") return;
  const workerd = resolve(root, "node_modules", "@cloudflare", "workerd-windows-64", "bin", "workerd.exe");
  if (!existsSync(workerd)) return;
  const probe = spawnSync(workerd, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 30_000 });
  const status = probe.status === null ? null : probe.status >>> 0;
  if (status === 0xc0000135 || status === 0xc0000139) {
    throw new Error(
      [
        "The local Cloudflare runtime (workerd) cannot start: the Microsoft Visual C++ 2022 Redistributable (x64) is missing or too old.",
        "Install the latest version from https://aka.ms/vs/17/release/vc_redist.x64.exe, then launch Growth OS again.",
      ].join("\n"),
    );
  }
  if (probe.status === 0) log(`Local Cloudflare runtime ready · workerd ${String(probe.stdout || "").trim()}`);
}

function portAvailable(port) {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolvePort(false));
    server.listen({ host: "127.0.0.1", port }, () => {
      server.close(() => resolvePort(true));
    });
  });
}

async function choosePort() {
  for (let port = startPort; port <= endPort; port += 1) {
    if (await portAvailable(port)) return port;
  }
  throw new Error(
    `No free local port was found between ${startPort} and ${endPort}.`,
  );
}

async function waitForApp(url, child) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The local server exited with code ${child.exitCode}.`);
    }
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status > 0) return;
    } catch {
      // The development server is still starting.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 600));
  }
  throw new Error("Growth OS did not become ready within three minutes.");
}

function openBrowser(url) {
  if (process.platform !== "win32") return;
  const opener = spawn("cmd.exe", ["/d", "/s", "/c", "start", "", url], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  opener.unref();
}

async function main() {
  log(`Node.js ${process.versions.node} · ${process.platform}-${process.arch}`);
  // Dependencies nest ~132 characters below the root; Windows fails npm ci with
  // "spawn cmd.exe ENOENT" once a path passes 260 characters.
  if (process.platform === "win32" && root.length > 120) {
    log(`Warning: this folder path is ${root.length} characters long. Dependency setup can exceed the Windows 260-character path limit and fail with "spawn cmd.exe ENOENT". If that happens, move Growth OS to a short folder such as C:\\dev\\Growth-OS and launch again.`);
  }
  validateProductLayout();
  await ensureDependencies();
  ensureWindowsWorkerdRuntime();
  log("Applying pending local database migrations…");
  const migration=startLoggedProcess(process.execPath,["scripts/migrate-local.mjs"],process.env);
  if(Number(await migration.done)!==0)throw Error("Local database setup did not complete. Read the migration message above.");
  const localEnvironment = ensureLocalCredentialVault();

  const port = await choosePort();
  const url = `http://127.0.0.1:${port}/app?view=scan`;
  writeFileSync(resolve(root, "GROWTH_OS_URL.txt"), `${url}\r\n`, "utf8");

  log(`Growth OS will use ${url}`);
  if (port !== startPort) {
    log(`Port ${startPort} was busy, so Growth OS selected ${port}.`);
  }
  log("Keep this window open while you use Growth OS. Press Ctrl+C to stop it.");

  const serverEnvironment = {
    ...process.env,
    ...localEnvironment,
    GROWTH_OS_LOCAL: "true",
    GROWTH_OS_DEPLOYMENT_MODE: "local",
    GROWTH_OS_LOCAL_SESSION_KEY: randomBytes(32).toString('base64url'),
    GROWTH_OS_LOCAL_URL: url,
    CLOUDFLARE_CF_FETCH_ENABLED: process.env.CLOUDFLARE_CF_FETCH_ENABLED || "false",
    WRANGLER_WRITE_LOGS: process.env.WRANGLER_WRITE_LOGS || "false",
  };
  // The collector is part of Growth OS, not a browser extension. Credentials
  // are ephemeral and passed only to the two local child processes.
  let collector;
  if (!serverEnvironment.GROWTH_OS_COLLECTOR_URL) {
    let collectorPort = 4319;
    while (!(await portAvailable(collectorPort)) && collectorPort < 4339) collectorPort++;
    if (!(await portAvailable(collectorPort))) throw Error('No local collector port is available.');
    serverEnvironment.GROWTH_OS_COLLECTOR_URL = `http://127.0.0.1:${collectorPort}`;
    serverEnvironment.GROWTH_OS_COLLECTOR_TOKEN = randomBytes(32).toString('base64url');
    collector = startLoggedProcess(process.execPath, ['collector/server.mjs'], { ...serverEnvironment, GROWTH_OS_COLLECTOR_PORT: String(collectorPort) });
    collector.done.catch(() => logError('Standalone collector stopped. Restart the launcher to restore discovery.'));
    log('Standalone Maps collector enabled. Complete Google consent in the live Maps panel inside Growth OS; no Scout or Places key is required.');
  }
  const { child, done } = startNpm(
    [
      "run",
      "dev",
      "--",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    serverEnvironment,
  );

  const stop = () => {
    if (child.exitCode === null) child.kill("SIGINT");
    if (collector?.child.exitCode === null) collector.child.kill("SIGINT");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  try {
    await waitForApp(url, child);
    openBrowser(url);
    log("Growth OS is ready. The browser has been opened.");
    process.exitCode = Number(await done);
  } finally {
    if (child.exitCode === null) child.kill("SIGINT");
    if (collector?.child.exitCode === null) collector.child.kill("SIGINT");
  }
}

try {
  await main();
} catch (error) {
  logError("");
  logError(error instanceof Error ? error.message : String(error));
  logError(`Launch details were saved to ${launchLogFile}`);
  process.exitCode = 1;
} finally {
  logStream.end();
}
