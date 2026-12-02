'use strict';
'require view';
'require ui';
'require zte-pon.api as api';

function parseEvents(raw) {
	var parsed = api.parseJsonSafe(raw, null);
	if (Array.isArray(parsed))
		return parsed;
	if (parsed && Array.isArray(parsed.events))
		return parsed.events;
	var lines = String(raw || '').split(/\r?\n/).filter(function(l) { return l.trim().length > 0; });
	return lines.map(function(l, idx) {
		return { sequence: idx + 1, kind: 'log', message: l };
	});
}

function formatEventsText(list) {
	if (!Array.isArray(list) || !list.length)
		return '暂无 zte-pond 运行事件记录。';
	return list.slice(-80).reverse().map(function(ev) {
		var seq = (ev.sequence !== undefined) ? ('#' + ev.sequence) : '';
		var tsMs = (ev.timestamp_ms !== undefined) ? Number(ev.timestamp_ms) : Number(ev.ts);
		var ts = '';
		if (isFinite(tsMs) && tsMs > 0) {
			if (tsMs >= 1e12) {
				var d = new Date(tsMs);
				ts = String(d.getHours()).padStart(2, '0') + ':' +
					String(d.getMinutes()).padStart(2, '0') + ':' +
					String(d.getSeconds()).padStart(2, '0');
			} else {
				ts = (tsMs / 1000).toFixed(1) + 's';
			}
		}
		var kind = ev.kind || ev.type || ev.event || 'event';
		var detail = ev.message || ev.detail || ev.msg || '';
		if (!detail) {
			var copy = Object.assign({}, ev);
			delete copy.sequence; delete copy.seq; delete copy.timestamp_ms;
			delete copy.ts; delete copy.kind; delete copy.type; delete copy.event;
			detail = JSON.stringify(copy);
		}
		return [seq, ts, '[' + kind + ']', detail].filter(Boolean).join(' ');
	}).join('\n');
}

function formatOmciText(data) {
	var frames = (data && Array.isArray(data.frames)) ? data.frames : [];
	if (!frames.length)
		return '内核缓冲区暂未捕获到 OMCI 报文。';
	var header = '已捕获总数：' + (data.total_captured || 0) + ' 条，当前显示：' + frames.length + ' 条\n' +
		'----------------------------------------------------------------------------------------------------\n';
	var body = frames.map(function(f, idx) {
		var ts = isFinite(Number(f.mono_ns)) ? (Number(f.mono_ns) / 1e9).toFixed(3) + 's' : '-';
		var dir = String(f.dir || '-').toUpperCase();
		var mic = f.mic_ok ? 'MIC=OK' : 'MIC=NO';
		var tci = isFinite(Number(f.tci)) ? ('0x' + Number(f.tci).toString(16).padStart(4, '0')) : '-';
		var eid = isFinite(Number(f.entity_id)) ? ('0x' + Number(f.entity_id).toString(16).padStart(4, '0')) : '-';
		var act = (f.action_name || String(f.action || '-')) + (f.ak ? 'Resp' : '');
		var me = (f.me_name || 'ME') + '(' + f.class_id + '):' + eid;
		return '[' + String(idx + 1).padStart(2, '0') + '] ' + ts.padStart(9, ' ') + ' ' +
			dir.padEnd(2, ' ') + ' ' + mic + ' TCI=' + tci + ' ' + act + ' ' + me + ' ' + (f.hex || '');
	}).join('\n');
	return header + body;
}

function copyText(text) {
	if (navigator.clipboard && navigator.clipboard.writeText)
		return navigator.clipboard.writeText(text);
	return new Promise(function(resolve, reject) {
		var ta = document.createElement('textarea');
		ta.value = text;
		ta.setAttribute('readonly', 'readonly');
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		try {
			var ok = document.execCommand('copy');
			document.body.removeChild(ta);
			if (ok) resolve(); else reject(new Error('复制失败'));
		} catch (e) {
			document.body.removeChild(ta);
			reject(e);
		}
	});
}

function kvRow(label, value) {
	return E('div', { 'class': 'zont-kv-row' }, [
		E('span', { 'class': 'zont-kv-k' }, label),
		E('span', { 'class': 'zont-kv-v zont-mono' }, (value !== null && value !== undefined && value !== '') ? String(value) : '-')
	]);
}

function actionRow(title, desc, btnEl) {
	return E('div', { 'class': 'zont-action-item' }, [
		E('div', { 'class': 'zont-action-info' }, [
			E('div', { 'class': 'zont-action-title' }, title),
			E('div', { 'class': 'zont-action-desc' }, desc)
		]),
		btnEl
	]);
}

return view.extend({
	outputEl: null,
	loadError: null,

	load: function() {
		var self = this;
		api.ensureCss();
		return Promise.all([
			api.execMgrJson('status-json').then(function(st) {
				self.loadError = null;
				return st || {};
			}).catch(function(err) {
				self.loadError = err && err.message ? err.message : String(err);
				return {};
			}),
			api.execMgr('events').catch(function() { return '[]'; })
		]);
	},

	runAction: function(btn, cmd, label) {
		btn.disabled = true;
		api.execMgr(cmd).then(function() {
			api.notify('info', label + ' 已执行完成。');
		}).catch(function(err) {
			api.notify('error', label + ' 失败：' + (err && err.message ? err.message : String(err)));
		}).then(function() {
			btn.disabled = false;
		});
	},

	runBackupDownload: function(btn, cmd, filename, label) {
		btn.disabled = true;
		api.execMgrJson(cmd).then(function(res) {
			if (!res || !res.path)
				throw new Error('后端未返回备份文件路径');
			var dlName = (res.filename && String(res.filename).trim()) ? String(res.filename).trim() : filename;
			return api.downloadTmpFile(res.path, dlName).then(function() {
				api.notify('info', label + ' 已生成并开始下载。');
			});
		}).catch(function(err) {
			api.notify('error', label + ' 失败：' + (err && err.message ? err.message : String(err)));
		}).then(function() {
			btn.disabled = false;
		});
	},

	render: function(res) {
		var self = this;
		var status = (res && res[0]) || {};
		var drv = status.driver || {};
		var pond = status.pond || {};
		var fac = status.factory || {};
		var opt = status.optical || {};
		var eventsList = parseEvents(res && res[1]);
		var hs = api.humanState(drv, pond);

		var headerEl = E('div', { 'class': 'zont-header' }, [
			E('div', { 'class': 'zont-header-left' }, [
				E('div', { 'class': 'zont-header-icon' }, [api.svgIcon('wrench', 20)]),
				E('div', {}, [
					E('div', { 'class': 'zont-kicker' }, 'DIAGNOSTICS & RECOVERY'),
					E('h2', { 'class': 'zont-header-title' }, '诊断与维护'),
					E('div', { 'class': 'zont-header-sub' },
						'执行光猫重注册、重载配置与光模块校准，备份原厂关键分区，以及查看运行事件、OMCI 抓包与底层寄存器。')
				])
			]),
			E('div', { 'class': 'zont-header-right' }, [
				api.badge(hs.tone, hs.title),
				api.pillCta('返回概览', L.url('admin', 'ont', 'status'), 'dark')
			])
		]);

		/* Card 1: Lightpath Maintenance Actions */
		var actionCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'OPTICAL CONTROL'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('fiber', 17),
						E('span', {}, '光路控制与维护')
					])
				]),
				api.badge('accent', '即刻生效', false)
			]),
			actionRow(
				'重新注册光猫',
				'触发光猫与局端 OLT 重新测距并认证上线（会短暂断网约 5–10 秒）。',
				E('button', {
					'class': 'cbi-button cbi-button-action',
					'click': function(ev) { self.runAction(ev.currentTarget, 'register', '重新注册光猫'); }
				}, '重新注册')
			),
			actionRow(
				'重载光猫配置',
				'将当前 UCI 光猫参数重新下发到内核驱动与 zte-pond 守护进程。',
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) { self.runAction(ev.currentTarget, 'apply', '重载光猫配置'); }
				}, '重载配置')
			),
			actionRow(
				'执行光模块校准',
				'从出厂分区重新加载 BOSA 光功率校准查找表，修复读数偏差。',
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) { self.runAction(ev.currentTarget, 'calibrate', '光模块校准'); }
				}, '执行校准')
			),
			actionRow(
				'停用光口激光器',
				'停止 zte-pond 并关闭激光发射器（会导致光纤断网，仅排障时使用）。',
				E('button', {
					'class': 'cbi-button cbi-button-negative',
					'click': function(ev) {
						var btn = ev.currentTarget;
						ui.showModal('确认停用光口', [
							E('p', {}, '停用后将关闭光口激光发射器并断开光纤联网，确定继续？'),
							E('div', { 'class': 'right' }, [
								E('button', { 'class': 'cbi-button cbi-button-neutral', 'click': ui.hideModal }, '取消'),
								' ',
								E('button', {
									'class': 'cbi-button cbi-button-negative',
									'click': function() {
										ui.hideModal();
										self.runAction(btn, 'stop', '停用光口');
									}
								}, '确认停用')
							])
						]);
					}
				}, '停用光口')
			)
		]);

		/* Card 2: Factory Info & Partition Backups */
		var backupCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'FACTORY PARTITIONS'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('shield', 17),
						E('span', {}, '原厂分区信息与备份')
					])
				]),
				api.badge('accent', fac.param_partition || 'MTD', false)
			]),
			E('div', { 'class': 'zont-kv-list', 'style': 'margin-bottom: 12px;' }, [
				kvRow('机身型号', fac.model || '-'),
				kvRow('出厂 SN', fac.sn || '-'),
				kvRow('出厂 MAC', fac.mac || '-'),
				kvRow('关键分区', '参数 ' + (fac.param_partition || '-') + ' · 校准 ' + (opt.calib_partition || '-'))
			]),
			actionRow(
				'备份原厂参数与校准分区',
				'刷机或换机前建议下载保存原始参数及 BOSA 校准二进制文件。',
				E('div', { 'style': 'display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end;' }, [
					E('button', {
						'class': 'cbi-button cbi-button-neutral',
						'click': function(ev) {
							self.runBackupDownload(ev.currentTarget, 'backup-param', 'zte-pon-mtd-param.bin', '原厂参数分区备份');
						}
					}, '参数分区 (.bin)'),
					E('button', {
						'class': 'cbi-button cbi-button-neutral',
						'click': function(ev) {
							self.runBackupDownload(ev.currentTarget, 'backup-calib', 'zte-pon-mtd-calib.bin', '光模块校准分区备份');
						}
					}, '校准分区 (.bin)')
				])
			),
			actionRow(
				'导出完整脱敏诊断包',
				'自动打包光路状态、运行日志与寄存器快照（已脱敏，不含宽带密码）。',
				E('button', {
					'class': 'cbi-button cbi-button-action',
					'click': function(ev) {
						self.runBackupDownload(ev.currentTarget, 'collect-debug', 'zte-pon-debug.tar.gz', '完整诊断包');
					}
				}, '导出诊断包')
			)
		]);

		/* Card 3: Diagnostic Output Console (RewampUI Nested Tray) */
		var consoleTagEl = E('span', {}, 'zte-pon-mgr events');
		this.outputEl = E('textarea', {
			'class': 'zont-textarea',
			'readonly': 'readonly',
			'wrap': 'off',
			'rows': '20'
		}, formatEventsText(eventsList));

		var diagCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'LIVE CONSOLE'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('terminal', 17),
						E('span', {}, '运行事件与底层诊断输出')
					])
				]),
				api.badge('muted', '只读控制台', false)
			]),
			E('div', { 'class': 'zont-toolbar' }, [
				E('button', {
					'class': 'cbi-button cbi-button-action',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						consoleTagEl.textContent = 'zte-pon-mgr events';
						self.outputEl.value = '正在读取 zte-pond 运行事件...';
						api.execMgr('events').then(function(raw) {
							self.outputEl.value = formatEventsText(parseEvents(raw));
						}).catch(function(err) {
							self.outputEl.value = '读取失败：' + (err && err.message ? err.message : String(err));
						}).then(function() { b.disabled = false; });
					}
				}, '运行事件 (zte-pond)'),
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						consoleTagEl.textContent = 'zte-pon-mgr capture-omci-json';
						self.outputEl.value = '正在抓取内核 OMCI 报文缓冲区...';
						api.execMgrJson('capture-omci-json').then(function(d) {
							self.outputEl.value = formatOmciText(d);
						}).catch(function(err) {
							self.outputEl.value = '抓取失败：' + (err && err.message ? err.message : String(err));
						}).then(function() { b.disabled = false; });
					}
				}, '抓取 OMCI 报文'),
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						consoleTagEl.textContent = 'zte-pon-mgr hw-regs';
						self.outputEl.value = '正在读取底层 PON / NPU 硬件寄存器...';
						api.execMgr('hw-regs').then(function(txt) {
							self.outputEl.value = txt || '(无输出)';
						}).catch(function(err) {
							self.outputEl.value = '读取失败：' + (err && err.message ? err.message : String(err));
						}).then(function() { b.disabled = false; });
					}
				}, '硬件寄存器快照'),
				E('span', { 'class': 'zont-toolbar-spacer' }),
				E('button', {
					'class': 'zont-btn-outline',
					'click': function() {
						copyText(self.outputEl.value || '').then(function() {
							api.notify('info', '诊断输出已复制到剪贴板。');
						}).catch(function(err) {
							api.notify('error', '复制失败：' + (err && err.message ? err.message : String(err)));
						});
					}
				}, '复制输出')
			]),
			E('div', { 'class': 'zont-console-tray' }, [
				E('div', { 'class': 'zont-console-bar' }, [
					consoleTagEl,
					E('span', {}, 'READ-ONLY SNAPSHOT')
				]),
				this.outputEl
			])
		]);

		return E('div', { 'class': 'zont-page' }, [
			headerEl,
			this.loadError ? E('div', { 'class': 'alert-message error' }, '状态读取异常：' + this.loadError) : '',
			E('div', { 'class': 'zont-grid-2' }, [actionCard, backupCard]),
			diagCard
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
