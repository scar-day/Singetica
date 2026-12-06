'use strict';

import {
	closeConnection, listConnections, listRules, measureDelay, selectNode, snapshot
} from '/usr/share/ucode/singetica/clash.uc';
import { errorMessage } from '/usr/share/ucode/singetica/config.uc';
import { discoverHosts } from '/usr/share/ucode/singetica/hosts.uc';
import { readMetrics } from '/usr/share/ucode/singetica/metrics.uc';
import { readProfile, saveMasquerade, stageProfile, storeProfile } from '/usr/share/ucode/singetica/profile.uc';
import { checkUrl, importSubscription, parseLink, probeSubscription } from '/usr/share/ucode/singetica/remote.uc';
import { initAction, pingTarget, readLogs } from '/usr/share/ucode/singetica/tools.uc';

function call(handler) {
	return function(request) {
		try {
			return handler(request.args ?? {});
		}
		catch (error) {
			return { error: errorMessage(error) };
		}
	};
}

return {
	'luci.singetica': {
		status: { args: { groups: true, metrics: true }, call: call(args => snapshot(args.groups, args.metrics)) },
		profile: { call: call(() => readProfile()) },
		save: { args: { config: '' }, call: call(args => storeProfile(args.config)) },
		stage: { args: { id: '', offset: 0, last: false, config: '' }, call: call(stageProfile) },
		subscribe: { args: { url: '', group: '' }, call: call(args => importSubscription(args.url, args.group)) },
		service: { args: { action: '' }, call: call(args => initAction(args.action)) },
		select: { args: { group: '', node: '' }, call: call(selectNode) },
		delay: { args: { node: '', url: '', timeout: 4000 }, call: call(measureDelay) },
		connections: { call: call(() => listConnections()) },
		close_connection: { args: { id: '' }, call: call(closeConnection) },
		rules: { call: call(() => listRules()) },
		hosts: { call: call(() => discoverHosts()) },
		ping: { args: { target: '', count: 3, timeout: 2 }, call: call(pingTarget) },
		logs: { args: { lines: 80 }, call: call(readLogs) },
		parse_link: { args: { link: '' }, call: call(parseLink) },
		check_url: { args: { url: '', use_masquerade: false }, call: call(checkUrl) },
		probe_subscription: { args: { url: '' }, call: call(probeSubscription) },
		masquerade: {
			args: {
				preset: '', user_agent: '', send_hwid: false, hwid: '',
				device_os: '', ver_os: '', device_model: '', utls_fp: '', apply_to_nodes: false
			},
			call: call(saveMasquerade)
		},
		metrics: { call: call(() => readMetrics()) }
	}
};
