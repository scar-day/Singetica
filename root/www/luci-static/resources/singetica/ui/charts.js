'use strict';
'require baseclass';
'require singetica.core.dom as sgDom';
'require singetica.core.format as sgFmt';

function el(tag, attrs, children) {
	return sgDom.el(tag, attrs, children);
}

/* Single-pigment Ultraviolet ramp (data-viz.md) */
var PALETTE = [
	'var(--sg-series-1)',
	'var(--sg-series-2)',
	'var(--sg-series-3)',
	'var(--sg-series-4)',
	'var(--sg-series-5)',
	'var(--sg-series-6)'
];

function monotonicPath(pts, topY, botY) {
	var n = pts.length;
	if (!n) return '';
	if (n === 1) return 'M' + pts[0][0] + ',' + pts[0][1];
	var d = [];
	var i;
	for (i = 0; i < n - 1; i++) {
		var dx = pts[i + 1][0] - pts[i][0];
		d.push(dx > 0 ? (pts[i + 1][1] - pts[i][1]) / dx : 0);
	}
	var m = [d[0]];
	for (i = 1; i < n - 1; i++) {
		m.push((d[i - 1] * d[i] <= 0) ? 0 : (d[i - 1] + d[i]) / 2);
	}
	m.push(d[n - 2]);

	var path = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
	for (i = 0; i < n - 1; i++) {
		var step = (pts[i + 1][0] - pts[i][0]) / 3;
		var y1 = Math.max(topY, Math.min(botY, pts[i][1] + m[i] * step));
		var y2 = Math.max(topY, Math.min(botY, pts[i + 1][1] - m[i + 1] * step));
		path += ' C' + (pts[i][0] + step).toFixed(1) + ',' + y1.toFixed(1) +
			' ' + (pts[i + 1][0] - step).toFixed(1) + ',' + y2.toFixed(1) +
			' ' + pts[i + 1][0].toFixed(1) + ',' + pts[i + 1][1].toFixed(1);
	}
	return path;
}

function fmtTime(ts) {
	if (!ts) return '';
	var d = new Date(ts);
	return String(d.getHours()).padStart(2, '0') + ':' +
		String(d.getMinutes()).padStart(2, '0') + ':' +
		String(d.getSeconds()).padStart(2, '0');
}

function renderAreaChart(opts) {
	var samples = (opts.samples && opts.samples.length) ? opts.samples.slice() : [{ ts: Date.now() }];
	if (samples.length === 1) samples.push(samples[0]);

	var w = opts.width || 680;
	var h = opts.height || 170;
	var padR = 10;
	var padT = 10;
	var padB = 12;
	var plotH = h - padT - padB;
	var botY = padT + plotH;
	var series = opts.series || [];
	var formatY = opts.formatY || function(v) { return String(Math.round(v)); };

	var maxVal = opts.minCeil || 1;
	samples.forEach(function(s) {
		series.forEach(function(sr) {
			var v = Number(s[sr.key]) || 0;
			if (v > maxVal) maxVal = v;
		});
	});
	maxVal *= 1.12;

	var ticks = 3;
	var tickLabels = [];
	var maxLabelLen = 0;
	for (var g = 0; g <= ticks; g++) {
		var lbl = formatY(maxVal * (g / ticks));
		tickLabels.push(lbl);
		if (lbl.length > maxLabelLen) maxLabelLen = lbl.length;
	}
	var padL = Math.max(76, Math.ceil(maxLabelLen * 7.2) + 16);
	var plotW = w - padL - padR;

	var defs = '';
	var grid = '';
	for (var g = 0; g <= ticks; g++) {
		var ratio = g / ticks;
		var gy = (padT + plotH * (1 - ratio)).toFixed(1);
		grid += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (w - padR) + '" y2="' + gy +
			'" stroke="' + (g === 0 ? 'var(--sg-chart-base)' : 'var(--sg-chart-grid)') + '" stroke-width="1"/>';
		grid += '<text x="' + (padL - 10) + '" y="' + (Number(gy) + 3.5).toFixed(1) +
			'" text-anchor="end" class="sg-chart-axis">' + tickLabels[g] + '</text>';
	}

	var areas = '';
	var strokes = '';
	var dots = '';
	var allCoords = [];

	series.forEach(function(sr, si) {
		var gid = 'sgG-' + (opts.id || 'c') + '-' + si;
		if (si === 0) {
			defs += '<linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
				'<stop offset="0%" style="stop-color:' + sr.color + ';stop-opacity:0.20"/>' +
				'<stop offset="100%" style="stop-color:' + sr.color + ';stop-opacity:0"/>' +
				'</linearGradient>';
		}

		var pts = samples.map(function(s, idx) {
			var x = padL + (idx / Math.max(1, samples.length - 1)) * plotW;
			var v = Math.max(0, Number(s[sr.key]) || 0);
			var y = botY - (v / maxVal) * plotH;
			return [x, y];
		});
		allCoords.push(pts);

		var lp = monotonicPath(pts, padT, botY);
		if (si === 0) {
			var ap = lp + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + botY.toFixed(1) +
				' L' + pts[0][0].toFixed(1) + ',' + botY.toFixed(1) + ' Z';
			areas += '<path d="' + ap + '" fill="url(#' + gid + ')"/>';
		}
		strokes += '<path d="' + lp + '" fill="none" stroke="' + sr.color + '" stroke-width="' + (si === 0 ? '2' : '1.6') + '" stroke-linecap="round"/>';

		var last = pts[pts.length - 1];
		dots += '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.2" fill="' + sr.color + '" stroke="var(--sg-surface)" stroke-width="1.5"/>';
	});

	var box = el('div', { class: 'sg-chart-box' });
	var svgWrap = document.createElement('div');
	svgWrap.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + (opts.label || 'График') + '">' +
		'<defs>' + defs + '</defs>' +
		grid + areas + strokes + dots +
		'<line class="sg-hover-line" x1="0" y1="' + padT + '" x2="0" y2="' + botY + '" stroke="var(--sg-border-strong)" stroke-width="1" style="display:none"/>' +
		series.map(function(sr, si) {
			return '<circle class="sg-hover-dot-' + si + '" cx="0" cy="0" r="3.8" fill="' + sr.color + '" stroke="var(--sg-surface)" stroke-width="1.5" style="display:none"/>';
		}).join('') +
		'</svg>';
	var svg = svgWrap.firstChild;
	var tip = el('div', { class: 'sg-chart-tooltip', hidden: true });
	var hoverLine = svg.querySelector('.sg-hover-line');

	svg.addEventListener('mousemove', function(ev) {
		var rect = svg.getBoundingClientRect();
		if (!rect.width) return;
		var relX = ((ev.clientX - rect.left) / rect.width) * w;
		var ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
		var idx = Math.round(ratio * (samples.length - 1));
		var s = samples[idx];
		var xPos = allCoords[0][idx][0].toFixed(1);
		hoverLine.setAttribute('x1', xPos);
		hoverLine.setAttribute('x2', xPos);
		hoverLine.style.display = '';

		var tipParts = [];
		if (s.ts) tipParts.push(el('span', { class: 'sg-muted sg-mono' }, [fmtTime(s.ts)]));
		series.forEach(function(sr, si) {
			var c = svg.querySelector('.sg-hover-dot-' + si);
			if (c) {
				c.setAttribute('cx', xPos);
				c.setAttribute('cy', allCoords[si][idx][1].toFixed(1));
				c.style.display = '';
			}
			tipParts.push(el('span', { class: 'sg-num sg-legend-item' }, [
				el('span', { class: 'sg-legend-dot', style: 'background:' + sr.color + ';' }),
				sr.label + ': ',
				el('strong', {}, [formatY(Number(s[sr.key]) || 0)])
			]));
		});
		tip.replaceChildren.apply(tip, tipParts);
		tip.hidden = false;
	});

	svg.addEventListener('mouseleave', function() {
		hoverLine.style.display = 'none';
		series.forEach(function(_, si) {
			var c = svg.querySelector('.sg-hover-dot-' + si);
			if (c) c.style.display = 'none';
		});
		tip.hidden = true;
	});

	var foot = el('div', { class: 'sg-chart-foot' }, [
		el('span', {}, [fmtTime(samples[0].ts)]),
		el('span', {}, [samples.length + ' точек']),
		el('span', {}, [fmtTime(samples[samples.length - 1].ts)])
	]);

	box.appendChild(svg);
	box.appendChild(tip);
	box.appendChild(foot);
	return box;
}

/* Stacked horizontal bar replaces donut chart (data-viz.md: parts of a whole) */
function renderDonutChart(items, centerTitle, centerSub) {
	var total = items.reduce(function(sum, it) { return sum + (it.rx || 0) + (it.tx || 0); }, 0);
	var head = el('div', { style: 'display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px;' }, [
		el('span', { class: 'sg-kpi-val is-compact sg-num' }, [centerTitle || '0 Б']),
		el('span', { class: 'sg-muted', style: 'font-size:var(--sg-text-xs);' }, [centerSub || ''])
	]);

	var bar = el('div', { class: 'sg-stack-bar', role: 'img', 'aria-label': 'Распределение трафика по направлениям' },
		total > 0 ? items.map(function(it, i) {
			var val = (it.rx || 0) + (it.tx || 0);
			var pct = (val / total) * 100;
			return el('div', {
				class: 'sg-stack-seg',
				title: sgFmt.displayName(it.name) + ': ' + Math.round(pct) + '%',
				style: 'width:' + pct.toFixed(2) + '%;background:' + PALETTE[i % PALETTE.length] + ';'
			});
		}) : []
	);

	var list = el('div', { class: 'sg-dist-list' }, items.length ? items.map(function(it, i) {
		var val = (it.rx || 0) + (it.tx || 0);
		var pct = total > 0 ? Math.round((val / total) * 100) : 0;
		return el('div', { class: 'sg-dist-row' }, [
			el('div', { class: 'sg-dist-lbl', title: it.name }, [
				el('span', { class: 'sg-swatch', style: 'background:' + PALETTE[i % PALETTE.length] + ';' }),
				el('span', {}, [sgFmt.displayName(it.name)])
			]),
			el('div', { class: 'sg-num sg-muted', style: 'white-space:nowrap;font-size:var(--sg-text-xs);' }, [
				pct + '% (' + sgFmt.formatBytes(val) + ', ' + it.conns + ' соед.)'
			])
		]);
	}) : [el('p', { class: 'sg-muted', style: 'font-size:var(--sg-text-sm);' }, ['Нет активных соединений.'])]);

	return el('div', {}, [head, bar, list]);
}

function meterColor(pct) {
	if (pct >= 85) return 'var(--sg-danger)';
	if (pct >= 65) return 'var(--sg-warn)';
	return 'var(--sg-accent)';
}

return baseclass.extend({
	PALETTE: PALETTE,
	monotonicPath: monotonicPath,
	renderAreaChart: renderAreaChart,
	renderDonutChart: renderDonutChart,
	meterColor: meterColor
});
