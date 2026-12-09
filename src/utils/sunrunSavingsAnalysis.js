// Shared financial & energy savings analysis across NYSEG statements, SunRun production, and contract terms.
// Year 1 fixed monthly SunRun lease payment (with 5% ACH discount) from SunRun Solar Contract.pdf.
export const SUNRUN_MONTHLY_LEASE_USD = 153.19;
export const NYSEG_BASE_RATE_PER_KWH = 0.24;
export const NYSEG_HIST_DAILY_BASE_FEE = 0.8546;

/**
 * Joins NYSEG billing analysis rows, authoritative PDF bills, and daily solar telemetry
 * into enriched per-period metrics, year-over-year pairs, and cumulative post-solar totals.
 */
export function buildBillingPeriodAnalysis(moreBillsData, solarRows = []) {
  const historicalRows = moreBillsData?.historical_usage_analysis || [];
  const bills = moreBillsData?.bills || [];
  const authBills = bills.filter((b) => b.is_authoritative);

  const enrichedRows = historicalRows.map((row) => {
    const actualCharges = Number(row.charges || 0);
    const matchedBill = authBills.find(
      (b) => b.billing_start_date === row.billing_start_date && b.billing_end_date === row.billing_end_date
    );
    const miscCharges = Number(matchedBill?.miscellaneous_charges ?? 0);
    const deliveryCharges = Number(matchedBill?.delivery_charges ?? 0);
    const supplyCharges = Number(matchedBill?.supply_charges ?? 0);
    const taxCharges = Number(matchedBill?.taxes ?? 0);
    const days =
      Number(matchedBill?.days_in_period) ||
      Math.max(
        1,
        Math.round(
          (new Date(`${row.billing_end_date}T12:00:00Z`) - new Date(`${row.billing_start_date}T12:00:00Z`)) / 86400000
        ) + 1
      );

    if (!row.imported) {
      const m01 = Number(matchedBill?.imported_kwh ?? row.usage_kwh ?? 0);
      const totalWithMisc = Number((actualCharges + miscCharges).toFixed(2));
      return {
        ...row,
        days,
        solarKwh: 0,
        m01Kwh: m01,
        m02Kwh: 0,
        solarOnSiteKwh: 0,
        edcKwh: m01,
        edcPerDay: m01 / days,
        deliveryCharges,
        supplyCharges,
        taxCharges,
        miscCharges,
        totalWithMisc,
        sunrunCharge: 0,
        totalCombinedCharges: totalWithMisc,
        totalCombinedWithMisc: totalWithMisc,
        withoutSolarCharges: totalWithMisc,
        nysegSavings: 0,
        netSavingsWithSunrun: 0,
        priorBankKwh: null,
        remainingBankKwh: null,
        bankDeltaKwh: 0,
        formulaTitle: `Pre-solar NYSEG actual charges: $${actualCharges.toFixed(2)}${
          miscCharges > 0 ? ` + $${miscCharges.toFixed(2)} misc = $${totalWithMisc.toFixed(2)}` : ''
        }`,
      };
    }

    const periodDaily = solarRows.filter(
      (d) => d.date >= row.billing_start_date && d.date <= row.billing_end_date
    );
    const solarKwh = periodDaily.reduce((acc, d) => acc + Number(d.solar_kwh || 0), 0);
    const m01 = Number(matchedBill?.imported_kwh ?? row.usage_kwh ?? 0);
    const m02 = Number(matchedBill?.exported_kwh ?? 0);
    const solarOnSiteKwh = Math.max(0, solarKwh - m02);
    const edcKwh = Math.max(0, solarKwh + m01 - m02);
    const withoutSolarCharges = Number((edcKwh * NYSEG_BASE_RATE_PER_KWH + days * NYSEG_HIST_DAILY_BASE_FEE).toFixed(2));
    const nysegSavings = Number(Math.max(0, withoutSolarCharges - actualCharges).toFixed(2));
    const sunrunCharge = SUNRUN_MONTHLY_LEASE_USD;
    const totalCombinedCharges = Number((actualCharges + sunrunCharge).toFixed(2));
    const totalWithMisc = Number((actualCharges + miscCharges).toFixed(2));
    const totalCombinedWithMisc = Number((totalWithMisc + sunrunCharge).toFixed(2));
    const netSavingsWithSunrun = Number((withoutSolarCharges - totalCombinedCharges).toFixed(2));
    const priorBankKwh = matchedBill?.prior_excess_generation_kwh ?? null;
    const remainingBankKwh = matchedBill?.remaining_excess_generation_kwh ?? null;
    const bankDeltaKwh =
      priorBankKwh !== null && remainingBankKwh !== null ? Number(remainingBankKwh) - Number(priorBankKwh) : 0;

    return {
      ...row,
      days,
      solarKwh,
      m01Kwh: m01,
      m02Kwh: m02,
      solarOnSiteKwh,
      edcKwh,
      edcPerDay: edcKwh / days,
      deliveryCharges,
      supplyCharges,
      taxCharges,
      miscCharges,
      totalWithMisc,
      sunrunCharge,
      totalCombinedCharges,
      totalCombinedWithMisc,
      withoutSolarCharges,
      nysegSavings,
      netSavingsWithSunrun,
      priorBankKwh,
      remainingBankKwh,
      bankDeltaKwh,
      formulaTitle: `Total Home Used (EDC): ${edcKwh.toFixed(1)} kWh (${solarKwh.toFixed(1)} solar + ${m01} M01 − ${m02} M02) × $${NYSEG_BASE_RATE_PER_KWH.toFixed(2)} + ${days}d × $${NYSEG_HIST_DAILY_BASE_FEE.toFixed(4)}/d = $${withoutSolarCharges.toFixed(2)} vs. $${actualCharges.toFixed(2)} NYSEG (+ $${miscCharges.toFixed(2)} misc) + $${sunrunCharge.toFixed(2)} SunRun`,
    };
  });

  const postRows = enrichedRows.filter((r) => r.imported);
  const byMonthLabel = new Map(enrichedRows.map((r) => [r.month_label, r]));

  const yoyComparisons = postRows.map((postRow) => {
    const parts = String(postRow.month_label || '').split(' ');
    const yr = Number(parts[1]);
    const prevLabel = Number.isFinite(yr) ? `${parts[0]} ${yr - 1}` : '';
    const preRow = prevLabel ? byMonthLabel.get(prevLabel) || null : null;
    return {
      key: postRow.month_label,
      postRow,
      preRow,
    };
  });

  const totalEdc = postRows.reduce((a, r) => a + r.edcKwh, 0);
  const totalSolar = postRows.reduce((a, r) => a + r.solarKwh, 0);
  const totalM01 = postRows.reduce((a, r) => a + r.m01Kwh, 0);
  const totalM02 = postRows.reduce((a, r) => a + r.m02Kwh, 0);
  const totalWithoutSolar = postRows.reduce((a, r) => a + r.withoutSolarCharges, 0);
  const totalNyseg = postRows.reduce((a, r) => a + Number(r.charges || 0), 0);
  const totalSunrun = postRows.reduce((a, r) => a + r.sunrunCharge, 0);
  const totalCombined = totalNyseg + totalSunrun;
  const bankKwh = Number(moreBillsData?.current_credit_bank_kwh ?? 0);
  const bankValue = bankKwh * NYSEG_BASE_RATE_PER_KWH;

  return {
    rows: enrichedRows,
    postRows,
    yoyComparisons,
    postTotals: {
      count: postRows.length,
      totalEdc,
      totalSolar,
      totalM01,
      totalM02,
      totalWithoutSolar,
      totalNyseg,
      totalSunrun,
      totalCombined,
      totalNysegSaved: Math.max(0, totalWithoutSolar - totalNyseg),
      totalNetSavingsWithSunrun: totalWithoutSolar - totalCombined,
      bankKwh,
      bankValue,
      totalEconomicGain: totalWithoutSolar - totalCombined + bankValue,
    },
  };
}
