# Dashboard features

[Русский](../features.md) · [English documentation](../../README.md)

The header shows the core status, version, resident memory (RSS), uptime, and whether a saved profile is pending. Use it to start or stop the service, restart the core, or apply the saved profile. The screenshots use demonstration data and show the Russian interface. The tab names below include the labels you will see in LuCI.

## Overview (Обзор)

![Overview with live traffic, core status, and the active proxy group](../screenshots/overview.jpg)

See the current upload and download rates, session totals, open connections, core memory, and routing mode. The traffic chart shows up to 30 samples collected at three-second intervals while the tab is active. The page also shows the selected node and its latest known latency, and can send an ICMP ping from the router.

## Metrics (Метрики)

![Router CPU and memory alongside the traffic history](../screenshots/metrics.jpg)

Track router CPU usage, load average, memory, uptime, and temperature where available. Core metrics include RSS, Go heap, thread count, and open file descriptors. Traffic metrics break down active TCP and UDP connections and rank up to eight clients, outbounds, and matching rules per category by traffic volume. The history holds up to 60 samples and can be paused.

## Proxies (Прокси)

![Proxy group with three nodes and their measured latency](../screenshots/proxies.jpg)

Browse `Selector`, `URLTest`, and `Fallback` groups. Switch the active node in a `Selector` group without restarting the core. Search by name, sort by profile order, name, or latency, and hide timed-out nodes. Group tests measure HTTP latency sequentially. The default endpoint is `https://cp.cloudflare.com/generate_204`, and the timeout range is 500–10,000 ms. You can also add nodes manually or import a share link.

## Hosts (Хосты)

![LAN devices, IP addresses, connection counters, and rule controls](../screenshots/hosts.jpg)

- **LAN devices** combines DHCP leases, IPv4 neighbors on `br-lan`, and active connections. Assign a client rule by source IP or subnet and limit it by domain, port, TCP/UDP, or rule set.
- **Domains and IP rules** edits `route.rules`. Match by exact domain, suffix, keyword, regular expression, destination CIDR, source CIDR, port or range, protocol, network, DNS query type, or rule set. Available actions include `route`, `reject`, `sniff`, `hijack-dns`, and `route-options`.
- **Proxy hosts and groups** edits individual outbounds and group membership. The editor supports VLESS, VMess, Trojan, Shadowsocks, Hysteria2, SOCKS, and HTTP nodes, plus TLS, Reality, uTLS, WebSocket, gRPC, HTTP Upgrade, and HTTP transport where supported.

Changes go through `sing-box check`. Choose **Save** (**Сохранить**) to stage changes or **Save and apply** (**Сохранить и применить**) to restart the service after saving them.

## Rule sets (Геобазы)

![Rule-set catalog filtered to video and music](../screenshots/geobases.jpg)

Choose from 51 MetaCubeX and Forkop catalog entries, build a MetaCubeX URL by selecting `geosite` or `geoip` and entering a slug, or provide an external URL or a local path. Use `.srs` files for binary sets or `.json` files for source sets. Choose a refresh interval for remote sets. You can attach a route or reject policy, restrict it to LAN clients, and use FakeIP integration.

## Connections (Соединения)

![Two connections from the same client with different rules and outbound chains](../screenshots/connections.jpg)

Inspect up to 150 active connections. Filter by destination, client IP or hostname, matching rule, or outbound chain. Sort by traffic, start time, or destination. Use a connection to prefill a new routing rule, or close one connection or all connections.

## Ping and logs (Пинг и логи)

![ICMP results, proxy latency benchmark, and the sing-box log](../screenshots/diagnostics.jpg)

Ping an IPv4 or IPv6 host or a domain from the router. See packet loss, round-trip times, TTL, and raw output. The RPC accepts 1–6 packets and a timeout of 1–5 seconds. The group benchmark measures each node's HTTP latency. The log viewer reads 10–200 lines from `logread -e sing-box` and filters by level or text.

## Subscriptions and JSON (Подписки и JSON)

![Subscription check with an HTTP status and a preview of three nodes](../screenshots/subscriptions.jpg)

Import VLESS, VMess, Trojan, Shadowsocks, and Hysteria2 from plain-text or Base64 lists. You can also import sing-box JSON with an `outbounds` array or a top-level array of node objects. Import accepts up to 1,024 nodes and a response of up to 768 KiB. Choose one of 16 client presets or set a custom User-Agent and HWID headers. The check button shows HTTP status, latency, response size, `Subscription-Userinfo` when available, and a preview of up to 30 nodes.

The profile editor can format JSON, load a local file, and download the editor's contents. **Validate and save** runs `sing-box check` before storing the profile. Large profiles are uploaded in chunks. The profile limit is 768 KiB. Apply the profile from the header when the service is running, or start the service to load it. [First-run walkthrough](first-run.md)
