#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/../ops/release/wuhan-scoring-release-link.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
root="$tmp/root"
mkdir -p "$root/releases/r96" "$root/releases/r97"
previous=$(wuhan_capture_current_link "$root")
wuhan_switch_current_link "$root" "$root/releases/r97"
wuhan_restore_current_link "$root" "$previous"
[[ ! -L "$root/current" ]]
ln -s releases/missing "$root/current"
previous=$(wuhan_capture_current_link "$root")
wuhan_switch_current_link "$root" "$root/releases/r97"
wuhan_restore_current_link "$root" "$previous"
[[ ! -L "$root/current" ]]
ln -s releases/r96 "$root/current"
previous=$(wuhan_capture_current_link "$root")
[[ "$previous" == releases/r96 ]]
wuhan_switch_current_link "$root" "$root/releases/r97"
[[ "$(readlink "$root/current")" == "$root/releases/r97" ]]
wuhan_restore_current_link "$root" "$previous"
[[ "$(readlink "$root/current")" == releases/r96 ]]
rm "$root/current"
mkdir "$root/current"
if wuhan_capture_current_link "$root"; then echo 'non-symlink current path was accepted' >&2; exit 1; fi
echo WUHAN_RELEASE_LINK_ROLLBACK_PASS
