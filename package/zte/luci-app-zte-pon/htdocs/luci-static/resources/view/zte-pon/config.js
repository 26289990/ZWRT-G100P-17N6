'use strict';
'require view';
'require dom';
'require form';
'require fs';
'require uci';
'require ui';
'require zte-pon.api as api';

function validSn(section_id, value) {
	if (!value)
		return true;
	var s = String(value).trim();
	if (!s)
		return true;
	if (/^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$/.test(s) || /^[0-9A-Fa-f]{16}$/.test(s))
		return true;
	return '请输入 12 位光猫 SN（例如 ZTEG12345678）或 16 位十六进制 SN。';
}

function validGemport(section_id, value) {
	if (!value)
		return true;
	var s = String(value).trim();
	if (!s || s.toLowerCase() === 'auto')
		return true;
	if (/^\d+$/.test(s)) {
		var n = parseInt(s, 10);
		if (n >= 0 && n <= 65534)
			return true;
	}
	return '请输入 "auto"（自动协商）或 0–65534 之间的整数 GEM Port ID。';
}

function validMac(section_id, value) {
	if (!value)
		return true;
	var s = String(value).trim();
	if (!s)
		return true;
	var hex = '';
	if (/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(s) ||
	    /^([0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}$/.test(s)) {
		hex = s.replace(/[:-]/g, '');
	} else if (/^[0-9A-Fa-f]{12}$/.test(s)) {
		hex = s;
	} else {
		return '请输入有效的单播 MAC 地址（例如 AA:BB:CC:DD:EE:FF）。';
	}
	if (/^0{12}$/.test(hex) || (parseInt(hex.slice(0, 2), 16) & 1) !== 0)
		return 'MAC 地址必须为非零单播地址。';
	return true;
}

function validIfname(section_id, value) {
	if (!value)
		return true;
	if (/^[a-zA-Z0-9_.-]{1,15}$/.test(value))
		return true;
	return '无效的网络接口名（仅允许 1–15 位字母、数字、_、.、-）。';
}

function validKeepalive(section_id, value) {
	if (!value)
		return true;
	var s = String(value).trim();
	if (!s)
		return true;
	if (/^\d+(\s+\d+)?$/.test(s))
		return true;
	return '请输入有效的保活参数（例如 "6 30" 表示连续 6 次失败、间隔 30 秒，或 "0" 关闭）。';
}

function validHex6(section_id, value) {
	if (!value)
		return true;
	if (/^[0-9A-Fa-f]{6}$/.test(value))
		return true;
	return '请输入 6 位十六进制字符（例如电信 111111）。';
}

function validPsk(section_id, value) {
	if (!value)
		return true;
	var s = String(value).trim();
	if (!s)
		return true;
	var lc = s.toLowerCase();
	if (lc === 'sn_sn' || lc === 'auto' || lc === 'zero' || lc === 'zeros')
		return true;
	if (/^[0-9A-Fa-f]{32}$/.test(s))
		return true;
	return '请输入 "sn_sn"、"zero" 或 32 位十六进制密钥。';
}

function validOmcc(section_id, value) {
	if (!value)
		return true;
	var trimmed = String(value).trim();
	if (!trimmed)
		return true;
	var num = Number(trimmed);
	if (isFinite(num) && Math.floor(num) === num && num >= 0x80 && num <= 0xff)
		return true;
	return 'OMCC 版本需在 0x80 到 0xff 之间（例如 0xa0 或 0xb4）。';
}

function validRegId(section_id, value) {
	if (!value)
		return true;
	if (value.length <= 36 || (/^[0-9A-Fa-f]{2,72}$/.test(value) && value.length % 2 === 0))
		return true;
	return '注册密码最多 36 位字符，或偶数位十六进制（最长 72 位）。';
}

function shortEquipId(model) {
	if (!model)
		return '';
	var parts = String(model).trim().split(/\s+/);
	var last = parts[parts.length - 1] || String(model);
	return last.slice(0, 20);
}

function getFirewallDefaultsSid() {
	var secs = uci.sections('firewall', 'defaults') || [];
	return secs.length ? secs[0]['.name'] : null;
}

function ensureFirewallDefaultsSid() {
	var sid = getFirewallDefaultsSid();
	if (sid)
		return sid;
	return uci.add('firewall', 'defaults');
}

function getFirewallWanZoneSid() {
	var zones = uci.sections('firewall', 'zone') || [];
	for (var i = 0; i < zones.length; i++) {
		if (zones[i].name === 'wan')
			return zones[i]['.name'];
	}
	for (var j = 0; j < zones.length; j++) {
		var nets = zones[j].network;
		if (nets === 'wan' || (Array.isArray(nets) && nets.indexOf('wan') !== -1))
			return zones[j]['.name'];
	}
	return null;
}

function ensureNetworkWanSection() {
	if (!uci.get('network', 'wan'))
		uci.add('network', 'interface', 'wan');
	return 'wan';
}

return view.extend({
	statusData: null,
	loadError: null,
	formMap: null,
	headerRightEl: null,

	buildHeaderBadges: function() {
		var st = this.statusData || {};
		var drv = st.driver || {};
		var pond = st.pond || {};
		var hs = api.humanState(drv, pond);

		var fwSid = getFirewallDefaultsSid();
		var fcVal = fwSid ? uci.get('firewall', fwSid, 'fullcone') : null;
		var fcOn = (String(fcVal) === '2' || String(fcVal) === '1');
		var swOn = fwSid ? api.flagOn(uci.get('firewall', fwSid, 'flow_offloading')) : false;
		var hwOn = fwSid ? api.flagOn(uci.get('firewall', fwSid, 'flow_offloading_hw')) : false;

		return [
			api.badge(hs.tone, hs.title),
			api.badge(fcOn ? 'ok' : 'muted', fcOn ? '全锥型 NAT 已开启' : '对称 NAT'),
			api.badge((swOn && hwOn) ? 'ok' : (swOn ? 'info' : 'muted'),
				(swOn && hwOn) ? 'NPU 硬件卸载' : (swOn ? '软件卸载' : '卸载关闭'))
		];
	},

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
			uci.load('pon'),
			uci.load('firewall').catch(function() { return null; }),
			uci.load('network').catch(function() { return null; })
		]).then(function(res) {
			if (!uci.get('pon', 'main'))
				uci.add('pon', 'pon', 'main');
			return res[0] || {};
		});
	},

	render: function(data) {
		this.statusData = data || {};
		var fac = this.statusData.factory || {};
		var netdevs = this.statusData.netdevs || {};
		var ponName = (netdevs.pon && netdevs.pon.name) || uci.get('pon', 'main', 'device') || 'pon';

		var m = new form.Map('pon', '光猫配置',
			'统一配置内置光猫认证参数、宽带拨号、全锥型 NAT、NPU 硬件卸载与光模块高级参数。修改全锥型 NAT 或防火墙选项不会中断光纤，点击底部「保存并应用」生效。');
		this.formMap = m;

		var s = m.section(form.NamedSection, 'main', 'pon');
		s.anonymous = true;
		s.addremove = false;

		s.tab('auth', '基础接入与认证');
		s.tab('wan_nat', '宽带拨号与全锥型 NAT');
		s.tab('identity', '设备标识与伪装');
		s.tab('advanced', '光模块与高级参数');

		var o;

		/* =====================================================================
		 * Tab 1 (auth): 基础接入与认证
		 * ===================================================================== */
		o = s.taboption('auth', form.Flag, 'enabled', '启用内置光猫',
			'正常光纤上网请保持开启；关闭将停止 zte-pond 并关闭激光发射器（会导致断网）。');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			return uci.get('pon', section_id, 'enabled') === '0' ? '0' : '1';
		};

		o = s.taboption('auth', form.ListValue, 'mode', '光猫工作制式',
			'请选择与运营商宽带线路一致的 PON 制式（千兆/万兆宽带通常为 XG-PON，老宽带多为 GPON）。');
		o.value('xgpon', 'XG-PON 万兆光口（下行 10G / 上行 2.5G）');
		o.value('gpon', 'GPON 千兆光口（下行 2.5G / 上行 1.25G）');
		o.value('xgspon', 'XGS-PON 对称万兆（10G / 10G）');
		o.value('epon', '1G-EPON（1.25G 对称）');
		o.value('10gepon_asym', '10G-EPON 非对称（10G / 1G）');
		o.value('10gepon_sym', '10G-EPON 对称（10G / 10G）');
		o.default = 'xgpon';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			var v = uci.get('pon', section_id, 'mode');
			if (v === '10gepon')
				return '10gepon_asym';
			return v || 'xgpon';
		};

		o = s.taboption('auth', form.Value, 'gemport', 'GEM 通道绑定 (GEM Port)',
			'默认选「auto」自动协商局端下发的 GEM Port；仅在特殊排障或指定固定通道时手动输入整数 GEM ID。');
		o.value('auto', 'auto — 自动协商（推荐）');
		o.default = 'auto';
		o.placeholder = 'auto';
		o.validate = validGemport;
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			var v = uci.get('pon', section_id, 'gemport');
			return (v !== null && v !== undefined && String(v).trim() !== '') ? String(v).trim() : 'auto';
		};

		o = s.taboption('auth', form.Value, 'serial_number', '光猫序列号 (PON SN)',
			'支持 12 位字符（如 ZTEG12345678）或 16 位十六进制。留空自动使用本机出厂 SN。');
		o.placeholder = fac.sn || 'ZTEG12345678';
		o.validate = validSn;
		o.rmempty = true;

		o = s.taboption('auth', form.Value, 'loid', '宽带逻辑标识 (LOID)',
			'中国电信 / 联通常用的光猫注册账号（最多 24 位），一般印在原厂光猫背面或宽带装维工单上。');
		o.datatype = 'maxlength(24)';
		o.rmempty = true;

		o = s.taboption('auth', form.Value, 'loid_password', 'LOID 注册密码',
			'部分地区需要配合 LOID 填写密码（最多 12 位），如运营商未提供密码可留空。');
		o.password = true;
		o.datatype = 'maxlength(12)';
		o.rmempty = true;

		o = s.taboption('auth', form.Value, 'registration_id', '注册密码 (Registration ID / Password)',
			'中国移动或 XG-PON/GPON Password 认证地区使用；非 Password 认证地区保持默认即可。');
		o.password = true;
		o.validate = validRegId;
		o.rmempty = true;

		o = s.taboption('auth', form.Value, 'operator_id', '运营商标识 (Operator ID)',
			'上报给局端的运营商代码：电信通常为 CTC、移动为 CMCC、联通为 CUCC。');
		o.datatype = 'maxlength(4)';
		o.placeholder = 'CTC';
		o.rmempty = true;

		/* =====================================================================
		 * Tab 2 (wan_nat): 宽带拨号与全锥型 NAT（写入 firewall / network UCI，不重启光纤）
		 * ===================================================================== */
		o = s.taboption('wan_nat', form.ListValue, '_fw_fullcone', '全锥型 NAT (FullCone NAT)',
			'修改此项仅重载防火墙，不会重启光猫或中断光纤。开启后可显著提升主机/PC 联机游戏 NAT 类型与 P2P 连通性。');
		o.value('0', '关闭（对称 NAT）');
		o.value('2', '高性能全锥型 NAT（推荐，提升联机游戏与 P2P 连通性）');
		o.default = '0';
		o.rmempty = false;
		o.cfgvalue = function() {
			var sid = getFirewallDefaultsSid();
			var v = sid ? uci.get('firewall', sid, 'fullcone') : null;
			return (String(v) === '2' || String(v) === '1') ? '2' : '0';
		};
		o.write = function(section_id, value) {
			var sid = ensureFirewallDefaultsSid();
			uci.set('firewall', sid, 'fullcone', value === '2' ? '2' : '0');
		};
		o.remove = function() {
			var sid = getFirewallDefaultsSid();
			if (sid)
				uci.set('firewall', sid, 'fullcone', '0');
		};

		o = s.taboption('wan_nat', form.ListValue, '_fw_offload', 'NPU 硬件流量卸载',
			'启用 ZX279133 NPU 硬件流表卸载可使千兆/万兆宽带转发接近零 CPU 占用；修改后仅重载防火墙。');
		o.value('0', '关闭（纯 CPU 转发）');
		o.value('1', '软件卸载');
		o.value('2', 'NPU 硬件卸载（推荐）');
		o.default = '2';
		o.rmempty = false;
		o.cfgvalue = function() {
			var sid = getFirewallDefaultsSid();
			if (!sid)
				return '0';
			var sw = api.flagOn(uci.get('firewall', sid, 'flow_offloading'));
			var hw = api.flagOn(uci.get('firewall', sid, 'flow_offloading_hw'));
			if (sw && hw)
				return '2';
			if (sw)
				return '1';
			return '0';
		};
		o.write = function(section_id, value) {
			var sid = ensureFirewallDefaultsSid();
			if (value === '2') {
				uci.set('firewall', sid, 'flow_offloading', '1');
				uci.set('firewall', sid, 'flow_offloading_hw', '1');
			} else if (value === '1') {
				uci.set('firewall', sid, 'flow_offloading', '1');
				uci.set('firewall', sid, 'flow_offloading_hw', '0');
			} else {
				uci.set('firewall', sid, 'flow_offloading', '0');
				uci.set('firewall', sid, 'flow_offloading_hw', '0');
			}
		};
		o.remove = function() {
			var sid = getFirewallDefaultsSid();
			if (sid) {
				uci.set('firewall', sid, 'flow_offloading', '0');
				uci.set('firewall', sid, 'flow_offloading_hw', '0');
			}
		};

		o = s.taboption('wan_nat', form.Flag, '_fw_mtu_fix', 'WAN 口 MTU 钳制 (MSS Clamping)',
			'PPPoE 拨号强烈建议开启，防止部分网站、游戏或 HTTPS 连接因 MTU 1492 分片异常打不开。');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function() {
			var sid = getFirewallWanZoneSid();
			if (!sid)
				return '0';
			return api.flagOn(uci.get('firewall', sid, 'mtu_fix')) ? '1' : '0';
		};
		o.write = function(section_id, value) {
			var sid = getFirewallWanZoneSid();
			if (sid)
				uci.set('firewall', sid, 'mtu_fix', value === '1' ? '1' : '0');
		};
		o.remove = function() {
			var sid = getFirewallWanZoneSid();
			if (sid)
				uci.set('firewall', sid, 'mtu_fix', '0');
		};

		o = s.taboption('wan_nat', form.Flag, '_fw_synflood', 'SYN Flood 防护',
			'开启防火墙 TCP SYN 泛洪攻击限速防护（对应 firewall.@defaults[0].synflood_protect）。');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function() {
			var sid = getFirewallDefaultsSid();
			if (!sid)
				return '1';
			var v = uci.get('firewall', sid, 'synflood_protect');
			if (v === null || v === undefined)
				v = uci.get('firewall', sid, 'syn_flood');
			if (v === null || v === undefined)
				return '1';
			return api.flagOn(v) ? '1' : '0';
		};
		o.write = function(section_id, value) {
			var sid = ensureFirewallDefaultsSid();
			uci.set('firewall', sid, 'synflood_protect', value === '1' ? '1' : '0');
			if (uci.get('firewall', sid, 'syn_flood') !== null && uci.get('firewall', sid, 'syn_flood') !== undefined)
				uci.unset('firewall', sid, 'syn_flood');
		};
		o.remove = function() {
			var sid = getFirewallDefaultsSid();
			if (sid)
				uci.set('firewall', sid, 'synflood_protect', '0');
		};

		o = s.taboption('wan_nat', form.Value, '_net_wan_dev', 'WAN 拨号物理接口 / VLAN',
			'绑定到宽带 WAN 的光口接口名，例如电信常用 ' + ponName + '.41；若局端无 VLAN 标签则直接填 ' + ponName + '。');
		o.placeholder = ponName + '.41';
		o.validate = validIfname;
		o.rmempty = true;
		o.cfgvalue = function() {
			var dev = uci.get('network', 'wan', 'device');
			if (dev === null || dev === undefined)
				dev = uci.get('network', 'wan', 'ifname');
			return dev || '';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'device', String(value).trim());
		};
		o.remove = function() {
			if (uci.get('network', 'wan', 'device') != null)
				uci.unset('network', 'wan', 'device');
		};

		var curWanProto = uci.get('network', 'wan', 'proto') || 'pppoe';
		o = s.taboption('wan_nat', form.ListValue, '_net_wan_proto', 'WAN 接入协议',
			'家庭宽带最常用 PPPoE 拨号；部分光猫桥接/专线或 IPoE 地区使用 DHCP 自动获取。');
		o.value('pppoe', 'PPPoE 拨号');
		o.value('dhcp', 'DHCP 自动获取');
		o.value('static', '静态 IP');
		if (curWanProto && curWanProto !== 'pppoe' && curWanProto !== 'dhcp' && curWanProto !== 'static')
			o.value(curWanProto, curWanProto + '（当前协议）');
		o.default = 'pppoe';
		o.rmempty = false;
		o.cfgvalue = function() {
			return uci.get('network', 'wan', 'proto') || 'pppoe';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'proto', value);
		};
		o.remove = function() {};

		o = s.taboption('wan_nat', form.Value, '_net_wan_user', 'PPPoE 宽带账号',
			'运营商提供的宽带拨号用户名（对应 network.wan.username）。');
		o.depends('_net_wan_proto', 'pppoe');
		o.rmempty = true;
		o.cfgvalue = function() {
			return uci.get('network', 'wan', 'username') || '';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'username', value);
		};
		o.remove = function(section_id) {
			if (!this.isActive(section_id))
				return;
			if (uci.get('network', 'wan', 'username') != null)
				uci.unset('network', 'wan', 'username');
		};

		o = s.taboption('wan_nat', form.Value, '_net_wan_pass', 'PPPoE 宽带密码',
			'运营商提供的宽带拨号密码（对应 network.wan.password）。');
		o.password = true;
		o.depends('_net_wan_proto', 'pppoe');
		o.rmempty = true;
		o.cfgvalue = function() {
			return uci.get('network', 'wan', 'password') || '';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'password', value);
		};
		o.remove = function(section_id) {
			if (!this.isActive(section_id))
				return;
			if (uci.get('network', 'wan', 'password') != null)
				uci.unset('network', 'wan', 'password');
		};

		o = s.taboption('wan_nat', form.ListValue, '_net_wan_ipv6', '启用 IPv6 拨号',
			'控制 WAN 口是否自动获取运营商公网 IPv6 前缀与地址（对应 network.wan.ipv6）。');
		o.value('1', '自动开启（推荐）');
		o.value('auto', '自动');
		o.value('0', '关闭');
		o.default = 'auto';
		o.rmempty = false;
		o.cfgvalue = function() {
			var v = uci.get('network', 'wan', 'ipv6');
			if (v === '0' || v === 0)
				return '0';
			if (v === '1' || v === 1)
				return '1';
			return 'auto';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'ipv6', value);
		};
		o.remove = function() {};

		o = s.taboption('wan_nat', form.Value, '_net_wan_keepalive', 'PPPoE 保活检测 (keepalive)',
			'格式为「连续失败次数 检测间隔秒数」，例如 "6 30" 表示每 30 秒探测一次，连续 6 次无响应自动重拨。');
		o.placeholder = '6 30';
		o.depends('_net_wan_proto', 'pppoe');
		o.validate = validKeepalive;
		o.rmempty = true;
		o.cfgvalue = function() {
			return uci.get('network', 'wan', 'keepalive') || '';
		};
		o.write = function(section_id, value) {
			ensureNetworkWanSection();
			uci.set('network', 'wan', 'keepalive', String(value).trim());
		};
		o.remove = function(section_id) {
			if (!this.isActive(section_id))
				return;
			if (uci.get('network', 'wan', 'keepalive') != null)
				uci.unset('network', 'wan', 'keepalive');
		};

		/* =====================================================================
		 * Tab 3 (identity): 设备标识与伪装
		 * ===================================================================== */
		o = s.taboption('identity', form.Value, 'macaddr', '光口 MAC 地址',
			'仅当运营商绑定光猫 MAC（如 EPON / IPoE 地区）时需要填写，留空自动使用出厂 MAC。');
		o.placeholder = fac.mac || 'AA:BB:CC:DD:EE:FF';
		o.validate = validMac;
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'vendor_id', '厂商代码 (Vendor ID)',
			'4 位大写字母（如 ZTEG / HWTC）。留空自动取 SN 前 4 位。');
		o.datatype = 'rangelength(4,4)';
		o.placeholder = fac.vendor_id || 'ZTEG';
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'equipment_id', '设备型号 (Equipment ID)',
			'通过 OMCI 上报给局端的设备型号名称（最多 20 字符），留空使用本机型号。');
		o.datatype = 'maxlength(20)';
		o.placeholder = shortEquipId(fac.model) || 'G100S-17N3';
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'hardware_version', '硬件版本号',
			'OMCI 上报的硬件版本（最多 14 字符），留空使用出厂值。');
		o.datatype = 'maxlength(14)';
		o.placeholder = fac.hw_ver || 'V1.0';
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'software_version_a', '软件版本（A 槽）',
			'OMCI 上报的当前固件版本字符串（最多 14 字符）。');
		o.datatype = 'maxlength(14)';
		o.placeholder = 'V6.0.10P1N1';
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'software_version_b', '软件版本（B 槽）',
			'OMCI 上报的备用固件版本字符串（最多 14 字符）。');
		o.datatype = 'maxlength(14)';
		o.placeholder = 'V6.0.10P1N1';
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'omcc_version', 'OMCC 协议版本',
			'默认选「自动」即可（GPON 用 0xa0，XG-PON 用 0xb4）；华为老局端兼容可尝试 0xa0。');
		o.value('', '自动匹配制式（推荐）');
		o.value('0x86', '0x86 (ITU-T G.984/G.988 基础版)');
		o.value('0xa0', '0xa0 (ITU-T G.988 标准版 / 华为兼容)');
		o.value('0xb0', '0xb0 (G.988 扩展版)');
		o.value('0xb4', '0xb4 (G.988 XG-PON / XGS-PON)');
		o.value('0xc0', '0xc0 (G.988 扩展 v2)');
		o.validate = validOmcc;
		o.rmempty = true;

		o = s.taboption('identity', form.Value, 'ge_ports', '上报网口数量 (UNI GE)',
			'向局端上报的虚拟千兆网口数量（1–8），一般保持 4 即可。');
		o.datatype = 'range(1,8)';
		o.placeholder = '4';
		o.rmempty = true;

		o = s.taboption('identity', form.Button, '_sync_factory', '出厂标识补全',
			'当前出厂型号：' + (fac.model || '-') + '，出厂 SN：' + (fac.sn || '-') + '，出厂 MAC：' + (fac.mac || '-') + '。');
		o.inputtitle = '从出厂分区补全空白字段';
		o.inputstyle = 'neutral';
		o.onclick = function() {
			return api.execMgrJson('sync-factory').then(function(res) {
				api.notify('info', '已从出厂分区自动补全空白字段（SN：' + ((res && res.sn) || '-') + '）。');
				window.location.reload();
			}).catch(function(err) {
				api.notify('error', '读取出厂信息失败：' + (err && err.message ? err.message : String(err)));
			});
		};

		/* =====================================================================
		 * Tab 4 (advanced): 光模块与高级参数
		 * ===================================================================== */
		o = s.taboption('advanced', form.Flag, 'auto_calibrate', '开机自动校准光模块 (BOSA)',
			'开机时自动从出厂分区加载光模块功率校准表，强烈建议保持开启。');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			return uci.get('pon', section_id, 'auto_calibrate') === '0' ? '0' : '1';
		};

		o = s.taboption('advanced', form.Value, 'device', '光口网络设备名',
			'留空自动识别设备树光口（当前：' + ponName + '）。');
		o.placeholder = ponName;
		o.validate = validIfname;
		o.rmempty = true;

		o = s.taboption('advanced', form.Value, 'i2c_bus', '光模块 I2C 总线编号',
			'留空自动检测设备树配置的 I2C 总线，正常情况无需手填。');
		o.datatype = 'uinteger';
		o.placeholder = '自动检测';
		o.rmempty = true;

		o = s.taboption('advanced', form.Flag, 'disable_enhanced_security', '关闭增强安全认证 (ME 332)',
			'仅在极少数老旧 OLT 无法完成安全握手时尝试开启；正常线路请保持关闭。');
		o.default = '0';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			return api.flagOn(uci.get('pon', section_id, 'disable_enhanced_security')) ? '1' : '0';
		};

		o = s.taboption('advanced', form.ListValue, 'enh_sec_mode', '增强安全握手兼容模式 (ME 332)',
			'默认「自动协商」即可兼容标准 16 字节 AES-CMAC、华为 MA5800 HMAC-SHA-256 以及中兴 17 字节格式。');
		o.value('auto', '自动协商（推荐）');
		o.value('itu-hmac-sha256', 'ITU-HMAC-SHA256（华为 MA5800 兼容）');
		o.value('itu', '标准 ITU-T G.988 (16 字节 AES-CMAC)');
		o.value('zte', '中兴局端兼容 (17 字节)');
		o.default = 'auto';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			return uci.get('pon', section_id, 'enh_sec_mode') || 'auto';
		};

		o = s.taboption('advanced', form.Value, 'enh_sec_psk', '增强安全预共享密钥 (PSK)',
			'留空或填 sn_sn 为默认方式；也可填 zero 或 32 位十六进制自定义密钥。');
		o.password = true;
		o.placeholder = 'sn_sn';
		o.validate = validPsk;
		o.rmempty = true;

		o = s.taboption('advanced', form.ListValue, 'omci_tx_mode', '内核 OMCI 发送通道',
			'底层驱动发送模式，正常请保持「5 — 双通道自动」。');
		o.value('5', '5 — 双通道自动（推荐）');
		o.value('0', '0 — 原生硬件 FIFO');
		o.value('1', '1 — UGEM DMA 环形队列');
		o.value('2', '2 — 双路镜像');
		o.default = '5';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			var v = uci.get('pon', section_id, 'omci_tx_mode');
			return (v !== null && v !== undefined && String(v) !== '') ? String(v) : '5';
		};

		o = s.taboption('advanced', form.ListValue, 'omci_ik_mode', 'OMCI 完整性密钥激活时机',
			'正常请保持「1 — 下一帧激活（推荐）」。');
		o.value('1', '1 — 下一帧激活（推荐）');
		o.value('0', '0 — 立即激活');
		o.value('2', '2 — 延迟兼容');
		o.default = '1';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			var v = uci.get('pon', section_id, 'omci_ik_mode');
			return (v !== null && v !== undefined && String(v) !== '') ? String(v) : '1';
		};

		o = s.taboption('advanced', form.ListValue, 'oam_operator', 'EPON 扩展 OAM 规范',
			'仅在使用 EPON / 10G-EPON 制式时生效。');
		o.value('ctc', '中国电信 (CTC)');
		o.value('cmcc', '中国移动 (CMCC)');
		o.value('cucc', '中国联通 (CUCC)');
		o.value('standard', 'IEEE 802.3ah 标准');
		o.default = 'ctc';
		o.rmempty = false;
		o.cfgvalue = function(section_id) {
			return uci.get('pon', section_id, 'oam_operator') || 'ctc';
		};

		o = s.taboption('advanced', form.Value, 'ctc_oui', 'EPON 扩展 OAM OUI',
			'3 字节十六进制 OUI（例如电信 111111）。');
		o.placeholder = '111111';
		o.validate = validHex6;
		o.rmempty = true;

		var self = this;
		this.headerRightEl = E('div', { 'class': 'zont-header-right' }, this.buildHeaderBadges());

		var headerEl = E('div', { 'class': 'zont-header' }, [
			E('div', { 'class': 'zont-header-left' }, [
				E('div', { 'class': 'zont-header-icon' }, [api.svgIcon('sliders', 20)]),
				E('div', {}, [
					E('div', { 'class': 'zont-kicker' }, 'ONT CONFIGURATION · PON / WAN / FULLCONE'),
					E('h2', { 'class': 'zont-header-title' }, '光猫配置'),
					E('div', { 'class': 'zont-header-sub' },
						'统一配置内置光猫认证参数、宽带拨号、全锥型 NAT、NPU 硬件卸载与光模块高级参数；修改防火墙或全锥型 NAT 不会中断光纤。')
				])
			]),
			this.headerRightEl
		]);

		return m.render().then(function(mapNode) {
			var hashTab = String(window.location.hash || '').replace(/^#/, '');
			if (hashTab && /^(auth|wan_nat|identity|advanced)$/.test(hashTab)) {
				window.setTimeout(function() {
					var tabLink = mapNode.querySelector('.cbi-tabmenu li[data-tab="' + hashTab + '"] a');
					if (tabLink)
						tabLink.click();
				}, 0);
			}
			return E('div', { 'class': 'zont-page' }, [
				headerEl,
				self.loadError ? E('div', { 'class': 'alert-message error' }, '状态读取异常：' + self.loadError) : '',
				mapNode
			]);
		});
	},

	handleSaveApply: function(ev, mode) {
		var self = this;
		var doApply = function() {
			var changedPon = false;
			var changedFirewall = false;
			var changedNetwork = false;

			return self.handleSave(ev).then(function() {
				return uci.changes();
			}).then(function(changes) {
				var ch = changes || {};
				changedPon = Array.isArray(ch.pon) && ch.pon.length > 0;
				changedFirewall = Array.isArray(ch.firewall) && ch.firewall.length > 0;
				changedNetwork = Array.isArray(ch.network) && ch.network.length > 0;
				return uci.apply();
			}).then(function() {
				return ui.changes.init();
			}).then(function() {
				var postTasks = [];
				if (changedPon)
					postTasks.push(api.execMgr('apply'));
				if (changedFirewall)
					postTasks.push(fs.exec('/etc/init.d/firewall', ['reload']).catch(function() {}));
				return Promise.all(postTasks);
			}).then(function() {
				return Promise.all([
					api.execMgrJson('status-json', self.statusData || {}),
					uci.load('firewall').catch(function() { return null; })
				]).then(function(res) {
					self.statusData = res[0] || self.statusData || {};
					if (self.headerRightEl)
						dom.content(self.headerRightEl, self.buildHeaderBadges());
				});
			}).then(function() {
				var applied = [];
				if (changedPon)
					applied.push('光猫 PON 参数（已下发至驱动与 zte-pond）');
				if (changedFirewall)
					applied.push('全锥型 NAT / 防火墙与 NPU 卸载（已重载防火墙，光纤未中断）');
				if (changedNetwork)
					applied.push('宽带 WAN 拨号设置（已生效）');
				if (applied.length)
					api.notify('info', '已保存并应用：' + applied.join('；') + '。');
				else
					api.notify('info', '配置未发生变化，无需重启服务。');
			}).catch(function(err) {
				api.notify('error', '保存或应用配置失败：' + (err && err.message ? err.message : String(err)));
			});
		};

		var prevEnabled = uci.get('pon', 'main', 'enabled');
		var enWidget = document.getElementById('widget.cbid.pon.main.enabled') ||
			document.querySelector('[name="cbid.pon.main.enabled"]');
		if (enWidget && enWidget.type === 'checkbox' && !enWidget.checked && prevEnabled !== '0') {
			ui.showModal('确认停用内置光猫', [
				E('p', {},
					'你已取消勾选「启用内置光猫」。保存并应用后会立即关闭激光发射器并断开光纤宽带连接，确认继续吗？'),
				E('div', { 'class': 'right' }, [
					E('button', {
						'class': 'cbi-button cbi-button-neutral',
						'click': ui.hideModal
					}, '取消'),
					' ',
					E('button', {
						'class': 'cbi-button cbi-button-negative',
						'click': function() {
							ui.hideModal();
							doApply();
						}
					}, '确认停用并应用')
				])
			]);
			return Promise.resolve();
		}

		return doApply();
	}
});
