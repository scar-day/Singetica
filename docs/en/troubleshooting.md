# Troubleshooting

[Русский](../troubleshooting.md) · [English documentation](../../README.md)

## Another sing-box process prevents startup

The startup check looks for a `sing-box` process using a configuration other than `/var/run/singetica/config.json`. Find the process and identify the service that started it.

```sh
ps w | grep '[s]ing-box'
```

If you are switching from Forkop to Singetica, stop Forkop and disable its startup before starting Singetica.

```sh
/etc/init.d/forkop stop
/etc/init.d/forkop disable
/etc/init.d/singetica start
```

## Insufficient space in /overlay

The installer checks free space with a 512 KiB margin. If a compatible `/usr/bin/sing-box` is already available, install without `--with-core` or `--build-core`. Use the `noarch` variant if installing from an `.apk`. [Installation options](installation.md)

## No executable sing-box found

The service checks `/usr/libexec/singetica/sing-box` and `/usr/bin/sing-box` in that order. Install a compatible executable through your package manager or bundle one with the installer. Check for the `with_clash_api` build tag if the service starts but proxy groups and connection metrics are unavailable.

## A subscription is empty or returns an HTTP error

In **Subscriptions and JSON** (**Подписки и JSON**), choose a client preset if the provider expects a particular User-Agent. Open **UA / HWID ▾** to enter or generate an HWID if required. Press **Check subscription** (**Пинг / Проверить**) and inspect the HTTP status, latency, `Subscription-Userinfo`, and node preview. Import accepts up to 1,024 nodes and 768 KiB of response data.

## The core runs out of memory

The service sets `GOMEMLIMIT=24MiB` and `GOGC=50`. On routers with 128–256 MiB of RAM, check core RSS and open file descriptors in **Metrics** (**Метрики**). Remove rule sets you no longer use or close stale connections if they are contributing to memory use. [Service script](../../root/etc/init.d/singetica)

## The optional LAN DNS table is missing

The service loads `inet singetica_lan_dns` from `/etc/singetica/lan-dns.nft` if the generated configuration includes a `direct` inbound tagged `lan-dns` on port 1603 and the Clash API responds at `http://127.0.0.1:19091/version`. The service makes up to 12 requests, with a one-second timeout and a one-second pause after failed attempts.

```sh
nft list table inet singetica_lan_dns
cat /etc/singetica/lan-dns.nft
```

The AX3000T example handles port 53 with a `hijack-dns` rule inside TUN, so the separate table is optional for that profile. [AX3000T example](../../examples/lan-ax3000t.json)

## The LuCI menu is missing or the page shows an older version

Clear the menu and module caches, then restart `rpcd` on the router. Reload the page in the browser with Ctrl+Shift+R.

```sh
rm -rf /tmp/luci-indexcache /tmp/luci-modulecache
/etc/init.d/rpcd restart
```

## Check the service status

From your workstation, query the router over SSH.

```sh
./install.sh -H 192.168.1.1 --status
```

On the router, check that the RPC object is registered and request group data.

```sh
ubus -v list luci.singetica
ubus call luci.singetica status '{"groups":true,"metrics":false}'
```

| Status | What to check |
| --- | --- |
| `binary: false` | Check that a bundled or system core exists and is executable. |
| `binary: true`, `running: false` | Start the service in LuCI if you used `--no-start` or installed an `.apk`. If startup fails, check `exit_code` and the logs. |
| `running: true`, `pending: true` | The selected profile is saved. Click **Apply profile** (**Применить профиль**) when the current connections can be interrupted. |
| `running: true` with `api_error` | The process is running. Check the core log and the output of the `version` command for `with_clash_api`. |

After startup preparation generates `/var/run/singetica/config.json`, validate it using the same executable as the service.

```sh
core=/usr/libexec/singetica/sing-box
[ -x "$core" ] || core=/usr/bin/sing-box
"$core" version
"$core" check -D /etc/singetica -c /var/run/singetica/config.json
logread -e singetica
logread -e sing-box
```
