# Growth OS Local Role Server v0.6.0

Run from the repository root:

```sh
node growth-os-core/apps/local-cloud/server.mjs
```

The server:

- hosts the responsive mobile/desktop PWA;
- prints desktop and phone URLs;
- exposes local-network connection health;
- provides signed-session login;
- enforces Administrator/Regular User permissions;
- binds Regular Users to one workspace;
- lets a second phone adopt and pull that assigned workspace;
- validates synchronized workspace snapshots;
- rejects Regular User attempts to approve, publish, archive, record proposal acceptance or delete synchronized records;
- records recently connected devices for Administrator inspection;
- supports larger validated snapshots for optimized client brand images.

Default local inspection accounts:

- `admin@growth.local` / `Admin123!`
- `user@growth.local` / `User123!`

Override passwords with `GROWTH_OS_ADMIN_PASSWORD` and `GROWTH_OS_USER_PASSWORD` before first launch. Delete `apps/local-cloud/data/users.json` only when intentionally resetting local accounts.

This server is for trusted local-network inspection, not direct public internet exposure.
