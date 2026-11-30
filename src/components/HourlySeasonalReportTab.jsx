import React, { useMemo, useState } from 'react';
import {
  Flame,
  Snowflake,
  Sun,
  Clock,
  TrendingUp,
  Download,
  Zap,
  Thermometer,
  BarChart3,
  Eye,
} from 'lucide-react';

const RATE_PER_KWH = 0.24;

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => {
  if (h === 0) return '12a';
  if (h < 12) return `${h}a`;
  if (h === 12) return '12p';
  return `${h - 12}p`;
});

const HOUR_LABELS_LONG = Array.from({ length: 24 }, (_, h) => {
  const suffix = h < 12 ? 'AM' : 'PM';
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${hr12}:00 ${suffix}`;
});

const TIME_WINDOWS = [
  {
    id: 'overnight',
    label: 'Overnight Baseload & Defrost',
    shortLabel: '12a–5a',
    hours: [0, 1, 2, 3, 4, 5],
    accent: '#6366f1',
    bgClass: 'bg-indigo-500/12 text-indigo-700',
    desc: 'Always-on loads + cold-night DuctlessAire heating cycles',
  },
  {
    id: 'morning',
    label: 'Morning Warm-Up Ramp',
    shortLabel: '6a–9a',
    hours: [6, 7, 8, 9],
    accent: '#f59e0b',
    bgClass: 'bg-amber-500/15 text-amber-800',
    desc: 'Sharpest cold-season jump as heat pump recovers overnight setback',
  },
  {
    id: 'midday',
    label: 'Midday Solar Window',
    shortLabel: '10a–3p',
    hours: [10, 11, 12, 13, 14, 15],
    accent: '#10b981',
    bgClass: 'bg-emerald-500/12 text-emerald-800',
    desc: 'Solar generation covers load & exports M02 surplus',
  },
  {
    id: 'evening',
    label: 'Evening Peak & Early Sunset',
    shortLabel: '4p–9p',
    hours: [16, 17, 18, 19, 20, 21],
    accent: '#dc2626',
    bgClass: 'bg-rose-500/12 text-rose-800',
    desc: 'Highest M01 grid draw (sunset by 4:30p + heating + cooking)',
  },
  {
    id: 'late',
    label: 'Late Wind-Down',
    shortLabel: '10p–11p',
    hours: [22, 23],
    accent: '#8b5cf6',
    bgClass: 'bg-violet-500/12 text-violet-800',
    desc: 'Evening appliances taper off; night heating continues',
  },
];

const SEASON_DEFS = [
  {
    id: 'cold',
    label: 'Cold Season (Nov)',
    short: 'Cold (Nov)',
    color: '#2563eb',
    fill: 'rgba(37, 99, 235, 0.16)',
    badgeClass: 'bg-blue-500/12 text-blue-700 border-blue-400/40',
    match: (r) => r.date >= '2026-11-01',
  },
  {
    id: 'mild',
    label: 'Mild Transition (Oct)',
    short: 'Mild (Oct)',
    color: '#d97706',
    fill: 'rgba(217, 119, 6, 0.15)',
    badgeClass: 'bg-amber-500/12 text-amber-800 border-amber-400/40',
    match: (r) => r.date >= '2026-10-01' && r.date <= '2026-10-31',
  },
  {
    id: 'warm',
    label: 'Warm / Summer (Jul–Sep)',
    short: 'Warm (Jul–Sep)',
    color: '#059669',
    fill: 'rgba(5, 150, 105, 0.14)',
    badgeClass: 'bg-emerald-500/12 text-emerald-800 border-emerald-400/40',
    match: (r) => r.date <= '2026-09-30',
  },
];

function apportionHourlySolar(totalSolar, hourlyPairs) {
  const weights = hourlyPairs.map(([, m02], h) => {
    if (h < 6 || h > 17) return m02 > 0 ? m02 : 0;
    const bell = Math.max(0, Math.sin(((h - 6) / 11) * Math.PI));
    return bell * 1.2 + m02 * 0.85;
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return hourlyPairs.map((pair, h) => {
    const m01 = Number(pair[0] || 0);
    const m02 = Number(pair[1] || 0);
    const solarEst = (totalSolar * weights[h]) / sum;
    const edcEst = Math.max(0, solarEst + m01 - m02);
    return { hour: h, m01, m02, solarEst, edcEst };
  });
}

function buildSeasonAggregate(rows) {
  const m01ByHour = Array(24).fill(0);
  const m02ByHour = Array(24).fill(0);
  const solarByHour = Array(24).fill(0);
  const edcByHour = Array(24).fill(0);
  const temps = [];
  let totalSolar = 0;
  let totalM01 = 0;
  let totalM02 = 0;
  let totalEdc = 0;

  for (const r of rows) {
    const hourly = Array.isArray(r.hourly) && r.hourly.length >= 24 ? r.hourly.slice(0, 24) : null;
    if (!hourly) continue;
    const solar = Number(r.solar_kwh || 0);
    const m01 = Number(r.m01_import_kwh || 0);
    const m02 = Number(r.m02_export_kwh || 0);
    totalSolar += solar;
    totalM01 += m01;
    totalM02 += m02;
    totalEdc += Math.max(0, solar + m01 - m02);
    if (r.temp_f != null) temps.push(Number(r.temp_f));

    const apportioned = apportionHourlySolar(solar, hourly);
    apportioned.forEach((hObj, idx) => {
      m01ByHour[idx] += hObj.m01;
      m02ByHour[idx] += hObj.m02;
      solarByHour[idx] += hObj.solarEst;
      edcByHour[idx] += hObj.edcEst;
    });
  }

  const days = rows.length || 1;
  const avgM01ByHour = m01ByHour.map((v) => v / days);
  const avgM02ByHour = m02ByHour.map((v) => v / days);
  const avgSolarByHour = solarByHour.map((v) => v / days);
  const avgEdcByHour = edcByHour.map((v) => v / days);
  const avgTemp = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
  const peakM01Hour = avgM01ByHour.indexOf(Math.max(...avgM01ByHour));
  const peakEdcHour = avgEdcByHour.indexOf(Math.max(...avgEdcByHour));

  const windowStats = TIME_WINDOWS.map((w) => {
    const m01 = w.hours.reduce((s, h) => s + avgM01ByHour[h], 0);
    const m02 = w.hours.reduce((s, h) => s + avgM02ByHour[h], 0);
    const solar = w.hours.reduce((s, h) => s + avgSolarByHour[h], 0);
    const edc = w.hours.reduce((s, h) => s + avgEdcByHour[h], 0);
    return { ...w, m01, m02, solar, edc };
  });

  return {
    days: rows.length,
    avgTemp,
    avgSolar: totalSolar / days,
    avgM01: totalM01 / days,
    avgM02: totalM02 / days,
    avgEdc: totalEdc / days,
    totalSolar,
    totalM01,
    totalM02,
    totalEdc,
    avgM01ByHour,
    avgM02ByHour,
    avgSolarByHour,
    avgEdcByHour,
    peakM01Hour,
    peakEdcHour,
    windowStats,
  };
}

function heatCellStyle(m01, m02, darkMode) {
  const net = m01 - m02;
  if (m02 > m01 + 0.15) {
    // Solar export hour (emerald / teal)
    const intensity = Math.min(1, m02 / 6);
    return darkMode
      ? { backgroundColor: `rgba(16, 185, 129, ${0.22 + intensity * 0.52})`, color: '#ecfdf5' }
      : { backgroundColor: `rgba(16, 185, 129, ${0.18 + intensity * 0.48})`, color: '#064e3b' };
  }
  if (net < 0.7) {
    return darkMode
      ? { backgroundColor: 'rgba(30, 41, 59, 0.7)', color: '#cbd5e1' }
      : { backgroundColor: '#f5f2eb', color: '#44403c' };
  }
  if (net < 1.5) {
    return darkMode
      ? { backgroundColor: 'rgba(245, 158, 11, 0.36)', color: '#fef3c7' }
      : { backgroundColor: '#fde68a', color: '#78350f' };
  }
  if (net < 2.6) {
    return darkMode
      ? { backgroundColor: 'rgba(234, 88, 12, 0.58)', color: '#fff7ed' }
      : { backgroundColor: '#fdba74', color: '#7c2d12' };
  }
  return darkMode
    ? { backgroundColor: 'rgba(220, 38, 38, 0.72)', color: '#fef2f2' }
    : { backgroundColor: '#f87171', color: '#ffffff' };
}

export default function HourlySeasonalReportTab({
  reconciledRowsChrono,
  darkMode,
  cardBg,
  calloutBg,
  subPanelBg,
  mutedText,
  dividerBorder,
  pillBtnSecondary,
}) {
  const validRows = useMemo(
    () =>
      reconciledRowsChrono.filter((r) => Array.isArray(r.hourly) && r.hourly.length >= 24),
    [reconciledRowsChrono]
  );

  const [profileMetric, setProfileMetric] = useState('m01'); // 'm01' | 'edc' | 'm02' | 'heatpump'
  const [hoverHour, setHoverHour] = useState(null);
  const [heatmapScope, setHeatmapScope] = useState('14d'); // '14d' | 'cold' | 'mild' | 'warm'
  const [hoveredHeatCell, setHoveredHeatCell] = useState(null);
  const [selectedDate, setSelectedDate] = useState(
    validRows[validRows.length - 1]?.date || ''
  );

  const seasonalData = useMemo(() => {
    const out = {};
    for (const def of SEASON_DEFS) {
      out[def.id] = buildSeasonAggregate(validRows.filter(def.match));
    }
    return out;
  }, [validRows]);

  const cold = seasonalData.cold;
  const mild = seasonalData.mild;
  const warm = seasonalData.warm;

  // Quantify Cold Season DuctlessAire heat-pump heating delta vs Mild October baseline
  const heatingAttribution = useMemo(() => {
    const baselineEdc = mild.avgEdc || 26.1;
    const coldEdc = cold.avgEdc || 34.5;
    const heatingDeltaPerDay = Math.max(0, coldEdc - baselineEdc);
    const heatingSharePct = coldEdc > 0 ? (heatingDeltaPerDay / coldEdc) * 100 : 0;
    const hourlyHeatDelta = cold.avgM01ByHour.map((cVal, h) =>
      Math.max(0, cold.avgEdcByHour[h] - mild.avgEdcByHour[h])
    );
    const hourlyM01Delta = cold.avgM01ByHour.map((cVal, h) => cVal - mild.avgM01ByHour[h]);
    const coldMorningM01 = cold.windowStats.find((w) => w.id === 'morning')?.m01 || 0;
    const warmMorningM01 = warm.windowStats.find((w) => w.id === 'morning')?.m01 || 0.01;
    const morningJumpPct = ((coldMorningM01 - warmMorningM01) / warmMorningM01) * 100;
    const solarDropPct = warm.avgSolar > 0 ? ((cold.avgSolar - warm.avgSolar) / warm.avgSolar) * 100 : 0;

    // Temperature bucket analysis
    const tempBands = [
      { id: 'lt45', label: '< 45°F (Heavy Heating)', match: (t) => t < 45 },
      { id: '45to55', label: '45°–55°F (Moderate Heating)', match: (t) => t >= 45 && t <= 55 },
      { id: '56to68', label: '56°–68°F (Mild Comfort)', match: (t) => t > 55 && t <= 68 },
      { id: 'gt68', label: '> 68°F (Summer Cooling)', match: (t) => t > 68 },
    ].map((band) => {
      const subset = validRows.filter((r) => r.temp_f != null && band.match(Number(r.temp_f)));
      const agg = buildSeasonAggregate(subset);
      return {
        ...band,
        days: subset.length,
        avgM01: agg.avgM01,
        avgEdc: agg.avgEdc,
        avgSolar: agg.avgSolar,
        morningM01: agg.windowStats.find((w) => w.id === 'morning')?.m01 || 0,
        eveningM01: agg.windowStats.find((w) => w.id === 'evening')?.m01 || 0,
      };
    });

    // Biggest cold-season hours ranked
    const rankedColdHours = cold.avgM01ByHour
      .map((m01, h) => ({
        hour: h,
        m01,
        edc: cold.avgEdcByHour[h],
        solar: cold.avgSolarByHour[h],
        heatSurplus: hourlyHeatDelta[h],
        m01Surplus: hourlyM01Delta[h],
      }))
      .sort((a, b) => b.m01 - a.m01);

    return {
      baselineEdc,
      coldEdc,
      heatingDeltaPerDay,
      heatingSharePct,
      hourlyHeatDelta,
      hourlyM01Delta,
      coldMorningM01,
      warmMorningM01,
      morningJumpPct,
      solarDropPct,
      tempBands,
      topColdHours: rankedColdHours.slice(0, 6),
    };
  }, [cold, mild, warm, validRows]);

  const heatmapRows = useMemo(() => {
    let subset = validRows;
    if (heatmapScope === '14d') subset = validRows.slice(-14);
    else if (heatmapScope === 'cold') subset = validRows.filter(SEASON_DEFS[0].match);
    else if (heatmapScope === 'mild') subset = validRows.filter(SEASON_DEFS[1].match);
    else if (heatmapScope === 'warm') subset = validRows.filter(SEASON_DEFS[2].match);
    return [...subset].reverse();
  }, [validRows, heatmapScope]);

  const selectedDayDetail = useMemo(() => {
    const row = validRows.find((r) => r.date === selectedDate) || validRows[validRows.length - 1];
    if (!row) return null;
    const hours = apportionHourlySolar(Number(row.solar_kwh || 0), row.hourly.slice(0, 24));
    const edcTotal = hours.reduce((s, h) => s + h.edcEst, 0);
    const peakM01Hour = hours.reduce((a, b) => (b.m01 > a.m01 ? b : a), hours[0]);
    return { row, hours, edcTotal, peakM01Hour };
  }, [validRows, selectedDate]);

  // SVG chart builder for 24-hour seasonal comparison
  const profileSvg = useMemo(() => {
    const W = 780;
    const H = 260;
    const pad = { top: 20, right: 18, bottom: 32, left: 42 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const getSeries = (agg, heatArr) => {
      if (profileMetric === 'edc') return agg.avgEdcByHour;
      if (profileMetric === 'm02') return agg.avgM02ByHour;
      if (profileMetric === 'heatpump') return heatArr || agg.avgM01ByHour;
      return agg.avgM01ByHour;
    };

    const sCold =
      profileMetric === 'heatpump'
        ? heatingAttribution.hourlyHeatDelta
        : getSeries(cold);
    const sMild =
      profileMetric === 'heatpump'
        ? Array(24).fill(0)
        : getSeries(mild);
    const sWarm =
      profileMetric === 'heatpump'
        ? warm.avgEdcByHour.map((v, h) => Math.max(0, v - mild.avgEdcByHour[h]))
        : getSeries(warm);

    const maxVal = Math.max(1.5, ...sCold, ...sMild, ...sWarm) * 1.12;
    const xOf = (h) => pad.left + (h / 23) * plotW;
    const yOf = (val) => pad.top + plotH - (Math.max(0, val) / maxVal) * plotH;
    const baseY = yOf(0);

    const toPts = (arr) => arr.map((v, h) => `${xOf(h).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const toArea = (arr) =>
      `${xOf(0).toFixed(1)},${baseY.toFixed(1)} ${toPts(arr)} ${xOf(23).toFixed(1)},${baseY.toFixed(1)}`;

    return { W, H, pad, plotW, plotH, maxVal, xOf, yOf, baseY, sCold, sMild, sWarm, toPts, toArea };
  }, [cold, mild, warm, profileMetric, heatingAttribution]);

  const handleExportReportCsv = () => {
    const headers = [
      'Season',
      'Hour',
      'Label',
      'TimeWindow',
      'Avg_M01_Import_kWh',
      'Avg_M02_Export_kWh',
      'Avg_Est_Solar_kWh',
      'Avg_Est_Home_EDC_kWh',
      'Avg_Est_M01_Cost_USD',
    ];
    const lines = [headers.join(',')];
    for (const def of SEASON_DEFS) {
      const agg = seasonalData[def.id];
      for (let h = 0; h < 24; h += 1) {
        const win = TIME_WINDOWS.find((w) => w.hours.includes(h))?.label || '';
        const m01 = agg.avgM01ByHour[h];
        lines.push(
          [
            `"${def.label}"`,
            h,
            HOUR_LABELS_LONG[h],
            `"${win}"`,
            m01.toFixed(3),
            agg.avgM02ByHour[h].toFixed(3),
            agg.avgSolarByHour[h].toFixed(3),
            agg.avgEdcByHour[h].toFixed(3),
            (m01 * RATE_PER_KWH).toFixed(3),
          ].join(',')
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'heliospulse_nyseg_hourly_seasonal_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* VIVID HERO HEADER + REPORT EXPORT */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-gradient-to-r from-[#e07a16]/15 via-[#2563eb]/15 to-[#059669]/15 text-[#1a1917] dark:text-slate-100 border border-[#e07a16]/30">
            <BarChart3 className="w-3.5 h-3.5 text-[#e07a16]" />
            <span>NYSEG Smart-Meter Hourly Analytics · {validRows.length} Reconciled Days ({validRows.length * 24} Hours)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Hourly Usage by Time of Day &amp; Seasonal Load Report
          </h1>
          <p className={`text-sm sm:text-[15px] leading-relaxed ${mutedText}`}>
            Isolates where every kWh goes across 24-hour cycles—comparing Warm Cooling, Mild October Baseline, and Cold Season Heating to quantify the{' '}
            <strong className="text-[#2563eb] dark:text-sky-300">DuctlessAire heat-pump</strong> surge and winter solar dip.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportReportCsv}
          className="px-4 py-2 rounded-full bg-[#1a1917] hover:opacity-90 text-white text-xs font-semibold flex items-center gap-1.5 self-start lg:self-auto cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Hourly Seasonal CSV</span>
        </button>
      </div>

      {/* VIVID KPI HIGHLIGHT STRIP: HEAT PUMP SURGE vs SOLAR DROP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-5 relative overflow-hidden ${cardBg}`}>
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#2563eb] to-[#06b6d4]" />
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${mutedText}`}>COLD SEASON M01 DRAW</span>
            <Snowflake className="w-4 h-4 text-[#2563eb]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-[#2563eb] dark:text-sky-300">
              {cold.avgM01.toFixed(1)} kWh/day
            </span>
            <span className="text-xs font-mono font-semibold text-[#dc2626]">
              +{(cold.avgM01 - mild.avgM01).toFixed(1)} vs Oct
            </span>
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>
            Avg {cold.avgTemp?.toFixed(1)}°F · ${(cold.avgM01 * RATE_PER_KWH).toFixed(2)}/day grid import value
          </div>
        </div>

        <div className={`rounded-2xl border p-5 relative overflow-hidden ${cardBg}`}>
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#ea580c] to-[#dc2626]" />
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${mutedText}`}>EST. DUCTLESSAIRE HEATING</span>
            <Flame className="w-4 h-4 text-[#dc2626]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-[#dc2626]">
              +{heatingAttribution.heatingDeltaPerDay.toFixed(1)} kWh/day
            </span>
            <span className="text-xs font-mono font-semibold text-[#e07a16]">
              ({heatingAttribution.heatingSharePct.toFixed(0)}% of Nov EDC)
            </span>
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>
            Cold Nov ({cold.avgEdc.toFixed(1)}) minus Mild Oct ({mild.avgEdc.toFixed(1)} kWh/day baseline)
          </div>
        </div>

        <div className={`rounded-2xl border p-5 relative overflow-hidden ${cardBg}`}>
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#f59e0b] to-[#ef4444]" />
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${mutedText}`}>MORNING 6a–9a RAMP SURGE</span>
            <TrendingUp className="w-4 h-4 text-[#d97706]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-[#d97706]">
              +{heatingAttribution.morningJumpPct.toFixed(0)}%
            </span>
            <span className="text-xs font-mono font-semibold">
              {heatingAttribution.coldMorningM01.toFixed(2)} vs {heatingAttribution.warmMorningM01.toFixed(2)} kWh
            </span>
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>
            Peak evening draw hits {(cold.avgM01ByHour[cold.peakM01Hour] || 0).toFixed(2)} kWh at {HOUR_LABELS_LONG[cold.peakM01Hour]}
          </div>
        </div>

        <div className={`rounded-2xl border p-5 relative overflow-hidden ${cardBg}`}>
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#10b981] to-[#e07a16]" />
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${mutedText}`}>SOLAR SEASONAL DROP</span>
            <Sun className="w-4 h-4 text-[#e07a16]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-[#e07a16]">
              {cold.avgSolar.toFixed(1)} kWh/day
            </span>
            <span className="text-xs font-mono font-semibold text-[#dc2626]">
              {heatingAttribution.solarDropPct.toFixed(0)}% vs Summer
            </span>
          </div>
          <div className={`text-xs mt-1 ${mutedText}`}>
            Summer avg {warm.avgSolar.toFixed(1)} kWh/day · Net grid gap widened
          </div>
        </div>
      </div>

      {/* SECTION 1: INTERACTIVE 24-HOUR SEASONAL CURVE */}
      <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#e07a16]" />
              <h2 className="text-base sm:text-lg font-bold">24-Hour Seasonal Load Curve (NYSEG Meter Intervals)</h2>
            </div>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Hover any hour to compare exact hourly draw across Cold Season (Nov), Mild October, and Warm Summer (Jul–Sep).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'm01', label: 'NYSEG M01 Import' },
              { id: 'edc', label: 'Total Home Load (EDC)' },
              { id: 'heatpump', label: 'Est. HVAC Heating / Cooling Delta' },
              { id: 'm02', label: 'NYSEG M02 Export' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setProfileMetric(m.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  profileMetric === m.id
                    ? 'bg-[#1a1917] text-white'
                    : `border ${pillBtnSecondary}`
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* LEGEND */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#2563eb] inline-block" />
              {profileMetric === 'heatpump'
                ? 'Nov Cold Surge above Oct Baseline (DuctlessAire Heating)'
                : `Cold Season · Nov (${cold.days}d, ${cold.avgTemp?.toFixed(0)}°F)`}
            </span>
            {profileMetric !== 'heatpump' && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="w-3 h-3 rounded-full bg-[#d97706] inline-block" />
                Mild Transition · Oct ({mild.days}d, {mild.avgTemp?.toFixed(0)}°F)
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#059669] inline-block" />
              {profileMetric === 'heatpump'
                ? 'Summer Cooling Surge above Oct Baseline'
                : `Warm Season · Jul–Sep (${warm.days}d, ${warm.avgTemp?.toFixed(0)}°F)`}
            </span>
          </div>

          {hoverHour !== null && (
            <div className={`px-3 py-1 rounded-full font-mono text-[11px] font-semibold ${calloutBg}`}>
              {HOUR_LABELS_LONG[hoverHour]} — Cold: {profileSvg.sCold[hoverHour].toFixed(2)} kWh ·{' '}
              {profileMetric !== 'heatpump' ? `Oct: ${profileSvg.sMild[hoverHour].toFixed(2)} kWh · ` : ''}
              Warm: {profileSvg.sWarm[hoverHour].toFixed(2)} kWh
            </div>
          )}
        </div>

        {/* SVG CHART WITH SHADED TIME-OF-DAY BANDS */}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${profileSvg.W} ${profileSvg.H}`}
            className="w-full min-w-[600px] h-auto select-none"
            onMouseLeave={() => setHoverHour(null)}
          >
            {/* Shaded Time Windows */}
            <rect
              x={profileSvg.xOf(6)}
              y={profileSvg.pad.top}
              width={profileSvg.xOf(9) - profileSvg.xOf(6)}
              height={profileSvg.plotH}
              fill="rgba(245, 158, 11, 0.08)"
            />
            <rect
              x={profileSvg.xOf(10)}
              y={profileSvg.pad.top}
              width={profileSvg.xOf(15) - profileSvg.xOf(10)}
              height={profileSvg.plotH}
              fill="rgba(16, 185, 129, 0.06)"
            />
            <rect
              x={profileSvg.xOf(16)}
              y={profileSvg.pad.top}
              width={profileSvg.xOf(21) - profileSvg.xOf(16)}
              height={profileSvg.plotH}
              fill="rgba(220, 38, 38, 0.08)"
            />

            {/* Zone Labels */}
            <text x={(profileSvg.xOf(6) + profileSvg.xOf(9)) / 2} y={13} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#d97706">
              AM HEAT RAMP
            </text>
            <text x={(profileSvg.xOf(10) + profileSvg.xOf(15)) / 2} y={13} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#059669">
              MIDDAY SOLAR
            </text>
            <text x={(profileSvg.xOf(16) + profileSvg.xOf(21)) / 2} y={13} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#dc2626">
              EVENING PEAK (4p–9p)
            </text>

            {/* Horizontal Grid Lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = profileSvg.maxVal * t;
              const y = profileSvg.yOf(val);
              return (
                <g key={t}>
                  <line
                    x1={profileSvg.pad.left}
                    y1={y}
                    x2={profileSvg.W - profileSvg.pad.right}
                    y2={y}
                    stroke={darkMode ? '#334155' : '#e5e0d5'}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={profileSvg.pad.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill={darkMode ? '#94a3b8' : '#6b675e'}
                  >
                    {val.toFixed(1)}
                  </text>
                </g>
              );
            })}

            {/* Area & Series Lines */}
            <polygon points={profileSvg.toArea(profileSvg.sWarm)} fill="rgba(5, 150, 105, 0.12)" />
            <polyline fill="none" stroke="#059669" strokeWidth="2.2" strokeDasharray="5 3" points={profileSvg.toPts(profileSvg.sWarm)} />

            {profileMetric !== 'heatpump' && (
              <polyline fill="none" stroke="#d97706" strokeWidth="2.2" points={profileSvg.toPts(profileSvg.sMild)} />
            )}

            <polygon points={profileSvg.toArea(profileSvg.sCold)} fill="rgba(37, 99, 235, 0.18)" />
            <polyline fill="none" stroke="#2563eb" strokeWidth="3" points={profileSvg.toPts(profileSvg.sCold)} />

            {/* Hour Tick Labels & Hover Hit Targets */}
            {Array.from({ length: 24 }, (_, h) => {
              const x = profileSvg.xOf(h);
              const isHover = hoverHour === h;
              const colW = profileSvg.plotW / 24;
              return (
                <g key={h}>
                  {h % 2 === 0 && (
                    <text
                      x={x}
                      y={profileSvg.H - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fill={darkMode ? '#94a3b8' : '#6b675e'}
                    >
                      {HOUR_LABELS[h]}
                    </text>
                  )}
                  {isHover && (
                    <>
                      <line
                        x1={x}
                        y1={profileSvg.pad.top}
                        x2={x}
                        y2={profileSvg.baseY}
                        stroke="#1a1917"
                        strokeOpacity="0.35"
                      />
                      <circle cx={x} cy={profileSvg.yOf(profileSvg.sCold[h])} r="4.5" fill="#2563eb" stroke="#fff" strokeWidth="1.5" />
                      {profileMetric !== 'heatpump' && (
                        <circle cx={x} cy={profileSvg.yOf(profileSvg.sMild[h])} r="4" fill="#d97706" stroke="#fff" strokeWidth="1.5" />
                      )}
                      <circle cx={x} cy={profileSvg.yOf(profileSvg.sWarm[h])} r="4" fill="#059669" stroke="#fff" strokeWidth="1.5" />
                    </>
                  )}
                  <rect
                    x={x - colW / 2}
                    y={profileSvg.pad.top}
                    width={colW}
                    height={profileSvg.plotH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverHour(h)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* SECTION 2: TIME-OF-DAY BLOCK COMPARISON + WHAT USES THE MOST KWH */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Time-of-Day Breakdown Bars */}
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#e07a16]" />
              <span>Time-of-Day Usage Windows (kWh/day)</span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Which hours drive your grid imports (`M01`) in Cold Season vs Mild &amp; Warm periods.
            </p>
          </div>

          <div className="space-y-3.5">
            {TIME_WINDOWS.map((win) => {
              const coldWin = cold.windowStats.find((w) => w.id === win.id);
              const mildWin = mild.windowStats.find((w) => w.id === win.id);
              const warmWin = warm.windowStats.find((w) => w.id === win.id);
              const coldVal = coldWin?.m01 || 0;
              const mildVal = mildWin?.m01 || 0;
              const warmVal = warmWin?.m01 || 0;
              const maxBar = Math.max(coldVal, mildVal, warmVal, 11.5);
              const sharePct = cold.avgM01 > 0 ? (coldVal / cold.avgM01) * 100 : 0;

              return (
                <div key={win.id} className={`rounded-xl border p-3 space-y-2 ${subPanelBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold">{win.label}</span>{' '}
                      <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full ${win.bgClass}`}>
                        {win.shortLabel}
                      </span>
                    </div>
                    <div className="text-xs font-mono font-bold text-[#2563eb] dark:text-sky-300">
                      {coldVal.toFixed(2)} kWh/d ({sharePct.toFixed(0)}% of Cold M01)
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] font-mono">
                    <div className="flex items-center gap-2">
                      <span className="w-16 shrink-0 text-[#2563eb] font-semibold">Cold Nov</span>
                      <div className="flex-1 h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                        <div className="h-full rounded-full bg-[#2563eb]" style={{ width: `${Math.min(100, (coldVal / maxBar) * 100)}%` }} />
                      </div>
                      <span className="w-14 text-right font-semibold">{coldVal.toFixed(2)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-16 shrink-0 text-[#d97706] font-semibold">Mild Oct</span>
                      <div className="flex-1 h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                        <div className="h-full rounded-full bg-[#d97706]" style={{ width: `${Math.min(100, (mildVal / maxBar) * 100)}%` }} />
                      </div>
                      <span className="w-14 text-right">{mildVal.toFixed(2)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-16 shrink-0 text-[#059669] font-semibold">Warm</span>
                      <div className="flex-1 h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                        <div className="h-full rounded-full bg-[#059669]" style={{ width: `${Math.min(100, (warmVal / maxBar) * 100)}%` }} />
                      </div>
                      <span className="w-14 text-right">{warmVal.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className={`text-[11px] ${mutedText}`}>{win.desc}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Temperature Impact & Top Consumption Drivers */}
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-5 ${cardBg}`}>
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-[#dc2626]" />
              <span>What Is Using the Most kWh? (DuctlessAire &amp; Temperature Curve)</span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              How outdoor temperature shifts DuctlessAire heat-pump draw, morning M01 import, and daily consumption.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`border-b ${dividerBorder} text-[11px] uppercase tracking-wider ${mutedText}`}>
                  <th className="py-2 text-left">Temp Band</th>
                  <th className="py-2 text-right">Days</th>
                  <th className="py-2 text-right">Avg EDC</th>
                  <th className="py-2 text-right">Avg M01</th>
                  <th className="py-2 text-right">6a–9a M01</th>
                  <th className="py-2 text-right">4p–9p M01</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dividerBorder} font-mono`}>
                {heatingAttribution.tempBands.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 font-sans font-semibold">{b.label}</td>
                    <td className="py-2.5 text-right">{b.days}</td>
                    <td className="py-2.5 text-right font-bold">{b.days ? b.avgEdc.toFixed(1) : '—'}</td>
                    <td className="py-2.5 text-right text-[#dc2626] font-bold">{b.days ? b.avgM01.toFixed(1) : '—'}</td>
                    <td className="py-2.5 text-right text-[#d97706] font-semibold">{b.days ? b.morningM01.toFixed(2) : '—'}</td>
                    <td className="py-2.5 text-right font-semibold">{b.days ? b.eveningM01.toFixed(2) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#dc2626]">
              Top 6 Peak Cold-Season Hours (Highest Avg M01 Draw)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {heatingAttribution.topColdHours.map((item, idx) => (
                <div key={item.hour} className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${subPanelBg}`}>
                  <div>
                    <div className="text-xs font-bold">
                      #{idx + 1} · {HOUR_LABELS_LONG[item.hour]}
                    </div>
                    <div className={`text-[11px] font-mono ${mutedText}`}>
                      {item.m01Surplus >= 0 ? `+${item.m01Surplus.toFixed(2)}` : item.m01Surplus.toFixed(2)} kWh vs Oct
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-sm font-bold text-[#dc2626]">{item.m01.toFixed(2)} kWh</div>
                    <div className={`text-[10.5px] ${mutedText}`}>Total ~{item.edc.toFixed(2)} kWh</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={`rounded-xl p-3.5 text-xs space-y-1 ${calloutBg}`}>
            <div className="font-bold">Cold-Season Actionable Takeaways</div>
            <ul className="list-disc pl-4 space-y-1 leading-relaxed">
              <li>
                <strong>DuctlessAire morning recovery (6a–9a)</strong> jumped <strong>+{heatingAttribution.morningJumpPct.toFixed(0)}%</strong> from Warm/Mild mornings ({heatingAttribution.warmMorningM01.toFixed(2)} → {heatingAttribution.coldMorningM01.toFixed(2)} kWh) before solar output ramps.
              </li>
              <li>
                <strong>4p–9p Sunset Peak</strong> carries the largest M01 draw ({(cold.windowStats.find((w) => w.id === 'evening')?.m01 || 0).toFixed(2)} kWh/day) because sunset occurs before 4:45 PM while DuctlessAire heating + cooking run together.
              </li>
              <li>
                Pre-warming rooms slightly between <strong>11 AM – 2:30 PM</strong> (when rooftop solar still produces surplus) shifts load off evening M01 grid imports.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* SECTION 3: VIVID 24-HOUR × DAY-BY-DAY HEATMAP MATRIX */}
      <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold">NYSEG Hourly Usage Heatmap by Day (Click Any Day to Inspect)</h3>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Green = solar export surplus (`M02 &gt; M01`) · Cream/Gold = moderate grid draw · Orange/Red = heavy draw (`&gt; 1.5–2.6+ kWh/hr`).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: '14d', label: 'Last 14 Days' },
              { id: 'cold', label: `Cold · Nov (${cold.days}d)` },
              { id: 'mild', label: `Mild · Oct (${mild.days}d)` },
              { id: 'warm', label: `Warm · Jul–Sep (${warm.days}d)` },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setHeatmapScope(s.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  heatmapScope === s.id ? 'bg-[#1a1917] text-white' : `border ${pillBtnSecondary}`
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {hoveredHeatCell && (
          <div className={`px-3.5 py-2 rounded-xl text-xs font-mono flex flex-wrap items-center justify-between gap-2 ${calloutBg}`}>
            <span className="font-bold">
              {hoveredHeatCell.date} @ {HOUR_LABELS_LONG[hoveredHeatCell.hour]}
              {hoveredHeatCell.temp != null ? ` (${hoveredHeatCell.temp}°F)` : ''}
            </span>
            <span>
              M01 Import: <strong className="text-[#dc2626]">{hoveredHeatCell.m01.toFixed(3)} kWh</strong> · M02 Export:{' '}
              <strong className="text-[#1f7a4c]">{hoveredHeatCell.m02.toFixed(3)} kWh</strong> · Value: ${(hoveredHeatCell.m01 * RATE_PER_KWH).toFixed(2)}
            </span>
          </div>
        )}

        <div className="overflow-x-auto max-h-[420px] rounded-xl border border-black/10 dark:border-slate-700">
          <table className="w-full border-collapse text-[10.5px] font-mono">
            <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-200' : 'bg-[#efece4] text-[#1a1917]'}`}>
              <tr>
                <th className="py-2 px-2 text-left sticky left-0 z-20 bg-inherit border-r border-black/10 dark:border-slate-700 whitespace-nowrap">
                  Date · Avg°F
                </th>
                {HOUR_LABELS.map((lbl, h) => (
                  <th key={h} className="py-2 px-1 text-center min-w-[34px]">
                    {lbl}
                  </th>
                ))}
                <th className="py-2 px-2 text-right border-l border-black/10 dark:border-slate-700 whitespace-nowrap">
                  M01 Sum
                </th>
              </tr>
            </thead>
            <tbody>
              {heatmapRows.map((row) => {
                const isSelected = selectedDayDetail?.row?.date === row.date;
                return (
                  <tr
                    key={row.date}
                    onClick={() => setSelectedDate(row.date)}
                    className={`cursor-pointer transition ${isSelected ? 'ring-2 ring-inset ring-[#2563eb]' : ''}`}
                  >
                    <td
                      className={`py-1.5 px-2 sticky left-0 z-10 border-r border-black/10 dark:border-slate-700 whitespace-nowrap font-semibold ${
                        darkMode ? 'bg-slate-900 text-slate-100' : 'bg-white text-[#1a1917]'
                      }`}
                    >
                      {row.date} {row.temp_f != null ? `· ${row.temp_f}°` : ''}
                    </td>
                    {row.hourly.slice(0, 24).map((pair, h) => {
                      const m01 = Number(pair[0] || 0);
                      const m02 = Number(pair[1] || 0);
                      return (
                        <td
                          key={h}
                          style={heatCellStyle(m01, m02, darkMode)}
                          onMouseEnter={() =>
                            setHoveredHeatCell({ date: row.date, temp: row.temp_f, hour: h, m01, m02 })
                          }
                          className="py-1.5 px-1 text-center border border-black/5 dark:border-slate-800/70"
                        >
                          {m02 > m01 + 0.15 ? `-${m02.toFixed(1)}` : m01.toFixed(1)}
                        </td>
                      );
                    })}
                    <td
                      className={`py-1.5 px-2 text-right font-bold border-l border-black/10 dark:border-slate-700 whitespace-nowrap ${
                        darkMode ? 'bg-slate-900 text-rose-300' : 'bg-[#faf8f4] text-[#b91c1c]'
                      }`}
                    >
                      {Number(row.m01_import_kwh || 0).toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 4: SINGLE-DAY 24-HOUR INSPECTOR */}
      {selectedDayDetail && (
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#2563eb]" />
              <div>
                <h3 className="text-base font-bold">Single-Day NYSEG Hourly Drilldown: {selectedDayDetail.row.date}</h3>
                <p className={`text-xs ${mutedText}`}>
                  Solar {Number(selectedDayDetail.row.solar_kwh || 0).toFixed(1)} kWh · M01 Import{' '}
                  {Number(selectedDayDetail.row.m01_import_kwh || 0).toFixed(1)} kWh · M02 Export{' '}
                  {Number(selectedDayDetail.row.m02_export_kwh || 0).toFixed(1)} kWh · Est. Home EDC{' '}
                  {selectedDayDetail.edcTotal.toFixed(1)} kWh · Peak hour{' '}
                  {HOUR_LABELS_LONG[selectedDayDetail.peakM01Hour.hour]} ({selectedDayDetail.peakM01Hour.m01.toFixed(2)} kWh)
                </p>
              </div>
            </div>

            <select
              value={selectedDayDetail.row.date}
              onChange={(e) => setSelectedDate(e.target.value)}
              className={`px-3 py-1.5 rounded-full border text-xs font-mono font-semibold cursor-pointer ${pillBtnSecondary}`}
            >
              {[...validRows].reverse().map((r) => (
                <option key={r.date} value={r.date}>
                  {r.date} ({r.temp_f != null ? `${r.temp_f}°F` : 'n/a'} · M01 {Number(r.m01_import_kwh || 0).toFixed(1)} kWh)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
            {selectedDayDetail.hours.map((hObj) => (
              <div
                key={hObj.hour}
                style={heatCellStyle(hObj.m01, hObj.m02, darkMode)}
                className="rounded-xl p-2.5 space-y-0.5 text-[11px] font-mono border border-black/10 dark:border-slate-700"
              >
                <div className="font-bold flex items-center justify-between">
                  <span>{HOUR_LABELS_LONG[hObj.hour]}</span>
                  <span>${(hObj.m01 * RATE_PER_KWH).toFixed(2)}</span>
                </div>
                <div>M01: {hObj.m01.toFixed(2)} kWh</div>
                <div>M02: {hObj.m02.toFixed(2)} kWh</div>
                <div className="opacity-85">Load: ~{hObj.edcEst.toFixed(2)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
