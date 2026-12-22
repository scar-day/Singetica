'use strict';
'require baseclass';

function displayName(name) {
	if (!name) return '—';
	return name === 'sub-selection' ? 'Подписка' :
		name.replace(/^sub:/, '').replace(/^[^·]+\/sub[0-9]+ · /, '');
}

function formatBytes(bytes) {
	var n = Number(bytes) || 0;
	if (n < 1024) return Math.round(n) + ' Б';
	var units = ['КиБ', 'МиБ', 'ГиБ', 'ТиБ'];
	var i = -1;
	do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
	return n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2) + ' ' + units[i];
}

function formatSpeed(bps) {
	return formatBytes(bps) + '/с';
}

function formatUptime(sec) {
	if (sec == null || sec < 0) return '—';
	var d = Math.floor(sec / 86400);
	var h = Math.floor((sec % 86400) / 3600);
	var m = Math.floor((sec % 3600) / 60);
	var s = Math.floor(sec % 60);
	if (d > 0) return d + 'д ' + h + 'ч';
	if (h > 0) return h + 'ч ' + m + 'м';
	if (m > 0) return m + 'м ' + s + 'с';
	return s + 'с';
}

function latencyClass(delay) {
	if (delay === 0) return 'sg-lat-fail';
	if (!(delay > 0)) return '';
	if (delay < 150) return 'sg-lat-good';
	if (delay < 400) return 'sg-lat-mid';
	return 'sg-lat-bad';
}

function latencyText(delay, testing) {
	if (testing) return '…';
	if (delay > 0) return Math.round(delay) + ' мс';
	return delay === 0 ? 'Таймаут' : 'Пинг';
}

function splitList(text) {
	return String(text || '')
		.split(/[\n,]+/)
		.map(function(s) { return s.trim(); })
		.filter(Boolean);
}

function normalizeCidr(value) {
	var v = String(value || '').trim();
	if (!v) return '';
	if (v.indexOf('/') >= 0) return v;
	if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) return v + '/32';
	if (v.indexOf(':') >= 0) return v + '/128';
	return v;
}

function isValidHostCidr(value) {
	var v = String(value || '').trim();
	if (!v) return false;
	var slash = v.indexOf('/');
	var addr = slash >= 0 ? v.slice(0, slash) : v;
	var prefixStr = slash >= 0 ? v.slice(slash + 1) : '';
	if (slash >= 0 && !/^\d{1,3}$/.test(prefixStr)) return false;

	if (addr.indexOf(':') >= 0) {
		if (slash >= 0 && (Number(prefixStr) < 1 || Number(prefixStr) > 128)) return false;
		if (addr === '::' || addr === '::1') return false;
		return /^[0-9a-fA-F:]+$/.test(addr) && addr.indexOf(':::') < 0;
	}

	var parts = addr.split('.');
	if (parts.length !== 4) return false;
	var octs = parts.map(function(p) {
		if (!/^\d{1,3}$/.test(p) || (p.length > 1 && p[0] === '0')) return -1;
		return Number(p);
	});
	if (octs.some(function(n) { return n < 0 || n > 255; })) return false;
	if (slash >= 0 && (Number(prefixStr) < 1 || Number(prefixStr) > 32)) return false;
	var a = octs[0], b = octs[1];
	if (a === 0 || a === 127 || a >= 224) return false;
	if (a === 169 && b === 254) return false;
	return true;
}

function isValidServerHost(host) {
	var h = String(host || '').trim();
	if (!h || h.length > 253) return false;
	var low = h.toLowerCase();
	if (low === 'localhost' || low === '::' || low === '::1' || /^0+$/.test(low)) return false;
	if (h.indexOf(':') >= 0) {
		if (!/^[0-9a-fA-F:]+$/.test(h) || h.indexOf(':::') >= 0) return false;
		var nz = low.replace(/[0:]/g, '');
		return nz.length > 0 && nz !== '1';
	}
	if (/^[0-9.]+$/.test(h)) {
		var parts = h.split('.');
		if (parts.length !== 4) return false;
		var octs = parts.map(function(p) {
			if (!/^\d{1,3}$/.test(p) || (p.length > 1 && p[0] === '0')) return -1;
			return Number(p);
		});
		if (octs.some(function(n) { return n < 0 || n > 255; })) return false;
		var a = octs[0], b = octs[1];
		if (a === 0 || a === 127 || a >= 224 || (a === 169 && b === 254)) return false;
		return true;
	}
	if (h.indexOf('.') <= 0) return false;
	return h.split('.').every(function(lbl) {
		return lbl.length >= 1 && lbl.length <= 63 && /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$/.test(lbl);
	});
}

function formatSkippedSummary(skipped, reasons) {
	var n = Number(skipped) || 0;
	if (n <= 0) return '';
	var r = reasons || {};
	var parts = [];
	if (r.xhttp > 0) parts.push(r.xhttp + ' XHTTP (не поддерживается sing-box)');
	if (r.transport > 0) parts.push(r.transport + ' неподд. транспорт');
	if (r.invalid_host > 0) parts.push(r.invalid_host + ' служебных строк');
	if (r.scheme > 0) parts.push(r.scheme + ' неподд. схема');
	if (r.other > 0) parts.push(r.other + ' прочее');
	return 'пропущено ' + n + (parts.length ? (': ' + parts.join(', ')) : '');
}

function cloneJson(obj) {
	return JSON.parse(JSON.stringify(obj));
}

return baseclass.extend({
	displayName: displayName,
	formatBytes: formatBytes,
	formatSpeed: formatSpeed,
	formatUptime: formatUptime,
	latencyClass: latencyClass,
	latencyText: latencyText,
	splitList: splitList,
	normalizeCidr: normalizeCidr,
	isValidHostCidr: isValidHostCidr,
	isValidServerHost: isValidServerHost,
	formatSkippedSummary: formatSkippedSummary,
	cloneJson: cloneJson
});
