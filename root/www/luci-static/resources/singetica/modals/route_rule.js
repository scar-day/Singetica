'use strict';
'require baseclass';
'require singetica.core.dom as sgDom';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

function openDomainRule(opts) {
	var profile = opts.profile;
	if (!profile) return;
	var editIndex = opts.editIndex;
	var prefill = opts.prefill;
	var hostsData = opts.hostsData || [];
	var cats = sgProfile.getOutboundCategories(profile);
	var ruleSets = profile.route?.rule_set || [];
	var rule = editIndex >= 0 ? (profile.route?.rules?.[editIndex] || {}) : (prefill || {});
	var fakeTag = sgProfile.findFakeIpServer(profile);

	var domainSuffix = el('textarea', {
		class: 'sg-textarea', rows: 2, placeholder: 'youtube.com, googlevideo.com',
		value: (rule.domain_suffix || []).join('\n')
	});
	var domainExact = el('textarea', {
		class: 'sg-textarea', rows: 2, placeholder: 'Точные домены (через запятую или с новой строки)',
		value: (rule.domain || []).join('\n')
	});
	var domainKeyword = el('input', {
		type: 'text', class: 'sg-input', placeholder: 'Ключевые слова (через запятую)',
		value: (rule.domain_keyword || []).join(', ')
	});
	var domainRegex = el('input', {
		type: 'text', class: 'sg-input', placeholder: 'Регулярное выражение, напр. ^.*\\.googlevideo\\.com$',
		value: Array.isArray(rule.domain_regex) ? rule.domain_regex[0] : (rule.domain_regex || '')
	});
	var ipCidr = el('textarea', {
		class: 'sg-textarea', rows: 2, placeholder: '1.1.1.1/32, 104.18.0.0/16',
		value: (rule.ip_cidr || []).join('\n')
	});
	var sourceCidr = el('input', {
		type: 'text', class: 'sg-input', placeholder: 'Необязательно: 192.168.1.218/32',
		value: (rule.source_ip_cidr || []).join(', ')
	});
	var lanPicker = el('select', { class: 'sg-select' }, [
		el('option', { value: '' }, ['+ Добавить LAN-устройство...'])
	].concat(hostsData.map(function(h) {
		return el('option', { value: sgFmt.normalizeCidr(h.ip) }, [
			(h.hostname ? h.hostname + ' — ' : '') + h.ip
		]);
	})));
	lanPicker.addEventListener('change', function() {
		if (!lanPicker.value) return;
		var cur = sgFmt.splitList(sourceCidr.value);
		if (cur.indexOf(lanPicker.value) < 0) cur.push(lanPicker.value);
		sourceCidr.value = cur.join(', ');
		lanPicker.value = '';
	});

	var portsInput = el('input', {
		type: 'text', class: 'sg-input', placeholder: '80, 443, 1000:2000',
		value: [].concat(rule.port || []).concat(rule.port_range || []).join(', ')
	});
	var netSel = el('select', { class: 'sg-select' }, [
		el('option', { value: '', selected: !rule.network }, ['Любой (TCP/UDP)']),
		el('option', { value: 'tcp', selected: rule.network === 'tcp' }, ['TCP']),
		el('option', { value: 'udp', selected: rule.network === 'udp' }, ['UDP'])
	]);
	var protoInput = el('input', {
		type: 'text', class: 'sg-input', placeholder: 'quic, bittorrent, tls, http',
		value: Array.isArray(rule.protocol) ? rule.protocol.join(', ') : (rule.protocol || '')
	});

	var actionInit = rule.action || (rule.outbound ? 'route' : 'route');
	var actionSel = el('select', { class: 'sg-select' }, [
		el('option', { value: 'route', selected: actionInit === 'route' }, ['Маршрутизировать (route)']),
		el('option', { value: 'reject', selected: actionInit === 'reject' }, ['Заблокировать (reject)']),
		el('option', { value: 'route-options', selected: actionInit === 'route-options' }, ['Переопределить адрес/порт (route-options)'])
	]);
	var outboundSel = el('select', { class: 'sg-select' }, cats.allTargets.map(function(tag) {
		return el('option', { value: tag, selected: rule.outbound === tag }, [sgFmt.displayName(tag) + ' (' + tag + ')']);
	}));
	var overrideAddr = el('input', { type: 'text', class: 'sg-input', value: rule.override_address || '' });
	var overridePort = el('input', { type: 'number', class: 'sg-input', value: rule.override_port || '' });

	var selectedRs = new Set(rule.rule_set || []);
	var rsChecks = el('div', { class: 'sg-checks' }, ruleSets.map(function(rs) {
		var cb = el('input', { type: 'checkbox', checked: selectedRs.has(rs.tag) });
		cb.addEventListener('change', function() {
			if (cb.checked) selectedRs.add(rs.tag); else selectedRs.delete(rs.tag);
		});
		return el('label', { class: 'sg-check-pill' }, [cb, rs.tag]);
	}));

	var invertCb = el('input', { type: 'checkbox', checked: !!rule.invert });
	var fakeIpCb = el('input', { type: 'checkbox', checked: !!fakeTag && editIndex < 0 });

	var outField = el('div', { class: 'sg-field' }, [el('label', {}, ['Outbound']), outboundSel]);
	var optFields = el('div', { class: 'sg-form-grid' }, [
		el('div', { class: 'sg-field' }, [el('label', {}, ['Override Address']), overrideAddr]),
		el('div', { class: 'sg-field' }, [el('label', {}, ['Override Port']), overridePort])
	]);
	var syncAct = function() {
		outField.hidden = actionSel.value !== 'route';
		optFields.hidden = actionSel.value !== 'route-options';
	};
	actionSel.addEventListener('change', syncAct);
	syncAct();

	sgDom.showModal(editIndex >= 0 ? ('Редактировать правило #' + (editIndex + 1)) : 'Новое правило хоста', [
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Действие']), actionSel]),
			outField
		]),
		optFields,
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Суффиксы доменов (domain_suffix)']), domainSuffix]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Точные домены (domain)']), domainExact])
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['IP / CIDR назначения (ip_cidr)']), ipCidr]),
			el('div', { class: 'sg-field' }, [
				el('label', {}, ['LAN источник (source_ip_cidr)']),
				sourceCidr,
				hostsData.length ? lanPicker : null
			].filter(Boolean))
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Ключевые слова (domain_keyword)']), domainKeyword]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Regex домена (domain_regex)']), domainRegex])
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Порты / диапазоны']), portsInput]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Сеть']), netSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Протокол (quic, tls, bittorrent)']), protoInput])
		]),
		ruleSets.length ? el('div', { class: 'sg-field' }, [el('label', {}, ['Наборы правил (rule_set)']), rsChecks]) : null,
		el('div', { class: 'sg-checks' }, [
			el('label', { class: 'sg-check-pill' }, [invertCb, 'Инвертировать совпадение (invert)']),
			fakeTag ? el('label', { class: 'sg-check-pill' }, [fakeIpCb, 'Добавить домены/наборы в FakeIP DNS (' + fakeTag + ')']) : null
		].filter(Boolean))
	].filter(Boolean), async function(apply) {
		var nextRule = { action: actionSel.value };
		var inbounds = rule.inbound || sgProfile.detectDefaultInbounds(profile);
		if (inbounds.length && actionSel.value !== 'route-options') nextRule.inbound = inbounds;
		if (actionSel.value === 'route') nextRule.outbound = outboundSel.value;
		if (actionSel.value === 'route-options') {
			if (overrideAddr.value.trim()) nextRule.override_address = overrideAddr.value.trim();
			if (overridePort.value) nextRule.override_port = Number(overridePort.value);
		}

		var ds = sgFmt.splitList(domainSuffix.value);
		var dm = sgFmt.splitList(domainExact.value);
		var dk = sgFmt.splitList(domainKeyword.value);
		var ic = sgFmt.splitList(ipCidr.value).map(sgFmt.normalizeCidr);
		var sc = sgFmt.splitList(sourceCidr.value).map(sgFmt.normalizeCidr);
		var pr = sgFmt.splitList(protoInput.value);
		var pts = sgFmt.splitList(portsInput.value).map(function(p) { return /^\d+$/.test(p) ? Number(p) : p; });

		if (ds.length) nextRule.domain_suffix = ds;
		if (dm.length) nextRule.domain = dm;
		if (dk.length) nextRule.domain_keyword = dk;
		if (domainRegex.value.trim()) nextRule.domain_regex = domainRegex.value.trim();
		if (ic.length) nextRule.ip_cidr = ic;
		if (sc.length) nextRule.source_ip_cidr = sc;
		if (selectedRs.size) nextRule.rule_set = Array.from(selectedRs);
		if (netSel.value) nextRule.network = netSel.value;
		if (pr.length) nextRule.protocol = pr.length === 1 ? pr[0] : pr;
		if (pts.length) {
			var np = pts.filter(function(p) { return typeof p === 'number'; });
			var rp = pts.filter(function(p) { return typeof p === 'string'; });
			if (np.length) nextRule.port = np;
			if (rp.length) nextRule.port_range = rp;
		}
		if (invertCb.checked) nextRule.invert = true;

		var next = sgProfile.upsertRouteRule(opts.getProfile(), editIndex, nextRule, fakeTag ? fakeIpCb.checked : undefined);
		await opts.persistProfile(next, apply);
	});
}

function openRuleSet(opts) {
	var profile = opts.profile;
	var editIndex = opts.editIndex;
	var rs = editIndex >= 0 ? (profile.route?.rule_set?.[editIndex] || {}) : { type: 'remote', format: 'binary', update_interval: '1d' };
	var tagIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'youtube-rules', value: rs.tag || '' });
	var typeSel = el('select', { class: 'sg-select' }, [
		el('option', { value: 'remote', selected: (rs.type || 'remote') === 'remote' }, ['Удалённый (remote URL)']),
		el('option', { value: 'local', selected: rs.type === 'local' }, ['Локальный файл (local)'])
	]);
	var fmtSel = el('select', { class: 'sg-select' }, [
		el('option', { value: 'binary', selected: (rs.format || 'binary') === 'binary' }, ['binary (.srs)']),
		el('option', { value: 'source', selected: rs.format === 'source' }, ['source (.json)'])
	]);
	var urlIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'https://.../list.srs', value: rs.url || rs.path || '' });
	var intIn = el('input', { type: 'text', class: 'sg-input', placeholder: '1d', value: rs.update_interval || '1d' });

	sgDom.showModal(editIndex >= 0 ? 'Изменить набор правил' : 'Добавить набор правил (.srs)', [
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Тег (tag)']), tagIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Тип']), typeSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Формат']), fmtSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Интервал обновления']), intIn])
		]),
		el('div', { class: 'sg-field' }, [el('label', {}, ['URL или путь к файлу']), urlIn])
	], async function(apply) {
		var tag = tagIn.value.trim();
		var loc = urlIn.value.trim();
		if (!tag || !loc) throw new Error('Укажите тег и URL/путь');
		var obj = { tag: tag, type: typeSel.value, format: fmtSel.value };
		if (typeSel.value === 'remote') {
			obj.url = loc;
			if (intIn.value.trim()) obj.update_interval = intIn.value.trim();
			if (profile.http_clients?.length) obj.http_client = profile.http_clients[0].tag;
		}
		else {
			obj.path = loc;
		}
		await opts.persistProfile(sgProfile.upsertRuleSet(opts.getProfile(), editIndex, obj), apply);
	});
}

return baseclass.extend({
	openDomainRule: openDomainRule,
	openRuleSet: openRuleSet
});
