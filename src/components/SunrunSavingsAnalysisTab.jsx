import React, { useMemo, useState } from 'react';
import {
  TrendingDown,
  DollarSign,
  Sun,
  Zap,
  PiggyBank,
  Scale,
  ArrowRight,
  Calendar,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  buildBillingPeriodAnalysis,
  SUNRUN_MONTHLY_LEASE_USD,
  NYSEG_BASE_RATE_PER_KWH,
  NYSEG_HIST_DAILY_BASE_FEE,
} from '../utils/sunrunSavingsAnalysis.js';

function formatShortPeriod(start, end) {
  if (!start || !end) return '';
  const fmt = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(2, 4)}`;
  return `${fmt(start)} – ${fmt(end)}`;
}

export default function SunrunSavingsAnalysisTab({
  moreBillsData,
  solarRows = [],
  darkMode,
  cardBg,
  calloutBg,
  subPanelBg,
  mutedText,
  dividerBorder,
  pillBtnSecondary,
}) {
  const analysis = useMemo(
    () => buildBillingPeriodAnalysis(moreBillsData, solarRows),
    [moreBillsData, solarRows]
  );

  const { rows, postRows, yoyComparisons, postTotals } = analysis;
  const preSolarRows = useMemo(() => rows.filter((r) => !r.imported), [rows]);
  const preSolarTotals = useMemo(() => {
    const totalEdc = preSolarRows.reduce((a, r) => a + r.edcKwh, 0);
    const totalCharges = preSolarRows.reduce((a, r) => a + r.totalWithMisc, 0);
    const maxEdc = Math.max(1, ...preSolarRows.map((r) => r.edcKwh));
    return {
      count: preSolarRows.length,
      totalEdc,
      avgEdc: preSolarRows.length > 0 ? totalEdc / preSolarRows.length : 0,
      totalCharges,
      maxEdc,
    };
  }, [preSolarRows]);
  const [selectedYoyKey, setSelectedYoyKey] = useState(
    yoyComparisons[0]?.key || ''
  );
  const [showPreSolarPopout, setShowPreSolarPopout] = useState(false);

  const activeYoy = useMemo(() => {
    return (
      yoyComparisons.find((c) => c.key === selectedYoyKey) ||
      yoyComparisons[0] ||
      null
    );
  }, [yoyComparisons, selectedYoyKey]);

  const postRow = activeYoy?.postRow || null;
  const preRow = activeYoy?.preRow || null;

  const usageReductionPct =
    preRow && preRow.edcKwh > 0 && postRow
      ? (((postRow.edcKwh - preRow.edcKwh) / preRow.edcKwh) * 100).toFixed(1)
      : null;

  const onSiteSharePct =
    postRow && postRow.edcKwh > 0
      ? ((postRow.solarOnSiteKwh / postRow.edcKwh) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
              darkMode
                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                : 'bg-[#1f7a4c]/10 border-[#1f7a4c]/25 text-[#1f7a4c]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>True Savings Analysis · NYSEG + SunRun Lease Reconciliation</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            SunRun Solar &amp; NYSEG Combined Savings Analysis
          </h1>
          <p className={`text-sm sm:text-[15px] leading-relaxed ${mutedText}`}>
            Separates grid imports (<code className="font-mono text-xs">M01</code>) from total home consumption (<code className="font-mono text-xs">EDC = Solar + M01 − M02</code>), compares NYSEG bills against year-over-year baselines, and factors in your fixed{' '}
            <strong className={darkMode ? 'text-slate-100' : 'text-[#1a1917]'}>
              ${SUNRUN_MONTHLY_LEASE_USD.toFixed(2)}/mo SunRun Year 1 lease
            </strong>{' '}
            to measure true cash savings.
          </p>
        </div>
      </div>

      {/* TOP 4 KPI CALLOUTS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-5 space-y-1 ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              {postRow ? `${postRow.month_label} Net Cash Saved` : 'Latest Cycle Net Cash Saved'}
            </span>
            <DollarSign className="w-4 h-4 text-[#1f7a4c]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#1f7a4c]">
            {postRow
              ? `${postRow.netSavingsWithSunrun >= 0 ? '+' : '−'}$${Math.abs(postRow.netSavingsWithSunrun).toFixed(2)}`
              : '—'}
          </div>
          <div className={`text-xs ${mutedText}`}>
            {postRow
              ? `$${postRow.withoutSolarCharges.toFixed(2)} est. w/o solar − $${postRow.totalCombinedCharges.toFixed(2)} combined`
              : 'Pending post-solar bill'}
          </div>
        </div>

        <div className={`rounded-2xl border p-5 space-y-1 ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              {postTotals.count}-Period Net Cash Savings
            </span>
            <TrendingDown className="w-4 h-4 text-[#1f7a4c]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#1f7a4c]">
            {postTotals.totalNetSavingsWithSunrun >= 0 ? '+' : '−'}$
            {Math.abs(postTotals.totalNetSavingsWithSunrun).toFixed(2)}
          </div>
          <div className={`text-xs ${mutedText}`}>
            ${postTotals.totalCombined.toFixed(2)} spent vs. ${postTotals.totalWithoutSolar.toFixed(2)} without solar
          </div>
        </div>

        <div className={`rounded-2xl border p-5 space-y-1 ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>Unused NYSEG Credit Bank</span>
            <PiggyBank className="w-4 h-4 text-[#e07a16]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#e07a16]">
            {postTotals.bankKwh.toLocaleString()} kWh
          </div>
          <div className={`text-xs ${mutedText}`}>
            Worth ${postTotals.bankValue.toFixed(2)} @ ${NYSEG_BASE_RATE_PER_KWH.toFixed(2)}/kWh for winter offset
          </div>
        </div>

        <div className={`rounded-2xl border p-5 space-y-1 ${cardBg}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>Total Economic Gain</span>
            <Sun className="w-4 h-4 text-[#1f7a4c]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#1f7a4c]">
            +${postTotals.totalEconomicGain.toFixed(2)}
          </div>
          <div className={`text-xs ${mutedText}`}>
            Net cash saved + banked winter credit value
          </div>
        </div>
      </div>

      {/* SECTION 1: YEAR-OVER-YEAR APPLES-TO-APPLES BREAKDOWN */}
      {postRow && (
        <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
          <div className={`p-5 sm:p-6 border-b ${dividerBorder} flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                Section 1 · Year-over-Year &amp; Cost Breakdown
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
                {preRow
                  ? `${preRow.month_label} vs. ${postRow.month_label} (Apples-to-Apples Breakdown)`
                  : `${postRow.month_label} Usage & SunRun Cost Breakdown`}
              </h2>
              <p className={`text-xs sm:text-[13px] mt-1 ${mutedText}`}>
                Shows why grid import (<code className="font-mono text-[11px]">M01</code>) differs from total household consumption (<code className="font-mono text-[11px]">EDC</code>) and how NYSEG charges combine with your fixed SunRun lease.
              </p>
            </div>

            {yoyComparisons.length > 1 && (
              <div className="flex items-center gap-2">
                <Calendar className={`w-4 h-4 ${mutedText}`} />
                <select
                  value={postRow.month_label}
                  onChange={(e) => setSelectedYoyKey(e.target.value)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${pillBtnSecondary}`}
                >
                  {yoyComparisons.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.preRow ? `${c.postRow.month_label} vs. ${c.preRow.month_label}` : `${c.postRow.month_label} (No prior-yr PDF)`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className={`border-b ${dividerBorder} ${
                    darkMode ? 'bg-slate-950 text-slate-200' : 'bg-[#efece4] text-[#1a1917]'
                  } text-xs font-bold`}
                >
                  <th className="py-3 px-5">Metric</th>
                  <th className="py-3 px-5 text-right">
                    {preRow
                      ? `${preRow.month_label} (${formatShortPeriod(preRow.billing_start_date, preRow.billing_end_date)}, ${preRow.days}d)`
                      : 'Prior Year (N/A)'}
                  </th>
                  <th className="py-3 px-5 text-right">
                    {postRow.month_label} ({formatShortPeriod(postRow.billing_start_date, postRow.billing_end_date)}, {postRow.days}d)
                  </th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dividerBorder} text-xs sm:text-sm`}>
                <tr>
                  <td className="py-2.5 px-5 font-semibold">SunRun Solar Produced</td>
                  <td className="py-2.5 px-5 text-right font-mono">
                    {preRow ? (
                      <span>
                        0 kWh <span className={`font-sans italic text-xs ${mutedText}`}>(Pre-solar)</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono font-bold text-[#e07a16]">
                    {postRow.solarKwh.toFixed(1)} kWh
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">NYSEG Grid Import (M01)</td>
                  <td className="py-2.5 px-5 text-right font-mono">
                    {preRow ? `${preRow.m01Kwh.toLocaleString()} kWh` : '—'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono font-semibold">
                    {postRow.m01Kwh.toLocaleString()} kWh
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">NYSEG Grid Export (M02)</td>
                  <td className="py-2.5 px-5 text-right font-mono">{preRow ? '0 kWh' : '—'}</td>
                  <td className="py-2.5 px-5 text-right font-mono font-semibold text-[#1f7a4c]">
                    {postRow.m02Kwh.toLocaleString()} kWh
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">
                    Solar Used Directly On-Site{' '}
                    <span className={`font-mono text-[11px] font-normal ${mutedText}`}>(Solar − M02)</span>
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono">{preRow ? '0 kWh' : '—'}</td>
                  <td className="py-2.5 px-5 text-right font-mono font-semibold text-[#e07a16]">
                    {postRow.solarOnSiteKwh.toFixed(1)} kWh{' '}
                    <span className={`font-sans text-[11px] font-normal ${mutedText}`}>({onSiteSharePct}% of load)</span>
                  </td>
                </tr>

                <tr className={darkMode ? 'bg-slate-800/35' : 'bg-[#faf8f4]'}>
                  <td className="py-3 px-5 font-bold">
                    Total Home Usage (EDC){' '}
                    <span className={`font-mono text-[11px] font-normal ${mutedText}`}>(Solar + M01 − M02)</span>
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-bold">
                    {preRow ? (
                      <>
                        {preRow.edcKwh.toLocaleString()} kWh{' '}
                        <span className={`font-normal text-xs ${mutedText}`}>({preRow.edcPerDay.toFixed(1)}/d)</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-bold">
                    {postRow.edcKwh.toFixed(1)} kWh{' '}
                    <span className={`font-normal text-xs ${mutedText}`}>({postRow.edcPerDay.toFixed(1)}/d)</span>
                    {usageReductionPct !== null && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-[#1f7a4c]/12 text-[#1f7a4c] font-sans text-[10.5px] font-bold">
                        {usageReductionPct}% YoY
                      </span>
                    )}
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">
                    NYSEG Energy Charges{' '}
                    <span className={`font-mono text-[11px] font-normal ${mutedText}`}>(Del + Sup + Tax)</span>
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono">
                    {preRow ? (
                      <>
                        ${Number(preRow.charges || 0).toFixed(2)}
                        {preRow.miscCharges > 0 && (
                          <span className={`text-xs ${mutedText}`}>
                            {' '}
                            (+ ${preRow.miscCharges.toFixed(2)} misc = ${preRow.totalWithMisc.toFixed(2)})
                          </span>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono font-bold">
                    ${Number(postRow.charges || 0).toFixed(2)}
                    {postRow.miscCharges > 0 && (
                      <span className={`text-xs font-normal ${mutedText}`}>
                        {' '}
                        (+ ${postRow.miscCharges.toFixed(2)} misc = ${postRow.totalWithMisc.toFixed(2)})
                      </span>
                    )}
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">
                    SunRun Year 1 Monthly Lease{' '}
                    <span className={`italic font-normal text-xs ${mutedText}`}>(5% ACH rate)</span>
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono">{preRow ? '$0.00' : '—'}</td>
                  <td className="py-2.5 px-5 text-right font-mono font-semibold">
                    ${postRow.sunrunCharge.toFixed(2)}
                  </td>
                </tr>

                <tr className={darkMode ? 'bg-slate-800/35' : 'bg-[#faf8f4]'}>
                  <td className="py-3 px-5 font-bold">
                    Total Combined Charges{' '}
                    <span className={`italic font-normal text-xs ${mutedText}`}>(NYSEG + SunRun)</span>
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-bold">
                    {preRow ? `$${preRow.totalCombinedCharges.toFixed(2)}` : '—'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-bold">
                    ${postRow.totalCombinedCharges.toFixed(2)}{' '}
                    {postRow.miscCharges > 0 && (
                      <span className={`font-sans font-normal text-xs ${mutedText}`}>
                        (or ${postRow.totalCombinedWithMisc.toFixed(2)} incl. misc)
                      </span>
                    )}
                  </td>
                </tr>

                <tr>
                  <td className="py-2.5 px-5 font-semibold">
                    Est. NYSEG Cost for {postRow.edcKwh.toFixed(1)} kWh Without Solar
                  </td>
                  <td className={`py-2.5 px-5 text-right text-xs ${mutedText}`}>
                    — <span className="italic">(baseline ${NYSEG_BASE_RATE_PER_KWH.toFixed(2)}/kWh + ${NYSEG_HIST_DAILY_BASE_FEE.toFixed(4)}/d)</span>
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono font-bold">
                    ${postRow.withoutSolarCharges.toFixed(2)}
                  </td>
                </tr>

                <tr className={darkMode ? 'bg-emerald-950/30' : 'bg-[#1f7a4c]/6'}>
                  <td className="py-3 px-5 font-bold">True Net Cash Savings in {postRow.month_label}</td>
                  <td className={`py-3 px-5 text-right font-mono ${mutedText}`}>—</td>
                  <td className="py-3 px-5 text-right font-mono font-bold text-[#1f7a4c]">
                    {postRow.netSavingsWithSunrun >= 0 ? '+' : '−'}${Math.abs(postRow.netSavingsWithSunrun).toFixed(2)}{' '}
                    <span className={`font-sans font-normal text-xs ${mutedText}`}>
                      (${postRow.withoutSolarCharges.toFixed(2)} − ${postRow.totalCombinedCharges.toFixed(2)})
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className={`p-5 grid grid-cols-1 md:grid-cols-3 gap-3 border-t ${dividerBorder}`}>
            <div className={`rounded-xl p-3.5 text-xs space-y-1 ${subPanelBg}`}>
              <div className="font-bold flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#e07a16]" />
                <span>Imported vs. Total Home Usage</span>
              </div>
              <p className={`leading-relaxed ${mutedText}`}>
                {postRow.m01Kwh.toLocaleString()} kWh imported is only grid pull (<code className="font-mono">M01</code>). Adding {postRow.solarOnSiteKwh.toFixed(1)} kWh of solar consumed directly on-site gives{' '}
                <strong className={darkMode ? 'text-slate-100' : 'text-[#1a1917]'}>
                  {postRow.edcKwh.toFixed(1)} kWh total used ({postRow.edcPerDay.toFixed(1)} kWh/d)
                </strong>
                {preRow ? ` — down from ${preRow.edcKwh.toLocaleString()} kWh (${preRow.edcPerDay.toFixed(1)} kWh/d) in ${preRow.month_label}.` : '.'}
              </p>
            </div>

            <div className={`rounded-xl p-3.5 text-xs space-y-1 ${subPanelBg}`}>
              <div className="font-bold flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-[#2563eb]" />
                <span>Why $506.01 vs. $506.96?</span>
              </div>
              <p className={`leading-relaxed ${mutedText}`}>
                NYSEG energy charges (<code className="font-mono">Delivery + Supply + Tax</code>) exclude the recurring $0.95 miscellaneous charge on bill summaries (<code className="font-mono">$506.01 + $0.95 = $506.96</code> in Dec 2025; <code className="font-mono">$43.57 + $0.95 = $44.52</code> in Dec 2026). Both are itemized above.
              </p>
            </div>

            <div className={`rounded-xl p-3.5 text-xs space-y-1 ${subPanelBg}`}>
              <div className="font-bold flex items-center gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 text-[#1f7a4c]" />
                <span>SunRun Offset &amp; Net Cash Ahead</span>
              </div>
              <p className={`leading-relaxed ${mutedText}`}>
                Solar offset{' '}
                <strong className="text-[#1f7a4c]">${postRow.nysegSavings.toFixed(2)}</strong> of NYSEG charges in {postRow.month_label} ({onSiteSharePct}% behind-the-meter + 100% of {postRow.m01Kwh} kWh M01 imports via net-metering credits), leaving{' '}
                <strong className="text-[#1f7a4c]">
                  {postRow.netSavingsWithSunrun >= 0 ? '+' : '−'}${Math.abs(postRow.netSavingsWithSunrun).toFixed(2)}
                </strong>{' '}
                net cash savings after paying the ${postRow.sunrunCharge.toFixed(2)} SunRun lease.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: ALL POST-SOLAR BILLING CYCLES */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className={`p-5 sm:p-6 border-b ${dividerBorder} flex flex-wrap items-start justify-between gap-3`}>
          <div>
            <div className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
              Section 2 · Multi-Month Financial Rollup
            </div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
              All {postTotals.count} Post-Solar Billing Cycles ({postRows[postRows.length - 1]?.month_label || 'Start'} – {postRows[0]?.month_label || 'Current'})
            </h2>
            <p className={`text-xs sm:text-[13px] mt-1 ${mutedText}`}>
              Per your SunRun contract (Year 1 lease ${SUNRUN_MONTHLY_LEASE_USD.toFixed(2)}/mo @ $0.165/kWh on 11,141 kWh/yr estimate, 5% ACH discount):
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b ${dividerBorder} ${
                  darkMode ? 'bg-slate-950 text-slate-200' : 'bg-[#efece4] text-[#1a1917]'
                } text-xs font-bold`}
              >
                <th className="py-3 px-4 align-top">Month</th>
                <th className="py-3 px-4 text-right align-top">
                  <div>Total kWh Used (EDC)</div>
                  {preSolarRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPreSolarPopout(true)}
                      title="Open pop-out showing monthly EDC prior to solar"
                      style={{
                        backgroundColor: darkMode ? '#1d4ed8' : '#1e3a8a',
                        color: '#ffffff',
                      }}
                      className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer hover:opacity-90 transition shadow-xs"
                    >
                      <span>Pre-Solar EDC ({preSolarRows.length}m)</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  )}
                </th>
                <th className="py-3 px-4 text-right align-top">Est. Without Solar</th>
                <th className="py-3 px-4 text-right align-top">NYSEG Billed</th>
                <th className="py-3 px-4 text-right align-top">SunRun Lease</th>
                <th className="py-3 px-4 text-right align-top">Combined Spent</th>
                <th className="py-3 px-4 text-right align-top">Net Cash Savings</th>
                <th className="py-3 px-4 text-right align-top">Ending Bank</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${dividerBorder} text-xs sm:text-sm`}>
              {postRows.map((r) => (
                <tr
                  key={`${r.month_label}-${r.billing_end_date}`}
                  title={r.formulaTitle}
                  className={darkMode ? 'hover:bg-slate-800/35 transition' : 'hover:bg-[#faf8f4] transition'}
                >
                  <td className="py-3 px-4">
                    <div className="font-bold">
                      {r.month_label}{' '}
                      {r.days < 25 && (
                        <span className={`font-normal italic text-xs ${mutedText}`}>({r.days}d)</span>
                      )}
                    </div>
                    <div className={`text-[10.5px] font-mono ${mutedText}`}>
                      {r.billing_start_date} → {r.billing_end_date}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">
                    <div>{r.edcKwh.toFixed(0)} kWh</div>
                    <div className={`text-[10px] font-sans font-normal ${mutedText}`}>
                      {r.solarKwh.toFixed(0)} sol · {r.m01Kwh} imp · {r.m02Kwh} exp
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono">${r.withoutSolarCharges.toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono">${Number(r.charges || 0).toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono">${r.sunrunCharge.toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">${r.totalCombinedCharges.toFixed(2)}</td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-[#1f7a4c]">
                    {r.netSavingsWithSunrun >= 0 ? '+' : '−'}${Math.abs(r.netSavingsWithSunrun).toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold">
                    {r.remainingBankKwh !== null ? `${Number(r.remainingBankKwh).toLocaleString()} kWh` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr
                className={`border-t-2 font-mono font-bold text-xs sm:text-sm ${dividerBorder} ${
                  darkMode ? 'bg-slate-950 text-slate-100' : 'bg-[#efece4]/70 text-[#1a1917]'
                }`}
              >
                <td className="py-3.5 px-4 font-sans">{postTotals.count}-Period Total</td>
                <td className="py-3.5 px-4 text-right">
                  {postTotals.totalEdc.toLocaleString('en-US', { maximumFractionDigits: 0 })} kWh
                </td>
                <td className="py-3.5 px-4 text-right">${postTotals.totalWithoutSolar.toFixed(2)}</td>
                <td className="py-3.5 px-4 text-right">${postTotals.totalNyseg.toFixed(2)}</td>
                <td className="py-3.5 px-4 text-right">${postTotals.totalSunrun.toFixed(2)}</td>
                <td className="py-3.5 px-4 text-right">${postTotals.totalCombined.toFixed(2)}</td>
                <td className="py-3.5 px-4 text-right text-[#1f7a4c]">
                  {postTotals.totalNetSavingsWithSunrun >= 0 ? '+' : '−'}$
                  {Math.abs(postTotals.totalNetSavingsWithSunrun).toFixed(2)}
                </td>
                <td className="py-3.5 px-4 text-right text-[#e07a16]">
                  {postTotals.bankKwh.toLocaleString()} kWh
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className={`px-5 py-4 border-t ${dividerBorder} space-y-1.5 text-xs sm:text-[13px]`}>
          <div>
            <strong className="text-[#1f7a4c]">Immediate Net Cash Ahead:</strong> You spent{' '}
            <strong className="font-mono">${postTotals.totalCombined.toFixed(2)}</strong> combined (NYSEG + SunRun) vs.{' '}
            <strong className="font-mono">${postTotals.totalWithoutSolar.toFixed(2)}</strong> without solar ={' '}
            <strong className="font-mono text-[#1f7a4c]">
              {postTotals.totalNetSavingsWithSunrun >= 0 ? '+' : '−'}$
              {Math.abs(postTotals.totalNetSavingsWithSunrun).toFixed(2)} net cash saved
            </strong>{' '}
            already.
          </div>
          <div>
            <strong className="text-[#e07a16]">Plus Banked Credits Still Unused:</strong> You also hold{' '}
            <strong className="font-mono">{postTotals.bankKwh.toLocaleString()} kWh</strong> in your NYSEG credit bank (worth{' '}
            <strong className="font-mono">${postTotals.bankValue.toFixed(2)}</strong> @ ${NYSEG_BASE_RATE_PER_KWH.toFixed(2)}/kWh to keep Jan–Feb winter NYSEG bills at minimum charges), bringing total economic gain over these {postTotals.count} cycles to{' '}
            <strong className="font-mono text-[#1f7a4c]">+${postTotals.totalEconomicGain.toFixed(2)}</strong>.
          </div>
        </div>
      </div>

      {/* PRE-SOLAR MONTHLY EDC POP-OUT MODAL */}
      {showPreSolarPopout && (
        <div
          onClick={() => setShowPreSolarPopout(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${cardBg}`}
          >
            <div className={`px-5 py-4 border-b ${dividerBorder} flex items-start justify-between gap-3`}>
              <div>
                <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                  Pre-Solar Household Consumption Baseline
                </div>
                <h3 className="text-base sm:text-lg font-bold tracking-tight mt-0.5">
                  Monthly EDC Prior to SunRun Solar ({preSolarTotals.count} Cycles)
                </h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Before rooftop solar activation (Jul 2026), 100% of household consumption (EDC) came directly from NYSEG grid imports. Avg:{' '}
                  <strong className={darkMode ? 'text-slate-100' : 'text-[#1a1917]'}>
                    {preSolarTotals.avgEdc.toFixed(0)} kWh/mo
                  </strong>{' '}
                  vs.{' '}
                  <strong className="text-[#1f7a4c]">
                    {postTotals.count > 0 ? (postTotals.totalEdc / postTotals.count).toFixed(0) : '0'} kWh/mo
                  </strong>{' '}
                  post-solar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreSolarPopout(false)}
                aria-label="Close Pre-Solar EDC pop-out"
                className={`p-1.5 rounded-full border cursor-pointer shrink-0 ${pillBtnSecondary}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className={`sticky top-0 z-10 border-b ${dividerBorder} ${darkMode ? 'bg-slate-950 text-slate-200' : 'bg-[#efece4] text-[#1a1917]'} text-xs font-bold`}>
                  <tr>
                    <th className="py-2.5 px-4">Month</th>
                    <th className="py-2.5 px-4 text-right">Monthly EDC</th>
                    <th className="py-2.5 px-4 text-right">Daily Avg</th>
                    <th className="py-2.5 px-4 text-right">NYSEG Bill</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${dividerBorder} text-xs`}>
                  {preSolarRows.map((r) => {
                    const barPct = Math.max(6, Math.round((r.edcKwh / preSolarTotals.maxEdc) * 100));
                    return (
                      <tr
                        key={`${r.month_label}-${r.billing_end_date}`}
                        className={darkMode ? 'hover:bg-slate-800/35' : 'hover:bg-[#faf8f4]'}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold">{r.month_label}</div>
                          <div className={`text-[10.5px] font-mono ${mutedText}`}>
                            {r.billing_start_date} → {r.billing_end_date} ({r.days}d)
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">
                          <div className="font-bold">{r.edcKwh.toLocaleString()} kWh</div>
                          <div className="mt-1 ml-auto w-24 h-1.5 rounded-full bg-black/10 overflow-hidden">
                            <div
                              style={{ width: `${barPct}%` }}
                              className="h-full rounded-full bg-[#e07a16]"
                            />
                          </div>
                        </td>
                        <td className={`py-2.5 px-4 text-right font-mono ${mutedText}`}>
                          {r.edcPerDay.toFixed(1)} kWh/d
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold">
                          ${r.totalWithMisc.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className={`border-t-2 font-mono font-bold text-xs ${dividerBorder} ${darkMode ? 'bg-slate-950 text-slate-100' : 'bg-[#efece4]/70 text-[#1a1917]'}`}>
                    <td className="py-3 px-4 font-sans">
                      {preSolarTotals.count}-Cycle Total (Avg {preSolarTotals.avgEdc.toFixed(0)} kWh/mo)
                    </td>
                    <td className="py-3 px-4 text-right">
                      {preSolarTotals.totalEdc.toLocaleString()} kWh
                    </td>
                    <td className={`py-3 px-4 text-right ${mutedText}`}>—</td>
                    <td className="py-3 px-4 text-right">
                      ${preSolarTotals.totalCharges.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
