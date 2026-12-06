#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
	printf 'Usage: %s <amd64|arm64> <output-path>\n' "$0" >&2
	exit 2
fi
case "$1" in amd64|arm64) ;; *) exit 2 ;; esac

source_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
target="$(realpath -m "$2")"
stage="$(mktemp -d)"
trap 'find "$stage" -depth -delete' EXIT
tar -xzf "$source_dir/upstream/sing-box-1.14.4.tar.gz" -C "$stage"
cd "$stage/sing-box-1.14.4"
export CGO_ENABLED=0 GOOS=linux GOARCH="$1" GOARM64=v8.0
go build -trimpath -gcflags='all=-l' \
	-tags 'with_quic,with_utls,with_clash_api,badlinkname,tfogo_checklinkname0' \
	-ldflags '-X github.com/sagernet/sing-box/constant.Version=1.14.4 -X runtime.godebugDefault=multipathtcp=0,tlssha1=1 -checklinkname=0 -s -w -buildid=' \
	-o "$target" ./cmd/sing-box
