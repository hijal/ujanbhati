import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {formatBytes} from './format.js';

const BAR_HEIGHT = 72;
const PERIODS = {today: 'Today', week: 'This week', month: 'This month'};

function describeDay({date, rx, tx}) {
    const day = date.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'});
    return `${day}:  ↓ ${formatBytes(rx)}  ↑ ${formatBytes(tx)}`;
}

export const UsageView = GObject.registerClass(
class UjanbhatiUsageView extends St.BoxLayout {
    _init() {
        super._init({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-usage',
        });

        this._graph = new St.BoxLayout({x_expand: true});
        this._graph.layout_manager.homogeneous = true;
        this._caption = new St.Label({style_class: 'ujanbhati-small', x_align: Clutter.ActorAlign.CENTER});

        this.add_child(this._buildTable());
        this.add_child(this._graph);
        this.add_child(this._caption);
    }

    _buildTable() {
        const grid = new Clutter.GridLayout();
        const table = new St.Widget({layout_manager: grid});
        grid.attach(this._buildHeading('Download', 'ujanbhati-download'), 1, 0, 1, 1);
        grid.attach(this._buildHeading('Upload', 'ujanbhati-upload'), 2, 0, 1, 1);
        grid.attach(this._buildHeading('Total'), 3, 0, 1, 1);

        this._cells = {};
        Object.entries(PERIODS).forEach(([period, title], index) => {
            const row = index + 1;
            grid.attach(new St.Label({text: title, x_expand: true, y_align: Clutter.ActorAlign.CENTER}), 0, row, 1, 1);

            this._cells[period] = [1, 2, 3].map(column => {
                const cell = new St.Label({style_class: 'ujanbhati-cell', x_align: Clutter.ActorAlign.END});
                grid.attach(cell, column, row, 1, 1);
                return cell;
            });
            this._cells[period][2].add_style_class_name('ujanbhati-total');
        });

        return table;
    }

    _buildHeading(text, colorClass) {
        const heading = new St.BoxLayout({
            style_class: 'ujanbhati-cell ujanbhati-small',
            x_align: Clutter.ActorAlign.END,
        });
        if (colorClass) {
            heading.add_child(new St.Widget({
                style_class: `ujanbhati-swatch ${colorClass}`,
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        heading.add_child(new St.Label({text}));
        return heading;
    }

    update(summary) {
        for (const period of Object.keys(PERIODS)) {
            const {rx, tx} = summary[period];
            const [download, upload, total] = this._cells[period];
            download.text = formatBytes(rx);
            upload.text = formatBytes(tx);
            total.text = formatBytes(rx + tx);
        }

        const busiest = Math.max(1, ...summary.lastDays.map(({rx, tx}) => rx + tx));
        this._hoveredColumn = null;
        this._graph.destroy_all_children();
        for (const day of summary.lastDays) {
            this._graph.add_child(this._buildDay(day, busiest));
        }
        this._caption.text = 'Last 7 days';
    }

    _buildDay(day, busiest) {
        const column = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-day',
            reactive: true,
            track_hover: true,
            x_expand: true,
            accessible_name: describeDay(day),
        });
        column.connect('notify::hover', () => {
            if (column.hover) {
                this._hoveredColumn = column;
                this._caption.text = describeDay(day);
            } else if (this._hoveredColumn === column) {
                this._hoveredColumn = null;
                this._caption.text = 'Last 7 days';
            }
        });

        const total = day.rx + day.tx;
        const totalHeight = total > 0 ? Math.max(1, Math.round((total / busiest) * BAR_HEIGHT)) : 0;
        let uploadHeight = day.tx > 0 ? Math.max(1, Math.round((day.tx / busiest) * BAR_HEIGHT)) : 0;
        const downloadHeight = day.rx > 0 ? Math.max(1, totalHeight - uploadHeight) : 0;
        if (day.tx > 0 && day.rx > 0 && uploadHeight + downloadHeight > BAR_HEIGHT) {
            uploadHeight = BAR_HEIGHT - downloadHeight;
        }

        const bars = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'ujanbhati-bars',
        });
        bars.add_child(new St.Widget({y_expand: true}));
        if (uploadHeight > 0) {
            bars.add_child(this._buildBar('ujanbhati-upload', uploadHeight));
        }
        if (downloadHeight > 0) {
            bars.add_child(this._buildBar('ujanbhati-download', downloadHeight));
        }

        column.add_child(bars);
        column.add_child(new St.Label({
            text: day.date.toLocaleDateString(undefined, {weekday: 'short'}),
            style_class: 'ujanbhati-small',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        return column;
    }

    _buildBar(colorClass, height) {
        return new St.Widget({
            style_class: `ujanbhati-bar ${colorClass}`,
            style: `height: ${height}px;`,
            x_align: Clutter.ActorAlign.CENTER,
        });
    }
});
