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
		var selectedGroupName = '';
		var proxySearch = '';
		var proxySort = 'profile';
		var hideTimeouts = false;
		var listMode = false;
		var testUrlPreset = 'https://cp.cloudflare.com/generate_204';
		var customTestUrl = '';
		var testTimeout = 4000;
		var localDelays = new Map();
		var delayRun = null;
		var selectBusy = false;
		var collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
		var wrap = el('div');

		function getTestUrl() {
			return testUrlPreset === 'custom'
				? (customTestUrl.trim() || 'https://cp.cloudflare.com/generate_204')
				: testUrlPreset;
		}

		function nodeDelay(name) {
			if (localDelays.has(name)) return localDelays.get(name);
			var d = ctx.getStatus().delays?.[name];
			return typeof d === 'number' && d > 0 ? d : undefined;
		}

		async function measureNodes(groupName, names) {
			if (delayRun || !names.length) return;
			var run = { group: groupName, total: names.length, done: 0, cancelled: false, node: '' };
			delayRun = run;
			render();
			try {
				var url = getTestUrl();
				for (var i = 0; i < names.length; i++) {
					if (run.cancelled) break;
					var n = names[i];
					run.node = n;
					render();
					try {
						var res = sgRpc.checked(await sgRpc.calls.delay(n, url, testTimeout));
						localDelays.set(n, Number(res.delay) > 0 ? Number(res.delay) : 0);
					}
					catch (e) {
						localDelays.set(n, 0);
					}
					run.done++;
				}
			}
			finally {
				delayRun = null;
				render();
			}
		}

		function render() {
			var status = ctx.getStatus();
			var groups = status.groups || [];
			if (!groups.length) {
				wrap.replaceChildren(el('div', { class: 'sg-card sg-muted' }, [
					status.running ? (status.api_error || 'В профиле нет групп выбора.') : 'Запустите службу sing-box для выбора и замера серверов.'
				]));
				return;
			}
			var activeGroup = groups.find(function(g) { return g.name === selectedGroupName; }) || groups[0];
			selectedGroupName = activeGroup.name;

			var urlSel = el('select', { class: 'sg-select' }, [
				['https://cp.cloudflare.com/generate_204', 'Cloudflare 204'],
				['https://www.gstatic.com/generate_204', 'Google gstatic'],
				['https://github.com', 'GitHub'],
				['custom', 'Свой URL...']
			].map(function(o) {
				return el('option', { value: o[0], selected: testUrlPreset === o[0] }, [o[1]]);
			}));
			urlSel.addEventListener('change', function() { testUrlPreset = urlSel.value; render(); });

			var customUrlIn = el('input', {
				type: 'text', class: 'sg-input sg-mono',
				'data-sg-focus': 'px-custom-url',
				placeholder: 'https://...', value: customTestUrl, hidden: testUrlPreset !== 'custom',
				input: function(ev) { customTestUrl = ev.target.value; }
			});

			var timeoutSel = el('select', { class: 'sg-select' }, [2000, 4000, 6000].map(function(ms) {
				return el('option', { value: ms, selected: testTimeout === ms }, [(ms / 1000) + 'с']);
			}));
			timeoutSel.addEventListener('change', function() { testTimeout = Number(timeoutSel.value); });

			var searchIn = el('input', {
				type: 'search', class: 'sg-input sg-grow', placeholder: 'Поиск узла...',
				'data-sg-focus': 'px-search',
				value: proxySearch,
				input: function(ev) { proxySearch = ev.target.value; render(); }
			});

			var sortSel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'profile', selected: proxySort === 'profile' }, ['Порядок профиля']),
				el('option', { value: 'delay', selected: proxySort === 'delay' }, ['По задержке']),
				el('option', { value: 'name', selected: proxySort === 'name' }, ['По имени'])
			]);
			sortSel.addEventListener('change', function() { proxySort = sortSel.value; render(); });

			var hideBtn = el('button', {
				type: 'button', class: 'sg-btn' + (hideTimeouts ? ' sg-btn-warn' : ''),
				click: function() { hideTimeouts = !hideTimeouts; render(); }
			}, [hideTimeouts ? 'Показать все' : 'Скрыть таймауты']);

			var viewBtn = el('button', {
				type: 'button', class: 'sg-btn',
				click: function() { listMode = !listMode; render(); }
			}, [listMode ? 'Сетка' : 'Список']);

			var addProxyBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-primary',
				click: function() { ctx.openAddProxyModal(activeGroup.name); }
			}, [sgIcons.svgIcon('plus', 14), 'Добавить прокси']);

			var pingGroupBtn = el('button', {
				type: 'button', class: 'sg-btn',
				disabled: !!delayRun || !activeGroup.all.length,
				click: function() { measureNodes(activeGroup.name, activeGroup.all); }
			}, [sgIcons.svgIcon('ping', 14), delayRun ? ('Замер ' + delayRun.done + '/' + delayRun.total) : 'Пинг группы']);

			var cancelBtn = delayRun ? el('button', {
				type: 'button', class: 'sg-btn sg-btn-danger',
				click: function() { if (delayRun) delayRun.cancelled = true; }
			}, ['Отменить']) : null;

			var groupsCard = el('div', { class: 'sg-card', style: 'padding:10px;' }, [
				el('div', { class: 'sg-group-list' }, groups.map(function(g) {
					return el('button', {
						type: 'button',
						class: 'sg-group-btn',
						'aria-pressed': String(g.name === activeGroup.name),
						click: function() { selectedGroupName = g.name; render(); }
					}, [
						el('div', { class: 'sg-group-top' }, [
							el('span', {}, [sgFmt.displayName(g.name)]),
							el('span', { class: 'sg-tag' }, [g.type])
						]),
						el('div', { class: 'sg-group-now' }, [g.now ? sgFmt.displayName(g.now) : '—'])
					]);
				}))
			]);

			var controlsCard = el('div', { class: 'sg-card sg-proxy-controls', style: 'padding:10px;' }, [
				addProxyBtn,
				pingGroupBtn,
				cancelBtn,
				searchIn,
				sortSel,
				urlSel,
				customUrlIn,
				timeoutSel,
				el('div', { class: 'sg-proxy-row2' }, [hideBtn, viewBtn])
			].filter(Boolean));

			var sidebar = el('div', { class: 'sg-proxy-sidebar' }, [groupsCard, controlsCard]);

			var q = proxySearch.trim().toLowerCase();
			var names = activeGroup.all.filter(function(n) {
				if (q && sgFmt.displayName(n).toLowerCase().indexOf(q) < 0 && n.toLowerCase().indexOf(q) < 0)
					return false;
				if (hideTimeouts && nodeDelay(n) === 0)
					return false;
				return true;
			});
			if (proxySort === 'name')
				names.sort(function(a, b) { return collator.compare(sgFmt.displayName(a), sgFmt.displayName(b)); });
			else if (proxySort === 'delay')
				names.sort(function(a, b) {
					var da = nodeDelay(a);
					var db = nodeDelay(b);
					return (da || Infinity) - (db || Infinity) || Number(da === 0) - Number(db === 0);
				});

			var isSelector = activeGroup.type === 'Selector';
			var nodesPanel = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, [sgFmt.displayName(activeGroup.name) + ' · ' + names.length + ' из ' + activeGroup.all.length]),
					el('span', { class: 'sg-muted', style: 'font-size:0.8rem;' }, [
						(isSelector ? 'Активный: ' : 'Авто: ') + (activeGroup.now ? sgFmt.displayName(activeGroup.now) : '—')
					])
				]),
				names.length ? el('div', { class: listMode ? 'sg-nodes-list' : 'sg-nodes-grid' }, names.map(function(name) {
					var isSelected = name === activeGroup.now;
					var pInfo = status.proxies?.[name] || {};
					var d = nodeDelay(name);
					var testing = delayRun?.node === name;

					var latBtn = el('button', {
						type: 'button',
						class: 'sg-lat-btn sg-num ' + sgFmt.latencyClass(d),
						disabled: !!delayRun,
						click: function(ev) {
							ev.stopPropagation();
							measureNodes(activeGroup.name, [name]);
						}
					}, [sgFmt.latencyText(d, testing)]);

					return el('div', {
						class: 'sg-node-card' + (isSelected ? ' active' : ''),
						title: name,
						click: async function() {
							if (!isSelector || isSelected || selectBusy) return;
							selectBusy = true;
							try {
								sgRpc.checked(await sgRpc.calls.select(activeGroup.name, name));
								await ctx.refreshStatus();
							}
							catch (err) { sgDom.notice(err.message, 'error'); }
							finally { selectBusy = false; }
						}
					}, [
						el('div', { class: 'sg-node-name' }, [sgFmt.displayName(name)]),
						el('div', { class: 'sg-node-meta' }, [
							el('div', { class: 'sg-node-badges' }, [
								pInfo.type ? el('span', { class: 'sg-tag' }, [pInfo.type]) : null,
								pInfo.udp ? el('span', { class: 'sg-tag' }, ['UDP']) : null
							].filter(Boolean)),
							latBtn
						])
					]);
				})) : el('p', { class: 'sg-muted', style: 'margin:0;' }, ['Нет узлов, подходящих под фильтр.'])
			]);

			sgDom.replacePreservingFocus(wrap, [el('div', { class: 'sg-proxy-layout' }, [sidebar, nodesPanel])]);
		}

		return {
			element: wrap,
			render: render,
			selectGroup: function(name) { selectedGroupName = name; },
			getLocalDelays: function() { return localDelays; }
		};
	}
});
