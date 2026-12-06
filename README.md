# Singetica

[Русский](README.ru.md) · English

Singetica is a LuCI dashboard for managing `sing-box` on OpenWrt. Use it to update subscriptions, route traffic by device or domain, and inspect active connections to see which rule matched and which proxy carried the traffic.

## Documentation

- [Installation and updates](docs/en/installation.md) covers dependencies, core builds, the standalone installer, and the `.apk` package.
- [First run](docs/en/first-run.md) walks through loading a TUN profile and verifying a LAN device's route.
- [Dashboard features](docs/en/features.md) covers subscriptions, proxy groups, device rules, rule sets, and metrics.
- [Troubleshooting](docs/en/troubleshooting.md) covers startup, DNS, subscription, and storage issues.
- [Architecture](docs/en/architecture.md) describes the LuCI and ucode modules, profile storage, and service lifecycle.
- [RPC API reference](docs/en/api.md) lists the `luci.singetica` methods, access permissions, and example `ubus` calls.

[sing-box core license](SING-BOX-LICENSE)
