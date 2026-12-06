'use strict';

import { access, glob, mkdir, mkdtemp, open, readfile, rmdir, stat, unlink } from 'fs';
import {
	atomicWrite, clip, corePath, effectiveProfile, errorMessage,
	execute, object, runDir, saveState, shellQuote, state, stateDir
} from '/usr/share/ucode/singetica/config.uc';
import { isValidServerHost } from '/usr/share/ucode/singetica/subscription.uc';

function isValidClientIp(ip) {
	if (type(ip) != 'string' || !match(ip, /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/))
		return false;
	const parts = split(ip, '.');
	if (length(parts) != 4)
		return false;
	const octets = [];
	for (let p in parts) {
		if (length(p) > 3 || (length(p) > 1 && substr(p, 0, 1) == '0'))
			return false;
		const n = int(p);
		if (n < 0 || n > 255)
			return false;
		push(octets, n);
	}
	const a = octets[0], b = octets[1];
	if (a == 0 || a == 127 || a >= 224)
		return false;
	if (a == 169 && b == 254)
		return false;
	return true;
}

function isValidClientCidr(cidr) {
	if (type(cidr) != 'string')
		return false;
	const v = trim(cidr);
	if (!length(v))
		return false;
	const slash = index(v, '/');
	const addr = slash >= 0 ? substr(v, 0, slash) : v;
	const pfx = slash >= 0 ? substr(v, slash + 1) : '';
	if (slash >= 0 && !match(pfx, /^[0-9]{1,3}$/))
		return false;
	if (index(addr, ':') >= 0) {
		if (slash >= 0 && (int(pfx) < 1 || int(pfx) > 128))
			return false;
		if (!match(addr, /^[0-9A-Fa-f:]+$/) || index(addr, ':::') >= 0)
			return false;
		const nz = replace(lc(addr), /[0:]/g, '');
		if (!length(nz) || nz == '1')
			return false;
		return true;
	}
	if (slash >= 0 && (int(pfx) < 1 || int(pfx) > 32))
		return false;
	return isValidClientIp(addr);
}

function sanitizeProfileOutbounds(profile) {
	const outbounds = profile.outbounds ?? [];
	const removed = {};
	const kept = [];
	let stripped = 0;
	let fallbackTag = null;
	for (let o in outbounds) {
		if (object(o) && o.type == 'direct' && o.tag && !fallbackTag)
			fallbackTag = o.tag;
		if (object(o) && o.server != null && !isValidServerHost(o.server)) {
			if (o.tag)
				removed[o.tag] = true;
			stripped++;
			continue;
		}
		push(kept, o);
	}
	if (stripped > 0) {
		for (let o in kept) {
			if (object(o) && (o.type == 'selector' || o.type == 'urltest') && type(o.outbounds) == 'array') {
				o.outbounds = filter(o.outbounds, t => !removed[t]);
				if (!length(o.outbounds) && fallbackTag)
					o.outbounds = [fallbackTag];
				if (o.default && (removed[o.default] || index(o.outbounds, o.default) < 0))
					o.default = o.outbounds[0];
			}
		}
		profile.outbounds = kept;
	}
	return stripped;
}

function validateProfile(profile) {
	if (!object(profile))
		die('Профиль должен быть JSON-объектом');
	for (let rule in (profile.route?.rules ?? [])) {
		if (object(rule) && type(rule.source_ip_cidr) == 'array') {
			for (let cidr in rule.source_ip_cidr) {
				if (!isValidClientCidr(cidr))
					die('Некорректный или запрещённый source_ip_cidr: ' + cidr);
			}
		}
	}
	const core = corePath();
	if (!access(core, 'x'))
		die('На роутере нужен исполняемый /usr/bin/sing-box');
	const prepared = sprintf('%J', effectiveProfile(profile, 'configuration-check'));
	if (length(prepared) > clip)
		die('Профиль больше 768 КиБ');
	mkdir(stateDir, 0700);
	mkdir(runDir, 0700);
	const directory = mkdtemp(runDir + '/check.XXXXXX');
	if (!directory)
		die('Не удалось создать временный каталог');
	const candidate = directory + '/config.json';
	try {
		atomicWrite(candidate, prepared);
		const checked = execute(core + ' check -D /etc/singetica -c ' + shellQuote(candidate) + ' 2>&1');
		if (checked.code !== 0)
			die('sing-box check: ' + substr(trim(checked.output), 0, 1000));
	}
	catch (error) {
		unlink(candidate);
		rmdir(directory);
		die(errorMessage(error));
	}
	unlink(candidate);
	rmdir(directory);
}

function defaultMasquerade() {
	return {
		preset: 'sing-box',
		user_agent: 'sing-box 1.14.4',
		send_hwid: false,
		hwid: '',
		device_os: '',
		ver_os: '',
		device_model: '',
		utls_fp: 'keep'
	};
}

function cleanHeaderVal(value, maxLen) {
	const cleaned = trim(replace(value ?? '', /[[:cntrl:]]+/g, ''));
	return substr(cleaned, 0, maxLen || 256);
}

function validFingerprint(fp) {
	const v = lc(trim(fp ?? 'keep'));
	const allowed = ['keep', 'chrome', 'android', 'ios', 'safari', 'firefox', 'edge', 'qq', 'random', 'randomized'];
	return index(allowed, v) >= 0 ? v : 'keep';
}

function readMasquerade(saved) {
	return { ...defaultMasquerade(), ...(saved.masquerade ?? {}) };
}

function buildMasqueradeCurlHeaders(masq) {
	const ua = cleanHeaderVal(masq.user_agent, 256) || 'sing-box 1.14.4';
	let flags = ' -A ' + shellQuote(ua);
	if (masq.send_hwid) {
		if (length(masq.hwid))
			flags += ' -H ' + shellQuote('x-hwid: ' + masq.hwid);
		if (length(masq.device_os))
			flags += ' -H ' + shellQuote('x-device-os: ' + masq.device_os);
		if (length(masq.ver_os))
			flags += ' -H ' + shellQuote('x-ver-os: ' + masq.ver_os);
		if (length(masq.device_model))
			flags += ' -H ' + shellQuote('x-device-model: ' + masq.device_model);
	}
	return flags;
}

function readProfile() {
	const saved = state();
	return {
		config: sprintf('%.2J', saved.profile),
		subscription: saved.subscription,
		masquerade: readMasquerade(saved)
	};
}

function saveMasquerade(args) {
	const saved = state();
	const ua = cleanHeaderVal(args.user_agent, 256);
	if (!length(ua))
		die('Укажите User-Agent');
	const hwid = cleanHeaderVal(args.hwid, 128);
	if (length(hwid) && !match(hwid, /^[A-Za-z0-9._:-]+$/))
		die('HWID может содержать только латиницу, цифры и . _ : -');
	const masq = {
		preset: cleanHeaderVal(args.preset, 64) || 'custom',
		user_agent: ua,
		send_hwid: !!args.send_hwid,
		hwid,
		device_os: cleanHeaderVal(args.device_os, 64),
		ver_os: cleanHeaderVal(args.ver_os, 64),
		device_model: cleanHeaderVal(args.device_model, 128),
		utls_fp: validFingerprint(args.utls_fp)
	};
	let updated_nodes = 0;
	const profile = saved.profile;
	if (args.apply_to_nodes && masq.utls_fp != 'keep') {
		for (let outbound in (profile.outbounds ?? [])) {
			if (object(outbound) && outbound.tls?.enabled) {
				outbound.tls.utls = { enabled: true, fingerprint: masq.utls_fp };
				updated_nodes++;
			}
		}
		if (updated_nodes > 0)
			validateProfile(profile);
	}
	saveState({ ...saved, profile, masquerade: masq });
	return { ok: true, masquerade: masq, updated_nodes };
}

function storeProfile(config) {
	if (length(config ?? '') > clip)
		die('Профиль больше 768 КиБ');
	const saved = state();
	const profile = json(config);
	const stripped = sanitizeProfileOutbounds(profile);
	validateProfile(profile);
	saveState({ ...saved, profile, managed: false });
	return { ok: true, stripped };
}

function stageProfile(args) {
	if (!match(args.id ?? '', /^[[:xdigit:]]{32}$/) || type(args.config) != 'string'
		|| args.offset < 0 || args.offset + length(args.config) > clip)
		die('Недопустимый размер или идентификатор загрузки');
	mkdir(runDir, 0700);
	const path = runDir + '/upload-' + args.id;
	if (args.offset == 0) {
		for (let stale in glob(runDir + '/upload-*') ?? []) {
			if ((stat(stale)?.mtime ?? 0) < time() - 180)
				unlink(stale);
		}
		if (length(glob(runDir + '/upload-*') ?? []) >= 4)
			die('Слишком много незавершённых загрузок');
		atomicWrite(path, args.config);
	}
	else {
		if (stat(path)?.size != args.offset)
			die('Порядок частей профиля нарушен. Сохраните его ещё раз');
		const file = open(path, 'a');
		if (!file)
			die('Не удалось продолжить загрузку профиля');
		const written = file.write(args.config);
		const closed = file.close();
		if (written != length(args.config) || !closed) {
			unlink(path);
			die('Не удалось загрузить часть профиля');
		}
	}
	if (!args.last)
		return { ok: true };
	const complete = readfile(path);
	unlink(path);
	return storeProfile(complete);
}

export {
	isValidClientIp, isValidClientCidr, sanitizeProfileOutbounds, validateProfile,
	defaultMasquerade, cleanHeaderVal, validFingerprint, readMasquerade,
	buildMasqueradeCurlHeaders, readProfile, saveMasquerade, storeProfile, stageProfile
};
