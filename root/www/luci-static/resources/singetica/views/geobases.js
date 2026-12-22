'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';
'require singetica.data.geobases as geobaseCatalog';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

return baseclass.extend({
	create: function(ctx) {
		var activeCat = 'all';
		var searchQuery = '';
		var wrap = el('div');

		function currentProfile() {
			return ctx.getProfile();
		}

		async function persistProfile(nextProfile, applyAfter) {
			await sgRpc.saveConfig(nextProfile);
			await ctx.reloadProfile();
			if (applyAfter) {
				sgRpc.checked(await sgRpc.calls.service('restart'));
				sgDom.notice('Геобаза сохранена и применена.');
			}
			else {
				sgDom.notice('Геобаза проверена (sing-box check) и сохранена. Нажмите «Применить» вверху для запуска.');
			}
			await ctx.refreshStatus();
			render();
		}

		function defaultOutbound(profile, hint) {
			var cats = sgProfile.getOutboundCategories(profile);
			if (hint === 'direct') {
				var d = cats.directs.find(function(x) { return x.type === 'direct'; });
				return d ? d.tag : (cats.allTargets[0] || '');
			}
			return cats.groups[0]?.tag || cats.allTargets[0] || '';
		}

		function findInstalledMatch(profile, item) {
			var list = profile?.route?.rule_set || [];
			return list.find(function(rs) {
				return (rs.url && rs.url === item.url) || rs.tag === item.tag;
			}) || null;
		}

		function openConfigureModal(preset, installedRs) {
			var profile = currentProfile();
			if (!profile) return;
			var cats = sgProfile.getOutboundCategories(profile);
			var fakeTag = sgProfile.findFakeIpServer(profile);
			var existingTag = installedRs?.tag || null;
			var usage = existingTag ? sgProfile.findRuleSetUsages(profile, existingTag) : { usages: [], primary: null, fakeip: false };

			var initPolicy = 'route';
			var initOut = defaultOutbound(profile, preset?.defPolicy);
			if (usage.primary) {
				initPolicy = usage.primary.action === 'reject' ? 'reject' : 'route';
				if (usage.primary.outbound) initOut = usage.primary.outbound;
			}
			else if (existingTag) {
				initPolicy = 'none';
			}
			else if (preset?.defPolicy === 'reject') {
				initPolicy = 'reject';
			}

			var tagIn = el('input', {
				type: 'text', class: 'sg-input sg-mono', placeholder: 'geosite-steam',
				value: installedRs?.tag || preset?.tag || ''
			});
			var typeSel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'remote', selected: (installedRs?.type || 'remote') === 'remote' }, ['Удалённая (remote URL)']),
				el('option', { value: 'local', selected: installedRs?.type === 'local' }, ['Локальный файл (local)'])
			]);
			var fmtSel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'binary', selected: (installedRs?.format || 'binary') === 'binary' }, ['binary (.srs)']),
				el('option', { value: 'source', selected: installedRs?.format === 'source' }, ['source (.json)'])
			]);
			var urlIn = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono',
				placeholder: 'https://.../steam.srs',
				value: installedRs?.url || installedRs?.path || preset?.url || ''
			});
			var intSel = el('select', { class: 'sg-select' }, ['6h', '12h', '1d', '3d', '7d'].map(function(iv) {
				return el('option', { value: iv, selected: (installedRs?.update_interval || '1d') === iv }, [iv]);
			}));

			var checkStatus = el('span', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' });
			var checkBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-sm',
				click: async function() {
					var u = urlIn.value.trim();
					if (!u) return;
					checkBtn.disabled = true;
					checkStatus.className = 'sg-muted';
					checkStatus.textContent = 'Проверка на роутере…';
					try {
						var res = sgRpc.checked(await sgRpc.calls.checkUrl(u));
						if (res.ok) {
							checkStatus.className = 'sg-pill sg-pill-ok';
							checkStatus.textContent = 'HTTP ' + res.status + (res.size_bytes != null ? (', ' + sgFmt.formatBytes(res.size_bytes)) : '');
						}
						else {
							checkStatus.className = 'sg-pill sg-pill-bad';
							checkStatus.textContent = 'HTTP ' + res.status + ' (недоступно)';
						}
					}
					catch (err) {
						checkStatus.className = 'sg-pill sg-pill-bad';
						checkStatus.textContent = err.message;
					}
					finally {
						checkBtn.disabled = false;
					}
				}
			}, ['Проверить URL']);

			var policySel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'route', selected: initPolicy === 'route' }, ['Направить в outbound (прокси / direct)']),
				el('option', { value: 'reject', selected: initPolicy === 'reject' }, ['Блокировать трафик (reject)']),
				el('option', { value: 'none', selected: initPolicy === 'none' }, ['Только подключить базу (без правила)'])
			]);
			var outboundSel = el('select', { class: 'sg-select' }, cats.allTargets.map(function(tag) {
				return el('option', { value: tag, selected: initOut === tag }, [sgFmt.displayName(tag) + ' (' + tag + ')']);
			}));
			var srcCidrIn = el('input', {
				type: 'text', class: 'sg-input sg-mono',
				placeholder: 'Все LAN-устройства (или 192.168.1.218/32)',
				value: (usage.primary?.source_ip_cidr || []).join(', ')
			});
			var lanPicker = el('select', { class: 'sg-select' }, [
				el('option', { value: '' }, ['Выбрать устройство LAN…'])
			].concat((ctx.getCachedHosts() || []).map(function(h) {
				return el('option', { value: sgFmt.normalizeCidr(h.ip) }, [(h.hostname ? h.hostname + ' — ' : '') + h.ip]);
			})));
			lanPicker.addEventListener('change', function() {
				if (!lanPicker.value) return;
				var cur = sgFmt.splitList(srcCidrIn.value);
				if (cur.indexOf(lanPicker.value) < 0) cur.push(lanPicker.value);
				srcCidrIn.value = cur.join(', ');
				lanPicker.value = '';
			});

			var fakeInit = existingTag
				? (usage.fakeip && !usage.primary?.invert)
				: (!!fakeTag && preset?.kind !== 'geoip' && initPolicy === 'route' && preset?.defPolicy !== 'direct');
			var fakeCb = el('input', { type: 'checkbox', checked: fakeInit });
			var invertCb = el('input', { type: 'checkbox', checked: !!usage.primary?.invert });

			var outField = el('div', { class: 'sg-field' }, [el('label', {}, ['Целевой outbound']), outboundSel]);
			var srcField = el('div', { class: 'sg-field' }, [
				el('label', {}, ['Ограничить LAN-устройствами (необязательно)']),
				srcCidrIn,
				(ctx.getCachedHosts() || []).length ? lanPicker : null
			].filter(Boolean));
			var invertPill = el('label', { class: 'sg-check-pill' }, [invertCb, 'Всё, кроме этой геобазы (invert)']);
			var fakePill = fakeTag ? el('label', { class: 'sg-check-pill' }, [fakeCb, 'Добавить в FakeIP DNS (' + fakeTag + ')']) : null;
			var syncVis = function() {
				outField.hidden = policySel.value !== 'route';
				srcField.hidden = policySel.value === 'none';
				invertPill.hidden = policySel.value === 'none';
				if (fakePill) {
					var inv = invertCb.checked && policySel.value !== 'none';
					fakeCb.disabled = inv || policySel.value === 'none';
					if (inv) fakeCb.checked = false;
					fakePill.hidden = policySel.value === 'none' || inv;
				}
			};
			policySel.addEventListener('change', syncVis);
			invertCb.addEventListener('change', syncVis);
			syncVis();

			var infoNotice = usage.primary?.shared
				? el('div', { class: 'sg-callout sg-callout-warn' }, [
					'Сейчас эта база входит в составное правило профиля. При сохранении для неё будет создано отдельное приоритетное правило.'
				])
				: null;

			sgDom.showModal(
				(installedRs ? 'Настроить геобазу: ' : 'Подключить геобазу: ') + (preset?.name || installedRs?.tag || 'Своя'),
				[
					preset?.desc ? el('p', { class: 'sg-muted', style: 'margin:0 0 var(--sg-sp-sm);font-size:var(--sg-text-sm);' }, [preset.desc]) : null,
					infoNotice,
					el('div', { class: 'sg-form-grid' }, [
						el('div', { class: 'sg-field' }, [el('label', {}, ['Тег базы (tag)']), tagIn]),
						el('div', { class: 'sg-field' }, [el('label', {}, ['Интервал обновления']), intSel]),
						el('div', { class: 'sg-field' }, [el('label', {}, ['Источник']), typeSel]),
						el('div', { class: 'sg-field' }, [el('label', {}, ['Формат']), fmtSel])
					]),
					el('div', { class: 'sg-field' }, [
						el('label', {}, ['URL файла .srs или локальный путь']),
						el('div', { class: 'sg-toolbar', style: 'margin-bottom:4px;' }, [urlIn, checkBtn]),
						checkStatus
					]),
					el('div', { class: 'sg-form-grid' }, [
						el('div', { class: 'sg-field' }, [el('label', {}, ['Политика маршрутизации']), policySel]),
						outField
					]),
					srcField,
					el('div', { class: 'sg-checks' }, [invertPill, fakePill].filter(Boolean))
				].filter(Boolean),
				async function(apply) {
					var next = sgProfile.configureGeobase(currentProfile(), {
						oldTag: existingTag,
						tag: tagIn.value,
						type: typeSel.value,
						format: fmtSel.value,
						url: urlIn.value,
						path: urlIn.value,
						update_interval: intSel.value,
						policy: policySel.value,
						outbound: outboundSel.value,
						source_ip_cidr: srcCidrIn.value,
						invert: invertCb.checked,
						syncFakeIp: fakeCb.checked && !invertCb.checked
					});
					await persistProfile(next, apply);
				}
			);
		}

		function openRoutingModeModal() {
			var profile = currentProfile();
			if (!profile) return;
			var cats = sgProfile.getOutboundCategories(profile);
			var summary = sgProfile.getRoutingModeSummary(profile);
			var proxyTargets = [].concat(cats.groups, cats.nodes);
			if (!proxyTargets.length) {
				sgDom.notice('Сначала добавьте прокси-узел или группу выбора', 'error');
				return;
			}

			var modeSel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'rules', selected: summary.mode === 'rules' }, ['По спискам (direct по умолчанию)']),
				el('option', { value: 'all', selected: summary.mode === 'all' }, ['Всё через прокси (без геобаз)']),
				el('option', { value: 'all_except', selected: summary.mode === 'all_except' }, ['Всё через прокси, кроме выбранных…'])
			]);
			var initProxy = !summary.isFinalDirect ? summary.finalOutbound : (cats.groups[0]?.tag || cats.nodes[0]?.tag || '');
			var proxySel = el('select', { class: 'sg-select' }, proxyTargets.map(function(o) {
				return el('option', { value: o.tag, selected: o.tag === initProxy }, [sgFmt.displayName(o.tag) + ' (' + o.tag + ')']);
			}));
			var privateCb = el('input', { type: 'checkbox', checked: summary.isFinalDirect ? true : summary.hasPrivateBypass });

			var bypassMap = new Map();
			['ru-only', 'category-ru', 'category-gov-ru', 'geoip-ru', 'geoip-private'].forEach(function(id) {
				var item = geobaseCatalog.CATALOG.find(function(x) { return x.id === id; });
				if (item) bypassMap.set(item.tag, { tag: item.tag, label: item.name, url: item.url, format: 'binary', update_interval: '1d' });
			});
			(profile.route?.rule_set || []).forEach(function(rs) {
				if (!rs || !rs.tag) return;
				if (!bypassMap.has(rs.tag))
					bypassMap.set(rs.tag, { tag: rs.tag, label: rs.tag, url: rs.url, path: rs.path, type: rs.type, format: rs.format || 'binary', update_interval: rs.update_interval });
			});

			var selectedTags = new Set(summary.directRuleSets || []);
			var bypassChecks = el('div', { class: 'sg-checks' }, Array.from(bypassMap.values()).map(function(item) {
				var cb = el('input', { type: 'checkbox', checked: selectedTags.has(item.tag) });
				cb.addEventListener('change', function() {
					if (cb.checked) selectedTags.add(item.tag); else selectedTags.delete(item.tag);
				});
				return el('label', { class: 'sg-check-pill', title: item.tag }, [cb, item.label]);
			}));
			var domainsIn = el('textarea', {
				class: 'sg-textarea', rows: 3,
				placeholder: 'gosuslugi.ru, sberbank.ru, mydomain.ru',
				value: (summary.directDomains || []).join('\n')
			});

			var proxyField = el('div', { class: 'sg-field' }, [el('label', {}, ['Целевой прокси (route.final)']), proxySel]);
			var privateWrap = el('div', { style: 'margin:6px 0 var(--sg-sp-sm);' }, [
				el('label', { class: 'sg-check-pill' }, [privateCb, 'Оставить локальные подсети напрямую (ip_is_private)'])
			]);
			var exceptBox = el('div', {}, [
				el('div', { class: 'sg-field' }, [el('label', {}, ['Напрямую (кроме) — геобазы']), bypassChecks]),
				el('div', { class: 'sg-field' }, [el('label', {}, ['Напрямую (кроме) — домены (domain_suffix)']), domainsIn])
			]);

			var syncMode = function() {
				var m = modeSel.value;
				proxyField.hidden = m === 'rules';
				privateWrap.hidden = m === 'rules';
				exceptBox.hidden = m !== 'all_except';
			};
			modeSel.addEventListener('change', syncMode);
			syncMode();

			sgDom.showModal('Режим маршрутизации (всё / кроме)', [
				el('p', { class: 'sg-muted', style: 'margin:0 0 var(--sg-sp-sm);font-size:var(--sg-text-sm);' }, [
					'Управляет глобальным маршрутом по умолчанию (route.final) и исключениями прямого доступа (direct).'
				]),
				el('div', { class: 'sg-form-grid' }, [
					el('div', { class: 'sg-field' }, [el('label', {}, ['Режим']), modeSel]),
					proxyField
				]),
				privateWrap,
				exceptBox
			], async function(apply) {
				var exceptRuleSets = Array.from(selectedTags).map(function(tag) {
					return bypassMap.get(tag) || { tag: tag };
				});
				var next = sgProfile.applyRoutingMode(currentProfile(), {
					mode: modeSel.value,
					proxyOutbound: proxySel.value,
					directTag: summary.directTag,
					keepPrivateDirect: privateCb.checked,
					exceptRuleSets: exceptRuleSets,
					exceptDomains: domainsIn.value
				});
				await persistProfile(next, apply);
			});
		}

		function openMetaCubeXBuilder() {
			var mcBase = geobaseCatalog.MC;
			var kindSel = el('select', { class: 'sg-select' }, [
				el('option', { value: 'geosite' }, ['geosite (домены сервиса / категории)']),
				el('option', { value: 'geoip' }, ['geoip (подсети IP-адресов)'])
			]);
			var slugIn = el('input', {
				type: 'text', class: 'sg-input sg-grow sg-mono',
				placeholder: 'Например: nvidia, paypal, zoom, de, ua, steam'
			});
			var preview = el('div', { class: 'sg-mono sg-muted', style: 'font-size:var(--sg-text-xs);overflow-wrap:anywhere;margin-bottom:var(--sg-sp-xs);' });
			var statusLine = el('div', { style: 'margin-bottom:var(--sg-sp-sm);' });

			var buildUrl = function() {
				var slug = slugIn.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
				return slug ? (mcBase + kindSel.value + '/' + slug + '.srs') : '';
			};
			var syncPreview = function() {
				var u = buildUrl();
				preview.textContent = u || (mcBase + kindSel.value + '/<slug>.srs');
			};
			kindSel.addEventListener('change', syncPreview);
			slugIn.addEventListener('input', syncPreview);
			syncPreview();

			var backdrop = el('div', { class: 'sg-modal-backdrop' });
			var onKey = function(ev) { if (ev.key === 'Escape') close(); };
			var close = function() {
				document.removeEventListener('keydown', onKey);
				backdrop.remove();
			};
			document.addEventListener('keydown', onKey);
			backdrop.addEventListener('click', function(ev) { if (ev.target === backdrop) close(); });

			var testBtn = el('button', {
				type: 'button', class: 'sg-btn',
				click: async function() {
					var u = buildUrl();
					if (!u) return;
					testBtn.disabled = true;
					statusLine.replaceChildren(el('span', { class: 'sg-pill' }, ['Проверка на роутере…']));
					try {
						var res = sgRpc.checked(await sgRpc.calls.checkUrl(u));
						statusLine.replaceChildren(el('span', { class: 'sg-pill ' + (res.ok ? 'sg-pill-ok' : 'sg-pill-bad') }, [
							res.ok
								? ('Найдено (HTTP ' + res.status + (res.size_bytes != null ? ', ' + sgFmt.formatBytes(res.size_bytes) : '') + ')')
								: ('Не найдено (HTTP ' + res.status + ')')
						]));
					}
					catch (err) {
						statusLine.replaceChildren(el('span', { class: 'sg-pill sg-pill-bad' }, [err.message]));
					}
					finally {
						testBtn.disabled = false;
					}
				}
			}, ['Проверить на роутере']);

			var nextBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-primary',
				click: function() {
					var slug = slugIn.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
					if (!slug) {
						sgDom.notice('Введите имя списка (slug)', 'error');
						return;
					}
					var k = kindSel.value;
					close();
					openConfigureModal({
						name: 'MetaCubeX ' + k + ':' + slug,
						kind: k,
						tag: k + '-' + slug,
						url: mcBase + k + '/' + slug + '.srs',
						defPolicy: 'route',
						desc: 'Пользовательский набор правил из репозитория MetaCubeX/meta-rules-dat.'
					}, null);
				}
			}, ['Настроить маршрутизацию']);

			var modal = el('div', { class: 'sg-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Конструктор геобаз MetaCubeX' }, [
				el('div', { class: 'sg-modal-head' }, [
					el('h3', {}, ['Конструктор геобаз MetaCubeX']),
					el('button', { type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost sg-btn-icon', 'aria-label': 'Закрыть', click: close }, [sgIcons.svgIcon('close', 16)])
				]),
				el('p', { class: 'sg-muted', style: 'margin:0 0 var(--sg-sp-sm);font-size:var(--sg-text-sm);' }, [
					'Выберите тип (geosite или geoip) и введите название списка (steam, nvidia, paypal, ua, us). Проверьте файл прямо с роутера и перейдите к маршрутизации.'
				]),
				el('div', { class: 'sg-form-grid' }, [
					el('div', { class: 'sg-field' }, [el('label', {}, ['Тип базы']), kindSel]),
					el('div', { class: 'sg-field' }, [el('label', {}, ['Имя списка (slug)']), slugIn])
				]),
				preview,
				statusLine,
				el('div', { class: 'sg-modal-foot' }, [
					el('button', { type: 'button', class: 'sg-btn sg-btn-ghost', click: close }, ['Отмена']),
					testBtn,
					nextBtn
				])
			]);
			backdrop.appendChild(modal);
			document.body.appendChild(backdrop);
		}

		function renderCard(title, subMeta, desc, installedRs, preset, profile) {
			var usage = installedRs ? sgProfile.findRuleSetUsages(profile, installedRs.tag) : null;
			var statusPill = null;
			var extraPills = [];

			if (installedRs) {
				if (!usage.primary) {
					statusPill = el('span', { class: 'sg-pill sg-pill-info', title: 'Только база' }, ['Только база']);
				}
				else if (usage.primary.action === 'reject') {
					var rejectLbl = usage.primary.invert ? 'Кроме: блок' : 'Блокировка';
					statusPill = el('span', { class: 'sg-pill sg-pill-bad', title: rejectLbl }, [rejectLbl]);
				}
				else {
					var outLbl = (usage.primary.invert ? 'Кроме: ' : '') + sgFmt.displayName(usage.primary.outbound);
					statusPill = el('span', { class: 'sg-pill sg-pill-ok', title: outLbl }, [outLbl]);
				}
				if (usage.primary?.invert)
					extraPills.push(el('span', { class: 'sg-tag', title: 'Invert' }, ['Invert']));
				if (usage.fakeip)
					extraPills.push(el('span', { class: 'sg-tag', title: 'FakeIP' }, ['FakeIP']));
				if (usage.primary?.source_ip_cidr?.length) {
					var lanLbl = 'LAN: ' + usage.primary.source_ip_cidr.join(', ');
					extraPills.push(el('span', { class: 'sg-tag', title: lanLbl }, [lanLbl]));
				}
				if (installedRs.update_interval)
					extraPills.push(el('span', { class: 'sg-tag' }, ['Обн. ' + installedRs.update_interval]));
			}

			return el('article', { class: 'sg-geo-card' + (installedRs ? ' installed' : '') }, [
				el('div', { style: 'display:flex;flex-direction:column;gap:6px;min-width:0;' }, [
					el('div', { class: 'sg-host-top' }, [
						el('div', { style: 'min-width:0;flex:1 1 140px;' }, [
							el('div', { class: 'sg-geo-title', title: title }, [title]),
							el('div', { class: 'sg-geo-sub' }, subMeta)
						]),
						statusPill
					].filter(Boolean)),
					desc ? el('div', { class: 'sg-geo-desc', title: desc }, [desc]) : null,
					installedRs ? el('div', { class: 'sg-inline-meta', style: 'min-width:0;' }, [
						el('span', { class: 'sg-tag sg-mono', title: installedRs.tag }, [installedRs.tag])
					].concat(extraPills)) : null
				].filter(Boolean)),
				el('div', { class: 'sg-host-actions' + (installedRs ? '' : ' is-uninstalled') }, [
					installedRs ? el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger',
						click: async function() {
							try { await persistProfile(sgProfile.removeGeobase(currentProfile(), installedRs.tag), false); }
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, [sgIcons.svgIcon('trash', 13), 'Удалить']) : null,
					el('button', {
						type: 'button',
						class: 'sg-btn sg-btn-sm',
						click: function() { openConfigureModal(preset, installedRs); }
					}, [installedRs ? 'Настроить' : 'Подключить'])
				].filter(Boolean))
			]);
		}

		function render() {
			var profile = currentProfile();
			if (!profile) {
				wrap.replaceChildren(el('div', { class: 'sg-empty' }, ['Загрузка профиля роутера…']));
				return;
			}
			var installedList = profile.route?.rule_set || [];
			var q = searchQuery.trim().toLowerCase();
			var matchedTags = new Set();
			var cards = [];

			var installedCards = [];
			var availableCards = [];

			geobaseCatalog.CATALOG.forEach(function(item) {
				var inst = findInstalledMatch(profile, item);
				if (inst) matchedTags.add(inst.tag);

				if (activeCat === 'installed' && !inst) return;
				if (activeCat !== 'all' && activeCat !== 'installed' && item.cat !== activeCat) return;
				if (q) {
					var hay = (item.name + ' ' + item.tag + ' ' + item.desc + ' ' + item.src + ' ' + item.kind + ' ' + (inst?.tag || '')).toLowerCase();
					if (hay.indexOf(q) < 0) return;
				}
				var card = renderCard(
					item.name,
					[el('span', { class: 'sg-tag' }, [item.kind]), el('span', { class: 'sg-tag' }, [item.src]), el('span', { class: 'sg-muted' }, [geobaseCatalog.catLabel(item.cat)])],
					item.desc,
					inst,
					item,
					profile
				);
				if (inst) installedCards.push(card);
				else availableCards.push(card);
			});

			if (activeCat === 'all' || activeCat === 'installed') {
				installedList.forEach(function(rs) {
					if (matchedTags.has(rs.tag)) return;
					if (q && (rs.tag + ' ' + (rs.url || rs.path || '')).toLowerCase().indexOf(q) < 0) return;
					installedCards.push(renderCard(
						rs.tag,
						[el('span', { class: 'sg-tag' }, [rs.format || 'binary']), el('span', { class: 'sg-tag' }, ['Профиль'])],
						rs.url || rs.path || '',
						rs,
						{ name: rs.tag, url: rs.url || rs.path, defPolicy: 'route' },
						profile
					));
				});
			}

			cards = installedCards.concat(availableCards);

			var toolbar = el('div', { class: 'sg-toolbar' }, [
				el('input', {
					type: 'search', class: 'sg-input sg-grow',
					'data-sg-focus': 'geo-search',
					'aria-label': 'Поиск геобазы',
					placeholder: 'Поиск геобазы (steam, discord, games, ru, geoip…)',
					value: searchQuery,
					input: function(ev) { searchQuery = ev.target.value; render(); }
				}),
				el('button', {
					type: 'button', class: 'sg-btn',
					click: openMetaCubeXBuilder
				}, [sgIcons.svgIcon('sliders', 14), 'Конструктор MetaCubeX']),
				el('button', {
					type: 'button', class: 'sg-btn sg-btn-primary',
					click: function() { openConfigureModal(null, null); }
				}, [sgIcons.svgIcon('plus', 14), 'Своя геобаза (.srs)'])
			]);

			var catBar = el('div', { class: 'sg-cat-bar' }, geobaseCatalog.CATEGORIES.map(function(c) {
				var label = c[1];
				if (c[0] === 'installed') label += ' (' + installedList.length + ')';
				return el('button', {
					type: 'button',
					class: 'sg-cat-pill' + (activeCat === c[0] ? ' active' : ''),
					click: function() { activeCat = c[0]; render(); }
				}, [label]);
			}));

			var summary = sgProfile.getRoutingModeSummary(profile);
			var modeText = summary.mode === 'rules'
				? 'По спискам (direct)'
				: ((summary.mode === 'all_except' ? 'Всё, кроме… ' : 'Всё через прокси: ') + sgFmt.displayName(summary.finalOutbound));
			var modeCls = summary.mode === 'rules' ? 'sg-pill-info' : 'sg-pill-ok';
			var modeTags = [];
			if (!summary.isFinalDirect && summary.hasPrivateBypass)
				modeTags.push(el('span', { class: 'sg-tag' }, ['Приватные IP напрямую']));
			summary.directRuleSets.forEach(function(tag) {
				modeTags.push(el('span', { class: 'sg-tag sg-mono' }, ['Кроме: ' + tag]));
			});
			if (summary.directDomains.length)
				modeTags.push(el('span', { class: 'sg-tag' }, ['Домены-исключения: ' + summary.directDomains.length]));

			var modeCard = el('section', { class: 'sg-mode-banner' }, [
				el('div', { style: 'display:flex;flex-direction:column;gap:6px;min-width:0;' }, [
					el('div', { class: 'sg-inline-meta', style: 'gap:8px;' }, [
						el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Режим маршрутизации']),
						el('span', { class: 'sg-pill ' + modeCls }, [modeText])
					]),
					modeTags.length
						? el('div', { class: 'sg-inline-meta' }, modeTags)
						: el('div', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, ['Трафик без совпадений в правилах идёт через: ' + sgFmt.displayName(summary.finalOutbound)])
				]),
				el('button', {
					type: 'button', class: 'sg-btn',
					click: openRoutingModeModal
				}, [sgIcons.svgIcon('sliders', 14), 'Настроить режим'])
			]);

			var grid = cards.length
				? el('div', { class: 'sg-geo-grid' }, cards)
				: el('div', { class: 'sg-empty' }, ['Подходящие геобазы не найдены. Попробуйте «Конструктор MetaCubeX» или добавьте свой URL.']);

			sgDom.replacePreservingFocus(wrap, [modeCard, toolbar, catBar, grid]);
		}

		return {
			element: wrap,
			activate: function() {
				ctx.ensureProfile().then(function() {
					if (!ctx.getCachedHosts().length) ctx.refreshHosts();
					render();
				}).catch(function(err) { sgDom.notice(err.message, 'error'); });
			},
			refresh: render
		};
	}
});
