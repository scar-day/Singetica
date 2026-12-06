'use strict';

import { execute, otherCore, shellQuote } from '/usr/share/ucode/singetica/config.uc';

function initAction(action) {
	if (action != 'start' && action != 'stop' && action != 'restart')
		die('Недопустимое действие');
	if (action != 'stop' && otherCore())
		die('Уже работает другой sing-box. Остановите Forkop перед запуском этой службы');
	const result = execute('/etc/init.d/singetica ' + action + ' 2>&1');
	if (result.code !== 0)
		die('Служба не выполнила команду. Если работает Forkop, сначала остановите его. Проверьте системный журнал');
	return { ok: true };
}

function pingTarget(args) {
	const target = trim(args.target ?? '');
	if (!match(target, /^[A-Za-z0-9][A-Za-z0-9._:-]{0,252}$/))
		die('Укажите корректный хост или IP-адрес');
	let count = int(args.count || 3);
	if (count < 1) count = 1;
	if (count > 6) count = 6;
	let timeout = int(args.timeout || 2);
	if (timeout < 1) timeout = 1;
	if (timeout > 5) timeout = 5;

	const v6 = index(target, ':') >= 0 ? ' -6' : '';
	const res = execute('/bin/ping' + v6 + ' -c ' + count + ' -W ' + timeout + ' -- ' + shellQuote(target) + ' 2>&1');
	const out = res.output;
	const hdr = match(out, /PING[[:space:]]+[^[:space:]]+[[:space:]]+\(([^)]+)\)/);
	const replies = [];
	for (let line in split(out, '\n')) {
		const rm = match(line, /seq=([0-9]+)[[:space:]]+ttl=([0-9]+)[[:space:]]+time=([0-9.]+)[[:space:]]*ms/);
		if (rm)
			push(replies, { seq: int(rm[1]), ttl: int(rm[2]), time_ms: +rm[3] });
	}
	const stats = match(out, /([0-9]+)[[:space:]]+packets transmitted,[[:space:]]+([0-9]+)[[:space:]]+packets received,[[:space:]]+([0-9]+)% packet loss/);
	const rtt = match(out, /min\/avg\/max = ([0-9.]+)\/([0-9.]+)\/([0-9.]+)[[:space:]]*ms/);
	const transmitted = stats ? int(stats[1]) : count;
	const received = stats ? int(stats[2]) : length(replies);
	const loss_pct = stats ? int(stats[3]) : (transmitted > 0 ? int(((transmitted - received) * 100) / transmitted) : 100);
	return {
		ok: received > 0,
		target,
		ip: hdr ? hdr[1] : null,
		transmitted,
		received,
		loss_pct,
		min_ms: rtt ? +rtt[1] : null,
		avg_ms: rtt ? +rtt[2] : null,
		max_ms: rtt ? +rtt[3] : null,
		replies,
		raw: substr(out, 0, 4096)
	};
}

function readLogs(args) {
	let lines = int(args.lines || 80);
	if (lines < 10) lines = 10;
	if (lines > 200) lines = 200;
	const res = execute('logread -e sing-box 2>/dev/null | tail -n ' + lines);
	return { lines: filter(split(trim(res.output), '\n'), line => length(line) > 0) };
}

export { initAction, pingTarget, readLogs };
