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
		var history = [];
		var prevTraffic = null;
		var prevTrafficTs = null;
		var prevCpu = null;
		var lastSys = null;
		var paused = false;
		var loading = false;
		var sysChartMode = 'cpu';
		var wrap = el('div');

		function pushPoint(pt) {
			var last = history[history.length - 1];
			if (last && Math.abs(pt.ts - last.ts) < 1200) {
				Object.assign(last, pt);
			}
			else {
				history.push(pt);
				if (history.length > 60) history.shift();
			}
		}

		function computeSpeed(t) {
			var now = Date.now();
			var rxBps = 0;
			var txBps = 0;
			if (t && prevTraffic && prevTrafficTs && now > prevTrafficTs) {
				var dt = (now - prevTrafficTs) / 1000;
				rxBps = Math.max(0, (t.download_total - prevTraffic.download_total) / dt);
				txBps = Math.max(0, (t.upload_total - prevTraffic.upload_total) / dt);
			}
			if (t) {
				prevTraffic = { download_total: t.download_total, upload_total: t.upload_total };
				prevTrafficTs = now;
			}
			return { rxBps: rxBps, txBps: txBps, now: now };
		}

		function pushFromStatus(st) {
			if (!st || !st.running || !st.traffic) return;
			var sp = computeSpeed(st.traffic);
			var last = history[history.length - 1] || {};
			pushPoint({
				ts: sp.now,
				rxBps: sp.rxBps,
				txBps: sp.txBps,
				rssMb: st.rss_kib > 0 ? (st.rss_kib / 1024) : (last.rssMb || 0),
				heapMb: st.traffic.memory_bytes ? (st.traffic.memory_bytes / 1048576) : (last.heapMb || 0),
				conns: st.traffic.connections_count ?? 0,
				cpuPct: last.cpuPct || 0,
				tempC: last.tempC || 0,
				ramPct: last.ramPct || 0
			});
		}

		async function refresh() {
			if (loading) return;
			loading = true;
			try {
				var res = sgRpc.checked(await sgRpc.calls.metrics());
				lastSys = res;
				var cpuPct = history.length ? (history[history.length - 1].cpuPct || 0) : 0;
				var c = res.system?.cpu;
				if (c && prevCpu) {
					var dTotal = c.total_ticks - prevCpu.total_ticks;
					var dIdle = c.idle_ticks - prevCpu.idle_ticks;
					if (dTotal > 0)
						cpuPct = Math.max(0, Math.min(100, ((dTotal - dIdle) / dTotal) * 100));
				}
				if (c) prevCpu = c;

				var mem = res.system?.mem;
				var ramPct = (mem && mem.total_kib > 0) ? (mem.used_kib / mem.total_kib) * 100 : 0;
				var sp = computeSpeed(res.traffic);
				var proc = res.process;

				pushPoint({
					ts: sp.now,
					rxBps: sp.rxBps,
					txBps: sp.txBps,
					rssMb: proc?.rss_kib > 0 ? (proc.rss_kib / 1024) : 0,
					heapMb: res.traffic?.memory_bytes ? (res.traffic.memory_bytes / 1048576) : 0,
					conns: res.traffic?.connections_count ?? 0,
					cpuPct: cpuPct,
					tempC: res.system?.temp_c ?? 0,
					ramPct: ramPct
				});
				render();
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				loading = false;
			}
		}

		function statsFor(key) {
			if (!history.length) return { cur: 0, max: 0, avg: 0 };
			var sum = 0;
			var max = 0;
			history.forEach(function(h) {
				var v = Number(h[key]) || 0;
				sum += v;
				if (v > max) max = v;
			});
			return {
				cur: Number(history[history.length - 1][key]) || 0,
				max: max,
				avg: sum / history.length
			};
		}

		function renderRankList(rows, labelKey, subFn) {
			if (!rows.length)
				return el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Нет активных соединений.']);
			var maxVal = rows.reduce(function(m, r) { return Math.max(m, (r.rx || 0) + (r.tx || 0)); }, 1);
			return el('div', { class: 'sg-rank-list' }, rows.map(function(r, i) {
				var tot = (r.rx || 0) + (r.tx || 0);
				var ratio = Math.max(0.03, Math.min(1, tot / maxVal));
				var label = r[labelKey] || '—';
				return el('div', { class: 'sg-rank-row', title: label }, [
					el('div', { class: 'sg-rank-top' }, [
						el('span', { class: 'sg-mono sg-rank-label' }, [label]),
						el('span', { class: 'sg-rank-val' }, [subFn(r)])
					]),
					el('div', { class: 'sg-rank-track' }, [
						el('div', { class: 'sg-rank-fill', style: 'transform:scaleX(' + ratio.toFixed(3) + ');background:' + sgCharts.PALETTE[i % sgCharts.PALETTE.length] + ';' })
					])
				]);
			}));
		}

		function render() {
			var sys = lastSys?.system || {};
			var proc = lastSys?.process || {};
			var tr = lastSys?.traffic || ctx.getStatus()?.traffic || {};

			var rxSt = statsFor('rxBps');
			var txSt = statsFor('txBps');
			var cur = history[history.length - 1] || {};
			var cpuPct = Math.round(cur.cpuPct || 0);
			var ramPct = Math.round(cur.ramPct || 0);
			var tempC = sys.temp_c != null ? sys.temp_c.toFixed(1) : null;
			var mem = sys.mem || {};

			var toolbar = el('div', { class: 'sg-toolbar' }, [
				el('button', {
					type: 'button',
					class: 'sg-btn ' + (paused ? 'sg-btn-warn' : 'sg-btn-primary'),
					click: function() { paused = !paused; render(); }
				}, [sgIcons.svgIcon(paused ? 'play' : 'pause', 13), paused ? 'Возобновить сбор' : 'Live каждые 3с']),
				el('button', {
					type: 'button', class: 'sg-btn',
					disabled: loading,
					click: refresh
				}, [sgIcons.svgIcon('refresh', 14), 'Обновить']),
				el('button', {
					type: 'button', class: 'sg-btn sg-btn-ghost',
					click: function() { history = []; render(); }
				}, ['Сбросить графики']),
				el('span', { class: 'sg-muted sg-num', style: 'margin-left:auto;font-size:var(--sg-text-xs);' }, [
					'Окно: ' + history.length + ' из 60'
				])
			]);

			/* Unified 6-cell hairline ribbon (no 6 boxy cards) */
			var kpis = el('section', { class: 'sg-ribbon sg-ribbon-6', 'aria-label': 'Ключевые показатели' }, [
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Скачивание', el('span', { class: 'sg-pill sg-pill-info' }, ['RX'])]),
					el('div', { class: 'sg-kpi-val' }, [sgFmt.formatSpeed(rxSt.cur)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Пик ' + sgFmt.formatSpeed(rxSt.max) + ', сред. ' + sgFmt.formatSpeed(rxSt.avg)])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Отдача', el('span', { class: 'sg-pill' }, ['TX'])]),
					el('div', { class: 'sg-kpi-val' }, [sgFmt.formatSpeed(txSt.cur)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Пик ' + sgFmt.formatSpeed(txSt.max) + ', сред. ' + sgFmt.formatSpeed(txSt.avg)])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['CPU роутера', tempC ? el('span', { class: 'sg-pill ' + (Number(tempC) >= 75 ? 'sg-pill-bad' : 'sg-pill-ok') }, [tempC + ' °C']) : null].filter(Boolean)),
					el('div', { class: 'sg-kpi-val' }, [cpuPct + '%']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Load: ' + (sys.loadavg?.length ? sys.loadavg.map(function(x) { return Number(x).toFixed(2); }).join(' ') : '—')]),
					el('div', { class: 'sg-meter' }, [el('div', { class: 'sg-meter-fill', style: 'transform:scaleX(' + (cpuPct / 100).toFixed(3) + ');background:' + sgCharts.meterColor(cpuPct) + ';' })])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['RAM роутера', el('span', { class: 'sg-num' }, [ramPct + '%'])]),
					el('div', { class: 'sg-kpi-val' }, [mem.total_kib ? ((mem.used_kib / 1024).toFixed(0) + ' / ' + (mem.total_kib / 1024).toFixed(0) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Кэш: ' + (mem.cached_kib ? ((mem.cached_kib / 1024).toFixed(1) + ' МиБ') : '—')]),
					el('div', { class: 'sg-meter' }, [el('div', { class: 'sg-meter-fill', style: 'transform:scaleX(' + (ramPct / 100).toFixed(3) + ');background:' + sgCharts.meterColor(ramPct) + ';' })])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Ядро sing-box']),
					el('div', { class: 'sg-kpi-val' }, [proc.rss_kib ? ((proc.rss_kib / 1024).toFixed(1) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, [
						'Heap: ' + (tr.memory_bytes ? sgFmt.formatBytes(tr.memory_bytes) : '—') +
						(proc.threads ? (', ' + proc.threads + ' пот.') : '') +
						(proc.fds != null ? (', ' + proc.fds + ' FD') : '')
					])
				]),
				el('div', { class: 'sg-stat' }, [
					el('div', { class: 'sg-kpi-label' }, ['Соединения']),
					el('div', { class: 'sg-kpi-val' }, [String(tr.connections_count ?? 0)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, [
						'TCP ' + (tr.tcp_count ?? 0) + ' / UDP ' + (tr.udp_count ?? 0) +
						', аптайм ' + sgFmt.formatUptime(sys.uptime_sec)
					])
				])
			]);

			var speedCard = el('section', { class: 'sg-panel sg-section-gap' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Скорость трафика']),
					el('div', { class: 'sg-chart-legend' }, [
						el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-1);' }), 'Скачивание']),
						el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-2);' }), 'Отдача'])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'm-speed',
					label: 'График скорости трафика',
					samples: history,
					height: 185,
					minCeil: 1024,
					formatY: sgFmt.formatSpeed,
					series: [
						{ key: 'rxBps', label: 'Скачивание', color: 'var(--sg-series-1)' },
						{ key: 'txBps', label: 'Отдача', color: 'var(--sg-series-2)' }
					]
				})
			]);

			var memCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Память процесса sing-box']),
					el('div', { class: 'sg-chart-legend' }, [
						el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-1);' }), 'VmRSS']),
						el('span', { class: 'sg-legend-item' }, [el('span', { class: 'sg-legend-dot', style: 'background:var(--sg-series-2);' }), 'Go Heap'])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'm-mem',
					label: 'Память процесса sing-box',
					samples: history,
					height: 165,
					minCeil: 10,
					formatY: function(v) { return v.toFixed(1) + ' МиБ'; },
					series: [
						{ key: 'rssMb', label: 'VmRSS', color: 'var(--sg-series-1)' },
						{ key: 'heapMb', label: 'Go Heap', color: 'var(--sg-series-2)' }
					]
				})
			]);

			var sysCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, [sysChartMode === 'cpu' ? 'CPU (%) и соединения' : 'Температура CPU (°C)']),
					el('div', { style: 'display:flex;gap:4px;' }, [
						el('button', {
							type: 'button', class: 'sg-cat-pill' + (sysChartMode === 'cpu' ? ' active' : ''),
							click: function() { sysChartMode = 'cpu'; render(); }
						}, ['CPU / Конн.']),
						el('button', {
							type: 'button', class: 'sg-cat-pill' + (sysChartMode === 'temp' ? ' active' : ''),
							click: function() { sysChartMode = 'temp'; render(); }
						}, ['Темп. °C'])
					])
				]),
				sysChartMode === 'cpu'
					? sgCharts.renderAreaChart({
						id: 'm-cpu',
						label: 'CPU и соединения',
						samples: history,
						height: 165,
						minCeil: 10,
						formatY: function(v) { return String(Math.round(v)); },
						series: [
							{ key: 'cpuPct', label: 'CPU %', color: 'var(--sg-series-1)' },
							{ key: 'conns', label: 'Соединения', color: 'var(--sg-series-2)' }
						]
					})
					: sgCharts.renderAreaChart({
						id: 'm-temp',
						label: 'Температура CPU',
						samples: history,
						height: 165,
						minCeil: 70,
						formatY: function(v) { return v.toFixed(1) + ' °C'; },
						series: [
							{ key: 'tempC', label: 'Температура', color: 'var(--sg-danger)' }
						]
					})
			]);

			var byOut = tr.by_outbound || [];
			var outCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Распределение по outbound'])]),
				sgCharts.renderDonutChart(byOut, sgFmt.formatBytes((tr.download_total || 0) + (tr.upload_total || 0)), 'Всего за сессию')
			]);

			var tcpCnt = tr.tcp_count || 0;
			var udpCnt = tr.udp_count || 0;
			var totProto = tcpCnt + udpCnt;
			var tcpPct = totProto > 0 ? Math.round((tcpCnt / totProto) * 100) : 50;
			var cliCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Топ LAN-клиентов']),
					el('span', { class: 'sg-muted sg-num', style: 'font-size:var(--sg-text-xs);' }, ['TCP ' + tcpCnt + ' / UDP ' + udpCnt])
				]),
				el('div', { class: 'sg-proto-bar', title: 'TCP ' + tcpPct + '% / UDP ' + (100 - tcpPct) + '%' }, [
					el('div', { class: 'sg-proto-seg-tcp', style: 'width:' + tcpPct + '%;' }),
					el('div', { class: 'sg-proto-seg-udp', style: 'width:' + (100 - tcpPct) + '%;' })
				]),
				renderRankList(tr.by_client || [], 'ip', function(r) {
					return sgFmt.formatBytes(r.rx) + ' / ' + sgFmt.formatBytes(r.tx) + ' (' + r.conns + ')';
				})
			]);

			var rulesCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Топ правил маршрутизации'])]),
				renderRankList(tr.by_rule || [], 'rule', function(r) {
					return sgFmt.formatBytes((r.rx || 0) + (r.tx || 0)) + ' (' + r.conns + ' соед.)';
				})
			]);

			wrap.replaceChildren(
				toolbar,
				kpis,
				speedCard,
				el('div', { class: 'sg-grid-2' }, [memCard, sysCard]),
				el('div', { class: 'sg-grid-2' }, [outCard, cliCard]),
				rulesCard
			);
		}

		render();

		return {
			element: wrap,
			refresh: refresh,
			pushFromStatus: pushFromStatus,
			isPaused: function() { return paused; }
		};
	}
});
