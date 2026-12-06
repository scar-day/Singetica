'use strict';
'require baseclass';

var SUB_PRESETS = [
	{ id: 'sing-box', name: 'sing-box (по умолчанию)', ua: 'sing-box 1.14.4', hwid: false, os: '', ver: '', model: '', fp: 'keep' },
	{ id: 'happ-android', name: 'Happ · Android (HWID)', ua: 'Happ/2.4.1/android', hwid: true, os: 'Android', ver: '14', model: 'Samsung SM-S928B', fp: 'android' },
	{ id: 'happ-ios', name: 'Happ · iOS (HWID)', ua: 'Happ/2.4.1/ios', hwid: true, os: 'iOS', ver: '18.2', model: 'iPhone16,2', fp: 'ios' },
	{ id: 'happ-win', name: 'Happ · Windows (HWID)', ua: 'Happ/2.4.1/windows', hwid: true, os: 'Windows', ver: '11', model: 'Windows PC', fp: 'chrome' },
	{ id: 'incy-android', name: 'INCY · Android (HWID)', ua: 'INCY/1.5.0/android', hwid: true, os: 'Android', ver: '14', model: 'Pixel 9 Pro', fp: 'android' },
	{ id: 'incy-ios', name: 'INCY · iOS (HWID)', ua: 'INCY/1.5.0/ios', hwid: true, os: 'iOS', ver: '18.2', model: 'iPhone15,3', fp: 'ios' },
	{ id: 'incy-win', name: 'INCY · Windows (HWID)', ua: 'INCY/1.5.0/windows', hwid: true, os: 'Windows', ver: '11', model: 'Desktop PC', fp: 'chrome' },
	{ id: 'hiddify', name: 'Hiddify Next (HWID)', ua: 'HiddifyNext/2.5.7 (android)', hwid: true, os: 'Android', ver: '14', model: 'Pixel 8', fp: 'chrome' },
	{ id: 'flclash', name: 'FlClash (HWID)', ua: 'FlClash/v0.8.75 clash-verge Platform/android', hwid: true, os: 'Android', ver: '14', model: 'OnePlus 12', fp: 'chrome' },
	{ id: 'karing', name: 'Karing (HWID)', ua: 'Karing/1.1.0', hwid: true, os: 'Android', ver: '14', model: 'Xiaomi 14', fp: 'chrome' },
	{ id: 'v2rayng', name: 'v2rayNG', ua: 'v2rayNG/1.9.30', hwid: false, os: 'Android', ver: '14', model: 'Android', fp: 'android' },
	{ id: 'v2rayn', name: 'v2rayN', ua: 'v2rayN/7.9.0', hwid: false, os: 'Windows', ver: '11', model: 'PC', fp: 'chrome' },
	{ id: 'clash-verge', name: 'Clash Verge / Mihomo', ua: 'clash-verge/v2.0.3', hwid: false, os: 'Windows', ver: '11', model: 'PC', fp: 'chrome' },
	{ id: 'shadowrocket', name: 'Shadowrocket (iOS)', ua: 'Shadowrocket/2400 CFNetwork/1496.0.7 Darwin/23.5.0', hwid: false, os: 'iOS', ver: '18.2', model: 'iPhone16,2', fp: 'safari' },
	{ id: 'nekobox', name: 'NekoBox', ua: 'NekoBox/1.3.5', hwid: false, os: 'Android', ver: '14', model: 'Android', fp: 'chrome' },
	{ id: 'custom', name: 'Свой User-Agent / HWID…', ua: '', hwid: false, os: '', ver: '', model: '', fp: 'keep' }
];

function genHex16() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), function(b) {
		return b.toString(16).padStart(2, '0');
	}).join('');
}

return baseclass.extend({
	SUB_PRESETS: SUB_PRESETS,
	genHex16: genHex16
});
