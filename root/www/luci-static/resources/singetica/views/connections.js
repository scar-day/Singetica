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
		var data = null;
		var hostMap = new Map();
		var query = '';
		var sortBy = 'traffic';
		var paused = false;
		var loading = false;
		var wrap = el('div');

		function rebuildHostMap() {
			hostMap.clear();
			(ctx.getCachedHosts() || []).forEach(function(h) {
				if (h.ip && h.hostname) hostMap.set(h.ip, h.hostname);
			});
		}

		async function refresh() {
			if (loading) return;
			loading = true;
			try {
				if (!ctx.getCachedHosts().length) await ctx.refreshHosts();
				rebuildHostMap();
				data = sgRpc.checked(await sgRpc.calls.connections());
			}
			catch (err) {
				data = { error: err.message };
			}
			finally {
				loading = false;
				render();
			}
		}

		function render() {
			rebuildHostMap();
			var searchIn = el('input', {
				type: 'search', class: 'sg-input sg-grow',
				'data-sg-focus': 'conn-search',
				'aria-label': 'Фильтр соединений',
				placeholder: 'Фильтр: хост, IP клиента, правило, прокси…',
				value: query,
				input: function(ev) { query = ev.target.value; renderRowsOnly(); }
			});
			var sortSel = el('select', { class: 'sg-select', 'aria-label': 'Сортировка соединений' }, [
				el('option', { value: 'traffic', selected: sortBy === 'traffic' }, ['По трафику']),
				el('option', { value: 'newest', selected: sortBy === 'newest' }, ['Сначала новые']),
				el('option', { value: 'host', selected: sortBy === 'host' }, ['По IP назначения'])
			]);
			sortSel.addEventListener('change', function() { sortBy = sortSel.value; renderRowsOnly(); });

			var pauseBtn = el('button', {
				type: 'button', class: 'sg-btn' + (paused ? ' sg-btn-warn' : ''),
				click: function() { paused = !paused; render(); }
			}, [sgIcons.svgIcon(paused ? 'play' : 'pause', 13), paused ? 'Возобновить' : 'Пауза']);

			var refreshBtn = el('button', {
				type: 'button', class: 'sg-btn',
				click: function() { refresh(); }
			}, [sgIcons.svgIcon('refresh', 14), 'Обновить']);

			var closeAllBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-danger',
				click: async function() {
					try {
						sgRpc.checked(await sgRpc.calls.closeConnection('all'));
						sgDom.notice('Все активные соединения закрыты.');
						refresh();
					}
					catch (err) { sgDom.notice(err.message, 'error'); }
				}
			}, [sgIcons.svgIcon('trash', 13), 'Закрыть все']);

			var summaryItems = [];
			if (data && !data.error) {
				summaryItems.push(el('span', {}, ['Активных: ' + data.total_count + (data.total_count > 150 ? ' (показаны топ-150)' : '')]));
				summaryItems.push(el('span', {}, ['Загрузка ' + sgFmt.formatBytes(data.download_total)]));
				summaryItems.push(el('span', {}, ['Отдача ' + sgFmt.formatBytes(data.upload_total)]));
			}
			else {
				summaryItems.push(el('span', {}, [data?.error || 'Нажмите «Обновить» или запустите службу.']));
			}
			var summaryBar = el('div', { class: 'sg-summary-strip' }, summaryItems);

			var tbody = el('tbody');
			var table = el('div', { class: 'sg-table-wrap' }, [
				el('table', { class: 'sg-table' }, [
					el('thead', {}, [
						el('tr', {}, [
							el('th', {}, ['Клиент']),
							el('th', {}, ['Назначение']),
							el('th', {}, ['Сеть']),
							el('th', {}, ['Цепочка / прокси']),
							el('th', {}, ['Правило']),
							el('th', {}, ['Трафик']),
							el('th', {}, ['Действия'])
						])
					]),
					tbody
				])
			]);

			function renderRowsOnly() {
				var conns = (data && data.connections) ? data.connections.slice() : [];
				var q = query.trim().toLowerCase();
				if (q) {
					conns = conns.filter(function(c) {
						var md = c.metadata || {};
						var cname = hostMap.get(md.sourceIP) || '';
						return (cname + ' ' + (md.sourceIP || '') + ' ' + (md.host || '') + ' ' + (md.destinationIP || '') + ' ' +
							(c.chains || []).join(' ') + ' ' + (c.rule || '')).toLowerCase().indexOf(q) >= 0;
					});
				}
				if (sortBy === 'newest')
					conns.sort(function(a, b) { return String(b.start || '').localeCompare(String(a.start || '')); });
				else if (sortBy === 'host')
					conns.sort(function(a, b) {
						var ha = a.metadata?.destinationIP || a.metadata?.host || '';
						var hb = b.metadata?.destinationIP || b.metadata?.host || '';
						return ha.localeCompare(hb);
					});
				else
					conns.sort(function(a, b) { return ((b.download || 0) + (b.upload || 0)) - ((a.download || 0) + (a.upload || 0)); });

				if (!conns.length) {
					tbody.replaceChildren(el('tr', {}, [
						el('td', { colspan: 7, class: 'sg-muted', style: 'text-align:center;padding:var(--sg-sp-lg);' }, [
							q ? 'Совпадений не найдено.' : 'Нет активных соединений.'
						])
					]));
					return;
				}

				tbody.replaceChildren.apply(tbody, conns.map(function(c) {
					var md = c.metadata || {};
					var srcIp = md.sourceIP || '—';
					var srcName = hostMap.get(srcIp);
					var destHost = md.host || '';
					var destIp = md.destinationIP || '';
					var srcTitle = (srcName ? srcName + ', ' : '') + srcIp + (md.sourcePort ? ':' + md.sourcePort : '');
					var destTitle = (destHost ? destHost + (destIp ? ' (' + destIp + ')' : '') : (destIp || '—')) + (md.destinationPort ? ':' + md.destinationPort : '');
					var chains = (c.chains || []).slice().reverse().map(sgFmt.displayName).join(' / ');
					return el('tr', {}, [
						el('td', { title: srcTitle }, [
							el('span', { class: 'sg-mono' }, [srcIp]),
							srcName ? el('div', { class: 'sg-muted', style: 'font-size:11px;' }, [srcName]) : null
						].filter(Boolean)),
						el('td', { title: destTitle, style: 'max-width:280px;overflow-wrap:anywhere;' }, [
							el('span', { class: 'sg-mono' }, [destHost || destIp || '—']),
							destHost && destIp ? el('div', { class: 'sg-muted sg-mono', style: 'font-size:11px;' }, [destIp]) : null
						].filter(Boolean)),
						el('td', {}, [
							el('span', { class: 'sg-tag' }, [(md.network || '').toUpperCase()]),
							md.type ? el('div', { class: 'sg-muted', style: 'font-size:11px;margin-top:2px;' }, [md.type]) : null
						].filter(Boolean)),
						el('td', {}, [el('span', { class: 'sg-pill sg-pill-info', title: chains || '—', style: 'display:inline-block;max-width:260px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;' }, [chains || '—'])]),
						el('td', { style: 'max-width:240px;overflow-wrap:anywhere;' }, [
							el('span', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, [c.rule || 'final'])
						]),
						el('td', { class: 'sg-num sg-mono', style: 'white-space:nowrap;font-size:var(--sg-text-xs);' }, [
							sgFmt.formatBytes(c.download) + ' / ' + sgFmt.formatBytes(c.upload)
						]),
						el('td', {}, [
							el('div', { class: 'sg-row-actions' }, [
								el('button', {
									type: 'button', class: 'sg-btn sg-btn-sm', title: 'Создать правило для этого хоста',
									click: function() {
										var prefill = { action: 'route' };
										if (destHost) prefill.domain_suffix = [destHost];
										else if (destIp) prefill.ip_cidr = [sgFmt.normalizeCidr(destIp)];
										if (srcIp && srcIp !== '—') prefill.source_ip_cidr = [sgFmt.normalizeCidr(srcIp)];
										ctx.onAddHostRule(prefill);
									}
								}, [sgIcons.svgIcon('plus', 12), 'Правило']),
								el('button', {
									type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger sg-btn-icon',
									title: 'Закрыть соединение', 'aria-label': 'Закрыть соединение',
									click: async function() {
										try {
											sgRpc.checked(await sgRpc.calls.closeConnection(c.id));
											refresh();
										}
										catch (err) { sgDom.notice(err.message, 'error'); }
									}
								}, [sgIcons.svgIcon('close', 13)])
							])
						])
					]);
				}));
			}

			var panel = el('section', { class: 'sg-panel' }, [summaryBar, table]);
			sgDom.replacePreservingFocus(wrap, [
				el('div', { class: 'sg-toolbar' }, [searchIn, sortSel, pauseBtn, refreshBtn, closeAllBtn]),
				panel
			]);
			renderRowsOnly();
		}

		render();

		return {
			element: wrap,
			refresh: refresh,
			isPaused: function() { return paused; }
		};
	}
});
