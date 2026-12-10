'use strict';
'require view';
'require poll';
'require singetica.core.rpc as sgRpc';
'require singetica.core.dom as sgDom';
'require singetica.core.icons as sgIcons';
'require singetica.core.format as sgFmt';
'require singetica.core.profile as sgProfile';
'require singetica.views.overview as overviewMod';
'require singetica.views.metrics as metricsMod';
'require singetica.views.proxies as proxiesMod';
'require singetica.views.hosts as hostsMod';
'require singetica.views.geobases as geobasesMod';
'require singetica.views.connections as connectionsMod';
'require singetica.views.diagnostics as diagnosticsMod';
'require singetica.views.subscriptions as subscriptionsMod';

var CSS_VER = '0.3.1';
var CSS_FILES = ['theme.css', 'base.css', 'components.css', 'views.css', 'responsive.css'];

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

return view.extend({
	load: function() {
		return sgRpc.calls.status(true, true).then(sgRpc.checked);
	},

	render: function(initial) {
		sgDom.watchHostTheme();

		var status = initial || {};
		var currentTab = 'overview';
		var profileObj = null;
		var profileLoading = null;
		var serviceBusy = false;

		var prevTraffic = null;
		var prevTs = null;
		var speedSamples = [];
		var curRxBps = 0;
		var curTxBps = 0;

		var subCtrl = null;

		async function ensureProfile(force) {
			if (profileObj && !force) return profileObj;
			if (profileLoading) return profileLoading;
			profileLoading = sgRpc.calls.profile().then(sgRpc.checked).then(function(res) {
				profileObj = JSON.parse(res.config || '{}');
				if (subCtrl) subCtrl.sync(res);
				return profileObj;
			}).finally(function() {
				profileLoading = null;
			});
			return profileLoading;
		}

		var ctx = {
			getStatus: function() { return status; },
			getSpeedState: function() { return { samples: speedSamples, rxBps: curRxBps, txBps: curTxBps }; },
			getLocalDelays: function() { return proxiesCtrl.getLocalDelays(); },
			getProfile: function() { return profileObj; },
			ensureProfile: function() { return ensureProfile(false); },
			reloadProfile: function() { return ensureProfile(true); },
			refreshStatus: function() { return refresh(true); },
			showTab: function(name) { showTab(name); },
			selectGroup: function(name) { proxiesCtrl.selectGroup(name); },
			openAddProxyModal: function(groupTag) { hostsCtrl.openAddProxyModal(groupTag); },
			onAddHostRule: function(prefill) {
				showTab('hosts');
				hostsCtrl.openAddRuleModal(prefill);
			},
			refreshHosts: function() { return hostsCtrl.refreshHosts(); },
			getCachedHosts: function() { return hostsCtrl.getCachedHosts(); },
			toggleGlobalMode: function() { return toggleGlobalMode(); }
		};

		var overviewCtrl = overviewMod.create(ctx);
		var metricsCtrl = metricsMod.create(ctx);
		var proxiesCtrl = proxiesMod.create(ctx);
		var hostsCtrl = hostsMod.create(ctx);
		var geoCtrl = geobasesMod.create(ctx);
		var connCtrl = connectionsMod.create(ctx);
		var diagCtrl = diagnosticsMod.create(ctx);
		subCtrl = subscriptionsMod.create(ctx);

		var statusBadge = el('span', { class: 'sg-pill' });
		var metaBadges = el('div', { class: 'sg-brand-sub' });
		var headerActions = el('div', { class: 'sg-header-actions' });
		var connBadge = el('span', { class: 'sg-tab-badge sg-num' }, ['0']);
		var tabButtons = {};

		var panes = {
			overview: overviewCtrl.element,
			metrics: metricsCtrl.element,
			proxies: proxiesCtrl.element,
			hosts: hostsCtrl.element,
			geobases: geoCtrl.element,
			connections: connCtrl.element,
			diagnostics: diagCtrl.element,
			config: subCtrl.element
		};

		async function doService(actionName) {
			if (serviceBusy) return;
			serviceBusy = true;
			renderHeader();
			try {
				sgRpc.checked(await sgRpc.calls.service(actionName));
				sgDom.notice(actionName === 'stop' ? 'Служба остановлена.' : 'Команда ' + actionName + ' выполнена.');
				await new Promise(function(resolve) { setTimeout(resolve, 600); });
				await refresh(true);
				setTimeout(function() { refresh(true).catch(function() {}); }, 1500);
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				serviceBusy = false;
				renderHeader();
			}
		}

		async function toggleGlobalMode() {
			if (serviceBusy) return;
			serviceBusy = true;
			renderHeader();
			try {
				var prof = await ensureProfile();
				var summary = sgProfile.getRoutingModeSummary(prof);
				var cats = sgProfile.getOutboundCategories(prof);
				var next;
				var msg;
				if (summary.isFinalDirect) {
					var target = cats.groups[0]?.tag || cats.nodes[0]?.tag;
					if (!target)
						throw new Error('Сначала добавьте прокси-узел или группу выбора');
					next = sgProfile.applyRoutingMode(prof, {
						mode: 'all',
						proxyOutbound: target,
						directTag: summary.directTag,
						keepPrivateDirect: true,
						preserveBypass: true
					});
					msg = 'Глобальный режим: Всё через прокси → ' + sgFmt.displayName(target);
				}
				else {
					next = sgProfile.applyRoutingMode(prof, {
						mode: 'rules',
						directTag: summary.directTag
					});
					msg = 'Глобальный режим: По спискам (Direct)';
				}
				await sgRpc.saveConfig(next);
				await ensureProfile(true);
				if (status.running) {
					sgRpc.checked(await sgRpc.calls.service('restart'));
					await new Promise(function(resolve) { setTimeout(resolve, 600); });
				}
				await refresh(true);
				if (currentTab === 'geobases') geoCtrl.refresh();
				else if (currentTab === 'hosts') hostsCtrl.activate();
				sgDom.notice(msg);
			}
			catch (err) {
				sgDom.notice(err.message, 'error');
			}
			finally {
				serviceBusy = false;
				renderHeader();
			}
		}

		function renderHeader() {
			if (status.running) {
				statusBadge.className = 'sg-pill sg-pill-ok';
				statusBadge.replaceChildren(el('span', { class: 'sg-dot online' }), 'Работает');
			}
			else if (!status.binary) {
				statusBadge.className = 'sg-pill sg-pill-bad';
				statusBadge.replaceChildren(el('span', { class: 'sg-dot offline' }), 'Нет sing-box');
			}
			else {
				statusBadge.className = 'sg-pill sg-pill-bad';
				statusBadge.replaceChildren(el('span', { class: 'sg-dot offline' }), status.exit_code > 0 ? ('Ошибка #' + status.exit_code) : 'Остановлена');
			}

			var subs = [];
			if (status.version) subs.push(el('span', {}, [status.version]));
			if (status.rss_kib > 0) subs.push(el('span', { class: 'sg-num' }, ['RSS: ' + (status.rss_kib / 1024).toFixed(1) + ' МиБ']));
			if (status.uptime_sec != null) subs.push(el('span', { class: 'sg-num' }, ['Аптайм: ' + sgFmt.formatUptime(status.uptime_sec)]));
			if (status.pending) subs.push(el('span', { class: 'sg-pill sg-pill-warn' }, ['Есть неприменённый профиль']));
			metaBadges.replaceChildren.apply(metaBadges, subs.length ? subs : [el('span', {}, ['OpenWrt Router Dashboard'])]);

			var isGlobal = !!(status.route_final && status.route_direct && status.route_final !== status.route_direct);
			var btns = [
				el('button', {
					type: 'button',
					class: 'sg-btn ' + (isGlobal ? 'sg-btn-warn' : ''),
					disabled: serviceBusy,
					title: isGlobal ? 'Переключить на маршрутизацию по спискам (Direct)' : 'Направить весь трафик через прокси',
					click: function() { toggleGlobalMode(); }
				}, [sgIcons.svgIcon('geo', 14), isGlobal ? ('Глобально: ВСЁ (' + sgFmt.displayName(status.route_final) + ')') : 'Глобально: По спискам'])
			];
			if (status.running) {
				btns.push(el('button', {
					type: 'button',
					class: 'sg-btn ' + (status.pending ? 'sg-btn-warn' : 'sg-btn-primary'),
					disabled: serviceBusy,
					click: function() { doService('restart'); }
				}, [sgIcons.svgIcon('refresh', 14), status.pending ? 'Применить профиль' : 'Перезапустить']));
				btns.push(el('button', {
					type: 'button', class: 'sg-btn sg-btn-danger',
					disabled: serviceBusy,
					click: function() { doService('stop'); }
				}, [sgIcons.svgIcon('stop', 13), 'Остановить']));
			}
			else if (status.binary) {
				btns.push(el('button', {
					type: 'button', class: 'sg-btn sg-btn-primary',
					disabled: serviceBusy,
					click: function() { doService('start'); }
				}, [sgIcons.svgIcon('play', 13), 'Запустить']));
			}
			headerActions.replaceChildren.apply(headerActions, btns);

			var connCnt = status.traffic?.connections_count;
			connBadge.textContent = connCnt != null ? String(connCnt) : '0';
		}

		function showTab(name) {
			currentTab = name;
			Object.keys(tabButtons).forEach(function(k) {
				var active = k === name;
				tabButtons[k].setAttribute('aria-selected', String(active));
				panes[k].hidden = !active;
				if (!active) panes[k].classList.remove('sg-pane-enter');
			});
			void panes[name].offsetWidth;
			panes[name].classList.add('sg-pane-enter');
			if (name === 'overview') overviewCtrl.render();
			else if (name === 'metrics') metricsCtrl.refresh();
			else if (name === 'proxies') proxiesCtrl.render();
			else if (name === 'hosts') hostsCtrl.activate();
			else if (name === 'geobases') geoCtrl.activate();
			else if (name === 'connections') connCtrl.refresh();
			else if (name === 'diagnostics') diagCtrl.activate();
			else if (name === 'config') subCtrl.activate();
		}

		function recordSpeed(next) {
			var t = next.traffic;
			var now = Date.now();
			if (next.running && t) {
				if (prevTraffic && prevTs && now > prevTs) {
					var dt = (now - prevTs) / 1000;
					curRxBps = Math.max(0, (t.download_total - prevTraffic.download_total) / dt);
					curTxBps = Math.max(0, (t.upload_total - prevTraffic.upload_total) / dt);
					speedSamples.push({ ts: now, rx: curRxBps, tx: curTxBps });
					if (speedSamples.length > 30) speedSamples.shift();
				}
				prevTraffic = t;
				prevTs = now;
			}
			else {
				prevTraffic = null;
				prevTs = null;
				curRxBps = 0;
				curTxBps = 0;
			}
		}

		async function refresh(forceGroups) {
			var needGroups = forceGroups || currentTab === 'overview' || currentTab === 'proxies' || currentTab === 'diagnostics';
			var next = sgRpc.checked(await sgRpc.calls.status(needGroups, true));
			if (next.running && !next.groups && !next.api_error && status.groups)
				next.groups = status.groups;
			if (next.running && !next.proxies && status.proxies)
				next.proxies = status.proxies;
			if (next.running && !next.delays && status.delays)
				next.delays = status.delays;
			if (!next.running)
				proxiesCtrl.getLocalDelays().clear();
			status = next;
			recordSpeed(next);
			metricsCtrl.pushFromStatus(next);
			renderHeader();
			if (currentTab === 'overview') overviewCtrl.render();
			else if (currentTab === 'proxies') proxiesCtrl.render();
		}

		var tabDefs = [
			['overview', 'Обзор', 'overview'],
			['metrics', 'Метрики', 'metrics'],
			['proxies', 'Прокси', 'proxies'],
			['hosts', 'Хосты', 'hosts'],
			['geobases', 'Геобазы', 'geo'],
			['connections', 'Соединения', 'connections'],
			['diagnostics', 'Пинг и логи', 'ping'],
			['config', 'Подписки и JSON', 'code']
		];

		var nav = el('div', { class: 'sg-nav', role: 'tablist' }, tabDefs.map(function(def) {
			var parts = [sgIcons.svgIcon(def[2], 15), def[1]];
			if (def[0] === 'connections') parts.push(connBadge);
			var btn = el('button', {
				type: 'button', role: 'tab', class: 'sg-tab',
				click: function() { showTab(def[0]); }
			}, parts);
			tabButtons[def[0]] = btn;
			return btn;
		}));

		var header = el('div', { class: 'sg-header' }, [
			el('div', { class: 'sg-brand' }, [
				el('div', { class: 'sg-logo' }, [sgIcons.svgIcon('logo', 32)]),
				el('div', {}, [
					el('div', { class: 'sg-brand-title' }, ['Singetica', statusBadge]),
					metaBadges
				])
			]),
			headerActions
		]);

		var cssLinks = CSS_FILES.map(function(file) {
			return el('link', {
				rel: 'stylesheet',
				href: L.resource('singetica/styles/' + file) + '?v=' + CSS_VER
			});
		});

		recordSpeed(status);
		metricsCtrl.pushFromStatus(status);
		renderHeader();
		showTab('overview');

		var tick = 0;
		poll.add(function() {
			tick++;
			var activeLive = currentTab === 'overview' || currentTab === 'metrics' || currentTab === 'proxies' || currentTab === 'connections';
			if (!activeLive && (tick % 3 !== 0))
				return Promise.resolve();
			var p = refresh(false).catch(function() {});
			if (currentTab === 'metrics' && !metricsCtrl.isPaused())
				metricsCtrl.refresh();
			if (currentTab === 'connections' && !connCtrl.isPaused())
				connCtrl.refresh();
			return p;
		}, 3);

		return el('div', { class: 'sg-root' }, cssLinks.concat([
			header, nav,
			panes.overview, panes.metrics, panes.proxies, panes.hosts,
			panes.geobases, panes.connections, panes.diagnostics, panes.config
		]));
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
