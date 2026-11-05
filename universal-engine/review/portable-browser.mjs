import { createRequire } from "node:module";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, mkdir, chmod, rm, writeFile } from "node:fs/promises";
import { createBrotliDecompress } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
/** Review-only extraction for restricted Linux containers. Python's data filter
 * strips archive ownership and rejects paths escaping the destination. */
export async function prepareBrowser() {
  const require = createRequire(
      new URL("../package.json", import.meta.url),
    ),
    bin = join(dirname(require.resolve("@sparticuz/chromium")), "../bin"),
    root = await mkdtemp(join(tmpdir(), "ue-browser-"));
  try {
    for (const name of [
      "chromium",
      "fonts.tar",
      "al2023.tar",
      "swiftshader.tar",
    ]) {
      const target = join(root, name);
      await pipeline(
        createReadStream(join(bin, name + ".br")),
        createBrotliDecompress(),
        createWriteStream(target, { flags: "wx", mode: 0o600 }),
      );
      if (name.endsWith(".tar")) {
        const result = spawnSync(
          "python3",
          [
            "-c",
            "import tarfile,sys\nwith tarfile.open(sys.argv[1]) as t:t.extractall(sys.argv[2],filter='data')",
            target,
            root,
          ],
          { encoding: "utf8" },
        );
        if (result.status !== 0)
          throw Error(
            "Browser test archive extraction failed: " + result.stderr,
          );
        await rm(target);
      }
    }
    await chmod(join(root, "chromium"), 0o700);
    await writeFile(
      join(root, "fonts.conf"),
      "<fontconfig><dir>" +
        join(root, "fonts") +
        "</dir><cachedir>" +
        join(root, "font-cache") +
        "</cachedir></fontconfig>",
    );
    return {
      path: join(root, "chromium"),
      root,
      env: {
        ...process.env,
        LD_LIBRARY_PATH: [root, join(root, "lib"), process.env.LD_LIBRARY_PATH]
          .filter(Boolean)
          .join(":"),
        FONTCONFIG_PATH: root,
        FONTCONFIG_FILE: join(root, "fonts.conf"),
      },
      cleanup: () => rm(root, { recursive: true, force: true }),
    };
  } catch (e) {
    await rm(root, { recursive: true, force: true });
    throw e;
  }
}
