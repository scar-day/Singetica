# Installation and deployment

[Русский](../installation.md) · [English documentation](../../README.md)

On the OpenWrt router, you need root access, LuCI, `rpcd`, `rpcd-mod-ucode`, `ucode-mod-fs`, `ucode-mod-ubus`, `curl`, and `ca-bundle`. The installer can install missing dependencies through `apk` or `opkg`. Use a `sing-box` build with `with_clash_api`. The service prefers `/usr/libexec/singetica/sing-box` and falls back to `/usr/bin/sing-box`. For the AX3000T TUN example, the router needs TUN and nftables support.

On the workstation, use POSIX `sh`, `tar`, `gzip`, and an SSH client. The installer uses Node.js to check JavaScript syntax when available. It checks free space on the router with a 512 KiB margin and accounts for the old bundled core when replacing it.

## Install over SSH

Run these commands from the project directory on your workstation. Replace `192.168.1.1` with your router's address.

```sh
./install.sh -H 192.168.1.1 -y
./install.sh -H 192.168.1.1 --status
```

Open **Services → Singetica** at `/cgi-bin/luci/admin/services/singetica` in LuCI. [First-run guide](first-run.md)

| Option | Behavior |
| --- | --- |
| `-H`, `--host <address>` | Router hostname or IP address. |
| `-u`, `--user <name>` | SSH user. Defaults to `root`. |
| `-P`, `--port <port>` | SSH port. Defaults to `22`. |
| `-i`, `--identity <file>` | SSH private key path. |
| `-y`, `--yes` | Skip interactive confirmation. |
| `--with-core <path>` | Bundle a compatible Linux `sing-box` executable. |
| `--build-core <arch>` | Build and bundle the core for `arm64` or `amd64`. |
| `--skip-deps` | Skip package dependency checks and installation. |
| `--restart` | Restart the service after installation. An update without a bundled core normally keeps a running core active. |
| `--no-start` | Skip startup at the end of installation. The script still enables startup at boot and restarts `rpcd`. Replacing a bundled core stops the previous process. |
| `--status` | Show package manager, storage, core version, PID, DNS table status, and the RPC status if registered. |
| `--uninstall` | Remove the panel and runtime directory. |
| `--purge` | Also remove `/etc/singetica` when used with `--uninstall`. |
| `--pack <file.sh>` | Build a standalone installer locally. |
| `-h`, `--help` | Show usage. |

Use one of these commands to supply the core when installing over SSH.

```sh
./install.sh -H 192.168.1.1 --build-core arm64 -y
./install.sh -H 192.168.1.1 --with-core ./sing-box-arm64 -y
```

Once dependencies are installed, you can update the panel with `--skip-deps`. Add `--restart` if you want to restart the core after the update.

```sh
./install.sh -H 192.168.1.1 --skip-deps -y
```

Use the SSH installer to remove a script-based installation. This keeps `/etc/singetica`. Add `--purge` to remove that directory as well.

```sh
./install.sh -H 192.168.1.1 --uninstall -y
```

## Build a standalone installer

```sh
./install.sh --with-core ./sing-box-arm64 --pack singetica-installer.sh
scp singetica-installer.sh root@192.168.1.1:/tmp/
ssh root@192.168.1.1 'sh /tmp/singetica-installer.sh'
```

If the router already has a compatible core, omit `--with-core` when packing. The standalone script starts without a confirmation prompt. It accepts `--skip-deps`, `--restart`, `--no-start`, `--status`, `--uninstall`, `--purge`, and `--help`.

## Build the core and package

Core builds use Go 1.25.5 or later, `realpath -m`, and access to Go modules through the cache or network. The script builds `sing-box` 1.14.4 from the included archive with `with_quic,with_utls,with_clash_api,badlinkname,tfogo_checklinkname0`.

```sh
./build-core.sh arm64 ./sing-box-arm64
```

Package builds require apk-tools 3 with `mkpkg` and `fakeroot` when run as an unprivileged user. The variant that bundles a core targets `aarch64_cortex-a53`. Install a compatible core separately when using `noarch`.

```sh
./build.sh /path/to/apk ./luci-app-singetica_0.2.0-r1_aarch64_cortex-a53.apk ./sing-box-arm64
./build.sh /path/to/apk ./luci-app-singetica_0.2.0-r1_noarch.apk
```

Copy the package matching your router into `/tmp`. For example, run the following on the router to install the `noarch` package and start the service.

```sh
apk add --allow-untrusted /tmp/luci-app-singetica_0.2.0-r1_noarch.apk
/etc/init.d/singetica enable
/etc/init.d/singetica start
ubus call luci.singetica status '{"groups":false,"metrics":false}'
```

The package hook clears the LuCI menu cache and asks a running `rpcd` to reload. After replacing a bundled core through `apk`, restart a running service with `/etc/init.d/singetica restart`. [Package hook](../../packaging/post-install)

## Files on the router

| Location | Purpose |
| --- | --- |
| `/etc/init.d/singetica` | Service lifecycle and optional nftables DNS interception. |
| `/usr/libexec/singetica/` | Configuration preparation script and optional bundled core. |
| `/usr/share/ucode/singetica/` | Backend modules. |
| `/usr/share/rpcd/ucode/singetica.uc` | The `luci.singetica` RPC object. |
| `/usr/share/rpcd/acl.d/luci-app-singetica.json` | LuCI read and write permissions. |
| `/usr/share/luci/menu.d/luci-app-singetica.json` | Menu entry. |
| `/www/luci-static/resources/` | The LuCI view and its modules, styles, and icons. |
| `/etc/singetica/` | Persistent profile and subscription settings in `state.json`, the local Clash API token in `api.token`, and the core cache in `cache.db`. |
| `/var/run/singetica/` | Generated `config.json` and process ID in `core.pid`. |
