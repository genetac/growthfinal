# Start Growth OS

This folder is the Growth OS research and planning application. The three Alma
Chaab client website kits are separate downloads in `public/client-kits`.

Install Node 24 LTS. Extract this entire folder into a **new directory**, keep
your earlier working folder/data, and open PowerShell in the new project root.

Run each command separately:

```powershell
Get-ChildItem package*.json
npm.cmd ci
npm.cmd run local:start
```

The first command must show **package.json** and **package-lock.json**. If it
does not, open the extracted project folder that contains those two files.
Keep the launcher terminal open and use the exact local address it prints.
If it reports a missing browser, run `npx.cmd playwright install chromium` from
the project root, then start the launcher again.

For the new delivery UI, open a confirmed business → dossier → **90-day plan &
priorities**. Choose a package and save choices. **Present to client → Delivery
& preview** opens the presentation version of the same selection. The embedded
design is a read-only Alma Chaab reference; a running client site's website,
admin and kitchen open in separate tabs after you supply its address.

To run a client website, extract its own ZIP and follow **README-GROWTH-OS.md**
inside that kit. The Node kit has a Bun lockfile and a dedicated installer;
the PHP kit needs only a local Node setup wizard and a compatible PHP host;
the Render kit is the PHP application packaged with Docker. None of these
packages automatically replaces a live client website or rebrands its content.

See [the full delivery and installation guide](docs/current/CLIENT-RUNTIME-RC15-2026-10-23.md)
for the exact runtime distinctions, portability guidance and verification limits.
