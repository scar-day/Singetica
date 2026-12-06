'use strict';
'require baseclass';
'require singetica.core.format as sgFmt';

var MATCHER_KEYS = ['domain', 'domain_suffix', 'domain_keyword', 'domain_regex', 'ip_cidr', 'source_ip_cidr', 'port', 'port_range', 'protocol', 'network', 'query_type', 'rule_set'];

function getOutboundCategories(profile) {
	var outbounds = profile?.outbounds || [];
	var groups = [];
	var directs = [];
	var nodes = [];
	var allTargets = [];
	outbounds.forEach(function(o) {
		if (!o || !o.tag) return;
		allTargets.push(o.tag);
		if (o.type === 'selector' || o.type === 'urltest')
			groups.push(o);
		else if (o.type === 'direct' || o.type === 'block')
			directs.push(o);
		else
			nodes.push(o);
	});
	return { groups: groups, directs: directs, nodes: nodes, allTargets: allTargets };
}

function detectDefaultInbounds(profile) {
	return (profile?.inbounds || [])
		.filter(function(i) { return i && i.tag && i.type !== 'direct'; })
		.map(function(i) { return i.tag; });
}

function findFakeIpServer(profile) {
	var servers = profile?.dns?.servers || [];
	var found = servers.find(function(s) { return s && s.type === 'fakeip'; });
	return found ? found.tag : null;
}

function findRouteInsertIndex(rules) {
	var idx = 0;
	for (var i = 0; i < rules.length; i++) {
		var r = rules[i];
		if (r && (r.action === 'sniff' || r.action === 'hijack-dns'))
			idx = i + 1;
		else if (i < 4 && r && r.protocol === 'dns')
			idx = i + 1;
	}
	return idx;
}

function matchSourceCidr(rule, cidr) {
	if (!rule || !Array.isArray(rule.source_ip_cidr)) return false;
	return rule.source_ip_cidr.indexOf(cidr) >= 0;
}

function isSimpleLanHostRule(rule) {
	return !!(rule && Array.isArray(rule.source_ip_cidr) && rule.source_ip_cidr.length === 1);
}

function upsertLanHostRule(profile, opts) {
	var next = sgFmt.cloneJson(profile);
	next.route = next.route || {};
	next.route.rules = next.route.rules || [];
	var cidr = sgFmt.normalizeCidr(opts.cidr);
	if (!cidr) throw new Error('Укажите IP-адрес или подсеть');
	if (!sgFmt.isValidHostCidr(cidr)) throw new Error('Некорректный или служебный IP/CIDR (127.x, 0.x, 169.254.x запрещены)');

	var existingIdx = next.route.rules.findIndex(function(r) {
		return isSimpleLanHostRule(r) && matchSourceCidr(r, cidr);
	});

	if (opts.policy === 'default') {
		if (existingIdx >= 0) next.route.rules.splice(existingIdx, 1);
		return next;
	}

	var rule = {
		source_ip_cidr: [cidr],
		action: opts.policy === 'reject' ? 'reject' : 'route'
	};
	if (rule.action === 'route') {
		if (!opts.outbound) throw new Error('Выберите исходящий outbound');
		rule.outbound = opts.outbound;
	}
	var inbounds = detectDefaultInbounds(next);
	if (inbounds.length) rule.inbound = inbounds;
	if (opts.network) rule.network = opts.network;
	var ports = sgFmt.splitList(opts.ports).map(function(p) { return /^\d+$/.test(p) ? Number(p) : p; });
	if (ports.length) {
		var numPorts = ports.filter(function(p) { return typeof p === 'number'; });
		var rangePorts = ports.filter(function(p) { return typeof p === 'string'; });
		if (numPorts.length) rule.port = numPorts;
		if (rangePorts.length) rule.port_range = rangePorts;
	}
	var domains = sgFmt.splitList(opts.domains);
	if (domains.length) rule.domain_suffix = domains;
	if (Array.isArray(opts.rule_set) && opts.rule_set.length) rule.rule_set = opts.rule_set;
	if (opts.invert) rule.invert = true;

	if (existingIdx >= 0)
		next.route.rules[existingIdx] = rule;
	else
		next.route.rules.splice(findRouteInsertIndex(next.route.rules), 0, rule);
	return next;
}

function removeLanHostRule(profile, cidr) {
	var next = sgFmt.cloneJson(profile);
	if (!next.route?.rules) return next;
	var norm = sgFmt.normalizeCidr(cidr);
	next.route.rules = next.route.rules.filter(function(r) {
		return !(isSimpleLanHostRule(r) && matchSourceCidr(r, norm));
	});
	return next;
}

function syncDnsFakeIp(profile, domainsObj, enable) {
	var fakeTag = findFakeIpServer(profile);
	if (!fakeTag) return;
	profile.dns = profile.dns || {};
	profile.dns.rules = profile.dns.rules || [];
	var matchKey = JSON.stringify({
		domain: domainsObj.domain || null,
		domain_suffix: domainsObj.domain_suffix || null,
		rule_set: domainsObj.rule_set || null
	});
	var idx = profile.dns.rules.findIndex(function(r) {
		return r && r.server === fakeTag && JSON.stringify({
			domain: r.domain || null,
			domain_suffix: r.domain_suffix || null,
			rule_set: r.rule_set || null
		}) === matchKey;
	});
	if (!enable) {
		if (idx >= 0) profile.dns.rules.splice(idx, 1);
		return;
	}
	var hasMatch = (domainsObj.domain?.length || domainsObj.domain_suffix?.length || domainsObj.rule_set?.length);
	if (!hasMatch || idx >= 0) return;
	var dnsRule = {
		action: 'route',
		server: fakeTag,
		query_type: ['A', 'AAAA'],
		rewrite_ttl: 60
	};
	if (domainsObj.domain?.length) dnsRule.domain = domainsObj.domain;
	if (domainsObj.domain_suffix?.length) dnsRule.domain_suffix = domainsObj.domain_suffix;
	if (domainsObj.rule_set?.length) dnsRule.rule_set = domainsObj.rule_set;
	var insertAt = profile.dns.rules.findIndex(function(r) { return r && r.server === fakeTag; });
	profile.dns.rules.splice(insertAt >= 0 ? insertAt : profile.dns.rules.length, 0, dnsRule);
}

function upsertRouteRule(profile, index, ruleObj, syncFakeIp) {
	var next = sgFmt.cloneJson(profile);
	next.route = next.route || {};
	next.route.rules = next.route.rules || [];
	if (index >= 0 && index < next.route.rules.length)
		next.route.rules[index] = ruleObj;
	else
		next.route.rules.splice(findRouteInsertIndex(next.route.rules), 0, ruleObj);
	if (syncFakeIp !== undefined)
		syncDnsFakeIp(next, ruleObj, !!syncFakeIp);
	return next;
}

function deleteRouteRule(profile, index) {
	var next = sgFmt.cloneJson(profile);
	if (next.route?.rules && index >= 0 && index < next.route.rules.length)
		next.route.rules.splice(index, 1);
	return next;
}

function moveRouteRule(profile, index, delta) {
	var next = sgFmt.cloneJson(profile);
	var rules = next.route?.rules;
	if (!rules) return next;
	var target = index + delta;
	if (index < 0 || target < 0 || index >= rules.length || target >= rules.length)
		return next;
	var tmp = rules[index];
	rules[index] = rules[target];
	rules[target] = tmp;
	return next;
}

function upsertRuleSet(profile, index, rsObj) {
	var next = sgFmt.cloneJson(profile);
	next.route = next.route || {};
	next.route.rule_set = next.route.rule_set || [];
	if (index >= 0 && index < next.route.rule_set.length)
		next.route.rule_set[index] = rsObj;
	else
		next.route.rule_set.push(rsObj);
	return next;
}

function deleteRuleSet(profile, index) {
	var next = sgFmt.cloneJson(profile);
	if (next.route?.rule_set && index >= 0 && index < next.route.rule_set.length)
		next.route.rule_set.splice(index, 1);
	return next;
}

function upsertProxyNode(profile, oldTag, nodeObj, groupTags) {
	var next = sgFmt.cloneJson(profile);
	next.outbounds = next.outbounds || [];
	var newTag = nodeObj.tag;
	if (!newTag) throw new Error('Укажите имя (tag) узла');
	if (nodeObj.server != null && !sgFmt.isValidServerHost(nodeObj.server))
		throw new Error('Недопустимый адрес сервера (127.0.0.1 / 0.0.0.0 / некорректный хост)');
	var clash = next.outbounds.find(function(o) { return o.tag === newTag && o.tag !== oldTag; });
	if (clash) throw new Error('Тег «' + newTag + '» уже занят');

	var idx = oldTag ? next.outbounds.findIndex(function(o) { return o.tag === oldTag; }) : -1;
	if (idx >= 0) next.outbounds[idx] = nodeObj;
	else next.outbounds.push(nodeObj);

	var targetGroups = Array.isArray(groupTags) ? groupTags : [];
	next.outbounds.forEach(function(o) {
		if (o.type !== 'selector' && o.type !== 'urltest') return;
		o.outbounds = o.outbounds || [];
		if (oldTag && oldTag !== newTag) {
			o.outbounds = o.outbounds.map(function(t) { return t === oldTag ? newTag : t; });
			if (o.default === oldTag) o.default = newTag;
		}
		var shouldBeIn = targetGroups.indexOf(o.tag) >= 0;
		var curIdx = o.outbounds.indexOf(newTag);
		if (shouldBeIn && curIdx < 0)
			o.outbounds.push(newTag);
		else if (!shouldBeIn && curIdx >= 0 && o.outbounds.length > 1) {
			o.outbounds.splice(curIdx, 1);
			if (o.default === newTag) o.default = o.outbounds[0];
		}
	});
	return next;
}

function deleteProxyNode(profile, tag) {
	var next = sgFmt.cloneJson(profile);
	next.outbounds = (next.outbounds || []).filter(function(o) { return o.tag !== tag; });
	next.outbounds.forEach(function(o) {
		if ((o.type === 'selector' || o.type === 'urltest') && Array.isArray(o.outbounds)) {
			o.outbounds = o.outbounds.filter(function(t) { return t !== tag; });
			if (!o.outbounds.length) {
				var fallback = next.outbounds.find(function(x) { return x.type === 'direct'; });
				o.outbounds = [fallback ? fallback.tag : 'direct'];
			}
			if (o.default === tag) o.default = o.outbounds[0];
		}
	});
	return next;
}

function upsertGroup(profile, oldTag, groupObj) {
	var next = sgFmt.cloneJson(profile);
	next.outbounds = next.outbounds || [];
	var idx = oldTag ? next.outbounds.findIndex(function(o) { return o.tag === oldTag; }) : -1;
	if (idx >= 0) next.outbounds[idx] = groupObj;
	else next.outbounds.unshift(groupObj);
	return next;
}

function deleteGroup(profile, tag) {
	var next = sgFmt.cloneJson(profile);
	next.outbounds = (next.outbounds || []).filter(function(o) { return o.tag !== tag; });
	return next;
}

function detachRuleSetTagFromRules(rules, tag) {
	if (!Array.isArray(rules) || !tag) return rules || [];
	var out = [];
	rules.forEach(function(r) {
		if (!r || !Array.isArray(r.rule_set) || r.rule_set.indexOf(tag) < 0) {
			out.push(r);
			return;
		}
		var copy = sgFmt.cloneJson(r);
		copy.rule_set = copy.rule_set.filter(function(t) { return t !== tag; });
		if (!copy.rule_set.length) delete copy.rule_set;
		var hasAny = MATCHER_KEYS.some(function(k) {
			var v = copy[k];
			return Array.isArray(v) ? v.length > 0 : !!v;
		});
		if (hasAny) out.push(copy);
	});
	return out;
}

function findRuleSetUsages(profile, tag) {
	var routeRules = profile?.route?.rules || [];
	var dnsRules = profile?.dns?.rules || [];
	var fakeTag = findFakeIpServer(profile);
	var usages = [];
	routeRules.forEach(function(r, idx) {
		if (r && Array.isArray(r.rule_set) && r.rule_set.indexOf(tag) >= 0) {
			usages.push({
				index: idx,
				action: r.action || (r.outbound ? 'route' : 'route'),
				outbound: r.outbound || '',
				source_ip_cidr: r.source_ip_cidr || [],
				shared: r.rule_set.length > 1
			});
		}
	});
	var fakeip = !!(fakeTag && dnsRules.some(function(r) {
		return r && r.server === fakeTag && Array.isArray(r.rule_set) && r.rule_set.indexOf(tag) >= 0;
	}));
	return {
		usages: usages,
		primary: usages[0] || null,
		fakeip: fakeip
	};
}

function configureGeobase(profile, opts) {
	var next = sgFmt.cloneJson(profile);
	next.route = next.route || {};
	next.route.rule_set = next.route.rule_set || [];
	next.route.rules = next.route.rules || [];

	var tag = String(opts.tag || '').trim();
	if (!tag) throw new Error('Укажите тег геобазы');
	var oldTag = opts.oldTag || tag;
	var conflict = next.route.rule_set.find(function(rs) { return rs.tag === tag && rs.tag !== oldTag; });
	if (conflict) throw new Error('Набор правил с тегом «' + tag + '» уже существует');

	var existingIdx = next.route.rule_set.findIndex(function(rs) { return rs.tag === oldTag || rs.tag === tag; });
	var existing = existingIdx >= 0 ? next.route.rule_set[existingIdx] : null;

	var rsObj = {
		tag: tag,
		type: opts.type || 'remote',
		format: opts.format || 'binary'
	};
	if (rsObj.type === 'remote') {
		var url = String(opts.url || '').trim();
		if (!/^https?:\/\/\S+$/.test(url)) throw new Error('Укажите корректный HTTP/HTTPS URL');
		rsObj.url = url;
		if (opts.update_interval) rsObj.update_interval = String(opts.update_interval).trim();
		if (next.http_clients?.length) rsObj.http_client = next.http_clients[0].tag;
		if (existing && existing.url === url && existing.initial_path) rsObj.initial_path = existing.initial_path;
	}
	else {
		var p = String(opts.path || '').trim();
		if (!p) throw new Error('Укажите путь к локальному файлу');
		rsObj.path = p;
	}

	if (existingIdx >= 0) next.route.rule_set[existingIdx] = rsObj;
	else next.route.rule_set.push(rsObj);

	if (oldTag !== tag) {
		next.route.rules = detachRuleSetTagFromRules(next.route.rules, oldTag);
		if (next.dns?.rules) next.dns.rules = detachRuleSetTagFromRules(next.dns.rules, oldTag);
	}
	next.route.rules = detachRuleSetTagFromRules(next.route.rules, tag);
	if (next.dns?.rules) next.dns.rules = detachRuleSetTagFromRules(next.dns.rules, tag);

	if (opts.policy === 'route' || opts.policy === 'reject') {
		var rule = { action: opts.policy, rule_set: [tag] };
		var inbounds = detectDefaultInbounds(next);
		if (inbounds.length) rule.inbound = inbounds;
		if (opts.policy === 'route') {
			if (!opts.outbound) throw new Error('Выберите целевой Outbound');
			rule.outbound = opts.outbound;
		}
		var srcs = Array.isArray(opts.source_ip_cidr) ? opts.source_ip_cidr : sgFmt.splitList(opts.source_ip_cidr).map(sgFmt.normalizeCidr);
		if (srcs.length) rule.source_ip_cidr = srcs;
		next.route.rules.splice(findRouteInsertIndex(next.route.rules), 0, rule);
	}

	var fakeTag = findFakeIpServer(next);
	if (opts.syncFakeIp && fakeTag) {
		next.dns = next.dns || {};
		next.dns.rules = next.dns.rules || [];
		var insertAt = next.dns.rules.findIndex(function(r) { return r && r.server === fakeTag; });
		var dnsRule = {
			action: 'route',
			server: fakeTag,
			query_type: ['A', 'AAAA'],
			rewrite_ttl: 60,
			rule_set: [tag]
		};
		next.dns.rules.splice(insertAt >= 0 ? insertAt : next.dns.rules.length, 0, dnsRule);
	}

	return next;
}

function removeGeobase(profile, tag) {
	var next = sgFmt.cloneJson(profile);
	if (next.route?.rule_set)
		next.route.rule_set = next.route.rule_set.filter(function(rs) { return rs && rs.tag !== tag; });
	if (next.route?.rules)
		next.route.rules = detachRuleSetTagFromRules(next.route.rules, tag);
	if (next.dns?.rules)
		next.dns.rules = detachRuleSetTagFromRules(next.dns.rules, tag);
	return next;
}

return baseclass.extend({
	getOutboundCategories: getOutboundCategories,
	detectDefaultInbounds: detectDefaultInbounds,
	findFakeIpServer: findFakeIpServer,
	isSimpleLanHostRule: isSimpleLanHostRule,
	upsertLanHostRule: upsertLanHostRule,
	removeLanHostRule: removeLanHostRule,
	upsertRouteRule: upsertRouteRule,
	deleteRouteRule: deleteRouteRule,
	moveRouteRule: moveRouteRule,
	upsertRuleSet: upsertRuleSet,
	deleteRuleSet: deleteRuleSet,
	upsertProxyNode: upsertProxyNode,
	deleteProxyNode: deleteProxyNode,
	upsertGroup: upsertGroup,
	deleteGroup: deleteGroup,
	findRuleSetUsages: findRuleSetUsages,
	configureGeobase: configureGeobase,
	removeGeobase: removeGeobase
});
