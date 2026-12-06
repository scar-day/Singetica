# RPC API reference (`ubus`)

[Русский](../api.md) · [English documentation](../../README.md)

The backend registers 19 methods on `luci.singetica`. The LuCI ACL assigns six methods to `read` and 13 to `write`. [RPC entry point](../../root/usr/share/rpcd/ucode/singetica.uc) · [ACL configuration](../../root/usr/share/rpcd/acl.d/luci-app-singetica.json)

Handlers return an object containing `error` when an operation fails. Scripts should inspect the response even when `ubus call` exits successfully. When checking a subscription or URL, inspect the returned `ok` and `status` fields as well.

```json
{ "error": "Error message" }
```

## Read methods

### `status`

Returns process status. Optional booleans `groups` and `metrics` default to `true`. They request group information and traffic counters, respectively.

- Base fields include `running`, `pid`, `rss_kib`, `uptime_sec`, `binary`, and `pending`. When the core is stopped, `exit_code` may be available from `procd`.
- When the core is running, successful Clash API calls supply `version`, `mode`, `groups`, `proxies`, `delays`, and `traffic` as applicable. A group lookup failure returns `api_error`. A failed counter lookup omits `traffic`, whose fields are `upload_total`, `download_total`, `connections_count`, and `memory_bytes`.
- `pending: true` indicates that the saved profile differs from the running configuration. Apply it with `service` and `restart`.

### `connections`

Takes no parameters. Returns `{ upload_total, download_total, memory, total_count, connections }`. The connection array contains up to 150 active entries in descending order of total traffic.

### `rules`

Takes no parameters. Returns `{ total, rules }` with up to 300 active routing rules.

### `hosts`

Takes no parameters. Returns `{ hosts: [{ ip, mac, hostname, state, active_conns, upload, download, source, online }] }`. The sources include DHCP leases, `ip -4 neigh show dev br-lan`, and active connections.

### `logs`

Accepts integer `lines` from 10 to 200, with a default of 80. Returns `{ lines: string[] }` from `logread -e sing-box`.

### `metrics`

Takes no parameters and returns three sections.

- `system` contains `cpu: { total_ticks, idle_ticks }`, `loadavg`, `uptime_sec`, `temp_c`, and `mem: { total_kib, avail_kib, used_kib, cached_kib }`.
- `process` contains `{ pid, rss_kib, uptime_sec, threads, fds }`, or is `null` when the core is stopped.
- `traffic` contains `{ upload_total, download_total, memory_bytes, connections_count, tcp_count, udp_count, by_outbound, by_client, by_rule }`. Each ranking contains up to eight entries by active connection traffic. This section is `null` when the core is stopped or the Clash API request fails.

## Write and control methods

### `profile`

Takes no parameters. Returns `{ config: string, subscription: string, masquerade: object }` for the currently saved profile and subscription settings.

### `save`

Accepts `config` as a JSON string up to 786,432 bytes (768 KiB). It checks `source_ip_cidr`, filters invalid outbound server addresses, and validates the result with `sing-box check`. Returns `{ ok: true, stripped: number }`.

### `stage`

Accepts `id` (32 hex characters), `offset` (integer), `last` (boolean), and `config` (string chunk). Start with `offset: 0` and reuse the same ID. Each subsequent offset is the count of **UTF-8 bytes** already sent. The final request sets `last: true` and uses the same validation as `save`. Starting an upload clears staging files older than 180 seconds. Up to four uploads may be in progress.

Returns `{ ok: true }` for intermediate chunks and `{ ok: true, stripped }` for the last chunk.

### `subscribe`

Accepts `url` (HTTP or HTTPS, defaults to the stored subscription URL when empty) and `group` (defaults to `sub-selection`). Applies saved client settings, downloads up to 768 KiB, and imports up to 1,024 nodes. Imported tags use the `sub:` prefix.

The method replaces the selector membership and removes that group's old `sub:` nodes. It keeps the old default if the tag survives, otherwise it selects the first imported node. A tag conflict or failed validation leaves the previous profile on disk.

For the initial profile, import sets `route.final` to the group tag. After the first `save` or completed `stage`, later imports preserve the configured fallback route. Restart the service to apply the updated profile. Returns `{ ok: true, imported: number, skipped: number, group: string }`.

### `probe_subscription`

Accepts optional `url` and falls back to the saved URL. Makes a preview request from the router with the saved client headers and leaves the saved profile intact. Returns `{ ok, reachable, status, latency_ms, size_bytes, userinfo, hosts_count, skipped, hosts, parse_error }`. The `hosts` array previews up to 30 entries with `{ tag, type, server, port }`.

### `check_url`

Accepts `url` and optional boolean `use_masquerade`, which defaults to `false`. Uses HTTP HEAD and follows redirects. Returns `{ ok: bool, status: int, size_bytes: int|null, userinfo: string|null }`.

### `masquerade`

Accepts `preset`, `user_agent`, `send_hwid`, `hwid`, `device_os`, `ver_os`, `device_model`, `utls_fp`, and `apply_to_nodes`. Stores the client settings. When `apply_to_nodes` is true and `utls_fp` is different from `keep`, it updates `tls.utls.fingerprint` on TLS-enabled outbounds and runs profile validation when nodes change. Returns `{ ok: true, masquerade: object, updated_nodes: int }`.

### `parse_link`

Accepts `link` and converts a `vless://`, `vmess://`, `trojan://`, `ss://`, `hy2://`, or `hysteria2://` share link into a sing-box outbound. Returns `{ ok: true, node: object }`.

### `service`

Accepts `action` as `start`, `stop`, or `restart`. The start and restart operations check for another running `sing-box` process. Returns `{ ok: true }` on success.

### `select`

Accepts `group` and `node` as strings. Switches the active selector node through `PUT /proxies/<group>` and returns `{ ok: true }`.

### `delay`

Accepts `node`, optional `url` (defaults to `https://cp.cloudflare.com/generate_204`), and optional integer `timeout` in milliseconds (500–10,000, default 4,000). Measures HTTP latency through the selected node and returns `{ delay: int }`.

### `close_connection`

Accepts `id` as a connection ID, `all`, or an empty string. The last two values close every active connection. Returns `{ ok: true }`.

### `ping`

Accepts `target` (IP address or hostname), `count` (1–6, default 3), and `timeout` (1–5 seconds, default 2). Runs `/bin/ping` on the router, using `-6` when the target contains a colon. Returns `{ ok, target, ip, transmitted, received, loss_pct, min_ms, avg_ms, max_ms, replies, raw }`.

## Examples from the router shell

```sh
ubus call luci.singetica status '{"groups":false,"metrics":false}'
ubus call luci.singetica hosts '{}'
ubus call luci.singetica probe_subscription '{"url":"https://example.com/sub"}'
ubus call luci.singetica service '{"action":"restart"}'
```
