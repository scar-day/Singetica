'use strict';

import { access, chmod, dirname, glob, mkdir, mkdtemp, open, popen, readfile, rename, rmdir, unlink } from 'fs';

const stateDir = '/etc/singetica';
const runDir = '/var/run/singetica';
const installedCore = '/usr/bin/sing-box';
const bundledCore = '/usr/libexec/singetica/sing-box';
const runConfig = runDir + '/config.json';
const tokenFile = stateDir + '/api.token';
const stateFile = stateDir + '/state.json';
const apiAddr = '127.0.0.1:19091';
const selectorTag = 'sub-selection';
const clip = 786432;

function execute(command) {
	const pipe = popen(command);
	if (!pipe)
		die('Не удалось запустить команду');
	const output = pipe.read('all') ?? '';
	return { output, code: pipe.close() };
}

function errorMessage(error) {
	return type(error) == 'string' ? error : error.message ?? 'Операцию выполнить не удалось';
}

function object(value) {
	return type(value) == 'object';
}

function shellQuote(value) {
	return "'" + replace(value, "'", "'\\''") + "'";
}

function atomicWrite(path, value) {
	const directory = mkdtemp(dirname(path) + '/.singetica.XXXXXX');
	if (!directory)
		die('Не удалось создать временный каталог');
	const temporary = directory + '/file';
	const file = open(temporary, 'w');
	if (!file) {
		rmdir(directory);
		die('Не удалось открыть временный файл');
	}
	const written = file.write(value);
	const closed = file.close();
	const saved = written == length(value) && closed && chmod(temporary, 0600) && rename(temporary, path);
	unlink(temporary);
	rmdir(directory);
	if (!saved)
		die('Не удалось сохранить файл');
}

function defaultProfile() {
	return {
		log: { level: 'warn' },
		dns: { servers: [{ type: 'local', tag: 'system-dns' }], final: 'system-dns' },
		inbounds: [{ type: 'mixed', tag: 'local-in', listen: '127.0.0.1', listen_port: 17890 }],
		outbounds: [{ type: 'direct', tag: 'direct' }],
		http_clients: [{ tag: 'rules-http' }],
		route: { final: 'direct', default_domain_resolver: 'system-dns', default_http_client: 'rules-http', rule_set: [] },
		experimental: { cache_file: { enabled: true } }
	};
}

function state() {
	const raw = readfile(stateFile);
	return raw ? json(raw) : { profile: defaultProfile(), subscription: '' };
}

function saveState(value) {
	mkdir(stateDir, 0700);
	atomicWrite(stateFile, sprintf('%J', value));
}

function token() {
	return trim(readfile(tokenFile) ?? '');
}

function parseRoutePrefix(dest) {
	if (type(dest) != 'string' || !length(dest) || dest == 'default' || dest == '0.0.0.0/0' || dest == '::/0')
		return null;
	if (index(dest, ':') < 0) {
		if (!match(dest, /^([0-9]{1,3}\.){3}[0-9]{1,3}(\/([0-9]|[12][0-9]|3[0-2]))?$/))
			return null;
		const slash = index(dest, '/');
		const addr = slash >= 0 ? substr(dest, 0, slash) : dest;
		const pfx = slash >= 0 ? int(substr(dest, slash + 1)) : 32;
		if (pfx < 1 || pfx > 32)
			return null;
		for (let octet in split(addr, '.')) {
			if (int(octet) > 255)
				return null;
		}
		const cidr = addr + '/' + pfx;
		if (match(cidr, /^(0\.|127\.|169\.254\.|198\.1[89]\.|22[4-9]\.|23[0-9]\.|24[0-9]\.|25[0-5]\.)/))
			return null;
		return cidr;
	}
	const v = lc(dest);
	if (!match(v, /^[0-9a-f:]+(\/([0-9]|[1-9][0-9]|1[01][0-9]|12[0-8]))?$/))
		return null;
	const slash = index(v, '/');
	const addr = slash >= 0 ? substr(v, 0, slash) : v;
	const pfx = slash >= 0 ? int(substr(v, slash + 1)) : 128;
	if (pfx < 1 || pfx > 128 || index(addr, ':::') >= 0)
		return null;
	const cidr = addr + '/' + pfx;
	if (match(cidr, /^(::1\/|fe[89ab][0-9a-f]:|ff[0-9a-f]{2}:|fc00:)/))
		return null;
	return cidr;
}

function localRouteExcludes(inbound) {
	const tunDev = type(inbound.interface_name) == 'string' ? inbound.interface_name : '';
	const includeIfaces = type(inbound.include_interface) == 'array'
		? inbound.include_interface
		: (type(inbound.include_interface) == 'string' && length(inbound.include_interface) ? [inbound.include_interface] : []);
	const pipe = popen('ip -4 route show 2>/dev/null; ip -6 route show 2>/dev/null');
	if (!pipe)
		return [];
	const output = pipe.read('all') ?? '';
	pipe.close();
	const list = [];
	const seen = {};
	for (let rawLine in split(output, '\n')) {
		const line = trim(rawLine);
		if (!length(line))
			continue;
		const tokens = split(line, /[[:space:]]+/);
		const cidr = parseRoutePrefix(tokens[0]);
		if (!cidr)
			continue;
		let dev = '';
		let proto = '';
		let hasVia = false;
		for (let i = 1; i < length(tokens); i++) {
			if (tokens[i] == 'via' && i + 1 < length(tokens)) {
				hasVia = true;
				i++;
			}
			else if (tokens[i] == 'dev' && i + 1 < length(tokens)) {
				dev = tokens[i + 1];
				i++;
			}
			else if (tokens[i] == 'proto' && i + 1 < length(tokens)) {
				proto = tokens[i + 1];
				i++;
			}
		}
		if (dev == 'lo' || (length(tunDev) && dev == tunDev))
			continue;
		const isDirectLan = dev && (length(includeIfaces) ? index(includeIfaces, dev) >= 0 : dev == 'br-lan');
		if (!hasVia && (proto == 'kernel' || !dev || isDirectLan))
			continue;
		if (!seen[cidr]) {
			seen[cidr] = true;
			push(list, cidr);
		}
	}
	return sort(list);
}

function effectiveProfile(profile, key) {
	const result = json(sprintf('%J', profile));
	for (let inbound in (result.inbounds ?? [])) {
		if (!object(inbound) || inbound.type != 'tun' || (!inbound.auto_route && !inbound.auto_redirect))
			continue;
		const discovered = localRouteExcludes(inbound);
		if (!length(discovered))
			continue;
		const existing = type(inbound.route_exclude_address) == 'array'
			? inbound.route_exclude_address
			: (type(inbound.route_exclude_address) == 'string' && length(inbound.route_exclude_address) ? [inbound.route_exclude_address] : []);
		const merged = [];
		const seen = {};
		for (let item in existing) {
			if (type(item) == 'string' && length(item) && !seen[item]) {
				seen[item] = true;
				push(merged, item);
			}
		}
		for (let item in discovered) {
			if (!seen[item]) {
				seen[item] = true;
				push(merged, item);
			}
		}
		inbound.route_exclude_address = merged;
	}
	result.experimental ??= {};
	const settings = result.experimental.clash_api ?? {};
	result.experimental.clash_api = {
		external_controller: apiAddr,
		secret: key,
		default_mode: settings.default_mode ?? 'rule'
	};
	result.experimental.cache_file ??= {};
	result.experimental.cache_file.enabled = true;
	result.experimental.cache_file.path = stateDir + '/cache.db';
	return result;
}

function corePath() {
	return access(bundledCore, 'x') ? bundledCore : installedCore;
}

function otherCore() {
	for (let process in glob('/proc/[0-9]*/comm') ?? []) {
		if (trim(readfile(process) ?? '') != 'sing-box')
			continue;
		const directory = dirname(process);
		const cmdline = readfile(directory + '/cmdline');
		if (cmdline && index(split(cmdline, '\x00'), runConfig) < 0)
			return int(substr(directory, length('/proc/')));
	}
	return null;
}

function prepareRun() {
	const executable = corePath();
	if (!access(executable, 'x'))
		die('На роутере нужен исполняемый sing-box');
	if (otherCore())
		die('Другой процесс sing-box уже запущен');
	mkdir(stateDir, 0700);
	let key = token();
	if (!match(key, /^[[:xdigit:]]{64}$/)) {
		const random = open('/dev/urandom', 'r');
		const bytes = random?.read(32);
		random?.close();
		if (length(bytes) != 32)
			die('Не удалось получить случайные данные для ключа');
		key = '';
		for (let i = 0; i < length(bytes); i++)
			key += sprintf('%02x', ord(bytes, i));
		atomicWrite(tokenFile, key + '\n');
	}
	mkdir(runDir, 0700);
	atomicWrite(runConfig, sprintf('%J', effectiveProfile(state().profile, key)));
	return executable;
}

export {
	stateDir, runDir, runConfig, tokenFile, selectorTag, clip,
	execute, errorMessage, object, shellQuote, atomicWrite,
	defaultProfile, state, saveState, token, effectiveProfile,
	corePath, otherCore, prepareRun
};
