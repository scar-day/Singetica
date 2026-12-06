# Архитектура Singetica

[English](en/architecture.md)

Singetica работает поверх стандартного стека OpenWrt (`LuCI` → `uhttpd`/`rpcd` → `ubus` → `ucode` → `sing-box` + `procd`) без сторонних веб-серверов, Node.js на роутере или отдельных демонов панели.

## Поток данных и управление

```text
Браузер (LuCI JS view/singetica.js + модули)
  │  RPC (HTTPS/HTTP к LuCI → rpcd + ACL luci-app-singetica)
  ▼
ubus: luci.singetica (/usr/share/rpcd/ucode/singetica.uc)
  ├──► ucode-модули (/usr/share/ucode/singetica/*.uc)
  │      ├── Clash API (127.0.0.1:19091, Bearer из /etc/singetica/api.token)
  │      ├── Состояние (/etc/singetica/state.json, cache.db)
  │      ├── Валидация (`sing-box check -D /etc/singetica`)
  │      ├── Сетевые проверки (`curl`, `/bin/ping`, `/tmp/dhcp.leases`, `ip -4 neigh`)
  │      └── Системные метрики (`/proc/stat`, `/proc/meminfo`, `/proc/loadavg`, `/sys/class/thermal`)
  │
  └──► /etc/init.d/singetica (procd, START=98)
         ├── /usr/libexec/singetica/prepare.uc → /var/run/singetica/config.json
         ├── sing-box run -D /etc/singetica -c /var/run/singetica/config.json
         │     (GOMEMLIMIT=24MiB, GOGC=50)
         └── service_started(): загрузка /etc/singetica/lan-dns.nft (таблица inet singetica_lan_dns)
```

---

## Структура модулей

### Бэкенд (`root/usr/share/ucode/singetica/`)

| Файл | Назначение |
| --- | --- |
| `config.uc` | Константы путей и лимитов (`clip = 786432`), атомарная запись (`mkdtemp` + `chmod 0600` + `rename`), дефолтный профиль, инъекция `clash_api` и `cache_file`, поиск конфликтующих процессов `sing-box`, `prepareRun()` |
| `subscription.uc` | Парсер share-ссылок (`vless`, `vmess`, `trojan`, `shadowsocks`, `hysteria2`), Base64/JSON-подписок, валидация хостов серверов |
| `profile.uc` | Валидация `profile` (`source_ip_cidr`, `sing-box check`), санитизация outbound-серверов, хранение и применение настроек маскировки и HWID, чанковая загрузка `stageProfile()` |
| `remote.uc` | Импорт подписок (`importSubscription`), парсинг одиночных ссылок, HTTP HEAD/redirect-проверка URL (`checkUrl`) и предпроверка подписок (`probeSubscription`) |
| `clash.uc` | HTTP-клиент к `127.0.0.1:19091`, сбор статуса и PID/RSS процесса, выбор узла в группе, HTTP-замеры задержек, список и закрытие соединений, список правил |
| `hosts.uc` | Агрегация LAN-устройств из `/tmp/dhcp.leases`, таблицы ARP (`ip -4 neigh show dev br-lan`) и активных соединений Clash API |
| `metrics.uc` | Чтение CPU/RAM/Load/Uptime/Thermal роутера, потоков и FD процесса `sing-box`, агрегация топ-8 клиентов, outbound-узлов и правил |
| `tools.uc` | Запуск/остановка/перезапуск через `/etc/init.d/singetica`, обёртка над `/bin/ping` и чтение `logread -e sing-box` |

Точка входа RPC: [`root/usr/share/rpcd/ucode/singetica.uc`](../root/usr/share/rpcd/ucode/singetica.uc) регистрирует объект `luci.singetica` с 19 методами и единым обработчиком ошибок (`error`).

Скрипт подготовки запуска: [`root/usr/libexec/singetica/prepare.uc`](../root/usr/libexec/singetica/prepare.uc) вызывается из `init.d` до старта `procd`-экземпляра.

### Фронтенд (`root/www/luci-static/resources/`)

Корневой модуль: [`view/singetica.js`](../root/www/luci-static/resources/view/singetica.js) (подключает CSS-таблицы с версией `CSS_VER = '0.3.1'`, управляет циклом опроса `poll.add` раз в 3 секунды и монтирует 8 представлений).

| Каталог / файл | Назначение |
| --- | --- |
| `singetica/core/rpc.js` | Декларации `rpc.declare` для всех 19 методов `luci.singetica`, автоматическое разбиение профилей > 8192 символов на чанки через `stage` |
| `singetica/core/dom.js` | Создание DOM-элементов, уведомления LuCI, сохранение фокуса при перерисовке (`replacePreservingFocus`), модальные окна, адаптация темы `syncHostTheme()` / `watchHostTheme()` |
| `singetica/core/format.js` | Форматирование байтов, скорости, аптайма, CIDR, имён и классов задержки |
| `singetica/core/icons.js` | Встроенные SVG-иконки UI и логотип Singetica |
| `singetica/core/profile.js` | Иммутабельные операции над JSON-профилем (группы, правила LAN/доменов, узлы, геобазы) |
| `singetica/data/geobases.js` | Каталог из 51 геобазы (MetaCubeX и Forkop) и 9 категорий фильтрации |
| `singetica/data/presets.js` | 16 клиентских пресетов маскировки (UA, HWID, OS, модель, uTLS) и генератор 16-байтного hex HWID |
| `singetica/ui/charts.js` | Лёгкие SVG-графики трафика и системных метрик без внешних библиотек |
| `singetica/modals/{lan_host,route_rule,proxy_node}.js` | Модальные редакторы для LAN-устройств, правил маршрутизации и прокси-узлов |
| `singetica/views/*.js` | Независимые контроллеры для всех 8 вкладок (`overview`, `metrics`, `proxies`, `hosts`, `geobases`, `connections`, `diagnostics`, `subscriptions`) |
| `singetica/styles/{theme,base,components,views,responsive}.css` | Темизация, сетки, компоненты, стили вкладок и адаптив под `<= 900px` / `<= 640px` |

---

## Жизненный цикл профиля и службы

1. Редакторы LuCI отправляют профиль через `save` или `stage`. Обработчик в `profile.uc` проверяет кандидат командой `sing-box check` во временном каталоге и записывает результат в `/etc/singetica/state.json`. Для импорта подписки служит отдельный метод `subscribe` в `remote.uc`. Он обновляет узлы в сохранённом профиле и вызывает ту же проверку перед записью.
2. При опросе `status` модуль `clash.uc` сравнивает содержимое `/var/run/singetica/config.json` с конфигурацией, которую он получил бы из сохранённого профиля и текущего токена. Если ядро работает и конфигурации различаются, LuCI получает `pending: true` и показывает кнопку **Применить профиль**.
3. При старте или перезапуске службы `/etc/init.d/singetica` запускает `prepare.uc`, который:
   - проверяет наличие исполняемого ядра (`/usr/libexec/singetica/sing-box`, затем `/usr/bin/sing-box`);
   - убеждается, что не запущен сторонний процесс `sing-box` с другим конфигом;
   - при необходимости генерирует 32-байтный (64 hex-символа) `api.token` из `/dev/urandom` с правами `0600`;
   - записывает в `/var/run/singetica/config.json` профиль с принудительным `clash_api` на `127.0.0.1:19091` и `cache_file` в `/etc/singetica/cache.db`.
4. После запуска ядра `service_started()` до 12 раз с интервалом в 1 секунду опрашивает `/version` через Clash API и при наличии в конфиге `lan-dns` (`type: "direct"`, `listen_port: 1603`) и файла `/etc/singetica/lan-dns.nft` загружает nftables-таблицу `inet singetica_lan_dns`. При остановке службы таблица удаляется.

---

## Адаптация под темы OpenWrt и мобильные экраны

- Модуль `core/dom.js` (`syncHostTheme` и `watchHostTheme`) определяет активную тему LuCI по `L.env.media_base` и CSS-переменным (`proton2025`, `bootstrap`, `argon`, `openwrt2020`, `material` или `generic`) и цветовую схему (`light` / `dark`) по `data-theme`, `data-darkmode`, вычисленной яркости фона `body` и `prefers-color-scheme`.
- Результаты выставляются в атрибуты `data-sg-theme` и `data-sg-scheme` на `<html>` и отслеживаются через `MutationObserver`, поэтому панель автоматически подстраивается под переключение светлой/тёмной темы.
- Таблица `styles/responsive.css` перестраивает сетку прокси и контролы на ширине `<= 900px` и `<= 640px`, переводит навигацию вкладок в горизонтальный скролл и учитывает `prefers-reduced-motion: reduce`.

---

## Ограничения и модель безопасности

- **ACL LuCI**: чтение телеметрии и списков вынесено в read-права, любые мутации профиля, подписки и управление службой — в write-права ([`luci-app-singetica.json`](../root/usr/share/rpcd/acl.d/luci-app-singetica.json)).
- **Clash API**: слушает только `127.0.0.1:19091` и требует заголовок `Authorization: Bearer <token>`. Токен хранится в `/etc/singetica/api.token` с правами `0600` (каталоги `/etc/singetica` и `/var/run/singetica` создаются с правами `0700`).
- **Лимиты и фильтрация входных данных**:
  - максимальный размер скачиваемого ответа подписки и сохраняемого профиля — **786 432 байта (768 КиБ)**;
  - максимум **1024 узла** на подписку, запрещены петлевые/зарезервированные адреса серверов (`localhost`, `127.0.0.0/8`, `0.0.0.0/8`, `169.254.0.0/16`, `224.0.0.0/4`, `::`, `::1`);
  - валидация `source_ip_cidr` в правилах маршрутизации;
  - для `curl` принудительно ограничены протоколы (`--proto "=https,http"`, `--proto-redir "=https,http"`) и количество редиректов (`--max-redirs 4`).
