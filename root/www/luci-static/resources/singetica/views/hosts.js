'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';
'require singetica.modals.lan_host as lanHostModal';
'require singetica.modals.route_rule as routeRuleModal';
'require singetica.modals.proxy_node as proxyNodeModal';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

function summarizeRule(rule) {
	if (rule && rule.type === 'logical' && Array.isArray(rule.rules)) {
		var lBadges = ['Logical ' + String(rule.mode || 'and')];
		rule.rules.forEach(function(sub) {
			if (!sub) return;
			if (sub.ip_is_private)
				lBadges.push(sub.invert ? 'Не приватные IP' : 'Приватные IP');
			if (sub.rule_set?.length)
				lBadges.push((sub.invert ? 'Кроме наборов: ' : 'Наборы: ') + sub.rule_set.join(', '));
			if (sub.source_ip_cidr?.length)
				lBadges.push('Источник: ' + sub.source_ip_cidr.join(', '));
			if (sub.domain_suffix?.length)
				lBadges.push((sub.invert ? 'Кроме суффиксов: ' : 'Суффиксы: ') + sub.domain_suffix.join(', '));
		});
		return lBadges;
	}
	var badges = [];
	if (rule.source_ip_cidr?.length) badges.push('Источник: ' + rule.source_ip_cidr.join(', '));
	if (rule.ip_is_private) badges.push(rule.invert ? 'Не приватные IP' : 'Приватные IP');
	if (rule.domain?.length) badges.push('Домены: ' + rule.domain.slice(0, 3).join(', ') + (rule.domain.length > 3 ? ' +' + (rule.domain.length - 3) : ''));
	if (rule.domain_suffix?.length) badges.push('Суффиксы: ' + rule.domain_suffix.slice(0, 3).join(', ') + (rule.domain_suffix.length > 3 ? ' +' + (rule.domain_suffix.length - 3) : ''));
	if (rule.domain_keyword?.length) badges.push('Ключ. слова: ' + rule.domain_keyword.join(', '));
	if (rule.domain_regex) badges.push('Regex: ' + (Array.isArray(rule.domain_regex) ? rule.domain_regex.join(', ') : rule.domain_regex));
	if (rule.ip_cidr?.length) badges.push('IP/CIDR: ' + rule.ip_cidr.slice(0, 3).join(', ') + (rule.ip_cidr.length > 3 ? ' +' + (rule.ip_cidr.length - 3) : ''));
	if (rule.rule_set?.length) badges.push('Наборы: ' + rule.rule_set.slice(0, 2).join(', ') + (rule.rule_set.length > 2 ? ' +' + (rule.rule_set.length - 2) : ''));
	if (rule.port?.length) badges.push('Порты: ' + rule.port.join(', '));
	if (rule.port_range?.length) badges.push('Диапазон: ' + rule.port_range.join(', '));
	if (rule.network) badges.push(String(rule.network).toUpperCase());
	if (rule.protocol) badges.push('Proto: ' + (Array.isArray(rule.protocol) ? rule.protocol.join(', ') : rule.protocol));
	if (rule.query_type) badges.push('DNS: ' + (Array.isArray(rule.query_type) ? rule.query_type.join(', ') : rule.query_type));
	if (rule.invert) badges.push('Invert');
	if (!badges.length && rule.inbound) badges.push('Inbound: ' + (Array.isArray(rule.inbound) ? rule.inbound.join(', ') : rule.inbound));
	return badges;
}

function formatRuleTarget(rule) {
	if (rule.action === 'reject') return { text: 'Блокировка', cls: 'sg-pill-bad' };
	if (rule.action === 'sniff') return { text: 'Sniff', cls: 'sg-pill-info' };
	if (rule.action === 'hijack-dns') return { text: 'Hijack DNS', cls: 'sg-pill-info' };
	if (rule.action === 'route-options') return { text: 'Route options', cls: 'sg-pill-warn' };
	if (rule.outbound) return { text: sgFmt.displayName(rule.outbound), cls: 'sg-pill-ok' };
	return { text: rule.action || 'route', cls: '' };
}

function firstPingableTarget(rule) {
	if (rule.domain?.length) return rule.domain[0];
	if (rule.domain_suffix?.length) return rule.domain_suffix[0].replace(/^\./, '');
	if (rule.ip_cidr?.length) return String(rule.ip_cidr[0]).split('/')[0];
	if (rule.source_ip_cidr?.length) return String(rule.source_ip_cidr[0]).split('/')[0];
	return null;
}

return baseclass.extend({
	create: function(ctx) {
		var activeSub = 'lan';
		var searchQuery = '';
		var hostsData = [];
		var hostPings = new Map();
		var nodePings = new Map();
		var loadingHosts = false;

		var subBtns = {};
		var subContainer = el('div');
		var root = el('div');

		function currentProfile() {
			return ctx.getProfile();
		}

		async function persistProfile(nextProfile, applyAfter) {
			await sgRpc.saveConfig(nextProfile);
			await ctx.reloadProfile();
			if (applyAfter) {
				sgRpc.checked(await sgRpc.calls.service('restart'));
				sgDom.notice('Профиль сохранён и применён.');
			}
			else {
				sgDom.notice('Профиль проверен и сохранён. Нажмите «Применить» вверху, чтобы перезапустить ядро.');
			}
			await ctx.refreshStatus();
			renderBody();
		}

		async function fetchHosts(silent) {
			if (loadingHosts) return;
			loadingHosts = true;
			if (!silent) renderBody();
			try {
				var res = sgRpc.checked(await sgRpc.calls.hosts());
				hostsData = res.hosts || [];
			}
			catch (err) {
				if (!silent) sgDom.notice(err.message, 'error');
			}
			finally {
				loadingHosts = false;
				renderBody();
			}
		}

		async function pingSingleHost(ip, map) {
			map.set(ip, { loading: true });
			renderBody();
			try {
				var res = sgRpc.checked(await sgRpc.calls.ping(ip, 3, 2));
				map.set(ip, res);
			}
			catch (err) {
				map.set(ip, { ok: false, error: err.message });
			}
			renderBody();
		}

		function openLanHost(hostObj, existingRule) {
			lanHostModal.open({
				profile: currentProfile(),
				hostObj: hostObj,
				existingRule: existingRule,
				getProfile: currentProfile,
				persistProfile: persistProfile
			});
		}

		function openDomainRule(editIndex, prefill) {
			routeRuleModal.openDomainRule({
				profile: currentProfile(),
				editIndex: editIndex,
				prefill: prefill,
				hostsData: hostsData,
				getProfile: currentProfile,
				persistProfile: persistProfile
			});
		}

		function openRuleSet(editIndex) {
			routeRuleModal.openRuleSet({
				profile: currentProfile(),
				editIndex: editIndex,
				getProfile: currentProfile,
				persistProfile: persistProfile
			});
		}

		function openProxyNode(existingNode, isNewFromParsed, preferredGroupTag) {
			proxyNodeModal.openProxyNode({
				profile: currentProfile(),
				existingNode: existingNode,
				isNewFromParsed: isNewFromParsed,
				preferredGroupTag: preferredGroupTag,
				getProfile: currentProfile,
				persistProfile: persistProfile
			});
		}

		function openGroup(existingGroup) {
			proxyNodeModal.openGroup({
				profile: currentProfile(),
				existingGroup: existingGroup,
				getProfile: currentProfile,
				persistProfile: persistProfile
			});
		}

		function renderLanTab(profile) {
			var rules = profile.route?.rules || [];
			var customByCidr = new Map();
			rules.forEach(function(r) {
				if (sgProfile.isSimpleLanHostRule(r))
					customByCidr.set(r.source_ip_cidr[0], r);
			});

			var items = hostsData.map(function(h) {
				var cidr = sgFmt.normalizeCidr(h.ip);
				return { host: h, cidr: cidr, rule: customByCidr.get(cidr) || null };
			});
			customByCidr.forEach(function(r, cidr) {
				if (!items.some(function(i) { return i.cidr === cidr; })) {
					items.push({
						host: { ip: cidr.split('/')[0], hostname: 'Пользовательская подсеть', mac: '', online: false, active_conns: 0, upload: 0, download: 0 },
						cidr: cidr,
						rule: r
					});
				}
			});

			var q = searchQuery.trim().toLowerCase();
			if (q) {
				items = items.filter(function(item) {
					return (item.host.ip + ' ' + item.host.hostname + ' ' + item.host.mac + ' ' + item.cidr).toLowerCase().indexOf(q) >= 0;
				});
			}

			var toolbar = el('div', { class: 'sg-toolbar' }, [
				el('input', {
					type: 'search', class: 'sg-input sg-grow', placeholder: 'Поиск по имени, IP или MAC…',
					'data-sg-focus': 'hosts-lan-search',
					'aria-label': 'Поиск устройств LAN',
					value: searchQuery,
					input: function(ev) { searchQuery = ev.target.value; renderBody(); }
				}),
				el('button', {
					type: 'button', class: 'sg-btn',
					disabled: loadingHosts,
					click: function() { fetchHosts(false); }
				}, [sgIcons.svgIcon('refresh', 14), loadingHosts ? 'Сканирование…' : 'Обновить LAN']),
				el('button', {
					type: 'button', class: 'sg-btn sg-btn-primary',
					click: function() { openLanHost(null, null); }
				}, [sgIcons.svgIcon('plus', 14), 'Добавить IP / подсеть'])
			]);

			if (!items.length) {
				return el('div', {}, [
					toolbar,
					el('div', { class: 'sg-empty' }, ['Устройства не найдены. Нажмите «Обновить LAN» или добавьте IP вручную.'])
				]);
			}

			var grid = el('div', { class: 'sg-host-grid' }, items.map(function(item) {
				var h = item.host;
				var r = item.rule;
				var pingRes = hostPings.get(h.ip);
				var policyBadge = !r
					? el('span', { class: 'sg-pill' }, ['Общие правила'])
					: (r.action === 'reject'
						? el('span', { class: 'sg-pill sg-pill-bad' }, ['Блокировка'])
						: el('span', { class: 'sg-pill sg-pill-ok' }, [sgFmt.displayName(r.outbound)]));

				var pingBadge = null;
				if (pingRes) {
					if (pingRes.loading)
						pingBadge = el('span', { class: 'sg-pill' }, ['Пинг…']);
					else if (pingRes.ok)
						pingBadge = el('span', { class: 'sg-pill ' + sgFmt.latencyClass(pingRes.avg_ms) }, [
							Math.round(pingRes.avg_ms * 10) / 10 + ' мс' + (pingRes.loss_pct ? ' (' + pingRes.loss_pct + '% потерь)' : '')
						]);
					else
						pingBadge = el('span', { class: 'sg-pill sg-pill-bad' }, ['Нет ответа']);
				}

				var filtersInfo = r ? summarizeRule(r).filter(function(s) { return s.indexOf('Источник:') !== 0; }) : [];

				return el('article', { class: 'sg-host-card' }, [
					el('div', {}, [
						el('div', { class: 'sg-host-top' }, [
							el('div', { style: 'min-width:0;' }, [
								el('div', { class: 'sg-host-name' }, [
									el('span', { class: 'sg-dot ' + (h.online ? 'online' : 'offline'), title: h.state || (h.online ? 'В сети' : 'Не в сети') }),
									el('span', {}, [h.hostname || h.ip])
								]),
								el('div', { class: 'sg-host-meta sg-mono' }, [
									el('span', {}, [item.cidr]),
									h.mac ? el('span', {}, [h.mac]) : null
								].filter(Boolean))
							]),
							policyBadge
						]),
						el('div', { class: 'sg-host-stats sg-num' }, [
							el('span', {}, ['Соединений: ' + (h.active_conns || 0)]),
							el('span', {}, ['RX ' + sgFmt.formatBytes(h.download) + ', TX ' + sgFmt.formatBytes(h.upload)]),
							pingBadge
						].filter(Boolean)),
						filtersInfo.length ? el('div', { class: 'sg-inline-meta', style: 'margin-top:var(--sg-sp-xs);' }, filtersInfo.map(function(txt) {
							return el('span', { class: 'sg-tag' }, [txt]);
						})) : null
					].filter(Boolean)),
					el('div', { class: 'sg-host-actions' }, [
						el('div', { class: 'sg-row-actions' }, [
							el('button', {
								type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
								disabled: !!pingRes?.loading,
								click: function() { pingSingleHost(h.ip, hostPings); }
							}, [sgIcons.svgIcon('ping', 13), 'Пинг']),
							r ? el('button', {
								type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger',
								click: async function() {
									try { await persistProfile(sgProfile.removeLanHostRule(currentProfile(), item.cidr), false); }
									catch (e) { sgDom.notice(e.message, 'error'); }
								}
							}, ['Сбросить']) : null
						].filter(Boolean)),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() { openLanHost(h, r); }
						}, ['Настроить'])
					])
				]);
			}));

			return el('div', {}, [toolbar, grid]);
		}

		function renderDomainsTab(profile) {
			var rules = profile.route?.rules || [];
			var ruleSets = profile.route?.rule_set || [];
			var q = searchQuery.trim().toLowerCase();

			var rows = rules.map(function(r, idx) { return { rule: r, idx: idx }; }).filter(function(entry) {
				if (!q) return true;
				return JSON.stringify(entry.rule).toLowerCase().indexOf(q) >= 0;
			});

			var finalTag = profile.route?.final || 'direct';
			var toolbar = el('div', { class: 'sg-toolbar' }, [
				el('input', {
					type: 'search', class: 'sg-input sg-grow', placeholder: 'Фильтр по домену, IP, набору или outbound…',
					'data-sg-focus': 'hosts-dom-search',
					'aria-label': 'Фильтр правил маршрутизации',
					value: searchQuery,
					input: function(ev) { searchQuery = ev.target.value; renderBody(); }
				}),
				el('span', { class: 'sg-pill sg-pill-info' }, ['Final: ' + sgFmt.displayName(finalTag)]),
				el('button', {
					type: 'button', class: 'sg-btn sg-btn-primary',
					click: function() { openDomainRule(-1, null); }
				}, [sgIcons.svgIcon('plus', 14), 'Добавить правило'])
			]);

			var rulesPanel = el('section', { class: 'sg-panel sg-section-gap' }, [
				el('div', { class: 'sg-table-wrap' }, [
					el('table', { class: 'sg-table' }, [
						el('thead', {}, [
							el('tr', {}, [
								el('th', {}, ['#']),
								el('th', {}, ['Условие совпадения']),
								el('th', {}, ['Действие / outbound']),
								el('th', {}, ['Управление'])
							])
						]),
						el('tbody', {}, rows.length ? rows.map(function(entry) {
							var r = entry.rule;
							var i = entry.idx;
							var tgt = formatRuleTarget(r);
							var pingTarget = firstPingableTarget(r);
							var pingRes = pingTarget ? hostPings.get(pingTarget) : null;
							return el('tr', {}, [
								el('td', { class: 'sg-num sg-muted' }, [String(i + 1)]),
								el('td', {}, [
									el('div', { class: 'sg-inline-meta' }, summarizeRule(r).map(function(b) {
										return el('span', { class: 'sg-tag' }, [b]);
									}))
								]),
								el('td', {}, [
									el('div', { class: 'sg-inline-meta' }, [
										el('span', { class: 'sg-pill ' + tgt.cls }, [tgt.text]),
										pingRes && !pingRes.loading ? el('span', {
											class: 'sg-pill ' + (pingRes.ok ? sgFmt.latencyClass(pingRes.avg_ms) : 'sg-pill-bad')
										}, [pingRes.ok ? (Math.round(pingRes.avg_ms) + ' мс') : 'Таймаут']) : null
									].filter(Boolean))
								]),
								el('td', {}, [
									el('div', { class: 'sg-row-actions' }, [
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost sg-btn-icon',
											title: 'Выше', 'aria-label': 'Поднять правило выше',
											disabled: i === 0,
											click: async function() { await persistProfile(sgProfile.moveRouteRule(currentProfile(), i, -1), false); }
										}, [sgIcons.svgIcon('arrowUp', 13)]),
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost sg-btn-icon',
											title: 'Ниже', 'aria-label': 'Опустить правило ниже',
											disabled: i === rules.length - 1,
											click: async function() { await persistProfile(sgProfile.moveRouteRule(currentProfile(), i, 1), false); }
										}, [sgIcons.svgIcon('arrowDown', 13)]),
										pingTarget ? el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
											disabled: !!pingRes?.loading,
											click: function() { pingSingleHost(pingTarget, hostPings); }
										}, [pingRes?.loading ? '…' : 'Пинг']) : null,
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm',
											click: function() { openDomainRule(i, null); }
										}, ['Изм.']),
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger sg-btn-icon',
											title: 'Удалить', 'aria-label': 'Удалить правило',
											click: async function() { await persistProfile(sgProfile.deleteRouteRule(currentProfile(), i), false); }
										}, [sgIcons.svgIcon('trash', 13)])
									].filter(Boolean))
								])
							]);
						}) : [el('tr', {}, [el('td', { colspan: 4, class: 'sg-muted', style: 'text-align:center;padding:var(--sg-sp-md);' }, ['Совпадений не найдено.'])])])
					])
				])
			]);

			var rsSection = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Наборы правил (.srs) (' + ruleSets.length + ')']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { openRuleSet(-1); }
					}, [sgIcons.svgIcon('plus', 13), 'Добавить .srs'])
				]),
				ruleSets.length ? el('div', { class: 'sg-table-wrap' }, [
					el('table', { class: 'sg-table' }, [
						el('thead', {}, [el('tr', {}, [el('th', {}, ['Тег']), el('th', {}, ['Источник']), el('th', {}, ['Обновление']), el('th', {}, ['Действия'])])]),
						el('tbody', {}, ruleSets.map(function(rs, idx) {
							return el('tr', {}, [
								el('td', { class: 'sg-mono' }, [rs.tag]),
								el('td', { class: 'sg-mono', style: 'max-width:340px;overflow-wrap:anywhere;font-size:var(--sg-text-xs);' }, [rs.url || rs.path || '—']),
								el('td', { class: 'sg-num' }, [rs.update_interval || '—']),
								el('td', {}, [
									el('div', { class: 'sg-row-actions' }, [
										el('button', { type: 'button', class: 'sg-btn sg-btn-sm', click: function() { openRuleSet(idx); } }, ['Изм.']),
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger sg-btn-icon',
											title: 'Удалить', 'aria-label': 'Удалить набор правил',
											click: async function() { await persistProfile(sgProfile.deleteRuleSet(currentProfile(), idx), false); }
										}, [sgIcons.svgIcon('trash', 13)])
									])
								])
							]);
						}))
					])
				]) : el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Наборы правил пока не добавлены.'])
			]);

			return el('div', {}, [toolbar, rulesPanel, rsSection]);
		}

		function renderNodesTab(profile) {
			var cats = sgProfile.getOutboundCategories(profile);
			var linkInput = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono',
				'aria-label': 'Ссылка прокси для импорта',
				placeholder: 'vless://, vmess://, trojan://, ss:// или hy2://…'
			});
			var importLinkBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-primary',
				click: async function() {
					var link = linkInput.value.trim();
					if (!link) return;
					try {
						var res = sgRpc.checked(await sgRpc.calls.parseLink(link));
						linkInput.value = '';
						openProxyNode(res.node, true);
					}
					catch (err) {
						sgDom.notice(err.message, 'error');
					}
				}
			}, [sgIcons.svgIcon('plus', 14), 'Импорт ссылки']);

			var toolbar = el('div', { class: 'sg-toolbar' }, [
				linkInput,
				importLinkBtn,
				el('button', {
					type: 'button', class: 'sg-btn',
					click: function() { openProxyNode(null, true); }
				}, [sgIcons.svgIcon('plus', 14), 'Новый узел'])
			]);

			var nodesPanel = el('section', { class: 'sg-panel sg-section-gap' }, [
				el('div', { class: 'sg-table-wrap' }, [
					el('table', { class: 'sg-table' }, [
						el('thead', {}, [
							el('tr', {}, [
								el('th', {}, ['Имя (tag)']),
								el('th', {}, ['Тип']),
								el('th', {}, ['Сервер']),
								el('th', {}, ['TLS / транспорт']),
								el('th', {}, ['Пинг']),
								el('th', {}, ['Действия'])
							])
						]),
						el('tbody', {}, cats.nodes.map(function(n) {
							var pingRes = nodePings.get(n.tag);
							var tlsTxt = n.tls?.reality?.enabled ? 'Reality' : (n.tls?.enabled ? 'TLS' : 'Plain');
							var trTxt = n.transport?.type || 'tcp';
							return el('tr', {}, [
								el('td', {}, [el('strong', {}, [sgFmt.displayName(n.tag)]), el('div', { class: 'sg-muted sg-mono', style: 'font-size:11px;' }, [n.tag])]),
								el('td', {}, [el('span', { class: 'sg-tag' }, [n.type])]),
								el('td', { class: 'sg-mono', style: 'font-size:var(--sg-text-xs);' }, [n.server ? (n.server + ':' + n.server_port) : '—']),
								el('td', {}, [el('div', { class: 'sg-inline-meta' }, [el('span', { class: 'sg-tag' }, [tlsTxt]), el('span', { class: 'sg-tag' }, [trTxt])])]),
								el('td', {}, [
									pingRes ? (pingRes.loading
										? el('span', { class: 'sg-pill' }, ['…'])
										: (pingRes.ok
											? el('span', { class: 'sg-pill ' + sgFmt.latencyClass(pingRes.avg_ms) }, [Math.round(pingRes.avg_ms) + ' мс'])
											: el('span', { class: 'sg-pill sg-pill-bad' }, ['Таймаут'])))
										: el('span', { class: 'sg-muted' }, ['—'])
								]),
								el('td', {}, [
									el('div', { class: 'sg-row-actions' }, [
										n.server ? el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
											disabled: !!pingRes?.loading,
											click: async function() {
												nodePings.set(n.tag, { loading: true });
												renderBody();
												try { nodePings.set(n.tag, sgRpc.checked(await sgRpc.calls.ping(n.server, 2, 2))); }
												catch (e) { nodePings.set(n.tag, { ok: false }); }
												renderBody();
											}
										}, ['ICMP']) : null,
										el('button', { type: 'button', class: 'sg-btn sg-btn-sm', click: function() { openProxyNode(n, false); } }, ['Изм.']),
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger sg-btn-icon',
											title: 'Удалить', 'aria-label': 'Удалить узел',
											click: async function() { await persistProfile(sgProfile.deleteProxyNode(currentProfile(), n.tag), false); }
										}, [sgIcons.svgIcon('trash', 13)])
									].filter(Boolean))
								])
							]);
						}))
					])
				])
			]);

			var groupsCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Группы выбора (' + cats.groups.length + ')']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { openGroup(null); }
					}, [sgIcons.svgIcon('plus', 13), 'Новая группа'])
				]),
				el('div', { class: 'sg-table-wrap' }, [
					el('table', { class: 'sg-table' }, [
						el('thead', {}, [el('tr', {}, [el('th', {}, ['Группа']), el('th', {}, ['Тип']), el('th', {}, ['Узлов']), el('th', {}, ['Действия'])])]),
						el('tbody', {}, cats.groups.map(function(g) {
							return el('tr', {}, [
								el('td', {}, [el('strong', {}, [sgFmt.displayName(g.tag)]), el('div', { class: 'sg-muted sg-mono', style: 'font-size:11px;' }, [g.tag])]),
								el('td', {}, [el('span', { class: 'sg-tag' }, [g.type])]),
								el('td', { class: 'sg-num' }, [String((g.outbounds || []).length)]),
								el('td', {}, [
									el('div', { class: 'sg-row-actions' }, [
										el('button', { type: 'button', class: 'sg-btn sg-btn-sm', click: function() { openGroup(g); } }, ['Изм.']),
										el('button', {
											type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger sg-btn-icon',
											title: 'Удалить', 'aria-label': 'Удалить группу',
											click: async function() { await persistProfile(sgProfile.deleteGroup(currentProfile(), g.tag), false); }
										}, [sgIcons.svgIcon('trash', 13)])
									])
								])
							]);
						}))
					])
				])
			]);

			return el('div', {}, [toolbar, nodesPanel, groupsCard]);
		}

		function renderBody() {
			Object.keys(subBtns).forEach(function(k) {
				subBtns[k].classList.toggle('active', k === activeSub);
			});
			var profile = currentProfile();
			if (!profile) {
				subContainer.replaceChildren(el('div', { class: 'sg-empty' }, ['Загрузка профиля роутера…']));
				return;
			}
			if (activeSub === 'lan') sgDom.replacePreservingFocus(subContainer, [renderLanTab(profile)]);
			else if (activeSub === 'domains') sgDom.replacePreservingFocus(subContainer, [renderDomainsTab(profile)]);
			else sgDom.replacePreservingFocus(subContainer, [renderNodesTab(profile)]);
		}

		var tabs = [
			['lan', 'Устройства LAN'],
			['domains', 'Домены и IP-правила'],
			['nodes', 'Прокси-хосты и группы']
		];
		var subNav = el('div', { class: 'sg-subtabs', role: 'tablist', 'aria-label': 'Подразделы хостов' }, tabs.map(function(t) {
			var btn = el('button', {
				type: 'button',
				class: 'sg-subtab' + (t[0] === activeSub ? ' active' : ''),
				click: function() {
					activeSub = t[0];
					searchQuery = '';
					renderBody();
				}
			}, [t[1]]);
			subBtns[t[0]] = btn;
			return btn;
		}));

		root.appendChild(subNav);
		root.appendChild(subContainer);

		return {
			element: root,
			activate: function() {
				ctx.ensureProfile().then(function() {
					renderBody();
					fetchHosts(true);
				}).catch(function() {});
			},
			openAddRuleModal: function(prefill) {
				activeSub = 'domains';
				ctx.ensureProfile().then(function() {
					renderBody();
					openDomainRule(-1, prefill);
				}).catch(function(err) { sgDom.notice(err.message, 'error'); });
			},
			openAddProxyModal: function(groupTag) {
				ctx.ensureProfile().then(function() {
					openProxyNode(null, true, groupTag);
				}).catch(function(err) { sgDom.notice(err.message, 'error'); });
			},
			refreshHosts: function() { return fetchHosts(true); },
			getCachedHosts: function() { return hostsData; }
		};
	}
});
