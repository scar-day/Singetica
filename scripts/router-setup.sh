#!/bin/sh
set -eu

ACTION="install"
TAR_PATH=""
SKIP_DEPS=0
FORCE_RESTART=0
NO_START=0
PURGE=0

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
Usage: router-setup.sh [options]
  --action <install|uninstall|status>
  --tar <path|->
  --skip-deps
  --restart
  --no-start
  --purge
EOF
}

while [ "$#" -gt 0 ]; do
	case "$1" in
	--action)
		[ "$#" -ge 2 ] || die "Missing value for --action"
		ACTION="$2"
		shift 2
		;;
	--tar)
		[ "$#" -ge 2 ] || die "Missing value for --tar"
		TAR_PATH="$2"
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
	--purge)
		PURGE=1
		shift
		;;
	-h|--help)
		usage
		exit 0
		;;
	*)
		die "Unknown option: $1"
		;;
	esac
done

[ "$(id -u)" -eq 0 ] || die "Root privileges required on the router"

DIST_DESC="OpenWrt"
DIST_ARCH="$(uname -m)"
if [ -r /etc/openwrt_release ]; then
	. /etc/openwrt_release
	[ -n "${DISTRIB_DESCRIPTION:-}" ] && DIST_DESC="$DISTRIB_DESCRIPTION"
	[ -n "${DISTRIB_ARCH:-}" ] && DIST_ARCH="$DISTRIB_ARCH"
fi

PKG_MGR="none"
if command -v apk >/dev/null 2>&1; then
	PKG_MGR="apk"
elif command -v opkg >/dev/null 2>&1; then
	PKG_MGR="opkg"
fi

free_overlay_kb() {
	if df -k /overlay >/dev/null 2>&1; then
		df -k /overlay | awk 'NR==2 {print $4}'
	else
		df -k / | awk 'NR==2 {print $4}'
	fi
}

find_singetica_core_pids() {
	for comm in /proc/[0-9]*/comm; do
		[ -r "$comm" ] || continue
		if [ "$(cat "$comm" 2>/dev/null || true)" = "sing-box" ]; then
			proc_dir="${comm%/comm}"
			cmd="$(tr '\0' ' ' < "$proc_dir/cmdline" 2>/dev/null || true)"
			case "$cmd" in
			*/var/run/singetica/config.json*)
				printf '%s\n' "${proc_dir#/proc/}"
				;;
			esac
		fi
	done
}

stop_singetica_core() {
	if [ -x /etc/init.d/singetica ]; then
		/etc/init.d/singetica stop >/dev/null 2>&1 || true
	fi
	waited=0
	while [ "$waited" -lt 8 ]; do
		pids="$(find_singetica_core_pids || true)"
		[ -z "$pids" ] && return 0
		sleep 1
		waited=$((waited + 1))
	done
	pids="$(find_singetica_core_pids || true)"
	if [ -n "$pids" ]; then
		for pid in $pids; do
			kill "$pid" 2>/dev/null || true
		done
		sleep 1
		for pid in $pids; do
			kill -9 "$pid" 2>/dev/null || true
		done
	fi
}

detect_lan_ip() {
	ip="$(uci -q get network.lan.ipaddr 2>/dev/null || true)"
	ip="${ip%%/*}"
	[ -n "$ip" ] && printf '%s\n' "$ip" || printf '192.168.1.1\n'
}

pkg_installed() {
	case "$PKG_MGR" in
	apk)
		apk info -e "$1" >/dev/null 2>&1
		;;
	opkg)
		opkg status "$1" 2>/dev/null | grep -q 'Status:.*installed'
		;;
	*)
		return 1
		;;
	esac
}

install_deps() {
	[ "$SKIP_DEPS" -eq 1 ] && return 0
	[ "$PKG_MGR" = "none" ] && { warn "Package manager not found, skipping dependency check"; return 0; }

	required="luci-base rpcd-mod-ucode ucode-mod-fs ucode-mod-ubus curl ca-bundle"
	missing=""
	for pkg in $required; do
		if ! pkg_installed "$pkg"; then
			missing="$missing $pkg"
		fi
	done

	need_core=0
	if [ ! -x "$1/usr/libexec/singetica/sing-box" ] && [ ! -x /usr/libexec/singetica/sing-box ] && [ ! -x /usr/bin/sing-box ]; then
		if ! pkg_installed sing-box; then
			need_core=1
		fi
	fi

	[ -z "$missing" ] && [ "$need_core" -eq 0 ] && { ok "All runtime dependencies are already installed"; return 0; }

	info "Updating package lists ($PKG_MGR)..."
	case "$PKG_MGR" in
	apk)
		apk update >/dev/null 2>&1 || warn "apk update failed; trying cached index"
		if [ -n "$missing" ]; then
			info "Installing dependencies:$missing"
			apk add $missing
		fi
		if [ "$need_core" -eq 1 ]; then
			info "Trying to install sing-box from feeds..."
			apk add sing-box || warn "Could not install sing-box from feeds; install sing-box or use --with-core"
		fi
		;;
	opkg)
		opkg update >/dev/null 2>&1 || warn "opkg update failed; trying cached index"
		if [ -n "$missing" ]; then
			info "Installing dependencies:$missing"
			opkg install $missing
		fi
		if [ "$need_core" -eq 1 ]; then
			info "Trying to install sing-box from feeds..."
			opkg install sing-box || warn "Could not install sing-box from feeds; install sing-box or use --with-core"
		fi
		;;
	esac
}

do_status() {
	free_kb="$(free_overlay_kb || echo 0)"
	info "System: $DIST_DESC ($DIST_ARCH), pkgmgr: $PKG_MGR, /overlay free: $((free_kb / 1024)) MiB ($free_kb KiB)"
	if [ -x /usr/libexec/singetica/sing-box ]; then
		ver="$(/usr/libexec/singetica/sing-box version 2>/dev/null | head -n 1 || echo unknown)"
		ok "Bundled core: /usr/libexec/singetica/sing-box ($ver)"
	elif [ -x /usr/bin/sing-box ]; then
		ver="$(/usr/bin/sing-box version 2>/dev/null | head -n 1 || echo unknown)"
		ok "System core: /usr/bin/sing-box ($ver)"
	else
		warn "No sing-box binary installed"
	fi
	pids="$(find_singetica_core_pids || true)"
	if [ -n "$pids" ]; then
		ok "singetica core running (PID: $pids)"
	else
		warn "singetica core is not running"
	fi
	if nft list table inet singetica_lan_dns >/dev/null 2>&1; then
		ok "nftables DNS table inet singetica_lan_dns is active"
	else
		info "nftables DNS table inet singetica_lan_dns is absent"
	fi
	if ubus list luci.singetica >/dev/null 2>&1; then
		st="$(ubus call luci.singetica status '{"groups":false,"metrics":false}' 2>/dev/null || true)"
		printf '%s\n' "$st"
	else
		warn "ubus object luci.singetica is not registered"
	fi
}

do_uninstall() {
	info "Stopping singetica service..."
	stop_singetica_core
	if [ -x /etc/init.d/singetica ]; then
		/etc/init.d/singetica disable >/dev/null 2>&1 || true
	fi
	nft delete table inet singetica_lan_dns 2>/dev/null || true

	info "Removing Singetica files..."
	rm -rf /etc/init.d/singetica \
	       /etc/rc.d/*singetica* \
	       /usr/libexec/singetica \
	       /usr/share/ucode/singetica \
	       /usr/share/rpcd/ucode/singetica.uc \
	       /usr/share/rpcd/acl.d/luci-app-singetica.json \
	       /usr/share/luci/menu.d/luci-app-singetica.json \
	       /usr/share/licenses/luci-app-singetica \
	       /www/luci-static/resources/singetica \
	       /www/luci-static/resources/view/singetica.js \
	       /var/run/singetica \
	       /tmp/luci-indexcache \
	       /tmp/luci-indexcache.* \
	       /tmp/luci-modulecache

	if [ "$PURGE" -eq 1 ]; then
		rm -rf /etc/singetica
		ok "Removed configuration directory /etc/singetica"
	else
		info "Preserved configuration directory /etc/singetica (pass --purge to delete)"
	fi

	if pidof rpcd >/dev/null 2>&1; then
		/etc/init.d/rpcd restart >/dev/null 2>&1 || true
	fi
	ok "Singetica uninstalled"
}

do_install() {
	stage="$(mktemp -d)"
	trap 'rm -rf "$stage"' EXIT

	info "Target: $DIST_DESC ($DIST_ARCH), pkgmgr: $PKG_MGR"
	if [ -n "$TAR_PATH" ] && [ "$TAR_PATH" != "-" ]; then
		[ -r "$TAR_PATH" ] || die "Archive not found: $TAR_PATH"
		tar -C "$stage" -xzf "$TAR_PATH"
	else
		tar -C "$stage" -xzf -
	fi

	[ -f "$stage/etc/init.d/singetica" ] || die "Invalid payload archive: missing etc/init.d/singetica"
	[ -f "$stage/usr/share/rpcd/ucode/singetica.uc" ] || die "Invalid payload archive: missing ucode entrypoint"

	need_kb="$(du -sk "$stage" | awk '{print $1}')"
	free_kb="$(free_overlay_kb || echo 0)"
	reclaim_kb=0
	if [ -f "$stage/usr/libexec/singetica/sing-box" ] && [ -f /usr/libexec/singetica/sing-box ]; then
		reclaim_kb="$(du -sk /usr/libexec/singetica/sing-box | awk '{print $1}')"
	fi
	eff_free_kb=$((free_kb + reclaim_kb))
	req_kb=$((need_kb + 512))
	if [ "$eff_free_kb" -lt "$req_kb" ]; then
		die "Not enough /overlay space: free ${free_kb} KiB (+${reclaim_kb} KiB replaceable), need ${req_kb} KiB"
	fi

	install_deps "$stage"

	has_new_core=0
	if [ -f "$stage/usr/libexec/singetica/sing-box" ]; then
		has_new_core=1
		info "Bundled sing-box binary detected; stopping old service before core replacement..."
		stop_singetica_core
		rm -f /usr/libexec/singetica/sing-box
	fi

	info "Installing files to / ..."
	tar -C "$stage" -cf - . | tar -C / -xf -

	chmod 755 /etc/init.d/singetica /usr/libexec/singetica /usr/libexec/singetica/prepare.uc /usr/share/ucode/singetica
	[ -f /usr/libexec/singetica/sing-box ] && chmod 755 /usr/libexec/singetica/sing-box
	chmod 644 /usr/share/ucode/singetica/*.uc \
	          /usr/share/rpcd/ucode/singetica.uc \
	          /usr/share/rpcd/acl.d/luci-app-singetica.json \
	          /usr/share/luci/menu.d/luci-app-singetica.json \
	          /www/luci-static/resources/view/singetica.js
	find /www/luci-static/resources/singetica -type d -exec chmod 755 {} +
	find /www/luci-static/resources/singetica -type f -exec chmod 644 {} +
	if [ -f /usr/share/licenses/luci-app-singetica/COPYING ]; then
		chmod 755 /usr/share/licenses/luci-app-singetica
		chmod 644 /usr/share/licenses/luci-app-singetica/COPYING
	fi

	info "Validating ucode modules..."
	ucode -c /usr/libexec/singetica/prepare.uc
	ucode -c /usr/share/rpcd/ucode/singetica.uc
	for mod in config subscription profile remote clash hosts metrics tools; do
		ucode -e "import * as m from '/usr/share/ucode/singetica/${mod}.uc';"
	done
	ok "ucode validation passed"

	rm -rf /tmp/luci-indexcache /tmp/luci-indexcache.* /tmp/luci-modulecache
	info "Restarting rpcd..."
	/etc/init.d/rpcd restart

	waited=0
	while [ "$waited" -lt 8 ]; do
		if ubus list luci.singetica >/dev/null 2>&1; then
			break
		fi
		sleep 1
		waited=$((waited + 1))
	done
	ubus list luci.singetica >/dev/null 2>&1 || die "luci.singetica did not register on ubus"

	/etc/init.d/singetica enable >/dev/null 2>&1 || true

	if [ "$NO_START" -eq 0 ]; then
		cur_pids="$(find_singetica_core_pids || true)"
		if [ "$FORCE_RESTART" -eq 1 ] || [ "$has_new_core" -eq 1 ]; then
			stop_singetica_core
			if [ -x /usr/libexec/singetica/sing-box ] || [ -x /usr/bin/sing-box ]; then
				info "Starting singetica service..."
				/etc/init.d/singetica start
				sleep 2
			else
				warn "sing-box binary not found, skipping core startup"
			fi
		elif [ -z "$cur_pids" ]; then
			if [ -x /usr/libexec/singetica/sing-box ] || [ -x /usr/bin/sing-box ]; then
				info "Starting singetica service..."
				/etc/init.d/singetica start
				sleep 2
			else
				warn "sing-box binary not found, skipping core startup"
			fi
		else
			ok "Panel updated without interrupting running sing-box (PID: $cur_pids)"
		fi
	fi

	rpc_status="$(ubus call luci.singetica status '{"groups":false,"metrics":false}' 2>/dev/null || true)"
	[ -n "$rpc_status" ] || die "Empty response from ubus call luci.singetica status"
	printf '%s' "$rpc_status" | grep -q '"error"' && die "ubus luci.singetica error: $rpc_status"

	lan_ip="$(detect_lan_ip)"
	ok "Singetica installed successfully!"
	info "LuCI URL: http://$lan_ip/cgi-bin/luci/admin/services/singetica"
	info "/overlay free: $(($(free_overlay_kb || echo 0) / 1024)) MiB"
}

case "$ACTION" in
install)
	do_install
	;;
uninstall)
	do_uninstall
	;;
status)
	do_status
	;;
*)
	die "Unsupported action: $ACTION"
	;;
esac
