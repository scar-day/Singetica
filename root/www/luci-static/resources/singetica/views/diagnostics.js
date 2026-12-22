'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

return baseclass.extend({
	create: function(ctx) {
		var pingTarget = '1.1.1.1';
		var pingCount = 3;
		var pingTimeout = 2;
		var pingBusy = false;
		var pingResult = null;

		var benchGroup = '';
		var benchUrl = 'https://cp.cloudflare.com/generate_204';
		var benchBusy = false;
		var benchRun = null;
		var benchResults = [];

		var logsLines = [];
		var logsLevel = 'ALL';
		var logsSearch = '';
		var logsCount = 80;
		var logsBusy = false;

		var wrap = el('div');

		async function doPing(targetOverride) {
			if (targetOverride) pingTarget = targetOverride;
			var t = pingTarget.trim();
			if (!t || pingBusy) return;
			pingBusy = true;
			render();
			try {
				pingResult = sgRpc.checked(await sgRpc.calls.ping(t, pingCount, pingTimeout));
			}
			catch (err) {
				pingResult = { ok: false, target: t, error: err.message };
			}
			finally {
				pingBusy = false;
				render();
			}
		}

		async function runGroupBench() {
			var status = ctx.getStatus();
			var groups = status?.groups || [];
			var g = groups.find(function(x) { return x.name === benchGroup; }) || groups[0];
			if (!g || benchBusy) return;
			benchGroup = g.name;
			benchBusy = true;
			benchResults = [];
			var run = { cancelled: false, total: g.all.length, done: 0 };
			benchRun = run;
			render();
			try {
				for (var i = 0; i < g.all.length; i++) {
					if (run.cancelled) break;
					var nodeName = g.all[i];
					try {
						var res = sgRpc.checked(await sgRpc.calls.delay(nodeName, benchUrl, 4000));
						benchResults.push({ node: nodeName, delay: Number(res.delay) || 0 });
					}
					catch (e) {
						benchResults.push({ node: nodeName, delay: 0 });
					}
					run.done++;
					render();
				}
			}
			finally {
				benchBusy = false;
				benchRun = null;
				render();
			}
		}

		async function loadLogs() {
			if (logsBusy) return;
			logsBusy = true;
			render();
			try {
				var res = sgRpc.checked(await sgRpc.calls.logs(logsCount));
				logsLines = res.lines || [];
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				logsBusy = false;
				render();
			}
		}

		function render() {
			var status = ctx.getStatus();
			var groups = status?.groups || [];
			if (!benchGroup && groups.length) benchGroup = groups[0].name;
			var lanHosts = (ctx.getCachedHosts() || []).slice(0, 6);

			var tInput = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono',
				'data-sg-focus': 'diag-ping-target',
				'aria-label': 'Адрес для ICMP Ping',
				placeholder: '1.1.1.1 или youtube.com',
				value: pingTarget,
				input: function(ev) { pingTarget = ev.target.value; }
			});
			tInput.addEventListener('keydown', function(ev) { if (ev.key === 'Enter') doPing(); });

			var cSel = el('select', { class: 'sg-select', 'aria-label': 'Количество пакетов' }, [1, 3, 5].map(function(n) {
				return el('option', { value: n, selected: pingCount === n }, [n + ' пак.']);
			}));
			cSel.addEventListener('change', function() { pingCount = Number(cSel.value); });

			var wSel = el('select', { class: 'sg-select', 'aria-label': 'Таймаут пинга' }, [1, 2, 3, 5].map(function(n) {
				return el('option', { value: n, selected: pingTimeout === n }, ['Таймаут ' + n + ' с']);
			}));
			wSel.addEventListener('change', function() { pingTimeout = Number(wSel.value); });

			var presets = ['1.1.1.1', '8.8.8.8', 'github.com', 'youtube.com'].map(function(p) {
				return el('button', { type: 'button', class: 'sg-cat-pill', click: function() { doPing(p); } }, [p]);
			}).concat(lanHosts.map(function(h) {
				return el('button', {
					type: 'button', class: 'sg-cat-pill',
					click: function() { doPing(h.ip); }
				}, [h.hostname ? (h.hostname + ' (' + h.ip + ')') : h.ip]);
			}));

			var pingResultNode = null;
			if (pingResult) {
				if (pingResult.error) {
					pingResultNode = el('div', { class: 'sg-callout sg-callout-bad', style: 'margin-top:var(--sg-sp-sm);margin-bottom:0;' }, [pingResult.error]);
				}
				else {
					pingResultNode = el('div', { style: 'margin-top:var(--sg-sp-sm);' }, [
						el('div', { class: 'sg-inline-meta', style: 'margin-bottom:var(--sg-sp-xs);gap:6px;' }, [
							el('span', { class: 'sg-pill ' + (pingResult.ok ? 'sg-pill-ok' : 'sg-pill-bad') }, [
								pingResult.ok ? 'Доступен' : 'Недоступен'
							]),
							pingResult.ip ? el('span', { class: 'sg-pill sg-mono' }, ['IP: ' + pingResult.ip]) : null,
							el('span', { class: 'sg-pill sg-num' }, ['Потери: ' + pingResult.loss_pct + '% (' + pingResult.received + '/' + pingResult.transmitted + ')']),
							pingResult.avg_ms != null ? el('span', { class: 'sg-pill sg-num ' + sgFmt.latencyClass(pingResult.avg_ms) }, [
								'min/avg/max: ' + Number(pingResult.min_ms).toFixed(1) + ' / ' + Number(pingResult.avg_ms).toFixed(1) + ' / ' + Number(pingResult.max_ms).toFixed(1) + ' мс'
							]) : null
						].filter(Boolean)),
						pingResult.replies?.length ? el('div', { class: 'sg-chip-row' }, pingResult.replies.map(function(r) {
							return el('span', { class: 'sg-tag sg-num' }, ['seq=' + r.seq + ' ttl=' + r.ttl + ' ' + Number(r.time_ms).toFixed(1) + ' мс']);
						})) : null,
						pingResult.raw ? el('pre', { class: 'sg-logs', style: 'max-height:140px;' }, [pingResult.raw]) : null
					].filter(Boolean));
				}
			}

			var pingCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['ICMP Ping с роутера'])]),
				el('div', { class: 'sg-toolbar', style: 'flex-wrap:nowrap;' }, [
					tInput,
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						disabled: pingBusy,
						click: function() { doPing(); }
					}, [sgIcons.svgIcon('ping', 14), pingBusy ? 'Пингую…' : 'Пинговать'])
				]),
				el('div', { class: 'sg-toolbar' }, [cSel, wSel]),
				el('div', { class: 'sg-chip-row' }, presets),
				pingResultNode
			].filter(Boolean));

			var gSel = el('select', { class: 'sg-select', 'aria-label': 'Группа для замера' }, groups.map(function(g) {
				return el('option', { value: g.name, selected: g.name === benchGroup }, [sgFmt.displayName(g.name)]);
			}));
			gSel.addEventListener('change', function() { benchGroup = gSel.value; });

			var uSel = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono', value: benchUrl,
				'aria-label': 'URL для HTTP-замера',
				input: function(ev) { benchUrl = ev.target.value; }
			});

			var sortedBench = benchResults.slice().sort(function(a, b) {
				return (a.delay || Infinity) - (b.delay || Infinity);
			});
			var maxDelay = sortedBench.reduce(function(m, x) { return x.delay > m ? x.delay : m; }, 100);

			var benchCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Бенчмарк прокси-группы']),
					benchRun ? el('span', { class: 'sg-muted sg-num', style: 'font-size:var(--sg-text-xs);' }, [benchRun.done + ' / ' + benchRun.total]) : null
				].filter(Boolean)),
				el('div', { class: 'sg-toolbar', style: 'flex-wrap:nowrap;' }, [
					uSel
				]),
				el('div', { class: 'sg-toolbar' }, [
					gSel,
					el('button', {
						type: 'button', class: 'sg-btn',
						disabled: benchBusy || !groups.length,
						click: runGroupBench
					}, [sgIcons.svgIcon('zap', 14), benchBusy ? 'Замер…' : 'Замерить группу']),
					benchRun ? el('button', {
						type: 'button', class: 'sg-btn sg-btn-danger',
						click: function() { if (benchRun) benchRun.cancelled = true; }
					}, ['Отменить']) : null
				].filter(Boolean)),
				sortedBench.length ? el('div', {}, sortedBench.map(function(item) {
					var ratio = item.delay > 0 ? Math.max(0.05, Math.min(1, item.delay / maxDelay)) : 1;
					var barColor = item.delay === 0 ? 'var(--sg-danger)' : (item.delay < 150 ? 'var(--sg-ok)' : (item.delay < 400 ? 'var(--sg-warn)' : 'var(--sg-danger)'));
					return el('div', { class: 'sg-bar-row' }, [
						el('div', { style: 'overflow-wrap:break-word;font-weight:500;font-size:var(--sg-text-sm);' }, [sgFmt.displayName(item.node)]),
						el('div', { class: 'sg-bar-track' }, [
							el('div', { class: 'sg-bar-fill', style: 'transform:scaleX(' + ratio.toFixed(3) + ');background:' + barColor + ';' })
						]),
						el('div', { class: 'sg-num', style: 'text-align:right;font-weight:600;font-size:var(--sg-text-xs);' }, [
							item.delay > 0 ? (item.delay + ' мс') : 'Таймаут'
						]),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: async function() {
								try {
									sgRpc.checked(await sgRpc.calls.select(benchGroup, item.node));
									sgDom.notice('Выбран узел: ' + sgFmt.displayName(item.node));
									ctx.refreshStatus();
								}
								catch (err) { sgDom.notice(err.message, 'error'); }
							}
						}, ['Выбрать'])
					]);
				})) : el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Выберите группу и нажмите «Замерить группу», чтобы сравнить задержку узлов.'])
			]);

			var lvlSel = el('select', { class: 'sg-select', 'aria-label': 'Уровень логов' }, ['ALL', 'ERROR', 'WARN', 'INFO'].map(function(l) {
				return el('option', { value: l, selected: logsLevel === l }, [l === 'ALL' ? 'Все уровни' : l]);
			}));
			lvlSel.addEventListener('change', function() { logsLevel = lvlSel.value; render(); });

			var lsInput = el('input', {
				type: 'search', class: 'sg-input sg-grow', placeholder: 'Поиск по журналу…',
				'data-sg-focus': 'diag-logs-search',
				'aria-label': 'Поиск по журналу',
				value: logsSearch,
				input: function(ev) { logsSearch = ev.target.value; render(); }
			});

			var filteredLogs = logsLines.map(function(line) {
				return line.replace(/\x1b\[[0-9;]*m/g, '');
			}).filter(function(line) {
				if (logsLevel !== 'ALL' && line.indexOf(logsLevel) < 0) return false;
				if (logsSearch.trim() && line.toLowerCase().indexOf(logsSearch.trim().toLowerCase()) < 0) return false;
				return true;
			});

			var logsCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Журнал sing-box (logread)']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						disabled: logsBusy,
						click: loadLogs
					}, [sgIcons.svgIcon('refresh', 13), logsBusy ? 'Чтение…' : 'Обновить логи'])
				]),
				el('div', { class: 'sg-toolbar' }, [lvlSel, lsInput]),
				el('div', { class: 'sg-logs' }, [
					filteredLogs.length ? filteredLogs.join('\n') : 'Нет записей (нажмите «Обновить логи»).'
				])
			]);

			sgDom.replacePreservingFocus(wrap, [
				el('div', { class: 'sg-grid-2' }, [pingCard, benchCard]),
				logsCard
			]);
		}

		render();

		return {
			element: wrap,
			activate: function() {
				if (!ctx.getCachedHosts().length) ctx.refreshHosts().then(render).catch(function() {});
				if (!logsLines.length) loadLogs();
				else render();
			},
			loadLogs: loadLogs,
			pingFromOutside: function(target) {
				doPing(target);
			}
		};
	}
});
