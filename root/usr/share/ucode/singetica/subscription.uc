'use strict';

function decode(value) {
	return replace(value ?? '', /%[[:xdigit:]]{2}/g,
		character => chr(int(substr(character, 1), 16)));
}

function unbase64(value) {
	value = replace(replace(replace(value, /[[:space:]]+/g, ''), /-/g, '+'), /_/g, '/');
	while (length(value) % 4)
		value += '=';
	return b64dec(value);
}

function query(value) {
	const entries = {};
	for (let entry in split(value ?? '', '&')) {
		const separator = index(entry, '=');
		if (separator >= 0)
			entries[decode(substr(entry, 0, separator))] = decode(substr(entry, separator + 1));
	}
	return entries;
}

function isValidServerHost(host) {
	if (type(host) != 'string')
		return false;
	const h = trim(host);
	if (!length(h) || length(h) > 253)
		return false;
	const low = lc(h);
	if (low == 'localhost' || low == '::' || low == '::1' || match(low, /^0+$/))
		return false;
	if (index(h, ':') >= 0) {
		if (!match(h, /^[0-9A-Fa-f:]+$/) || index(h, ':::') >= 0)
			return false;
		const nonZero = replace(low, /[0:]/g, '');
		if (!length(nonZero) || nonZero == '1')
			return false;
		return true;
	}
	if (match(h, /^[0-9.]+$/)) {
		const parts = split(h, '.');
		if (length(parts) != 4)
			return false;
		const octs = [];
		for (let p in parts) {
			if (!length(p) || length(p) > 3 || (length(p) > 1 && substr(p, 0, 1) == '0'))
				return false;
			const n = int(p);
			if (n < 0 || n > 255)
				return false;
			push(octs, n);
		}
		const a = octs[0], b = octs[1];
		if (a == 0 || a == 127 || a >= 224 || (a == 169 && b == 254))
			return false;
		return true;
	}
	if (index(h, '.') <= 0)
		return false;
	const labels = split(h, '.');
	for (let lbl in labels) {
		const n = length(lbl);
		if (n < 1 || n > 63)
			return false;
		if (n == 1 && !match(lbl, /^[A-Za-z0-9]$/))
			return false;
		if (n > 1 && !match(lbl, /^[A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9]$/))
			return false;
	}
	return true;
}

function endpoint(value) {
	const matchAddress = match(value, /^(\[([^]]+)\]|([^:/?#@]+)):([0-9]+)\/?$/);
	if (!matchAddress || int(matchAddress[4]) < 1 || int(matchAddress[4]) > 65535)
		die('Некорректный адрес сервера');
	const server = matchAddress[2] ?? matchAddress[3];
	if (!isValidServerHost(server))
		die('Недопустимый адрес сервера (127.0.0.1 / 0.0.0.0 / некорректный хост)');
	return { server, server_port: int(matchAddress[4]) };
}

function transport(node, kind, path, host, service) {
	switch (lc(trim(kind ?? ''))) {
	case '': case 'tcp': case 'raw': case 'none':
		return;
	case 'ws':
		node.transport = { type: 'ws', path: path || '/' };
		if (host)
			node.transport.headers = { Host: host };
		return;
	case 'grpc':
		node.transport = { type: 'grpc', service_name: service || path || '' };
		return;
	case 'httpupgrade':
		node.transport = { type: 'httpupgrade', path: path || '/', host: host || '' };
		return;
	case 'http': case 'h2':
		node.transport = { type: 'http', path: path || '/', host: host ? split(host, ',') : [] };
		return;
	case 'xhttp': case 'splithttp':
		die('Транспорт XHTTP не поддерживается sing-box');
	default:
		die('Неподдерживаемый транспорт');
	}
}

function normalizeRealityPublicKey(pbk) {
	return replace(replace(replace(trim(pbk ?? ''), /[[:space:]=]+/g, ''), /\+/g, '-'), /\//g, '_');
}

function validUtlsFingerprint(fp) {
	const v = lc(trim(fp ?? ''));
	const allowed = ['chrome', 'firefox', 'edge', 'safari', '360', 'qq', 'ios', 'android', 'random', 'randomized'];
	return index(allowed, v) >= 0 ? v : null;
}

function tls(node, params, fallback) {
	const security = lc(trim(params.security ?? ''));
	if (security && security != 'tls' && security != 'reality' && security != 'none')
		die('Неподдерживаемый режим TLS');
	if (security == 'none' || (!security && !fallback))
		return;
	node.tls = { enabled: true };
	if (params.sni || params.peer)
		node.tls.server_name = params.sni || params.peer;
	if (params.insecure == '1' || params.allowInsecure == '1')
		node.tls.insecure = true;
	if (params.alpn)
		node.tls.alpn = split(params.alpn, ',');
	const fp = validUtlsFingerprint(params.fp);
	if (security == 'reality') {
		const pbk = normalizeRealityPublicKey(params.pbk);
		if (!pbk)
			die('Отсутствует публичный ключ Reality');
		node.tls.utls = { enabled: true, fingerprint: fp || 'chrome' };
		node.tls.reality = { enabled: true, public_key: pbk, short_id: trim(params.sid ?? params.shortId ?? '') };
	}
	else if (fp) {
		node.tls.utls = { enabled: true, fingerprint: fp };
	}
}

function vmess(payload, label) {
	const value = json(unbase64(payload));
	if (type(value) != 'object' || !value.add || !value.id || !isValidServerHost(value.add))
		die('Некорректная ссылка VMess');
	const serverPort = int(value.port);
	if (serverPort < 1 || serverPort > 65535)
		die('Некорректный порт VMess');
	const node = {
		type: 'vmess', tag: label || value.ps || value.add, server: value.add, server_port: serverPort,
		uuid: value.id, security: value.scy || 'auto', alter_id: int(value.aid ?? 0)
	};
	tls(node, { security: value.tls == 'tls' ? 'tls' : null, sni: value.sni || value.host, fp: value.fp }, false);
	transport(node, value.net, value.path, value.host, value.path);
	return node;
}

function shadowsocks(payload, params, label) {
	let parts = match(payload, /^(.*)@([^@]+)$/);
	if (!parts)
		parts = match(unbase64(decode(payload)), /^(.*)@([^@]+)$/);
	if (!parts)
		die('Некорректная ссылка Shadowsocks');
	let credentials = decode(parts[1]);
	if (index(credentials, ':') < 0)
		credentials = unbase64(credentials);
	const separator = index(credentials, ':');
	if (separator <= 0 || params.plugin)
		die('Неподдерживаемые параметры Shadowsocks');
	const node = endpoint(parts[2]);
	node.type = 'shadowsocks';
	node.tag = label || node.server;
	node.method = substr(credentials, 0, separator);
	node.password = substr(credentials, separator + 1);
	return node;
}

function shareLink(link) {
	const matchLink = match(link, /^([a-z0-9]+):\/\/([^#]*)(#(.*))?$/);
	if (!matchLink)
		die('Некорректная ссылка');
	const kind = matchLink[1];
	const separator = index(matchLink[2], '?');
	const payload = separator < 0 ? matchLink[2] : substr(matchLink[2], 0, separator);
	const params = query(separator < 0 ? '' : substr(matchLink[2], separator + 1));
	const label = decode(matchLink[4]);
	if (kind == 'vmess')
		return vmess(payload, label);
	if (kind == 'ss')
		return shadowsocks(payload, params, label);
	if (kind != 'vless' && kind != 'trojan' && kind != 'hy2' && kind != 'hysteria2')
		die('Неподдерживаемая схема');
	const auth = match(payload, /^(.*)@([^@]+)$/);
	if (!auth || !auth[1])
		die('Отсутствуют данные подключения');
	const node = endpoint(auth[2]);
	node.type = kind == 'hy2' ? 'hysteria2' : kind;
	node.tag = label || node.server;
	if (kind == 'vless') {
		if (params.encryption && params.encryption != 'none')
			die('Неподдерживаемое шифрование VLESS');
		node.uuid = decode(auth[1]);
		let flow = trim(params.flow ?? '');
		if (flow == 'xtls-rprx-vision-udp443')
			flow = 'xtls-rprx-vision';
		if (flow && lc(flow) != 'none')
			node.flow = flow;
	}
	else {
		node.password = decode(auth[1]);
	}
	tls(node, params, kind != 'vless');
	if (node.type == 'hysteria2' && params.obfs) {
		if (params.obfs != 'salamander' || !params['obfs-password'])
			die('Неподдерживаемая обфускация Hysteria2');
		node.obfs = { type: 'salamander', password: params['obfs-password'] };
	}
	if (node.type != 'hysteria2')
		transport(node, params.type, params.path, params.host, params.serviceName || params.service_name);
	return node;
}

function subscriptionNodes(body) {
	body = trim(body);
	let candidates;
	if (match(body, /^[\[{]/)) {
		const value = json(body);
		candidates = type(value) == 'array' ? value : value.outbounds;
		if (type(candidates) != 'array')
			die('В JSON подписки нет массива outbounds');
	}
	else {
		if (index(body, '://') < 0)
			body = unbase64(body);
		candidates = split(body, '\n');
	}
	const nodes = [];
	const labels = {};
	let skipped = 0;
	const skipped_reasons = {};
	function addSkip(key) {
		skipped++;
		skipped_reasons[key] = (skipped_reasons[key] ?? 0) + 1;
	}
	for (let candidate in candidates) {
		try {
			if (type(candidate) == 'string' && !trim(candidate))
				continue;
			const node = type(candidate) == 'string' ? shareLink(trim(candidate)) : candidate;
			if (type(node) != 'object' || !node.type || !node.server || !node.server_port || !isValidServerHost(node.server)) {
				addSkip('invalid_host');
				continue;
			}
			const label = substr(replace(node.tag || node.server, /[[:cntrl:]]/g, ' '), 0, 100);
			let unique = label;
			let duplicate = 1;
			while (labels[unique])
				unique = label + ' · ' + ++duplicate;
			labels[unique] = true;
			node.tag = 'sub:' + unique;
			push(nodes, node);
		}
		catch (error) {
			const msg = type(error) == 'object' ? (error.message ?? '') : ('' + (error ?? ''));
			if (index(msg, 'XHTTP') >= 0)
				addSkip('xhttp');
			else if (index(msg, 'транспорт') >= 0)
				addSkip('transport');
			else if (index(msg, 'Недопустимый адрес') >= 0 || index(msg, 'Некорректный адрес') >= 0)
				addSkip('invalid_host');
			else if (index(msg, 'Неподдерживаемая схема') >= 0)
				addSkip('scheme');
			else
				addSkip('other');
		}
	}
	if (!length(nodes))
		die('Подписка не содержит поддерживаемых серверов');
	return { nodes, skipped, skipped_reasons };
}

export { subscriptionNodes, shareLink, isValidServerHost };
