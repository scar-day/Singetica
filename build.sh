#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
	printf 'Usage: %s <apk-tools 3 executable> <output.apk> [linux/arm64 sing-box]\n' "$0" >&2
	exit 2
fi

source_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
stage="$(mktemp -d)"
trap 'find "$stage" -depth -type f -exec rm -- {} \; ; find "$stage" -depth -type d -exec rmdir -- {} \;' EXIT
chmod 0755 "$stage"
cp -R "$source_dir/root/." "$stage/"
architecture=noarch

if [ "$#" -eq 3 ]; then
	if command -v file >/dev/null 2>&1 && ! file "$3" | grep -q 'ARM aarch64'; then
		printf 'Expected a Linux aarch64 executable\n' >&2
		exit 1
	fi
	cp "$3" "$stage/usr/libexec/singetica/sing-box"
	chmod 0755 "$stage/usr/libexec/singetica/sing-box"
	mkdir -p "$stage/usr/share/licenses/luci-app-singetica"
	cp "$source_dir/SING-BOX-LICENSE" "$stage/usr/share/licenses/luci-app-singetica/COPYING"
	chmod 0644 "$stage/usr/share/licenses/luci-app-singetica/COPYING"
	architecture=aarch64_cortex-a53
fi

set -- "$1" mkpkg \
	--info name:luci-app-singetica \
	--info version:0.2.0-r1 \
	--info "arch:$architecture" \
	--info 'description:Singetica — Zashboard-style LuCI dashboard, host routing, ping and subscriptions for sing-box' \
	--info 'depends:luci-base rpcd-mod-ucode ucode-mod-fs ucode-mod-ubus curl ca-bundle' \
	--files "$stage" \
	--script "post-install:$source_dir/packaging/post-install" \
	--script "post-upgrade:$source_dir/packaging/post-install" \
	--script "pre-deinstall:$source_dir/packaging/pre-deinstall" \
	--script "post-deinstall:$source_dir/packaging/post-deinstall" \
	--output "$2"

if [ "$(id -u)" -eq 0 ]; then
	chown -R 0:0 "$stage"
	"$@"
else
	fakeroot sh -ec '
		stage=$1
		shift
		chown -R 0:0 "$stage"
		exec "$@"
	' APK "$stage" "$@"
fi
