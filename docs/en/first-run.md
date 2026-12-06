# First run and LAN routing

[Русский](../first-run.md) · [English documentation](../../README.md)

On first launch, Singetica uses a local `mixed` inbound at `127.0.0.1:17890` with the `direct` outbound. To route traffic from devices behind the router, start with the AX3000T example. It passes traffic from `br-lan` through the `singetica0` TUN interface. The `youtube` rule set sends matching traffic to `sub-selection`. The remaining traffic uses `route.final`, which is set to `direct`. [AX3000T example profile](../../examples/lan-ax3000t.json)

## Prepare the profile

1. Open **Services → Singetica → Subscriptions and JSON** (**Подписки и JSON**). Click **Download .json** (**Скачать .json**) and keep the exported profile in a safe place. The editor can contain proxy credentials.
2. On the router, check the LAN interface and the available TUN device. The example uses nftables for `auto_redirect` and needs access to the remote URL of the `youtube` rule set.

   ```sh
   ubus call network.interface.lan status
   ls -l /dev/net/tun
   ip addr show
   ```

3. Click **Upload file** (**Загрузить файл**) and select `examples/lan-ax3000t.json`. Match `inbounds[0].include_interface` to the LAN interface's `l3_device` and verify that `172.30.255.0/30` and `fdfe:dcba:9876::/126` are available on your network.
4. Click **Validate and save** (**Проверить и сохранить**). If the running core still uses the previous configuration, the header shows **Pending profile** (**Есть неприменённый профиль**).

![The AX3000T JSON profile showing the TUN interface, LAN bridge, and save button](../screenshots/profile.jpg)

## Import nodes and apply the profile

1. On **Подписки и JSON**, enter your subscription URL and keep the group name `sub-selection`. Click **Check subscription** (**Пинг / Проверить**) to preview the proxy nodes.
2. Click **Load subscription** (**Загрузить подписку**). The imported nodes replace the initial `direct` member of `sub-selection`. The saved example still routes unmatched traffic through `direct`.
3. Click **Apply profile** (**Применить профиль**) to restart the core and load the changes. This interrupts its current connections. If the service is stopped, click **Start** (**Запустить**). In **Proxies** (**Прокси**), select a node in `sub-selection`. Changes within a selector group take effect without restarting the core.

![Demonstration subscription check with three nodes](../screenshots/subscriptions.jpg)

## Verify from a LAN device

Open YouTube on a device that uses this router as its gateway. In **Connections** (**Соединения**), filter by the device's IP address. Find a new connection to a domain in the `youtube` rule set, then check **Rule** (**Правило**) and **Chain / Proxy** (**Цепочка / Прокси**). Open a site outside the rule set to check that its connection uses `direct`.

![Two connections from the demonstration client, one via the selected proxy and one via direct](../screenshots/connections.jpg)

On the router, check the service and the TUN interface.

```sh
ubus call luci.singetica status '{"groups":true,"metrics":false}'
ip link show dev singetica0
```

Look for `running: true`, `pending: false`, and the selected node in the `now` field of `sub-selection`. If startup fails, check `logread -e sing-box`. [Troubleshooting](troubleshooting.md)

## Restore the previous profile

On **Подписки и JSON**, upload your saved JSON copy and click **Проверить и сохранить**. Then click **Применить профиль** or **Запустить**, depending on whether the service is running. The export contains the profile's inbounds, outbounds, and rules. Singetica stores the subscription URL and client settings separately in `/etc/singetica/state.json`.
