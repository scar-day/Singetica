'use strict';
'require baseclass';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

function openProxyNode(opts) {
	var profile = opts.profile;
	if (!profile) return;
	var existingNode = opts.existingNode;
	var isNewFromParsed = opts.isNewFromParsed;
	var preferredGroupTag = opts.preferredGroupTag;
	var cats = sgProfile.getOutboundCategories(profile);
	var node = existingNode ? sgFmt.cloneJson(existingNode) : { type: 'vless', server_port: 443 };
	var oldTag = isNewFromParsed ? null : (existingNode?.tag || null);

	var tagIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'My Server', value: node.tag || '' });
	var typeSel = el('select', { class: 'sg-select' }, ['vless', 'vmess', 'trojan', 'shadowsocks', 'hysteria2', 'socks', 'http'].map(function(t) {
		return el('option', { value: t, selected: node.type === t }, [t.toUpperCase()]);
	}));
	var serverIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'example.com или 1.2.3.4', value: node.server || '' });
	var portIn = el('input', { type: 'number', class: 'sg-input', value: node.server_port || 443 });
	var secretIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'UUID или пароль', value: node.uuid || node.password || '' });
	var flowIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'xtls-rprx-vision (для VLESS)', value: node.flow || '' });
	var methodIn = el('input', { type: 'text', class: 'sg-input', placeholder: '2022-blake3-aes-128-gcm / aes-256-gcm', value: node.method || '' });

	var tlsCb = el('input', { type: 'checkbox', checked: !!node.tls?.enabled });
	var sniIn = el('input', { type: 'text', class: 'sg-input', value: node.tls?.server_name || '' });
	var fpIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'chrome / firefox / safari', value: node.tls?.utls?.fingerprint || '' });
	var alpnIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'h2, http/1.1', value: (node.tls?.alpn || []).join(', ') });
	var insecureCb = el('input', { type: 'checkbox', checked: !!node.tls?.insecure });
	var pbkIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'Reality Public Key', value: node.tls?.reality?.public_key || '' });
	var sidIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'Reality Short ID', value: node.tls?.reality?.short_id || '' });

	var trSel = el('select', { class: 'sg-select' }, ['', 'ws', 'grpc', 'httpupgrade', 'http'].map(function(t) {
		return el('option', { value: t, selected: (node.transport?.type || '') === t }, [t || 'tcp (без транспорта)']);
	}));
	var trPathIn = el('input', { type: 'text', class: 'sg-input', value: node.transport?.path || node.transport?.service_name || '' });
	var trHostIn = el('input', { type: 'text', class: 'sg-input', value: node.transport?.headers?.Host || (Array.isArray(node.transport?.host) ? node.transport.host.join(', ') : (node.transport?.host || '')) });
	var obfsPwIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'Пароль salamander (Hysteria2)', value: node.obfs?.password || '' });

	var memberGroups = new Set();
	if (Array.isArray(opts.preserveGroups)) {
		opts.preserveGroups.forEach(function(gTag) { memberGroups.add(gTag); });
	}
	else {
		cats.groups.forEach(function(g) {
			if ((oldTag && (g.outbounds || []).indexOf(oldTag) >= 0) ||
				(!oldTag && (preferredGroupTag ? g.tag === preferredGroupTag : g === cats.groups[0])))
				memberGroups.add(g.tag);
		});
		if (!oldTag && !memberGroups.size && cats.groups.length)
			memberGroups.add(cats.groups[0].tag);
	}
	var groupChecks = el('div', { class: 'sg-checks' }, cats.groups.map(function(g) {
		var cb = el('input', { type: 'checkbox', checked: memberGroups.has(g.tag) });
		cb.addEventListener('change', function() {
			if (cb.checked) memberGroups.add(g.tag); else memberGroups.delete(g.tag);
		});
		return el('label', { class: 'sg-check-pill' }, [cb, sgFmt.displayName(g.tag)]);
	}));

	var modalHandle = null;
	var qLinkIn = el('input', {
		type: 'text', class: 'sg-input sg-grow sg-mono',
		'aria-label': 'Ссылка на прокси-узел',
		placeholder: oldTag
			? 'Обновить из ссылки: vless://, hy2://, ss://, trojan://, vmess://…'
			: 'Быстро: вставьте ссылку vless://, hy2://, ss://, trojan://, vmess://…'
	});
	var quickLinkBar = el('div', { class: 'sg-toolbar', style: 'padding-bottom:var(--sg-sp-sm);border-bottom:1px solid var(--sg-border);' }, [
		qLinkIn,
		el('button', {
			type: 'button', class: 'sg-btn sg-btn-sm',
			click: async function() {
				var lnk = qLinkIn.value.trim();
				if (!lnk) return;
				try {
					var res = sgRpc.checked(await sgRpc.calls.parseLink(lnk));
					var nextNode = res.node;
					if (oldTag) nextNode.tag = oldTag;
					if (modalHandle) modalHandle.close();
					openProxyNode({
						profile: opts.getProfile(),
						existingNode: nextNode,
						isNewFromParsed: !oldTag,
						preferredGroupTag: preferredGroupTag,
						preserveGroups: Array.from(memberGroups),
						getProfile: opts.getProfile,
						persistProfile: opts.persistProfile
					});
				}
				catch (err) { sgDom.notice(err.message, 'error'); }
			}
		}, [oldTag ? 'Обновить из ссылки' : 'Разобрать ссылку'])
	]);

	modalHandle = sgDom.showModal(oldTag ? ('Редактировать узел: ' + sgFmt.displayName(oldTag)) : 'Новый прокси-хост', [
		quickLinkBar,
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Имя узла (tag)']), tagIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Протокол']), typeSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Сервер (хост/IP)']), serverIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Порт']), portIn])
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['UUID / Пароль']), secretIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Flow (VLESS)']), flowIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Метод (Shadowsocks)']), methodIn])
		]),
		el('div', { class: 'sg-checks', style: 'margin: 6px 0 10px;' }, [
			el('label', { class: 'sg-check-pill' }, [tlsCb, 'Включить TLS']),
			el('label', { class: 'sg-check-pill' }, [insecureCb, 'Allow Insecure'])
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['SNI (server_name)']), sniIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['uTLS fingerprint']), fpIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['ALPN']), alpnIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Reality Public Key']), pbkIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Reality Short ID']), sidIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Hysteria2 Obfs (salamander)']), obfsPwIn])
		]),
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Транспорт']), trSel]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Path / Service Name']), trPathIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Host header']), trHostIn])
		]),
		cats.groups.length ? el('div', { class: 'sg-field' }, [el('label', {}, ['Добавить в группы']), groupChecks]) : null
	].filter(Boolean), async function(apply) {
		var t = typeSel.value;
		var out = {
			type: t,
			tag: tagIn.value.trim(),
			server: serverIn.value.trim(),
			server_port: Number(portIn.value)
		};
		if (!out.tag || !out.server || !(out.server_port > 0 && out.server_port <= 65535))
			throw new Error('Заполните корректные tag, server и port');
		if (t === 'vless' || t === 'vmess') {
			out.uuid = secretIn.value.trim();
			if (t === 'vless' && flowIn.value.trim()) out.flow = flowIn.value.trim();
			if (t === 'vmess') out.security = node.security || 'auto';
		}
		else if (t === 'shadowsocks') {
			out.method = methodIn.value.trim() || 'aes-256-gcm';
			out.password = secretIn.value.trim();
		}
		else {
			if (secretIn.value.trim()) out.password = secretIn.value.trim();
		}

		if (t === 'hysteria2' && obfsPwIn.value.trim())
			out.obfs = { type: 'salamander', password: obfsPwIn.value.trim() };

		if (tlsCb.checked || pbkIn.value.trim()) {
			out.tls = { enabled: true };
			if (sniIn.value.trim()) out.tls.server_name = sniIn.value.trim();
			if (insecureCb.checked) out.tls.insecure = true;
			var alpn = sgFmt.splitList(alpnIn.value);
			if (alpn.length) out.tls.alpn = alpn;
			if (fpIn.value.trim() || pbkIn.value.trim())
				out.tls.utls = { enabled: true, fingerprint: fpIn.value.trim() || 'chrome' };
			if (pbkIn.value.trim())
				out.tls.reality = { enabled: true, public_key: pbkIn.value.trim(), short_id: sidIn.value.trim() };
		}

		if (trSel.value) {
			var tr = { type: trSel.value };
			if (trSel.value === 'grpc') tr.service_name = trPathIn.value.trim();
			else tr.path = trPathIn.value.trim() || '/';
			if (trHostIn.value.trim()) {
				if (trSel.value === 'ws') tr.headers = { Host: trHostIn.value.trim() };
				else if (trSel.value === 'http') tr.host = sgFmt.splitList(trHostIn.value);
				else tr.host = trHostIn.value.trim();
			}
			out.transport = tr;
		}

		var next = sgProfile.upsertProxyNode(opts.getProfile(), oldTag, out, Array.from(memberGroups));
		await opts.persistProfile(next, apply);
	});
}

function openGroup(opts) {
	var profile = opts.profile;
	var existingGroup = opts.existingGroup;
	var cats = sgProfile.getOutboundCategories(profile);
	var g = existingGroup || { type: 'selector', tag: '', outbounds: [] };
	var tagIn = el('input', { type: 'text', class: 'sg-input', placeholder: 'my-group', value: g.tag || '' });
	var typeSel = el('select', { class: 'sg-select' }, [
		el('option', { value: 'selector', selected: g.type === 'selector' }, ['Selector (ручной выбор)']),
		el('option', { value: 'urltest', selected: g.type === 'urltest' }, ['URLTest (автовыбор по задержке)'])
	]);
	var urlIn = el('input', { type: 'text', class: 'sg-input', value: g.url || 'https://cp.cloudflare.com/generate_204' });
	var intIn = el('input', { type: 'text', class: 'sg-input', value: g.interval || '5m' });
	var selectedNodes = new Set(g.outbounds || []);
	var candidates = [].concat(cats.nodes, cats.directs).map(function(o) { return o.tag; });
	var checks = el('div', { class: 'sg-checks' }, candidates.map(function(tag) {
		var cb = el('input', { type: 'checkbox', checked: selectedNodes.has(tag) });
		cb.addEventListener('change', function() {
			if (cb.checked) selectedNodes.add(tag); else selectedNodes.delete(tag);
		});
		return el('label', { class: 'sg-check-pill' }, [cb, sgFmt.displayName(tag)]);
	}));

	var utFields = el('div', { class: 'sg-form-grid' }, [
		el('div', { class: 'sg-field' }, [el('label', {}, ['URL проверки']), urlIn]),
		el('div', { class: 'sg-field' }, [el('label', {}, ['Интервал']), intIn])
	]);
	var syncUt = function() { utFields.hidden = typeSel.value !== 'urltest'; };
	typeSel.addEventListener('change', syncUt);
	syncUt();

	sgDom.showModal(existingGroup ? ('Изменить группу: ' + sgFmt.displayName(existingGroup.tag)) : 'Новая группа', [
		el('div', { class: 'sg-form-grid' }, [
			el('div', { class: 'sg-field' }, [el('label', {}, ['Имя группы (tag)']), tagIn]),
			el('div', { class: 'sg-field' }, [el('label', {}, ['Тип']), typeSel])
		]),
		utFields,
		el('div', { class: 'sg-field' }, [el('label', {}, ['Узлы в группе']), checks])
	], async function(apply) {
		var list = Array.from(selectedNodes);
		if (!tagIn.value.trim() || !list.length)
			throw new Error('Укажите имя группы и выберите хотя бы один узел');
		var obj = { type: typeSel.value, tag: tagIn.value.trim(), outbounds: list };
		if (typeSel.value === 'selector')
			obj.default = (g.default && list.indexOf(g.default) >= 0) ? g.default : list[0];
		else {
			obj.url = urlIn.value.trim() || 'https://cp.cloudflare.com/generate_204';
			obj.interval = intIn.value.trim() || '5m';
		}
		await opts.persistProfile(sgProfile.upsertGroup(opts.getProfile(), existingGroup?.tag, obj), apply);
	});
}

return baseclass.extend({
	openProxyNode: openProxyNode,
	openGroup: openGroup
});
