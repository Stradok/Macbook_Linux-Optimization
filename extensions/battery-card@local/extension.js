// Desktop card: battery life per power mode, styled like the Glass Widgets cards.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {addSample, formatHours, historyWatts, learnedWatts} from './estimate.js';

const BATTERY = '/sys/class/power_supply/BAT0';
const HISTORY_DIR = '/var/lib/upower';
const HISTORY_DAYS = 14;
const SAMPLE_SECONDS = 30;
const HISTORY_EVERY_TICKS = 20;
// shortcut: fixed spot under the Glass Widgets System card; add a setting if that column moves.
const X_CENTER = 0.915;
const Y_TOP = 0.54;
const MODES = [
    ['performance', 'Performance'],
    ['balanced', 'Balanced'],
    ['power-saver', 'Power Saver'],
];

function readText(path) {
    try {
        const [, bytes] = GLib.file_get_contents(path);
        return new TextDecoder().decode(bytes).trim();
    } catch {
        return null; // missing file: the caller shows "–"
    }
}

const readNumber = name => Number(readText(`${BATTERY}/${name}`) ?? NaN);

function readHistoryWatts() {
    const prefix = `history-rate-${readText(`${BATTERY}/model_name`)}-`;
    try {
        const dir = GLib.Dir.open(HISTORY_DIR, 0);
        let name;
        while ((name = dir.read_name()) !== null) {
            if (name.startsWith(prefix)) {
                const since = GLib.get_real_time() / 1e6 - HISTORY_DAYS * 86400;
                return historyWatts(readText(`${HISTORY_DIR}/${name}`) ?? '', since);
            }
        }
    } catch (e) {
        console.warn(`battery-card: cannot read upower history: ${e.message}`);
    }
    return null;
}

export default class BatteryCardExtension extends Extension {
    enable() {
        this._dataDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'battery-card']);
        this._modesPath = GLib.build_filenamev([this._dataDir, 'modes.json']);
        this._modes = this._loadModes();
        this._historyWatts = readHistoryWatts();
        this._ticks = 0;

        this._profiles = Gio.DBusProxy.new_for_bus_sync(
            Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
            'org.freedesktop.UPower.PowerProfiles',
            '/org/freedesktop/UPower/PowerProfiles',
            'org.freedesktop.UPower.PowerProfiles', null);
        this._profilesId = this._profiles.connect('g-properties-changed', () => this._render());

        this._buildCard();
        Main.layoutManager._backgroundGroup.add_child(this._card);
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._place());
        this._card.connect('notify::width', () => this._place());
        this._render();
        this._place();

        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SAMPLE_SECONDS, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        GLib.Source.remove(this._timerId);
        Main.layoutManager.disconnect(this._monitorsId);
        this._profiles.disconnect(this._profilesId);
        this._card.destroy();
        this._card = null;
        this._profiles = null;
        this._rows = null;
    }

    _activeMode() {
        return this._profiles.get_cached_property('ActiveProfile')?.unpack() ?? null;
    }

    _loadModes() {
        try {
            return JSON.parse(readText(this._modesPath) ?? '{}');
        } catch (e) {
            console.warn(`battery-card: ignoring damaged ${this._modesPath}: ${e.message}`);
            return {};
        }
    }

    _tick() {
        const mode = this._activeMode();
        if (mode && readText(`${BATTERY}/status`) === 'Discharging') {
            this._modes = addSample(this._modes, mode, readNumber('power_now') / 1e6);
            try {
                GLib.mkdir_with_parents(this._dataDir, 0o700);
                GLib.file_set_contents(this._modesPath, JSON.stringify(this._modes));
            } catch (e) {
                console.warn(`battery-card: cannot save ${this._modesPath}: ${e.message}`);
            }
        }
        if (++this._ticks % HISTORY_EVERY_TICKS === 0)
            this._historyWatts = readHistoryWatts();
        this._render();
    }

    _label(text, styleClass) {
        return new St.Label({text, style_class: styleClass, y_align: Clutter.ActorAlign.CENTER});
    }

    _row(name) {
        const box = new St.BoxLayout({style_class: 'battery-card-row'});
        const cells = [
            this._label(name, 'battery-card-name'),
            this._label('', 'battery-card-value'),
            this._label('', 'battery-card-value'),
        ];
        cells.forEach(cell => box.add_child(cell));
        this._card.add_child(box);
        return {box, now: cells[1], full: cells[2]};
    }

    _buildCard() {
        this._card = new St.BoxLayout({
            style_class: 'battery-card',
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._title = this._label('Battery', 'battery-card-title');
        this._card.add_child(this._title);
        this._left = this._label('', 'battery-card-left');
        this._card.add_child(this._left);
        this._header = this._row('');
        this._rows = new Map(MODES.map(([mode, name]) => [mode, this._row(name)]));
        this._hint = this._label('– = use that mode 10 min unplugged', 'battery-card-footer');
        this._card.add_child(this._hint);
        this._average = this._label('', 'battery-card-footer');
        this._health = this._label('', 'battery-card-footer');
        this._card.add_child(this._average);
        this._card.add_child(this._health);
    }

    _render() {
        const now = readNumber('energy_now') / 1e6;
        const full = readNumber('energy_full') / 1e6;
        const design = readNumber('energy_full_design') / 1e6;
        const limit = readNumber('charge_control_end_threshold') || 100;
        const charged = full * limit / 100;
        const active = this._activeMode();

        this._title.text = `Battery ${readText(`${BATTERY}/capacity`) ?? '–'}%`;
        this._header.now.text = 'Until empty';
        this._header.full.text = `From ${limit}%`;

        // Current mode's own figure once measured, the history average before that.
        const watts = learnedWatts(this._modes, active) ?? this._historyWatts;
        const unplugged = readText(`${BATTERY}/status`) === 'Discharging';
        this._left.text = watts
            ? `${formatHours(now, watts)} ${unplugged ? 'until empty' : 'if unplugged'}`
            : 'Measuring…';

        let unmeasured = false;
        for (const [mode, row] of this._rows) {
            const modeWatts = learnedWatts(this._modes, mode);
            unmeasured ||= !modeWatts;
            row.now.text = modeWatts ? formatHours(now, modeWatts) : '–';
            row.full.text = modeWatts ? formatHours(charged, modeWatts) : '–';
            if (mode === active)
                row.box.add_style_class_name('battery-card-active');
            else
                row.box.remove_style_class_name('battery-card-active');
        }
        this._hint.visible = unmeasured;

        this._average.text = this._historyWatts
            ? `Full ${limit}% lasts ${formatHours(charged, this._historyWatts)} (${HISTORY_DAYS}-day average)`
            : 'No battery history yet';
        const cycles = readText(`${BATTERY}/cycle_count`);
        this._health.text = `Health ${Math.round(full / design * 100)}%${cycles ? ` · ${cycles} cycles` : ''}`;
    }

    _place() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor || !this._card)
            return;
        const [, , width] = this._card.get_preferred_size();
        this._card.set_position(
            Math.round(monitor.x + monitor.width * X_CENTER - width / 2),
            Math.round(monitor.y + monitor.height * Y_TOP));
    }
}
