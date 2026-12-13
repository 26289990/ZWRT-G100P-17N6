// SPDX-License-Identifier: GPL-2.0-only
// Native iStoreOS quickstart-card-v1 read-only module: 活跃应用 (concrete apps + real official icons + device names).
import { defineComponent, h, ref, onMounted, onUnmounted } from '/luci-static/quickstart/card-runtime-v1.js';

export const apiVersion = 1;

const STYLE_ID = 'qs-zte-apps-card-style-v1';
const ICON_SPRITE_BASE = '/luci-static/resources/zte-app-icons/sprite.webp';

const CAT_COLOR = {
	0: '#94a3b8', 1: '#8b5cf6', 2: '#0ea5e9', 3: '#ec4899',
	4: '#f97316', 5: '#10b981', 6: '#3b82f6', 7: '#6366f1',
	8: '#14b8a6', 9: '#eab308', 10: '#a855f7', 11: '#ef4444', 12: '#64748b'
};

const CARD_CSS = [
	'.qza-content{padding:14px 18px 13px;min-width:0;height:100%;display:flex;flex-direction:column;gap:10px;color:var(--qs-card-text);cursor:default;user-select:none;}',
	'.qza-content.is-summary{padding:11px 14px;gap:8px;}',
	'.qza-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}',
	'.qza-title-row{display:flex;align-items:center;gap:7px;min-width:0;}',
	'.qza-title-ico{width:18px;height:18px;color:var(--qs-card-accent);flex:none;}',
	'.qza-title{margin:0;font-size:14.5px;font-weight:700;color:var(--qs-card-text);line-height:1.25;}',
	'.qza-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid var(--qs-card-line);background:var(--qs-card-soft);color:var(--qs-card-muted);white-space:nowrap;font-variant-numeric:tabular-nums;}',
	'.qza-badge.is-live{color:var(--qs-card-good);border-color:color-mix(in srgb,var(--qs-card-good) 35%,transparent);}',
	'.qza-dot{width:6px;height:6px;border-radius:50%;background:var(--qs-card-good,#10b981);display:inline-block;animation:qzaPulse 1.6s ease-in-out infinite;}',
	'.qza-dot.is-idle{background:var(--qs-card-muted,#94a3b8);animation:none;}',
	'@keyframes qzaPulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.35;transform:scale(.75);}}',
	'.qza-rail{display:flex;align-items:stretch;gap:8px;overflow-x:auto;padding:1px 0 2px;scrollbar-width:thin;}',
	'.qza-item{flex:0 0 auto;width:78px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:7px 4px 6px;border-radius:10px;border:1px solid var(--qs-card-line);background:var(--qs-card-soft);cursor:default;}',
	'.qza-content.is-summary .qza-item{width:70px;padding:5px 4px;}',
	'.qza-item.is-live{border-color:color-mix(in srgb,var(--qs-card-good,#10b981) 45%,var(--qs-card-line));}',
	'.qza-ico-wrap{position:relative;width:36px;height:36px;flex:none;}',
	'.qza-content.is-summary .qza-ico-wrap{width:30px;height:30px;}',
	'.qza-ico-sprite{width:100%;height:100%;border-radius:9px;display:block;background-repeat:no-repeat;box-shadow:0 2px 5px rgba(15,23,42,0.12);}',
	'.qza-ico-fb{width:100%;height:100%;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#ffffff;box-shadow:0 2px 5px rgba(15,23,42,0.12);}',
	'.qza-live-pin{position:absolute;right:-2px;top:-2px;width:9px;height:9px;border-radius:50%;background:#10b981;border:2px solid var(--qs-card-panel,#ffffff);}',
	'.qza-name{width:100%;text-align:center;font-size:11.5px;font-weight:650;color:var(--qs-card-text);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
	'.qza-dev{width:100%;text-align:center;font-size:10px;color:var(--qs-card-muted);line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
	'.qza-empty{padding:12px 2px;font-size:12px;color:var(--qs-card-muted);}'
].join('\n');

function ensureStyle() {
	if (typeof document === 'undefined' || !document.head || !document.getElementById) return;
	if (document.getElementById(STYLE_ID)) return;
	const st = document.createElement('style');
	st.id = STYLE_ID;
	st.textContent = CARD_CSS;
	document.head.appendChild(st);
}

function fmtBytes(n) {
	const v = Math.max(0, Number(n) || 0);
	if (v >= 1073741824) return (v / 1073741824).toFixed(2) + ' GB';
	if (v >= 1048576) return (v / 1048576).toFixed(1) + ' MB';
	if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
	return Math.round(v) + ' B';
}

export default defineComponent({
	name: 'ZteActiveAppsCard',
	props: {
		context: { type: Object, required: true }
	},
	setup(props) {
		const loading = ref(true);
		const available = ref(true);
		const errorText = ref('');
		const totalApps = ref(0);
		const liveCount = ref(0);
		const hasDelta = ref(false);
		const iconMeta = ref({ ver: '', cols: 10, rows: 10 });
		const apps = ref([]);

		let prevMap = null;
		let prevTs = 0;
		let timer = null;
		let disposed = false;
		let inFlight = false;

		function applyPayload(data) {
			if (!data || typeof data !== 'object' || !data.available) {
				available.value = false;
				apps.value = [];
				totalApps.value = 0;
				liveCount.value = 0;
				return;
			}
			available.value = true;
			errorText.value = '';
			const now = Date.now();
			const dt = prevTs > 0 ? (now - prevTs) / 1000 : 0;
			const validDt = dt >= 0.5 && dt <= 60;
			hasDelta.value = validDt;

			iconMeta.value = {
				ver: data.icon_ver ? String(data.icon_ver) : '',
				cols: Number(data.cols) || 10,
				rows: Number(data.rows) || 10
			};

			const nextMap = {};
			let liveCnt = 0;
			const rawList = Array.isArray(data.apps) ? data.apps : [];
			const enriched = rawList.map(ap => {
				const key = String(ap.name || ap.id || '');
				const bytes = Math.max(0, Number(ap.bytes) || 0);
				const hits = Math.max(0, Number(ap.hits) || 0);
				const prev = prevMap ? prevMap[key] : null;
				const dBytes = (validDt && prev && bytes >= prev.bytes) ? (bytes - prev.bytes) : 0;
				const dHits = (validDt && prev && hits >= prev.hits) ? (hits - prev.hits) : 0;
				const isLive = dBytes > 0 || dHits > 0;
				if (isLive) liveCnt++;
				nextMap[key] = { bytes, hits };

				const devs = Array.isArray(ap.devs) ? ap.devs : [];
				const devCount = Number(ap.dev_count) || devs.length;
				const devLabel = devCount > 1
					? `${devs[0] || '终端'} +${devCount - 1}`
					: (devs[0] || '-');

				return {
					id: Number(ap.id) || 0,
					cat_id: Number(ap.cat_id) || 0,
					name: String(ap.name || '应用'),
					pos: (Array.isArray(ap.pos) && ap.pos.length >= 2) ? ap.pos : null,
					bytes,
					delta_bytes: dBytes,
					live: isLive,
					devs,
					devLabel
				};
			});

			enriched.sort((a, b) => {
				if (a.live !== b.live) return a.live ? -1 : 1;
				if (b.delta_bytes !== a.delta_bytes) return b.delta_bytes - a.delta_bytes;
				return b.bytes - a.bytes;
			});

			prevMap = nextMap;
			prevTs = now;
			totalApps.value = Number(data.total_apps) || enriched.length;
			liveCount.value = liveCnt;
			apps.value = enriched.slice(0, 14);
		}

		async function pollOnce() {
			if (disposed || inFlight) return;
			if (typeof document !== 'undefined' && document.hidden) return;
			inFlight = true;
			try {
				const res = await props.context.request('/summary');
				if (!disposed) applyPayload(res);
			} catch (err) {
				if (!disposed) {
					available.value = false;
					errorText.value = (err && err.message) ? String(err.message) : '读取失败';
				}
			} finally {
				loading.value = false;
				inFlight = false;
			}
		}

		function onVisibility() {
			if (typeof document !== 'undefined' && !document.hidden) pollOnce();
		}

		onMounted(() => {
			ensureStyle();
			pollOnce();
			timer = setInterval(pollOnce, 5000);
			if (typeof document !== 'undefined' && document.addEventListener) {
				document.addEventListener('visibilitychange', onVisibility);
			}
		});

		onUnmounted(() => {
			disposed = true;
			if (timer) { clearInterval(timer); timer = null; }
			if (typeof document !== 'undefined' && document.removeEventListener) {
				document.removeEventListener('visibilitychange', onVisibility);
			}
		});

		return () => {
			const isSummary = props.context && props.context.form === 'summary';
			const icoPx = isSummary ? 30 : 36;
			const meta = iconMeta.value;
			const spriteUrl = ICON_SPRITE_BASE + (meta.ver ? (`?v=${encodeURIComponent(meta.ver)}`) : '');

			let badgeText = '采样中…';
			let badgeLive = false;
			if (!loading.value) {
				if (!available.value) {
					badgeText = errorText.value ? '读取异常' : '未就绪';
				} else if (liveCount.value > 0) {
					badgeText = `${liveCount.value} 项正在运行 · 共 ${totalApps.value} 项`;
					badgeLive = true;
				} else if (totalApps.value > 0) {
					badgeText = `共 ${totalApps.value} 项应用`;
					badgeLive = hasDelta.value;
				} else {
					badgeText = '暂无活动';
				}
			}

			const header = h('div', { class: 'qza-head' }, [
				h('div', { class: 'qza-title-row' }, [
					h('svg', {
						class: 'qza-title-ico',
						viewBox: '0 0 24 24',
						'stroke-width': '1.8',
						'stroke-linecap': 'round',
						'stroke-linejoin': 'round',
						'aria-hidden': 'true'
					}, [h('path', { d: 'M2 12h4l3-8 5 16 3-8h5' })]),
					h('h2', { class: 'qza-title' }, '活跃应用')
				]),
				h('span', { class: `qza-badge${badgeLive ? ' is-live' : ''}` }, [
					h('span', { class: `qza-dot${badgeLive ? '' : ' is-idle'}` }),
					h('span', null, badgeText)
				])
			]);

			let body;
			if (loading.value) {
				body = h('div', { class: 'qza-empty' }, '正在获取活跃应用…');
			} else if (!available.value) {
				body = h('div', { class: 'qza-empty' }, errorText.value ? `暂无法读取：${errorText.value}` : '应用流量统计未就绪');
			} else if (!apps.value.length) {
				body = h('div', { class: 'qza-empty' }, '当前暂无已识别的具体应用');
			} else {
				const maxShow = isSummary ? 8 : 14;
				body = h('div', { class: 'qza-rail' }, apps.value.slice(0, maxShow).map(ap => {
					const iconEl = ap.pos
						? h('span', {
							class: 'qza-ico-sprite',
							'data-sprite-icon': ap.name,
							style: {
								backgroundImage: `url("${spriteUrl}")`,
								backgroundSize: `${meta.cols * icoPx}px ${meta.rows * icoPx}px`,
								backgroundPosition: `-${ap.pos[0] * icoPx}px -${ap.pos[1] * icoPx}px`
							}
						})
						: h('span', {
							class: 'qza-ico-fb',
							style: { background: CAT_COLOR[ap.cat_id] || '#64748b' }
						}, ap.name.slice(0, 2));

					const tip = `${ap.name} · ${ap.devs.join(', ')} · ${fmtBytes(ap.bytes)}`;
					return h('div', {
						key: ap.name,
						class: `qza-item${ap.live ? ' is-live' : ''}`,
						'data-card-app': ap.name,
						title: tip
					}, [
						h('span', { class: 'qza-ico-wrap' }, [
							iconEl,
							ap.live ? h('span', { class: 'qza-live-pin', title: '实时活跃' }) : null
						]),
						h('div', { class: 'qza-name' }, ap.name),
						h('div', { class: 'qza-dev' }, ap.devLabel)
					]);
				}));
			}

			return h('div', {
				class: `qza-content${isSummary ? ' is-summary' : ''}`,
				'data-zte-apps-readonly': '1'
			}, [header, body]);
		};
	}
});
