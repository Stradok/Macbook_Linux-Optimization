import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {QuickToggle, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';

const HELPER = '/usr/local/bin/touchscreen-toggle';
const DEVICE_LINK = '/sys/bus/i2c/drivers/i2c_hid_acpi/i2c-RAYD0001:00';
const POLL_SECONDS = 3;

function touchscreenIsOn() {
    return Gio.File.new_for_path(DEVICE_LINK).query_exists(null);
}

const TouchscreenToggle = GObject.registerClass(
class TouchscreenToggle extends QuickToggle {
    _init() {
        super._init({
            title: 'Touchscreen',
            iconName: 'input-touchpad-symbolic',
            toggleMode: true,
        });
        this._busy = false;
        this._clickedId = this.connect('clicked', () => this._onClicked());
        this.syncFromSystem();
    }

    syncFromSystem() {
        const on = touchscreenIsOn();
        if (this.checked !== on)
            this.checked = on;
        this.subtitle = on ? 'On' : 'Off';
    }

    _onClicked() {
        if (this._busy)
            return;
        this._busy = true;
        const wanted = this.checked ? 'on' : 'off';
        try {
            const proc = Gio.Subprocess.new(
                ['sudo', '-n', HELPER, wanted],
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            proc.wait_async(null, (p, res) => {
                try {
                    p.wait_finish(res);
                } catch (e) {
                    logError(e, 'touchscreen-toggle: helper failed');
                }
                this._busy = false;
                this.syncFromSystem();
            });
        } catch (e) {
            logError(e, 'touchscreen-toggle: could not start helper');
            this._busy = false;
            this.syncFromSystem();
        }
    }
});

const TouchscreenIndicator = GObject.registerClass(
class TouchscreenIndicator extends SystemIndicator {
    _init() {
        super._init();
        this._toggle = new TouchscreenToggle();
        this.quickSettingsItems.push(this._toggle);
        this._pollId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, POLL_SECONDS, () => {
            this._toggle.syncFromSystem();
            return GLib.SOURCE_CONTINUE;
        });
    }

    destroy() {
        if (this._pollId) {
            GLib.source_remove(this._pollId);
            this._pollId = 0;
        }
        this.quickSettingsItems.forEach(item => item.destroy());
        super.destroy();
    }
});

export default class TouchscreenToggleExtension extends Extension {
    enable() {
        this._indicator = new TouchscreenIndicator();
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
