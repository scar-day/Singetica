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

		function renderRankCard(title, rows, labelKey, subFn) {
			var maxVal = rows.reduce(function(m, r) { return Math.max(m, (r.rx || 0) + (r.tx || 0)); }, 1);
			return el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [el('span', {}, [title])]),
				rows.length ? el('div', { class: 'sg-rank-list' }, rows.map(function(r, i) {
					var tot = (r.rx || 0) + (r.tx || 0);
					var pct = Math.max(4, Math.round((tot / maxVal) * 100));
					var label = r[labelKey] || '—';
					return el('div', { class: 'sg-rank-row', title: label }, [
						el('div', { class: 'sg-rank-top' }, [
							el('span', { class: 'sg-mono', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:58%;' }, [label]),
							el('span', { class: 'sg-num sg-muted', style: 'white-space:nowrap;' }, [subFn(r)])
						]),
						el('div', { class: 'sg-rank-track' }, [
							el('div', { class: 'sg-rank-fill', style: 'width:' + pct + '%;background:' + sgCharts.PALETTE[i % sgCharts.PALETTE.length] + ';' })
						])
					]);
				})) : el('p', { class: 'sg-muted', style: 'margin:0;' }, ['Нет активных соединений'])
			]);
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
				}, [paused ? 'Возобновить сбор' : 'Live · каждые 3с']),
				el('button', {
					type: 'button', class: 'sg-btn',
					disabled: loading,
					click: refresh
				}, [sgIcons.svgIcon('refresh', 14), 'Обновить сейчас']),
				el('button', {
					type: 'button', class: 'sg-btn',
					click: function() { history = []; render(); }
				}, ['Сбросить графики']),
				el('span', { class: 'sg-muted sg-num', style: 'margin-left:auto;font-size:0.8rem;' }, [
					'Окно: ' + history.length + ' / 60 точек'
				])
			]);

			var kpis = el('div', { class: 'sg-kpi-grid-6' }, [
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Скачивание ↓', el('span', { class: 'sg-pill sg-pill-ok' }, ['RX'])]),
					el('div', { class: 'sg-kpi-val sg-num' }, [sgFmt.formatSpeed(rxSt.cur)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Пик: ' + sgFmt.formatSpeed(rxSt.max) + ' · Ср: ' + sgFmt.formatSpeed(rxSt.avg)])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Отдача ↑', el('span', { class: 'sg-pill sg-pill-info' }, ['TX'])]),
					el('div', { class: 'sg-kpi-val sg-num' }, [sgFmt.formatSpeed(txSt.cur)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Пик: ' + sgFmt.formatSpeed(txSt.max) + ' · Ср: ' + sgFmt.formatSpeed(txSt.avg)])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['CPU роутера', tempC ? el('span', { class: 'sg-pill ' + (Number(tempC) >= 75 ? 'sg-pill-bad' : 'sg-pill-ok') }, [tempC + ' °C']) : null].filter(Boolean)),
					el('div', { class: 'sg-kpi-val sg-num' }, [cpuPct + '%']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Load: ' + (sys.loadavg?.length ? sys.loadavg.map(function(x) { return Number(x).toFixed(2); }).join(' ') : '—')]),
					el('div', { class: 'sg-meter' }, [el('div', { class: 'sg-meter-fill', style: 'width:' + cpuPct + '%;background:' + sgCharts.meterColor(cpuPct) + ';' })])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['RAM роутера', el('span', { class: 'sg-num' }, [ramPct + '%'])]),
					el('div', { class: 'sg-kpi-val sg-num' }, [mem.total_kib ? ((mem.used_kib / 1024).toFixed(0) + ' / ' + (mem.total_kib / 1024).toFixed(0) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, ['Кэш: ' + (mem.cached_kib ? ((mem.cached_kib / 1024).toFixed(1) + ' МиБ') : '—')]),
					el('div', { class: 'sg-meter' }, [el('div', { class: 'sg-meter-fill', style: 'width:' + ramPct + '%;background:' + sgCharts.meterColor(ramPct) + ';' })])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Ядро sing-box']),
					el('div', { class: 'sg-kpi-val sg-num' }, [proc.rss_kib ? ((proc.rss_kib / 1024).toFixed(1) + ' МиБ') : '—']),
					el('div', { class: 'sg-kpi-sub sg-num' }, [
						'Heap: ' + (tr.memory_bytes ? sgFmt.formatBytes(tr.memory_bytes) : '—') +
						(proc.threads ? (' · ' + proc.threads + ' потоков') : '') +
						(proc.fds != null ? (' · ' + proc.fds + ' FD') : '')
					])
				]),
				el('div', { class: 'sg-card' }, [
					el('div', { class: 'sg-kpi-label' }, ['Соединения и система']),
					el('div', { class: 'sg-kpi-val sg-num' }, [String(tr.connections_count ?? 0)]),
					el('div', { class: 'sg-kpi-sub sg-num' }, [
						'TCP: ' + (tr.tcp_count ?? 0) + ' / UDP: ' + (tr.udp_count ?? 0) +
						' · Роутер: ' + sgFmt.formatUptime(sys.uptime_sec)
					])
				])
			]);

			var speedCard = el('div', { class: 'sg-card', style: 'margin-bottom:14px;' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Скорость трафика (Live)']),
					el('div', { class: 'sg-chart-legend' }, [
						el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#10b981;' }), 'Скачивание']),
						el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#6366f1;' }), 'Отдача'])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'm-speed',
					samples: history,
					height: 185,
					minCeil: 1024,
					formatY: sgFmt.formatSpeed,
					series: [
						{ key: 'rxBps', label: '↓ Скачивание', color: '#10b981' },
						{ key: 'txBps', label: '↑ Отдача', color: '#6366f1' }
					]
				})
			]);

			var memCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Память процесса sing-box']),
					el('div', { class: 'sg-chart-legend' }, [
						el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#f59e0b;' }), 'VmRSS']),
						el('span', {}, [el('span', { class: 'sg-legend-dot', style: 'background:#06b6d4;' }), 'Go Heap'])
					])
				]),
				sgCharts.renderAreaChart({
					id: 'm-mem',
					samples: history,
					height: 165,
					minCeil: 10,
					formatY: function(v) { return v.toFixed(1) + ' МиБ'; },
					series: [
						{ key: 'rssMb', label: 'VmRSS', color: '#f59e0b' },
						{ key: 'heapMb', label: 'Go Heap', color: '#06b6d4' }
					]
				})
			]);

			var sysCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, [sysChartMode === 'cpu' ? 'CPU (%) и Соединения' : 'Температура CPU (°C)']),
					el('div', { style: 'display:flex;gap:4px;' }, [
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm' + (sysChartMode === 'cpu' ? ' sg-btn-primary' : ''),
							click: function() { sysChartMode = 'cpu'; render(); }
						}, ['CPU / Конн.']),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm' + (sysChartMode === 'temp' ? ' sg-btn-primary' : ''),
							click: function() { sysChartMode = 'temp'; render(); }
						}, ['Темп. °C'])
					])
				]),
				sysChartMode === 'cpu'
					? sgCharts.renderAreaChart({
						id: 'm-cpu',
						samples: history,
						height: 165,
						minCeil: 10,
						formatY: function(v) { return String(Math.round(v)); },
						series: [
							{ key: 'cpuPct', label: 'CPU %', color: '#ec4899' },
							{ key: 'conns', label: 'Соединения', color: '#8b5cf6' }
						]
					})
					: sgCharts.renderAreaChart({
						id: 'm-temp',
						samples: history,
						height: 165,
						minCeil: 70,
						formatY: function(v) { return v.toFixed(1) + ' °C'; },
						series: [
							{ key: 'tempC', label: 'Температура', color: '#ef4444' }
						]
					})
			]);

			var byOut = tr.by_outbound || [];
			var outCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [el('span', {}, ['Распределение трафика по Outbound'])]),
				sgCharts.renderDonutChart(byOut, sgFmt.formatBytes((tr.download_total || 0) + (tr.upload_total || 0)), 'Сессия')
			]);

			var tcpCnt = tr.tcp_count || 0;
			var udpCnt = tr.udp_count || 0;
			var totProto = tcpCnt + udpCnt;
			var tcpPct = totProto > 0 ? Math.round((tcpCnt / totProto) * 100) : 50;
			var cliCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['Топ LAN-клиентов (по IP)']),
					el('span', { class: 'sg-muted sg-num', style: 'font-size:0.78rem;' }, ['TCP ' + tcpCnt + ' / UDP ' + udpCnt])
				]),
				el('div', { class: 'sg-proto-bar', title: 'TCP ' + tcpPct + '% / UDP ' + (100 - tcpPct) + '%' }, [
					el('div', { style: 'width:' + tcpPct + '%;background:#10b981;' }),
					el('div', { style: 'width:' + (100 - tcpPct) + '%;background:#6366f1;' })
				]),
				renderRankCard('', tr.by_client || [], 'ip', function(r) {
					return '↓ ' + sgFmt.formatBytes(r.rx) + ' ↑ ' + sgFmt.formatBytes(r.tx) + ' (' + r.conns + ')';
				}).lastChild
			]);

			var rulesCard = renderRankCard('Топ правил маршрутизации (активные соединения)', tr.by_rule || [], 'rule', function(r) {
				return sgFmt.formatBytes((r.rx || 0) + (r.tx || 0)) + ' · ' + r.conns + ' соед.';
			});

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
