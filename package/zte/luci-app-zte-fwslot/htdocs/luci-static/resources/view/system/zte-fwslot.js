'use strict';
'require view';
'require rpc';
'require ui';

var callInfo = rpc.declare({
	object: 'luci.zte-fwslot',
	method: 'info',
	expect: { '': {} }
});

var callSwitch = rpc.declare({
	object: 'luci.zte-fwslot',
	method: 'switch',
	params: [ 'reboot' ],
	expect: { '': {} }
});

/* ImmortalWrt and OpenWrt images carry their name in the version, the vendor firmware does not. */
function systemName(version) {
	var m = /^(\w*Wrt)\b/i.exec(version || '');

	return m ? m[1] : _('Vendor firmware');
}

function slotLabel(slot) {
	return _('Slot %s').format(String(slot));
}

function slotVersion(s) {
	return s && s.valid && s.version ? String(s.version) : _('No firmware');
}

return view.extend({
	load: function() {
		return callInfo().catch(function(err) {
			return { error: (err && err.message) ? err.message : String(err || _('unsupported device')) };
		});
	},

	handleSwitch: function(other, runningSlot, runningVersion) {
		var self = this;
		var target = slotLabel(other.slot);
		var targetVersion = other.version || '-';

		/* First confirmation: explain impact and recovery. */
		ui.showModal(_('Switch firmware slot'), [
			E('p', {}, _('Current running system: slot %s (%s).').format(String(runningSlot != null ? runningSlot : '-'), runningVersion || '-')),
			E('p', {}, _('What will happen: the router checks slot %s (%s). If intact, it reboots into it immediately. The network and this page will be unavailable for about 1 to 2 minutes; nothing is erased. The other system may use a different web address.').format(String(other.slot), targetVersion)),
			E('p', {}, _('How to recover: after the other system starts, open its web address and use this page to switch back to slot %s. If the address is unknown, check your router gateway address or use the device recovery page.').format(String(runningSlot != null ? runningSlot : '-'))),
			E('div', { 'class': 'right', 'style': 'display:flex;justify-content:flex-end;gap:8px;' }, [
				E('button', { 'class': 'btn cbi-button cbi-button-neutral', 'click': ui.hideModal }, _('Cancel')),
				E('button', {
					'class': 'btn cbi-button cbi-button-neutral',
					'click': function() { self.showFinalSwitchConfirm(other, runningSlot, runningVersion); }
				}, _('Continue to final confirmation'))
			])
		], 'cbi-modal');
	},

	showFinalSwitchConfirm: function(other, runningSlot, runningVersion) {
		var self = this;
		ui.showModal(_('Final confirmation: switch and reboot'), [
			E('p', { 'style': 'font-weight:600;' }, _('The device will reboot immediately into slot %s (%s). Network access and this page will disconnect during restart.').format(String(other.slot), other.version || '-')),
			E('p', {}, _('Nothing is erased. If the new system cannot be reached, you can restart and choose the previous slot %s or use recovery.').format(String(runningSlot != null ? runningSlot : '-'))),
			E('div', { 'class': 'right', 'style': 'display:flex;justify-content:flex-end;gap:8px;' }, [
				E('button', { 'class': 'btn cbi-button cbi-button-neutral', 'click': ui.hideModal }, _('Cancel')),
				E('button', {
					'class': 'btn cbi-button cbi-button-negative important',
					'click': function() { ui.hideModal(); self.doSwitch(other); }
				}, _('Confirm switch and reboot'))
			])
		], 'cbi-modal');
	},

	doSwitch: function(other) {
		ui.showModal(_('Switch firmware slot'), [
			E('p', { 'class': 'spinning' }, _('Checking the firmware…'))
		]);

		return callSwitch(true).then(function(res) {
			if (res.result !== 0) {
				ui.hideModal();
				ui.addNotification(null, E('p', _('The router did not switch: %s').format(res.message || _('unknown error'))), 'danger');
				return;
			}
			ui.showModal(_('Rebooting…'), [
				E('p', { 'class': 'spinning' }, _('The router is restarting into slot %d. This page does not reload by itself, because the other system may use a different address.').format(other.slot))
			]);
		}).catch(function(err) {
			ui.hideModal();
			ui.addNotification(null, E('p', _('The router did not switch: %s').format(err.message || err)), 'danger');
		});
	},

	render: function(info) {
		info = (info && typeof info === 'object') ? info : {};
		var slots = Array.isArray(info.slots) ? info.slots : [];

		if (info.error || slots.length < 2) {
			return E('div', { 'class': 'cbi-map' }, [
				E('h2', _('Firmware Slots')),
				E('p', { 'class': 'alert-message warning' },
					_('The firmware slots cannot be read: %s').format(info.error || _('no slot information')))
			]);
		}

		var running = info.running;
		var runningSlot = null;
		var other = null;
		for (var i = 0; i < slots.length; i++) {
			if (slots[i].slot === running) runningSlot = slots[i];
			else if (!other) other = slots[i];
		}
		var nextSlot = (info.next != null ? info.next : running);
		var healthyCount = slots.filter(function(s) { return s.valid === true; }).length;
		var runningText = runningSlot && runningSlot.version ? (systemName(runningSlot.version) + ' · ' + runningSlot.version) : _('Unknown');
		var nextText = _('Unknown');
		for (var j = 0; j < slots.length; j++) {
			if (slots[j].slot === nextSlot && slots[j].valid)
				nextText = systemName(slots[j].version) + ' · ' + slots[j].version;
		}
		var healthTone = healthyCount === slots.length ? 'ok' : (runningSlot && runningSlot.valid ? 'warn' : 'err');
		var healthText = healthyCount === slots.length ? _('Both systems are healthy')
			: (runningSlot && runningSlot.valid ? _('Backup slot has no usable firmware') : _('Current firmware is incomplete'));

		var cardStyle = 'padding:14px 16px;border:1px solid var(--border,#dce4f2);border-radius:12px;background:var(--soft,#f4f7fb);';
		var valueStyle = 'font-size:19px;font-weight:650;margin:4px 0;';
		var simpleCards = E('div', { 'style': 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:14px 0;' }, [
			E('div', { 'style': cardStyle }, [
				E('div', { 'class': 'zont-muted', 'style': 'font-size:12.5px;' }, _('Current running system')),
				E('div', { 'style': valueStyle }, runningText),
				E('div', {}, _('Slot %s · %s').format(String(running != null ? running : '-'), runningSlot && runningSlot.valid ? _('Healthy') : _('Incomplete or unknown')))
			]),
			E('div', { 'style': cardStyle }, [
				E('div', { 'class': 'zont-muted', 'style': 'font-size:12.5px;' }, _('Starts next boot')),
				E('div', { 'style': valueStyle }, nextText),
				E('div', {}, _('Slot %s').format(String(nextSlot != null ? nextSlot : '-')))
			]),
			E('div', { 'style': cardStyle }, [
				E('div', { 'class': 'zont-muted', 'style': 'font-size:12.5px;' }, _('System health')),
				E('div', { 'style': valueStyle }, healthText),
				E('div', {}, _('%s of %s slots contain a valid system').format(String(healthyCount), String(slots.length)))
			])
		]);

		var action;
		if (running < 0)
			action = E('p', { 'class': 'alert-message warning' }, _('The running slot is unknown, so switching is not available.'));
		else if (!other || !other.valid)
			action = E('p', { 'class': 'alert-message warning' }, _('The other slot holds no firmware.'));
		else
			action = E('div', { 'class': 'cbi-page-actions', 'style': 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-action important',
					'click': ui.createHandlerFn(this, 'handleSwitch', other, running, runningSlot && runningSlot.version ? runningSlot.version : '')
				}, _('Switch to slot %d (%s) and reboot').format(other.slot, systemName(other.version)))
			]);

		var rows = slots.map(function(s) {
			var state = !s.valid ? _('No firmware')
				: s.slot === running ? _('Running')
				: s.slot === info.next ? _('Starts next')
				: _('Standby');
			return E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td', 'data-title': _('Slot') }, slotLabel(s.slot)),
				E('td', { 'class': 'td', 'data-title': _('System') }, s.valid ? systemName(s.version) : '–'),
				E('td', { 'class': 'td', 'data-title': _('Version') }, s.valid ? s.version : '–'),
				E('td', { 'class': 'td', 'data-title': _('Serial') }, s.valid ? String(s.serial) : '–'),
				E('td', { 'class': 'td', 'data-title': _('State') }, state)
			]);
		});

		var details = E('details', { 'class': 'cbi-section', 'style': 'margin-top:16px;' }, [
			E('summary', { 'style': 'cursor:pointer;font-weight:600;padding:8px 0;' }, _('Technical details (slot number, serial, version)')),
			E('div', { 'style': 'padding:6px 0 2px;font-size:12.5px;color:#586880;line-height:1.6;' },
				_('Technical fields are only needed for troubleshooting or support. Normal users only need the current system, next boot system and health above.')),
			E('table', { 'class': 'table' }, [
				E('tr', { 'class': 'tr table-titles' }, [
					E('th', { 'class': 'th' }, _('Slot')),
					E('th', { 'class': 'th' }, _('System')),
					E('th', { 'class': 'th' }, _('Version')),
					E('th', { 'class': 'th' }, _('Serial')),
					E('th', { 'class': 'th' }, _('State'))
				])
			].concat(rows))
		]);

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', _('Firmware Slots')),
			E('div', { 'class': 'cbi-map-descr' },
				_('The router has two independent systems (slots). You can boot the current system or the backup/vendor system. Switching only selects the next boot slot and reboots; it does not erase data. For normal use keep the current healthy system.')),
			E('div', { 'class': 'zont-context-bar', 'style': 'margin:10px 0;' },
				_('Simple view: check current system, next boot system and health first. Technical slot/serial details are folded at the bottom.')),
			simpleCards,
			action,
			details,
			E('details', { 'class': 'cbi-section', 'style': 'margin-top:10px;' }, [
				E('summary', { 'style': 'cursor:pointer;font-weight:600;padding:8px 0;' }, _('What happens when switching systems?')),
				E('div', { 'style': 'padding:6px 0 2px;font-size:12.5px;line-height:1.7;' }, [
					E('div', {}, _('1. The router checks the target slot firmware before rebooting; if it is damaged, switching is refused.')),
					E('div', {}, _('2. The router restarts into the target slot. Wired, Wi-Fi and this web page will be disconnected for about 1-2 minutes.')),
					E('div', {}, _('3. The other system may use a different LAN address. If you cannot open this page after reboot, set your computer to obtain an IP automatically or try the other system gateway address.')),
					E('div', {}, _('4. Nothing is erased. You can switch back to the previous slot from the same page; if the web page is unreachable, use device recovery or serial console.'))
				])
			])
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
