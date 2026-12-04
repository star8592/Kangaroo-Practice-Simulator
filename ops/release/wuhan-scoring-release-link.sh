#!/usr/bin/env bash
wuhan_capture_current_link(){
 local root="$1"
 if [[ -e "$root/current" && ! -L "$root/current" ]]; then return 2; fi
 if [[ -L "$root/current" && -e "$root/current" ]]; then readlink "$root/current"; fi
}
wuhan_switch_current_link(){
 local root="$1" release="$2"
 [[ -d "$release" ]] || return 1
 ln -sfn "$release" "$root/current"
}
wuhan_restore_current_link(){
 local root="$1" previous="$2"
 if [[ -n "$previous" ]]; then ln -sfn "$previous" "$root/current"; else rm -f "$root/current"; fi
}
