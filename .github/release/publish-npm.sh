#!/usr/bin/env bash
# publish-npm.sh <build-npm dir> <signed dir>...: publishes every release tarball to npm with OPENCODE_NPM_TAG.
# Names, the version and the package set come from this script, never from the tarballs: each tarball's
# package.json is read as data and must match. macOS and Windows CLI packages must come from a signed dir.
. "$(dirname "$0")/lib.sh"

npm_dir=$1
shift
# COdo publishes two shapes: codo-ai, the wrapper that resolves a platform package, and one codo-cli-<target>
# per platform. Nothing else in this repository is published under our name; the workspace packages that still
# carry upstream opencode names belong to OpenCode and are deliberately not in this list.
targets="linux-arm64 linux-x64 linux-x64-baseline linux-arm64-musl linux-x64-musl linux-x64-baseline-musl darwin-arm64 darwin-x64 darwin-x64-baseline windows-arm64 windows-x64 windows-x64-baseline"
expected="codo-ai"
for target in $targets; do expected="$expected codo-cli-$target"; done

# Tarballs built by CI carry provenance from this repository's own workflow, and it is checked here. The 3.1.0
# artifacts were built on a workstation because Actions is billing-locked on this account, so there is nothing
# to verify; that is the one case where the caller may say to skip it, and it is said explicitly.
if ! dry_run && [ "${CODO_SKIP_ATTESTATION:-false}" != true ]; then
  for file in "$npm_dir"/*.tgz; do
    gh attestation verify "$file" --repo Mosalah4351/COdo --signer-workflow Mosalah4351/COdo/.github/workflows/release.yml > /dev/null
  done
fi

shopt -s nullglob
files=()
for dir in "$@"; do files+=("$dir"/*.tgz); done
files+=("$npm_dir"/*.tgz)
list=$(mktemp)
for file in "${files[@]}"; do
  IFS=$'\t' read -r name version config install < <(tar -xzOf "$file" package/package.json |
    jq -r '[.name, .version, ((.publishConfig // {}) | keys - ["access"] | length > 0),
      ((.scripts // {}) | (has("preinstall") or has("install") or has("postinstall")))] | @tsv')
  # shellcheck disable=SC2086 # $expected is a word list
  printf '%s\n' $expected | grep -qxF -- "$name" || die "Unexpected package $name in $file"
  # The signed copy of a macOS or Windows CLI package replaces the unsigned one from the build.
  if cut -f1 "$list" | grep -qxF -- "$name"; then continue; fi
  # COdo 3.1.0 ships unsigned macOS and Windows packages because this project has no Apple Developer ID and
  # no Windows certificate; shipping those platforms unsigned was his decision, taken over not shipping them
  # at all. The rule still holds everywhere else, and still holds here unless the caller says so explicitly.
  case "$name:$file" in
    codo-cli-darwin-*:"$npm_dir"/* | codo-cli-windows-*:"$npm_dir"/*)
      [ "${CODO_ALLOW_UNSIGNED:-false}" = true ] || die "$name is not signed" ;;
  esac
  # A wrapper-only release ships codo-ai above the platform packages, because those binaries did not change and
  # are already published. That was his call for 3.1.1: the 3.1.0 wrapper went up without a README, so its npm
  # page was blank. Only the wrapper may take this path, only at the exact version the caller names, and every
  # platform package must still match OPENCODE_VERSION exactly.
  if [ "$name" = codo-ai ] && [ -n "${CODO_WRAPPER_ONLY_VERSION:-}" ]; then
    [ "$version" = "$CODO_WRAPPER_ONLY_VERSION" ] || die "$name has version $version, expected $CODO_WRAPPER_ONLY_VERSION"
  else
    [ "$version" = "$OPENCODE_VERSION" ] || die "$name has version $version, expected $OPENCODE_VERSION"
  fi
  [ "$config" = false ] || die "$name sets publishConfig beyond access"
  [ "$install" = false ] || [ "$name" = codo-ai ] || die "$name has an install script"
  printf '%s\t%s\t%s\n' "$name" "$file" "$version" >> "$list"
done
for name in $expected; do cut -f1 "$list" | grep -qxF -- "$name" || die "Missing package $name"; done

# The wrapper resolves its platform package from postinstall, so it publishes last.
packages=$(mktemp)
wrappers=$(mktemp)
grep -vP '^codo-ai\t' "$list" > "$packages" || true
grep -P '^codo-ai\t' "$list" > "$wrappers" || true
cat "$packages" "$wrappers"

# A clean directory and config, so nothing from an artifact can redirect the registry.
printf 'registry=https://registry.npmjs.org/\n' > "$RUNNER_TEMP/npmrc"
export NPM_CONFIG_USERCONFIG="$RUNNER_TEMP/npmrc"
cd "$(mktemp -d)"
flags=(--tag "$OPENCODE_NPM_TAG" --access public --ignore-scripts)
# Provenance is minted by the CI workflow's OIDC identity. A publish made from a workstation has no provider to
# attest with, and npm refuses outright, so that one case can say to skip it. CI releases keep it.
if dry_run; then flags+=(--dry-run); elif [ "${CODO_SKIP_PROVENANCE:-false}" != true ]; then flags+=(--provenance); fi

publish() {
  while IFS=$'\t' read -r name file ver; do
    ver=${ver:-$OPENCODE_VERSION}
    if ! dry_run && npm view "$name@$ver" version > /dev/null 2>&1; then
      echo "already published $name@$ver"
      continue
    fi
    npm publish "$file" "${flags[@]}"
  done < "$1"
}

# npm publish returns while the registry is still processing the version: a large platform tarball can take ten
# minutes to become available, and versions appear out of publish order. A wrapper published in that window makes
# its postinstall fail with ETARGET, and rolling the dist-tag back does not repair an install that already failed,
# so wait for every other package to resolve at this version before publishing the wrappers.
wait_for_registry() {
  if dry_run; then return; fi
  while IFS= read -r name; do
    for attempt in $(seq 1 180); do
      if npm view --prefer-online "$name@$OPENCODE_VERSION" version > /dev/null 2>&1; then break; fi
      if [ "$attempt" = 180 ]; then die "$name@$OPENCODE_VERSION did not appear in the registry"; fi
      echo "waiting for $name@$OPENCODE_VERSION"
      sleep 10
    done
  done < <(cut -f1 "$1")
}

publish "$packages"
wait_for_registry "$packages"
publish "$wrappers"
