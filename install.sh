#!/usr/bin/env bash
# Macbook_Linux-Optimization: make an Ubuntu GNOME laptop look and feel like a MacBook.
#
#   ./install.sh                 run every default step
#   ./install.sh settings        run only the named step(s)
#   ./install.sh thinkpad-bios   opt-in steps (never part of the default run)
#
# Default steps, in order: packages themes extensions wallpapers settings system
# Opt-in steps:            thinkpad-bios (Fn/Ctrl swap)   deep-sleep (BIOS S3 sleep)
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")"
REPO=$PWD

[ "$EUID" -ne 0 ] || { echo "Run as your normal user, not root. sudo is asked for when needed." >&2; exit 1; }

# Third-party extensions, downloaded from extensions.gnome.org for YOUR GNOME version.
EGO_EXTENSIONS=(
  user-theme@gnome-shell-extensions.gcampax.github.com
  blur-my-shell@aunetx
  dash2dock-lite@icedman.github.com
  logomenu@aryan_k
  search-light@icedman.github.com
  just-perfection-desktop@just-perfection
  compiz-alike-magic-lamp-effect@hermes83.github.com
  compiz-windows-effect@hermes83.github.com
  glass-widgets@peter-njoro.github.io
)
TIMER_EXTENSION=sleep-timer@local          # Quick Settings sleep timer (shuts the laptop down)
BATTERY_EXTENSION=battery-card@local       # desktop card: battery life per power mode
LOCAL_EXTENSION=touchscreen-toggle@local
# ThinkPad touchscreen (i2c HID). The touchscreen button is only installed where this exists.
TOUCH_DEV=/sys/bus/i2c/drivers/i2c_hid_acpi/i2c-RAYD0001:00
BATTERY=/sys/class/power_supply/BAT0

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33mwarning: %s\033[0m\n' "$*" >&2; }

step_packages() {
  sudo apt-get update
  sudo apt-get install -y curl git unzip sassc libglib2.0-dev-bin dconf-cli python3 \
    gnome-shell-extension-manager gnome-sushi gnome-tweaks fonts-inter fonts-jetbrains-mono
}

step_themes() {
  local tmp; tmp=$(mktemp -d)
  local gh=https://github.com/vinceliuice
  [ -d ~/.themes/WhiteSur-Dark ] || {
    git clone --depth 1 "$gh/WhiteSur-gtk-theme.git" "$tmp/gtk" && (cd "$tmp/gtk" && ./install.sh -l)
  }
  [ -d ~/.local/share/icons/WhiteSur ] || {
    git clone --depth 1 "$gh/WhiteSur-icon-theme.git" "$tmp/icons" && (cd "$tmp/icons" && ./install.sh)
  }
  [ -d ~/.local/share/icons/WhiteSur-cursors ] || {
    git clone --depth 1 "$gh/WhiteSur-cursors.git" "$tmp/cursors" && (cd "$tmp/cursors" && ./install.sh)
  }
  mkdir -p ~/.local/bin && install -m755 "$REPO/bin/fix-app-icons" ~/.local/bin/fix-app-icons
  ~/.local/bin/fix-app-icons || warn "fix-app-icons failed (not fatal)"
  rm -rf "$tmp"
}

# Download one extension for this machine's GNOME version and install it.
ego_install() {
  local uuid=$1 major tmp path
  major=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
  tmp=$(mktemp -d)
  path=$(curl -fsS "https://extensions.gnome.org/extension-info/?uuid=$uuid&shell_version=$major" \
    | python3 -I -c 'import sys, json; print(json.load(sys.stdin)["download_url"])') || {
      warn "no version of $uuid for GNOME $major"; rm -rf "$tmp"; return 1; }
  curl -fsSL -o "$tmp/e.zip" "https://extensions.gnome.org$path" \
    && gnome-extensions install --force "$tmp/e.zip"
  local rc=$?; rm -rf "$tmp"; return $rc
}

step_extensions() {
  local want=() uuid
  for uuid in "${EGO_EXTENSIONS[@]}"; do
    ego_install "$uuid" && want+=("$uuid") || warn "skipped $uuid"
  done
  mkdir -p ~/.local/share/gnome-shell/extensions
  cp -r "$REPO/extensions/$TIMER_EXTENSION" ~/.local/share/gnome-shell/extensions/
  want+=("$TIMER_EXTENSION")
  if [ -e "$BATTERY/energy_now" ]; then   # the card needs watt-hour readings
    cp -r "$REPO/extensions/$BATTERY_EXTENSION" ~/.local/share/gnome-shell/extensions/
    want+=("$BATTERY_EXTENSION")
  fi
  if [ -e "$TOUCH_DEV" ]; then
    cp -r "$REPO/extensions/$LOCAL_EXTENSION" ~/.local/share/gnome-shell/extensions/
    want+=("$LOCAL_EXTENSION")
  else
    echo "No supported touchscreen found: skipping the touchscreen button."
  fi
  # Merge into the current list (keeps Ubuntu's own entries); turn off Ubuntu's dock and desktop icons.
  local merged
  merged=$(python3 -I - "$(gsettings get org.gnome.shell enabled-extensions)" "${want[@]}" <<'PY'
import ast, sys
current = ast.literal_eval(sys.argv[1].removeprefix("@as "))
drop = {"ubuntu-dock@ubuntu.com", "ding@rastersoft.com"}
print([e for e in current if e not in drop] + [w for w in sys.argv[2:] if w not in current])
PY
  ) && gsettings set org.gnome.shell enabled-extensions "$merged"
  gsettings set org.gnome.shell disabled-extensions \
    "['ubuntu-dock@ubuntu.com', 'ding@rastersoft.com', 'tiling-assistant@ubuntu.com']"
}

step_wallpapers() {
  mkdir -p ~/.local/share/backgrounds ~/Pictures/Wallpapers
  cp "$REPO"/wallpapers/current/*.jpg ~/.local/share/backgrounds/
  cp "$REPO"/wallpapers/extra/*.jpg ~/Pictures/Wallpapers/
}

step_settings() {
  sed "s#@HOME@#$HOME#g" "$REPO/settings/gnome.dconf" | dconf load /
}

step_system() {
  sudo install -m644 "$REPO/system/99-desktop-responsiveness.conf" /etc/sysctl.d/
  sudo sysctl --system >/dev/null
  sudo systemctl disable NetworkManager-wait-online.service 2>/dev/null || true

  if [ -e "$BATTERY/charge_control_end_threshold" ]; then
    sudo install -m644 "$REPO/system/battery-limit.service" /etc/systemd/system/
    sudo systemctl daemon-reload && sudo systemctl enable --now battery-limit.service
  else
    echo "No battery charge-limit support: skipping the 75-80% limit."
  fi

  if [ -e "$TOUCH_DEV" ]; then
    sudo install -m755 -o root -g root "$REPO/system/touchscreen-toggle" /usr/local/bin/touchscreen-toggle
    local rule; rule=$(mktemp)
    echo "$USER ALL=(root) NOPASSWD: /usr/local/bin/touchscreen-toggle" > "$rule"
    if sudo visudo -cf "$rule" >/dev/null; then
      sudo install -m440 -o root -g root "$rule" /etc/sudoers.d/touchscreen-toggle
    else
      warn "sudoers rule failed validation; touchscreen button not enabled"
    fi
    rm -f "$rule"
  fi
}

thinklmi=/sys/class/firmware-attributes/thinklmi/attributes
set_bios() { # name value
  [ -d "$thinklmi/$1" ] || { warn "$1 not available on this machine (not a ThinkPad, or no think-lmi)"; return 1; }
  echo "$2" | sudo tee "$thinklmi/$1/current_value" >/dev/null && echo "$1 = $2 (reboot to apply)"
}
step_thinkpad-bios() { set_bios FnCtrlKeySwap Enable; }
step_deep-sleep()    { set_bios SleepState Linux; }

DEFAULT_STEPS=(packages themes extensions wallpapers settings system)
STEPS=("$@"); [ ${#STEPS[@]} -gt 0 ] || STEPS=("${DEFAULT_STEPS[@]}")

if ! grep -qi ubuntu /etc/os-release; then warn "this is built for Ubuntu; other distros are untested"; fi
failed=()
for s in "${STEPS[@]}"; do
  declare -F "step_$s" >/dev/null || { echo "unknown step: $s" >&2; exit 2; }
  say "$s"
  "step_$s" || failed+=("$s")
done

say "done"
[ ${#failed[@]} -eq 0 ] || warn "steps with problems: ${failed[*]} (re-run just those: ./install.sh ${failed[*]})"
echo "Log out and back in (or reboot) so the new extensions and theme load."
