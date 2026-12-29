import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {isVirtual} from './lib/interfaces.js';
import {listInterfaces} from './lib/system.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default class UjanbhatiPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const group = new Adw.PreferencesGroup();
        const page = new Adw.PreferencesPage();
        page.add(group);
        window.add(page);

        group.add(await this._buildInterfaceRow(settings));

        const weekRow = new Adw.ComboRow({
            title: 'Week starts on',
            model: Gtk.StringList.new(WEEKDAYS),
            selected: settings.get_int('week-start'),
        });
        weekRow.connect('notify::selected', () => settings.set_int('week-start', weekRow.selected));
        group.add(weekRow);

        const intervalRow = new Adw.SpinRow({
            title: 'Update speed every',
            subtitle: 'Seconds',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 10, step_increment: 1}),
        });
        settings.bind('refresh-interval', intervalRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(intervalRow);
    }

    async _buildInterfaceRow(settings) {
        const saved = settings.get_string('interface');
        const names = (await listInterfaces()).filter(name => !isVirtual(name));
        // Keep the saved choice even if that interface is unplugged.
        if (saved && !names.includes(saved)) {
            names.push(saved);
        }

        const values = ['', ...names];
        const row = new Adw.ComboRow({
            title: 'Network interface',
            model: Gtk.StringList.new(['Automatic', ...names]),
            selected: values.indexOf(saved),
        });
        row.connect('notify::selected', () => settings.set_string('interface', values[row.selected]));
        return row;
    }
}
