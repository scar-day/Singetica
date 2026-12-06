'use strict';

import { readfile } from 'fs';
import { api, processInfo } from '/usr/share/ucode/singetica/clash.uc';
import { execute } from '/usr/share/ucode/singetica/config.uc';
import { isValidClientIp } from '/usr/share/ucode/singetica/profile.uc';

function ipSortKey(ip) {
	const parts = split(ip, '.');
	if (length(parts) != 4)
		return 0x7fffffff;
	return (int(parts[0]) << 24) + (int(parts[1]) << 16) + (int(parts[2]) << 8) + int(parts[3]);
}

function discoverHosts() {
	const byIp = {};
	const ensure = ip => {
		if (!byIp[ip])
			byIp[ip] = { ip, mac: '', hostname: '', state: '', active_conns: 0, upload: 0, download: 0, source: [] };
		return byIp[ip];
	};

	const leasesRaw = readfile('/tmp/dhcp.leases') ?? '';
	for (let line in split(trim(leasesRaw), '\n')) {
		if (!line)
			continue;
		const cols = split(line, /[[:space:]]+/);
		if (length(cols) >= 4 && isValidClientIp(cols[2])) {
			const entry = ensure(cols[2]);
			entry.mac = lc(cols[1]);
			if (cols[3] != '*')
				entry.hostname = cols[3];
			push(entry.source, 'dhcp');
		}
	}

	const neigh = execute('ip -4 neigh show dev br-lan 2>/dev/null');
	for (let line in split(trim(neigh.output), '\n')) {
		if (!line)
			continue;
		const m = match(line, /^([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)[[:space:]]+(lladdr[[:space:]]+([0-9A-Fa-f:]+)[[:space:]]+)?([A-Z]+)/);
		if (m && isValidClientIp(m[1])) {
			const entry = ensure(m[1]);
			if (m[3] && !entry.mac)
				entry.mac = lc(m[3]);
			entry.state = m[4];
			push(entry.source, 'neigh');
		}
	}

	if (processInfo().pid) {
		try {
			const conns = api('/connections', null, 2).connections ?? [];
			for (let conn in conns) {
				const sip = conn.metadata?.sourceIP;
				if (!isValidClientIp(sip))
					continue;
				const entry = ensure(sip);
				entry.active_conns++;
				entry.upload += (conn.upload ?? 0);
				entry.download += (conn.download ?? 0);
			}
		}
		catch (error) {}
	}

	const hosts = [];
	for (let ip, entry in byIp) {
		entry.online = entry.state == 'REACHABLE' || entry.state == 'DELAY'
			|| entry.state == 'PROBE' || entry.active_conns > 0;
		push(hosts, entry);
	}
	sort(hosts, (a, b) => {
		if (a.online != b.online)
			return a.online ? -1 : 1;
		return ipSortKey(a.ip) - ipSortKey(b.ip);
	});
	return { hosts };
}

export { discoverHosts };
