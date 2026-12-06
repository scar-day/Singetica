#!/bin/sh
set -eu

SOURCE_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROUTER_SETUP="$SOURCE_DIR/scripts/router-setup.sh"

HOST=""
SSH_USER="root"
SSH_PORT="22"
SSH_KEY=""
ACTION="install"
CORE_PATH=""
BUILD_ARCH=""
PACK_OUT=""
SKIP_DEPS=0
FORCE_RESTART=0
NO_START=0
PURGE=0
ASSUME_YES=0

if [ -t 1 ]; then
	C_RST="$(printf '\033[0m')"
	C_BLU="$(printf '\033[1;34m')"
	C_GRN="$(printf '\033[1;32m')"
	C_YLW="$(printf '\033[1;33m')"
	C_RED="$(printf '\033[1;31m')"
else
	C_RST=""
	C_BLU=""
	C_GRN=""
	C_YLW=""
	C_RED=""
fi

info() { printf '%s[singetica]%s %s\n' "$C_BLU" "$C_RST" "$*"; }
ok() { printf '%s[OK]%s %s\n' "$C_GRN" "$C_RST" "$*"; }
warn() { printf '%s[WARN]%s %s\n' "$C_YLW" "$C_RST" "$*" >&2; }
err() { printf '%s[ERR]%s %s\n' "$C_RED" "$C_RST" "$*" >&2; }
die() { err "$*"; exit 1; }

usage() {
	cat <<'EOF'
Установщик Singetica на роутер OpenWrt

Использование:
  ./install.sh [параметры] [user@]host

Параметры подключения:
  -H, --host <host>       IP или домен роутера (по умолчанию запрос или 192.168.1.1)
  -u, --user <user>       SSH-пользователь (по умолчанию root)
  -P, --port <port>       SSH-порт (по умолчанию 22)
  -i, --identity <key>    Путь к приватному SSH-ключу
  -y, --yes               Неинтерактивный режим без вопросов

Параметры установки:
  --with-core <path>      Включить готовый бинарник sing-box (linux/arm64 и др.)
  --build-core <arch>     Собрать sing-box 1.14.4 из upstream (arm64 | amd64)
  --skip-deps             Не проверять и не ставить пакеты через apk/opkg
  --restart               Принудительно перезапустить singetica после установки
  --no-start              Не запускать службу после установки

Управление и сборка:
  --status                Показать состояние Singetica на роутере
  --uninstall             Удалить Singetica с роутера (сохраняя /etc/singetica)
  --purge                 При --uninstall также удалить /etc/singetica
  --pack <output.sh>      Собрать автономный однофайловый инсталлятор для роутера
  -h, --help              Показать эту справку

Примеры:
  ./install.sh root@192.168.1.1
  ./install.sh --build-core arm64 192.168.1.1
  ./install.sh --status 192.168.1.1
  ./install.sh --pack /tmp/singetica-install.sh --with-core /tmp/singetica-core
EOF
}

while [ "$#" -gt 0 ]; do
	case "$1" in
	-H|--host)
		[ "$#" -ge 2 ] || die "Укажите значение для $1"
		HOST="$2"
		shift 2
		;;
	-u|--user)
		[ "$#" -ge 2 ] || die "Укажите значение для $1"
		SSH_USER="$2"
		shift 2
		;;
	-P|--port)
		[ "$#" -ge 2 ] || die "Укажите значение для $1"
		SSH_PORT="$2"
		shift 2
		;;
	-i|--identity)
		[ "$#" -ge 2 ] || die "Укажите значение для $1"
		SSH_KEY="$2"
		shift 2
		;;
	--with-core)
		[ "$#" -ge 2 ] || die "Укажите путь к бинарнику sing-box"
		CORE_PATH="$2"
		shift 2
		;;
	--build-core)
		[ "$#" -ge 2 ] || die "Укажите архитектуру: arm64 или amd64"
		BUILD_ARCH="$2"
		shift 2
		;;
	--pack)
		[ "$#" -ge 2 ] || die "Укажите путь выходного .sh файла"
		PACK_OUT="$2"
		shift 2
		;;
	--skip-deps)
		SKIP_DEPS=1
		shift
		;;
	--restart)
		FORCE_RESTART=1
		shift
		;;
	--no-start)
		NO_START=1
		shift
		;;
	--uninstall)
		ACTION="uninstall"
		shift
		;;
	--purge)
		PURGE=1
		shift
		;;
	--status)
		ACTION="status"
		shift
		;;
	-y|--yes)
		ASSUME_YES=1
		shift
		;;
	-h|--help)
		usage
		exit 0
		;;
	-*)
		die "Неизвестный параметр: $1"
		;;
	*)
		[ -z "$HOST" ] || die "Лишний аргумент: $1"
		HOST="$1"
		shift
		;;
	esac
done

case "$HOST" in
*@*)
	SSH_USER="${HOST%%@*}"
	HOST="${HOST#*@}"
	;;
esac

[ -r "$ROUTER_SETUP" ] || die "Не найден $ROUTER_SETUP"

if [ -n "$BUILD_ARCH" ] && [ -n "$CORE_PATH" ]; then
	die "Используйте либо --build-core, либо --with-core"
fi

WORKDIR="$(mktemp -d)"
CTL_SOCK=""
SSH_CFG_OPT=""

cleanup() {
	if [ -n "$CTL_SOCK" ] && [ -S "$CTL_SOCK" ]; then
		ssh $SSH_CFG_OPT -o "ControlPath=$CTL_SOCK" -O exit "${SSH_USER}@${HOST}" >/dev/null 2>&1 || true
	fi
	rm -rf "$WORKDIR"
}
trap cleanup EXIT

prepare_payload() {
	out_tar="$1"
	if command -v node >/dev/null 2>&1; then
		info "Проверка синтаксиса JS..."
		for jsf in $(find "$SOURCE_DIR/root/www" -name '*.js' | sort); do
			node --check "$jsf" || die "Ошибка синтаксиса в $jsf"
		done
	fi

	stage="$WORKDIR/stage"
	mkdir -p "$stage"
	cp -R "$SOURCE_DIR/root/." "$stage/"

	built_core=""
	if [ -n "$BUILD_ARCH" ]; then
		[ -x "$SOURCE_DIR/build-core.sh" ] || die "Не найден $SOURCE_DIR/build-core.sh"
		command -v go >/dev/null 2>&1 || die "Для --build-core нужен компилятор Go"
		info "Сборка sing-box 1.14.4 ($BUILD_ARCH)..."
		built_core="$WORKDIR/sing-box"
		"$SOURCE_DIR/build-core.sh" "$BUILD_ARCH" "$built_core"
		CORE_PATH="$built_core"
	fi

	if [ -n "$CORE_PATH" ]; then
		[ -f "$CORE_PATH" ] || die "Бинарник ядра не найден: $CORE_PATH"
		mkdir -p "$stage/usr/libexec/singetica" "$stage/usr/share/licenses/luci-app-singetica"
		cp "$CORE_PATH" "$stage/usr/libexec/singetica/sing-box"
		chmod 0755 "$stage/usr/libexec/singetica/sing-box"
		if [ -f "$SOURCE_DIR/SING-BOX-LICENSE" ]; then
			cp "$SOURCE_DIR/SING-BOX-LICENSE" "$stage/usr/share/licenses/luci-app-singetica/COPYING"
			chmod 0644 "$stage/usr/share/licenses/luci-app-singetica/COPYING"
		fi
	fi

	tar -C "$stage" -czf "$out_tar" .
	ok "Собран архив панели ($(du -sh "$out_tar" | awk '{print $1}'))"
}

build_packed_installer() {
	out_file="$1"
	payload_tar="$WORKDIR/payload.tar.gz"
	prepare_payload "$payload_tar"

	cat >"$out_file" <<'EOF'
#!/bin/sh
set -eu

ACTION="install"
EXTRA_ARGS=""

for arg in "$@"; do
	case "$arg" in
	--uninstall)
		ACTION="uninstall"
		;;
	--status)
		ACTION="status"
		;;
	--skip-deps|--restart|--no-start|--purge)
		EXTRA_ARGS="$EXTRA_ARGS $arg"
		;;
	-h|--help)
		cat <<'HELP'
Автономный установщик Singetica для роутера OpenWrt
Использование: sh singetica-install.sh [--skip-deps|--restart|--no-start|--status|--uninstall|--purge]
HELP
		exit 0
		;;
	*)
		printf 'Unknown option: %s\n' "$arg" >&2
		exit 2
		;;
	esac
done

TMPD="$(mktemp -d)"
trap 'rm -rf "$TMPD"' EXIT

cat >"$TMPD/router-setup.sh" <<'__ROUTER_SETUP_EOF__'
EOF
	sed '1d' "$ROUTER_SETUP" >>"$out_file"
	cat >>"$out_file" <<'EOF'
__ROUTER_SETUP_EOF__

if [ "$ACTION" = "install" ]; then
	SKIP_LINE="$(awk '/^__ARCHIVE_BELOW__$/ { print NR + 1; exit }' "$0")"
	tail -n +"$SKIP_LINE" "$0" >"$TMPD/payload.tar.gz"
	exec sh "$TMPD/router-setup.sh" --action install --tar "$TMPD/payload.tar.gz" $EXTRA_ARGS
else
	exec sh "$TMPD/router-setup.sh" --action "$ACTION" $EXTRA_ARGS
fi
__ARCHIVE_BELOW__
EOF
	cat "$payload_tar" >>"$out_file"
	chmod 0755 "$out_file"
	ok "Автономный установщик создан: $out_file ($(du -sh "$out_file" | awk '{print $1}'))"
	info "Запуск на роутере: sh $(basename "$out_file")"
}

if [ -n "$PACK_OUT" ]; then
	build_packed_installer "$PACK_OUT"
	exit 0
fi

if [ -z "$HOST" ]; then
	if [ "$ASSUME_YES" -eq 0 ] && [ -t 0 ]; then
		printf 'IP или хост роутера [192.168.1.1]: '
		read -r input_host
		HOST="${input_host:-192.168.1.1}"
		printf 'SSH пользователь [%s]: ' "$SSH_USER"
		read -r input_user
		[ -n "$input_user" ] && SSH_USER="$input_user"
	else
		HOST="192.168.1.1"
	fi
fi

command -v ssh >/dev/null 2>&1 || die "Не найден ssh-клиент"

if ! ssh -G localhost >/dev/null 2>&1; then
	SSH_CFG_OPT="-F /dev/null"
fi

CTL_SOCK="$WORKDIR/ssh.sock"
SSH_BASE="$SSH_CFG_OPT -p $SSH_PORT -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=$WORKDIR/known_hosts"
if [ -n "$SSH_KEY" ]; then
	[ -r "$SSH_KEY" ] || die "SSH-ключ не найден: $SSH_KEY"
	SSH_BASE="$SSH_BASE -i $SSH_KEY"
fi
TARGET="${SSH_USER}@${HOST}"

info "Подключение к $TARGET:$SSH_PORT (действие: $ACTION)..."
ssh $SSH_BASE -o ControlMaster=auto -o "ControlPath=$CTL_SOCK" -o ControlPersist=120 "$TARGET" "true"

RDIR="$(ssh $SSH_BASE -o "ControlPath=$CTL_SOCK" "$TARGET" "mktemp -d")"
[ -n "$RDIR" ] || die "Не удалось создать временный каталог на роутере"

remote_cleanup() {
	ssh $SSH_BASE -o "ControlPath=$CTL_SOCK" "$TARGET" "rm -rf '$RDIR'" >/dev/null 2>&1 || true
	cleanup
}
trap remote_cleanup EXIT

ssh $SSH_BASE -o "ControlPath=$CTL_SOCK" "$TARGET" "cat > '$RDIR/router-setup.sh' && chmod 755 '$RDIR/router-setup.sh'" <"$ROUTER_SETUP"

SETUP_FLAGS="--action $ACTION"
[ "$SKIP_DEPS" -eq 1 ] && SETUP_FLAGS="$SETUP_FLAGS --skip-deps"
[ "$FORCE_RESTART" -eq 1 ] && SETUP_FLAGS="$SETUP_FLAGS --restart"
[ "$NO_START" -eq 1 ] && SETUP_FLAGS="$SETUP_FLAGS --no-start"
[ "$PURGE" -eq 1 ] && SETUP_FLAGS="$SETUP_FLAGS --purge"

if [ "$ACTION" = "install" ]; then
	PAYLOAD_TAR="$WORKDIR/payload.tar.gz"
	prepare_payload "$PAYLOAD_TAR"
	if [ "$ASSUME_YES" -eq 0 ] && [ -t 0 ]; then
		printf 'Установить Singetica на %s? [Y/n]: ' "$TARGET"
		read -r ans
		case "$ans" in
		n|N|no|NO|нет|НЕТ)
			info "Отменено пользователем"
			exit 0
			;;
		esac
	fi
	info "Загрузка архива на роутер..."
	ssh $SSH_BASE -o "ControlPath=$CTL_SOCK" "$TARGET" "cat > '$RDIR/payload.tar.gz'" <"$PAYLOAD_TAR"
	SETUP_FLAGS="$SETUP_FLAGS --tar '$RDIR/payload.tar.gz'"
fi

ssh $SSH_BASE -o "ControlPath=$CTL_SOCK" "$TARGET" "sh '$RDIR/router-setup.sh' $SETUP_FLAGS"

if [ "$ACTION" = "install" ] && command -v curl >/dev/null 2>&1; then
	http_code="$(curl -sk -o /dev/null -w '%{http_code}' "https://${HOST}/luci-static/resources/view/singetica.js" 2>/dev/null || true)"
	if [ "$http_code" != "200" ]; then
		http_code="$(curl -s -o /dev/null -w '%{http_code}' "http://${HOST}/luci-static/resources/view/singetica.js" 2>/dev/null || true)"
	fi
	if [ "$http_code" = "200" ]; then
		ok "Веб-интерфейс LuCI доступен (HTTP 200)"
	else
		warn "Проверка LuCI вернула код ${http_code:-000}; проверьте http://${HOST}/cgi-bin/luci/admin/services/singetica вручную"
	fi
fi
