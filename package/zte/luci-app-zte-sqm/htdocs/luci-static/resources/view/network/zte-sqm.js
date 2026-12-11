'use strict';
'require view';
'require dom';
'require fs';
'require ui';
'require uci';
'require form';
'require tools.widgets as widgets';

var CSS_ID = 'zont-stylesheet-v10';
var CSS_HREF = L.resource('zte-pon/zte-pon.css') + '?v=10';

function ensureCss() {
	if (typeof document === 'undefined' || document.getElementById(CSS_ID))
		return;
	var link = document.createElement('link');
	link.id = CSS_ID;
	link.rel = 'stylesheet';
	link.href = CSS_HREF;
	document.head.appendChild(link);
}

function cpuSvg(size) {
	var ns = 'http://www.w3.org/2000/svg';
	var px = size || 20;
	var svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('width', String(px));
	svg.setAttribute('height', String(px));
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '1.9');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.setAttribute('aria-hidden', 'true');
	[
		['rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }],
		['rect', { x: 9.5, y: 9.5, width: 5, height: 5, rx: 0.8 }],
		['path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }]
	].forEach(function(item) {
		var el = document.createElementNS(ns, item[0]);
		Object.keys(item[1]).forEach(function(k) { el.setAttribute(k, String(item[1][k])); });
		svg.appendChild(el);
	});
	return svg;
}

function badge(tone, text, showDot) {
	var cls = 'zont-pill' + (tone && tone !== 'muted' ? (' is-' + tone) : '');
	var children = [];
	if (showDot !== false)
		children.push(E('span', { 'class': 'zont-dot' }));
	children.push(E('span', {}, String(text || '-')));
	return E('span', { 'class': cls }, children);
}

var QUEUE_NAMES = [
	'Q0 · 控制信令与实时通话',
	'Q1 · 游戏对战与实时会议',
	'Q2 · 即时通讯与社交',
	'Q3 · 直播与优先网页',
	'Q4 · 影音流媒体与常规流量',
	'Q5 · 长视频缓冲流',
	'Q6 · 云盘与高速下载',
	'Q7 · BT / P2P 后台让路'
];

var WEIGHT_PRESETS = {
	smart:   '245760 65536 65536 16384 16384 16384 4096 1536',
	esports: '262143 131072 65536 16384 16384 8192 3072 1536',
	stream:  '196608 65536 49152 32768 32768 24576 4096 1536',
	equal:   '16384 16384 16384 16384 16384 16384 16384 16384'
};

function parseJsonSafe(raw, fallback) {
	if (raw && typeof raw === 'object')
		return raw;
	if (typeof raw !== 'string')
		return fallback;
	var text = raw.trim();
	if (!text)
		return fallback;
	try {
		return JSON.parse(text);
	} catch (e) {
		return fallback;
	}
}

function fmtBytes(b) {
	var n = Number(b) || 0;
	if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
	if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
	if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
	return n + ' B';
}

function notify(type, msg) {
	ui.addNotification(null, E('p', {}, msg), type || 'info');
}

function fetchNpuStatus() {
	return L.resolveDefault(fs.exec_direct('/usr/sbin/zte-npu-status', ['status'], 'json'), null)
		.then(function(res) { return parseJsonSafe(res, {}); })
		.catch(function() { return {}; });
}

function fetchSqmStatus() {
	return L.resolveDefault(fs.exec_direct('/usr/sbin/sqm-npu-ctl', ['status'], 'json'), null)
		.then(function(res) { return parseJsonSafe(res, {}); })
		.catch(function() { return {}; });
}

return view.extend({
	npuData: null,
	sqmData: null,
	formMap: null,
	pendingSys: null,
	liveContainer: null,
	headerRightEl: null,

	buildHeaderBadges: function() {
		var off = (this.npuData && this.npuData.offload) || {};
		var sys = (this.npuData && this.npuData.system) || {};

		var offTone = (off.flow_offloading_hw && off.ready) ? 'ok' : (off.flow_offloading ? 'info' : 'muted');
		var offLabel = (off.flow_offloading_hw && off.ready) ? 'NPU 硬件卸载' : (off.flow_offloading ? '软件卸载' : '卸载关闭');

		var fcTone = off.fullcone_active ? 'ok' : (off.fullcone > 0 ? 'warn' : 'muted');
		var fcLabel = off.fullcone_active ? '全锥型 NAT' : '对称 NAT';

		var ccLabel = 'TCP ' + String(off.tcp_cc || '-').toUpperCase();
		var cpuMhz = sys.cpu_cur_khz ? (Math.round(sys.cpu_cur_khz / 1000) + ' MHz') : '-';
		var cpuTemp = (sys.temp_cpu_c != null) ? (' · ' + Number(sys.temp_cpu_c).toFixed(1) + ' °C') : '';

		return [
			badge(offTone, offLabel),
			badge(fcTone, fcLabel),
			badge('accent', ccLabel, false),
			badge('info', cpuMhz + cpuTemp, false)
		];
	},

	load: function() {
		ensureCss();
		return Promise.all([
			uci.load('sqm-npu').catch(function() { return null; }),
			fetchNpuStatus(),
			fetchSqmStatus()
		]).then(function(res) {
			if (!uci.get('sqm-npu', 'wan'))
				uci.add('sqm-npu', 'wan', 'wan');
			return {
				npu: res[1] || {},
				sqm: res[2] || {}
			};
		});
	},

	buildLiveStatusNode: function() {
		var self = this;
		var sqm = this.sqmData || {};
		var queues = Array.isArray(sqm.queues) ? sqm.queues : [];
		var appHits = Array.isArray(sqm.app_hits) ? sqm.app_hits : [];
		var ruleHits = Array.isArray(sqm.rule_hits) ? sqm.rule_hits : [];
		var ar = sqm.autorate || {};
		var cfg = sqm.config || {};

		var qRows = [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, '优先级队列'),
				E('th', { 'class': 'th' }, 'DWRR 权重'),
				E('th', { 'class': 'th' }, '活跃流'),
				E('th', { 'class': 'th' }, '数据包'),
				E('th', { 'class': 'th' }, '累计流量')
			])
		];

		if (queues.length) {
			queues.forEach(function(q) {
				var idx = Number(q.id);
				qRows.push(E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left' }, QUEUE_NAMES[idx] || ('Q' + idx)),
					E('td', { 'class': 'td left' }, String(q.weight || 0)),
					E('td', { 'class': 'td left' }, String(q.flows || 0)),
					E('td', { 'class': 'td left' }, String(q.pkts || 0)),
					E('td', { 'class': 'td left' }, fmtBytes(q.bytes || 0))
				]));
			});
		} else {
			qRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left', 'colspan': '5' }, '暂无硬件队列数据（请确认 SQM 已启用）')
			]));
		}

		var appRows = [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, '识别应用 / 规则'),
				E('th', { 'class': 'th' }, '分配队列'),
				E('th', { 'class': 'th' }, '识别方式'),
				E('th', { 'class': 'th' }, '命中次数')
			])
		];

		appHits.slice(0, 15).forEach(function(a) {
			appRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left' }, a.name || '-'),
				E('td', { 'class': 'td left' }, 'Q' + (a.queue !== undefined ? a.queue : '-')),
				E('td', { 'class': 'td left' }, String(a.kind || '-').toUpperCase()),
				E('td', { 'class': 'td left' }, String(a.hits || 0))
			]));
		});

		ruleHits.forEach(function(r) {
			if (Number(r.pkts || 0) > 0) {
				appRows.push(E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td left' }, r.name || '-'),
					E('td', { 'class': 'td left' }, '策略规则'),
					E('td', { 'class': 'td left' }, 'NFT'),
					E('td', { 'class': 'td left' }, String(r.pkts || 0) + ' 包 (' + fmtBytes(r.bytes || 0) + ')')
				]));
			}
		});

		if (appRows.length === 1) {
			appRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left', 'colspan': '4' }, '当前尚未命中 DPI 识别应用。')
			]));
		}

		var arText = ar.running
			? ('运行中 (' + (ar.state || '-') + ' · ' + (ar.rtt_ms || 0) + ' ms)')
			: '待机';

		return E('div', { 'style': 'width:100%;' }, [
			E('div', { 'class': 'zont-facts', 'style': 'margin-bottom: 14px; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));' }, [
				E('div', { 'class': 'zont-fact' }, [
					E('div', { 'class': 'zont-fact-label' }, '策略代次'),
					E('div', { 'class': 'zont-fact-val zont-mono' }, '#' + (cfg.policy_gen || 0))
				]),
				E('div', { 'class': 'zont-fact' }, [
					E('div', { 'class': 'zont-fact-label' }, 'WAN 出口设备'),
					E('div', { 'class': 'zont-fact-val zont-mono' }, cfg.wan_dev || '-')
				]),
				E('div', { 'class': 'zont-fact' }, [
					E('div', { 'class': 'zont-fact-label' }, '识别规则库'),
					E('div', { 'class': 'zont-fact-val zont-mono' }, '域名 ' + (cfg.domain_rules || 0) + ' / 特征 ' + (cfg.sig_rules || 0))
				]),
				E('div', { 'class': 'zont-fact' }, [
					E('div', { 'class': 'zont-fact-label' }, '动态调速 (Autorate)'),
					E('div', { 'class': 'zont-fact-val' + (ar.running ? ' zont-ok' : ' zont-muted') }, arText)
				])
			]),
			E('div', { 'class': 'zont-toolbar' }, [
				E('button', {
					'type': 'button',
					'class': 'cbi-button cbi-button-action',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						Promise.all([fetchNpuStatus(), fetchSqmStatus()]).then(function(r) {
							self.npuData = r[0] || {};
							self.sqmData = r[1] || {};
							if (self.headerRightEl)
								dom.content(self.headerRightEl, self.buildHeaderBadges());
							if (self.liveContainer)
								dom.content(self.liveContainer, self.buildLiveStatusNode());
						}).then(function() { b.disabled = false; });
					}
				}, '刷新实时状态'),
				E('button', {
					'type': 'button',
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						fs.exec('/usr/sbin/sqm-npu-ctl', ['apply']).then(function() {
							notify('info', '已重新下发 NPU 智能流控规则。');
							return fetchSqmStatus();
						}).then(function(s) {
							self.sqmData = s || {};
							if (self.liveContainer)
								dom.content(self.liveContainer, self.buildLiveStatusNode());
						}).catch(function(err) {
							notify('error', '下发流控规则失败：' + (err && err.message ? err.message : String(err)));
						}).then(function() { b.disabled = false; });
					}
				}, '立即重载流控规则'),
				E('button', {
					'type': 'button',
					'class': 'cbi-button cbi-button-neutral',
					'click': function(ev) {
						var b = ev.currentTarget;
						b.disabled = true;
						Promise.all([
							fs.exec('/usr/sbin/sqm-npu-ctl', ['flow-limit', 'clear']).catch(function() {}),
							fs.exec('/usr/sbin/sqm-npu-ctl', ['app-limit', 'clear']).catch(function() {})
						]).then(function() {
							notify('info', '已清空所有临时单流与单应用限速规则。');
							return fetchSqmStatus();
						}).then(function(s) {
							self.sqmData = s || {};
							if (self.liveContainer)
								dom.content(self.liveContainer, self.buildLiveStatusNode());
						}).then(function() { b.disabled = false; });
					}
				}, '清空临时限速')
			]),
			E('h4', {}, '8 级硬件优先级队列分布'),
			E('table', { 'class': 'table' }, qRows),
			E('h4', { 'style': 'margin-top: 16px;' }, '实时识别应用与策略命中'),
			E('table', { 'class': 'table' }, appRows)
		]);
	},

	render: function(data) {
		var self = this;
		this.npuData = (data && data.npu) || {};
		this.sqmData = (data && data.sqm) || {};
		this.pendingSys = {};

		var off = this.npuData.offload || {};
		var sys = this.npuData.system || {};

		var m = new form.Map('sqm-npu', '硬件加速与流控',
			'统一管理 ZX279133 NPU 硬件流卸载、全锥型 NAT、TCP/CPU 性能调优以及 8 级硬件队列智能流控 (SQM)。修改参数后点击底部「保存并应用」生效。');
		this.formMap = m;

		var s = m.section(form.NamedSection, 'wan', 'wan');
		s.anonymous = true;
		s.addremove = false;

		s.tab('accel', '硬件加速与系统');
		s.tab('basic', '智能流控 (SQM)');
		s.tab('autorate', '动态调速 (Autorate)');
		s.tab('advanced', '高级流控参数');
		s.tab('live', '队列与实时状态');

		var o;

		/* =====================================================================
		 * Tab 1: 硬件加速与系统 (NPU Offload / FullCone NAT / TCP CC / CPU)
		 * ===================================================================== */
		o = s.taboption('accel', form.DummyValue, '_hw_summary', '硬件引擎摘要');
		o.rawhtml = false;
		o.cfgvalue = function() {
			var curOff = (self.npuData && self.npuData.offload) || {};
			var parts = [];
			parts.push('NPU 卸载：' + (curOff.ready ? ('就绪 (API v' + (curOff.api || '-') + ', SE-DDR ' + (curOff.seddr_mb || 0) + ' MB)') : '未就绪'));
			parts.push('全锥型 NAT：' + (curOff.fullcone_active ? '已生效' : '未开启'));
			parts.push('2.5G 桥接 (ZX279201)：' + (curOff.zx279201_ready ? (curOff.zx279201_10g_link ? '10G 骨干已锁定' : '已就绪') : '未检测到'));
			return parts.join(' · ');
		};

		o = s.taboption('accel', form.Flag, '_npu_offload', '启用 NPU 硬件流量卸载',
			'开启后通过 ZX279133 硬件流表转发宽带数据，千兆/万兆跑满时 CPU 占用接近 0%（推荐开启）。');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function() {
			var curOff = (self.npuData && self.npuData.offload) || {};
			return (curOff.flow_offloading && curOff.flow_offloading_hw) ? '1' : '0';
		};
		o.write = function(sid, value) {
			self.pendingSys.offload = value === '1' ? '1' : '0';
		};
		o.remove = function() {
			self.pendingSys.offload = '0';
		};

		o = s.taboption('accel', form.ListValue, '_npu_fullcone', '全锥型 NAT (FullCone NAT)',
			'开启高性能全锥型 NAT（masquerade fullcone）可提升联机游戏 NAT 类型与 P2P 穿透率，修改仅重载防火墙不中断光猫。');
		o.value('0', '关闭（标准对称 NAT）');
		o.value('2', '高性能全锥型 NAT（推荐）');
		o.default = '2';
		o.rmempty = false;
		o.cfgvalue = function() {
			var curOff = (self.npuData && self.npuData.offload) || {};
			return (Number(curOff.fullcone) === 2 || Number(curOff.fullcone) === 1 || curOff.fullcone_active) ? '2' : '0';
		};
		o.write = function(sid, value) {
			self.pendingSys.fullcone = value === '2' ? '2' : '0';
		};
		o.remove = function() {
			self.pendingSys.fullcone = '0';
		};

		o = s.taboption('accel', form.ListValue, '_npu_tcp_cc', 'TCP 拥塞控制算法',
			'BBR 在高丢包或跨网传输场景下可明显提升吞吐与响应速度（推荐 bbr）。');
		o.value('bbr', 'BBR（推荐）');
		o.value('cubic', 'Cubic（Linux 默认）');
		var curCc = String(off.tcp_cc || 'bbr').trim();
		if (curCc && curCc !== 'bbr' && curCc !== 'cubic')
			o.value(curCc, curCc);
		o.default = 'bbr';
		o.rmempty = false;
		o.cfgvalue = function() {
			var curOff = (self.npuData && self.npuData.offload) || {};
			return String(curOff.tcp_cc || 'bbr').trim();
		};
		o.write = function(sid, value) { self.pendingSys.tcp_cc = value; };
		o.remove = function() {};

		var availGovs = String(sys.cpu_avail_govs || 'schedutil performance userspace').trim().split(/\s+/).filter(Boolean);
		var govLabels = {
			schedutil: 'schedutil — 智能按需变频（推荐，低温节能）',
			performance: 'performance — 始终最高主频（高性能）',
			ondemand: 'ondemand — 按负载变频',
			powersave: 'powersave — 最低功耗',
			userspace: 'userspace — 手动频率'
		};
		o = s.taboption('accel', form.ListValue, '_npu_cpu_gov', 'CPU 调频策略',
			'当前 CPU 频率：' + (sys.cpu_cur_khz ? Math.round(sys.cpu_cur_khz / 1000) + ' MHz' : '-') +
			'，SoC 温度：' + (sys.temp_cpu_c != null ? Number(sys.temp_cpu_c).toFixed(1) + ' °C' : '-') + '。');
		availGovs.forEach(function(g) {
			o.value(g, govLabels[g] || g);
		});
		var curGov = String(sys.cpu_gov || 'schedutil').trim();
		if (curGov && availGovs.indexOf(curGov) === -1)
			o.value(curGov, curGov);
		o.rmempty = false;
		o.cfgvalue = function() {
			var curSys = (self.npuData && self.npuData.system) || {};
			return String(curSys.cpu_gov || 'schedutil').trim();
		};
		o.write = function(sid, value) { self.pendingSys.cpu_gov = value; };
		o.remove = function() {};

		var availFreqs = String(sys.cpu_avail_freqs || '500000 688128 900000 1000000').trim().split(/\s+/).filter(Boolean);
		o = s.taboption('accel', form.ListValue, '_npu_cpu_max', 'CPU 最高频率上限',
			'限制 CPU 允许达到的最高主频，日常推荐 1000 MHz。');
		availFreqs.forEach(function(f) {
			var mhz = Math.round(Number(f) / 1000);
			o.value(f, mhz + ' MHz');
		});
		var curMaxFreq = String(sys.cpu_max_khz || '1000000');
		if (curMaxFreq && availFreqs.indexOf(curMaxFreq) === -1)
			o.value(curMaxFreq, Math.round(Number(curMaxFreq) / 1000) + ' MHz');
		o.rmempty = false;
		o.cfgvalue = function() {
			var curSys = (self.npuData && self.npuData.system) || {};
			return String(curSys.cpu_max_khz || '1000000');
		};
		o.write = function(sid, value) { self.pendingSys.cpu_max = value; };
		o.remove = function() {};

		/* =====================================================================
		 * Tab 2: 智能流控 (SQM)
		 * ===================================================================== */
		o = s.taboption('basic', form.Flag, 'enabled', '启用 NPU 硬件智能流控 (SQM)',
			'利用 ZX279133 8 级硬件队列自动区分游戏/通话/网页与 BT 大流量下载，消除满载卡顿。');
		o.default = '1';
		o.rmempty = false;

		o = s.taboption('basic', widgets.DeviceSelect, 'wan_ifname', 'WAN 物理接口',
			'留空自动检测当前宽带 WAN 出口设备（如 pon）。');
		o.noaliases = true;
		o.rmempty = true;

		o = s.taboption('basic', form.Value, 'upload', '上行带宽上限 (kbit/s)',
			'填写实际测速的 90–95%（例如 100M 上行填 95000）；填 0 表示不限制总上行仅按优先级调度。');
		o.datatype = 'uinteger';
		o.placeholder = '0';

		o = s.taboption('basic', form.Value, 'download', '下行带宽上限 (kbit/s)',
			'填 0 表示不限制总下行带宽（推荐），仅对 BT/P2P 与大流量下载实施队列降级保护。');
		o.datatype = 'uinteger';
		o.placeholder = '0';

		o = s.taboption('basic', form.ListValue, 'profile', '流量优先级场景预设',
			'选择适合当前家庭网络环境的队列调度侧重点。');
		o.value('smart', '智能均衡（推荐：通话/游戏优先，兼顾日常影音下载）');
		o.value('esports', '电竞超低延迟（极致保障 Q0/Q1 游戏对战与语音）');
		o.value('stream', '直播影音优先（提升直播推流与视频流媒体权重）');
		o.value('equal', '八队列均分（所有队列平权转发）');
		o.default = 'smart';

		o = s.taboption('basic', form.ListValue, 'ds_bt_mode', '下行 BT / P2P 抑制模式',
			'自动识别 BT/P2P 满速下载并将其降级到最低队列 Q7，防止拖慢网页和游戏。');
		o.value('auto', '自动模式（推荐）');
		o.value('strict', '严格压制（对高并发下载更积极限速）');
		o.value('gentle', '温和让路（仅拥塞时降级）');
		o.value('off', '关闭下行 BT 抑制');
		o.default = 'auto';

		/* =====================================================================
		 * Tab 3: 动态调速 (Autorate)
		 * ===================================================================== */
		o = s.taboption('autorate', form.Flag, 'autorate', '启用负载自适应动态调速 (Autorate)',
			'根据外网 Ping 延迟抖动实时微调流控速率，适合晚高峰波动较大的宽带线路。');
		o.default = '1';
		o.rmempty = false;

		o = s.taboption('autorate', form.Value, 'autorate_reflectors', '延迟探测目标节点',
			'以空格分隔的稳定公网 DNS/IP 地址。');
		o.placeholder = '223.5.5.5 119.29.29.29 1.1.1.1';

		o = s.taboption('autorate', form.Value, 'autorate_inc_ms', '安全延迟增量上限 (ms)',
			'当延迟增量低于此值时允许逐步恢复/提升速率。');
		o.datatype = 'uinteger';
		o.placeholder = '5';

		o = s.taboption('autorate', form.Value, 'autorate_dec_ms', '拥塞延迟增量阈值 (ms)',
			'当延迟增量超过此值时触发降速缓冲保护。');
		o.datatype = 'uinteger';
		o.placeholder = '12';

		o = s.taboption('autorate', form.Value, 'autorate_min_pct', '最低限速比例 (%)',
			'拥塞降速时允许压低的最低百分比。');
		o.datatype = 'range(10,95)';
		o.placeholder = '35';

		o = s.taboption('autorate', form.Value, 'autorate_max_pct', '最高限速比例 (%)',
			'网络空闲时允许自动上浮的最高百分比。');
		o.datatype = 'range(100,150)';
		o.placeholder = '105';

		/* =====================================================================
		 * Tab 4: 高级流控参数 (完整保留全部 sqm-npu 参数)
		 * ===================================================================== */
		o = s.taboption('advanced', form.Flag, 'strict_q0', '启用 Q0 严格优先级 (Strict Priority)',
			'让 Q0 最高优先级队列绝对优先发送；建议配合下方 Q0 带宽上限防止饿死低优先级队列。');
		o.default = '0';

		o = s.taboption('advanced', form.Value, 'q0_cap_percent', 'Q0 队列安全带宽上限 (%)');
		o.datatype = 'range(5,90)';
		o.placeholder = '25';

		o = s.taboption('advanced', form.Value, 'wan_weights', 'WAN Q0–Q7 队列 DWRR 权重',
			'8 个空格分隔整数权重，对应 Q0 到 Q7。');
		o.placeholder = WEIGHT_PRESETS.smart;

		o = s.taboption('advanced', form.Value, 'ds_bt_percent', '下行 Q7 (BT/P2P) 共享限额 (%)');
		o.datatype = 'range(5,100)';
		o.placeholder = '65';

		o = s.taboption('advanced', form.Value, 'ds_bulk_percent', '下行 Q6 (云盘/CDN 大流量) 共享限额 (%)');
		o.datatype = 'range(10,100)';
		o.placeholder = '85';

		o = s.taboption('advanced', form.Flag, 'enable_oaf_sigs', '启用 OAF TLS SNI 与 L7 特征库识别');
		o.default = '1';

		o = s.taboption('advanced', form.Flag, 'enable_custom_oaf', '启用扩展自定义 OAF 规则文件 (/etc/sqm-npu/custom_oaf.cfg)');
		o.default = '0';

		o = s.taboption('advanced', form.Flag, 'enable_dns_sets', '启用 dnsmasq 动态 nftset 加速识别');
		o.default = '1';

		o = s.taboption('advanced', form.Flag, 'preset_wifi_calling', '优先保障 WiFi Calling (IPSec UDP 500/4500 → Q0)');
		o.default = '1';

		o = s.taboption('advanced', form.Flag, 'preset_cloud_gaming', '优先保障云游戏串流 (Moonlight / Parsec / GeForce NOW → Q1)');
		o.default = '1';

		o = s.taboption('advanced', form.ListValue, 'sensitivity', 'P2P / BT 自动学习敏感度');
		o.value('low', '低（减少误判）');
		o.value('medium', '中（推荐）');
		o.value('high', '高（更激进识别）');
		o.default = 'medium';

		o = s.taboption('advanced', form.Value, 'obs_pkts', '慢路径观测窗口 (数据包数)');
		o.datatype = 'uinteger';
		o.placeholder = '12';

		o = s.taboption('advanced', form.Value, 'udp_game_max_pps', 'UDP 游戏流 PPS 判定上限 (包/秒)');
		o.datatype = 'uinteger';
		o.placeholder = '450';

		o = s.taboption('advanced', form.Value, 'ack_demote_ratio', '非对称下行纯 ACK 降级比例');
		o.datatype = 'uinteger';
		o.placeholder = '20';

		o = s.taboption('advanced', form.Value, 'elephant_mb', '未分类大象流降级阈值 (MiB)');
		o.datatype = 'uinteger';
		o.placeholder = '24';

		o = s.taboption('advanced', form.Value, 'port_ttl', '已学习 BT 端口记忆时长 (秒)');
		o.datatype = 'uinteger';
		o.placeholder = '300';

		o = s.taboption('advanced', form.Value, 'p2p_ttl', '客户端 P2P 惩罚记忆时长 (秒)');
		o.datatype = 'uinteger';
		o.placeholder = '180';

		o = s.taboption('advanced', form.ListValue, 'trust_dscp', '内网 DSCP 信任策略');
		o.value('0', '忽略内网 DSCP');
		o.value('1', '信任内网 DSCP（推荐）');
		o.value('2', '仅信任白名单设备 DSCP');
		o.default = '1';

		o = s.taboption('advanced', form.Flag, 'wash_dscp_up', 'WAN 上行出口清洗 DSCP (置为 CS0)');
		o.default = '1';

		o = s.taboption('advanced', form.Flag, 'wash_dscp_down', 'WAN 下行入口清洗 DSCP (置为 CS0)');
		o.default = '0';

		o = s.taboption('advanced', form.DynamicList, 'whitelist_ip', '免限速白名单 IP / CIDR');
		o.datatype = 'ipmask';

		o = s.taboption('advanced', form.Flag, 'history_enabled', '启用低磨损每日行为历史统计');
		o.default = '1';

		o = s.taboption('advanced', form.ListValue, 'history_flush_min', '历史统计落盘周期（保护闪存）');
		o.value('0', '仅跨日或关机时落盘');
		o.value('60', '每 1 小时');
		o.value('180', '每 3 小时');
		o.value('360', '每 6 小时（推荐）');
		o.value('720', '每 12 小时');
		o.default = '360';

		o = s.taboption('advanced', form.Value, 'history_retain_days', '历史统计保留天数');
		o.datatype = 'range(1,365)';
		o.placeholder = '30';

		/* =====================================================================
		 * Tab 5: 队列与实时状态 (纯净原生表格)
		 * ===================================================================== */
		o = s.taboption('live', form.DummyValue, '_live_queues');
		o.render = function() {
			self.liveContainer = E('div', { 'style': 'padding: 1rem 1.25rem;' }, [
				self.buildLiveStatusNode()
			]);
			return self.liveContainer;
		};

		this.headerRightEl = E('div', { 'class': 'zont-header-right' }, this.buildHeaderBadges());
		var headerEl = E('div', { 'class': 'zont-header' }, [
			E('div', { 'class': 'zont-header-left' }, [
				E('div', { 'class': 'zont-header-icon' }, [cpuSvg(20)]),
				E('div', {}, [
					E('div', { 'class': 'zont-kicker' }, 'ZX279133 NPU · HARDWARE OFFLOAD & SQM'),
					E('h2', { 'class': 'zont-header-title' }, '硬件加速与流控'),
					E('div', { 'class': 'zont-header-sub' },
						'统一管理 ZX279133 NPU 硬件流卸载、全锥型 NAT、TCP/CPU 性能调优以及 8 级硬件队列智能流控 (SQM)。')
				])
			]),
			this.headerRightEl
		]);

		return m.render().then(function(mapNode) {
			return E('div', { 'class': 'zont-page' }, [
				headerEl,
				mapNode
			]);
		});
	},

	handleSaveApply: function(ev) {
		var self = this;
		this.pendingSys = {};
		var changedSqm = false;

		return this.handleSave(ev).then(function() {
			return uci.changes();
		}).then(function(changes) {
			var ch = changes || {};
			changedSqm = Array.isArray(ch['sqm-npu']) && ch['sqm-npu'].length > 0;
			if (changedSqm)
				return uci.apply();
		}).then(function() {
			return ui.changes.init();
		}).then(function() {
			var tasks = [];
			var applied = [];
			var ps = self.pendingSys || {};
			var off = (self.npuData && self.npuData.offload) || {};
			var sys = (self.npuData && self.npuData.system) || {};

			var curOff = (off.flow_offloading && off.flow_offloading_hw) ? '1' : '0';
			if (ps.offload !== undefined && ps.offload !== curOff) {
				tasks.push(fs.exec('/usr/sbin/zte-npu-status', ['set-offload', ps.offload]));
				applied.push('NPU 硬件卸载');
			}

			var curFc = (Number(off.fullcone) === 2 || Number(off.fullcone) === 1 || off.fullcone_active) ? '2' : '0';
			if (ps.fullcone !== undefined && ps.fullcone !== curFc) {
				tasks.push(fs.exec('/usr/sbin/zte-npu-status', ['set-fullcone', ps.fullcone]));
				applied.push('全锥型 NAT');
			}

			var curCc = String(off.tcp_cc || 'bbr').trim();
			if (ps.tcp_cc !== undefined && ps.tcp_cc !== curCc) {
				tasks.push(fs.exec('/usr/sbin/zte-npu-status', ['set-tcp-cc', ps.tcp_cc]));
				applied.push('TCP 拥塞控制 (' + ps.tcp_cc + ')');
			}

			var curGov = String(sys.cpu_gov || '').trim();
			var curMax = String(sys.cpu_max_khz || '');
			if ((ps.cpu_gov !== undefined && ps.cpu_gov !== curGov) ||
			    (ps.cpu_max !== undefined && ps.cpu_max !== curMax)) {
				var govArg = ps.cpu_gov || curGov || 'schedutil';
				var maxArg = ps.cpu_max || curMax || '1000000';
				tasks.push(fs.exec('/usr/sbin/zte-npu-status', ['set-cpufreq', govArg, maxArg]));
				applied.push('CPU 调频设置');
			}

			if (changedSqm) {
				tasks.push(fs.exec('/usr/sbin/sqm-npu-ctl', ['apply']));
				applied.push('SQM 智能流控');
			}

			return Promise.all(tasks).then(function() { return applied; });
		}).then(function(applied) {
			return Promise.all([fetchNpuStatus(), fetchSqmStatus()]).then(function(r) {
				self.npuData = r[0] || {};
				self.sqmData = r[1] || {};
				if (self.headerRightEl)
					dom.content(self.headerRightEl, self.buildHeaderBadges());
				if (self.liveContainer)
					dom.content(self.liveContainer, self.buildLiveStatusNode());
				if (applied.length)
					notify('info', '已保存并生效：' + applied.join('、') + '。');
				else
					notify('info', '配置未发生变化。');
			});
		}).catch(function(err) {
			notify('error', '保存或应用设置失败：' + (err && err.message ? err.message : String(err)));
		});
	}
});
