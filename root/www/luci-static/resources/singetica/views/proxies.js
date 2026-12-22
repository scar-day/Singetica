'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

function skipSummary(skipped, reasons) {
	if (typeof sgFmt.formatSkippedSummary === 'function')
		return sgFmt.formatSkippedSummary(skipped, reasons);
	var n = Number(skipped) || 0;
	if (n <= 0) return '';
	var r = reasons || {};
	var parts = [];
	if (r.xhttp > 0) parts.push(r.xhttp + ' XHTTP (не поддерживается sing-box)');
	if (r.transport > 0) parts.push(r.transport + ' неподд. транспорт');
	if (r.invalid_host > 0) parts.push(r.invalid_host + ' служебных строк');
	if (r.scheme > 0) parts.push(r.scheme + ' неподд. схема');
	if (r.other > 0) parts.push(r.other + ' прочее');
	return 'пропущено ' + n + (parts.length ? (': ' + parts.join(', ')) : '');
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
		var subModalBusy = false;
		var subRefreshBusy = false;
		var collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
		var wrap = el('div');

		function detectSubGroup(profile, activeGroupName) {
			var outbounds = profile?.outbounds || [];
			var foundSub = outbounds.find(function(o) {
				return o && o.type === 'selector' && Array.isArray(o.outbounds) &&
					o.outbounds.some(function(tag) { return typeof tag === 'string' && tag.indexOf('sub:') === 0; });
			});
			if (foundSub) return foundSub.tag;
			var foundForkop = outbounds.find(function(o) {
				return o && o.type === 'selector' && Array.isArray(o.outbounds) &&
					o.outbounds.some(function(tag) { return typeof tag === 'string' && tag.indexOf('/sub') >= 0 && tag.indexOf(' · ') >= 0; });
			});
			if (foundForkop) return foundForkop.tag;
			if (activeGroupName) {
				var activeSel = outbounds.find(function(o) { return o && o.type === 'selector' && o.tag === activeGroupName; });
				if (activeSel) return activeSel.tag;
			}
			return 'sub-selection';
		}

		async function refreshSubscriptionQuick(activeGroupName) {
			if (subRefreshBusy || subModalBusy) return;
			subRefreshBusy = true;
			render();
			try {
				var res = sgRpc.checked(await sgRpc.calls.profile());
				var savedUrl = String(res.subscription || '').trim();
				if (!savedUrl) {
					subRefreshBusy = false;
					render();
					await openUpdateSubscriptionModal(activeGroupName);
					return;
				}
				var prof = JSON.parse(res.config || '{}');
				var targetGroup = detectSubGroup(prof, activeGroupName);
				var out = sgRpc.checked(await sgRpc.calls.subscribe(savedUrl, targetGroup));
				await ctx.reloadProfile();
				var restarted = false;
				if (ctx.getStatus().running) {
					sgRpc.checked(await sgRpc.calls.service('restart'));
					await new Promise(function(resolve) { setTimeout(resolve, 600); });
					restarted = true;
				}
				await ctx.refreshStatus();
				selectedGroupName = out.group || targetGroup;
				var skipNote = skipSummary(out.skipped, out.skipped_reasons);
				sgDom.notice(
					'Подписка обновлена: серверов ' + out.imported +
					(skipNote ? (' (' + skipNote + ')') : '') +
					' в группе «' + (out.group || targetGroup) + '».' +
					(restarted ? ' Ядро перезапущено.' : ' Нажмите «Применить» вверху для запуска.')
				);
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				subRefreshBusy = false;
				render();
			}
		}

		async function openUpdateSubscriptionModal(activeGroupName) {
			if (subModalBusy) return;
			subModalBusy = true;
			try {
				var res = sgRpc.checked(await sgRpc.calls.profile());
				var prof = JSON.parse(res.config || '{}');
				var defaultGroup = detectSubGroup(prof, activeGroupName);
				var currentUrl = res.subscription || '';
				var urlVisible = false;

				var urlIn = el('input', {
					type: 'password', class: 'sg-input sg-grow sg-mono',
					autocomplete: 'off', spellcheck: 'false',
					'aria-label': 'URL подписки',
					placeholder: 'https://…',
					value: currentUrl
				});
				var eyeBtn = el('button', {
					type: 'button', class: 'sg-btn sg-btn-icon sg-proxy-view-btn',
					title: 'Показать или скрыть ссылку',
					'aria-label': 'Показать или скрыть ссылку',
					click: function() {
						urlVisible = !urlVisible;
						urlIn.type = urlVisible ? 'text' : 'password';
						eyeBtn.replaceChildren(sgIcons.svgIcon(urlVisible ? 'eyeOff' : 'eye', 16));
					}
				}, [sgIcons.svgIcon('eye', 16)]);
				var groupIn = el('input', {
					type: 'text', class: 'sg-input sg-mono',
					'aria-label': 'Группа подписки',
					placeholder: 'sub-selection',
					value: defaultGroup
				});

				var hint = activeGroupName && activeGroupName !== defaultGroup
					? el('p', { class: 'sg-muted', style: 'margin:0 0 var(--sg-sp-sm);font-size:var(--sg-text-xs);' }, [
						'Серверы из подписки обновляются в группе «' + defaultGroup + '» (или укажите другую selector-группу). Вручную добавленные узлы сохраняются.'
					])
					: el('p', { class: 'sg-muted', style: 'margin:0 0 var(--sg-sp-sm);font-size:var(--sg-text-xs);' }, [
						'Оставьте текущую ссылку для повторной загрузки серверов или вставьте новую. Вручную добавленные узлы сохраняются.'
					]);

				sgDom.showModal('Обновить ссылку подписки', [
					hint,
					el('div', { class: 'sg-field' }, [
						el('label', {}, ['URL подписки']),
						el('div', { class: 'sg-toolbar', style: 'margin-bottom:0;flex-wrap:nowrap;' }, [urlIn, eyeBtn])
					]),
					el('div', { class: 'sg-field' }, [
						el('label', {}, ['Целевая группа (selector)']),
						groupIn
					])
				], async function(apply) {
					var targetUrl = urlIn.value.trim();
					var targetGroup = groupIn.value.trim() || 'sub-selection';
					var out = sgRpc.checked(await sgRpc.calls.subscribe(targetUrl, targetGroup));
					await ctx.reloadProfile();
					if (apply) {
						sgRpc.checked(await sgRpc.calls.service('restart'));
						await new Promise(function(resolve) { setTimeout(resolve, 600); });
					}
					await ctx.refreshStatus();
					selectedGroupName = out.group || targetGroup;
					render();
					var skipModalNote = skipSummary(out.skipped, out.skipped_reasons);
					sgDom.notice(
						'Обновлено серверов: ' + out.imported +
						(skipModalNote ? (' (' + skipModalNote + ')') : '') +
						' в группе «' + (out.group || targetGroup) + '».' +
						(apply ? ' Ядро перезапущено.' : ' Нажмите «Применить» вверху для запуска.')
					);
				});
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				subModalBusy = false;
			}
		}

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
				wrap.replaceChildren(el('div', { class: 'sg-empty' }, [
					status.running ? (status.api_error || 'В профиле нет групп выбора.') : 'Запустите службу sing-box для выбора и замера серверов.'
				]));
				return;
			}
			var activeGroup = groups.find(function(g) { return g.name === selectedGroupName; }) || groups[0];
			selectedGroupName = activeGroup.name;

			var urlSel = el('select', { class: 'sg-select', 'aria-label': 'URL проверки задержки' }, [
				['https://cp.cloudflare.com/generate_204', 'Cloudflare 204'],
				['https://www.gstatic.com/generate_204', 'Google gstatic'],
				['https://github.com', 'GitHub'],
				['custom', 'Свой URL…']
			].map(function(o) {
				return el('option', { value: o[0], selected: testUrlPreset === o[0] }, [o[1]]);
			}));
			urlSel.addEventListener('change', function() { testUrlPreset = urlSel.value; render(); });

			var customUrlIn = el('input', {
				type: 'text', class: 'sg-input sg-mono',
				'data-sg-focus': 'px-custom-url',
				'aria-label': 'Пользовательский URL проверки',
				placeholder: 'https://...', value: customTestUrl, hidden: testUrlPreset !== 'custom',
				input: function(ev) { customTestUrl = ev.target.value; }
			});

			var timeoutSel = el('select', { class: 'sg-select', 'aria-label': 'Таймаут проверки' }, [2000, 4000, 6000].map(function(ms) {
				return el('option', { value: ms, selected: testTimeout === ms }, [(ms / 1000) + ' с']);
			}));
			timeoutSel.addEventListener('change', function() { testTimeout = Number(timeoutSel.value); });

			var searchIn = el('input', {
				type: 'search', class: 'sg-input sg-proxy-search', placeholder: 'Поиск узла…',
				'data-sg-focus': 'px-search',
				'aria-label': 'Поиск узла',
				value: proxySearch,
				input: function(ev) { proxySearch = ev.target.value; render(); }
			});

			var sortSel = el('select', { class: 'sg-select', 'aria-label': 'Сортировка узлов' }, [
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
				type: 'button', class: 'sg-btn sg-btn-icon sg-proxy-view-btn',
				title: listMode ? 'Сетка' : 'Список',
				'aria-label': listMode ? 'Переключить на сетку' : 'Переключить на список',
				click: function() { listMode = !listMode; render(); }
			}, [sgIcons.svgIcon(listMode ? 'grid' : 'list', 16)]);

			var addProxyBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-primary',
				click: function() { ctx.openAddProxyModal(activeGroup.name); }
			}, [sgIcons.svgIcon('plus', 14), 'Добавить прокси']);

			var pingGroupBtn = el('button', {
				type: 'button', class: 'sg-btn',
				disabled: !!delayRun || !activeGroup.all.length,
				click: function() { measureNodes(activeGroup.name, activeGroup.all); }
			}, [sgIcons.svgIcon('ping', 14), delayRun ? ('Замер ' + delayRun.done + '/' + delayRun.total) : 'Пинг группы']);

			var updateSubBtn = el('div', { class: 'sg-split-btn', role: 'group', 'aria-label': 'Обновление подписки' }, [
				el('button', {
					type: 'button', class: 'sg-btn sg-split-main',
					disabled: subRefreshBusy || subModalBusy,
					title: 'Обновить серверы по сохранённой ссылке подписки',
					click: function() { refreshSubscriptionQuick(activeGroup.name); }
				}, [sgIcons.svgIcon('sync', 14), subRefreshBusy ? 'Обновление…' : 'Обновить подписку']),
				el('button', {
					type: 'button', class: 'sg-btn sg-split-icon',
					disabled: subRefreshBusy || subModalBusy,
					title: 'Изменить ссылку и группу подписки',
					'aria-label': 'Изменить ссылку и группу подписки',
					click: function() { openUpdateSubscriptionModal(activeGroup.name); }
				}, [sgIcons.svgIcon('edit', 14)])
			]);

			var cancelBtn = delayRun ? el('button', {
				type: 'button', class: 'sg-btn sg-btn-danger',
				click: function() { if (delayRun) delayRun.cancelled = true; }
			}, ['Отменить']) : null;

			var groupsCard = el('section', { class: 'sg-panel sg-proxy-groups' }, [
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

			var toolbar = el('div', { class: 'sg-proxy-toolbar' }, [
				el('div', { class: 'sg-proxy-bar-main' }, [
					el('div', { class: 'sg-proxy-actions' }, [
						addProxyBtn,
						updateSubBtn,
						pingGroupBtn,
						cancelBtn
					].filter(Boolean)),
					searchIn
				]),
				el('div', { class: 'sg-proxy-bar-filters' }, [
					sortSel,
					urlSel,
					customUrlIn,
					timeoutSel,
					el('div', { class: 'sg-proxy-view-group' }, [hideBtn, viewBtn])
				])
			]);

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
			var nodesPanel = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, [
						sgFmt.displayName(activeGroup.name) + ' (' + names.length + ' из ' + activeGroup.all.length + ')'
					]),
					el('span', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, [
						(isSelector ? 'Активный: ' : 'Авто: ') + (activeGroup.now ? sgFmt.displayName(activeGroup.now) : '—')
					])
				]),
				toolbar,
				names.length ? el('div', { class: listMode ? 'sg-nodes-list' : 'sg-nodes-grid' }, names.map(function(name) {
					var isSelected = name === activeGroup.now;
					var pInfo = status.proxies?.[name] || {};
					var d = nodeDelay(name);
					var testing = delayRun?.node === name;

					var latBtn = el('button', {
						type: 'button',
						class: 'sg-lat-btn ' + sgFmt.latencyClass(d),
						disabled: !!delayRun,
						click: function(ev) {
							ev.stopPropagation();
							measureNodes(activeGroup.name, [name]);
						}
					}, [sgFmt.latencyText(d, testing)]);

					return el('div', {
						class: 'sg-node-card' + (isSelected ? ' active' : ''),
						title: name,
						role: isSelector ? 'button' : null,
						tabindex: isSelector ? '0' : null,
						'aria-pressed': isSelector ? String(isSelected) : null,
						keydown: function(ev) {
							if (isSelector && (ev.key === 'Enter' || ev.key === ' ')) {
								ev.preventDefault();
								ev.currentTarget.click();
							}
						},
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
				})) : el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Нет узлов, подходящих под фильтр.'])
			]);

			sgDom.replacePreservingFocus(wrap, [el('div', { class: 'sg-proxy-layout' }, [groupsCard, nodesPanel])]);
		}

		return {
			element: wrap,
			render: render,
			selectGroup: function(name) { selectedGroupName = name; },
			getLocalDelays: function() { return localDelays; }
		};
	}
});
