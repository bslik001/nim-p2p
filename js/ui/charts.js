// Seul module qui appelle new Chart(...).
import { t } from '../app/i18n.js';

function ChartCtor() {
  return globalThis.Chart || null;
}

function themeColor(name, fallback) {
  if (typeof getComputedStyle === 'function') {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (value) return value;
  }
  return fallback;
}

function extend(target, source) {
  for (var key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
  }
  return target;
}

function reducedMotion() {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-reduced-motion') === 'true';
}

function commonOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: reducedMotion() ? 0 : 400 }
  };
}

export function available() {
  return !!ChartCtor();
}

export function createDoughnut(canvas, wins, losses) {
  var Chart = ChartCtor();
  if (!Chart || !canvas) return null;
  return new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: [t('chart.wins'), t('chart.losses')],
      datasets: [{
        data: [wins, losses],
        backgroundColor: [themeColor('--accent', '#8bc34a'), themeColor('--danger', '#ef6b5b')],
        borderColor: themeColor('--surface', '#262d28'),
        borderWidth: 2
      }]
    },
    options: extend({ cutout: '68%' }, commonOptions())
  });
}

export function createBars(canvas, rows) {
  var Chart = ChartCtor();
  if (!Chart || !canvas) return null;
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: rows.map(function (r, i) { return 'P' + (i + 1); }),
      datasets: [{
        label: t('chart.decisionTime'),
        data: rows.map(function (r) { return Math.round(r.avgMs / 100) / 10; }),
        backgroundColor: themeColor('--accent', '#8bc34a'),
        borderRadius: 6
      }]
    },
    options: extend({
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { color: themeColor('--text-muted', '#a9b5ab') } },
        x: { ticks: { color: themeColor('--text-muted', '#a9b5ab') } }
      }
    }, commonOptions())
  });
}

export function createLine(canvas, series) {
  var Chart = ChartCtor();
  if (!Chart || !canvas) return null;
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: series.map(function (s, i) { return 'P' + (i + 1); }),
      datasets: [{
        label: t('chart.score'),
        data: series.map(function (s) { return s.score; }),
        tension: 0.25,
        fill: false,
        borderColor: themeColor('--accent', '#8bc34a'),
        backgroundColor: themeColor('--accent', '#8bc34a'),
        pointRadius: 3
      }]
    },
    options: extend({
      scales: {
        y: { beginAtZero: false, ticks: { color: themeColor('--text-muted', '#a9b5ab') } },
        x: { ticks: { color: themeColor('--text-muted', '#a9b5ab') } }
      }
    }, commonOptions())
  });
}

export function destroyAll(charts) {
  var list = Array.isArray(charts) ? charts : [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && typeof list[i].destroy === 'function') list[i].destroy();
  }
}
