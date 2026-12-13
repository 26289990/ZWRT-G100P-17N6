'use strict';
'require view';
'require dom';
'require poll';
'require uci';
'require rpc';
'require form';

var CSS_SHARED_ID = 'zont-stylesheet-v50';
var CSS_SHARED_HREF = L.resource('zte-pon/zte-pon.css') + '?v=50';
var CSS_ROAM_ID = 'zont-roam-stylesheet-v50';
var CSS_ROAM_HREF = L.resource('zte-roam/zte-roam.css') + '?v=50';

function ensureCss() {
	if (typeof document === 'undefined' || !document.getElementById || !document.head)
		return;
	[
		[CSS_SHARED_ID, CSS_SHARED_HREF],
		[CSS_ROAM_ID, CSS_ROAM_HREF]
	].forEach(function(pair) {
		if (document.getElementById(pair[0]))
			return;
		var link = document.createElement('link');
		link.id = pair[0];
		link.rel = 'stylesheet';
		link.href = pair[1];
		document.head.appendChild(link);
	});
}

function makeIcon(name, size) {
	if (typeof document === 'undefined' || typeof document.createElementNS !== 'function')
		return '';
	var ns = 'http://www.w3.org/2000/svg';
	var px = size || 16;
	var svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('width', String(px));
	svg.setAttribute('height', String(px));
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '1.8');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.setAttribute('aria-hidden', 'true');
	var shapes = [];
	if (name === 'wifi') {
		shapes = [
			['path', { d: 'M5 12.55a11 11 0 0 1 14.08 0' }],
			['path', { d: 'M1.42 9a16 16 0 0 1 21.16 0' }],
			['path', { d: 'M8.53 16.11a6 6 0 0 1 6.95 0' }],
			['circle', { cx: 12, cy: 20, r: 0.8 }]
		];
	} else if (name === 'layers') {
		shapes = [
			['polygon', { points: '12 2 2 7 12 12 22 7 12 2' }],
			['polyline', { points: '2 17 12 22 22 17' }],
			['polyline', { points: '2 12 12 17 22 12' }]
		];
	} else if (name === 'activity') {
		shapes = [
			['polyline', { points: '3 12 7.5 12 10.5 5 13.5 19 16.5 12 21 12' }]
		];
	} else if (name === 'users') {
		shapes = [
			['circle', { cx: 9, cy: 8, r: 3.5 }],
			['path', { d: 'M2.5 20a6.5 6.5 0 0 1 13 0' }],
			['circle', { cx: 17, cy: 9, r: 2.5 }],
			['path', { d: 'M16.5 14.5a5 5 0 0 1 5 5.5' }]
		];
	}
	shapes.forEach(function(item) {
		var el = document.createElementNS(ns, item[0]);
		Object.keys(item[1]).forEach(function(k) { el.setAttribute(k, String(item[1][k])); });
		svg.appendChild(el);
	});
	return svg;
}

var callLocalInfo = rpc.declare({
	object: 'usteer',
	method: 'local_info',
	expect: {}
});

var callRemoteInfo = rpc.declare({
	object: 'usteer',
	method: 'remote_info',
	expect: {}
});

var callConnectedClients = rpc.declare({
	object: 'usteer',
	method: 'connected_clients',
	expect: {}
});

var callGetConfig = rpc.declare({
	object: 'usteer',
	method: 'get_config',
	expect: {}
});

var callRoamStats = rpc.declare({
	object: 'usteer',
	method: 'roam_stats',
	expect: {}
});

var callDeviceStatus = rpc.declare({
	object: 'network.device',
	method: 'status',
	params: [ 'name' ],
	expect: {}
});

/* Must match S/package/zte/usteer/files/usteer.init load_zte_roam_overlay() */
var PRESETS = {
	balanced: {
		key: 'balanced',
		title: '均衡模式',
		tag: '原厂对齐 · 推荐',
		desc: '平衡 5G 优先接入与连接稳定性，临界弱信号时才自动升级 3 秒强切。',
		roam_rssi_5g: -70,
		roam_rssi_2g: -60,
		band_steer_5g_bonus: 20,
		band_steer_2g_margin: 10,
		roam_rssi_delta: 10,
		roam_load_limit: 80,
		bounce_limit: 3,
		bounce_dwell_ms: 1200000,
		auto_disassoc_imminent: true
	},
	aggressive: {
		key: 'aggressive',
		title: '积极切频',
		tag: '速度优先',
		desc: '更早触发 5G 升频与跨 AP 漫游，缩短防乒乓冷却时长，适合高密全光 FTTR 覆盖。',
		roam_rssi_5g: -65,
		roam_rssi_2g: -58,
		band_steer_5g_bonus: 20,
		band_steer_2g_margin: 8,
		roam_rssi_delta: 8,
		roam_load_limit: 75,
		bounce_limit: 3,
		bounce_dwell_ms: 900000,
		auto_disassoc_imminent: true
	},
	conservative: {
		key: 'conservative',
		title: '温和优先',
		tag: '稳态防断',
		desc: '放宽触发阈值并默认关闭自动强切升级，仅发送温和 802.11v 建议，适合老旧或敏感终端。',
		roam_rssi_5g: -75,
		roam_rssi_2g: -55,
		band_steer_5g_bonus: 15,
		band_steer_2g_margin: 12,
		roam_rssi_delta: 12,
		roam_load_limit: 85,
		bounce_limit: 3,
		bounce_dwell_ms: 1200000,
		auto_disassoc_imminent: false
	}
};

var PRESET_PLACEHOLDER_FIELDS = [
	['roam_rssi_5g', 'dBm'],
	['roam_rssi_2g', 'dBm'],
	['band_steer_5g_bonus', 'dB'],
	['band_steer_2g_margin', 'dB'],
	['roam_rssi_delta', 'dB'],
	['roam_load_limit', '%'],
	['bounce_limit', '次'],
	['bounce_dwell_ms', 'ms']
];

var REASON_META = {
	'band_2g_to_5g': { label: '2.4G → 5G 升频', tone: 'ok', group: 'band' },
	'band_5g_to_2g': { label: '5G → 2.4G 降频', tone: 'info', group: 'band' },
	'cross_ap':      { label: '跨 AP 漫游', tone: 'violet', group: 'cross' },
	'btm_query':     { label: 'BTM 主动查询', tone: 'info', group: 'cross' },
	'legacy_kick':   { label: '旧终端强制切换', tone: 'err', group: 'cross' },
	'fdb_evict':     { label: 'FDB 静默清旧站', tone: 'ok', group: 'fdb' },
	'bounce_block':  { label: '防乒乓冷却', tone: 'warn', group: 'bounce' }
};

function parseSignedRssi(v) {
	if (typeof v !== 'number')
		return null;
	var s = v > 0x7fffffff ? (v - 0x100000000) : v;
	if (s === 255 || s >= 0 || s < -120)
		return null;
	return s;
}

function fmtSignedRssi(v) {
	var s = parseSignedRssi(v);
	return s === null ? '-' : (s + ' dBm');
}

function fmtAge(ms) {
	if (typeof ms !== 'number' || ms < 0)
		return '-';
	if (ms < 1000)
		return ms + ' ms';
	var sec = Math.floor(ms / 1000);
	if (sec < 60)
		return sec + ' s';
	var min = Math.floor(sec / 60);
	return min + ' m ' + (sec % 60) + ' s';
}

function bandInfo(freq) {
	if (typeof freq !== 'number' || freq <= 0)
		return { key: 'other', label: '-', tone: 'muted' };
	if (freq >= 5925)
		return { key: '6g', label: '6 GHz (' + freq + ')', tone: 'violet' };
	if (freq >= 4900)
		return { key: '5g', label: '5 GHz (' + freq + ')', tone: 'info' };
	return { key: '2g', label: '2.4 GHz (' + freq + ')', tone: 'muted' };
}

function badge(text, tone, showDot) {
	var cls = 'zont-pill' + (tone && tone !== 'muted' ? (' is-' + tone) : '');
	var children = [];
	if (showDot)
		children.push(E('span', { 'class': 'zont-dot' }));
	children.push(E('span', { 'class': 'zont-pill-txt' }, String(text || '-')));
	return E('span', { 'class': cls }, children);
}

function setText(el, txt) {
	var s = (txt !== null && txt !== undefined && txt !== '') ? String(txt) : '-';
	if (el && el.textContent !== s)
		el.textContent = s;
}

function setBadge(el, tone, text) {
	if (!el) return;
	var cls = 'zont-pill' + (tone && tone !== 'muted' ? (' is-' + tone) : '');
	if (el.className !== cls)
		el.className = cls;
	var span = el.querySelector('.zont-pill-txt');
	if (span)
		setText(span, text);
}

function renderRssiMeter(raw) {
	var s = parseSignedRssi(raw);
	if (s === null)
		return E('span', { 'class': 'zont-muted zont-mono' }, '-');
	var level = s >= -60 ? 4 : (s >= -69 ? 3 : (s >= -78 ? 2 : 1));
	var tone = s >= -65 ? 'ok' : (s >= -74 ? 'info' : (s >= -82 ? 'warn' : 'err'));
	return E('span', { 'class': 'zont-rssi-wrap' }, [
		E('span', { 'class': 'zont-rssi-bars', 'aria-hidden': 'true' }, [1, 2, 3, 4].map(function(i) {
			return E('span', { 'class': 'zont-rssi-bar b' + i + (i <= level ? (' on is-' + tone) : '') });
		})),
		E('span', { 'class': 'zont-mono zont-' + tone }, s + ' dBm')
	]);
}

function intRange(min, max, label) {
	return function(section_id, value) {
		if (!value && value !== 0)
			return true;
		if (!/^-?\d+$/.test(String(value).trim()))
			return label + ' 必须为整数';
		var n = parseInt(value, 10);
		if (n < min || n > max)
			return label + ' 范围应为 ' + min + ' ~ ' + max;
		return true;
	};
}

return view.extend({
	runtime: null,
	refs: null,
	formMap: null,
	clientSearch: '',
	clientFilter: 'all',
	eventFilter: 'all',
	activeProfile: 'balanced',

	load: function() {
		ensureCss();
		return Promise.all([
			uci.load('zte_roam').catch(function() { return null; }),
			this.fetchRuntime()
		]);
	},

	fetchRuntime: function() {
		return Promise.all([
			callLocalInfo().catch(function() { return {}; }),
			callRemoteInfo().catch(function() { return {}; }),
			callConnectedClients().catch(function() { return {}; }),
			callGetConfig().catch(function() { return {}; }),
			callRoamStats().catch(function() { return {}; }),
			callDeviceStatus('fttr0').catch(function() { return {}; })
		]).then(function(res) {
			return {
				local: res[0] || {},
				remote: res[1] || {},
				clients: res[2] || {},
				cfg: res[3] || {},
				stats: res[4] || {},
				fttr0: res[5] || {}
			};
		});
	},

	countClients: function(rt) {
		var clients = (rt && rt.clients) || {};
		var n = 0;
		Object.keys(clients).forEach(function(nodeName) {
			n += Object.keys(clients[nodeName] || {}).length;
		});
		return n;
	},

	patchSummary: function(rt) {
		var r = this.refs;
		if (!r) return;
		var stats = (rt && rt.stats) || {};
		var ctr = stats.counters || {};
		var active = !!stats.fttr_roam_enabled;
		var fdbOn = !!stats.fdb_evict_enabled;
		var fttrUp = !!(rt && rt.fttr0 && rt.fttr0.up);
		var localCount = Object.keys((rt && rt.local) || {}).length;
		var remoteCount = Object.keys((rt && rt.remote) || {}).length;
		var clientCount = this.countClients(rt);

		setBadge(r.hdrEngine, active ? 'ok' : 'warn', active ? 'FTTR 智能漫游已启用' : '待机（默认模式）');
		setBadge(r.pillFdb, fdbOn ? 'ok' : 'muted', fdbOn ? 'FDB 零黑洞清旧站：开' : 'FDB 清旧站：关');
		setBadge(r.pillBackhaul, fttrUp ? 'ok' : 'info', fttrUp ? '下联光回程 fttr0：已桥接 UP' : '回程介质：以太网 / 本地 MLD');

		setText(r.kpiNodes, localCount + ' / ' + remoteCount);
		setText(r.kpiNodesSub, '当前在线无线终端 ' + clientCount + ' 台');

		var b25 = ctr.btm_2g_to_5g || 0;
		var b52 = ctr.btm_5g_to_2g || 0;
		setText(r.kpiBand, b25 + ' / ' + b52);
		setText(r.kpiBandSub, '2.4G→5G 升频 / 5G→2.4G 降频');

		setText(r.kpiCross, (ctr.btm_cross_ap || 0) + ' / ' + (ctr.btm_escalated || 0));
		setText(r.kpiCrossSub, '跨 AP 温和 BTM / 临界强切升级');

		var reqTx = ctr.beacon_req_tx || 0;
		var repRx = ctr.beacon_report_rx || 0;
		setText(r.kpi11k, reqTx + ' / ' + repRx);
		setText(r.kpi11kSub, reqTx > 0 ? ('测量应答率 ' + Math.min(100, Math.round((repRx / reqTx) * 100)) + '%') : '按需触发 Active/Passive/Table');

		var fdbOk = ctr.fdb_evict_ok || 0;
		var fdbDeny = (ctr.fdb_evict_denied_fdb || 0) + (ctr.fdb_evict_denied_active || 0);
		setText(r.kpiFdb, fdbOk + ' / ' + fdbDeny);
		setText(r.kpiFdbSub, '静默清旧站 / 防局域网伪造拦截');

		setText(r.kpiBounce, (ctr.bounce_suppressed || 0) + ' / ' + (ctr.btm_rejected || 0));
		setText(r.kpiBounceSub, '防乒乓冷却抑制 / 终端拒绝 BTM');
	},

	buildNodesTable: function(rt) {
		var rows = [];
		var addGroup = function(map, scope, isLocal) {
			Object.keys(map || {}).sort().forEach(function(name) {
				var n = map[name] || {};
				var usable = (n.link_usable === undefined) ? true : !!n.link_usable;
				var band = bandInfo(n.freq);
				var load = Math.max(0, Math.min(100, Number(n.load) || 0));
				var loadTone = load >= 80 ? 'err' : (load >= 55 ? 'warn' : 'ok');
				var roamEv = n.roam_events || {};
				rows.push(E('tr', {}, [
					E('td', {}, badge(scope, isLocal ? 'info' : 'violet', false)),
					E('td', { 'class': 'zont-mono' }, name),
					E('td', {}, n.ssid || '-'),
					E('td', {}, badge(band.label, band.tone, false)),
					E('td', { 'class': 'zont-mono' }, n.bssid || '-'),
					E('td', {}, badge(usable ? '可用' : '不可用 / DFS', usable ? 'ok' : 'warn', true)),
					E('td', { 'class': 'zont-mono' }, String(n.n_assoc || 0)),
					E('td', {}, E('div', { 'class': 'zont-bar-cell' }, [
						E('div', { 'class': 'zont-mini-bar' }, [
							E('div', { 'class': 'zont-mini-bar-fill is-' + loadTone, 'style': 'width:' + load + '%;' })
						]),
						E('span', { 'class': 'zont-mono' }, load + '%')
					])),
					E('td', { 'class': 'zont-mono' }, (roamEv.source || 0) + ' / ' + (roamEv.target || 0))
				]));
			});
		};
		addGroup(rt.local, '本地', true);
		addGroup(rt.remote, '远程', false);

		if (!rows.length) {
			return E('div', { 'class': 'zont-empty' }, '尚未发现无线节点（请确认 usteer 与 hostapd 正在运行）');
		}

		return E('table', { 'class': 'zont-table' }, [
			E('thead', {}, [
				E('tr', {}, [
					E('th', {}, '位置'),
					E('th', {}, '射频节点'),
					E('th', {}, 'SSID'),
					E('th', {}, '频段与频率'),
					E('th', {}, 'BSSID'),
					E('th', {}, '链路状态'),
					E('th', {}, '终端数'),
					E('th', {}, '信道负载'),
					E('th', {}, '漫游 (迁出/迁入)')
				])
			]),
			E('tbody', {}, rows)
		]);
	},

	buildClientsTable: function(rt) {
		var clients = (rt && rt.clients) || {};
		var nodeFreq = {};
		Object.keys((rt && rt.local) || {}).forEach(function(k) { nodeFreq[k] = rt.local[k].freq; });
		Object.keys((rt && rt.remote) || {}).forEach(function(k) { nodeFreq[k] = rt.remote[k].freq; });

		var query = String(this.clientSearch || '').trim().toLowerCase();
		var filter = this.clientFilter || 'all';
		var total = 0;
		var rows = [];

		Object.keys(clients).sort().forEach(function(nodeName) {
			var cmap = clients[nodeName] || {};
			var bInfo = bandInfo(nodeFreq[nodeName]);
			Object.keys(cmap).sort().forEach(function(mac) {
				total++;
				var c = cmap[mac] || {};
				if (filter === '5g' && bInfo.key !== '5g') return;
				if (filter === '2g' && bInfo.key !== '2g') return;
				if (filter === 'mlo' && !c.mld_sta) return;
				if (filter === 'bounce' && !(c.bounce_remaining_ms > 0)) return;
				if (query && (mac.toLowerCase().indexOf(query) === -1 && nodeName.toLowerCase().indexOf(query) === -1))
					return;

				var capNodes = [];
				if (c.mld_sta) capNodes.push(badge('MLO', 'violet', false));
				if (Array.isArray(c['beacon-measurement-modes']) && c['beacon-measurement-modes'].length)
					capNodes.push(badge('11k', 'info', false));
				if (c['bss-transition-management']) capNodes.push(badge('11v', 'info', false));
				if (c['multi-band-operation']) capNodes.push(badge('MBO', 'ok', false));

				var measNodes = Array.isArray(c.measurements) && c.measurements.length
					? c.measurements.map(function(m) {
						return E('span', { 'class': 'zont-meas-chip' }, (m.node || '?') + ': ' + fmtSignedRssi(m.rssi));
					})
					: [E('span', { 'class': 'zont-muted' }, '-')];

				rows.push(E('tr', {}, [
					E('td', { 'class': 'zont-mono' }, mac),
					E('td', {}, [
						E('span', { 'class': 'zont-mono', 'style': 'margin-right:6px;' }, nodeName),
						bInfo.key !== 'other' ? badge(bInfo.key.toUpperCase(), bInfo.tone, false) : ''
					]),
					E('td', {}, renderRssiMeter(c.signal)),
					E('td', {}, capNodes.length ? E('div', { 'class': 'zont-cap-list' }, capNodes) : E('span', { 'class': 'zont-muted' }, '-')),
					E('td', { 'class': 'zont-mono' }, fmtAge(c.inactive_ms)),
					E('td', {}, c.bounce_remaining_ms > 0
						? badge('冷却 ' + fmtAge(c.bounce_remaining_ms), 'warn', true)
						: badge('正常', 'ok', false)),
					E('td', { 'class': 'zont-mono' }, (c.steer_tx_count || 0) + ' / ' + (c.steer_reject_count || 0)),
					E('td', {}, E('div', { 'class': 'zont-meas-list' }, measNodes))
				]));
			});
		});

		if (this.refs && this.refs.clientsCount)
			setText(this.refs.clientsCount, rows.length === total ? ('共 ' + total + ' 台') : ('显示 ' + rows.length + ' / ' + total + ' 台'));

		if (!rows.length) {
			return E('div', { 'class': 'zont-empty' },
				total ? '当前搜索或筛选条件下无匹配无线终端。' : '当前无已关联无线终端');
		}

		return E('table', { 'class': 'zont-table' }, [
			E('thead', {}, [
				E('tr', {}, [
					E('th', {}, '终端 MAC'),
					E('th', {}, '当前节点'),
					E('th', {}, '信号 RSSI'),
					E('th', {}, '协议能力'),
					E('th', {}, '静默时长'),
					E('th', {}, '防乒乓状态'),
					E('th', {}, '引导 (发/拒)'),
					E('th', {}, '802.11k 邻居实测')
				])
			]),
			E('tbody', {}, rows)
		]);
	},

	buildEventsTable: function(rt) {
		var allEvents = (rt && rt.stats && Array.isArray(rt.stats.events)) ? rt.stats.events.slice().reverse() : [];
		var filter = this.eventFilter || 'all';
		var filtered = allEvents.filter(function(ev) {
			if (filter === 'all') return true;
			var meta = REASON_META[ev.reason] || { group: 'other' };
			return meta.group === filter;
		});

		if (this.refs && this.refs.eventsCount)
			setText(this.refs.eventsCount, filtered.length === allEvents.length
				? ('最近 ' + allEvents.length + ' 条')
				: ('匹配 ' + filtered.length + ' / ' + allEvents.length + ' 条'));

		if (!filtered.length) {
			return E('div', { 'class': 'zont-empty' },
				allEvents.length ? '当前筛选条件下暂无漫游事件。' : '暂无漫游引导事件');
		}

		return E('table', { 'class': 'zont-table' }, [
			E('thead', {}, [
				E('tr', {}, [
					E('th', {}, '时间'),
					E('th', {}, '终端 MAC'),
					E('th', {}, '触发原因'),
					E('th', {}, '源 → 目标 BSSID'),
					E('th', {}, '信号变化'),
					E('th', {}, '依据 / 模式')
				])
			]),
			E('tbody', {}, filtered.map(function(ev) {
				var meta = REASON_META[ev.reason] || { label: ev.reason || '-', tone: 'muted' };
				var cRssi = parseSignedRssi(ev.cur_rssi);
				var tRssi = parseSignedRssi(ev.target_rssi);
				var deltaEl = '';
				if (cRssi !== null && tRssi !== null) {
					var diff = tRssi - cRssi;
					deltaEl = E('span', { 'class': 'zont-delta-badge ' + (diff >= 0 ? 'is-pos' : 'is-neg') },
						(diff >= 0 ? '+' : '') + diff + ' dB');
				}
				return E('tr', {}, [
					E('td', { 'class': 'zont-mono' }, fmtAge(ev.age_ms) + ' 前'),
					E('td', { 'class': 'zont-mono' }, ev.sta || '-'),
					E('td', {}, badge(meta.label, meta.tone, false)),
					E('td', { 'class': 'zont-mono' }, (ev.from_bssid || '-') + ' → ' + (ev.to_bssid || '-')),
					E('td', { 'class': 'zont-mono' }, [
						E('span', {}, fmtSignedRssi(ev.cur_rssi) + ' → ' + fmtSignedRssi(ev.target_rssi)),
						deltaEl
					]),
					E('td', {}, E('div', { 'class': 'zont-cap-list' }, [
						badge(ev.from_11k ? '11k 实测' : '观测/估算', ev.from_11k ? 'ok' : 'muted', false),
						ev.disassoc_imminent ? badge('强切', 'warn', false) : ''
					]))
				]);
			}))
		]);
	},

	patchTables: function(rt) {
		var r = this.refs;
		if (!r) return;
		if (r.nodesWrap) dom.content(r.nodesWrap, this.buildNodesTable(rt));
		if (r.clientsWrap) dom.content(r.clientsWrap, this.buildClientsTable(rt));
		if (r.eventsWrap) dom.content(r.eventsWrap, this.buildEventsTable(rt));
	},

	patchRuntime: function(rt) {
		this.runtime = rt || {};
		this.patchSummary(this.runtime);
		this.patchTables(this.runtime);
	},

	/* Strictly sync profile highlight & placeholder hints — NEVER write shadow defaults to rmempty=true fields! */
	applyPresetPreview: function(profileKey, syncFormSelect) {
		var p = PRESETS[profileKey] || PRESETS.balanced;
		this.activeProfile = p.key;

		if (this.refs && this.refs.presetCards) {
			Object.keys(this.refs.presetCards).forEach(function(k) {
				var el = this.refs.presetCards[k];
				if (el) {
					el.className = 'zont-preset-card' + (k === p.key ? ' is-active' : '');
					if (typeof el.setAttribute === 'function')
						el.setAttribute('aria-pressed', k === p.key ? 'true' : 'false');
				}
			}, this);
		}

		if (syncFormSelect && this.formMap) {
			var opt = this.formMap.lookupOption('profile', 'global');
			var widget = opt && opt[0] && opt[0].getUIElement ? opt[0].getUIElement('global') : null;
			if (widget && typeof widget.setValue === 'function' && widget.getValue() !== p.key) {
				widget.setValue(p.key);
				if (typeof widget.triggerValidation === 'function')
					widget.triggerValidation();
			}
		}

		if (this.formMap) {
			PRESET_PLACEHOLDER_FIELDS.forEach(function(pair) {
				var name = pair[0], unit = pair[1];
				var opt = this.formMap.lookupOption(name, 'global');
				if (!opt || !opt[0]) return;
				var hint = '跟随预设 (' + p.title + ' ' + p[name] + ' ' + unit + ')';
				opt[0].placeholder = hint;
				var widget = opt[0].getUIElement ? opt[0].getUIElement('global') : null;
				var input = widget && widget.node
					? (String(widget.node.tagName || '').toUpperCase() === 'INPUT'
						? widget.node
						: (widget.node.querySelector ? widget.node.querySelector('input') : null))
					: null;
				if (input) input.placeholder = hint;
			}, this);
		}
	},

	render: function(data) {
		var self = this;
		var rt = (data && data[1]) || {};
		this.runtime = rt;
		var curProfile = uci.get('zte_roam', 'global', 'profile') || 'balanced';
		if (!PRESETS[curProfile]) curProfile = 'balanced';
		this.activeProfile = curProfile;

		var r = { presetCards: {} };
		this.refs = r;

		/* Unified Header */
		r.hdrEngine = badge('读取中...', 'muted', true);
		r.pillFdb = badge('FDB 状态', 'muted', true);
		r.pillBackhaul = badge('回程检测中', 'info', true);

		var headerEl = E('div', { 'class': 'zont-header' }, [
			E('div', { 'class': 'zont-header-left' }, [
				E('div', { 'class': 'zont-header-icon' }, [ makeIcon('wifi', 20) ]),
				E('div', {}, [
					E('div', { 'class': 'zont-kicker' }, 'FTTR SEAMLESS ROAMING · 802.11K/V + MLD + FDB'),
					E('h2', { 'class': 'zont-header-title' }, '全光无缝漫游控制台'),
					E('div', { 'class': 'zont-header-sub' },
						'802.11k 邻居测量闭环 · 802.11v 温和优先引导 · 内核 FDB 零黑洞清旧站 · 防乒乓冷却保护')
				])
			]),
			E('div', { 'class': 'zont-header-right' }, [
				r.hdrEngine,
				badge('802.11k RRM + 802.11v BTM', 'info', false),
				r.pillFdb
			])
		]);

		/* Secondary policy banner */
		var policyBanner = E('div', { 'class': 'zont-roam-policy-banner' }, [
			E('span', {}, '独立配置于 /etc/config/zte_roam，不修改 /etc/config/wireless 与 /etc/config/usteer；关闭后无损恢复默认。'),
			E('div', { 'class': 'zont-header-right' }, [
				r.pillBackhaul,
				badge('802.11r (FT)：默认关闭（保护 MLO）', 'muted', false)
			])
		]);

		/* 6-Card KPI Board */
		var mkKpi = function(label, valRefKey, subRefKey) {
			r[valRefKey] = E('div', { 'class': 'zont-kpi-val' }, '-');
			r[subRefKey] = E('div', { 'class': 'zont-kpi-sub' }, '-');
			return E('div', { 'class': 'zont-kpi is-card' }, [
				E('div', { 'class': 'zont-kpi-label' }, label),
				r[valRefKey],
				r[subRefKey]
			]);
		};

		var kpiBoard = E('div', { 'class': 'zont-kpi-grid cols-6' }, [
			mkKpi('本地 / 远程射频节点', 'kpiNodes', 'kpiNodesSub'),
			mkKpi('2.4G → 5G / 5G → 2.4G', 'kpiBand', 'kpiBandSub'),
			mkKpi('跨 AP BTM / 升级强切', 'kpiCross', 'kpiCrossSub'),
			mkKpi('11k 请求 / 回包', 'kpi11k', 'kpi11kSub'),
			mkKpi('FDB 清旧站 / 防伪造', 'kpiFdb', 'kpiFdbSub'),
			mkKpi('防乒乓抑制 / BTM 拒绝', 'kpiBounce', 'kpiBounceSub')
		]);

		/* Card 1: Multi-AP Radio Topology Table */
		r.nodesWrap = E('div', { 'class': 'zont-table-wrap no-max' });
		var nodesCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'MULTI-AP RADIO TOPOLOGY'),
					E('h3', { 'class': 'zont-card-title' }, [
						makeIcon('layers', 16),
						E('span', {}, '全光 / 多 AP 射频节点拓扑列表')
					])
				]),
				badge('每 5 秒自动刷新', 'muted', false)
			]),
			r.nodesWrap
		]);

		/* Card 2: Searchable & Filterable Connected Clients Table */
		r.clientsCount = E('span', { 'class': 'zont-pill zont-mono' }, '共 0 台');
		r.clientsWrap = E('div', { 'class': 'zont-table-wrap' });
		var clientFilters = [
			{ key: 'all', label: '全部终端' },
			{ key: '5g', label: '5 GHz' },
			{ key: '2g', label: '2.4 GHz' },
			{ key: 'mlo', label: 'MLO 终端' },
			{ key: 'bounce', label: '防乒乓冷却中' }
		];
		var clientChipEls = [];
		var clientToolbar = E('div', { 'class': 'zont-toolbar' }, clientFilters.map(function(fl) {
			var chip = E('button', {
				'type': 'button',
				'class': 'zont-filter-chip' + (self.clientFilter === fl.key ? ' is-active' : ''),
				'click': function() {
					self.clientFilter = fl.key;
					clientChipEls.forEach(function(c, idx) {
						c.className = 'zont-filter-chip' + (clientFilters[idx].key === fl.key ? ' is-active' : '');
					});
					dom.content(r.clientsWrap, self.buildClientsTable(self.runtime));
				}
			}, fl.label);
			clientChipEls.push(chip);
			return chip;
		}).concat([
			E('span', { 'class': 'zont-toolbar-spacer' }),
			E('input', {
				'type': 'search',
				'class': 'zont-search-input',
				'placeholder': '搜索终端 MAC 或节点…',
				'input': function(ev) {
					self.clientSearch = ev.currentTarget.value || '';
					dom.content(r.clientsWrap, self.buildClientsTable(self.runtime));
				}
			})
		]));

		var clientsCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'ASSOCIATED STATIONS · 802.11K/11V TELEMETRY'),
					E('h3', { 'class': 'zont-card-title' }, [
						makeIcon('users', 16),
						E('span', {}, '已关联终端与 802.11k/11v 实时列表')
					])
				]),
				r.clientsCount
			]),
			clientToolbar,
			r.clientsWrap
		]);

		/* Card 3: Filterable Recent Roaming & FDB Eviction Events Timeline */
		r.eventsCount = E('span', { 'class': 'zont-pill zont-mono' }, '最近 0 条');
		r.eventsWrap = E('div', { 'class': 'zont-table-wrap' });
		var eventFilters = [
			{ key: 'all', label: '全部事件' },
			{ key: 'band', label: '频段引导' },
			{ key: 'cross', label: '跨 AP / 强切' },
			{ key: 'fdb', label: 'FDB 清旧站' },
			{ key: 'bounce', label: '防乒乓抑制' }
		];
		var eventChipEls = [];
		var eventToolbar = E('div', { 'class': 'zont-toolbar' }, eventFilters.map(function(fl) {
			var chip = E('button', {
				'type': 'button',
				'class': 'zont-filter-chip' + (self.eventFilter === fl.key ? ' is-active' : ''),
				'click': function() {
					self.eventFilter = fl.key;
					eventChipEls.forEach(function(c, idx) {
						c.className = 'zont-filter-chip' + (eventFilters[idx].key === fl.key ? ' is-active' : '');
					});
					dom.content(r.eventsWrap, self.buildEventsTable(self.runtime));
				}
			}, fl.label);
			eventChipEls.push(chip);
			return chip;
		}));

		var eventsCard = E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'ROAMING & FDB EVICTION TIMELINE'),
					E('h3', { 'class': 'zont-card-title' }, [
						makeIcon('activity', 16),
						E('span', {}, '近期漫游与 FDB 清理事件列表（最近 32 条）')
					])
				]),
				r.eventsCount
			]),
			eventToolbar,
			r.eventsWrap
		]);

		/* Interactive 3-Card Strategy Preset Selector */
		var presetCardsEl = E('div', { 'class': 'zont-preset-grid' }, ['balanced', 'aggressive', 'conservative'].map(function(key) {
			var p = PRESETS[key];
			var card = E('div', {
				'class': 'zont-preset-card' + (self.activeProfile === key ? ' is-active' : ''),
				'role': 'button',
				'tabindex': '0',
				'aria-pressed': self.activeProfile === key ? 'true' : 'false',
				'click': function() {
					self.applyPresetPreview(key, true);
				},
				'keydown': function(ev) {
					if (ev.key === 'Enter' || ev.key === ' ') {
						ev.preventDefault();
						self.applyPresetPreview(key, true);
					}
				}
			}, [
				E('div', { 'class': 'zont-mode-title' }, [
					E('span', {}, p.title),
					E('span', { 'class': 'zont-port-tag' }, p.tag)
				]),
				E('div', { 'class': 'zont-mode-desc' }, p.desc),
				E('div', { 'class': 'zont-preset-specs' }, [
					E('span', { 'class': 'zont-spec-tag' }, '5G ' + p.roam_rssi_5g + ' dBm'),
					E('span', { 'class': 'zont-spec-tag' }, '2.4G ' + p.roam_rssi_2g + ' dBm'),
					E('span', { 'class': 'zont-spec-tag' }, 'Δ +' + p.roam_rssi_delta + ' dB'),
					E('span', { 'class': 'zont-spec-tag' }, '负载 ≤' + p.roam_load_limit + '%'),
					E('span', { 'class': 'zont-spec-tag' }, '强切: ' + (p.auto_disassoc_imminent ? '开' : '关'))
				])
			]);
			r.presetCards[key] = card;
			return card;
		}));

		/* 3-Tab Progressive Disclosure UCI Form (zero shadowing of rmempty=true fields!) */
		var m = new form.Map('zte_roam', '全光组网无缝漫游（802.11k/11v + MLD + FDB）',
			'独立保存于 /etc/config/zte_roam，不修改 /etc/config/wireless 与 /etc/config/usteer。');
		this.formMap = m;

		var s = m.section(form.NamedSection, 'global', 'roam');
		s.anonymous = true;
		s.addremove = false;

		s.tab('basic', '基础开关与策略预设');
		s.tab('thresholds', '高级门限微调（留空跟随预设）');
		s.tab('compat', '防乒乓与终端兼容');

		var pCur = PRESETS[this.activeProfile] || PRESETS.balanced;
		var o;

		/* Tab 1: 基础开关与策略预设 */
		o = s.taboption('basic', form.Flag, 'enabled', '启用全光无缝漫游引擎',
			'启用后按所选策略运行双向 2.4G↔5G 频段引导、802.11k 测量闭环、802.11v 温和优先漫游与 FDB 零黑洞清理。');
		o.rmempty = false;

		o = s.taboption('basic', form.ListValue, 'profile', '漫游策略预设',
			'点击上方预设卡片或在此切换模板；仅当高级门限中填写显式数值时才覆盖预设。');
		o.value('balanced', '均衡模式（对齐原厂默认 · 推荐）');
		o.value('aggressive', '积极切频（更早切换至 5G / 更强 AP）');
		o.value('conservative', '温和优先（保守门限，禁用自动强切升级）');
		o.default = 'balanced';
		o.onchange = function(ev, section_id, value) {
			self.applyPresetPreview(value, false);
		};

		o = s.taboption('basic', form.Flag, 'fdb_evict_enabled', '跨 AP 零黑洞 FDB 核验清旧站',
			'当远程 AP 上报终端新关联时，须经内核 br-lan FDB 迁离本地无线口 + nl80211 空口静默双重核验后才静默释放本地陈旧 STA（抗局域网伪造）。');
		o.default = '1';
		o.rmempty = false;

		o = s.taboption('basic', form.ListValue, 'auto_disassoc_imminent', '弱信号自动升级 BTM 强切',
			'首次均发送温和 BTM（disassoc_imminent=0）；开启后仅在持续临界弱信号且连续 2 次无响应时升级为 3 秒预告强切。');
		o.value('', '跟随预设（均衡/积极开 · 温和关）');
		o.value('1', '强制开启');
		o.value('0', '强制关闭');
		o.rmempty = true;

		o = s.taboption('basic', form.Flag, 'local_mode', '仅本机频段引导（关闭多 AP 局域网同步）',
			'默认关闭（允许经 br-lan / fttr0 与同网段从路由协同漫游）；单机使用时亦可保持关闭。');
		o.default = '0';
		o.rmempty = false;

		/* Tab 2: 高级门限微调（全部 rmempty=true，避免覆盖预设） */
		o = s.taboption('thresholds', form.Value, 'roam_rssi_5g', '5G 漫游触发阈值 (dBm)',
			'留空则跟随上方策略预设（均衡 -70 / 积极 -65 / 温和 -75）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.roam_rssi_5g + ' dBm)';
		o.rmempty = true;
		o.validate = intRange(-95, -50, '5G 漫游触发阈值');

		o = s.taboption('thresholds', form.Value, 'roam_rssi_2g', '2.4G 升频门限 (dBm)',
			'2.4G 信号高于该值且存在可用 5G 节点时评估升频至 5G；留空则跟随预设（均衡 -60 / 积极 -58 / 温和 -55）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.roam_rssi_2g + ' dBm)';
		o.rmempty = true;
		o.validate = intRange(-90, -40, '2.4G 升频门限');

		o = s.taboption('thresholds', form.Value, 'band_steer_5g_bonus', '5G 频段优先偏置 (dB)',
			'评估候选 5G 节点时给予的信号加权；留空则跟随预设（均衡 +20 / 积极 +20 / 温和 +15）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.band_steer_5g_bonus + ' dB)';
		o.rmempty = true;
		o.validate = intRange(0, 35, '5G 优先偏置');

		o = s.taboption('thresholds', form.Value, 'band_steer_2g_margin', '5G→2.4G 降频保护差值 (dB)',
			'5G 弱信号时，2.4G 必须领先至少该差值才降频；留空则跟随预设（均衡 +10 / 积极 +8 / 温和 +12）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.band_steer_2g_margin + ' dB)';
		o.rmempty = true;
		o.validate = intRange(0, 25, '5G→2.4G 保护差值');

		o = s.taboption('thresholds', form.Value, 'roam_rssi_delta', '跨 AP 切换增益门限 (dB)',
			'同频跨 AP 漫游要求目标节点信号领先当前节点至少该值；留空则跟随预设（均衡 10 / 积极 8 / 温和 12）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.roam_rssi_delta + ' dB)';
		o.rmempty = true;
		o.validate = intRange(0, 30, '跨 AP 增益门限');

		o = s.taboption('thresholds', form.Value, 'roam_load_limit', '目标信道负载上限 (%)',
			'超过该信道占用率的目标节点不作为漫游候选；留空则跟随预设（均衡 80 / 积极 75 / 温和 85）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.roam_load_limit + ' %)';
		o.rmempty = true;
		o.validate = intRange(20, 100, '目标负载上限');

		/* Tab 3: 防乒乓与终端兼容 */
		o = s.taboption('compat', form.Value, 'bounce_limit', '防乒乓触发次数',
			'在防乒乓窗口（默认 60 秒）内切换达到该次数后进入冷却期；留空则跟随预设（默认 3 次）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.bounce_limit + ' 次)';
		o.rmempty = true;
		o.validate = intRange(1, 8, '防乒乓次数');

		o = s.taboption('compat', form.Value, 'bounce_dwell_ms', '防乒乓冷却时长 (ms)',
			'触发防乒乓保护后的静默时长；留空则跟随预设（均衡/温和 1200000 ms，积极 900000 ms）。');
		o.placeholder = '跟随预设 (' + pCur.title + ' ' + pCur.bounce_dwell_ms + ' ms)';
		o.rmempty = true;
		o.validate = intRange(30000, 7200000, '防乒乓冷却时长');

		o = s.taboption('compat', form.Flag, 'mld_sta_roam', '允许真 MLO 多链路终端跨 AP 漫游',
			'默认关闭（与原厂 EnMLOStaRoam=0 一致）；同机内永不对真 MLO 终端做 2.4G↔5G 频段拆分。');
		o.default = '0';
		o.rmempty = false;

		o = s.taboption('compat', form.Flag, 'legacy_sta_roam', '无 11v 旧终端强制漫游（谨慎开启）',
			'默认关闭（与原厂 EnLegacyStaRoam=0 一致）；仅在明确需要强制拉走不支持 802.11v 的粘滞旧终端时开启。');
		o.default = '0';
		o.rmempty = false;

		this.patchRuntime(rt);

		return m.render().then(function(mapEl) {
			if (typeof poll !== 'undefined' && poll.add) {
				poll.add(function() {
					if (typeof document !== 'undefined' && document.hidden)
						return Promise.resolve();
					return self.fetchRuntime().then(function(next) {
						self.patchRuntime(next);
					});
				}, 5);
			}

			return E('div', { 'class': 'zont-page zont-roam-page' }, [
				headerEl,
				policyBanner,
				kpiBoard,
				nodesCard,
				clientsCard,
				eventsCard,
				presetCardsEl,
				mapEl
			]);
		});
	}
});
