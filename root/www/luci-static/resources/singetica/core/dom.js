'use strict';
'require baseclass';
'require ui';
'require singetica.core.icons as sgIcons';

var BOOL_ATTRS = { disabled: 1, checked: 1, selected: 1, hidden: 1, readonly: 1, required: 1, multiple: 1 };
var themeWatchAttached = false;

function el(tag, attrs, children) {
	var clean = {};
	var hasTextareaVal = false;
	var textareaVal = '';
	if (attrs) {
		Object.keys(attrs).forEach(function(k) {
			var v = attrs[k];
			if (v == null) return;
			if (BOOL_ATTRS[k]) {
				if (v) clean[k] = '';
				return;
			}
			if (tag === 'textarea' && k === 'value') {
				hasTextareaVal = true;
				textareaVal = String(v);
				return;
			}
			clean[k] = v;
		});
	}
	var node = E(tag, clean, children || []);
	if (hasTextareaVal && node) node.value = textareaVal;
	return node;
}

function notice(message, kind) {
	ui.addNotification(null, E('p', {}, [message]), kind || 'info');
}

function replacePreservingFocus(container, children) {
	var focused = document.activeElement;
	var key = focused && container.contains(focused) ? focused.getAttribute('data-sg-focus') : null;
	var selStart = key && typeof focused.selectionStart === 'number' ? focused.selectionStart : null;
	var selEnd = key && typeof focused.selectionEnd === 'number' ? focused.selectionEnd : null;
	container.replaceChildren.apply(container, children);
	if (key) {
		var target = container.querySelector('[data-sg-focus="' + key + '"]');
		if (target) {
			target.focus({ preventScroll: true });
			if (selStart != null && typeof target.setSelectionRange === 'function') {
				try { target.setSelectionRange(selStart, selEnd); } catch (e) {}
			}
		}
	}
}

function showModal(titleText, bodyNodes, onSave) {
	var backdrop = el('div', { class: 'sg-modal-backdrop' });
	var onKey = function(ev) {
		if (ev.key === 'Escape') close();
	};
	var close = function() {
		document.removeEventListener('keydown', onKey);
		backdrop.remove();
	};
	document.addEventListener('keydown', onKey);
	backdrop.addEventListener('click', function(ev) {
		if (ev.target === backdrop) close();
	});

	var saveBtn = el('button', { type: 'button', class: 'sg-btn sg-btn-primary' }, ['Сохранить']);
	var saveApplyBtn = el('button', { type: 'button', class: 'sg-btn' }, ['Сохранить и применить']);
	var cancelBtn = el('button', { type: 'button', class: 'sg-btn sg-btn-ghost' }, ['Отмена']);
	cancelBtn.addEventListener('click', close);

	var runSave = async function(apply) {
		saveBtn.disabled = true;
		saveApplyBtn.disabled = true;
		try {
			await onSave(apply);
			close();
		}
		catch (err) {
			notice(err.message, 'error');
			saveBtn.disabled = false;
			saveApplyBtn.disabled = false;
		}
	};
	saveBtn.addEventListener('click', function() { runSave(false); });
	saveApplyBtn.addEventListener('click', function() { runSave(true); });

	var modal = el('div', { class: 'sg-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': titleText }, [
		el('div', { class: 'sg-modal-head' }, [
			el('h3', {}, [titleText]),
			el('button', { type: 'button', class: 'sg-btn sg-btn-sm sg-btn-ghost sg-btn-icon', 'aria-label': 'Закрыть', click: close }, [sgIcons.svgIcon('close', 16)])
		]),
		el('div', {}, bodyNodes),
		el('div', { class: 'sg-modal-foot' }, [cancelBtn, saveApplyBtn, saveBtn])
	]);
	backdrop.appendChild(modal);
	document.body.appendChild(backdrop);
	return { close: close, modal: modal };
}

function syncHostTheme() {
	var rootEl = document.documentElement;
	var media = String((L.env && L.env.media_base) || '').toLowerCase();
	var csRoot = getComputedStyle(rootEl);
	var theme = 'generic';
	if (media.indexOf('proton') >= 0 || csRoot.getPropertyValue('--proton-card-solid').trim())
		theme = 'proton2025';
	else if (media.indexOf('bootstrap') >= 0 || csRoot.getPropertyValue('--background-color-high').trim())
		theme = 'bootstrap';
	else if (media.indexOf('argon') >= 0)
		theme = 'argon';
	else if (media.indexOf('openwrt2020') >= 0 || csRoot.getPropertyValue('--main-bright-color').trim())
		theme = 'openwrt2020';
	else if (media.indexOf('material') >= 0)
		theme = 'material';

	var dt = rootEl.getAttribute('data-theme');
	var dm = rootEl.getAttribute('data-darkmode');
	var scheme = '';
	if (dt === 'light' || dm === 'false')
		scheme = 'light';
	else if (dt === 'dark' || dm === 'true')
		scheme = 'dark';
	else {
		var bg = getComputedStyle(document.body).backgroundColor || csRoot.backgroundColor || '';
		var m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/);
		if (m && (m[4] === undefined || parseFloat(m[4]) > 0.05)) {
			var lum = 0.299 * (+m[1]) + 0.587 * (+m[2]) + 0.114 * (+m[3]);
			scheme = lum < 140 ? 'dark' : 'light';
		}
		else {
			scheme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
		}
	}
	rootEl.dataset.sgTheme = theme;
	rootEl.dataset.sgScheme = scheme;
}

function watchHostTheme() {
	syncHostTheme();
	if (themeWatchAttached) return;
	themeWatchAttached = true;
	if (typeof MutationObserver !== 'undefined') {
		new MutationObserver(syncHostTheme).observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme', 'data-darkmode', 'class']
		});
	}
	if (window.matchMedia) {
		var mm = window.matchMedia('(prefers-color-scheme: dark)');
		if (mm.addEventListener) mm.addEventListener('change', syncHostTheme);
	}
}

return baseclass.extend({
	el: el,
	notice: notice,
	replacePreservingFocus: replacePreservingFocus,
	showModal: showModal,
	syncHostTheme: syncHostTheme,
	watchHostTheme: watchHostTheme
});
