'use strict';

import { access, readfile, stat } from 'fs';
import { connect } from 'ubus';
import {
	corePath, effectiveProfile, errorMessage, execute,
	runConfig, runDir, shellQuote, state, token
} from '/usr/share/ucode/singetica/config.uc';

const bus = connect();

function quotePath(value) {
	return replace(value, /[^A-Za-z0-9._~-]/g, character => {
		let encoded = '';
		for (let i = 0; i < length(character); i++)
			encoded += sprintf('%%%02X', ord(character, i));
		return encoded;
	});
}

function api(path, body, timeout, method) {
	const key = token();
	if (!match(key, /^[[:xdigit:]]{64}$/))
		die('Запустите sing-box в этой панели');
	const verb = method || (body != null ? 'PUT' : 'GET');
	let command = 'curl -q -fsS --noproxy "*" --max-time ' + (timeout || 3)
		+ ' -H ' + shellQuote('Authorization: Bearer ' + key);
	if (verb != 'GET')
		command += ' -X ' + verb;
	if (body != null)
		command += ' -H "Content-Type: application/json" --data '
			+ shellQuote(sprintf('%J', body));
	const result = execute(command + ' -- ' + shellQuote('http://127.0.0.1:19091' + path) + ' 2>/dev/null');
	if (result.code !== 0)
		die(body != null ? 'sing-box отклонил запрос' : 'Локальный API sing-box недоступен');
	return length(result.output) ? json(result.output) : {};
}

function processInfo() {
	const pidFile = runDir + '/core.pid';
	const pid = trim(readfile(pidFile) ?? '');
	if (!match(pid, /^[0-9]+$/))
		return {};
	const cmdline = readfile('/proc/' + pid + '/cmdline');
	if (!cmdline || index(split(cmdline, '\x00'), runConfig) < 0)
		return {};
	const status = readfile('/proc/' + pid + '/status') ?? '';
	const rss = match(status, /VmRSS:[[:space:]]+([0-9]+)/);
	const pidStat = stat(pidFile);
	const rawUptime = pidStat ? (time() - pidStat.mtime) : null;
	return {
		pid: int(pid),
		rss_kib: rss ? int(rss[1]) : null,
		uptime_sec: rawUptime != null ? (rawUptime > 0 ? rawUptime : 0) : null
	};
}

function snapshot(includeGroups, includeMetrics) {
	const saved = state();
	const proc = processInfo();
	const outbounds = saved.profile?.outbounds ?? [];
	const directOut = filter(outbounds, o => o?.type == 'direct')[0]?.tag ?? 'direct';
	const finalOut = saved.profile?.route?.final ?? directOut;
	const result = {
		running: !!proc.pid,
		pid: proc.pid,
		rss_kib: proc.rss_kib,
		uptime_sec: proc.uptime_sec,
		binary: access(corePath(), 'x'),
		pending: !!proc.pid && readfile(runConfig) != sprintf('%J', effectiveProfile(saved.profile, token())),
		route_final: finalOut,
		route_direct: directOut
	};
	if (!proc.pid) {
		const services = bus?.call('service', 'list', { name: 'singetica' });
		result.exit_code = services?.singetica?.instances?.instance1?.exit_code;
		return result;
	}
	try {
		result.version = api('/version', null, 2)?.version;
	}
	catch (error) {}
	try {
		result.mode = api('/configs', null, 2)?.mode;
	}
	catch (error) {}
	if (includeGroups !== false) {
		try {
			const entries = api('/proxies').proxies ?? {};
			const allGroups = [];
			result.proxies = {};
			result.delays = {};
			for (let name, item in entries) {
				result.proxies[name] = { type: item.type, udp: !!item.udp };
				if (item.type == 'Selector' || item.type == 'URLTest' || item.type == 'Fallback')
					push(allGroups, { name, type: item.type, now: item.now, all: item.all ?? [] });
				const history = item.history ?? [];
				if (length(history))
					result.delays[name] = history[length(history) - 1].delay;
			}
			const nonGlobal = filter(allGroups, g => g.name != 'GLOBAL');
			result.groups = length(nonGlobal) ? nonGlobal : allGroups;
		}
		catch (error) {
			result.api_error = errorMessage(error);
		}
	}
	if (includeMetrics !== false) {
		try {
			const conns = api('/connections', null, 2);
			result.traffic = {
				upload_total: conns.uploadTotal ?? 0,
				download_total: conns.downloadTotal ?? 0,
				connections_count: length(conns.connections ?? []),
				memory_bytes: conns.memory ?? 0
			};
		}
		catch (error) {}
	}
	return result;
}

function selectNode(args) {
	if (!args.group || !args.node)
		die('Выберите группу и сервер');
	api('/proxies/' + quotePath(args.group), { name: args.node });
	return { ok: true };
}

function measureDelay(args) {
	if (!args.node)
		die('Выберите сервер');
	let testUrl = trim(args.url || '');
	if (!testUrl)
		testUrl = 'https://cp.cloudflare.com/generate_204';
	else if (length(testUrl) > 512 || !match(testUrl, /^https?:\/\/[^[:space:][:cntrl:]]+$/))
		die('Некорректный URL проверки');
	let timeout = int(args.timeout || 4000);
	if (timeout < 500) timeout = 500;
	if (timeout > 10000) timeout = 10000;
	const curlTimeout = int(timeout / 1000) + 2;
	return api('/proxies/' + quotePath(args.node) + '/delay?timeout=' + timeout + '&url='
		+ quotePath(testUrl), null, curlTimeout);
}

function listConnections() {
	const data = api('/connections', null, 3);
	const conns = sort(data.connections ?? [], (a, b) =>
		((b.download ?? 0) + (b.upload ?? 0)) - ((a.download ?? 0) + (a.upload ?? 0)));
	const total_count = length(conns);
	return {
		upload_total: data.uploadTotal ?? 0,
		download_total: data.downloadTotal ?? 0,
		memory: data.memory ?? 0,
		total_count,
		connections: total_count > 150 ? slice(conns, 0, 150) : conns
	};
}

function closeConnection(args) {
	const id = trim(args.id ?? '');
	if (!id || id == 'all') {
		api('/connections', null, 4, 'DELETE');
		return { ok: true };
	}
	if (!match(id, /^[A-Za-z0-9._-]{1,128}$/))
		die('Некорректный идентификатор соединения');
	api('/connections/' + quotePath(id), null, 4, 'DELETE');
	return { ok: true };
}

function listRules() {
	const data = api('/rules', null, 3);
	const rules = data.rules ?? [];
	const total = length(rules);
	return { total, rules: total > 300 ? slice(rules, 0, 300) : rules };
}

export { quotePath, api, processInfo, snapshot, selectNode, measureDelay, listConnections, closeConnection, listRules };
