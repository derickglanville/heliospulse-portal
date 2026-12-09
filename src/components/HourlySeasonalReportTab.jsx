import React, { useMemo, useState, useEffect } from 'react';
import {
  Flame,
  Snowflake,
  Sun,
  Moon,
  Clock,
  TrendingUp,
  Download,
  Zap,
  Thermometer,
  BarChart3,
  Eye,
  Play,
  Pause,
  RotateCcw,
  Repeat,
  ChevronLeft,
  ChevronRight,
  Home,
  Filter,
  Maximize2,
  X,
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

const WEEKDAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getDayNames(dateStr) {
  if (!dateStr) return { full: '', short: '' };
  const idx = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  return { full: WEEKDAYS_FULL[idx] || '', short: WEEKDAYS_SHORT[idx] || '' };
}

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
  const [playHour, setPlayHour] = useState(8);
  const [isPlayingVideo, setIsPlayingVideo] = useState(true);
  const [playSpeed, setPlaySpeed] = useState(1); // 0.5 | 1 | 2 | 4 | 10
  const [loopAllDays, setLoopAllDays] = useState(false);

  // Dataset-wide threshold filter for Section 4 (Single-Day NYSEG Hourly Drilldown)
  const [drillFilterEnabled, setDrillFilterEnabled] = useState(false);
  const [drillFilterMetric, setDrillFilterMetric] = useState('m01'); // 'm01' | 'm02'
  const [drillFilterPeriod, setDrillFilterPeriod] = useState('evening'); // 'all' | window.id | 'h:0'..'h:23'
  const [drillFilterMode, setDrillFilterMode] = useState('period_total'); // 'period_total' | 'period_total_above' | 'every_hour' | 'every_hour_above' | 'any_hour' | 'any_hour_above'
  const [drillFilterThreshold, setDrillFilterThreshold] = useState('5');
  const [drillMatchesPopOut, setDrillMatchesPopOut] = useState(false);
  const [drillPopSortBy, setDrillPopSortBy] = useState('date_desc'); // 'date_desc' | 'val_desc' | 'val_asc'
  const drillFilterIsAbove = drillFilterMode.endsWith('_above');
  const drillFilterBaseMode = drillFilterMode.replace(/_above$/, '');

  const drillFilterPeriodHours = useMemo(() => {
    if (drillFilterPeriod === 'all') {
      return Array.from({ length: 24 }, (_, i) => i);
    }
    if (drillFilterPeriod.startsWith('h:')) {
      const hr = Number(drillFilterPeriod.slice(2));
      if (Number.isInteger(hr) && hr >= 0 && hr <= 23) return [hr];
    }
    const win = TIME_WINDOWS.find((w) => w.id === drillFilterPeriod);
    return win ? win.hours : Array.from({ length: 24 }, (_, i) => i);
  }, [drillFilterPeriod]);

  const drillFilterThresholdNum = useMemo(() => {
    const val = parseFloat(drillFilterThreshold);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [drillFilterThreshold]);

  // All matching days across the entire dataset (returned newest-first)
  const drillFilterMatches = useMemo(() => {
    if (drillFilterThresholdNum === null) return [];
    const idx = drillFilterMetric === 'm01' ? 0 : 1;
    const isSingleHour = drillFilterPeriod.startsWith('h:');
    const mode = isSingleHour ? 'every_hour' : drillFilterBaseMode;
    const compare = (v) => (drillFilterIsAbove ? v > drillFilterThresholdNum : v < drillFilterThresholdNum);
    const matched = [];
    for (const row of validRows) {
      const vals = drillFilterPeriodHours.map((h) => Number((row.hourly[h] || [0, 0])[idx] || 0));
      const periodTotal = vals.reduce((a, b) => a + b, 0);
      const avgVal = periodTotal / (vals.length || 1);
      const passes =
        mode === 'every_hour'
          ? vals.every(compare)
          : mode === 'any_hour'
          ? vals.some(compare)
          : compare(periodTotal);
      if (passes) {
        matched.push({
          row,
          periodTotal,
          avgVal,
          minVal: Math.min(...vals),
          maxVal: Math.max(...vals),
        });
      }
    }
    return matched.reverse();
  }, [
    validRows,
    drillFilterPeriodHours,
    drillFilterMetric,
    drillFilterBaseMode,
    drillFilterIsAbove,
    drillFilterThresholdNum,
    drillFilterPeriod,
  ]);

  const drillFilterMatchMap = useMemo(() => {
    return new Map(drillFilterMatches.map((m) => [m.row.date, m]));
  }, [drillFilterMatches]);

  // Chronological list used by Section 4 (< / > buttons and selector)
  const drillNavRows = useMemo(() => {
    if (drillFilterEnabled && drillFilterMatches.length > 0) {
      return [...drillFilterMatches].reverse().map((m) => m.row);
    }
    return validRows;
  }, [drillFilterEnabled, drillFilterMatches, validRows]);

  const activateDrillFilter = (enabled) => {
    setDrillFilterEnabled(enabled);
    if (enabled && drillFilterMatches.length > 0 && !drillFilterMatches.some((m) => m.row.date === selectedDate)) {
      setSelectedDate(drillFilterMatches[0].row.date);
    }
  };

  useEffect(() => {
    if (drillFilterEnabled && drillFilterMatches.length > 0 && !drillFilterMatchMap.has(selectedDate)) {
      setSelectedDate(drillFilterMatches[0].row.date);
    }
  }, [drillFilterEnabled, drillFilterMatches, drillFilterMatchMap, selectedDate]);

  const toggleLoopAllDays = (enable) => {
    setLoopAllDays(enable);
    if (enable && validRows.length > 0) {
      setSelectedDate(validRows[0].date);
      setPlayHour(0);
      setIsPlayingVideo(true);
    }
  };

  useEffect(() => {
    if (!isPlayingVideo || !validRows.length) return undefined;
    const ms =
      playSpeed === 10
        ? 95
        : playSpeed === 4
        ? 240
        : playSpeed === 2
        ? 550
        : playSpeed === 0.5
        ? 1750
        : 1050;
    const timer = setTimeout(() => {
      if (!loopAllDays) {
        setPlayHour((h) => (h + 1) % 24);
        return;
      }
      if (playHour < 23) {
        setPlayHour(playHour + 1);
      } else {
        const curIdx = validRows.findIndex((r) => r.date === selectedDate);
        const nextIdx = curIdx === -1 || curIdx >= validRows.length - 1 ? 0 : curIdx + 1;
        setSelectedDate(validRows[nextIdx].date);
        setPlayHour(0);
      }
    }, ms);
    return () => clearTimeout(timer);
  }, [isPlayingVideo, playSpeed, loopAllDays, playHour, selectedDate, validRows]);

  const stepSelectedDate = (dir) => {
    if (!validRows.length) return;
    const idx = validRows.findIndex((r) => r.date === (selectedDate || validRows[validRows.length - 1]?.date));
    const cur = idx === -1 ? validRows.length - 1 : idx;
    const next = Math.max(0, Math.min(validRows.length - 1, cur + dir));
    setSelectedDate(validRows[next].date);
  };

  const stepDrilldownDate = (dir) => {
    if (!drillNavRows.length) return;
    const idx = drillNavRows.findIndex((r) => r.date === (selectedDate || drillNavRows[drillNavRows.length - 1]?.date));
    const cur = idx === -1 ? drillNavRows.length - 1 : idx;
    const next = Math.max(0, Math.min(drillNavRows.length - 1, cur + dir));
    setSelectedDate(drillNavRows[next].date);
  };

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
          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-gradient-to-r from-[#e07a16]/15 via-[#2563eb]/15 to-[#059669]/15 border border-[#e07a16]/30 ${darkMode ? 'text-slate-100' : 'text-[#1a1917]'}`}>
            <BarChart3 className="w-3.5 h-3.5 text-[#e07a16]" />
            <span>NYSEG Smart-Meter Hourly Analytics · {validRows.length} Reconciled Days ({validRows.length * 24} Hours)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Hourly Usage by Time of Day &amp; Seasonal Load Report
          </h1>
          <p className={`text-sm sm:text-[15px] leading-relaxed ${mutedText}`}>
            Isolates where every kWh goes across 24-hour cycles—comparing Warm Cooling, Mild October Baseline, and Cold Season Heating to quantify the{' '}
            <strong className={darkMode ? 'text-sky-300' : 'text-[#2563eb]'}>DuctlessAire heat-pump</strong> surge and winter solar dip.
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
            <span className={`text-2xl font-bold font-mono ${darkMode ? 'text-sky-300' : 'text-[#2563eb]'}`}>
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
                    <div className={`text-xs font-mono font-bold ${darkMode ? 'text-sky-300' : 'text-[#2563eb]'}`}>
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
              {hoveredHeatCell.date} ({getDayNames(hoveredHeatCell.date).short}) @ {HOUR_LABELS_LONG[hoveredHeatCell.hour]}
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
                      {row.date} ({getDayNames(row.date).short}){row.temp_f != null ? ` · ${row.temp_f}°` : ''}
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
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#2563eb]" />
              <div>
                <h3 className="text-base font-bold">
                  Single-Day NYSEG Hourly Drilldown: {selectedDayDetail.row.date} ({getDayNames(selectedDayDetail.row.date).full})
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  Solar {Number(selectedDayDetail.row.solar_kwh || 0).toFixed(1)} kWh · M01 Import{' '}
                  {Number(selectedDayDetail.row.m01_import_kwh || 0).toFixed(1)} kWh · M02 Export{' '}
                  {Number(selectedDayDetail.row.m02_export_kwh || 0).toFixed(1)} kWh · Est. Home EDC{' '}
                  {selectedDayDetail.edcTotal.toFixed(1)} kWh · Peak hour{' '}
                  {HOUR_LABELS_LONG[selectedDayDetail.peakM01Hour.hour]} ({selectedDayDetail.peakM01Hour.m01.toFixed(2)} kWh)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepDrilldownDate(-1)}
                disabled={!drillNavRows.length || drillNavRows[0]?.date === selectedDayDetail.row.date}
                title={drillFilterEnabled ? 'Previous matching day' : 'Previous day'}
                className={`p-1.5 rounded-full border cursor-pointer disabled:opacity-40 ${pillBtnSecondary}`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={selectedDayDetail.row.date}
                min={validRows[0]?.date || ''}
                max={validRows[validRows.length - 1]?.date || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (validRows.some((r) => r.date === val)) {
                    setSelectedDate(val);
                  } else if (val) {
                    const nearest = validRows.reduce((best, r) =>
                      Math.abs(new Date(r.date) - new Date(val)) < Math.abs(new Date(best.date) - new Date(val)) ? r : best
                    );
                    if (nearest) setSelectedDate(nearest.date);
                  }
                }}
                className={`px-3 py-1.5 rounded-full border text-xs font-mono font-semibold cursor-pointer ${pillBtnSecondary}`}
              />
              <button
                type="button"
                onClick={() => stepDrilldownDate(1)}
                disabled={!drillNavRows.length || drillNavRows[drillNavRows.length - 1]?.date === selectedDayDetail.row.date}
                title={drillFilterEnabled ? 'Next matching day' : 'Next day'}
                className={`p-1.5 rounded-full border cursor-pointer disabled:opacity-40 ${pillBtnSecondary}`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span
                style={{
                  backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a',
                  color: '#ffffff',
                  borderColor: darkMode ? '#93c5fd' : '#1e3a8a',
                }}
                className="px-3 py-1 rounded-full text-xs font-extrabold tracking-wide border shadow-xs"
              >
                {getDayNames(selectedDayDetail.row.date).short}
              </span>
              <select
                value={selectedDayDetail.row.date}
                onChange={(e) => setSelectedDate(e.target.value)}
                className={`px-3 py-1.5 rounded-full border text-xs font-mono font-semibold cursor-pointer ${pillBtnSecondary}`}
              >
                {[...drillNavRows].reverse().map((r) => {
                  const mInfo = drillFilterEnabled ? drillFilterMatchMap.get(r.date) : null;
                  return (
                    <option key={r.date} value={r.date}>
                      {r.date} ({getDayNames(r.date).short} · {r.temp_f != null ? `${r.temp_f}°F` : 'n/a'} ·{' '}
                      {mInfo
                        ? `${drillFilterMetric.toUpperCase()} Period ${mInfo.periodTotal.toFixed(2)} kWh`
                        : `M01 ${Number(r.m01_import_kwh || 0).toFixed(1)} kWh`}
                      )
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* DATASET-WIDE M01 / M02 BELOW THRESHOLD FILTER FOR SELECTED PERIOD */}
          <div className={`rounded-xl border p-3.5 space-y-2.5 ${dividerBorder} ${subPanelBg}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => activateDrillFilter(!drillFilterEnabled)}
                style={
                  drillFilterEnabled
                    ? { backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a', color: '#ffffff' }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-semibold cursor-pointer transition ${
                  drillFilterEnabled ? 'border-transparent shadow-xs' : pillBtnSecondary
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>{drillFilterEnabled ? 'Dataset Filter: ON' : 'Filter Dataset'}</span>
              </button>

              <select
                value={drillFilterMetric}
                onChange={(e) => {
                  setDrillFilterMetric(e.target.value);
                  if (!drillFilterEnabled) activateDrillFilter(true);
                }}
                aria-label="Filter metric M01 or M02"
                className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${pillBtnSecondary}`}
              >
                <option value="m01">M01 (Import)</option>
                <option value="m02">M02 (Export)</option>
              </select>

              <select
                value={drillFilterPeriod}
                onChange={(e) => {
                  setDrillFilterPeriod(e.target.value);
                  if (!drillFilterEnabled) activateDrillFilter(true);
                }}
                aria-label="Filter period across dataset"
                className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${pillBtnSecondary}`}
              >
                <option value="all">Full Day (24h)</option>
                <optgroup label="Time-of-Day Windows">
                  {TIME_WINDOWS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label} ({w.shortLabel})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Specific Hour">
                  {HOUR_LABELS_LONG.map((lbl, h) => (
                    <option key={h} value={`h:${h}`}>
                      Hour: {lbl}
                    </option>
                  ))}
                </optgroup>
              </select>

              {!drillFilterPeriod.startsWith('h:') ? (
                <select
                  value={drillFilterMode}
                  onChange={(e) => {
                    setDrillFilterMode(e.target.value);
                    if (!drillFilterEnabled) activateDrillFilter(true);
                  }}
                  aria-label="Threshold check rule"
                  className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${pillBtnSecondary}`}
                >
                  <option value="period_total">Period Total Below (&lt;)</option>
                  <option value="period_total_above">Period Total Above (&gt;)</option>
                  <option value="every_hour">Every Hour Below (&lt;)</option>
                  <option value="every_hour_above">Every Hour Above (&gt;)</option>
                  <option value="any_hour">Any Hour Below (&lt;)</option>
                  <option value="any_hour_above">Any Hour Above (&gt;)</option>
                </select>
              ) : (
                <select
                  value={drillFilterIsAbove ? 'above' : 'below'}
                  onChange={(e) => {
                    const base = drillFilterBaseMode;
                    setDrillFilterMode(e.target.value === 'above' ? `${base}_above` : base);
                    if (!drillFilterEnabled) activateDrillFilter(true);
                  }}
                  aria-label="Hour comparison direction"
                  className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${pillBtnSecondary}`}
                >
                  <option value="below">Below (&lt;)</option>
                  <option value="above">Above (&gt;)</option>
                </select>
              )}

              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={drillFilterThreshold}
                  onChange={(e) => {
                    setDrillFilterThreshold(e.target.value);
                    if (!drillFilterEnabled) activateDrillFilter(true);
                  }}
                  aria-label="Threshold kWh"
                  className={`w-20 px-2.5 py-1 rounded-full border font-mono text-xs font-bold ${
                    darkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-[#dcd8ce] text-[#1a1917]'
                  }`}
                />
                <span className={mutedText}>kWh</span>
              </label>

              <div className="flex items-center gap-1">
                {['0.5', '1', '5', '15', '25'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDrillFilterThreshold(preset);
                      activateDrillFilter(true);
                    }}
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-semibold cursor-pointer ${
                      drillFilterEnabled && drillFilterThreshold === preset
                        ? 'bg-[#1a1917] text-white border-[#1a1917]'
                        : pillBtnSecondary
                    }`}
                  >
                    {drillFilterIsAbove ? '>' : '<'}
                    {preset}
                  </button>
                ))}
              </div>

              {drillFilterEnabled && (
                <button
                  type="button"
                  onClick={() => activateDrillFilter(false)}
                  className={`ml-auto px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer ${pillBtnSecondary}`}
                >
                  Clear Filter
                </button>
              )}
            </div>

            {drillFilterEnabled && (
              <div className="space-y-2 pt-1 border-t border-black/10 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    <strong className="font-mono text-[#1f7a4c]">
                      {drillFilterMatches.length} of {validRows.length} days
                    </strong>{' '}
                    in entire dataset match{' '}
                    <strong className="font-mono">
                      {drillFilterMetric.toUpperCase()}{' '}
                      {drillFilterPeriod.startsWith('h:')
                        ? `@ ${HOUR_LABELS_LONG[Number(drillFilterPeriod.slice(2))]}`
                        : drillFilterBaseMode === 'every_hour'
                        ? '(every hr)'
                        : drillFilterBaseMode === 'any_hour'
                        ? '(any hr)'
                        : '(period total)'}{' '}
                      {drillFilterIsAbove ? '>' : '<'} {drillFilterThresholdNum ?? '?'} kWh
                    </strong>
                    {drillFilterPeriod !== 'all' && !drillFilterPeriod.startsWith('h:')
                      ? ` during ${TIME_WINDOWS.find((w) => w.id === drillFilterPeriod)?.label || ''}`
                      : ''}
                    .
                  </span>
                  {drillFilterMatches.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] ${mutedText}`}>
                        Click any matching day pill to inspect its 24 hours:
                      </span>
                      <button
                        type="button"
                        onClick={() => setDrillMatchesPopOut(true)}
                        style={{
                          backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a',
                          color: '#ffffff',
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer hover:opacity-90 transition shadow-xs"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>Pop Out ({drillFilterMatches.length})</span>
                      </button>
                    </div>
                  )}
                </div>

                {drillFilterMatches.length === 0 ? (
                  <div className={`text-xs italic ${mutedText}`}>
                    No days matched that filter — try adjusting the kWh threshold or switching Below (&lt;) / Above (&gt;).
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                    {drillFilterMatches.map((m) => {
                      const isSel = m.row.date === selectedDayDetail.row.date;
                      return (
                        <button
                          key={m.row.date}
                          type="button"
                          onClick={() => {
                            setSelectedDate(m.row.date);
                            if (drillFilterPeriod.startsWith('h:')) {
                              setPlayHour(Number(drillFilterPeriod.slice(2)));
                            }
                          }}
                          style={
                            isSel
                              ? { backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a', color: '#ffffff' }
                              : undefined
                          }
                          className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold cursor-pointer transition ${
                            isSel ? 'border-transparent shadow-xs' : pillBtnSecondary
                          }`}
                        >
                          {m.row.date} ({getDayNames(m.row.date).short}
                          {m.row.temp_f != null ? ` · ${m.row.temp_f}°` : ''}) ·{' '}
                          {drillFilterPeriod.startsWith('h:')
                            ? `${m.periodTotal.toFixed(2)}`
                            : `${m.periodTotal.toFixed(1)}`} kWh
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
            {selectedDayDetail.hours.map((hObj) => {
              const isPlayingHere = hObj.hour === playHour;
              const inFilteredPeriod = drillFilterEnabled && drillFilterPeriodHours.includes(hObj.hour);
              const hourMetricVal = drillFilterMetric === 'm01' ? hObj.m01 : hObj.m02;
              const meetsHourFilter =
                inFilteredPeriod &&
                drillFilterThresholdNum !== null &&
                (drillFilterIsAbove
                  ? hourMetricVal > drillFilterThresholdNum
                  : hourMetricVal < drillFilterThresholdNum);
              return (
                <button
                  key={hObj.hour}
                  type="button"
                  onClick={() => setPlayHour(hObj.hour)}
                  style={heatCellStyle(hObj.m01, hObj.m02, darkMode)}
                  className={`text-left rounded-xl p-2.5 space-y-0.5 text-[11px] font-mono border transition cursor-pointer ${
                    isPlayingHere
                      ? 'ring-2 ring-[#2563eb] border-[#2563eb] scale-[1.02]'
                      : meetsHourFilter
                      ? 'ring-2 ring-[#059669] border-[#059669]'
                      : inFilteredPeriod
                      ? 'ring-1 ring-[#1e3a8a]/50 border-[#1e3a8a]/40'
                      : 'border-black/10 dark:border-slate-700'
                  }`}
                >
                  <div className="font-bold flex items-center justify-between">
                    <span>{HOUR_LABELS_LONG[hObj.hour]}</span>
                    <span>${(hObj.m01 * RATE_PER_KWH).toFixed(2)}</span>
                  </div>
                  <div>M01: {hObj.m01.toFixed(2)} kWh</div>
                  <div>M02: {hObj.m02.toFixed(2)} kWh</div>
                  <div className="opacity-85 flex items-center justify-between gap-1">
                    <span>Load: ~{hObj.edcEst.toFixed(2)}</span>
                    {inFilteredPeriod && (
                      <span
                        style={{
                          backgroundColor: meetsHourFilter ? '#059669' : '#1e3a8a',
                          color: '#ffffff',
                        }}
                        className="px-1 py-px rounded text-[9px] font-sans font-bold"
                      >
                        {meetsHourFilter ? `${drillFilterIsAbove ? '>' : '<'}Threshold` : 'Period'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 5: ANIMATED 24-HOUR DATA PLAYBACK VIDEO */}
      {selectedDayDetail && (() => {
        const curH = selectedDayDetail.hours[playHour] || selectedDayDetail.hours[0];
        const cumHours = selectedDayDetail.hours.slice(0, playHour + 1);
        const cumSolar = cumHours.reduce((s, x) => s + x.solarEst, 0);
        const cumM01 = cumHours.reduce((s, x) => s + x.m01, 0);
        const cumM02 = cumHours.reduce((s, x) => s + x.m02, 0);
        const cumEdc = cumHours.reduce((s, x) => s + x.edcEst, 0);

        const winMeta = TIME_WINDOWS.find((w) => w.hours.includes(playHour)) || TIME_WINDOWS[0];
        const mildHourEdc = mild.avgEdcByHour[playHour] || 1.0;
        const hvacSurge = Math.max(0, curH.edcEst - mildHourEdc);
        const isColdDay = selectedDayDetail.row.temp_f != null && Number(selectedDayDetail.row.temp_f) <= 55;
        const isSunrise = playHour >= 6 && playHour <= 8;
        const isDay = playHour >= 9 && playHour <= 15;
        const isDusk = playHour >= 16 && playHour <= 19;
        const isNight = playHour < 6 || playHour >= 20;

        const skyBackdropClass = isNight
          ? 'from-[#0f172a] via-[#1e1b4b] to-[#1e293b] text-slate-100'
          : isSunrise
          ? 'from-[#fef3c7] via-[#fed7aa] to-[#fde68a] text-[#1a1917]'
          : isDay
          ? 'from-[#e0f2fe] via-[#fef9c3] to-[#dcfce7] text-[#1a1917]'
          : 'from-[#ffedd5] via-[#fecdd3] to-[#312e81] text-[#1a1917]';

        const solarToHome = Math.max(0, curH.solarEst - curH.m02);
        const narration =
          curH.m02 > curH.m01 + 0.1
            ? `Solar surplus at ${HOUR_LABELS_LONG[playHour]}: Rooftop array generates ~${curH.solarEst.toFixed(2)} kWh, supplies ${solarToHome.toFixed(2)} kWh to the home, and exports ${curH.m02.toFixed(2)} kWh (+$${(curH.m02 * RATE_PER_KWH).toFixed(2)}) back to NYSEG M02.`
            : curH.solarEst > 0.15
            ? `Blended solar + grid hour at ${HOUR_LABELS_LONG[playHour]}: Solar supplies ~${solarToHome.toFixed(2)} kWh while NYSEG M01 adds ${curH.m01.toFixed(2)} kWh ($${(curH.m01 * RATE_PER_KWH).toFixed(2)}) to meet ~${curH.edcEst.toFixed(2)} kWh home load${isColdDay && hvacSurge > 0.35 ? ` (+${hvacSurge.toFixed(2)} kWh cold-weather DuctlessAire surge)` : ''}.`
            : isColdDay && hvacSurge > 0.35
            ? `After-dark cold-season heating at ${HOUR_LABELS_LONG[playHour]}: Zero solar; NYSEG M01 imports ${curH.m01.toFixed(2)} kWh ($${(curH.m01 * RATE_PER_KWH).toFixed(2)}), with DuctlessAire heat-pump & evening loads running +${hvacSurge.toFixed(2)} kWh above October mild baseline.`
            : `Overnight / non-solar draw at ${HOUR_LABELS_LONG[playHour]}: NYSEG M01 delivers ${curH.m01.toFixed(2)} kWh ($${(curH.m01 * RATE_PER_KWH).toFixed(2)}) for household baseload and standby.`;

        const barMax = Math.max(2.5, ...selectedDayDetail.hours.map((x) => Math.max(x.m01, x.m02, x.edcEst)));
        const selectedDayIdx = Math.max(
          0,
          validRows.findIndex((r) => r.date === selectedDayDetail.row.date)
        );

        return (
          <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardBg}`}>
            {/* Video Player Header + Synced Date Selector + Controls */}
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#2563eb]/12 ${darkMode ? 'text-sky-300' : 'text-[#2563eb]'}`}>
                    <span className={`w-2 h-2 rounded-full ${isPlayingVideo ? 'bg-[#ef4444] animate-pulse' : 'bg-slate-400'}`} />
                    {isPlayingVideo ? 'Playing' : 'Paused'}
                  </span>
                  <h3 className="text-base sm:text-lg font-bold">
                    Animated 24-Hour Energy Playback · {selectedDayDetail.row.date} ({getDayNames(selectedDayDetail.row.date).full})
                  </h3>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold ${calloutBg}`}>
                    {HOUR_LABELS_LONG[playHour]} ({playHour + 1}/24)
                  </span>
                  {loopAllDays && (
                    <span
                      style={{
                        backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a',
                        color: '#ffffff',
                      }}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold inline-flex items-center gap-1"
                    >
                      <Repeat className="w-3 h-3" />
                      <span>Day {selectedDayIdx + 1}/{validRows.length}</span>
                    </span>
                  )}
                </div>
                <p className={`text-xs ${mutedText}`}>
                  {loopAllDays
                    ? `Looping chronologically across all ${validRows.length} reconciled days (${validRows[0]?.date} → ${validRows[validRows.length - 1]?.date}) hour by hour.`
                    : 'Watch hour-by-hour how SunRun solar, NYSEG grid M01/M02, and DuctlessAire cold-season demand interact across the day.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a',
                    color: '#ffffff',
                    borderColor: darkMode ? '#93c5fd' : '#1e3a8a',
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold tracking-wide border shadow-xs"
                >
                  {getDayNames(selectedDayDetail.row.date).full}
                </span>
                <button
                  type="button"
                  onClick={() => stepSelectedDate(-1)}
                  disabled={validRows[0]?.date === selectedDayDetail.row.date}
                  title="Previous day"
                  className={`p-1.5 rounded-full border cursor-pointer disabled:opacity-40 ${pillBtnSecondary}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={selectedDayDetail.row.date}
                  min={validRows[0]?.date || ''}
                  max={validRows[validRows.length - 1]?.date || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (validRows.some((r) => r.date === val)) {
                      setSelectedDate(val);
                    } else if (val) {
                      const nearest = validRows.reduce((best, r) =>
                        Math.abs(new Date(r.date) - new Date(val)) < Math.abs(new Date(best.date) - new Date(val)) ? r : best
                      );
                      if (nearest) setSelectedDate(nearest.date);
                    }
                  }}
                  aria-label="Select date for animated playback"
                  className={`px-3 py-1.5 rounded-full border text-xs font-mono font-semibold cursor-pointer ${pillBtnSecondary}`}
                />
                <button
                  type="button"
                  onClick={() => stepSelectedDate(1)}
                  disabled={validRows[validRows.length - 1]?.date === selectedDayDetail.row.date}
                  title="Next day"
                  className={`p-1.5 rounded-full border cursor-pointer disabled:opacity-40 ${pillBtnSecondary}`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <div className={`inline-flex items-center rounded-full border p-0.5 ${pillBtnSecondary}`}>
                  <button
                    type="button"
                    onClick={() => toggleLoopAllDays(false)}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                    style={!loopAllDays ? { backgroundColor: '#1a1917', color: '#ffffff' } : undefined}
                  >
                    Single Day
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLoopAllDays(true)}
                    title={`Loop chronologically from ${validRows[0]?.date || 'start'} to ${validRows[validRows.length - 1]?.date || 'current'}`}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                    style={loopAllDays ? { backgroundColor: '#1e3a8a', color: '#ffffff' } : undefined}
                  >
                    <Repeat className="w-3 h-3" />
                    <span>All Days Loop</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsPlayingVideo((p) => !p)}
                  className="px-3.5 py-1.5 rounded-full bg-[#1a1917] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlayingVideo ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlayingVideo ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (loopAllDays && validRows.length > 0) {
                      setSelectedDate(validRows[0].date);
                    }
                    setPlayHour(0);
                    setIsPlayingVideo(true);
                  }}
                  title={loopAllDays ? `Restart from first day (${validRows[0]?.date || ''})` : 'Restart from 12:00 AM'}
                  className={`p-1.5 rounded-full border cursor-pointer ${pillBtnSecondary}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                <div className={`inline-flex items-center rounded-full border p-0.5 ${pillBtnSecondary}`}>
                  {[0.5, 1, 2, 4, 10].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaySpeed(spd)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold cursor-pointer ${
                        playSpeed === spd ? 'bg-[#1a1917] text-white' : ''
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ANIMATED SKY + CONDUIT FLOW STAGE */}
            <div className={`rounded-2xl border p-4 sm:p-6 bg-gradient-to-br transition-colors ${playSpeed >= 4 ? 'duration-150' : 'duration-700'} space-y-5 ${skyBackdropClass} border-black/15`}>
              {/* Top Stage Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold">
                  {isNight ? (
                    <Moon className="w-5 h-5 text-amber-300" />
                  ) : (
                    <Sun className={`w-5 h-5 text-[#e07a16] ${curH.solarEst > 0.3 ? 'animate-spin-slow' : ''}`} />
                  )}
                  <span className="font-mono text-sm sm:text-base">
                    {getDayNames(selectedDayDetail.row.date).full} · {HOUR_LABELS_LONG[playHour]}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/80 text-[#1a1917]">
                    {winMeta.label}
                  </span>
                </div>
                <div
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.92)', color: '#1a1917' }}
                  className="inline-flex items-center gap-2 font-mono font-bold px-3.5 py-1 rounded-full border border-black/10 shadow-xs text-xs"
                >
                  <span className="uppercase tracking-wider text-[10px] text-[#5c5953]">Day Totals:</span>
                  <span className="text-[#dc2626]">
                    M01 {Number(selectedDayDetail.row.m01_import_kwh || 0).toFixed(1)} kWh
                  </span>
                  <span className="text-[#8c877c]">·</span>
                  <span className="text-[#059669]">
                    M02 {Number(selectedDayDetail.row.m02_export_kwh || 0).toFixed(1)} kWh
                  </span>
                </div>
                <div className="font-mono font-semibold px-3 py-1 rounded-full bg-white/80 text-[#1a1917]">
                  {selectedDayDetail.row.temp_f != null ? `Temp ${selectedDayDetail.row.temp_f}°F · ` : ''}
                  {selectedDayDetail.row.irradiance || 'Clear'}
                  {selectedDayDetail.row.irradiance_wm2 ? ` (${selectedDayDetail.row.irradiance_wm2} W/m² peak)` : ''}
                </div>
              </div>

              {/* 3 Live Animated Nodes Connected by Flowing SVG Conduits */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3">
                {/* Node 1: SunRun Solar */}
                <div className="rounded-2xl bg-white/92 text-[#1a1917] border border-[#f59e0b]/40 p-4 shadow-sm space-y-1.5 transition-transform duration-300">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#b45309]">SUNRUN ROOFTOP SOLAR</span>
                    <Sun className={`w-4 h-4 text-[#e07a16] ${curH.solarEst > 0.3 ? 'animate-spin-slow' : 'opacity-40'}`} />
                  </div>
                  <div className="text-2xl font-bold font-mono text-[#e07a16]">{curH.solarEst.toFixed(2)} kWh/h</div>
                  <div className="text-[11px] font-mono text-[#5c5953]">
                    Cumul: {cumSolar.toFixed(1)} / {Number(selectedDayDetail.row.solar_kwh || 0).toFixed(1)} kWh
                  </div>
                </div>

                {/* Conduit 1: Solar -> Home */}
                <div className="hidden md:flex flex-col items-center justify-center w-20">
                  <svg width="80" height="32" viewBox="0 0 80 32">
                    <line x1="4" y1="16" x2="76" y2="16" stroke="rgba(224,122,22,0.22)" strokeWidth="6" strokeLinecap="round" />
                    {curH.solarEst > 0.05 && (
                      <line
                        x1="4"
                        y1="16"
                        x2="76"
                        y2="16"
                        stroke="#e07a16"
                        strokeWidth="4"
                        strokeDasharray="10 8"
                        strokeLinecap="round"
                        className="animate-flow-forward"
                      />
                    )}
                  </svg>
                  <span className="text-[10px] font-mono font-bold bg-white/85 text-[#9a3412] px-1.5 rounded">
                    {solarToHome > 0.01 ? `${solarToHome.toFixed(2)} kW` : 'Idle'}
                  </span>
                </div>

                {/* Node 2: Home + DuctlessAire Heat Pump */}
                <div className="rounded-2xl bg-white/95 text-[#1a1917] border-2 border-[#2563eb]/45 p-4 shadow-md space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a]">HOME &amp; DUCTLESSAIRE</span>
                    <Home className="w-4 h-4 text-[#2563eb]" />
                  </div>
                  <div className="text-2xl font-bold font-mono text-[#1e3a8a]">{curH.edcEst.toFixed(2)} kWh/h</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
                    <span className="text-[#5c5953]">Cumul: {cumEdc.toFixed(1)} kWh</span>
                    {isColdDay && hvacSurge > 0.35 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#fef2f2] text-[#b91c1c] font-bold">
                        +{hvacSurge.toFixed(2)} Heat Pump
                      </span>
                    )}
                  </div>
                </div>

                {/* Conduit 2: Home <-> NYSEG Grid */}
                <div className="hidden md:flex flex-col items-center justify-center w-24">
                  <svg width="96" height="32" viewBox="0 0 96 32">
                    <line
                      x1="4"
                      y1="16"
                      x2="92"
                      y2="16"
                      stroke={curH.m02 > curH.m01 ? 'rgba(16,185,129,0.22)' : 'rgba(220,38,38,0.22)'}
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    {curH.m02 > curH.m01 + 0.05 ? (
                      <line
                        x1="4"
                        y1="16"
                        x2="92"
                        y2="16"
                        stroke="#10b981"
                        strokeWidth="4"
                        strokeDasharray="10 8"
                        strokeLinecap="round"
                        className="animate-flow-forward"
                      />
                    ) : curH.m01 > 0.05 ? (
                      <line
                        x1="4"
                        y1="16"
                        x2="92"
                        y2="16"
                        stroke="#dc2626"
                        strokeWidth="4"
                        strokeDasharray="10 8"
                        strokeLinecap="round"
                        className="animate-flow-reverse"
                      />
                    ) : null}
                  </svg>
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 rounded bg-white/85 ${
                      curH.m02 > curH.m01 + 0.05 ? 'text-[#047857]' : 'text-[#b91c1c]'
                    }`}
                  >
                    {curH.m02 > curH.m01 + 0.05
                      ? `Export ${curH.m02.toFixed(2)}`
                      : `← Import ${curH.m01.toFixed(2)}`}
                  </span>
                </div>

                {/* Node 3: NYSEG Smart Meter */}
                <div className="rounded-2xl bg-white/92 text-[#1a1917] border border-slate-300 p-4 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">NYSEG SMART METER</span>
                    <Zap className={`w-4 h-4 ${curH.m02 > curH.m01 ? 'text-[#10b981]' : 'text-[#dc2626]'}`} />
                  </div>
                  <div className={`text-2xl font-bold font-mono ${curH.m02 > curH.m01 ? 'text-[#059669]' : 'text-[#dc2626]'}`}>
                    {curH.m02 > curH.m01 ? `+${curH.m02.toFixed(2)} M02` : `${curH.m01.toFixed(2)} M01`}
                  </div>
                  <div className="text-[11px] font-mono text-[#5c5953]">
                    M01 ${ (cumM01 * RATE_PER_KWH).toFixed(2) } · M02 +${ (cumM02 * RATE_PER_KWH).toFixed(2) }
                  </div>
                </div>
              </div>

              {/* Live Narrated Event Caption */}
              <div className="rounded-xl bg-white/90 text-[#1a1917] px-4 py-2.5 text-xs sm:text-[13px] font-medium leading-relaxed shadow-xs">
                <strong className="font-bold text-[#2563eb]">Live Data Story: </strong>
                {narration}
              </div>

              {/* Synchronized 24-Hour Animated Bar Timeline + Scrubber */}
              <div className="rounded-xl bg-white/88 text-[#1a1917] p-3 space-y-2">
                <div className="flex items-end gap-1 h-20">
                  {selectedDayDetail.hours.map((hObj) => {
                    const isNow = hObj.hour === playHour;
                    const isExport = hObj.m02 > hObj.m01 + 0.1;
                    const val = isExport ? hObj.m02 : hObj.edcEst;
                    const heightPct = Math.max(8, Math.min(100, (val / barMax) * 100));
                    return (
                      <button
                        key={hObj.hour}
                        type="button"
                        onClick={() => setPlayHour(hObj.hour)}
                        title={`${HOUR_LABELS_LONG[hObj.hour]}: M01 ${hObj.m01.toFixed(2)} | M02 ${hObj.m02.toFixed(2)} | Load ~${hObj.edcEst.toFixed(2)} kWh`}
                        className={`flex-1 h-full flex flex-col justify-end items-center group cursor-pointer ${
                          isNow ? 'opacity-100' : 'opacity-70 hover:opacity-95'
                        }`}
                      >
                        <div
                          className={`w-full rounded-t transition-all duration-200 ${
                            isNow
                              ? 'bg-[#2563eb] ring-2 ring-[#1e3a8a]'
                              : isExport
                              ? 'bg-[#10b981]'
                              : hObj.m01 >= 1.8
                              ? 'bg-[#dc2626]'
                              : 'bg-[#e07a16]'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[10.5px] font-mono font-semibold w-12">12 AM</span>
                  <input
                    type="range"
                    min={0}
                    max={23}
                    value={playHour}
                    onChange={(e) => setPlayHour(Number(e.target.value))}
                    aria-label="Scrub hour of day"
                    className="flex-1 accent-[#2563eb] cursor-pointer"
                  />
                  <span className="text-[10.5px] font-mono font-semibold w-12 text-right">11 PM</span>
                </div>

                {loopAllDays && validRows.length > 1 && (
                  <div className="flex items-center gap-3 pt-1 border-t border-black/10">
                    <span className="text-[10.5px] font-mono font-semibold whitespace-nowrap text-[#1e3a8a]">
                      {validRows[0]?.date}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={validRows.length - 1}
                      value={selectedDayIdx}
                      onChange={(e) => {
                        const rowTarget = validRows[Number(e.target.value)];
                        if (rowTarget) {
                          setSelectedDate(rowTarget.date);
                          setPlayHour(0);
                        }
                      }}
                      aria-label="Scrub day across entire dataset"
                      className="flex-1 accent-[#1e3a8a] cursor-pointer"
                    />
                    <span className="text-[10.5px] font-mono font-semibold whitespace-nowrap text-[#1e3a8a]">
                      {validRows[validRows.length - 1]?.date} ({selectedDayIdx + 1}/{validRows.length})
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* POP-OUT MODAL FOR DATASET FILTER MATCHES */}
      {drillMatchesPopOut && drillFilterEnabled && (() => {
        const sortedMatches = [...drillFilterMatches].sort((a, b) => {
          if (drillPopSortBy === 'val_desc') return b.periodTotal - a.periodTotal;
          if (drillPopSortBy === 'val_asc') return a.periodTotal - b.periodTotal;
          return b.row.date.localeCompare(a.row.date);
        });
        const periodTitle = drillFilterPeriod.startsWith('h:')
          ? `Hour ${HOUR_LABELS_LONG[Number(drillFilterPeriod.slice(2))]}`
          : drillFilterPeriod === 'all'
          ? 'Full Day (24h)'
          : TIME_WINDOWS.find((w) => w.id === drillFilterPeriod)?.label || drillFilterPeriod;

        const handleExportFilteredCsv = () => {
          const lines = [
            'Date,Day,Temp_F,Solar_kWh,Period_Metric,Period_Total_kWh,Min_Hr_kWh,Avg_Hr_kWh,Max_Hr_kWh,Day_M01_kWh,Day_M02_kWh',
          ];
          for (const m of sortedMatches) {
            lines.push(
              [
                m.row.date,
                getDayNames(m.row.date).short,
                m.row.temp_f ?? '',
                Number(m.row.solar_kwh || 0).toFixed(3),
                `${drillFilterMetric.toUpperCase()} (${periodTitle})`,
                m.periodTotal.toFixed(3),
                m.minVal.toFixed(3),
                m.avgVal.toFixed(3),
                m.maxVal.toFixed(3),
                Number(m.row.m01_import_kwh || 0).toFixed(3),
                Number(m.row.m02_export_kwh || 0).toFixed(3),
              ].join(',')
            );
          }
          const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `nyseg_filtered_${drillFilterMetric}_${drillFilterPeriod.replace(':', '')}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div
            onClick={() => setDrillMatchesPopOut(false)}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${cardBg}`}
            >
              <div className={`px-5 py-4 border-b ${dividerBorder} space-y-3`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                      Dataset-Wide Threshold Filter Results
                    </div>
                    <h3 className="text-base sm:text-lg font-bold tracking-tight mt-0.5">
                      {drillFilterMatches.length} of {validRows.length} Days Match · {drillFilterMetric.toUpperCase()}{' '}
                      {drillFilterIsAbove ? '>' : '<'} {drillFilterThresholdNum ?? '?'} kWh ({periodTitle})
                    </h3>
                    <p className={`text-xs mt-0.5 ${mutedText}`}>
                      Click any row to jump to that day in Single-Day NYSEG Hourly Drilldown.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrillMatchesPopOut(false)}
                    aria-label="Close matching days pop-out"
                    className={`p-1.5 rounded-full border cursor-pointer shrink-0 ${pillBtnSecondary}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {[
                      { id: 'date_desc', label: 'Newest First' },
                      { id: 'val_asc', label: 'Lowest kWh' },
                      { id: 'val_desc', label: 'Highest kWh' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setDrillPopSortBy(s.id)}
                        style={
                          drillPopSortBy === s.id
                            ? { backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a', color: '#ffffff' }
                            : undefined
                        }
                        className={`px-3 py-1 rounded-full border font-semibold cursor-pointer transition ${
                          drillPopSortBy === s.id ? 'border-transparent' : pillBtnSecondary
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleExportFilteredCsv}
                    className={`px-3 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${pillBtnSecondary}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Matches CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead
                    className={`sticky top-0 z-10 border-b ${dividerBorder} ${
                      darkMode ? 'bg-slate-950 text-slate-200' : 'bg-[#efece4] text-[#1a1917]'
                    } text-xs font-bold`}
                  >
                    <tr>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-3 text-right">Temp</th>
                      <th className="py-2.5 px-3 text-right">Solar</th>
                      <th className="py-2.5 px-3 text-right">
                        {drillFilterMetric.toUpperCase()} ({drillFilterPeriod.startsWith('h:') ? 'Hour' : 'Period'})
                      </th>
                      <th className="py-2.5 px-3 text-right">Min / Avg / Max Hr</th>
                      <th className="py-2.5 px-4 text-right">Day M01 / M02</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dividerBorder} text-xs`}>
                    {sortedMatches.map((m) => {
                      const isSel = m.row.date === selectedDayDetail?.row?.date;
                      return (
                        <tr
                          key={m.row.date}
                          onClick={() => {
                            setSelectedDate(m.row.date);
                            if (drillFilterPeriod.startsWith('h:')) {
                              setPlayHour(Number(drillFilterPeriod.slice(2)));
                            }
                            setDrillMatchesPopOut(false);
                          }}
                          className={`cursor-pointer transition ${
                            isSel
                              ? darkMode
                                ? 'bg-sky-900/40'
                                : 'bg-[#dbeafe]'
                              : darkMode
                              ? 'hover:bg-slate-800/40'
                              : 'hover:bg-[#faf8f4]'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-mono font-semibold">
                            <span>{m.row.date}</span>{' '}
                            <span className={`font-sans text-[11px] ${mutedText}`}>
                              ({getDayNames(m.row.date).short})
                            </span>
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono ${mutedText}`}>
                            {m.row.temp_f != null ? `${m.row.temp_f}°F` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#e07a16]">
                            {Number(m.row.solar_kwh || 0).toFixed(1)} kWh
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1f7a4c]">
                            {drillFilterPeriod.startsWith('h:')
                              ? `${m.periodTotal.toFixed(2)} kWh`
                              : `${m.periodTotal.toFixed(1)} kWh`}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono ${mutedText}`}>
                            {m.minVal.toFixed(2)} / {m.avgVal.toFixed(2)} / {m.maxVal.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono">
                            <span className="text-[#dc2626]">{Number(m.row.m01_import_kwh || 0).toFixed(1)}</span>
                            <span className={`mx-1 ${mutedText}`}>/</span>
                            <span className="text-[#059669]">{Number(m.row.m02_export_kwh || 0).toFixed(1)}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
