# Установка и развёртывание

[English](en/installation.md)

## Требования

### На роутере (OpenWrt)

- OpenWrt с LuCI (`luci-base`) и `rpcd`. Для установки нужны права `root` на роутере
- Пакеты: `rpcd-mod-ucode`, `ucode-mod-fs`, `ucode-mod-ubus`, `curl`, `ca-bundle`
- Для установки зависимостей скрипт ищет `apk`, затем `opkg`
- Ядро `sing-box` с поддержкой `with_clash_api` (рекомендуется также `with_quic,with_utls`) — может быть установлено отдельно в `/usr/bin/sing-box` или встроено в `/usr/libexec/singetica/sing-box`
- Для перехвата локального DNS: `nft` (`nftables`) при наличии `lan-dns` inbound

Установщик на роутере ([`scripts/router-setup.sh`](../scripts/router-setup.sh)) проверяет свободное место в `/overlay` с запасом **512 КиБ** (при замене существующего `/usr/libexec/singetica/sing-box` размер старого бинарника учитывается).

### На рабочей машине (для `install.sh` / сборки)

- POSIX `sh`, `tar`, `gzip`, `ssh`, `node` (опционально для локальной проверки синтаксиса JS перед отправкой)
- Для сборки ядра нужны Go 1.25.5 или новее (версия в `go.mod` из архива `upstream/sing-box-1.14.4.tar.gz`), `realpath -m` и доступ к модулям Go через кеш или сеть
- Для сборки `.apk` нужны `apk-tools` версии 3 с командой `mkpkg` и, при запуске от обычного пользователя, `fakeroot`

---

## Способ 1. Установка по SSH (`install.sh`)

Скрипт [`install.sh`](../install.sh) проверяет JS-файлы панели (если установлен `node`), упаковывает `root/` и запускает [`scripts/router-setup.sh`](../scripts/router-setup.sh) на роутере по SSH через мультиплексированное соединение (`ControlMaster=auto`).

### Быстрый запуск

```sh
./install.sh -H 192.168.1.1 -y
```

После установки панель доступна по адресу:
`http://<IP-роутера>/cgi-bin/luci/admin/services/singetica` (меню **Services → Singetica**).

### Примеры сценариев

```sh
# Установка со сборкой статического ядра arm64 (CGO_ENABLED=0)
./install.sh -H 192.168.1.1 --build-core arm64 -y

# Установка с готовым локальным бинарником sing-box
./install.sh -H 192.168.1.1 --with-core ./sing-box-arm64 -y

# Обновление только файлов панели без проверки зависимостей opkg/apk
./install.sh -H 192.168.1.1 --skip-deps -y

# Обновление и принудительный перезапуск sing-box
./install.sh -H 192.168.1.1 --skip-deps --restart -y

# Проверка статуса установленной панели и службы
./install.sh -H 192.168.1.1 --status

# Удаление панели с сохранением профиля (/etc/singetica)
./install.sh -H 192.168.1.1 --uninstall -y

# Полное удаление панели вместе с профилем и токеном
./install.sh -H 192.168.1.1 --uninstall --purge -y
```

### Полный список флагов `install.sh`

| Флаг | Описание |
| --- | --- |
| `-H`, `--host <адрес>` | IP-адрес или хост роутера (используется текущим действием) |
| `-u`, `--user <имя>` | Пользователь SSH (по умолчанию `root`) |
| `-P`, `--port <порт>` | Порт SSH (по умолчанию `22`) |
| `-i`, `--identity <файл>` | Приватный ключ SSH |
| `-y`, `--yes` | Не запрашивать подтверждение |
| `--with-core <путь>` | Включить указанный бинарник `sing-box` в пакет как `/usr/libexec/singetica/sing-box` |
| `--build-core <арх>` | Собрать `sing-box` перед установкой (`arm64` или `amd64`) |
| `--skip-deps` | Пропустить установку системных пакетов через `apk`/`opkg` |
| `--restart` | Перезапустить работающий `sing-box` после установки (при обновлении только UI/ucode без замены ядра служба по умолчанию не рвёт соединения) |
| `--no-start` | Пропустить запуск в конце установки. Установщик включает автозагрузку и перезапускает `rpcd`. При замене встроенного ядра он останавливает прежний процесс |
| `--status` | Показать архитектуру, менеджер пакетов, место в `/overlay`, версию ядра, PID, состояние таблицы DNS и ответ RPC `status`, если объект зарегистрирован |
| `--uninstall` | Удалить файлы Singetica с роутера |
| `--purge` | При `--uninstall` удалить также `/etc/singetica`. Рабочий каталог `/var/run/singetica` установщик удаляет при любом удалении панели |
| `--pack <файл.sh>` | Собрать самораспаковывающийся `.sh`-установщик для роутера без запуска SSH |
| `-h`, `--help` | Показать справку |

---

## Способ 2. Автономный скрипт для роутера (`--pack`)

На рабочей машине соберите один файл и перенесите его на роутер, например по SCP или на USB-накопителе. Для установки с уже имеющимся на роутере ядром достаточно `./install.sh --pack singetica-installer.sh`. Вариант со встроенным ядром можно собрать и запустить так.

```sh
./install.sh --with-core ./sing-box-arm64 --pack singetica-installer.sh
scp singetica-installer.sh root@192.168.1.1:/tmp/
ssh root@192.168.1.1 'sh /tmp/singetica-installer.sh && rm -f /tmp/singetica-installer.sh'
```

Автономный скрипт начинает установку без запроса подтверждения. Параметры для роутера передавайте при запуске собранного файла.

| Параметры автономного скрипта | Действие |
| --- | --- |
| `--skip-deps` | Пропустить проверку и установку зависимостей |
| `--restart`, `--no-start` | Перезапустить ядро или пропустить его запуск в конце установки |
| `--status` | Показать состояние на этом роутере |
| `--uninstall` | Удалить панель с сохранением `/etc/singetica` |
| `--uninstall --purge` | Удалить панель и её постоянное состояние |
| `-h`, `--help` | Показать встроенную справку |

---

## Способ 3. Сборка ядра и `.apk`-пакета

### Сборка ядра `sing-box`

Скрипт [`build-core.sh`](../build-core.sh) распаковывает `upstream/sing-box-1.14.4.tar.gz` и собирает статический бинарник с тегами `with_quic,with_utls,with_clash_api,badlinkname,tfogo_checklinkname0`:

```sh
./build-core.sh arm64 ./sing-box-arm64
```

Поддерживаемые архитектуры: `arm64`, `amd64`.

### Сборка пакета `luci-app-singetica` (`.apk`)

Скрипт [`build.sh`](../build.sh) собирает `.apk`-пакет при наличии `apk-tools` 3:

```sh
# Со встроенным ядром (архитектура aarch64_cortex-a53)
./build.sh /path/to/apk ./luci-app-singetica_0.2.0-r1_aarch64_cortex-a53.apk ./sing-box-arm64

# Без встроенного ядра
./build.sh /path/to/apk ./luci-app-singetica_0.2.0-r1_noarch.apk
```

Скопируйте подходящий пакет в `/tmp` роутера. Для варианта `noarch` заранее установите совместимый `sing-box` или используйте уже имеющийся исполняемый файл. Вариант со встроенным ядром рассчитан на `aarch64_cortex-a53`.

На роутере установите пакет, затем включите и запустите службу. Пример для первой установки варианта `noarch`.

```sh
apk add --allow-untrusted /tmp/luci-app-singetica_0.2.0-r1_noarch.apk
/etc/init.d/singetica enable
/etc/init.d/singetica start
ubus call luci.singetica status '{"groups":false,"metrics":false}'
```

При установке и обновлении через `apk` хук очищает индекс меню LuCI и запрашивает перезагрузку конфигурации работающего `rpcd`. После замены ядра пакетом перезапустите работающую службу командой `/etc/init.d/singetica restart`. [Хук установки пакета](../packaging/post-install)

---

## Что устанавливается на роутер

| Путь на роутере | Назначение |
| --- | --- |
| `/etc/init.d/singetica` | Init-скрипт `procd` (`START=98`), управление процессом и DNS `nftables` |
| `/usr/libexec/singetica/prepare.uc` | Подготовка рабочего конфига и токена перед стартом ядра |
| `/usr/libexec/singetica/sing-box` | Опциональный встроенный бинарник `sing-box` (приоритетнее `/usr/bin/sing-box`) |
| `/usr/share/ucode/singetica/*.uc` | Бэкенд-модули (`config`, `subscription`, `profile`, `remote`, `clash`, `hosts`, `metrics`, `tools`) |
| `/usr/share/rpcd/ucode/singetica.uc` | RPC-обработчик шины `ubus` (`luci.singetica`) |
| `/usr/share/rpcd/acl.d/luci-app-singetica.json` | Права доступа `read` и `write` для LuCI |
| `/usr/share/luci/menu.d/luci-app-singetica.json` | Пункт меню **Services → Singetica** |
| `/www/luci-static/resources/view/singetica.js` | Корневое представление LuCI |
| `/www/luci-static/resources/singetica/**` | Модули UI, модальные окна, графики, SVG-иконки и стили CSS |

### Рабочие и постоянные каталоги

- `/etc/singetica/` (`0700`) — постоянное состояние:
  - `state.json` — текущий профиль, URL подписки и параметры маскировки;
  - `api.token` — 64-символьный hex-ключ для локального Clash API (`127.0.0.1:19091`);
  - `cache.db` — кеш `sing-box` (`cache_file`).
- `/var/run/singetica/` (`0700`) — runtime-файлы в tmpfs:
  - `config.json` — сгенерированная конфигурация с инъекцией `clash_api` и `cache_file`;
  - `core.pid` — PID активного процесса `sing-box`.
