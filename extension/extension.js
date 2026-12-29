import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {formatSpeed} from './lib/format.js';
import {speedBetween} from './lib/speed.js';
import {detectInterface, isCancelled, readCounters, readUsage} from './lib/system.js';
import {UsageError, summarize} from './lib/usage.js';
import {UsageView} from './lib/usageView.js';

const DETECT_EVERY_US = 5 * 1e6;
const USAGE_REFRESH_SECONDS = 60;

const USAGE_ERRORS = {
    'not-installed': 'Install vnStat to see your data usage:\nsudo apt install vnstat',
    'not-running': 'vnStat is not running. Start it with:\nsudo systemctl enable --now vnstat',
    'no-data': 'vnStat has no data for this connection yet.\nCheck again in a few minutes.',
    'failed': 'Could not read data usage from vnStat.',
};

function formatDay(date) {
    return date.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
}

function formatTime(date) {
    return date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'});
}

const Indicator = GObject.registerClass(
class UjanbhatiIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Ujanbhati');

        this._settings = extension.getSettings();
        this._cancellable = new Gio.Cancellable();
        this._iface = null;
        this._detectedAt = 0;
        this._sample = null;
        this._ticking = false;
        this._tickId = 0;
        this._usageId = 0;
        this._usageRequest = 0;

        this._buildPanel();
        this._buildMenu(extension);

        this._settings.connectObject(
            'changed::interface', () => this._onInterfaceSetting(),
            'changed::week-start', () => this._refreshUsage(),
            'changed::refresh-interval', () => this._startTicking(),
            this);
        this.menu.connectObject('open-state-changed', (_menu, open) => this._onMenuToggled(open), this);

        this._startTicking();
    }

    _buildPanel() {
        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        const addSpeed = arrow => {
            const pair = new St.BoxLayout({style_class: 'ujanbhati-pair'});
            const label = new St.Label({style_class: 'ujanbhati-speed', y_align: Clutter.ActorAlign.CENTER});
            pair.add_child(new St.Label({text: arrow, y_align: Clutter.ActorAlign.CENTER}));
            pair.add_child(label);
            box.add_child(pair);
            return label;
        };
        this._downLabel = addSpeed('↓');
        this._upLabel = addSpeed('↑');
        this.add_child(box);
        this._showSpeed(null);
    }

    _buildMenu(extension) {
        const section = new PopupMenu.PopupMenuSection();
        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-menu',
            x_expand: true,
        });
        this._usageView = new UsageView();
        this._usageView.hide();
        this._note = new St.Label({style_class: 'ujanbhati-note', text: 'Loading…'});
        box.add_child(this._usageView);
        box.add_child(this._note);
        section.actor.add_child(box);
        this.menu.addMenuItem(section);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Settings', () => extension.openPreferences());
    }

    _onInterfaceSetting() {
        this._detectedAt = 0;
        this._runTick();
    }

    _startTicking() {
        if (this._tickId) {
            GLib.source_remove(this._tickId);
        }
        const seconds = this._settings.get_int('refresh-interval');
        this._tickId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            this._runTick();
            return GLib.SOURCE_CONTINUE;
        });
        this._runTick();
    }

    _runTick() {
        if (this._ticking) {
            return;
        }
        this._ticking = true;
        this._tick()
            .catch(error => {
                if (!isCancelled(error)) {
                    console.error('Ujanbhati: could not read the network speed', error);
                }
            })
            .finally(() => (this._ticking = false));
    }

    async _tick() {
        await this._updateInterface();
        const sample = this._iface ? await readCounters(this._iface, this._cancellable) : null;
        if (this._cancellable.is_cancelled()) {
            return;
        }

        if (!sample) {
            this._detectedAt = 0;
        }
        this._showSpeed(speedBetween(this._sample, sample));
        this._sample = sample;
    }

    async _updateInterface() {
        const now = GLib.get_monotonic_time();
        if (this._detectedAt && now - this._detectedAt < DETECT_EVERY_US) {
            return;
        }
        this._detectedAt = now;

        const iface = this._settings.get_string('interface') || await detectInterface(this._cancellable);
        if (iface === this._iface || this._cancellable.is_cancelled()) {
            return;
        }
        this._iface = iface;
        this._refreshUsage();
    }

    _showSpeed(speed) {
        this._downLabel.text = speed ? formatSpeed(speed.rx) : '–';
        this._upLabel.text = speed ? formatSpeed(speed.tx) : '–';
    }

    _onMenuToggled(open) {
        this._stopUsageTimer();
        if (!open) {
            return;
        }
        this._refreshUsage();
        this._usageId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, USAGE_REFRESH_SECONDS, () => {
            this._refreshUsage();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopUsageTimer() {
        if (this._usageId) {
            GLib.source_remove(this._usageId);
        }
        this._usageId = 0;
    }

    async _refreshUsage() {
        if (!this.menu.isOpen) {
            return;
        }

        const request = ++this._usageRequest;
        let summary = null;
        let note;
        try {
            if (this._iface) {
                const usage = await readUsage(this._iface, this._cancellable);
                summary = summarize(usage, new Date(), this._settings.get_int('week-start'));
                note = this._describe(summary);
            } else {
                note = 'No network connection.';
            }
        } catch (error) {
            if (isCancelled(error)) {
                return;
            }
            const code = error instanceof UsageError ? error.code : 'failed';
            if (code === 'failed') {
                console.error('Ujanbhati: could not read data usage', error);
            }
            note = USAGE_ERRORS[code];
        }

        // Ignore the result if the extension was disabled or a newer request started.
        if (this._cancellable.is_cancelled() || request !== this._usageRequest) {
            return;
        }
        if (summary) {
            this._usageView.update(summary);
        }
        this._usageView.visible = summary !== null;
        this._note.text = note;
    }

    _describe({stale, updated, partialSince}) {
        const lines = [];
        if (partialSince) {
            lines.push(`Counting since ${formatDay(partialSince)}`);
        }
        if (updated) {
            lines.push(`${this._iface}, updated ${stale ? `${formatDay(updated)} ` : ''}${formatTime(updated)}`);
        }
        if (stale) {
            lines.push('vnStat may have stopped. Start it with:\nsudo systemctl enable --now vnstat');
        }
        return lines.join('\n');
    }

    destroy() {
        this._cancellable.cancel();
        if (this._tickId) {
            GLib.source_remove(this._tickId);
        }
        this._tickId = 0;
        this._stopUsageTimer();
        this._settings.disconnectObject(this);
        this.menu.disconnectObject(this);
        super.destroy();
    }
});

export default class UjanbhatiExtension extends Extension {
    enable() {
        this._indicator = new Indicator(this);

        const systemIcons = Main.panel.statusArea.quickSettings.container;
        const index = systemIcons.get_parent().get_children().indexOf(systemIcons);
        Main.panel.addToStatusArea(this.uuid, this._indicator, index, 'right');
    }

    disable() {
        this._indicator.destroy();
        this._indicator = null;
    }
}
