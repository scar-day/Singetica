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
python3 - <<'PY'
from pathlib import Path
p = Path("common/tls/reality_client.go")
src = p.read_text()
old_imp = '\t"reflect"\n'
new_imp = '\t"reflect"\n\t"slices"\n'
old_common = '\t"github.com/sagernet/sing/common"\n'
old_blk = (
    '\tuConn := utls.UClient(conn, uConfig, e.uClient.id)\n'
    '\tverifier.UConn = uConn\n'
    '\terr := uConn.BuildHandshakeState()\n'
    '\tif err != nil {\n'
    '\t\treturn nil, err\n'
    '\t}\n'
    '\tfor _, extension := range uConn.Extensions {\n'
    '\t\tif ce, ok := extension.(*utls.SupportedCurvesExtension); ok {\n'
    '\t\t\tce.Curves = common.Filter(ce.Curves, func(curveID utls.CurveID) bool {\n'
    '\t\t\t\treturn curveID != utls.X25519MLKEM768\n'
    '\t\t\t})\n'
    '\t\t}\n'
    '\t\tif ks, ok := extension.(*utls.KeyShareExtension); ok {\n'
    '\t\t\tks.KeyShares = common.Filter(ks.KeyShares, func(share utls.KeyShare) bool {\n'
    '\t\t\t\treturn share.Group != utls.X25519MLKEM768\n'
    '\t\t\t})\n'
    '\t\t}\n'
    '\t}\n'
    '\terr = uConn.BuildHandshakeState()\n'
    '\tif err != nil {\n'
    '\t\treturn nil, err\n'
    '\t}\n'
)
new_blk = (
    '\tvar uConn *utls.UConn\n'
    '\tif spec, specErr := utls.UTLSIdToSpec(e.uClient.id); specErr == nil {\n'
    '\t\tfor _, extension := range spec.Extensions {\n'
    '\t\t\tif ce, ok := extension.(*utls.SupportedCurvesExtension); ok {\n'
    '\t\t\t\tif !slices.Contains(ce.Curves, utls.X25519MLKEM768) {\n'
    '\t\t\t\t\tidx := 0\n'
    '\t\t\t\t\tif len(ce.Curves) > 0 && ce.Curves[0] == utls.GREASE_PLACEHOLDER {\n'
    '\t\t\t\t\t\tidx = 1\n'
    '\t\t\t\t\t}\n'
    '\t\t\t\t\tce.Curves = slices.Insert(ce.Curves, idx, utls.X25519MLKEM768)\n'
    '\t\t\t\t}\n'
    '\t\t\t}\n'
    '\t\t\tif ks, ok := extension.(*utls.KeyShareExtension); ok {\n'
    '\t\t\t\thasPQ := false\n'
    '\t\t\t\tfor _, share := range ks.KeyShares {\n'
    '\t\t\t\t\tif share.Group == utls.X25519MLKEM768 {\n'
    '\t\t\t\t\t\thasPQ = true\n'
    '\t\t\t\t\t\tbreak\n'
    '\t\t\t\t\t}\n'
    '\t\t\t\t}\n'
    '\t\t\t\tif !hasPQ {\n'
    '\t\t\t\t\tidx := 0\n'
    '\t\t\t\t\tif len(ks.KeyShares) > 0 && ks.KeyShares[0].Group == utls.GREASE_PLACEHOLDER {\n'
    '\t\t\t\t\t\tidx = 1\n'
    '\t\t\t\t\t}\n'
    '\t\t\t\t\tks.KeyShares = slices.Insert(ks.KeyShares, idx, utls.KeyShare{Group: utls.X25519MLKEM768})\n'
    '\t\t\t\t}\n'
    '\t\t\t}\n'
    '\t\t}\n'
    '\t\tuConn = utls.UClient(conn, uConfig, utls.HelloCustom)\n'
    '\t\tif err := uConn.ApplyPreset(&spec); err != nil {\n'
    '\t\t\treturn nil, err\n'
    '\t\t}\n'
    '\t} else {\n'
    '\t\tuConn = utls.UClient(conn, uConfig, e.uClient.id)\n'
    '\t}\n'
    '\tverifier.UConn = uConn\n'
    '\terr := uConn.BuildHandshakeState()\n'
    '\tif err != nil {\n'
    '\t\treturn nil, err\n'
    '\t}\n'
)
assert old_imp in src and old_common in src and old_blk in src, "expected Reality clientHello block not found in common/tls/reality_client.go"
p.write_text(src.replace(old_imp, new_imp, 1).replace(old_common, "", 1).replace(old_blk, new_blk, 1))
PY
export CGO_ENABLED=0 GOOS=linux GOARCH="$1" GOARM64=v8.0
go build -trimpath -gcflags='all=-l' \
	-tags 'with_quic,with_utls,with_clash_api,badlinkname,tfogo_checklinkname0' \
	-ldflags '-X github.com/sagernet/sing-box/constant.Version=1.14.4 -X runtime.godebugDefault=multipathtcp=0,tlssha1=1 -checklinkname=0 -s -w -buildid=' \
	-o "$target" ./cmd/sing-box
