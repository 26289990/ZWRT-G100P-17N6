// SPDX-License-Identifier: GPL-2.0-only
// Offline verification for:
// 1) Native QuickStart quickstart-card-v1 manifest + ESM Vue 3 read-only card + Lua card backend + uci-defaults layout hook
// 2) Dedicated 状态 -> 应用流量 view (view/status/apps.js): real 99-app official icons, canonical alias merging,
//    generic-bucket exclusion, ZERO Q0..Q7 queue clutter (strict single-entry), dual Donut/Bar charts & per-device drawer.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pkgRoot = path.resolve(__dirname, '../../package/zte/luci-app-zte-sqm');
const manifestPath = path.join(pkgRoot, 'root/usr/share/quickstart/cards.d/zte-apps.json');
const oldBadManifestPath = path.join(pkgRoot, 'root/usr/share/quickstart/cards.d/plugin.zte-apps.json');
const luaCtrlPath = path.join(pkgRoot, 'root/usr/lib/lua/luci/controller/zte_apps_card.lua');
const layoutHookPath = path.join(pkgRoot, 'root/etc/uci-defaults/99-zte-apps-card-layout');
const detailJsPath = path.join(pkgRoot, 'htdocs/luci-static/resources/view/status/apps.js');
const oldPreloadPath = path.join(pkgRoot, 'htdocs/luci-static/resources/preload/zte_home_apps.js');
const oldOverviewPath = path.join(pkgRoot, 'htdocs/luci-static/resources/view/status/include/35_sqm_clients.js');
const iconJsonPath = path.join(pkgRoot, 'htdocs/luci-static/resources/zte-app-icons/apps.json');
const iconSpritePath = path.join(pkgRoot, 'htdocs/luci-static/resources/zte-app-icons/sprite.webp');
const aclPath = path.join(pkgRoot, 'root/usr/share/rpcd/acl.d/luci-app-zte-sqm.json');
const menuPath = path.join(pkgRoot, 'root/usr/share/luci/menu.d/luci-app-zte-sqm.json');

// 1. Single-entry & legacy compatibility-stub invariants
assert.equal(fs.existsSync(oldPreloadPath), true, '64-byte preload/zte_home_apps.js no-op compatibility stub must exist to prevent cached-tab 404s');
const preloadStub = fs.readFileSync(oldPreloadPath, 'utf8');
assert.ok(Buffer.byteLength(preloadStub, 'utf8') <= 128, 'preload stub must stay tiny no-op');
assert.equal(/exec|fetch|poll|document|window|mount/.test(preloadStub), false, 'preload stub must perform zero side effects');
assert.equal(fs.existsSync(oldOverviewPath), false, 'old view/status/include/35_sqm_clients.js must stay removed');
assert.equal(fs.existsSync(oldBadManifestPath), false, 'dotted plugin.zte-apps.json must not exist (invalid_filename)');
assert.match(path.basename(manifestPath), /^[a-z][a-z0-9-]*\.json$/, 'manifest filename stem must have no dots');
assert.equal(fs.existsSync(iconSpritePath), true, 'real sprite.webp must exist in zte-app-icons/');
assert.equal(fs.existsSync(luaCtrlPath), true, 'Lua card controller must exist');
assert.equal(fs.existsSync(layoutHookPath), true, 'uci-defaults layout hook must exist');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const luaSrc = fs.readFileSync(luaCtrlPath, 'utf8');
const detailSrc = fs.readFileSync(detailJsPath, 'utf8');
const acl = JSON.parse(fs.readFileSync(aclPath, 'utf8'));
const menu = JSON.parse(fs.readFileSync(menuPath, 'utf8'));
const realIconPack = JSON.parse(fs.readFileSync(iconJsonPath, 'utf8'));

// 2. Exact QuickStart app.js pi() manifest validator
const reqKeys = ['schemaVersion', 'id', 'title', 'glyph', 'abi', 'version', 'entry', 'apiBase', 'forms', 'stacked'];
assert.deepEqual(Object.keys(manifest).sort(), reqKeys.slice().sort(), 'manifest must have exact 10 keys');
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.abi, 'quickstart-card-v1');
assert.match(manifest.id, /^plugin\.[a-z][a-z0-9-]{0,47}$/);
assert.match(manifest.version, /^[A-Za-z0-9.+-]{1,64}$/);
assert.match(manifest.glyph, /^[a-z-]{1,32}$/);
assert.match(manifest.entry, /^\/luci-static\/[a-z][a-z0-9-]*\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-f0-9]{8,64}\.js$/);
assert.match(manifest.apiBase, /^\/cgi-bin\/luci\/admin\/services\/[a-z][a-z0-9-]*\/card$/);
for (const [fk, fv] of Object.entries(manifest.forms)) {
	assert.ok(['standard', 'summary'].includes(fk));
	assert.deepEqual(Object.keys(fv).sort(), ['minHeight', 'minWidth']);
	assert.ok(Number.isInteger(fv.minWidth) && fv.minWidth >= 240 && fv.minWidth <= 1200);
	assert.ok(Number.isInteger(fv.minHeight) && fv.minHeight >= 100 && fv.minHeight <= 1600);
}
assert.ok(Array.isArray(manifest.stacked) && manifest.stacked.every(s => s === 'summary' && manifest.forms[s]));
assert.ok(Buffer.byteLength(JSON.stringify(manifest), 'utf8') <= 8192);

const cardFilePath = path.join(pkgRoot, 'htdocs', manifest.entry.replace(/^\//, ''));
assert.equal(fs.existsSync(cardFilePath), true, `manifest.entry must exist on disk: ${cardFilePath}`);
const cardSrc = fs.readFileSync(cardFilePath, 'utf8');

// 3. Static security, single-entry (ZERO Q0..Q7 queues on status/apps), icon pack, menu & ACL invariants
for (const [label, src] of [['native card ESM', cardSrc], ['view/status/apps.js', detailSrc]]) {
	assert.equal(/\.innerHTML\s*=/.test(src), false, `${label}: must never use innerHTML`);
	assert.equal(/\.outerHTML\s*=/.test(src), false, `${label}: must never use outerHTML`);
	assert.equal(/insertAdjacentHTML/.test(src), false, `${label}: must never use insertAdjacentHTML`);
	assert.equal(/document\.write/.test(src), false, `${label}: must never use document.write`);
	assert.equal(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(src), false, `${label}: no external URLs/CDNs allowed`);
}
assert.equal(/prefers-color-scheme:\s*dark/.test(detailSrc), false, 'status/apps must not blindly override Argon light');
assert.equal(/makeQueueTag|zsa-q|流控与 VIP 策略|POLICY_META/.test(detailSrc), false, 'status/apps must NOT show SQM queues/policy (strict single-entry)');
assert.equal(/'队列'/.test(detailSrc), false, 'status/apps must NOT have a 队列 column');
assert.equal(/href\s*:|admin\/status\/apps|<a\b|h\(\s*['"]a['"]|h\(\s*['"]button['"]/.test(cardSrc), false, 'homepage card must be 100% pure read-only display (no links/buttons)');
assert.match(luaSrc, /8192|7400/, 'Lua card backend must enforce <8192 byte cap');
assert.match(luaSrc, /在线高清视频.*YouTube/);
assert.match(luaSrc, /飞书协作.*飞书/);
assert.match(luaSrc, /app_id\s*>\s*0/, 'Lua card backend must drop app_id <= 0 category fallback buckets');
assert.match(luaSrc, /社交通讯服务/);
assert.match(luaSrc, /zte-app-icons\/apps\.json/);
const layoutSrc = fs.readFileSync(layoutHookPath, 'utf8');
assert.match(layoutSrc, /cards\.d\/zte-apps\.json/);
assert.match(layoutSrc, /doc\.value\.rows/);
assert.match(layoutSrc, /chmod 0600/);

assert.ok(realIconPack.count >= 90 && realIconPack.by_name['微信'] && realIconPack.by_name['英雄联盟手游']);
assert.ok(menu['admin/ont/npu'] && menu['admin/status/apps']);
assert.equal(menu['admin/status/apps'].title, '应用流量');
assert.equal(menu['admin/status/apps'].action.path, 'status/apps');
assert.deepEqual(menu['admin/status/apps'].depends.acl, ['luci-zte-home-apps']);
assert.deepEqual(acl['luci-zte-home-apps'].read['cgi-io'], ['exec']);
assert.deepEqual(acl['luci-zte-home-apps'].read.file['/usr/sbin/sqm-npu-ctl mac-snap'], ['exec']);
assert.equal(acl['luci-zte-home-apps'].write, undefined);
assert.ok(Object.keys(acl['luci-app-zte-sqm'].read.file).every(k => k.endsWith(' status')));

// 4. Test Native QuickStart ESM Card Component (card.<hash>.js) via minimal Vue 3 runtime harness
async function testNativeCard() {
	let mountedFn = null;
	let unmountedFn = null;
	const styles = [];
	const intervals = [];
	let cleared = 0;

	const vueRuntime = {
		defineComponent: obj => obj,
		h: (tag, props, children) => ({ tag, props: props || {}, children: Array.isArray(children) ? children : (children != null ? [children] : []) }),
		ref: v => ({ value: v }),
		onMounted: fn => { mountedFn = fn; },
		onUnmounted: fn => { unmountedFn = fn; }
	};

	const walkV = node => {
		if (!node || typeof node !== 'object') return [];
		const out = [node];
		for (const c of (node.children || [])) out.push(...walkV(c));
		return out;
	};
	const textV = node => {
		if (typeof node === 'string' || typeof node === 'number') return String(node);
		if (!node || typeof node !== 'object') return '';
		return (node.children || []).map(textV).filter(Boolean).join(' ');
	};

	// Transform ESM import/export into evaluable factory strictly for offline unit testing
	const bodySrc = cardSrc
		.replace(/import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"];?/, '')
		.replace(/export\s+const\s+apiVersion\s*=\s*1;?/, 'const apiVersion = 1;')
		.replace(/export\s+default\s+/, 'const __default = ') + '\nreturn { apiVersion, default: __default };';

	let now = 200000;
	let reqReply = null;
	const docListeners = {};

	const mod = Function(
		'defineComponent', 'h', 'ref', 'onMounted', 'onUnmounted',
		'document', 'Date', 'setInterval', 'clearInterval',
		bodySrc
	)(
		vueRuntime.defineComponent, vueRuntime.h, vueRuntime.ref, vueRuntime.onMounted, vueRuntime.onUnmounted,
		{
			hidden: false,
			head: { appendChild: el => styles.push(el) },
			getElementById: id => styles.find(s => s.id === id) || null,
			createElement: tag => ({ tag, id: '', textContent: '' }),
			addEventListener: (ev, fn) => { docListeners[ev] = fn; },
			removeEventListener: (ev, fn) => { if (docListeners[ev] === fn) delete docListeners[ev]; }
		},
		{ now: () => now },
		(fn, ms) => { const id = { fn, ms }; intervals.push(id); return id; },
		() => { cleared++; }
	);

	assert.equal(mod.apiVersion, 1, 'card must export apiVersion = 1');
	assert.equal(typeof mod.default.setup, 'function');

	const ctx = {
		form: 'standard',
		apiBase: manifest.apiBase,
		async request(p) {
			assert.equal(p, '/summary');
			return reqReply;
		}
	};
	const renderFn = mod.default.setup({ context: ctx });

	reqReply = {
		available: true,
		total_apps: 3,
		clients: 3,
		icon_ver: realIconPack.ver,
		cols: realIconPack.cols,
		rows: realIconPack.rows,
		apps: [
			{ id: 5001, cat_id: 1, name: '英雄联盟手游', pos: realIconPack.by_name['英雄联盟手游'], bytes: 800000, hits: 50, devs: ['iPad'], dev_count: 1 },
			{ id: 5101, cat_id: 5, name: '微信', pos: realIconPack.by_name['微信'], bytes: 500000, hits: 70, devs: ['iPad', 'Xiaomi-17-Pro-Max'], dev_count: 2 },
			{ id: 5203, cat_id: 4, name: '哔哩哔哩', pos: realIconPack.by_name['哔哩哔哩'], bytes: 300000, hits: 20, devs: ['iPhone'], dev_count: 1 }
		]
	};

	mountedFn();
	await new Promise(r => setImmediate(r));
	assert.equal(styles.length, 1);
	assert.equal(intervals.length, 1);
	assert.equal(intervals[0].ms, 5000);

	const v0 = renderFn();
	const nodes0 = walkV(v0);
	assert.equal(v0.props['data-zte-apps-readonly'], '1');
	assert.equal(nodes0.some(n => n.tag === 'a' || n.tag === 'button'), false, 'zero links or buttons in read-only card');
	assert.equal(nodes0.some(n => typeof n.props.onClick === 'function'), false, 'zero click handlers in read-only card');
	const sprites0 = nodes0.filter(n => n.props['data-sprite-icon']);
	assert.equal(sprites0.length, 3, 'all 3 apps render real sprite icons');
	assert.match(sprites0[0].props.style.backgroundImage, new RegExp(`sprite\\.webp\\?v=${realIconPack.ver}`));
	assert.equal(sprites0[0].props.style.backgroundSize, '360px 360px');
	assert.match(textV(v0), /英雄联盟手游/);
	assert.match(textV(v0), /iPad \+1/);

	// Summary form uses 30px icons cleanly
	ctx.form = 'summary';
	const vSum = renderFn();
	const sumSprites = walkV(vSum).filter(n => n.props['data-sprite-icon']);
	assert.equal(sumSprites[0].props.style.backgroundSize, '300px 300px');
	ctx.form = 'standard';

	// Poll #1 (+5s): active app gets green live corner dot & moves to top
	now += 5000;
	reqReply = JSON.parse(JSON.stringify(reqReply));
	reqReply.apps[2].bytes += 200000; // 哔哩哔哩 active now!
	await intervals[0].fn();
	const v1 = renderFn();
	const appOrder = walkV(v1).filter(n => n.props['data-card-app']).map(n => n.props['data-card-app']);
	assert.equal(appOrder[0], '哔哩哔哩', 'actively transferring app rises to first slot');
	assert.ok(walkV(v1).some(n => String(n.props.class || '').includes('qza-live-pin')));

	// Unmount cleans up interval & visibility listener
	unmountedFn();
	assert.equal(cleared, 1);
	assert.equal(docListeners.visibilitychange, undefined);
}

// 5. Test Full Detail Page (view/status/apps.js) — Canonicalization, Generic-Bucket Exclusion & ZERO Queue Clutter
async function testDetailPage() {
	function E(tag, attr, content) {
		if (Array.isArray(tag)) return E('#fragment', {}, tag);
		if (attr === undefined) attr = {};
		if (content === undefined) content = [];
		const el = {
			tag, id: attr.id || '', attr: Object.assign({}, attr), style: {},
			className: attr['class'] || '', children: [], listeners: {}, textContent: '',
			getAttribute(k) { return this.attr[k] ?? null; },
			setAttribute(k, v) { this.attr[k] = String(v); if (k === 'class') this.className = String(v); },
			addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
			dispatch(ev, p) { (this.listeners[ev] || []).forEach(fn => fn(p)); },
			appendChild(c) {
				if (c === null || c === undefined || c === '' || c === false) return;
				if (typeof c === 'string' || typeof c === 'number') { this.textContent += String(c); return; }
				if (Array.isArray(c)) { c.forEach(item => this.appendChild(item)); return; }
				if (c.tag === '#fragment') { c.children.forEach(ch => this.appendChild(ch)); return; }
				this.children.push(c);
			}
		};
		if (typeof attr.click === 'function') el.addEventListener('click', attr.click);
		if (typeof attr.input === 'function') el.addEventListener('input', attr.input);
		el.appendChild(content);
		return el;
	}
	const walk = n => (!n || typeof n !== 'object') ? [] : [n, ...(n.children || []).flatMap(walk)];
	const textOf = n => !n ? '' : [n.textContent || '', ...(n.children || []).map(textOf)].filter(Boolean).join(' ');

	let now = 100000;
	let execReply = null;
	const polls = [];
	const styles = [];
	const body = E('body', { theme: 'light' });

	const env = {
		view: { extend: p => Object.assign({}, p) },
		dom: { content(el, node) { el.children = []; el.textContent = ''; el.appendChild(node); } },
		fs: { async exec_direct() { return execReply; } },
		poll: { add(fn, i) { polls.push({ fn, i }); } },
		fetch: async url => String(url).includes('/zte-app-icons/apps.json')
			? { ok: true, status: 200, json: async () => realIconPack }
			: { ok: false, status: 404 },
		E,
		L: { url: (...parts) => '/cgi-bin/luci/' + parts.join('/') },
		Date: { now: () => now },
		window: { location: { pathname: '/cgi-bin/luci/admin/status/apps', search: '' }, getComputedStyle: () => ({ backgroundColor: 'rgb(255,255,255)' }) },
		document: {
			body, documentElement: { classList: { contains: () => false } }, hidden: false,
			head: { appendChild: el => styles.push(el) },
			getElementById: id => styles.find(s => s.id === id) || null,
			createElement: tag => E(tag), createElementNS: (_, tag) => E(tag)
		}
	};

	const snap = {
		available: true,
		cur_slot: 20,
		clients: [
			{
				mac: 'aa:bb:cc:dd:ee:01',
				ip: '192.168.100.10',
				hostname: 'iPad-<img src=x onerror=alert(1)>',
				policy: 'vip',
				is_p2p: false, is_pcdn: false, quota_hit: false, idle_sec: 2,
				rx_bytes: 2000000, tx_bytes: 400000,
				slots: new Array(48).fill(0).map((_, i) => i === 20 ? 500000 : 10000),
				apps: [
					{ app_id: 5101, cat_id: 5, cat_name: '社交通讯', app_name: '微信', queue: 2, hits: 20, active_sec: 300, bytes: 300000 },
					{ app_id: 401, cat_id: 5, cat_name: '社交通讯', app_name: '微信生态服务', queue: 2, hits: 10, active_sec: 200, bytes: 200000 },
					{ app_id: 301, cat_id: 4, cat_name: '影音流媒', app_name: '在线高清视频', queue: 4, hits: 40, active_sec: 900, bytes: 700000 },
					{ app_id: 5401, cat_id: 7, cat_name: '办公协作', app_name: '飞书协作', queue: 1, hits: 15, active_sec: 150, bytes: 180000 },
					{ app_id: 0, cat_id: 4, cat_name: '影音流媒', app_name: '在线影音流媒', queue: 4, hits: 99, active_sec: 500, bytes: 450000 },
					{ app_id: 101, cat_id: 1, cat_name: '游戏对战', app_name: '手游竞技对战', queue: 1, hits: 50, active_sec: 600, bytes: 500000 },
					{ app_id: 201, cat_id: 5, cat_name: '社交通讯', app_name: '社交通讯服务', queue: 2, hits: 30, active_sec: 100, bytes: 100000 },
					{ app_id: 0, cat_id: 0, cat_name: '其他流量', app_name: '未归类流量', queue: 4, hits: 1, active_sec: 0, bytes: 600000 }
				],
				cat_summary: [
					{ cat_id: 4, name: '影音流媒', bytes: 700000 },
					{ cat_id: 5, name: '社交通讯', bytes: 600000 },
					{ cat_id: 1, name: '游戏对战', bytes: 500000 },
					{ cat_id: 0, name: '其他流量', bytes: 600000 }
				]
			}
		]
	};

	execReply = snap;
	const mod = Function(...Object.keys(env), detailSrc)(...Object.values(env));
	const page = mod.render(await mod.load());
	const fullTxt = textOf(page);

	assert.equal(walk(page).some(n => n.tag === 'img'), false, 'XSS escaped');
	assert.equal(/\bQ[0-7]\b|队列|VIP 优先|流控与 VIP 策略/.test(fullTxt), false, 'ZERO Q0..Q7 / 队列 / SQM policy clutter');

	// Verify canonical merging & generic + app_id<=0 exclusion:
	// - 微信 + 微信生态服务 merged into 1 single 微信 (bytes = 500000, active_sec = 500)
	// - 在线高清视频 -> YouTube, 飞书协作 -> 飞书
	// - app_id==0 category fallback (在线影音流媒) & generic buckets (手游竞技对战, 社交通讯服务, 未归类流量) EXCLUDED!
	assert.equal(mod.viewModel.topApps.length, 3, 'only 3 concrete apps (YouTube + merged 微信 + 飞书)');
	assert.deepEqual(mod.viewModel.topApps.map(a => a.app_name), ['YouTube', '微信', '飞书']);
	assert.equal(mod.viewModel.topApps[1].bytes, 500000, '微信 + 微信生态服务 merged bytes');
	assert.equal(mod.viewModel.topApps[1].active_sec, 500, '微信 + 微信生态服务 merged duration');
	assert.equal(/在线影音流媒|手游竞技对战|社交通讯服务|未归类流量|微信生态服务|在线高清视频|飞书协作/.test(fullTxt), false, 'app_id<=0 fallbacks, generic buckets & raw legacy names hidden');
	assert.equal(mod.viewModel.totalRxBytes, 2000000, 'total device bytes stay 100% accurate');

	// Real sprite icons rendered for YouTube, 微信 & 飞书
	const sprites = walk(mod.wallEl).filter(n => n.attr && n.attr['data-sprite-icon']);
	assert.equal(sprites.length, 3);

	// Expand detail drawer -> Mini Donut rendered & persists across 5s poll with delta rates
	const rows = () => walk(mod.tableWrapEl).filter(n => n.tag === 'tr' && String(n.className).includes('zsa-row'));
	rows()[0].dispatch('click');
	assert.ok(walk(mod.tableWrapEl).some(n => n.tag === 'circle' && String(n.className).includes('zsa-donut-slice')));

	now += 5000;
	const snap1 = JSON.parse(JSON.stringify(snap));
	snap1.clients[0].rx_bytes += 5 * 1048576;
	snap1.clients[0].tx_bytes += 512 * 1024;
	execReply = snap1;
	await polls[0].fn();
	assert.match(textOf(mod.kpiEl), /1\.00 MB\/s/);
	assert.match(textOf(mod.kpiEl), /102\.4 KB\/s/);
	assert.ok(walk(mod.tableWrapEl).some(n => String(n.className).includes('zsa-detail-row')));
}

(async () => {
	await testNativeCard();
	await testDetailPage();
	console.log('PASS: Native quickstart-card-v1 Read-Only Card + Clean Zero-Queue Status/Apps View + Canonical/Generic Filter + 99-App Icons');
})().catch(err => {
	console.error(err);
	process.exitCode = 1;
});
