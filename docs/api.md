# Справочник RPC API (`ubus`)

[English](en/api.md)

Бэкенд регистрирует на шине `ubus` объект **`luci.singetica`** ([`root/usr/share/rpcd/ucode/singetica.uc`](../root/usr/share/rpcd/ucode/singetica.uc)). Все 19 методов разделены в ACL [`luci-app-singetica.json`](../root/usr/share/rpcd/acl.d/luci-app-singetica.json) на права `read` (6 методов) и `write` (13 методов).

Если обработчик обнаружил ошибку, он возвращает объект с полем `error`. Для скрипта, вызывающего `ubus call`, успешное завершение команды само по себе ещё не подтверждает результат операции. При проверке подписки или адреса читайте также `ok` и `status` в ответе метода.

```json
{ "error": "Текст ошибки" }
```

---

## Методы чтения (`read`)

### `status`

Возвращает состояние процесса `sing-box`. Если ядро работает, `pending: true` означает, что сохранённый профиль отличается от конфигурации запущенного процесса. Чтобы применить его, вызовите `service` с действием `restart`.

- **Параметры**:
  - `groups` (`bool`, по умолчанию `true`) — включать группы (`groups`), карту прокси (`proxies`) и историю задержек (`delays`).
  - `metrics` (`bool`, по умолчанию `true`) — включать счётчики трафика (`traffic`).
- **Ключи ответа**:
  - `running` (`bool`), `pid` (`int`), `rss_kib` (`int`), `uptime_sec` (`int`), `binary` (`bool`), `pending` (`bool`);
  - при остановленном ядре: `exit_code` (`int`, из `procd`);
  - при работающем ядре поля `version`, `mode` и запрошенные секции зависят от ответов Clash API. При ошибке чтения групп метод возвращает `api_error`. При ошибке чтения счётчиков он пропускает поле `traffic` (`upload_total`, `download_total`, `connections_count`, `memory_bytes`).

### `connections`

Список активных соединений из `/connections`, отсортированных по убыванию суммарного трафика (максимум 150 записей).

- **Параметры**: нет.
- **Ответ**: `{ upload_total, download_total, memory, total_count, connections }`.

### `rules`

Список активных правил маршрутизации из `/rules` (максимум 300 записей).

- **Параметры**: нет.
- **Ответ**: `{ total, rules }`.

### `hosts`

Список устройств локальной сети из `/tmp/dhcp.leases`, `ip -4 neigh show dev br-lan` и активных соединений Clash API.

- **Параметры**: нет.
- **Ответ**: `{ hosts: [{ ip, mac, hostname, state, active_conns, upload, download, source, online }] }`.

### `logs`

Последние строки системного журнала `sing-box` (`logread -e sing-box`).

- **Параметры**: `lines` (`int`, по умолчанию `80`, диапазон `10..200`).
- **Ответ**: `{ lines: string[] }`.

### `metrics`

Расширенная телеметрия роутера и процесса `sing-box`.

- **Параметры**: нет.
- **Ответ**:
  - `system`: `{ cpu: { total_ticks, idle_ticks }, loadavg, uptime_sec, temp_c, mem: { total_kib, avail_kib, used_kib, cached_kib } }`;
  - `process`: `{ pid, rss_kib, uptime_sec, threads, fds }` (или `null`, если ядро остановлено);
  - `traffic`: `{ upload_total, download_total, memory_bytes, connections_count, tcp_count, udp_count, by_outbound, by_client, by_rule }`. В каждой категории до восьми записей по объёму трафика активных соединений. Поле равно `null`, если ядро остановлено или запрос к Clash API завершился ошибкой.

---

## Методы записи и управления (`write`)

### `profile`

Чтение текущего профиля и сохранённых настроек подписки и маскировки.

- **Параметры**: нет.
- **Ответ**: `{ config: string, subscription: string, masquerade: object }`.

### `save`

Сохранение JSON-профиля с проверкой допустимых `source_ip_cidr`, санитизацией серверов outbound и валидацией через `sing-box check`. Максимальный размер — `786432` байт (768 КиБ).

- **Параметры**: `config` (`string` — JSON-текст).
- **Ответ**: `{ ok: true, stripped: number }`.

### `stage`

Загружает крупный профиль по частям в `/var/run/singetica/upload-<id>`. Начните с `offset: 0` и передавайте один `id` во всех частях. Для следующей части укажите число уже переданных **байтов UTF-8**. При `last: true` обработчик проверяет и сохраняет весь профиль так же, как `save`. При начале загрузки он удаляет временные файлы старше 180 секунд. Одновременно допускается до четырёх незавершённых загрузок.

- **Параметры**: `id` (`string`, 32 hex-символа), `offset` (`int`), `last` (`bool`), `config` (`string`).
- **Ответ**: `{ ok: true }` (для промежуточных чанков) или `{ ok: true, stripped }` (для последнего).

### `subscribe`

Загрузка подписки с учётом сохранённой маскировки/HWID и обновление `selector`-группы в профиле (до 1024 узлов, лимит ответа `786432` байт). Создаёт или заменяет узлы с префиксом `sub:`.

Метод заменяет список участников целевой группы и удаляет из профиля прежние узлы этой группы с префиксом `sub:`. Если прежний `default` присутствует в новом списке, группа сохранит его. В остальных случаях она получит первый импортированный узел. При конфликте тегов или ошибке `sing-box check` прежний профиль остаётся на диске.

Для исходного профиля импорт устанавливает `route.final` в тег группы. После первого сохранения через `save` или завершённый `stage` Singetica сохраняет выбранный пользователем `route.final` при следующих импортах. Для применения подписки к работающему ядру вызовите `service` с действием `restart`.

- **Параметры**:
  - `url` (`string` — HTTP/HTTPS URL, если пусто — используется сохранённый `subscription`);
  - `group` (`string` — целевая группа, по умолчанию `sub-selection`).
- **Ответ**: `{ ok: true, imported: number, skipped: number, group: string }`.

### `probe_subscription`

Предварительная проверка URL подписки с роутера (`curl` с текущими заголовками маскировки) без изменения сохранённого профиля.

- **Параметры**: `url` (`string`, опционально — берётся сохранённый URL).
- **Ответ**: `{ ok, reachable, status, latency_ms, size_bytes, userinfo, hosts_count, skipped, hosts, parse_error }` (массив `hosts` содержит превью до 30 узлов `{ tag, type, server, port }`).

### `check_url`

HTTP HEAD/redirect-проверка доступности URL (используется конструктором геобаз и проверкой ссылок).

- **Параметры**: `url` (`string`), `use_masquerade` (`bool`, по умолчанию `false`).
- **Ответ**: `{ ok: bool, status: int, size_bytes: int|null, userinfo: string|null }`.

### `masquerade`

Сохранение параметров клиентской маскировки и HWID-заголовков (`User-Agent`, `x-hwid`, `x-device-os`, `x-ver-os`, `x-device-model`, `utls_fp`). При `apply_to_nodes: true` и `utls_fp != 'keep'` обновляет `tls.utls.fingerprint` у TLS-узлов профиля и запускает `sing-box check`.

- **Параметры**: `preset`, `user_agent`, `send_hwid`, `hwid`, `device_os`, `ver_os`, `device_model`, `utls_fp`, `apply_to_nodes`.
- **Ответ**: `{ ok: true, masquerade: object, updated_nodes: int }`.

### `parse_link`

Серверный парсер одиночной share-ссылки (`vless://`, `vmess://`, `trojan://`, `ss://`, `hy2://`, `hysteria2://`) в JSON-объект outbound `sing-box`.

- **Параметры**: `link` (`string`).
- **Ответ**: `{ ok: true, node: object }`.

### `service`

Управление службой `/etc/init.d/singetica`. Перед `start` / `restart` проверяет, не занято ли ядро сторонним процессом `sing-box`.

- **Параметры**: `action` (`"start"` | `"stop"` | `"restart"`).
- **Ответ**: `{ ok: true }`.

### `select`

Переключение активного узла в группе `Selector` через Clash API (`PUT /proxies/<group>`).

- **Параметры**: `group` (`string`), `node` (`string`).
- **Ответ**: `{ ok: true }`.

### `delay`

Измерение HTTP-задержки отдельного узла через Clash API (`/proxies/<node>/delay`).

- **Параметры**: `node` (`string`), `url` (`string`, по умолчанию `https://cp.cloudflare.com/generate_204`), `timeout` (`int`, мс, по умолчанию `4000`, диапазон `500..10000`).
- **Ответ**: `{ delay: int }` (ответ Clash API).

### `close_connection`

Закрытие одного соединения по ID или всех активных соединений сразу.

- **Параметры**: `id` (`string`, ID соединения или `"all"` / пустая строка для закрытия всех).
- **Ответ**: `{ ok: true }`.

### `ping`

Запуск ICMP Ping с роутера (`/bin/ping`, при наличии `:` в адресе — с флагом `-6`).

- **Параметры**: `target` (`string` — домен или IP), `count` (`int`, `1..6`, по умолчанию `3`), `timeout` (`int`, `1..5` с, по умолчанию `2`).
- **Ответ**: `{ ok, target, ip, transmitted, received, loss_pct, min_ms, avg_ms, max_ms, replies, raw }`.

---

## Примеры вызова из терминала роутера

```sh
# Краткий статус службы
ubus call luci.singetica status '{"groups":false,"metrics":false}'

# Обнаруженные устройства LAN
ubus call luci.singetica hosts '{}'

# Проверка подписки перед загрузкой
ubus call luci.singetica probe_subscription '{"url":"https://example.com/sub"}'

# Перезапуск службы
ubus call luci.singetica service '{"action":"restart"}'
```
