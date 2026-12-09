#!/usr/bin/env bash
# Save this machine's look-and-feel settings into settings/gnome.dconf.
# Only the sections matched below are kept, so nothing personal (recent folders,
# per-app notification lists, app layout, location, other apps' settings) is exported.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

KEEP='^org/gnome/(desktop/(interface|background|screensaver|session|notifications$|wm/(preferences|keybindings)|peripherals/touchpad)|mutter|settings-daemon/plugins/(color|media-keys|power)|shell/(keybindings|extensions))'

dconf dump / \
  | awk -v keep="$KEEP" '/^\[/ { keeping = (substr($0, 2) ~ keep) } keeping' \
  | sed "s#$HOME#@HOME@#g" > settings/gnome.dconf

echo "Wrote settings/gnome.dconf ($(grep -c '^\[' settings/gnome.dconf) sections)"
