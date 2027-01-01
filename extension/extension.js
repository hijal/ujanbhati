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
import {UsageError, describeUpdate, summarize} from './lib/usage.js';
import {UsageView} from './lib/usageView.js';

function logUnlessCancelled(error) {
    if (!isCancelled(error)) {
        console.error('Ujanbhati:', error);
    }
}

function isCancelled(error) {
    return error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
}

const Indicator = GObject.registerClass(
class UjanbhatiIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Ujanbhati');

        this._settings = extension.getSettings();
        this._cancellable = new Gio.Cancellable();
        this._ifaceRequest = 0;
        this._usageRequest = 0;
        this._updatingSpeed = false;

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
        this._ifaceReady = this._updateInterface();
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
        const request = ++this._ifaceRequest;
        const manual = this._settings.get_string('interface');
        if (manual) {
            this._setInterface(manual);
            return;
        }

        try {
            const iface = await detectInterface(this._cancellable);
            if (request === this._ifaceRequest) {
                this._setInterface(iface);
            }
        } catch (error) {
            logUnlessCancelled(error);
        }
    }

    // Sampling again for an unchanged interface would measure a few milliseconds and show a wrong speed.
    _setInterface(iface) {
        if (iface === this._iface) {
            return;
        }

        this._iface = iface;
        if (iface && iface !== this._settings.get_string('last-interface')) {
            this._settings.set_string('last-interface', iface);
        }
        this._startTimer();
        this._updateSpeed();
    }

    async _updateSpeed() {
        if (this._updatingSpeed) {
            return;
        }

        this._updatingSpeed = true;
        try {
            let iface, sample;
            do {
                iface = this._iface;
                sample = iface ? await readCounters(iface, this._cancellable) : null;
            } while (iface !== this._iface);
            if (this._cancellable.is_cancelled()) {
                return;
            }
            this._showSpeed(speedBetween(this._sample, sample));
            this._sample = sample;
        } catch (error) {
            logUnlessCancelled(error);
        } finally {
            this._updatingSpeed = false;
        }
    }

    _showSpeed(speed) {
        this._downLabel.text = `↓ ${speed ? formatSpeed(speed.rx) : '–'}`;
        this._upLabel.text = `↑ ${speed ? formatSpeed(speed.tx) : '–'}`;
    }

    async _updateUsage() {
        const request = ++this._usageRequest;
        if (this._iface === undefined) {
            await this._ifaceReady;
            if (this._cancellable.is_cancelled() || request !== this._usageRequest) {
                return;
            }
        }

        const online = Boolean(this._iface);
        const iface = this._iface || this._settings.get_string('last-interface');
        if (!iface) {
            this._showNote('No network connection.');
            return;
        }

        try {
            const usage = await readUsage(iface, this._cancellable);
            const present = await readCounters(iface, this._cancellable) !== null;
            if (request !== this._usageRequest) {
                return;
            }

            const summary = summarize(usage, new Date(), this._settings.get_int('week-start'));
            this._usageView.update(summary);
            this._usageView.show();
            this._note.text = describeUpdate(summary, {iface, online, present});
        } catch (error) {
            if (error instanceof UsageError) {
                if (request === this._usageRequest) {
                    this._showNote(error.message);
                }
            } else if (!isCancelled(error)) {
                console.error('Ujanbhati:', error);
                if (request === this._usageRequest) {
                    this._showNote('Could not read data usage from vnStat.');
                }
            }
        }
    }

    _showNote(text) {
        this._usageView.hide();
        this._note.text = text;
    }

    destroy() {
        this._cancellable.cancel();
        this._ifaceRequest++;
        this._usageRequest++;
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
