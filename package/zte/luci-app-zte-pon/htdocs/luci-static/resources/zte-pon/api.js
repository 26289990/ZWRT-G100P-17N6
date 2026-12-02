'use strict';
'require baseclass';
'require fs';
'require ui';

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

function execMgr(cmd) {
	return fs.exec('/usr/sbin/zte-pon-mgr', [cmd]).then(function(res) {
		var code = (res && typeof res.code === 'number') ? res.code : 0;
		var stdout = (res && typeof res.stdout === 'string') ? res.stdout : '';
		var stderr = (res && typeof res.stderr === 'string') ? res.stderr.trim() : '';

		if (code !== 0) {
			var msg = stderr || stdout.trim() || ('zte-pon-mgr ' + cmd + ' exited with code ' + code);
			throw new Error(msg);
		}
		return stdout;
	});
}

function execMgrJson(cmd, fallback) {
	var hasFallback = arguments.length >= 2;
	return execMgr(cmd).then(function(out) {
		var parsed = parseJsonSafe(out, null);
		if (parsed === null) {
			if (hasFallback)
				return fallback;
			throw new Error(_('Invalid JSON response from zte-pon-mgr %s').format(cmd));
		}
		return parsed;
	}).catch(function(err) {
		if (hasFallback)
			return fallback;
		throw err;
	});
}

function execNpuStatus() {
	return L.resolveDefault(fs.exec_direct('/usr/sbin/zte-npu-status', ['status'], 'json'), null)
		.then(function(res) {
			return parseJsonSafe(res, null);
		})
		.catch(function() {
			return null;
		});
}

function downloadTmpFile(tmpPath, filename) {
	return fs.read_direct(tmpPath, 'blob').then(function(blob) {
		var url = window.URL.createObjectURL(blob);
		var a = document.createElement('a');
		a.style.display = 'none';
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		window.setTimeout(function() {
			document.body.removeChild(a);
			window.URL.revokeObjectURL(url);
		}, 1500);
		return fs.remove(tmpPath).catch(function() {});
	});
}

function notify(type, message) {
	ui.addNotification(null, E('p', {}, message), type || 'info');
}

function flagOn(v) {
	return v === true || v === 1 || v === '1' || v === 'true';
}

function fmtBytes(n) {
	var num = Number(n);
	if (!isFinite(num) || num < 0)
		return '0 B';
	var units = ['B', 'KB', 'MB', 'GB', 'TB'];
	var idx = 0;
	while (num >= 1024 && idx < units.length - 1) {
		num /= 1024;
		idx++;
	}
	return (idx === 0 ? num.toFixed(0) : num.toFixed(2)) + ' ' + units[idx];
}

function fmtNum(n) {
	var num = Number(n);
	if (!isFinite(num))
		return '-';
	return num.toLocaleString();
}

function fmtUptime(sec) {
	var s = Math.floor(Number(sec) || 0);
	if (s <= 0)
		return '-';
	var d = Math.floor(s / 86400);
	var h = Math.floor((s % 86400) / 3600);
	var m = Math.floor((s % 3600) / 60);
	if (d > 0)
		return d + ' 天 ' + h + ' 小时 ' + m + ' 分';
	if (h > 0)
		return h + ' 小时 ' + m + ' 分';
	return m + ' 分钟';
}

function modeLabel(mode) {
	var key = mode ? String(mode).toLowerCase() : '';
	var map = {
		xgpon: 'XG-PON (下 10G / 上 2.5G)',
		gpon: 'GPON (下 2.5G / 上 1.25G)',
		xgspon: 'XGS-PON (10G 对称)',
		epon: '1G-EPON (1.25G)',
		'10gepon': '10G-EPON (下 10G / 上 1G)',
		'10gepon_asym': '10G-EPON (下 10G / 上 1G)',
		'10gepon_sym': '10G-EPON (10G 对称)'
	};
	return map[key] || (mode ? String(mode).toUpperCase() : '-');
}

function oltVendorLabel(vendorId) {
	var v = String(vendorId || '').trim().toUpperCase();
	if (!v)
		return '等待局端响应';
	var map = {
		HWTC: '华为 (HWTC)',
		ZTEG: '中兴 (ZTEG)',
		FHTT: '烽火 (FHTT)',
		ALCL: '诺基亚/贝尔 (ALCL)',
		BDCM: '博通 (BDCM)'
	};
	return map[v] || (v + ' OLT');
}

function stateTone(drv) {
	if (!drv || !drv.present)
		return 'err';
	var s = String(drv.onu_state || '');
	if (flagOn(drv.rx_los))
		return 'err';
	if (/^O5\b/i.test(s) || /EPON_LINK_UP|REGISTERED|OPERATION/i.test(s))
		return flagOn(drv.service_ready) ? 'ok' : 'info';
	if (/^O[2346]\b/i.test(s) || /WAIT_LINK|RANGING|STANDBY|SERIAL|DISCOVERY/i.test(s))
		return 'warn';
	return 'err';
}

function humanState(drv, pond) {
	if (!drv || !drv.present) {
		return {
			tone: 'err',
			title: '光猫驱动未就绪',
			subtitle: '未检测到光口驱动，请检查设备配置或点击「重载光路」'
		};
	}
	if (flagOn(drv.rx_los)) {
		return {
			tone: 'err',
			title: '无光信号 (LOS 告警)',
			subtitle: '请检查入户光纤尾纤是否插紧、弯曲半径是否过小或分光器线路是否正常'
		};
	}
	if (!flagOn(drv.tx_enabled)) {
		return {
			tone: 'warn',
			title: '已停用（激光器已关闭）',
			subtitle: '如需恢复光纤联网，请点击「重新注册」或在「认证与参数配置」中启用内置光猫'
		};
	}
	var s = String(drv.onu_state || '');
	var ready = flagOn(drv.service_ready) || (pond && pond.backend_state === 'ready');
	if (/^O5\b/i.test(s) || /EPON_LINK_UP|REGISTERED|OPERATION/i.test(s)) {
		if (ready) {
			return {
				tone: 'ok',
				title: '正常在线 (O5)',
				subtitle: '已完成局端注册并下发业务通道'
			};
		}
		return {
			tone: 'info',
			title: '物理上线 (O5 · 等待业务通道)',
			subtitle: '光信号与物理注册已完成，正在等待局端 OLT 下发 VLAN 与通道'
		};
	}
	if (/^O[2346]\b/i.test(s) || /WAIT_LINK|RANGING|STANDBY|SERIAL|DISCOVERY/i.test(s)) {
		return {
			tone: 'warn',
			title: '正在注册 (' + s + ')',
			subtitle: '已收到下发光信号，正在与局端进行测距与身份认证'
		};
	}
	if (/^O7\b/i.test(s)) {
		return {
			tone: 'err',
			title: '局端禁止上线 (O7 静默)',
			subtitle: '运营商局端拒绝了当前 SN / LOID，请前往「认证与参数配置」核对认证信息'
		};
	}
	return {
		tone: 'warn',
		title: '等待连接 (' + (s || '未启动') + ')',
		subtitle: '光口尚未进入在线状态，可点击「重新注册」尝试重新握手'
	};
}

function mwToDbm(mw) {
	if (!isFinite(mw) || mw <= 0)
		return null;
	return 10 * (Math.log(mw) / Math.LN10);
}

function parseCalibA260(rawText) {
	if (typeof rawText !== 'string' || !rawText)
		return null;
	var m = rawText.match(/^calib_a2_60=(.+)$/m);
	if (!m)
		return null;
	var parts = m[1].trim().split(/\s+/).map(function(tok) {
		return parseInt(tok, 16);
	}).filter(function(v) { return isFinite(v); });
	if (parts.length < 10)
		return null;
	var allZero = parts.every(function(b) { return b === 0; });
	if (allZero)
		return null;
	var tempRaw = (parts[0] << 8) | parts[1];
	if (tempRaw >= 0x8000)
		tempRaw -= 0x10000;
	var vccRaw = (parts[2] << 8) | parts[3];
	var biasRaw = (parts[4] << 8) | parts[5];
	var txRaw = (parts[6] << 8) | parts[7];
	var rxRaw = (parts[8] << 8) | parts[9];
	return {
		temp_c: tempRaw / 256.0,
		vcc_v: vccRaw * 0.0001,
		tx_bias_ma: biasRaw * 0.002,
		tx_power_dbm: mwToDbm(txRaw * 0.0001),
		rx_power_dbm: mwToDbm(rxRaw * 0.0001)
	};
}

function ddmSpec(kind) {
	var specs = {
		rx: {
			title: '接收光功率 (RX)',
			unit: 'dBm',
			digits: 2,
			safeMin: -27,
			safeMax: -8,
			warnMin: -30,
			warnMax: -6,
			scaleMin: -32,
			scaleMax: -5,
			rangeText: '-27.0 ~ -8.0 dBm（越接近 -15 dBm 越佳）'
		},
		tx: {
			title: '发射光功率 (TX)',
			unit: 'dBm',
			digits: 2,
			safeMin: 0.5,
			safeMax: 5.5,
			warnMin: -2.5,
			warnMax: 6.5,
			scaleMin: -3,
			scaleMax: 7,
			rangeText: '0.5 ~ 5.5 dBm'
		},
		temp: {
			title: '模块温度',
			unit: '°C',
			digits: 1,
			safeMin: 5,
			safeMax: 65,
			warnMin: 0,
			warnMax: 75,
			scaleMin: 0,
			scaleMax: 85,
			rangeText: '5 ~ 65 °C（正常低于 65 °C）'
		},
		bias: {
			title: '偏置电流',
			unit: 'mA',
			digits: 2,
			safeMin: 0,
			safeMax: 65,
			warnMin: 0,
			warnMax: 75,
			scaleMin: 0,
			scaleMax: 75,
			rangeText: '0 ~ 65 mA'
		},
		vcc: {
			title: '供电电压',
			unit: 'V',
			digits: 3,
			safeMin: 3.13,
			safeMax: 3.47,
			warnMin: 3.05,
			warnMax: 3.55,
			scaleMin: 2.95,
			scaleMax: 3.65,
			rangeText: '3.13 ~ 3.47 V（标准 3.30 V ±5%）'
		}
	};
	return specs[kind];
}

function evalDdm(kind, rawVal) {
	var spec = ddmSpec(kind);
	var num = (rawVal === null || rawVal === undefined || rawVal === '') ? NaN : Number(rawVal);
	var hasVal = isFinite(num);
	var tone = 'muted';
	var label = '暂无读数';
	var pct = 0;

	if (hasVal) {
		pct = Math.round(((num - spec.scaleMin) / (spec.scaleMax - spec.scaleMin)) * 100);
		if (pct < 6) pct = 6;
		if (pct > 100) pct = 100;

		if (num >= spec.safeMin && num <= spec.safeMax) {
			tone = 'ok';
			label = '正常良好';
		} else if (num >= spec.warnMin && num <= spec.warnMax) {
			tone = 'warn';
			label = (kind === 'rx' && num < spec.safeMin) ? '收光略弱' : '接近边缘';
		} else {
			tone = 'err';
			label = (kind === 'rx' && num <= -35) ? '无光信号' : '超出正常范围';
		}
	}

	return {
		title: spec.title,
		num: hasVal ? num : null,
		hasVal: hasVal,
		pct: pct,
		valueText: hasVal ? (num.toFixed(spec.digits) + ' ' + spec.unit) : '-- ' + spec.unit,
		tone: tone,
		assessment: label,
		rangeText: spec.rangeText
	};
}

function fttrModeLabel(mode) {
	var key = mode ? String(mode).toLowerCase() : '';
	var map = {
		gpon_sym_2g5: 'GPON-SYM 2.5G 对称 (P2MP OLT)',
		gpon: 'GPON 2.5G/1.25G (P2MP OLT)',
		xgpon: 'XG-PON 10G/2.5G (P2MP OLT)'
	};
	return map[key] || (mode ? String(mode).toUpperCase() : 'GPON-SYM 2.5G');
}

function fttrDdmSpec(kind) {
	var specs = {
		tx: {
			title: '下行发射光功率 (1490nm TX)',
			unit: 'dBm',
			digits: 2,
			safeMin: 1.5,
			safeMax: 5.0,
			warnMin: 0.0,
			warnMax: 7.0,
			scaleMin: -5,
			scaleMax: 8,
			rangeText: '+1.5 ~ +5.0 dBm（GPON Class B+ OLT）'
		},
		rx: {
			title: '突发接收光功率 (1310nm RSSI)',
			unit: 'dBm',
			digits: 2,
			safeMin: -28,
			safeMax: -8,
			warnMin: -31,
			warnMax: -6,
			scaleMin: -35,
			scaleMax: -5,
			rangeText: '-28.0 ~ -8.0 dBm（从光猫上行突发测光）'
		},
		bias: {
			title: '激光器偏置电流 (TX Bias)',
			unit: 'mA',
			digits: 2,
			safeMin: 0,
			safeMax: 65,
			warnMin: 0,
			warnMax: 75,
			scaleMin: 0,
			scaleMax: 75,
			rangeText: '0 ~ 65 mA（激光关闭时接近 0 mA）'
		},
		temp: {
			title: 'UX3326S 光模块温度',
			unit: '°C',
			digits: 1,
			safeMin: 5,
			safeMax: 65,
			warnMin: 0,
			warnMax: 75,
			scaleMin: 0,
			scaleMax: 85,
			rangeText: '5 ~ 65 °C'
		},
		vcc: {
			title: 'UX3326S 供电电压 (VCC)',
			unit: 'V',
			digits: 3,
			safeMin: 3.13,
			safeMax: 3.47,
			warnMin: 3.05,
			warnMax: 3.55,
			scaleMin: 2.95,
			scaleMax: 3.65,
			rangeText: '3.13 ~ 3.47 V（标准 3.30 V ±5%）'
		}
	};
	return specs[kind];
}

function evalFttrDdm(kind, rawVal, opts) {
	var spec = fttrDdmSpec(kind);
	var o = opts || {};
	var txOff = flagOn(o.tx_disable);
	var onuOnline = Number(o.onu_online) || 0;
	var num = (rawVal === null || rawVal === undefined || rawVal === '') ? NaN : Number(rawVal);
	var hasVal = isFinite(num);
	var tone = 'muted';
	var label = '暂无读数';
	var pct = 0;

	if (hasVal) {
		pct = Math.round(((num - spec.scaleMin) / (spec.scaleMax - spec.scaleMin)) * 100);
		if (pct < 6) pct = 6;
		if (pct > 100) pct = 100;

		if (kind === 'tx' && txOff) {
			tone = 'muted';
			label = '激光器已关闭 (TXDisable=1)';
			pct = 6;
		} else if (kind === 'bias' && txOff) {
			tone = 'muted';
			label = '待机无偏置 (激光关闭)';
		} else if (kind === 'rx' && onuOnline === 0 && num <= -35) {
			tone = 'muted';
			label = '等待从光猫接入';
			pct = 6;
		} else if (num >= spec.safeMin && num <= spec.safeMax) {
			tone = 'ok';
			label = '正常良好';
		} else if (num >= spec.warnMin && num <= spec.warnMax) {
			tone = 'warn';
			label = '接近边缘';
		} else {
			tone = 'err';
			label = (kind === 'rx' && num <= -35) ? '无突发收光' : '超出正常范围';
		}
	}

	return {
		title: spec.title,
		num: hasVal ? num : null,
		hasVal: hasVal,
		pct: pct,
		valueText: hasVal ? (num.toFixed(spec.digits) + ' ' + spec.unit) : '-- ' + spec.unit,
		tone: tone,
		assessment: label,
		rangeText: spec.rangeText
	};
}

function fttrState(fttr) {
	if (!fttr || !fttr.present) {
		return {
			tone: 'muted',
			title: '未检测到 FTTR 硬件',
			subtitle: '当前设备未配置 ZX279201 Mini-OLT 或 UX3326S 光模块'
		};
	}
	var zx = fttr.zx279201 || {};
	var bosa = fttr.bosa || {};
	var txOff = (zx.tx_disable === undefined) ? true : flagOn(zx.tx_disable);
	var phase = String(fttr.miniolt_phase || 'telemetry_only');
	var onuOnline = Number(fttr.onu_online) || 0;

	if (!flagOn(zx.ready)) {
		return {
			tone: 'err',
			title: 'ZX279201 协处理器未就绪',
			subtitle: 'SPI 控制总线未完成初始化，无法读取 Mini-OLT 寄存器'
		};
	}
	if (phase === 'telemetry_only') {
		if (!flagOn(bosa.present)) {
			return {
				tone: 'warn',
				title: '仅监测模式 · 光模块未响应',
				subtitle: 'ZX279201 已就绪，但 I2C-1 (0x60) 未检测到 UX3326S BOSA'
			};
		}
		if (!flagOn(bosa.calibrated)) {
			return {
				tone: 'info',
				title: '仅监测模式 · 待校准 (激光关闭)',
				subtitle: '已识别 ZX279201 Mini-OLT 与 UX3326S 光模块；默认保持 1490nm 激光关闭以确保安全'
			};
		}
		if (txOff) {
			return {
				tone: 'info',
				title: '已校准 · 激光关闭 (仅监测)',
				subtitle: 'UX3326S 校准表已加载，1490nm 下行激光处于安全锁定状态；P2MP OLT 协议栈计划于 Phase 2 启用'
			};
		}
		return {
			tone: 'ok',
			title: '已校准 · 下行光口待机',
			subtitle: 'ZX279201 Mini-OLT 下行光口已激活（仅监测模式）'
		};
	}
	if (onuOnline > 0) {
		return {
			tone: 'ok',
			title: 'Mini-OLT 运行中 (' + onuOnline + ' 台从光猫在线)',
			subtitle: 'ZX279201 P2MP GPON-SYM 下行分光网络正常服务中'
		};
	}
	return {
		tone: 'info',
		title: 'Mini-OLT 就绪 · 等待从光猫注册',
		subtitle: '下行光口已启用，正在侦听从光猫 (FTTR Slave ONT) 注册信号'
	};
}

function statusText(tone, text) {
	var cls = 'zont-' + (tone || 'muted');
	return E('span', { 'class': cls }, [
		E('span', { 'class': 'zont-dot' }),
		E('span', {}, String(text || '-'))
	]);
}

function badge(tone, text, showDot) {
	var cls = 'zont-pill' + (tone && tone !== 'muted' ? (' is-' + tone) : '');
	var children = [];
	if (showDot !== false)
		children.push(E('span', { 'class': 'zont-dot' }));
	children.push(E('span', {}, String(text || '-')));
	return E('span', { 'class': cls }, children);
}

var SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(name, size) {
	var px = size || 18;
	var svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('width', String(px));
	svg.setAttribute('height', String(px));
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '1.9');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.setAttribute('aria-hidden', 'true');

	var add = function(tag, attrs) {
		var el = document.createElementNS(SVG_NS, tag);
		Object.keys(attrs).forEach(function(k) { el.setAttribute(k, String(attrs[k])); });
		svg.appendChild(el);
	};

	if (name === 'fiber') {
		add('circle', { cx: 12, cy: 12, r: 9 });
		add('circle', { cx: 12, cy: 12, r: 3 });
		add('path', { d: 'M12 3v3M12 18v3M3 12h3M18 12h3' });
	} else if (name === 'cpu') {
		add('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 });
		add('rect', { x: 9.5, y: 9.5, width: 5, height: 5, rx: 0.8 });
		add('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' });
	} else if (name === 'port-eth') {
		add('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2.2 });
		add('path', { d: 'M7 5v4M10.3 5v4M13.7 5v4M17 5v4' });
		add('path', { d: 'M8 15h8' });
	} else if (name === 'port-opt') {
		add('rect', { x: 3, y: 6, width: 18, height: 12, rx: 2.2 });
		add('circle', { cx: 12, cy: 12, r: 3 });
		add('path', { d: 'M6 12h1.5M16.5 12H18' });
	} else if (name === 'laser') {
		add('path', { d: 'M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1' });
		add('circle', { cx: 12, cy: 12, r: 3.5 });
	} else if (name === 'activity') {
		add('polyline', { points: '3 12 7.5 12 10.5 5 13.5 19 16.5 12 21 12' });
	} else if (name === 'sliders') {
		add('line', { x1: 4, y1: 6, x2: 20, y2: 6 });
		add('line', { x1: 4, y1: 12, x2: 20, y2: 12 });
		add('line', { x1: 4, y1: 18, x2: 20, y2: 18 });
		add('circle', { cx: 9, cy: 6, r: 2, fill: 'currentColor' });
		add('circle', { cx: 15, cy: 12, r: 2, fill: 'currentColor' });
		add('circle', { cx: 10, cy: 18, r: 2, fill: 'currentColor' });
	} else if (name === 'wrench') {
		add('path', { d: 'M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a1.6 1.6 0 0 0 2.3 2.3l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.3-2.3 2.3-2.3z' });
	} else if (name === 'shield') {
		add('path', { d: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z' });
		add('polyline', { points: '9 12 11.2 14.2 15.5 9.8' });
	} else if (name === 'terminal') {
		add('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 });
		add('polyline', { points: '7 9.5 10.5 12.5 7 15.5' });
		add('line', { x1: 12.5, y1: 15.5, x2: 17, y2: 15.5 });
	} else if (name === 'network') {
		add('rect', { x: 2.5, y: 4, width: 19, height: 12, rx: 2 });
		add('path', { d: 'M8 20h8M12 16v4' });
		add('circle', { cx: 7.5, cy: 10, r: 1.2, fill: 'currentColor' });
		add('circle', { cx: 12, cy: 10, r: 1.2, fill: 'currentColor' });
		add('circle', { cx: 16.5, cy: 10, r: 1.2, fill: 'currentColor' });
	} else if (name === 'arrow-right') {
		add('line', { x1: 5, y1: 12, x2: 19, y2: 12 });
		add('polyline', { points: '13 6 19 12 13 18' });
	}

	return svg;
}

function pillCta(label, href, variant) {
	var cls = 'zont-pill-cta ' + (variant === 'dark' ? 'is-dark' : 'is-lilac');
	return E('a', { 'class': cls, 'href': href }, [
		E('span', {}, label),
		E('span', { 'class': 'zont-pill-cta-orb' }, [svgIcon('arrow-right', 13)])
	]);
}

return baseclass.extend({
	ensureCss: ensureCss,
	parseJsonSafe: parseJsonSafe,
	execMgr: execMgr,
	execMgrJson: execMgrJson,
	execNpuStatus: execNpuStatus,
	downloadTmpFile: downloadTmpFile,
	notify: notify,
	flagOn: flagOn,
	fmtBytes: fmtBytes,
	fmtNum: fmtNum,
	fmtUptime: fmtUptime,
	modeLabel: modeLabel,
	oltVendorLabel: oltVendorLabel,
	stateTone: stateTone,
	humanState: humanState,
	parseCalibA260: parseCalibA260,
	evalDdm: evalDdm,
	fttrModeLabel: fttrModeLabel,
	evalFttrDdm: evalFttrDdm,
	fttrState: fttrState,
	statusText: statusText,
	badge: badge,
	svgIcon: svgIcon,
	pillCta: pillCta,
	pill: statusText
});
