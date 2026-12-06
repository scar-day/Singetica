# Architecture

[Русский](../architecture.md) · [English documentation](../../README.md)

Singetica runs on the OpenWrt stack. The browser loads the LuCI view and calls `luci.singetica` through `rpcd` and `ubus`. The ucode backend handles profile storage and validation, reads router statistics, and sends requests to the local Clash API. OpenWrt's `procd` manages the `sing-box` process.

```text
LuCI in the browser
  └─ uhttpd / rpcd / ubus (luci.singetica)
       ├─ ucode modules
       │    ├─ Saved state and profile validation
       │    ├─ Router and process metrics
       │    └─ Clash API on 127.0.0.1:19091
       └─ /etc/init.d/singetica (procd)
            ├─ prepare.uc → /var/run/singetica/config.json
            ├─ sing-box run -D /etc/singetica -c /var/run/singetica/config.json
            └─ Optional nftables table for LAN DNS interception
```

## Backend modules

| Module | Responsibility |
| --- | --- |
| `config.uc` | Paths, limits, default profile, atomic writes, launch configuration, Clash API token, and detection of conflicting processes. |
| `subscription.uc` | Share-link parsing, plain-text/Base64/JSON subscription parsing, and validation of server hostnames and addresses. |
| `profile.uc` | Profile validation, filtering of invalid outbounds, client settings, and staged uploads. |
| `remote.uc` | Subscription import and preview, share-link parsing through RPC, and HTTP URL checks. |
| `clash.uc` | Process status and Clash API calls for groups, latency, connections, and routing rules. |
| `hosts.uc` | LAN devices from DHCP leases, IPv4 neighbors on `br-lan`, and active connections. |
| `metrics.uc` | Router and process telemetry, and traffic rankings by client, outbound, and rule. |
| `tools.uc` | Service actions, ICMP ping, and system log reads. |

The RPC entry point registers 19 methods and wraps handler failures in an `error` field. [ucode modules](../../root/usr/share/ucode/singetica/) · [RPC entry point](../../root/usr/share/rpcd/ucode/singetica.uc) · [API reference](api.md)

## Frontend modules

| Path under `root/www/luci-static/resources/` | Responsibility |
| --- | --- |
| `view/singetica.js` | Mounts all eight tabs, loads CSS, and polls live views at three-second intervals. |
| `singetica/core/rpc.js` | LuCI RPC calls and chunked profile uploads. |
| `singetica/core/dom.js` | DOM helpers, notifications, focus preservation, dialogs, and LuCI theme detection. |
| `singetica/core/format.js`, `core/icons.js` | Formatting helpers and SVG icons. |
| `singetica/core/profile.js` | Operations for groups, nodes, LAN and domain rules, and rule sets. |
| `singetica/data/` | Rule-set catalog and client presets. |
| `singetica/ui/charts.js` | SVG traffic and system charts. |
| `singetica/modals/` | Editors for LAN devices, routing rules, and proxy nodes. |
| `singetica/views/`, `singetica/styles/` | Individual tab controllers and CSS. |

The DOM module detects the LuCI theme and color scheme and updates the page's `data-sg-theme` and `data-sg-scheme` attributes. The stylesheet adjusts the layout at 900 px and 640 px, allows horizontal scrolling in the tab strip, and honors reduced-motion preferences. [LuCI view](../../root/www/luci-static/resources/view/singetica.js) · [Interface modules](../../root/www/luci-static/resources/singetica/)

## Profile and service lifecycle

1. The LuCI editors upload profiles through `save` or `stage`. The backend validates the candidate with `sing-box check -D /etc/singetica` using a temporary file, then writes `/etc/singetica/state.json`. Subscription import updates the saved outbounds and uses the same validation before writing.
2. While the core is running, `status` compares the generated configuration for the saved profile and current token with `/var/run/singetica/config.json`. A difference sets `pending: true` and LuCI shows **Apply profile**.
3. At startup, `prepare.uc` prefers the bundled executable, checks for a conflicting `sing-box` process, creates a token from 32 random bytes when needed, and writes the runtime config. The config binds the Clash API to `127.0.0.1:19091` and the cache to `/etc/singetica/cache.db`. The service sets `GOMEMLIMIT=24MiB` and `GOGC=50`.
4. If the config defines a `direct` inbound tagged `lan-dns` on port 1603 and `/etc/singetica/lan-dns.nft` exists, the startup hook checks the Clash API before loading `inet singetica_lan_dns`. Stopping the service removes that table. [DNS troubleshooting](troubleshooting.md)

## Access and limits

Read access covers status, metrics, hosts, connections, rules, and logs. Profile access, changes to configuration, and control or diagnostic operations use the write ACL. Clash API calls use the bearer token stored in `/etc/singetica/api.token` with mode `0600`. The configuration and runtime directories are created with mode `0700`.

The profile and subscription response limits are 768 KiB. Each import accepts up to 1,024 nodes. The backend checks `source_ip_cidr` values and filters malformed or disallowed proxy server addresses. Subscription and URL checks use HTTP or HTTPS and follow up to four redirects. [LuCI ACL](../../root/usr/share/rpcd/acl.d/luci-app-singetica.json)
