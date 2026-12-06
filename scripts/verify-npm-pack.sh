#!/usr/bin/env bash
# Fails loudly unless dist/npm is a complete, correct publish set.
set -euo pipefail
cd "$(dirname "$0")/.."
D=dist/npm
VERSION=3.0.0
TARGETS="linux-arm64 linux-x64 linux-x64-baseline linux-arm64-musl linux-x64-musl linux-x64-baseline-musl darwin-arm64 darwin-x64 darwin-x64-baseline windows-arm64 windows-x64 windows-x64-baseline"
fail() { echo "VERIFY FAILED: $*" >&2; exit 1; }
ls -la "$D"
main="$D/codo-ai-$VERSION.tgz"
[ -f "$main" ] || fail "missing $main"
tar -xzOf "$main" package/package.json > /tmp/main-package.json
echo "== codo-ai optionalDependencies"
jq -r '.optionalDependencies | to_entries[] | "\(.key) \(.value)"' /tmp/main-package.json
for t in $TARGETS; do
  jq -e --arg n "codo-cli-$t" --arg v "$VERSION" '.optionalDependencies[$n] == $v' /tmp/main-package.json >/dev/null || fail "codo-ai optionalDependencies lacks codo-cli-$t@$VERSION"
done
n=$(jq '.optionalDependencies | length' /tmp/main-package.json)
[ "$n" = 12 ] || fail "optionalDependencies has $n entries, expected 12"
echo "== per-package check"
printf '%s\n' "PUBLISH_ORDER name version tarball_bytes unpacked_bytes binary_format" > /tmp/summary.txt
total_t=0; total_u=0
for t in $TARGETS codo-ai; do
  if [ "$t" = codo-ai ]; then name=codo-ai; else name=codo-cli-$t; fi
  f="$D/$name-$VERSION.tgz"
  [ -f "$f" ] || fail "missing $f"
  tb=$(stat -c %s "$f")
  ub=$(tar -tzvf "$f" | awk '{s+=$3} END{print s}')
  rm -rf /tmp/x && mkdir /tmp/x && tar -xzf "$f" -C /tmp/x
  ver=$(jq -r .version /tmp/x/package/package.json); [ "$ver" = "$VERSION" ] || fail "$name version $ver"
  fmt="n/a"
  if [ "$name" != codo-ai ]; then
    case "$t" in windows-*) bin=/tmp/x/package/bin/codo.exe;; *) bin=/tmp/x/package/bin/codo;; esac
    [ -s "$bin" ] || fail "$name has no binary at ${bin#/tmp/x/}"
    [ "$(stat -c %s "$bin")" -gt 10000000 ] || fail "$name binary is suspiciously small"
    info=$(file -b "$bin")
    case "$t" in
      linux-arm64*) echo "$info" | grep -q 'ELF 64-bit.*ARM aarch64' || fail "$name: $info";;
      linux-x64*) echo "$info" | grep -q 'ELF 64-bit.*x86-64' || fail "$name: $info";;
      darwin-arm64) echo "$info" | grep -q 'Mach-O 64-bit.*arm64' || fail "$name: $info";;
      darwin-x64*) echo "$info" | grep -q 'Mach-O 64-bit.*x86_64' || fail "$name: $info";;
      windows-arm64) echo "$info" | grep -Eqi 'PE32+.*(ARM64|Aarch64)' || fail "$name: $info";;
      windows-x64*) echo "$info" | grep -q 'PE32+.*x86-64' || fail "$name: $info";;
    esac
    fmt="$info"
    case "$t" in *musl*) echo "$name musl target present";; esac
  fi
  npm publish "$f" --dry-run --access public >/tmp/dry-$name.log 2>&1 || { cat /tmp/dry-$name.log; fail "npm publish --dry-run failed for $name"; }
  echo "dry-run ok: $name"
  echo "$name $VERSION $tb $ub $fmt" >> /tmp/summary.txt
  total_t=$((total_t+tb)); total_u=$((total_u+ub))
done
echo "== GO-AHEAD TABLE (publish order: 12 platform packages first, codo-ai last)"
cat /tmp/summary.txt
echo "TOTAL tarball_bytes=$total_t unpacked_bytes=$total_u"
echo "VERIFY OK"
