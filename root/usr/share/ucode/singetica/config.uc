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

function effectiveProfile(profile, key) {
	const result = json(sprintf('%J', profile));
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
