'use strict';

import { mkdir, mkdtemp, readfile, rmdir, unlink } from 'fs';
import { clip, errorMessage, execute, runDir, saveState, selectorTag, shellQuote, state } from '/usr/share/ucode/singetica/config.uc';
import { buildMasqueradeCurlHeaders, readMasquerade, validateProfile } from '/usr/share/ucode/singetica/profile.uc';
import { shareLink, subscriptionNodes } from '/usr/share/ucode/singetica/subscription.uc';

function isSubNodeTag(name) {
	return type(name) == 'string' && (
		substr(name, 0, 4) == 'sub:' ||
		(index(name, '/sub') >= 0 && index(name, ' · ') >= 0)
	);
}

function importSubscription(url, targetGroup) {
	const saved = state();
	url = trim(url || saved.subscription || '');
	if (length(url) > 4096 || !match(url, /^https?:\/\/[^[:space:][:cntrl:]]+$/))
		die('Укажите URL подписки (HTTP или HTTPS)');
	const groupTag = (type(targetGroup) == 'string' && length(trim(targetGroup)) > 0 && length(trim(targetGroup)) <= 128)
		? trim(targetGroup) : selectorTag;
	const masq = readMasquerade(saved);
	const download = execute('curl -q -fLsS --max-redirs 4 --connect-timeout 4 --max-time 12'
		+ ' --max-filesize ' + clip + ' --proto "=https,http" --proto-redir "=https,http"'
		+ buildMasqueradeCurlHeaders(masq) + ' -- ' + shellQuote(url) + ' 2>/dev/null');
	if (download.code !== 0 || length(download.output) > clip)
		die('Ошибка загрузки подписки. Проверьте URL и размер ответа');
	const imported = subscriptionNodes(download.output);
	if (masq.utls_fp && masq.utls_fp != 'keep') {
		for (let node in imported.nodes) {
			if (node.tls?.enabled)
				node.tls.utls = { enabled: true, fingerprint: masq.utls_fp };
		}
	}
	if (length(imported.nodes) > 1024)
		die('В подписке больше 1024 серверов');
	const profile = saved.profile;
	let outbounds = profile.outbounds ?? [];
	const previousGroup = filter(outbounds, outbound => outbound.tag == groupTag)[0];
	if (previousGroup && previousGroup.type != 'selector')
		die('Тег ' + groupTag + ' занят в профиле');
	const oldNodes = filter(previousGroup?.outbounds ?? [], isSubNodeTag);
	const keptManual = filter(previousGroup?.outbounds ?? [], name => index(oldNodes, name) < 0);
	const newTags = map(imported.nodes, node => node.tag);
	const mergedGroupOutbounds = [ ...newTags ];
	for (let m in keptManual) {
		if (index(mergedGroupOutbounds, m) < 0)
			push(mergedGroupOutbounds, m);
	}
	const updated = [];
	let replaced = false;
	for (let outbound in outbounds) {
		if (outbound.tag == groupTag) {
			push(updated, {
				...outbound,
				type: 'selector', tag: groupTag, outbounds: mergedGroupOutbounds,
				default: index(mergedGroupOutbounds, outbound.default) >= 0 ? outbound.default : mergedGroupOutbounds[0]
			});
			replaced = true;
		}
		else if (index(oldNodes, outbound.tag) < 0) {
			if (index(newTags, outbound.tag) >= 0)
				die('Имя сервера из подписки совпадает с тегом в профиле');
			if ((outbound.type == 'selector' || outbound.type == 'urltest') && type(outbound.outbounds) == 'array') {
				const hadOld = length(filter(outbound.outbounds, t => index(oldNodes, t) >= 0)) > 0;
				if (hadOld) {
					const nextMembers = [ ...newTags ];
					for (let t in outbound.outbounds) {
						if (index(oldNodes, t) < 0 && index(nextMembers, t) < 0)
							push(nextMembers, t);
					}
					push(updated, {
						...outbound,
						outbounds: nextMembers,
						default: outbound.default != null
							? (index(nextMembers, outbound.default) >= 0 ? outbound.default : nextMembers[0])
							: outbound.default
					});
					continue;
				}
			}
			push(updated, outbound);
		}
	}
	if (!replaced)
		push(updated, { type: 'selector', tag: groupTag, outbounds: mergedGroupOutbounds, default: mergedGroupOutbounds[0] });
	for (let node in imported.nodes)
		push(updated, node);
	profile.outbounds = updated;
	for (let rule in (profile.route?.rules ?? [])) {
		if (rule.outbound && index(oldNodes, rule.outbound) >= 0)
			rule.outbound = groupTag;
	}
	if (saved.managed !== false) {
		profile.route ??= {};
		profile.route.final = groupTag;
	}
	validateProfile(profile);
	saveState({ ...saved, profile, subscription: url });
	return { ok: true, imported: length(imported.nodes), skipped: imported.skipped, skipped_reasons: imported.skipped_reasons, group: groupTag };
}

function parseLink(args) {
	const link = trim(args.link ?? '');
	if (!link)
		die('Вставьте ссылку на сервер');
	return { ok: true, node: shareLink(link) };
}

function checkUrl(args) {
	const url = trim(args.url ?? '');
	if (length(url) > 1024 || !match(url, /^https?:\/\/[^[:space:][:cntrl:]]+$/))
		die('Укажите корректный HTTP/HTTPS URL');
	const extra = args.use_masquerade ? buildMasqueradeCurlHeaders(readMasquerade(state())) : '';
	const res = execute('curl -q -sI -L --max-redirs 4 --connect-timeout 4 --max-time 8'
		+ ' --proto "=https,http" --proto-redir "=https,http"'
		+ extra + ' -- ' + shellQuote(url) + ' 2>/dev/null');
	let status = 0;
	let size_bytes = null;
	let userinfo = null;
	for (let line in split(res.output, '\n')) {
		const clean = trim(line);
		const hm = match(clean, /^HTTP\/[0-9.]+[[:space:]]+([0-9]{3})/);
		if (hm) {
			status = int(hm[1]);
			size_bytes = null;
			userinfo = null;
			continue;
		}
		const lm = match(lc(clean), /^content-length:[[:space:]]*([0-9]+)/);
		if (lm)
			size_bytes = int(lm[1]);
		const um = match(lc(clean), /^subscription-userinfo:[[:space:]]*(.+)$/);
		if (um)
			userinfo = um[1];
	}
	if (status === 0)
		die('Не удалось получить ответ от сервера');
	return { ok: status >= 200 && status < 300, status, size_bytes, userinfo };
}

function probeSubscription(args) {
	const saved = state();
	const url = trim(args.url || saved.subscription || '');
	if (length(url) > 4096 || !match(url, /^https?:\/\/[^[:space:][:cntrl:]]+$/))
		die('Укажите корректный URL подписки (HTTP или HTTPS)');
	const masq = readMasquerade(saved);
	mkdir(runDir, 0700);
	const dir = mkdtemp(runDir + '/probe.XXXXXX');
	if (!dir)
		die('Не удалось создать временный каталог');
	const hdrFile = dir + '/hdr';
	const bodyFile = dir + '/body';
	let status = 0;
	let latency_ms = null;
	let size_bytes = null;
	let userinfo = null;
	let hosts_count = 0;
	let skipped = 0;
	let skipped_reasons = {};
	let hosts = [];
	let parse_error = null;
	try {
		const cmd = 'curl -q -sS -L --max-redirs 4 --connect-timeout 4 --max-time 12'
			+ ' --max-filesize ' + clip + ' --proto "=https,http" --proto-redir "=https,http"'
			+ buildMasqueradeCurlHeaders(masq)
			+ ' -D ' + shellQuote(hdrFile) + ' -o ' + shellQuote(bodyFile)
			+ ' -w "%{http_code} %{time_total} %{size_download}"'
			+ ' -- ' + shellQuote(url) + ' 2>/dev/null';
		const res = execute(cmd);
		const metrics = split(trim(res.output), /[[:space:]]+/);
		if (length(metrics) >= 2) {
			status = int(metrics[0]);
			latency_ms = int(+metrics[1] * 1000);
			if (length(metrics) >= 3)
				size_bytes = int(+metrics[2]);
		}
		const hdrRaw = readfile(hdrFile) ?? '';
		for (let line in split(hdrRaw, '\n')) {
			const clean = trim(line);
			const hm = match(clean, /^HTTP\/[0-9.]+[[:space:]]+([0-9]{3})/);
			if (hm) {
				status = int(hm[1]);
				userinfo = null;
				continue;
			}
			const um = match(lc(clean), /^subscription-userinfo:[[:space:]]*(.+)$/);
			if (um)
				userinfo = um[1];
		}
		if (status >= 200 && status < 300) {
			const body = readfile(bodyFile) ?? '';
			if (length(body) > 0) {
				try {
					const parsed = subscriptionNodes(body);
					hosts_count = length(parsed.nodes);
					skipped = parsed.skipped;
					skipped_reasons = parsed.skipped_reasons ?? {};
					const preview = hosts_count > 30 ? slice(parsed.nodes, 0, 30) : parsed.nodes;
					hosts = map(preview, n => ({ tag: n.tag, type: n.type, server: n.server, port: n.server_port }));
				}
				catch (err) {
					parse_error = errorMessage(err);
				}
			}
		}
	}
	catch (error) {
		unlink(hdrFile);
		unlink(bodyFile);
		rmdir(dir);
		die(errorMessage(error));
	}
	unlink(hdrFile);
	unlink(bodyFile);
	rmdir(dir);
	if (status === 0)
		die('Сервер подписки не отвечает');
	return {
		ok: status >= 200 && status < 300 && hosts_count > 0,
		reachable: status > 0,
		status,
		latency_ms,
		size_bytes,
		userinfo,
		hosts_count,
		skipped,
		skipped_reasons,
		hosts,
		parse_error
	};
}

export { importSubscription, parseLink, checkUrl, probeSubscription };
