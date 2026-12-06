'use strict';

import { glob, readfile } from 'fs';
import { api, processInfo } from '/usr/share/ucode/singetica/clash.uc';
import { isValidClientIp } from '/usr/share/ucode/singetica/profile.uc';

function readMetrics() {
	let cpu = null;
	const statRaw = readfile('/proc/stat') ?? '';
	const statLine = split(statRaw, '\n')[0] ?? '';
	const cpuCols = split(trim(statLine), /[[:space:]]+/);
	if (length(cpuCols) >= 5 && cpuCols[0] == 'cpu') {
		let total = 0;
		for (let i = 1; i < length(cpuCols); i++)
			total += int(cpuCols[i]);
		cpu = {
			total_ticks: total,
			idle_ticks: int(cpuCols[4]) + (length(cpuCols) > 5 ? int(cpuCols[5]) : 0)
		};
	}

	const laCols = split(trim(readfile('/proc/loadavg') ?? ''), /[[:space:]]+/);
	const loadavg = length(laCols) >= 3 ? [+laCols[0], +laCols[1], +laCols[2]] : [];

	const upCols = split(trim(readfile('/proc/uptime') ?? ''), /[[:space:]]+/);
	const uptime_sec = length(upCols) >= 1 ? int(+upCols[0]) : null;

	const tempRaw = trim(readfile('/sys/class/thermal/thermal_zone0/temp') ?? '');
	const temp_c = match(tempRaw, /^[0-9]+$/) ? (int(tempRaw) / 1000.0) : null;

	const memRaw = readfile('/proc/meminfo') ?? '';
	const mTot = match(memRaw, /MemTotal:[[:space:]]+([0-9]+)/);
	const mAvail = match(memRaw, /MemAvailable:[[:space:]]+([0-9]+)/);
	const mFree = match(memRaw, /MemFree:[[:space:]]+([0-9]+)/);
	const mCache = match(memRaw, /Cached:[[:space:]]+([0-9]+)/);
	const total_kib = mTot ? int(mTot[1]) : 0;
	const avail_kib = mAvail ? int(mAvail[1]) : (mFree ? int(mFree[1]) : 0);
	const mem = {
		total_kib,
		avail_kib,
		used_kib: total_kib > avail_kib ? (total_kib - avail_kib) : 0,
		cached_kib: mCache ? int(mCache[1]) : 0
	};

	const proc = processInfo();
	let procMetrics = null;
	if (proc.pid) {
		const pStat = readfile('/proc/' + proc.pid + '/status') ?? '';
		const tm = match(pStat, /Threads:[[:space:]]+([0-9]+)/);
		procMetrics = {
			pid: proc.pid,
			rss_kib: proc.rss_kib,
			uptime_sec: proc.uptime_sec,
			threads: tm ? int(tm[1]) : null,
			fds: length(glob('/proc/' + proc.pid + '/fd/*') ?? [])
		};
	}

	let traffic = null;
	if (proc.pid) {
		try {
			const data = api('/connections', null, 2);
			const conns = data.connections ?? [];
			let tcp_count = 0;
			let udp_count = 0;
			const outMap = {};
			const cliMap = {};
			const ruleMap = {};

			for (let c in conns) {
				const md = c.metadata ?? {};
				const net = lc(md.network ?? '');
				if (net == 'tcp') tcp_count++;
				else if (net == 'udp') udp_count++;

				const rx = c.download ?? 0;
				const tx = c.upload ?? 0;
				const chains = c.chains ?? [];
				const outName = length(chains) ? chains[length(chains) - 1] : 'direct';
				if (!outMap[outName]) outMap[outName] = { name: outName, conns: 0, rx: 0, tx: 0 };
				outMap[outName].conns++;
				outMap[outName].rx += rx;
				outMap[outName].tx += tx;

				const sip = md.sourceIP;
				if (isValidClientIp(sip)) {
					if (!cliMap[sip]) cliMap[sip] = { ip: sip, conns: 0, rx: 0, tx: 0 };
					cliMap[sip].conns++;
					cliMap[sip].rx += rx;
					cliMap[sip].tx += tx;
				}

				const rName = c.rule || 'final';
				if (!ruleMap[rName]) ruleMap[rName] = { rule: rName, conns: 0, rx: 0, tx: 0 };
				ruleMap[rName].conns++;
				ruleMap[rName].rx += rx;
				ruleMap[rName].tx += tx;
			}

			const topList = (tbl, limit) => {
				const arr = [];
				for (let k, v in tbl) push(arr, v);
				sort(arr, (a, b) => (b.rx + b.tx) - (a.rx + a.tx));
				return length(arr) > limit ? slice(arr, 0, limit) : arr;
			};

			traffic = {
				upload_total: data.uploadTotal ?? 0,
				download_total: data.downloadTotal ?? 0,
				memory_bytes: data.memory ?? 0,
				connections_count: length(conns),
				tcp_count,
				udp_count,
				by_outbound: topList(outMap, 8),
				by_client: topList(cliMap, 8),
				by_rule: topList(ruleMap, 8)
			};
		}
		catch (error) {}
	}

	return {
		system: { cpu, loadavg, uptime_sec, temp_c, mem },
		process: procMetrics,
		traffic
	};
}

export { readMetrics };
