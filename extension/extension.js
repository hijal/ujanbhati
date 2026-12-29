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
import {detectInterface, readCounters, readUsage} from './lib/system.js';
import {UsageError, summarize} from './lib/usage.js';
import {UsageView} from './lib/usageView.js';

function logUnlessCancelled(error) {
    if (!(error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))) {
        console.error('Ujanbhati:', error);
    }
}

const Indicator = GObject.registerClass(
class UjanbhatiIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Ujanbhati');

        this._settings = extension.getSettings();
        this._cancellable = new Gio.Cancellable();

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._downLabel = this._addSpeedLabel(box);
        this._upLabel = this._addSpeedLabel(box);
        this.add_child(box);
        this._buildMenu(extension);

        this._settings.connectObject(
            'changed::interface', () => this._updateInterface(),
            'changed::refresh-interval', () => this._startTimer(),
            this);
        Gio.NetworkMonitor.get_default().connectObject('network-changed', () => this._updateInterface(), this);
        this.menu.connectObject('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                this._updateUsage();
            }
        }, this);

        this._showSpeed(null);
        this._updateInterface();
        this._startTimer();
    }

    _addSpeedLabel(box) {
        const label = new St.Label({style_class: 'ujanbhati-speed', y_align: Clutter.ActorAlign.CENTER});
        box.add_child(label);
        return label;
    }

    _buildMenu(extension) {
        this._usageView = new UsageView();
        this._usageView.hide();
        this._note = new St.Label({style_class: 'ujanbhati-small', text: 'Loading…'});

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-menu',
        });
        box.add_child(this._usageView);
        box.add_child(this._note);

        const section = new PopupMenu.PopupMenuSection();
        section.actor.add_child(box);
        this.menu.addMenuItem(section);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Settings', () => extension.openPreferences());
    }

    _startTimer() {
        this._stopTimer();
        const seconds = this._settings.get_int('refresh-interval');
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            this._updateSpeed();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
    }

    async _updateInterface() {
        try {
            this._iface = this._settings.get_string('interface') || await detectInterface(this._cancellable);
        } catch (error) {
            logUnlessCancelled(error);
        }
    }

    async _updateSpeed() {
        try {
            const sample = this._iface ? await readCounters(this._iface, this._cancellable) : null;
            this._showSpeed(speedBetween(this._sample, sample));
            this._sample = sample;
        } catch (error) {
            logUnlessCancelled(error);
        }
    }

    _showSpeed(speed) {
        this._downLabel.text = `↓ ${speed ? formatSpeed(speed.rx) : '–'}`;
        this._upLabel.text = `↑ ${speed ? formatSpeed(speed.tx) : '–'}`;
    }

    async _updateUsage() {
        if (!this._iface) {
            this._showNote('No network connection.');
            return;
        }

        try {
            const usage = await readUsage(this._iface, this._cancellable);
            const summary = summarize(usage, new Date(), this._settings.get_int('week-start'));
            this._usageView.update(summary);
            this._usageView.show();
            this._note.text = summary.stale
                ? `vnStat has not updated since ${summary.updated.toLocaleString()}.\nStart it with:\nsudo systemctl enable --now vnstat`
                : `${this._iface}, updated ${summary.updated.toLocaleTimeString(undefined, {timeStyle: 'short'})}`;
        } catch (error) {
            if (error instanceof UsageError) {
                this._showNote(error.message);
            } else {
                logUnlessCancelled(error);
            }
        }
    }

    _showNote(text) {
        this._usageView.hide();
        this._note.text = text;
    }

    destroy() {
        this._cancellable.cancel();
        this._stopTimer();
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
