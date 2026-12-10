'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';
'require singetica.ui.charts as sgCharts';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

return baseclass.extend({
	create: function(ctx) {
		var quickTarget = '1.1.1.1';
		var quickPingBusy = false;
		var quickPingRes = null;
		var wrap = el('div');

		function render() {
			var status = ctx.getStatus();
			var speed = ctx.getSpeedState();
			var localDelays = ctx.getLocalDelays();
			var t = status.traffic || {};
			var groups = status.groups || [];
			var totalNodes = Object.keys(status.proxies || {}).filter(function(k) {
				var pt = status.proxies[k]?.type;
				return pt && pt !== 'Selector' && pt !== 'URLTest' && pt !== 'Fallback' && pt !== 'Direct' && pt !== 'Reject';
			}).length;

			var kpiGrid = el('div', { class: 'sg-grid-4' }, [
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Скорость трафика', el('span', { class: 'sg-pill sg-pill-ok' }, ['Live'])]),
					el('div', { class: 'sg-kpi-val sg-num' }, ['↓ ' + sgFmt.formatSpeed(speed.rxBps)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['↑ ' + sgFmt.formatSpeed(speed.txBps) + ' · Всего ↓ ' + sgFmt.formatBytes(t.download_total || 0) + ' / ↑ ' + sgFmt.formatBytes(t.upload_total || 0)])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Активные соединения']),
					el('div', { class: 'sg-kpi-val sg-num' }, [String(t.connections_count ?? 0)]),
					el('div', { class: 'sg-kpi-sub' }, [
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() { ctx.showTab('connections'); }
						}, ['Открыть таблицу →'])
					])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Память ядра']),
					el('div', { class: 'sg-kpi-val sg-num' }, [status.rss_kib > 0 ? ((status.rss_kib / 1024).toFixed(1) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Go heap: ' + (t.memory_bytes ? sgFmt.formatBytes(t.memory_bytes) : '—')])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Маршрутизация']),
					el('div', { class: 'sg-kpi-val' }, [
						(status.route_final && status.route_direct && status.route_final !== status.route_direct)
							? 'ВСЁ ЧЕРЕЗ ПРОКСИ'
							: (status.mode ? status.mode.toUpperCase() : '—')
					]),
					el('div', { class: 'sg-kpi-sub sg-num', style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' }, [
						el('span', {}, ['Групп: ' + groups.length + ' · Прокси-узлов: ' + totalNodes]),
						el('button', {
							type: 'button',
							class: 'sg-btn sg-btn-sm ' + ((status.route_final && status.route_direct && status.route_final !== status.route_direct) ? 'sg-btn-warn' : ''),
							click: function() { ctx.toggleGlobalMode(); }
						}, [(status.route_final && status.route_direct && status.route_final !== status.route_direct) ? 'Переключить: По спискам' : 'Включить: Всё через прокси'])
					])
				])
			]);

			var chartCard = el('div', { class: 'sg-card', style: 'margin-bottom:14px;' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Монитор скорости (последние замеры)']),
					el('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;' }, [
						el('div', { class: 'sg-chart-legend' }, [
							el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#10b981;' }), 'Скачивание']),
							el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#6366f1;' }), 'Отдача'])
						]),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() { ctx.showTab('metrics'); }
						}, ['Все метрики →'])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'ov-speed',
					samples: speed.samples.length ? speed.samples : [{ ts: Date.now(), rx: 0, tx: 0 }],
					height: 155,
					minCeil: 1024,
					formatY: sgFmt.formatSpeed,
					series: [
						{ key: 'rx', label: '↓ Скачивание', color: '#10b981' },
						{ key: 'tx', label: '↑ Отдача', color: '#6366f1' }
					]
				})
			]);

			var qInput = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono', value: quickTarget,
				'data-sg-focus': 'ov-ping',
				placeholder: 'Хост или IP (1.1.1.1, youtube.com)',
				input: function(ev) { quickTarget = ev.target.value; }
			});
			var runQuickPing = async function(target) {
				if (target) quickTarget = target;
				var tgt = quickTarget.trim();
				if (!tgt || quickPingBusy) return;
				quickPingBusy = true;
				render();
				try { quickPingRes = sgRpc.checked(await sgRpc.calls.ping(tgt, 2, 2)); }
				catch (e) { quickPingRes = { ok: false, error: e.message }; }
				finally { quickPingBusy = false; render(); }
			};

			var quickCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Быстрый пинг с роутера']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { ctx.showTab('diagnostics'); }
					}, ['Расширенный пинг →'])
				]),
				el('div', { class: 'sg-toolbar' }, [
					qInput,
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						disabled: quickPingBusy,
						click: function() { runQuickPing(); }
					}, [sgIcons.svgIcon('ping', 14), quickPingBusy ? '…' : 'ICMP Ping'])
				]),
				el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;' }, ['1.1.1.1', '8.8.8.8', 'youtube.com', 'github.com'].map(function(p) {
					return el('button', { type: 'button', class: 'sg-btn sg-btn-sm', click: function() { runQuickPing(p); } }, [p]);
				})),
				quickPingRes ? (quickPingRes.error
					? el('span', { class: 'sg-pill sg-pill-bad' }, [quickPingRes.error])
					: el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;' }, [
						el('span', { class: 'sg-pill ' + (quickPingRes.ok ? 'sg-pill-ok' : 'sg-pill-bad') }, [
							quickPingRes.target + ': ' + (quickPingRes.ok ? (Number(quickPingRes.avg_ms).toFixed(1) + ' мс') : 'Таймаут')
						]),
						el('span', { class: 'sg-pill sg-num' }, ['Потери ' + quickPingRes.loss_pct + '%'])
					])) : null
			].filter(Boolean));

			var groupsCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Активные прокси-группы']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { ctx.showTab('proxies'); }
					}, ['Все узлы →'])
				]),
				groups.length ? el('div', { style: 'display:flex;flex-direction:column;gap:8px;' }, groups.map(function(g) {
					var curDelay = localDelays.get(g.now) ?? status.delays?.[g.now];
					return el('div', {
						style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--sg-border);background:var(--sg-card-2);cursor:pointer;',
						click: function() { ctx.selectGroup(g.name); ctx.showTab('proxies'); }
					}, [
						el('div', {}, [
							el('div', { style: 'font-weight:600;' }, [sgFmt.displayName(g.name)]),
							el('div', { class: 'sg-muted', style: 'font-size:0.8rem;' }, [g.now ? sgFmt.displayName(g.now) : 'Не выбран'])
						]),
						el('span', { class: 'sg-lat-btn sg-num ' + sgFmt.latencyClass(curDelay) }, [
							sgFmt.latencyText(curDelay, false)
						])
					]);
				})) : el('p', { class: 'sg-muted', style: 'margin:0;' }, ['Нет активных прокси-групп. Запустите службу или загрузите подписку.'])
			]);

			sgDom.replacePreservingFocus(wrap, [kpiGrid, chartCard, el('div', { class: 'sg-grid-2' }, [quickCard, groupsCard])]);
		}

		return {
			element: wrap,
			render: render
		};
	}
});
