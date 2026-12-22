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
		var wrap = el('div');
		var loadedConfig = '';
		var loadedSub = '';
		var loadedMasquerade = null;
		var masqOpen = false;
		var subUrlVisible = false;

		var subUrlInput = el('input', {
			type: 'password', class: 'sg-input sg-grow sg-mono', autocomplete: 'off',
			'aria-label': 'URL подписки',
			placeholder: 'https://…', spellcheck: 'false'
		});
		var subUrlEyeBtn = el('button', {
			type: 'button', class: 'sg-btn sg-btn-icon sg-proxy-view-btn',
			title: 'Показать или скрыть ссылку',
			'aria-label': 'Показать или скрыть ссылку',
			click: function() {
				subUrlVisible = !subUrlVisible;
				subUrlInput.type = subUrlVisible ? 'text' : 'password';
				subUrlEyeBtn.replaceChildren(sgIcons.svgIcon(subUrlVisible ? 'eyeOff' : 'eye', 16));
			}
		}, [sgIcons.svgIcon('eye', 16)]);
		var applyAfterCb = el('input', { type: 'checkbox', checked: true });
		var subGroupInput = el('input', {
			type: 'text', class: 'sg-input', style: 'width:190px;',
			'aria-label': 'Имя группы',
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
		var masqDetailsBox = el('div', { class: 'sg-disclosure', hidden: true });
		var subCheckBox = el('div', { style: 'margin-top:var(--sg-sp-sm);', hidden: true });
		var masqToggleBtn = el('button', { type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost' });

		function syncMasqToggle() {
			masqDetailsBox.hidden = !masqOpen;
			masqToggleBtn.replaceChildren('UA и HWID', sgIcons.svgIcon(masqOpen ? 'chevronUp' : 'chevronDown', 13));
		}

		masqToggleBtn.addEventListener('click', function() {
			masqOpen = !masqOpen;
			syncMasqToggle();
		});

		masqPresetSel.addEventListener('change', function() {
			var p = subPresets.SUB_PRESETS.find(function(x) { return x.id === masqPresetSel.value; });
			if (!p) return;
			if (p.id === 'custom') {
				masqOpen = true;
				syncMasqToggle();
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
				el('div', { style: 'margin-bottom:var(--sg-sp-xs);' }, [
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
			syncMasqToggle();

			var subCard = el('section', { class: 'sg-panel sg-section-gap' }, [
				el('div', { class: 'sg-panel-head' }, [el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['Импорт и обновление подписки'])]),
				el('div', { class: 'sg-toolbar' }, [
					el('div', { style: 'display:flex;align-items:center;gap:var(--sg-sp-xs);flex:1 1 260px;min-width:0;' }, [subUrlInput, subUrlEyeBtn]),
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
										'HTTP ' + res.status + (res.latency_ms != null ? (', ' + res.latency_ms + ' мс') : '')
									]),
									res.size_bytes != null ? el('span', { class: 'sg-pill sg-num' }, [sgFmt.formatBytes(res.size_bytes)]) : null,
									el('span', { class: 'sg-pill ' + (res.hosts_count > 0 ? 'sg-pill-ok' : 'sg-pill-warn') }, [
										'Прокси-хостов: ' + res.hosts_count + (res.skipped ? (' (' + skipSummary(res.skipped, res.skipped_reasons) + ')') : '')
									]),
									res.userinfo ? el('span', { class: 'sg-pill sg-mono' }, [res.userinfo]) : null
								].filter(Boolean);
								var nodes = [el('div', { class: 'sg-inline-meta', style: 'margin-bottom:var(--sg-sp-xs);gap:6px;' }, badges)];
								if (res.hosts && res.hosts.length) {
									nodes.push(el('div', { class: 'sg-inline-meta' }, res.hosts.map(function(h) {
										return el('span', { class: 'sg-tag sg-mono', title: h.server + ':' + h.port }, [
											sgFmt.displayName(h.tag) + ' (' + h.type + ', ' + h.server + ')'
										]);
									})));
								}
								else {
									nodes.push(el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, [
										res.parse_error || 'Список прокси не получен. Попробуйте выбрать другую маскировку клиента (Happ / INCY / Hiddify).'
									]));
								}
								subCheckBox.replaceChildren.apply(subCheckBox, nodes);
							}
							catch (err) {
								subCheckBox.replaceChildren(el('span', { class: 'sg-pill sg-pill-bad' }, [err.message]));
							}
						}
					}, [sgIcons.svgIcon('ping', 14), 'Проверить']),
					el('button', {
						type: 'button', class: 'sg-btn sg-btn-primary',
						click: async function() {
							try {
								await ctx.ensureProfile();
								if (jsonArea.value !== loadedConfig)
									throw new Error('Сначала сохраните несохранённые правки в JSON-редакторе');
								await saveInlineMasquerade();
								var res = sgRpc.checked(await sgRpc.calls.subscribe(subUrlInput.value.trim(), subGroupInput.value.trim()));
								await ctx.reloadProfile();
								var restarted = false;
								if (applyAfterCb.checked && ctx.getStatus().running) {
									sgRpc.checked(await sgRpc.calls.service('restart'));
									await new Promise(function(resolve) { setTimeout(resolve, 600); });
									restarted = true;
								}
								await ctx.refreshStatus();
								var skipSubNote = skipSummary(res.skipped, res.skipped_reasons);
								sgDom.notice(
									'Загружено серверов: ' + res.imported +
									(skipSubNote ? ('. ' + skipSubNote[0].toUpperCase() + skipSubNote.slice(1)) : '') +
									' (' + (res.group || 'sub-selection') + ')' +
									(restarted ? '. Ядро перезапущено.' : '')
								);
							}
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, [sgIcons.svgIcon('sync', 14), 'Обновить подписку'])
				]),
				el('div', { class: 'sg-toolbar', style: 'margin-bottom:4px;' }, [
					el('span', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, ['Маскировка под клиент:']),
					masqPresetSel,
					masqToggleBtn,
					el('label', { class: 'sg-check-pill', style: 'margin-left:auto;' }, [applyAfterCb, 'Применить сразу'])
				]),
				masqDetailsBox,
				subCheckBox,
				el('p', { class: 'sg-muted', style: 'margin-top:var(--sg-sp-xs);font-size:var(--sg-text-xs);' }, [
					'Поддерживаются VLESS, VMess, Trojan, Shadowsocks, Hysteria2 (plain/Base64) и JSON sing-box. Выбранный клиент и HWID передаются при загрузке.'
				])
			]);

			var jsonCard = el('section', { class: 'sg-panel' }, [
				el('div', { class: 'sg-panel-head' }, [
					el('h2', { style: 'font-size:var(--sg-text-base);font-weight:600;' }, ['JSON-профиль sing-box']),
					el('div', { class: 'sg-inline-meta', style: 'gap:6px;' }, [
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
							click: function() {
								try {
									jsonArea.value = JSON.stringify(JSON.parse(jsonArea.value), null, 2);
								}
								catch (e) { sgDom.notice('Ошибка синтаксиса JSON: ' + e.message, 'error'); }
							}
						}, [sgIcons.svgIcon('code', 13), 'Форматировать']),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
							click: function() {
								var blob = new Blob([jsonArea.value], { type: 'application/json' });
								var a = document.createElement('a');
								a.href = URL.createObjectURL(blob);
								a.download = 'singetica-profile.json';
								a.click();
								URL.revokeObjectURL(a.href);
							}
						}, [sgIcons.svgIcon('download', 13), 'Скачать .json']),
						el('button', {
							type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost',
							click: function() { fileInput.click(); }
						}, [sgIcons.svgIcon('upload', 13), 'Загрузить файл']),
						fileInput
					])
				]),
				el('p', { class: 'sg-muted', style: 'margin-bottom:var(--sg-sp-xs);font-size:var(--sg-text-xs);' }, [
					'Перед сохранением выполняется проверка sing-box check. Крупные профили загружаются частями автоматически.'
				]),
				jsonArea,
				el('div', { style: 'display:flex;gap:8px;margin-top:var(--sg-sp-sm);justify-content:flex-end;' }, [
					el('button', {
						type: 'button', class: 'sg-btn',
						click: async function() {
							try {
								await sgRpc.saveConfig(jsonArea.value);
								sgDom.notice('Профиль проверен и сохранён. Нажмите «Применить» вверху для запуска.');
								await ctx.reloadProfile();
								await ctx.refreshStatus();
							}
							catch (err) { sgDom.notice(err.message, 'error'); }
						}
					}, [sgIcons.svgIcon('check', 14), 'Проверить и сохранить'])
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
