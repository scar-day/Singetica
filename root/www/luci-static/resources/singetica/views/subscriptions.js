'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';
'require singetica.data.presets as subPresets';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

return baseclass.extend({
	create: function(ctx) {
		var wrap = el('div');
		var loadedConfig = '';
		var loadedSub = '';
		var loadedMasquerade = null;

		var subUrlInput = el('input', {
			type: 'password', class: 'sg-input sg-grow', autocomplete: 'off',
			placeholder: 'https://...', spellcheck: 'false'
		});
		var subGroupInput = el('input', {
			type: 'text', class: 'sg-input', style: 'width:190px;',
			placeholder: 'Группа (sub-selection)', value: 'sub-selection'
		});
		var jsonArea = el('textarea', {
			class: 'sg-textarea', rows: 22, spellcheck: 'false',
			autocomplete: 'off', wrap: 'off', 'aria-label': 'JSON-профиль sing-box'
		});
		var fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
		fileInput.addEventListener('change', function() {
			var f = fileInput.files?.[0];
			if (!f) return;
			f.text().then(function(txt) { jsonArea.value = txt; });
			fileInput.value = '';
		});

		var masqPresetSel = el('select', { class: 'sg-select', 'aria-label': 'Маскировка под клиент' }, subPresets.SUB_PRESETS.map(function(p) {
			return el('option', { value: p.id }, [p.name]);
		}));

		var masqUaIn = el('input', { type: 'text', class: 'sg-input sg-mono', placeholder: 'User-Agent', value: 'sing-box 1.14.4' });
		var masqHwidCb = el('input', { type: 'checkbox' });
		var masqHwidIn = el('input', { type: 'text', class: 'sg-input sg-grow sg-mono', placeholder: 'x-hwid (Device ID)' });
		var masqOsIn = el('input', { type: 'text', class: 'sg-input sg-mono', placeholder: 'x-device-os (Android/iOS/Windows)' });
		var masqVerIn = el('input', { type: 'text', class: 'sg-input sg-mono', placeholder: 'x-ver-os (14/18.2/11)' });
		var masqModelIn = el('input', { type: 'text', class: 'sg-input sg-mono', placeholder: 'x-device-model' });
		var masqDetailsBox = el('div', { hidden: true, style: 'margin-top:10px;padding-top:10px;border-top:1px solid var(--sg-border);' });
		var subCheckBox = el('div', { style: 'margin-top:10px;', hidden: true });

		masqPresetSel.addEventListener('change', function() {
			var p = subPresets.SUB_PRESETS.find(function(x) { return x.id === masqPresetSel.value; });
			if (!p) return;
			if (p.id === 'custom') {
				masqDetailsBox.hidden = false;
				return;
			}
			masqUaIn.value = p.ua;
			masqHwidCb.checked = !!p.hwid;
			if (p.hwid && !masqHwidIn.value.trim()) masqHwidIn.value = subPresets.genHex16();
			masqOsIn.value = p.os;
			masqVerIn.value = p.ver;
			masqModelIn.value = p.model;
		});

		function sync(profileRes) {
			if (profileRes) {
				loadedSub = profileRes.subscription || '';
				loadedConfig = profileRes.config || '';
				loadedMasquerade = profileRes.masquerade || null;
			}
			if (document.activeElement !== subUrlInput)
				subUrlInput.value = loadedSub;
			if (document.activeElement !== jsonArea)
				jsonArea.value = loadedConfig;
			if (loadedMasquerade && document.activeElement !== masqUaIn && document.activeElement !== masqHwidIn) {
				var known = subPresets.SUB_PRESETS.some(function(p) { return p.id === loadedMasquerade.preset; });
				masqPresetSel.value = known ? loadedMasquerade.preset : 'custom';
				masqUaIn.value = loadedMasquerade.user_agent || 'sing-box 1.14.4';
				masqHwidCb.checked = !!loadedMasquerade.send_hwid;
				masqHwidIn.value = loadedMasquerade.hwid || '';
				masqOsIn.value = loadedMasquerade.device_os || '';
				masqVerIn.value = loadedMasquerade.ver_os || '';
				masqModelIn.value = loadedMasquerade.device_model || '';
			}
		}

		async function saveInlineMasquerade() {
			var res = sgRpc.checked(await sgRpc.calls.masquerade(
				masqPresetSel.value,
				masqUaIn.value.trim() || 'sing-box 1.14.4',
				!!masqHwidCb.checked,
				masqHwidIn.value.trim(),
				masqOsIn.value.trim(),
				masqVerIn.value.trim(),
				masqModelIn.value.trim(),
				'keep',
				false
			));
			loadedMasquerade = res.masquerade;
		}

		function buildPane() {
			masqDetailsBox.replaceChildren(
				el('div', { class: 'sg-form-grid' }, [
					el('div', { class: 'sg-field' }, [el('label', {}, ['User-Agent']), masqUaIn]),
					el('div', { class: 'sg-field' }, [el('label', {}, ['x-device-os']), masqOsIn]),
					el('div', { class: 'sg-field' }, [el('label', {}, ['x-ver-os']), masqVerIn]),
					el('div', { class: 'sg-field' }, [el('label', {}, ['x-device-model']), masqModelIn])
				]),
				el('div', { style: 'margin-bottom:8px;' }, [
					el('label', { class: 'sg-check-pill' }, [masqHwidCb, 'Отправлять HWID-заголовки (x-hwid, x-device-os, x-ver-os, x-device-model)'])
				]),
				el('div', { class: 'sg-toolbar', style: 'margin-bottom:0;' }, [
					masqHwidIn,
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { masqHwidIn.value = subPresets.genHex16(); }
					}, ['Сгенерировать HWID'])
				])
			);

			var subCard = el('div', { class: 'sg-card', style: 'margin-bottom:14px;' }, [
				el('div', { class: 'sg-card-title' }, [el('span', {}, ['Импорт подписки'])]),
				el('div', { class: 'sg-toolbar' }, [
					subUrlInput,
					subGroupInput,
					el('button', {
						type: 'button', class: 'sg-btn',
						click: async function() {
							var u = subUrlInput.value.trim();
							if (!u) { sgDom.notice('Укажите URL подписки', 'error'); return; }
							subCheckBox.hidden = false;
							subCheckBox.replaceChildren(el('span', { class: 'sg-pill' }, ['Пинг и загрузка списка хостов…']));
							try {
								await saveInlineMasquerade();
								var res = sgRpc.checked(await sgRpc.calls.probeSubscription(u));
								var badges = [
									el('span', { class: 'sg-pill ' + (res.status >= 200 && res.status < 300 ? 'sg-pill-ok' : 'sg-pill-bad') }, [
										'HTTP ' + res.status + (res.latency_ms != null ? (' · ' + res.latency_ms + ' мс') : '')
									]),
									res.size_bytes != null ? el('span', { class: 'sg-pill sg-num' }, [sgFmt.formatBytes(res.size_bytes)]) : null,
									el('span', { class: 'sg-pill ' + (res.hosts_count > 0 ? 'sg-pill-ok' : 'sg-pill-warn') }, [
										'Прокси-хостов: ' + res.hosts_count + (res.skipped ? (' (пропущено ' + res.skipped + ')') : '')
									]),
									res.userinfo ? el('span', { class: 'sg-pill sg-mono' }, [res.userinfo]) : null
								].filter(Boolean);
								var nodes = [el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;' }, badges)];
								if (res.hosts && res.hosts.length) {
									nodes.push(el('div', { style: 'display:flex;flex-wrap:wrap;gap:5px;' }, res.hosts.map(function(h) {
										return el('span', { class: 'sg-tag sg-mono', title: h.server + ':' + h.port }, [
											sgFmt.displayName(h.tag) + ' (' + h.type + ' · ' + h.server + ')'
										]);
									})));
								}
								else {
									nodes.push(el('p', { class: 'sg-muted', style: 'margin:0;font-size:0.8rem;' }, [
										res.parse_error || 'Список прокси не получен. Попробуйте выбрать другую маскировку клиента (Happ / INCY / Hiddify).'
									]));
								}
								subCheckBox.replaceChildren.apply(subCheckBox, nodes);
							}
							catch (err) {
								subCheckBox.replaceChildren(el('span', { class: 'sg-pill sg-pill-bad' }, [err.message]));
							}
						}
					}, [sgIcons.svgIcon('ping', 14), 'Пинг / Проверить']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						click: async function() {
							try {
								await ctx.ensureProfile();
								if (jsonArea.value !== loadedConfig)
									throw new Error('Сначала сохраните несохранённые правки в JSON-редакторе');
								await saveInlineMasquerade();
								var res = sgRpc.checked(await sgRpc.calls.subscribe(subUrlInput.value.trim(), subGroupInput.value.trim()));
								sgDom.notice('Загружено серверов: ' + res.imported + (res.skipped ? '. Пропущено: ' + res.skipped : '') + ' → ' + (res.group || 'sub-selection'));
								await ctx.reloadProfile();
								await ctx.refreshStatus();
							}
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, ['Загрузить подписку'])
				]),
				el('div', { class: 'sg-toolbar', style: 'margin-bottom:4px;' }, [
					el('span', { class: 'sg-muted', style: 'font-size:0.82rem;' }, ['Маскировка под клиент:']),
					masqPresetSel,
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-sm',
						click: function() { masqDetailsBox.hidden = !masqDetailsBox.hidden; }
					}, ['UA / HWID ▾'])
				]),
				masqDetailsBox,
				subCheckBox,
				el('p', { class: 'sg-muted', style: 'margin:6px 0 0;font-size:0.8rem;' }, [
					'Поддерживаются VLESS, VMess, Trojan, Shadowsocks, Hysteria2 (plain/Base64) и JSON sing-box. Выбранный клиент (Happ, INCY и др.) и HWID-заголовки передаются при загрузке подписки.'
				])
			]);

			var jsonCard = el('div', { class: 'sg-card' }, [
				el('div', { class: 'sg-card-title' }, [
					el('span', {}, ['JSON-профиль sing-box']),
					el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;' }, [
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() {
								try {
									jsonArea.value = JSON.stringify(JSON.parse(jsonArea.value), null, 2);
								}
								catch (e) { sgDom.notice('Ошибка синтаксиса JSON: ' + e.message, 'error'); }
							}
						}, ['Форматировать']),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() {
								var blob = new Blob([jsonArea.value], { type: 'application/json' });
								var a = document.createElement('a');
								a.href = URL.createObjectURL(blob);
								a.download = 'singetica-profile.json';
								a.click();
								URL.revokeObjectURL(a.href);
							}
						}, ['Скачать .json']),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm',
							click: function() { fileInput.click(); }
						}, ['Загрузить файл']),
						fileInput
					])
				]),
				el('p', { class: 'sg-muted', style: 'margin:0 0 8px;font-size:0.8rem;' }, [
					'Перед сохранением выполняется проверка sing-box check. Крупные профили загружаются частями автоматически.'
				]),
				jsonArea,
				el('div', { style: 'display:flex;gap:8px;margin-top:10px;justify-content:flex-end;' }, [
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						click: async function() {
							try {
								await sgRpc.saveConfig(jsonArea.value);
								sgDom.notice('Профиль проверен и сохранён. Нажмите «Применить профиль» для запуска.');
								await ctx.reloadProfile();
								await ctx.refreshStatus();
							}
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, ['Проверить и сохранить'])
				])
			]);

			wrap.replaceChildren(subCard, jsonCard);
		}

		buildPane();

		return {
			element: wrap,
			sync: sync,
			activate: function() {
				ctx.ensureProfile().catch(function(e) { sgDom.notice(e.message, 'error'); });
			}
		};
	}
});
