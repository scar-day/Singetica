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

	var h = opts.height || 160;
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
	var yAxis = el('div', { class: 'sg-chart-y' });
	var plot = el('div', { class: 'sg-chart-plot' });
	var maxLabelLen = 0;
	for (var g = 0; g <= ticks; g++) {
		var ratio = g / ticks;
		var topPct = ((1 - ratio) * 100).toFixed(2) + '%';
		var lbl = formatY(maxVal * ratio);
		if (lbl.length > maxLabelLen) maxLabelLen = lbl.length;
		yAxis.appendChild(el('span', { class: 'sg-chart-y-lbl', style: 'top:' + topPct + ';' }, [lbl]));
		plot.appendChild(el('span', { class: 'sg-chart-gridline' + (g === 0 ? ' is-base' : ''), style: 'top:' + topPct + ';' }));
	}
	yAxis.style.minWidth = Math.max(64, Math.ceil(maxLabelLen * 6.8) + 6) + 'px';

	var vw = 1000;
	var vh = 100;
	var strokes = '';
	var allPcts = [];
	var lastDots = [];

	series.forEach(function(sr, si) {
		var pts = samples.map(function(s, idx) {
			var pctX = (idx / Math.max(1, samples.length - 1)) * 100;
			var v = Math.max(0, Number(s[sr.key]) || 0);
			var pctY = 100 - (v / maxVal) * 100;
			return [pctX, pctY];
		});
		allPcts.push(pts);

		var d = pts.map(function(p, idx) {
			return (idx === 0 ? 'M' : 'L') + (p[0] * vw / 100).toFixed(2) + ',' + (p[1] * vh / 100).toFixed(2);
		}).join(' ');

		strokes += '<path d="' + d + '" fill="none" stroke="' + sr.color + '" stroke-width="' + (si === 0 ? '1.8' : '1.4') + '" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';

		var last = pts[pts.length - 1];
		lastDots.push(el('span', {
			class: 'sg-chart-dot',
			style: 'left:' + last[0].toFixed(2) + '%;top:' + last[1].toFixed(2) + '%;background:' + sr.color + ';'
		}));
	});

	var svgWrap = document.createElement('div');
	svgWrap.innerHTML = '<svg viewBox="0 0 ' + vw + ' ' + vh + '" preserveAspectRatio="none" role="img" aria-label="' + (opts.label || 'График') + '">' +
		strokes +
		'</svg>';
	plot.appendChild(svgWrap.firstChild);
	lastDots.forEach(function(dot) { plot.appendChild(dot); });

	var hoverLine = el('span', { class: 'sg-hover-line', hidden: true });
	var hoverDots = series.map(function(sr) {
		return el('span', { class: 'sg-hover-dot', style: 'background:' + sr.color + ';', hidden: true });
	});
	plot.appendChild(hoverLine);
	hoverDots.forEach(function(dot) { plot.appendChild(dot); });

	var tip = el('div', { class: 'sg-chart-tooltip', hidden: true });

	plot.addEventListener('mousemove', function(ev) {
		var rect = plot.getBoundingClientRect();
		if (!rect.width) return;
		var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
		var idx = Math.round(ratio * (samples.length - 1));
		var s = samples[idx];
		var xPct = allPcts[0][idx][0].toFixed(2) + '%';
		hoverLine.style.left = xPct;
		hoverLine.hidden = false;

		var tipParts = [];
		if (s.ts) tipParts.push(el('span', { class: 'sg-muted sg-mono' }, [fmtTime(s.ts)]));
		series.forEach(function(sr, si) {
			var dot = hoverDots[si];
			dot.style.left = xPct;
			dot.style.top = allPcts[si][idx][1].toFixed(2) + '%';
			dot.hidden = false;
			tipParts.push(el('span', { class: 'sg-num sg-legend-item' }, [
				el('span', { class: 'sg-legend-dot', style: 'background:' + sr.color + ';' }),
				sr.label + ': ',
				el('strong', {}, [formatY(Number(s[sr.key]) || 0)])
			]));
		});
		tip.replaceChildren.apply(tip, tipParts);
		tip.hidden = false;
	});

	plot.addEventListener('mouseleave', function() {
		hoverLine.hidden = true;
		hoverDots.forEach(function(dot) { dot.hidden = true; });
		tip.hidden = true;
	});

	var stage = el('div', { class: 'sg-chart-stage', style: 'height:' + h + 'px;' }, [yAxis, plot]);
	var foot = el('div', { class: 'sg-chart-foot' }, [
		el('span', {}, [fmtTime(samples[0].ts)]),
		el('span', {}, [samples.length + ' точек']),
		el('span', {}, [fmtTime(samples[samples.length - 1].ts)])
	]);

	return el('div', { class: 'sg-chart-box' }, [stage, tip, foot]);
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
