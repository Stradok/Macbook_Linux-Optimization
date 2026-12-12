# Macbook_Linux-Optimization

Turn an Ubuntu laptop into a MacBook-style, fast and battery-friendly machine with one script.
Built and tested on a ThinkPad T14 Gen 2i running Ubuntu 26.04 with GNOME 50 (Wayland).

## Install

On the new laptop (Ubuntu with GNOME), in a terminal:

```bash
git clone https://github.com/Stradok/Macbook_Linux-Optimization.git
cd Macbook_Linux-Optimization && ./install.sh
```

Run it as your normal user, not with `sudo`. It asks for your password when it needs it.
When it finishes, **log out and back in** so the extensions and theme load.
It is safe to re-run.

## What you get

| Step | What it does |
|---|---|
| `packages` | Installs fonts (Inter, JetBrains Mono), Extension Manager, Tweaks, and Quick Look (`gnome-sushi`: press Space on a file in Files) |
| `themes` | macOS look: WhiteSur GTK theme, icons and cursors (downloaded from vinceliuice's repos), plus Mac-style icons for apps like Firefox, VS Code and Spotify |
| `extensions` | Floating dock with magnify (Dash2Dock Lite), blur and glass top bar (Blur my Shell), Spotlight-style search (Search Light), Apple-logo menu (Logo Menu), Magic Lamp minimize, wobbly windows, desktop widgets (Glass Widgets), a **Battery card** (battery life per power mode, learned as you use each one), Just Perfection, User Themes, and a **Sleep timer** button in Quick Settings (shut down after 15 min to 3 h, with a warning you can cancel). Turns Ubuntu's own dock and desktop icons off |
| `wallpapers` | The WhiteSur and Monterey wallpapers, and the one used on the original machine |
| `settings` | All the GNOME settings: theme, fonts, notifications at the top right, Mac-style shortcuts (`Super+W`/`Super+Q` close, `Super+L` lock, `Super+Shift+5` screenshot), 5-minute auto-lock, Night Light, smooth trackpad, extension settings |
| `system` | Snappier memory settings, faster boot, battery charge limit 75-80% (if supported), and the touchscreen on/off button in Quick Settings (ThinkPad T14 touchscreen only) |

Run only some steps: `./install.sh settings wallpapers`

### Opt-in ThinkPad BIOS steps

These change BIOS settings, so they are never part of the default run:

```bash
./install.sh thinkpad-bios   # swap Fn and Ctrl keys (takes effect after reboot)
./install.sh deep-sleep      # S3 deep sleep: much less battery drain with the lid closed
```

They need the `think-lmi` firmware interface and no BIOS supervisor password.
Deep sleep made the first boot after the change fail twice on the original machine before it
booted normally. Save your work first. To undo it, run
`echo Windows10 | sudo tee /sys/class/firmware-attributes/thinklmi/attributes/SleepState/current_value`
(or press F1 at boot: Config, Power, Sleep State).

## Power tips

- Use the **Balanced** power profile. It still boosts the CPU when needed and keeps the fan quiet.
- Battery limit is 75-80%. To charge fully once: `echo 100 | sudo tee /sys/class/power_supply/BAT0/charge_control_end_threshold`
  (it goes back to 80% after a reboot).

## Undo

- Settings: `dconf reset -f /org/gnome/` resets all GNOME settings to defaults.
- Extensions: turn them off in Extension Manager.
- Battery limit: `sudo systemctl disable --now battery-limit.service`
- Touchscreen button: `sudo rm /usr/local/bin/touchscreen-toggle /etc/sudoers.d/touchscreen-toggle`
- System tweaks: `sudo rm /etc/sysctl.d/99-desktop-responsiveness.conf`

## Update the repo from your own machine

After you change settings on the source laptop, run `./export-settings.sh`, then commit and push.
It saves only an allowlist of look-and-feel settings. Personal data such as recent folders,
per-app notification lists and location is not exported, and your home path is stored as `@HOME@`.

## Notes and limits

- Tested only on the machine above. Other laptops and other GNOME versions may differ.
- Extensions are downloaded from extensions.gnome.org for **your** GNOME version, so they may be newer than the ones
  the settings were saved with. If one is missing for your version, the installer skips it and says so.
- Wayland needs a log out and back in to load newly installed extensions.
- The battery limit and touchscreen button are skipped automatically on laptops without that hardware.

## Credits and licenses

- Scripts in this repo: MIT (see `LICENSE`).
- WhiteSur theme, icons, cursors and wallpapers by [vinceliuice](https://github.com/vinceliuice) (themes downloaded at install time).
  The WhiteSur and Monterey wallpaper files in `wallpapers/extra` come from vinceliuice/WhiteSur-wallpapers (MIT).
- `wallpapers/current` is a photo from Unsplash, used under the Unsplash License.
- Each GNOME extension is downloaded from extensions.gnome.org and keeps its own license and authors.
