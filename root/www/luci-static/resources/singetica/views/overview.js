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
			var isGlobal = !!(status.route_final && status.route_direct && status.route_final !== status.route_direct);

			/* Unified Hairline Status & Speed Ribbon (zero nested borders) */
			var ribbon = el('section', { class: 'sg-ribbon', 'aria-label': 'Сводка состояния' }, [
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Загрузка', el('span', { class: 'sg-pill sg-pill-ok' }, ['Live'])]),
					el('div', { class: 'sg-kpi-val' }, [sgFmt.formatSpeed(speed.rxBps)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, [
						el('span', {}, ['Отдача ' + sgFmt.formatSpeed(speed.txBps)]),
						el('span', {}, ['Всего ' + sgFmt.formatBytes(t.download_total || 0)])
					])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Активные соединения']),
					el('div', { class: 'sg-kpi-val' }, [String(t.connections_count ?? 0)]),
					el('div', { class: 'sg-kpi-sub' }, [
						el('button', {
							type: 'button', class: 'sg-kpi-action',
							click: function() { ctx.showTab('connections'); }
						}, ['Открыть таблицу', sgIcons.svgIcon('chevronRight', 13)])
					])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Память ядра']),
					el('div', { class: 'sg-kpi-val' }, [status.rss_kib > 0 ? ((status.rss_kib / 1024).toFixed(1) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Go heap: ' + (t.memory_bytes ? sgFmt.formatBytes(t.memory_bytes) : '—')])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Маршрутизация']),
					el('div', { class: 'sg-kpi-val is-compact' }, [
						isGlobal ? 'Всё через прокси' : (status.mode ? ('Режим ' + status.mode) : '—')
					]),
					el('div', { class: 'sg-kpi-sub' }, [
						el('span', { class: 'sg-num' }, ['Групп: ' + groups.length + ', узлов: ' + totalNodes]),
						el('button', {
							type: 'button',
							class: 'sg-kpi-action',
							click: function() { ctx.toggleGlobalMode(); }
						}, [isGlobal ? 'Переключить по спискам' : 'Включить всё через прокси'])
					])
				])
			]);

			var chartCard = el('section', { class: 'sg-panel sg-section-gap' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Скорость трафика']),
					el('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;' }, [
						el('div', { class: 'sg-chart-legend' }, [
							el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-1);' }), 'Скачивание']),
							el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-2);' }), 'Отдача'])
						]),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
							click: function() { ctx.showTab('metrics'); }
						}, ['Все метрики', sgIcons.svgIcon('chevronRight', 13)])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'ov-speed',
					label: 'Монитор скорости трафика',
					samples: speed.samples.length ? speed.samples : [{ ts: Date.now(), rx: 0, tx: 0 }],
					height: 165,
					minCeil: 1024,
					formatY: sgFmt.formatSpeed,
					series: [
						{ key: 'rx', label: 'Скачивание', color: 'var(--sg-series-1)' },
						{ key: 'tx', label: 'Отдача', color: 'var(--sg-series-2)' }
					]
				})
			]);

			var qInput = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono', value: quickTarget,
				'data-sg-focus': 'ov-ping',
				'aria-label': 'Адрес для быстрого пинга',
				placeholder: '1.1.1.1 или youtube.com',
				input: function(ev) { quickTarget = ev.target.value; }
			});
			qInput.addEventListener('keydown', function(ev) { if (ev.key === 'Enter') runQuickPing(); });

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

			var groupsCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Прокси-группы']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
						click: function() { ctx.showTab('proxies'); }
					}, ['Все узлы', sgIcons.svgIcon('chevronRight', 13)])
				]),
				groups.length ? el('div', { class: 'sg-group-rows' }, groups.map(function(g) {
					var curDelay = localDelays.get(g.now) ?? status.delays?.[g.now];
					return el('button', {
						type: 'button',
						class: 'sg-group-row',
						click: function() { ctx.selectGroup(g.name); ctx.showTab('proxies'); }
					}, [
						el('div', { style: 'min-width:0;' }, [
							el('div', { class: 'sg-group-row-name' }, [sgFmt.displayName(g.name)]),
							el('div', { class: 'sg-group-row-now' }, [g.now ? sgFmt.displayName(g.now) : 'Не выбран'])
						]),
						el('span', { class: 'sg-lat-btn ' + sgFmt.latencyClass(curDelay) }, [
							sgFmt.latencyText(curDelay, false)
						])
					]);
				})) : el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Нет активных прокси-групп. Запустите службу или загрузите подписку.'])
			]);

			var quickCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Быстрый пинг']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
						click: function() { ctx.showTab('diagnostics'); }
					}, ['Диагностика', sgIcons.svgIcon('chevronRight', 13)])
				]),
				el('div', { class: 'sg-toolbar' }, [
					qInput,
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						disabled: quickPingBusy,
						click: function() { runQuickPing(); }
					}, [sgIcons.svgIcon('ping', 14), quickPingBusy ? 'Замер…' : 'Пинг'])
				]),
				el('div', { class: 'sg-chip-row' }, ['1.1.1.1', '8.8.8.8', 'youtube.com', 'github.com'].map(function(p) {
					return el('button', { type: 'button', class: 'sg-cat-pill', click: function() { runQuickPing(p); } }, [p]);
				})),
				quickPingRes ? (quickPingRes.error
					? el('span', { class: 'sg-pill sg-pill-bad' }, [quickPingRes.error])
					: el('div', { class: 'sg-inline-meta', style: 'margin-top:4px;' }, [
						el('span', { class: 'sg-pill ' + (quickPingRes.ok ? 'sg-pill-ok' : 'sg-pill-bad') }, [
							quickPingRes.target + ': ' + (quickPingRes.ok ? (Number(quickPingRes.avg_ms).toFixed(1) + ' мс') : 'Таймаут')
						]),
						el('span', { class: 'sg-pill sg-num' }, ['Потери ' + quickPingRes.loss_pct + '%'])
					])) : null
			].filter(Boolean));

			sgDom.replacePreservingFocus(wrap, [
				ribbon,
				chartCard,
				el('div', { class: 'sg-grid-asym' }, [groupsCard, quickCard])
			]);
		}

		return {
			element: wrap,
			render: render
		};
	}
});
