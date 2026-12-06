'use strict';
'require baseclass';
'require rpc';

var calls = {
	status: rpc.declare({ object: 'luci.singetica', method: 'status', params: ['groups', 'metrics'], reject: true }),
	profile: rpc.declare({ object: 'luci.singetica', method: 'profile', reject: true }),
	stage: rpc.declare({ object: 'luci.singetica', method: 'stage', params: ['id', 'offset', 'last', 'config'], reject: true }),
	save: rpc.declare({ object: 'luci.singetica', method: 'save', params: ['config'], reject: true }),
	subscribe: rpc.declare({ object: 'luci.singetica', method: 'subscribe', params: ['url', 'group'], reject: true }),
	service: rpc.declare({ object: 'luci.singetica', method: 'service', params: ['action'], reject: true }),
	select: rpc.declare({ object: 'luci.singetica', method: 'select', params: ['group', 'node'], reject: true }),
	delay: rpc.declare({ object: 'luci.singetica', method: 'delay', params: ['node', 'url', 'timeout'], reject: true }),
	connections: rpc.declare({ object: 'luci.singetica', method: 'connections', reject: true }),
	closeConnection: rpc.declare({ object: 'luci.singetica', method: 'close_connection', params: ['id'], reject: true }),
	rules: rpc.declare({ object: 'luci.singetica', method: 'rules', reject: true }),
	hosts: rpc.declare({ object: 'luci.singetica', method: 'hosts', reject: true }),
	ping: rpc.declare({ object: 'luci.singetica', method: 'ping', params: ['target', 'count', 'timeout'], reject: true }),
	logs: rpc.declare({ object: 'luci.singetica', method: 'logs', params: ['lines'], reject: true }),
	parseLink: rpc.declare({ object: 'luci.singetica', method: 'parse_link', params: ['link'], reject: true }),
	checkUrl: rpc.declare({ object: 'luci.singetica', method: 'check_url', params: ['url', 'use_masquerade'], reject: true }),
	probeSubscription: rpc.declare({ object: 'luci.singetica', method: 'probe_subscription', params: ['url'], reject: true }),
	masquerade: rpc.declare({
		object: 'luci.singetica', method: 'masquerade',
		params: ['preset', 'user_agent', 'send_hwid', 'hwid', 'device_os', 'ver_os', 'device_model', 'utls_fp', 'apply_to_nodes'],
		reject: true
	}),
	metrics: rpc.declare({ object: 'luci.singetica', method: 'metrics', reject: true })
};

function checked(result) {
	if (!result || result.error)
		throw new Error(result?.error || 'Нет ответа от роутера');
	return result;
}

async function saveConfig(config) {
	var text = typeof config === 'string' ? config : JSON.stringify(config, null, 2);
	var encoder = new TextEncoder();
	if (encoder.encode(text).length > 786432)
		throw new Error('Профиль больше 768 КиБ');
	if (text.length <= 8192)
		return checked(await calls.save(text));
	var id = Array.from(crypto.getRandomValues(new Uint8Array(16)), function(b) {
		return b.toString(16).padStart(2, '0');
	}).join('');
	var offset = 0;
	for (var start = 0; start < text.length;) {
		var end = Math.min(text.length, start + 8192);
		if (end < text.length && text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff)
			end--;
		var part = text.slice(start, end);
		checked(await calls.stage(id, offset, end === text.length, part));
		offset += encoder.encode(part).length;
		start = end;
	}
	return { ok: true };
}

return baseclass.extend({
	calls: calls,
	checked: checked,
	saveConfig: saveConfig
});
