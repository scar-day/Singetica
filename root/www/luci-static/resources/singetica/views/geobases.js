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
				sgDom.notice('Геобаза проверена (sing-box check) и сохранена. Нажмите «Применить профиль» вверху для запуска.');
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

			var checkStatus = el('span', { class: 'sg-muted', style: 'font-size:0.8rem;' });
			var checkBtn = el('button', {
				type: 'button', class: 'sg-btn sg-btn-sm',
				click: async function() {
					var u = urlIn.value.trim();
					if (!u) return;
					checkBtn.disabled = true;
					checkStatus.className = 'sg-muted';
					checkStatus.textContent = 'Проверка на роутере...';
					try {
						var res = sgRpc.checked(await sgRpc.calls.checkUrl(u));
						if (res.ok) {
							checkStatus.className = 'sg-pill sg-pill-ok';
							checkStatus.textContent = 'HTTP ' + res.status + (res.size_bytes != null ? (' · ' + sgFmt.formatBytes(res.size_bytes)) : '');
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
				el('option', { value: 'route', selected: initPolicy === 'route' }, ['Направить в Outbound (Прокси / Direct)']),
				el('option', { value: 'reject', selected: initPolicy === 'reject' }, ['Блокировать трафик (reject)']),
				el('option', { value: 'none', selected: initPolicy === 'none' }, ['Только подключить базу (без правила)'])
			]);
			var outboundSel = el('select', { class: 'sg-select' }, cats.allTargets.map(function(tag) {
				return el('option', { value: tag, selected: initOut === tag }, [sgFmt.displayName(tag) + ' (' + tag + ')']);
			}));
			var srcCidrIn = el('input', {
				type: 'text', class: 'sg-input sg-mono',
				placeholder: 'Для всех LAN-устройств (или укажите IP, напр. 192.168.1.218/32)',
				value: (usage.primary?.source_ip_cidr || []).join(', ')
			});
			var lanPicker = el('select', { class: 'sg-select' }, [
				el('option', { value: '' }, ['+ Выбрать устройство LAN...'])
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
				? usage.fakeip
				: (!!fakeTag && preset?.kind !== 'geoip' && initPolicy === 'route' && preset?.defPolicy !== 'direct');
			var fakeCb = el('input', { type: 'checkbox', checked: fakeInit });

			var outField = el('div', { class: 'sg-field' }, [el('label', {}, ['Целевой Outbound']), outboundSel]);
			var srcField = el('div', { class: 'sg-field' }, [
				el('label', {}, ['Ограничить LAN-устройствами (необязательно)']),
				srcCidrIn,
				(ctx.getCachedHosts() || []).length ? lanPicker : null
			].filter(Boolean));
			var syncVis = function() {
				outField.hidden = policySel.value !== 'route';
				srcField.hidden = policySel.value === 'none';
			};
			policySel.addEventListener('change', syncVis);
			syncVis();

			var infoNotice = usage.primary?.shared
				? el('div', { class: 'sg-pill sg-pill-warn', style: 'margin-bottom:10px;white-space:normal;' }, [
					'Сейчас эта база входит в составное правило профиля. При сохранении для неё будет создано отдельное приоритетное правило.'
				])
				: null;

			sgDom.showModal(
				(installedRs ? 'Настроить геобазу: ' : 'Подключить геобазу: ') + (preset?.name || installedRs?.tag || 'Своя'),
				[
					preset?.desc ? el('p', { class: 'sg-muted', style: 'margin:0 0 10px;' }, [preset.desc]) : null,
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
					fakeTag ? el('label', { class: 'sg-check-pill' }, [fakeCb, 'Добавить в FakeIP DNS (' + fakeTag + ')']) : null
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
						syncFakeIp: fakeCb.checked
					});
					await persistProfile(next, apply);
				}
			);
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
			var preview = el('div', { class: 'sg-mono sg-muted', style: 'font-size:0.78rem;overflow-wrap:anywhere;margin-bottom:8px;' });
			var statusLine = el('div', { style: 'margin-bottom:10px;' });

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
			var close = function() { backdrop.remove(); };
			backdrop.addEventListener('click', function(ev) { if (ev.target === backdrop) close(); });

			var testBtn = el('button', {
				type: 'button', class: 'sg-btn',
				click: async function() {
					var u = buildUrl();
					if (!u) return;
					testBtn.disabled = true;
					statusLine.replaceChildren(el('span', { class: 'sg-pill' }, ['Проверка на роутере...']));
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
			}, ['Настроить маршрутизацию →']);

			var modal = el('div', { class: 'sg-modal', role: 'dialog', 'aria-modal': 'true' }, [
				el('div', { class: 'sg-modal-head' }, [
					el('h3', {}, ['Конструктор геобаз MetaCubeX']),
					el('button', { type: 'button', class: 'sg-btn sg-btn-sm', click: close }, ['✕'])
				]),
				el('p', { class: 'sg-muted', style: 'margin:0 0 10px;' }, [
					'Выберите тип (geosite или geoip) и введите название списка (например steam, nvidia, paypal, ua, us). Проверьте наличие файла прямо с роутера и перейдите к настройке маршрутизации.'
				]),
				el('div', { class: 'sg-form-grid' }, [
					el('div', { class: 'sg-field' }, [el('label', {}, ['Тип базы']), kindSel]),
					el('div', { class: 'sg-field' }, [el('label', {}, ['Имя списка (slug)']), slugIn])
				]),
				preview,
				statusLine,
				el('div', { class: 'sg-modal-foot' }, [
					el('button', { type: 'button', class: 'sg-btn', click: close }, ['Отмена']),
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
					statusPill = el('span', { class: 'sg-pill sg-pill-info' }, ['Только база']);
				}
				else if (usage.primary.action === 'reject') {
					statusPill = el('span', { class: 'sg-pill sg-pill-bad' }, ['Блокировка']);
				}
				else {
					statusPill = el('span', { class: 'sg-pill sg-pill-ok' }, ['→ ' + sgFmt.displayName(usage.primary.outbound)]);
				}
				if (usage.fakeip)
					extraPills.push(el('span', { class: 'sg-tag' }, ['FakeIP']));
				if (usage.primary?.source_ip_cidr?.length)
					extraPills.push(el('span', { class: 'sg-tag' }, ['LAN: ' + usage.primary.source_ip_cidr.join(', ')]));
				if (installedRs.update_interval)
					extraPills.push(el('span', { class: 'sg-tag' }, ['Обн. ' + installedRs.update_interval]));
			}

			return el('div', { class: 'sg-geo-card' + (installedRs ? ' installed' : '') }, [
				el('div', { class: 'sg-host-top' }, [
					el('div', {}, [
						el('div', { class: 'sg-geo-title' }, [title]),
						el('div', { class: 'sg-geo-sub' }, subMeta)
					]),
					statusPill
				].filter(Boolean)),
				desc ? el('div', { class: 'sg-muted', style: 'font-size:0.8rem;' }, [desc]) : null,
				installedRs ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;' }, [
					el('span', { class: 'sg-tag sg-mono' }, [installedRs.tag])
				].concat(extraPills)) : null,
				el('div', { class: 'sg-host-actions' }, [
					installedRs ? el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm sg-btn-danger',
						click: async function() {
							try { await persistProfile(sgProfile.removeGeobase(currentProfile(), installedRs.tag), false); }
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, [sgIcons.svgIcon('trash', 13), 'Удалить']) : el('span', { class: 'sg-muted', style: 'font-size:0.76rem;' }, ['Не подключена']),
					el('button', {
						type: 'button',
						class: 'sg-btn sg-btn-sm ' + (installedRs ? '' : 'sg-btn-primary'),
						click: function() { openConfigureModal(preset, installedRs); }
					}, [installedRs ? 'Настроить' : 'Подключить'])
				])
			].filter(Boolean));
		}

		function render() {
			var profile = currentProfile();
			if (!profile) {
				wrap.replaceChildren(el('div', { class: 'sg-card sg-muted' }, ['Загрузка профиля роутера...']));
				return;
			}
			var installedList = profile.route?.rule_set || [];
			var q = searchQuery.trim().toLowerCase();
			var matchedTags = new Set();
			var cards = [];

			geobaseCatalog.CATALOG.forEach(function(item) {
				var inst = findInstalledMatch(profile, item);
				if (inst) matchedTags.add(inst.tag);

				if (activeCat === 'installed' && !inst) return;
				if (activeCat !== 'all' && activeCat !== 'installed' && item.cat !== activeCat) return;
				if (q) {
					var hay = (item.name + ' ' + item.tag + ' ' + item.desc + ' ' + item.src + ' ' + item.kind + ' ' + (inst?.tag || '')).toLowerCase();
					if (hay.indexOf(q) < 0) return;
				}
				cards.push(renderCard(
					item.name,
					[el('span', { class: 'sg-tag' }, [item.kind.toUpperCase()]), el('span', { class: 'sg-tag' }, [item.src]), el('span', { class: 'sg-muted' }, [geobaseCatalog.catLabel(item.cat)])],
					item.desc,
					inst,
					item,
					profile
				));
			});

			if (activeCat === 'all' || activeCat === 'installed') {
				installedList.forEach(function(rs) {
					if (matchedTags.has(rs.tag)) return;
					if (q && (rs.tag + ' ' + (rs.url || rs.path || '')).toLowerCase().indexOf(q) < 0) return;
					cards.push(renderCard(
						rs.tag,
						[el('span', { class: 'sg-tag' }, [(rs.format || 'binary').toUpperCase()]), el('span', { class: 'sg-tag' }, ['Профиль'])],
						rs.url || rs.path || '',
						rs,
						{ name: rs.tag, url: rs.url || rs.path, defPolicy: 'route' },
						profile
					));
				});
			}

			var toolbar = el('div', { class: 'sg-toolbar' }, [
				el('input', {
					type: 'search', class: 'sg-input sg-grow',
					'data-sg-focus': 'geo-search',
					placeholder: 'Поиск геобазы (steam, discord, games, ru, geoip...)',
					value: searchQuery,
					input: function(ev) { searchQuery = ev.target.value; render(); }
				}),
				el('button', {
					type: 'button', class: 'sg-btn',
					click: openMetaCubeXBuilder
				}, [sgIcons.svgIcon('plus', 14), 'Конструктор MetaCubeX']),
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

			var grid = cards.length
				? el('div', { class: 'sg-geo-grid' }, cards)
				: el('div', { class: 'sg-card sg-muted' }, ['Подходящие геобазы не найдены. Попробуйте «Конструктор MetaCubeX» или добавьте свой URL.']);

			sgDom.replacePreservingFocus(wrap, [toolbar, catBar, grid]);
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
