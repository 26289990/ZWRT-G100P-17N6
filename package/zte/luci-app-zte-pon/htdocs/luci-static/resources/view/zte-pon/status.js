'use strict';
'require view';
'require dom';
'require poll';
'require fs';
'require zte-pon.api as api';

function fmtPortSpeed(p) {
	if (!p || !p.up)
		return '未接入';
	var spd = Number(p.speed);
	if (spd >= 10000)
		return (spd / 1000).toFixed(0) + ' Gbps';
	if (spd >= 2500)
		return (spd / 1000).toFixed(1) + ' Gbps';
	if (spd > 0)
		return spd + ' Mbps';
	if (p.name === 'pon')
		return p.cap || '10G/2.5G';
	return p.cap || '已连接';
}

function portShortRole(p) {
	if (!p)
		return '-';
	if (p.name === 'pon')
		return 'XG-PON 光口';
	if (p.cap === '2.5G' || p.name === 'lan1')
		return '2.5G 电口';
	return '千兆电口';
}

function clampPct(v) {
	var n = Math.round(Number(v) || 0);
	if (n < 0) return 0;
	if (n > 100) return 100;
	return n;
}

function tempTone(c) {
	var n = Number(c);
	if (!isFinite(n))
		return 'blue';
	if (n >= 75)
		return 'err';
	if (n >= 62)
		return 'warn';
	return 'ok';
}

function factTile(label, value, valueClass) {
	return E('div', { 'class': 'zont-fact' }, [
		E('div', { 'class': 'zont-fact-label' }, label),
		E('div', { 'class': 'zont-fact-val' + (valueClass ? (' ' + valueClass) : '') }, value)
	]);
}

function kvRow(label, value, mono) {
	var valNode = (value && typeof value === 'object' && value.nodeType)
		? value
		: ((value !== null && value !== undefined && value !== '') ? String(value) : '-');
	return E('div', { 'class': 'zont-kv-row' }, [
		E('span', { 'class': 'zont-kv-k' }, label),
		E('span', { 'class': 'zont-kv-v' + (mono ? ' zont-mono' : '') }, [valNode])
	]);
}

function meterRow(label, valueText, pct, fillTone, leftHint, rightHint) {
	var fillCls = 'zont-meter-fill' + (fillTone ? (' is-' + fillTone) : '');
	var children = [
		E('div', { 'class': 'zont-meter-head' }, [
			E('span', { 'class': 'zont-meter-label' }, label),
			E('span', { 'class': 'zont-meter-val' }, valueText)
		]),
		E('div', { 'class': 'zont-meter-track' }, [
			E('div', { 'class': fillCls, 'style': 'width:' + clampPct(pct) + '%;' })
		])
	];
	if (leftHint || rightHint) {
		children.push(E('div', { 'class': 'zont-meter-hint' }, [
			E('span', {}, leftHint || ''),
			E('span', {}, rightHint || '')
		]));
	}
	return E('div', { 'class': 'zont-meter-row' }, children);
}

return view.extend({
	ponData: null,
	npuData: null,
	calibFallback: null,
	loadError: null,
	pageEl: null,

	fetchAll: function() {
		var self = this;
		return Promise.all([
			api.execMgrJson('status-json').then(function(st) {
				self.loadError = null;
				return st || {};
			}).catch(function(err) {
				self.loadError = err && err.message ? err.message : String(err);
				return {};
			}),
			api.execNpuStatus(),
			L.resolveDefault(fs.read_direct('/var/run/zte-pon-calib.state', 'text'), '')
		]).then(function(res) {
			self.ponData = res[0] || {};
			self.npuData = res[1] || null;
			self.calibFallback = api.parseCalibA260(res[2] || '');
			return res;
		});
	},

	load: function() {
		api.ensureCss();
		return this.fetchAll();
	},

	getOpticalValues: function() {
		var opt = (this.ponData && this.ponData.optical) || {};
		var fb = this.calibFallback || {};
		var pick = function(primary, backup) {
			return (primary !== null && primary !== undefined && primary !== '' && isFinite(Number(primary)))
				? Number(primary) : backup;
		};
		return {
			opt: opt,
			rx: api.evalDdm('rx', pick(opt.rx_power_dbm, fb.rx_power_dbm)),
			tx: api.evalDdm('tx', pick(opt.tx_power_dbm, fb.tx_power_dbm)),
			bias: api.evalDdm('bias', pick(opt.tx_bias_ma, fb.tx_bias_ma)),
			temp: api.evalDdm('temp', pick(opt.temp_c, fb.temp_c)),
			vcc: api.evalDdm('vcc', pick(opt.vcc_v, fb.vcc_v))
		};
	},

	buildHeader: function() {
		var st = this.ponData || {};
		var drv = st.driver || {};
		var pond = st.pond || {};
		var fac = st.factory || {};
		var hs = api.humanState(drv, pond);

		var kicker = (fac.model ? String(fac.model).toUpperCase() : 'ZTE G100S-17N3') + ' · ONT OVERVIEW';

		return E('div', { 'class': 'zont-header' }, [
			E('div', { 'class': 'zont-header-left' }, [
				E('div', { 'class': 'zont-header-icon' }, [api.svgIcon('fiber', 20)]),
				E('div', {}, [
					E('div', { 'class': 'zont-kicker' }, kicker),
					E('h2', { 'class': 'zont-header-title' }, '光猫概览'),
					E('div', { 'class': 'zont-header-sub' },
						'XG-PON 光路 · 2.5G 桥接 · NPU 硬件加速实时运行状态（每 5 秒自动刷新）')
				])
			]),
			E('div', { 'class': 'zont-header-right' }, [
				api.badge(hs.tone, hs.title),
				api.pillCta('光猫配置', L.url('admin', 'ont', 'config'), 'lilac'),
				api.pillCta('硬件加速', L.url('admin', 'ont', 'npu'), 'dark')
			])
		]);
	},

	buildPonCard: function(ddm) {
		var st = this.ponData || {};
		var drv = st.driver || {};
		var pond = st.pond || {};
		var hs = api.humanState(drv, pond);

		var authOk = (pond.authentication_status === 1 || drv.loid_auth_status === '1');
		var authTone = authOk ? 'ok' : (pond.loid_configured ? 'warn' : 'muted');
		var authLabel = authOk ? 'LOID 认证通过' :
			(pond.authentication_meaning || (pond.loid_configured ? '等待认证' : '未配置 LOID'));

		var vlans = Array.isArray(pond.vlan_ids) && pond.vlan_ids.length ? pond.vlan_ids.join(', ') : '-';
		var onuEqd = (drv.onu_id || '-') + ' / ' + (drv.eqd || '-');

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'OPTICAL LINK'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('fiber', 17),
						E('span', {}, '光路与注册状态')
					])
				]),
				api.badge(authTone, authLabel)
			]),
			E('div', { 'class': 'zont-aurora-hero' }, [
				E('div', {}, [
					E('div', { 'class': 'zont-hero-main' }, hs.title),
					E('div', { 'class': 'zont-hero-sub' },
						api.modeLabel(drv.mode) + ' · ' + api.oltVendorLabel(pond.olt_vendor_id))
				]),
				E('span', { 'class': 'zont-pill is-glass' }, [
					E('span', { 'class': 'zont-dot', 'style': 'background: var(--rw-' + (hs.tone === 'ok' ? 'ok' : (hs.tone === 'warn' ? 'warn' : 'err')) + '-dot);' }),
					E('span', { 'class': 'zont-mono' }, drv.onu_state || (drv.present ? '未上线' : '未就绪'))
				])
			]),
			E('div', { 'class': 'zont-facts' }, [
				factTile('RX POWER · 接收光功率', ddm.rx.valueText, 'zont-mono zont-' + ddm.rx.tone),
				factTile('TX POWER · 发射光功率', ddm.tx.valueText, 'zont-mono zont-' + ddm.tx.tone),
				factTile('ONU-ID / 测距 EqD', onuEqd, 'zont-mono'),
				factTile('局端下发 VLAN', vlans, 'zont-mono')
			])
		]);
	},

	buildNpuCard: function() {
		var npu = this.npuData || {};
		var off = npu.offload || {};
		var sys = npu.system || {};

		var offTone = 'muted';
		var offBadge = '纯 CPU 转发';
		if (off.flow_offloading_hw && off.ready) {
			offTone = 'ok';
			offBadge = 'NPU 硬件卸载已启用';
		} else if (off.flow_offloading) {
			offTone = 'info';
			offBadge = '软件流卸载';
		}

		var fcText = off.fullcone_active ? '全锥型已生效' : (off.fullcone > 0 ? '待重载生效' : '对称 NAT');
		var fcCls = off.fullcone_active ? 'zont-ok' : (off.fullcone > 0 ? 'zont-warn' : 'zont-muted');

		var ccQos = String(off.tcp_cc || '-').toUpperCase() + ' · SQM ' + (off.qos_enabled ? '已启用' : '关闭');
		var ctText = api.fmtNum(off.conntrack_total || 0) + ' 条 · 硬件 ' + api.fmtNum(off.conntrack_offload || 0);
		var upText = api.fmtUptime(sys.uptime_sec);

		var curMhz = sys.cpu_cur_khz ? Math.round(sys.cpu_cur_khz / 1000) : 0;
		var maxMhz = sys.cpu_max_khz ? Math.round(sys.cpu_max_khz / 1000) : 1000;
		var cpuPct = maxMhz > 0 ? Math.round((curMhz / maxMhz) * 100) : 0;
		var cpuValText = curMhz ? (curMhz + ' / ' + maxMhz + ' MHz') : '-';

		var memTotMb = sys.mem_total_kb ? Math.round(sys.mem_total_kb / 1024) : 0;
		var memUsedMb = sys.mem_used_kb ? Math.round(sys.mem_used_kb / 1024) : 0;
		var memAvailMb = sys.mem_avail_kb ? Math.round(sys.mem_avail_kb / 1024) : 0;
		var memPct = memTotMb > 0 ? Math.round((memUsedMb / memTotMb) * 100) : 0;
		var memTone = memPct >= 85 ? 'err' : (memPct >= 70 ? 'warn' : 'blue');
		var zramUsedMb = sys.zram_used_kb ? Math.round(sys.zram_used_kb / 1024) : 0;
		var zramTotMb = sys.zram_total_kb ? Math.round(sys.zram_total_kb / 1024) : 0;

		var cpuTemp = (sys.temp_cpu_c != null && isFinite(Number(sys.temp_cpu_c))) ? Number(sys.temp_cpu_c) : null;
		var tempPct = cpuTemp != null ? Math.round((cpuTemp / 85) * 100) : 0;
		var wifiTemps = [];
		if (sys.temp_wifi24_c != null) wifiTemps.push('2.4G ' + Number(sys.temp_wifi24_c).toFixed(1) + ' °C');
		if (sys.temp_wifi5_c != null) wifiTemps.push('5G ' + Number(sys.temp_wifi5_c).toFixed(1) + ' °C');

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'NPU ENGINE'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('cpu', 17),
						E('span', {}, 'NPU 硬件加速与系统')
					])
				]),
				api.badge(offTone, offBadge)
			]),
			E('div', { 'class': 'zont-facts' }, [
				factTile('FULLCONE · 全锥型 NAT', fcText, fcCls),
				factTile('TCP / SQM 调度', ccQos, 'zont-mono'),
				factTile('连接追踪 / 硬件流', ctText, 'zont-mono'),
				factTile('UPTIME · 运行时间', upText + (sys.load1 ? (' · ' + sys.load1) : ''))
			]),
			E('div', { 'class': 'zont-meters', 'style': 'margin-top: 13px;' }, [
				meterRow(
					'CPU 主频与调频策略',
					cpuValText,
					cpuPct,
					'',
					'调频：' + (sys.cpu_gov || '-'),
					'NPU API v' + (off.api || '-') + ' · SE-DDR ' + (off.seddr_mb || 0) + ' MB'
				),
				meterRow(
					'系统内存占用',
					memTotMb ? (memUsedMb + ' / ' + memTotMb + ' MB (' + memPct + '%)') : '-',
					memPct,
					memTone,
					'可用 ' + memAvailMb + ' MB',
					'ZRAM ' + zramUsedMb + ' / ' + zramTotMb + ' MB'
				),
				meterRow(
					'SoC 核心温度',
					cpuTemp != null ? (cpuTemp.toFixed(1) + ' °C') : '-',
					tempPct,
					tempTone(cpuTemp),
					wifiTemps.length ? ('无线射频：' + wifiTemps.join(' · ')) : '传感器正常',
					'参考上限 85 °C'
				)
			])
		]);
	},

	buildPortsCard: function() {
		var npu = this.npuData || {};
		var off = npu.offload || {};
		var ports = Array.isArray(npu.ports) ? npu.ports : [];

		var brBadge = null;
		if (off.zx279201_chip_id || off.zx279201_ready !== undefined) {
			var brTone = (off.zx279201_ready && off.zx279201_10g_link) ? 'ok' : (off.zx279201_ready ? 'warn' : 'err');
			var brText = off.zx279201_ready
				? ('ZX279201 2.5G 桥接就绪 · 10G 骨干' + (off.zx279201_10g_link ? '已锁定' : '未锁定'))
				: 'ZX279201 2.5G 桥接未检测到';
			brBadge = api.badge(brTone, brText);
		}

		var tiles;
		if (ports.length) {
			tiles = ports.map(function(p) {
				var isOpt = (p.name === 'pon');
				var isHigh = isOpt || p.cap === '2.5G' || p.name === 'lan1';
				var cls = 'zont-port-tile' + (p.up ? ' is-up' : '');
				var labelName = String(p.name || '-').toUpperCase();
				return E('div', { 'class': cls }, [
					E('div', { 'class': 'zont-port-icon' }, [
						api.svgIcon(isOpt ? 'port-opt' : 'port-eth', 20)
					]),
					E('div', { 'class': 'zont-port-name' }, labelName),
					E('div', { 'class': 'zont-port-role' }, portShortRole(p)),
					p.cap ? E('span', { 'class': 'zont-port-cap' + (isHigh ? ' is-high' : '') }, p.cap) : '',
					E('div', { 'class': 'zont-port-speed' }, fmtPortSpeed(p)),
					E('div', { 'class': 'zont-port-traffic' }, [
						E('div', {}, '↓ ' + api.fmtBytes(p.rx_bytes)),
						E('div', {}, '↑ ' + api.fmtBytes(p.tx_bytes))
					])
				]);
			});
		} else {
			tiles = [E('div', { 'class': 'zont-muted' }, '暂无物理网口遥测数据')];
		}

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'PHYSICAL PORTS & 2.5G BRIDGE'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('network', 17),
						E('span', {}, '物理网口与 2.5G 桥接')
					])
				]),
				brBadge || ''
			]),
			E('div', { 'class': 'zont-ports-grid' }, tiles)
		]);
	},

	buildFttrCard: function() {
		var fttr = this.ponData && this.ponData.fttr;
		if (!fttr || !api.flagOn(fttr.present))
			return '';

		var zx = fttr.zx279201 || {};
		var bosa = fttr.bosa || {};
		var fsState = api.fttrState(fttr);
		var txOff = (zx.tx_disable === undefined) ? true : api.flagOn(zx.tx_disable);
		var phase = String(fttr.miniolt_phase || 'telemetry_only');
		var onuOnline = Number(fttr.onu_online) || 0;
		var onuTotal = Number(fttr.onu_total) || 0;

		var chipLabel = zx.chip_id ? ('ZX279201 (' + zx.chip_id + ')') : 'ZX279201';
		var laserText = txOff ? '安全关闭 (TXDisable=1)' : '已开启 (TXDisable=0)';
		var laserCls = txOff ? 'zont-mono zont-muted' : 'zont-mono zont-ok';
		var onuText = (phase === 'telemetry_only')
			? '0 台（Phase 2 规划中）'
			: (onuOnline + ' / ' + onuTotal + ' 台在线');

		var bodyNode;
		if (api.flagOn(bosa.present) && api.flagOn(bosa.calibrated) && api.flagOn(bosa.valid_ddm)) {
			var evalOpts = { tx_disable: txOff, onu_online: onuOnline };
			var items = [
				api.evalFttrDdm('tx', bosa.tx_power_dbm, evalOpts),
				api.evalFttrDdm('rx', bosa.rx_power_dbm, evalOpts),
				api.evalFttrDdm('bias', bosa.tx_bias_ma, evalOpts),
				api.evalFttrDdm('temp', bosa.temp_c, evalOpts),
				api.evalFttrDdm('vcc', bosa.vcc_v, evalOpts)
			];
			bodyNode = E('div', { 'class': 'zont-meters', 'style': 'margin-top: 13px;' }, items.map(function(item) {
				var fillTone = item.tone === 'muted' ? 'blue' : item.tone;
				return meterRow(
					item.title,
					item.valueText,
					item.pct,
					fillTone,
					'参考范围：' + item.rangeText,
					item.assessment
				);
			}));
		} else if (api.flagOn(bosa.present)) {
			bodyNode = E('div', { 'class': 'zont-kv-list', 'style': 'margin-top: 13px;' }, [
				kvRow('UX3326S 校准状态', api.badge('warn', '未校准（上电默认 POR 状态 · 暂不换算 dBm）')),
				kvRow('工厂校准数据来源', (bosa.calib_partition || 'mtd3:parameter tags') + ' / bob_ux3326s.bin (5744 B)', true),
				kvRow('DDM 原始读数 (0x6D..0x76)', bosa.raw_ddm_hex ? ('0x' + bosa.raw_ddm_hex) : '-', true),
				kvRow('下行激光安全保护', api.flagOn(zx.fttr_ctrl_en) ? '已开启光口控制权限 (fttr_ctrl_en=1)' : '内核默认锁定关闭 (fttr_ctrl_en=0)', true)
			]);
		} else {
			bodyNode = E('div', { 'class': 'zont-muted', 'style': 'margin-top: 13px;' },
				'未在 I2C-' + (bosa.i2c_bus !== undefined ? bosa.i2c_bus : 1) +
				' (' + (bosa.i2c_addr || '0x60') + ') 检测到 UX3326S 下行光模块');
		}

		var sfpText = api.flagOn(zx.pon_abs) ? 'PON_ABS=1' : 'PON_ABS=0';
		var rstText = api.flagOn(zx.bob_reset_n) ? '高电平 (释放)' : '低电平 (复位)';

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'FTTR MINI-OLT · DOWNSTREAM OPTICAL'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('port-opt', 17),
						E('span', {}, 'FTTR 下行光口与 Mini-OLT 遥测')
					])
				]),
				api.badge(fsState.tone, fsState.title)
			]),
			E('div', { 'class': 'zont-facts' }, [
				factTile('MINI-OLT · 协处理器', chipLabel, 'zont-mono'),
				factTile('DOWNSTREAM · 下行制式', api.fttrModeLabel(fttr.mode)),
				factTile('1490nm LASER · 下行激光器', laserText, laserCls),
				factTile('SLAVE ONUS · 从光猫接入', onuText, 'zont-mono')
			]),
			bodyNode,
			E('div', { 'class': 'zont-card-foot' }, [
				E('span', { 'class': 'zont-mono' },
					'光芯片：' + (bosa.chip || 'UX3326S') + ' (I2C-' +
					(bosa.i2c_bus !== undefined ? bosa.i2c_bus : 1) + ' · ' +
					(bosa.i2c_addr || '0x60') + ') · ' + sfpText + ' · BOB_RST=' + rstText),
				E('span', { 'class': 'zont-mono' },
					'ZX279201 原始温感 ADC：' + (zx.die_temp_raw || '0x00000000'))
			])
		]);
	},

	buildOpticalCard: function(ddm) {
		var opt = ddm.opt || {};
		var items = [ddm.rx, ddm.tx, ddm.bias, ddm.temp, ddm.vcc];

		var calibMap = {
			already_calibrated: '已校准',
			calibrated: '已校准',
			uncalibrated: '未校准'
		};
		var calibLabel = calibMap[opt.calib_status] || (opt.calib_status || '未知');
		var calibTone = (calibLabel === '已校准') ? 'ok' : 'warn';

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'BOSA TELEMETRY'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('laser', 17),
						E('span', {}, '光模块健康监测 (BOSA)')
					])
				]),
				api.badge(calibTone, '校准状态：' + calibLabel)
			]),
			E('div', { 'class': 'zont-meters' }, items.map(function(item) {
				var fillTone = item.tone === 'muted' ? 'blue' : item.tone;
				return meterRow(
					item.title,
					item.valueText,
					item.pct,
					fillTone,
					'参考范围：' + item.rangeText,
					item.assessment
				);
			})),
			E('div', { 'class': 'zont-card-foot' }, [
				E('span', { 'class': 'zont-mono' }, '光芯片：' + (opt.chip || '-') + ' (I2C-' + (opt.i2c_bus !== undefined ? opt.i2c_bus : '-') + ')'),
				E('span', { 'class': 'zont-mono' }, '校准分区：' + (opt.calib_partition || '-'))
			])
		]);
	},

	buildProtocolCard: function() {
		var st = this.ponData || {};
		var drv = st.driver || {};
		var pond = st.pond || {};
		var dp = st.datapath || {};
		var netdevs = st.netdevs || {};

		var sigNode;
		if (api.flagOn(drv.rx_los)) {
			sigNode = api.badge('err', '无光信号 (LOS=1)');
		} else {
			var locks = [];
			if (api.flagOn(drv.pll_locked)) locks.push('PLL');
			if (api.flagOn(drv.cdr_locked)) locks.push('CDR');
			if (api.flagOn(drv.ds_synced)) locks.push('SYNC');
			sigNode = api.badge('ok', '正常' + (locks.length ? (' · ' + locks.join('/')) : ''));
		}

		var subifs = Array.isArray(netdevs.vlans) && netdevs.vlans.length
			? netdevs.vlans.map(function(v) { return v.name + (v.carrier ? ' (在线)' : ' (离线)'); }).join(', ')
			: (netdevs.pon && netdevs.pon.name ? netdevs.pon.name : '-');

		var omciStats = '收 ' + api.fmtNum(drv.omci_rx_cnt) + ' / 发 ' + api.fmtNum(drv.omci_tx_cnt) +
			'（错误 ' + api.fmtNum(pond.parse_errors || 0) + '）';
		var ploamStats = '收 ' + api.fmtNum(drv.ploam_rx_cnt) + ' / 发 ' + api.fmtNum(drv.ploam_tx_cnt);
		var allocGem = (pond.active_alloc_id || '-') + ' / ' + (pond.active_gem_id || '-');

		return E('div', { 'class': 'zont-card' }, [
			E('div', { 'class': 'zont-card-head' }, [
				E('div', { 'class': 'zont-card-head-left' }, [
					E('div', { 'class': 'zont-kicker' }, 'PROTOCOL STACK'),
					E('h3', { 'class': 'zont-card-title' }, [
						api.svgIcon('activity', 17),
						E('span', {}, '协议通道与光口详情')
					])
				]),
				api.badge('accent', (dp.count || 0) + ' 条活跃通道', false)
			]),
			E('div', { 'class': 'zont-kv-list' }, [
				kvRow('光信号与时钟锁定', sigNode),
				kvRow('工作制式', api.modeLabel(drv.mode)),
				kvRow('局端设备 (OLT)', api.oltVendorLabel(pond.olt_vendor_id)),
				kvRow('OMCI 控制通道', omciStats, true),
				kvRow('PLOAM 物理层消息', ploamStats, true),
				kvRow('Alloc-ID / GEM-ID', allocGem, true),
				kvRow('活跃光口子接口', subifs, true),
				kvRow('OMCI 守护进程版本', pond.version ? ('zte-pond v' + pond.version + ' · MIB ' + api.fmtNum(pond.mib_count || 0)) : '-', true)
			])
		]);
	},

	buildPageNodes: function() {
		var ddm = this.getOpticalValues();
		return [
			this.buildHeader(),
			this.loadError ? E('div', { 'class': 'alert-message error' }, '状态读取异常：' + this.loadError) : '',
			E('div', { 'class': 'zont-grid-2' }, [
				this.buildPonCard(ddm),
				this.buildNpuCard()
			]),
			this.buildPortsCard(),
			this.buildFttrCard(),
			E('div', { 'class': 'zont-grid-2' }, [
				this.buildOpticalCard(ddm),
				this.buildProtocolCard()
			])
		];
	},

	render: function() {
		var self = this;
		this.pageEl = E('div', { 'class': 'zont-page' }, this.buildPageNodes());

		poll.add(function() {
			return self.fetchAll().then(function() {
				if (self.pageEl)
					dom.content(self.pageEl, self.buildPageNodes());
			});
		}, 5);

		return this.pageEl;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
