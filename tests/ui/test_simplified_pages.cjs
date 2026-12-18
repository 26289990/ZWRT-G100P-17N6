'use strict';
// Static + contract checks for the cross-package "simple by default, advanced on demand" UX pass.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

const homeJs = read('package/zte/luci-app-zte-home/htdocs/luci-static/resources/view/zte-home/index.js');
const homeCss = read('package/zte/luci-app-zte-home/htdocs/luci-static/zte-home/home.css');
const sqmJs = read('package/zte/luci-app-zte-sqm/htdocs/luci-static/resources/view/network/zte-sqm.js');
const appsJs = read('package/zte/luci-app-zte-sqm/htdocs/luci-static/resources/view/status/apps.js');
const roamJs = read('package/zte/luci-app-zte-roam/htdocs/luci-static/resources/view/network/zte-roam.js');
const iptvJs = read('package/zte/luci-app-zte-iptv/htdocs/luci-static/resources/view/zte-iptv/main.js');
const fwslotJs = read('package/zte/luci-app-zte-fwslot/htdocs/luci-static/resources/view/system/zte-fwslot.js');
const fwslotPo = read('package/zte/luci-app-zte-fwslot/po/zh_Hans/zte-fwslot.po');
const configJs = read('package/zte/luci-app-zte-pon/htdocs/luci-static/resources/view/zte-pon/config.js');
const diagJs = read('package/zte/luci-app-zte-pon/htdocs/luci-static/resources/view/zte-pon/diagnostics.js');

// Home: simple first-screen glance, folded engineering cards, service navigation, SFP layout preserved.
assert.match(homeJs, /glanceBadge/);
assert.match(homeJs, /glanceAlert/);
assert.match(homeJs, /home-advanced-drawer/);
assert.match(homeJs, /高级状态与排障/);
assert.match(homeCss, /\.zwrt-home \.glance-grid/);
assert.match(homeJs, /sfp_combo/, 'SFP Combo logic must be preserved');
assert.match(homeJs, /kind === 'sfp'/, 'SFP port rendering must be preserved');
assert.match(homeCss, /\.ports\.has-sfp/, 'SFP grid CSS must be preserved');
assert.match(homeJs, /multidial:\{ title: '多拨上网'/);
assert.match(homeJs, /glanceIssues\.push\('光猫还没有注册上线/);

// NPU / SQM: advanced controls moved into advanced tab, mode toggle and safe presets.
for (const opt of ['_npu_tcp_cc', '_npu_cpu_gov', '_npu_cpu_min', '_npu_cpu_max', '_lowlat_aql_mode', 'profile', 'wan_weights', 'ds_bt_mode'])
	assert.match(sqmJs, new RegExp("s\\.taboption\\('advanced', [^\\n]+, '" + opt + "'"), opt + ' must be in advanced tab');
assert.match(sqmJs, /_apply_family_preset/);
assert.match(sqmJs, /_reset_advanced_safe/);
assert.match(sqmJs, /applySqmViewMode/);
assert.match(sqmJs, /不会改动你的宽带带宽、流控开关、队列权重、白名单/);

// Apps: simple summary visible, detailed charts/table collapsed.
assert.match(appsJs, /zsa-simple-summary/);
assert.match(appsJs, /zsa-more-details/);
assert.match(appsJs, /普通用户看这里/);

// Roam: simple mode toggle, restore recommended defaults, non-shadowing preset click preserved.
assert.match(roamJs, /restoreRecommended/);
assert.match(roamJs, /toggleAdvanced/);
assert.match(roamJs, /applyTabVisibility/);
assert.match(roamJs, /恢复推荐默认（均衡）/);
assert.match(roamJs, /高级：门限微调/);

// IPTV: scenario presets on first screen, advanced operator parameters folded, confirm + recovery text.
assert.match(iptvJs, /renderScenarioCard/);
assert.match(iptvJs, /applyScenarioPreset/);
assert.match(iptvJs, /ziptv-advanced-details/);
assert.match(iptvJs, /运营商专网（高级）/);
assert.match(iptvJs, /确认应用专网配置/);
assert.match(iptvJs, /如何恢复：/);
assert.match(iptvJs, /doMapApply/);
assert.match(iptvJs, /doRouterSingleCablePreset/);
assert.ok(iptvJs.includes("btn('bridge_tv'") && iptvJs.includes("btn('router_tv'") && iptvJs.includes("btn('single_cable'"));

// fwslot: plain-language status, folded technical fields, two-step switch confirmation, complete zh_Hans catalog.
assert.match(fwslotJs, /Current running system/);
assert.match(fwslotJs, /Starts next boot/);
assert.match(fwslotJs, /System health/);
assert.match(fwslotJs, /Technical details/);
assert.match(fwslotJs, /showFinalSwitchConfirm/);
assert.match(fwslotJs, /Confirm switch and reboot/);
assert.match(fwslotJs, /What will happen:/);
assert.match(fwslotJs, /How to recover:/);
for (const zh of ['当前运行系统', '下次启动系统', '系统健康', '最终确认：切换并重启', '技术详情（槽位编号、序列号、版本）'])
	assert.ok(fwslotPo.includes(zh), 'fwslot po missing translation: ' + zh);

// config/diagnostics: dangerous-change confirmations and export privacy gates (not only copy changes).
assert.match(configJs, /将改变光纤接入制式/);
assert.match(configJs, /将关闭增强安全握手/);
assert.match(diagJs, /确认导出参数分区/);
assert.match(diagJs, /确认导出诊断包/);

console.log('PASS: cross-package simplified views, safe presets, advanced folding and confirmations');
