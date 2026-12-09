import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {QuickMenuToggle, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';

const ICON = 'alarm-symbolic';
// [minutes, label]. The 1-minute entry exists so you can test the full shutdown path.
const OPTIONS = [
    [1, 'Test (1 min)'], [15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'],
    [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours'], [180, '3 hours'],
];
const DEFAULT_MINUTES = 30;
const WARN_SECONDS = 60;   // notify this long before shutting down
const GRACE_SECONDS = 30;  // minimum warning if the deadline passed while suspended
const TICK_SECONDS = 10;
const SHUTDOWN = ['gnome-session-quit', '--power-off', '--force', '--no-prompt'];

const SleepTimerToggle = GObject.registerClass(
class SleepTimerToggle extends QuickMenuToggle {
    _init() {
        super._init({title: 'Sleep timer', iconName: ICON, toggleMode: false});
        this._deadline = 0;      // wall-clock microseconds; wall clock so a suspended laptop still counts
        this._warned = false;
        this._lastMinutes = DEFAULT_MINUTES;

        this.menu.setHeader(ICON, 'Sleep timer', 'Shut down after');
        for (const [minutes, label] of OPTIONS)
            this.menu.addAction(label, () => this._start(minutes, label));
        this.menu.addAction('Cancel timer', () => this._cancel());

        this.connect('clicked', () => {
            if (this._deadline)
                this._cancel();
            else
                this._start(this._lastMinutes, `${this._lastMinutes} minutes`);
        });
        this._render();
    }

    _secondsLeft() {
        return Math.ceil((this._deadline - GLib.get_real_time()) / 1e6);
    }

    _start(minutes, label) {
        this._deadline = GLib.get_real_time() + minutes * 60 * 1e6;
        this._warned = false;
        if (minutes > 1)
            this._lastMinutes = minutes;
        Main.notify('Sleep timer', `The laptop will shut down in ${label}.`);
        this._render();
    }

    _cancel() {
        if (!this._deadline)
            return;
        this._deadline = 0;
        Main.notify('Sleep timer', 'Cancelled.');
        this._render();
    }

    tick() {
        if (!this._deadline)
            return;
        const left = this._secondsLeft();
        if (!this._warned && left <= WARN_SECONDS) {
            this._warned = true;
            if (left < GRACE_SECONDS)
                this._deadline = GLib.get_real_time() + GRACE_SECONDS * 1e6;
            Main.notify('Sleep timer',
                'Shutting down in about a minute. Click the Sleep timer button to cancel.');
        } else if (left <= 0) {
            this._shutdown();
            return;
        }
        this._render();
    }

    _shutdown() {
        this._deadline = 0;
        this._render();
        try {
            Gio.Subprocess.new(SHUTDOWN, Gio.SubprocessFlags.NONE);
        } catch (e) {
            logError(e, 'sleep-timer: could not power off');
            Main.notify('Sleep timer', 'Could not shut down automatically.');
        }
    }

    _render() {
        this.checked = this._deadline !== 0;
        this.subtitle = this._deadline ? `${Math.max(1, Math.ceil(this._secondsLeft() / 60))} min left` : 'Off';
    }
});

const SleepTimerIndicator = GObject.registerClass(
class SleepTimerIndicator extends SystemIndicator {
    _init() {
        super._init();
        this._toggle = new SleepTimerToggle();
        this.quickSettingsItems.push(this._toggle);

        // Top-bar alarm icon, shown only while a timer is running.
        this._icon = this._addIndicator();
        this._icon.iconName = ICON;
        this._toggle.bind_property('checked', this._icon, 'visible', GObject.BindingFlags.SYNC_CREATE);

        this._pollId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._toggle.tick();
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

export default class SleepTimerExtension extends Extension {
    enable() {
        this._indicator = new SleepTimerIndicator();
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
