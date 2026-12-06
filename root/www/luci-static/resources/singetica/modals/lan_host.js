'use strict';
'require baseclass';
'require singetica.core.dom as sgDom';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

function open(opts) {
	var profile = opts.profile;
	if (!profile) return;
	var hostObj = opts.hostObj;
	var existingRule = opts.existingRule;
	var cats = sgProfile.getOutboundCategories(profile);
	var ruleSets = profile.route?.rule_set || [];

	var cidrInput = el('input', {
		type: 'text', class: 'sg-input', placeholder: '192.168.1.218/32',
		value: hostObj ? sgFmt.normalizeCidr(hostObj.ip) : (existingRule?.source_ip_cidr?.[0] || '')
	});
	var initialPolicy = !existingRule ? 'default' : (existingRule.action === 'reject' ? 'reject' : 'route');
	var policySel = el('select', { class: 'sg-select' }, [
		el('option', { value: 'default', selected: initialPolicy === 'default' }, ['По общим правилам (удалить персональное правило)']),
		el('option', { value: 'route', selected: initialPolicy === 'route' }, ['Направить трафик в выбранный outbound']),
		el('option', { value: 'reject', selected: initialPolicy === 'reject' }, ['Заблокировать трафик хоста (reject)'])
	]);
	var outboundSel = el('select', { class: 'sg-select' },
		cats.allTargets.map(function(tag) {
			return el('option', {
				value: tag,
				selected: existingRule?.outbound === tag
			}, [sgFmt.displayName(tag) + ' (' + tag + ')']);
		})
	);
	var netSel = el('select', { class: 'sg-select' }, [
		el('option', { value: '', selected: !existingRule?.network }, ['TCP + UDP (весь трафик)']),
		el('option', { value: 'tcp', selected: existingRule?.network === 'tcp' }, ['Только TCP']),
		el('option', { value: 'udp', selected: existingRule?.network === 'udp' }, ['Только UDP'])
	]);
	var portsStr = []
		.concat(existingRule?.port || [])
		.concat(existingRule?.port_range || [])
		.join(', ');
	var portsInput = el('input', {
		type: 'text', class: 'sg-input', placeholder: 'Напр. 80, 443 или 1000:2000',
		value: portsStr
	});
	var domainsInput = el('textarea', {
		class: 'sg-textarea', rows: 3,
		placeholder: 'Опционально: только для доменов (через запятую или с новой строки), напр. youtube.com, discord.com',
		value: (existingRule?.domain_suffix || []).join('\n')
	});
	var selectedRs = new Set(existingRule?.rule_set || []);
	var rsChecks = el('div', { class: 'sg-checks' }, ruleSets.map(function(rs) {
		var cb = el('input', { type: 'checkbox', checked: selectedRs.has(rs.tag) });
		cb.addEventListener('change', function() {
			if (cb.checked) selectedRs.add(rs.tag); else selectedRs.delete(rs.tag);
		});
		return el('label', { class: 'sg-check-pill' }, [cb, rs.tag]);
	}));
	var invertCb = el('input', { type: 'checkbox', checked: !!existingRule?.invert });

	var outField = el('div', { class: 'sg-field' }, [el('label', {}, ['Целевой Outbound']), outboundSel]);
	var advBox = el('div', {}, [
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Протокол']), netSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Порты / диапазоны']), portsInput])
		]),
		el('div', { class: 'sg-field' }, [el('label', {}, ['Ограничить доменами (domain_suffix)']), domainsInput]),
		ruleSets.length ? el('div', { class: 'sg-field' }, [el('label', {}, ['Ограничить наборами правил (rule_set)']), rsChecks]) : null,
		el('label', { class: 'sg-check-pill' }, [invertCb, 'Инвертировать правило (invert: кроме указанных доменов/портов)'])
	].filter(Boolean));

	var syncVis = function() {
		outField.hidden = policySel.value !== 'route';
		advBox.hidden = policySel.value === 'default';
	};
	policySel.addEventListener('change', syncVis);
	syncVis();

	var title = hostObj
		? ('Настройка хоста: ' + (hostObj.hostname || hostObj.ip))
		: 'Настройка маршрутизации IP / подсети';

	sgDom.showModal(title, [
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['IP или CIDR подсеть']), cidrInput]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Политика маршрутизации']), policySel])
		]),
		outField,
		advBox
	], async function(apply) {
		var next = sgProfile.upsertLanHostRule(opts.getProfile(), {
			cidr: cidrInput.value,
			policy: policySel.value,
			outbound: outboundSel.value,
			network: netSel.value || undefined,
			ports: portsInput.value,
			domains: domainsInput.value,
			rule_set: Array.from(selectedRs),
			invert: invertCb.checked
		});
		await opts.persistProfile(next, apply);
	});
}

return baseclass.extend({ open: open });
