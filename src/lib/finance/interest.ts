import {
  addMonthsClamped,
  compareDates,
  daysInMonth,
  diffDays,
  parseISODate,
} from '@/lib/date';
import { divideRoundHalfUp } from '@/lib/finance/money';
import type { InterestTerms } from '@/types/finance';

export interface PrincipalReductionEvent {
  date: string; // YYYY-MM-DD
  amountPaise: number;
}

export interface InterestBreakdownSegment {
  periodStart: string;
  periodEnd: string;
  days: number;
  principalBasePaise: number;
  accruedPaise: number;
  methodNote: string;
}

export interface InterestCalculationResult {
  asOfDate: string;
  originalPrincipalPaise: number;
  remainingPrincipalPaise: number;
  totalAccruedPaise: number;
  totalWaivedPaise: number;
  totalCorrectionPaise: number;
  netAccruedPaise: number;
  paidInterestPaise: number;
  unpaidInterestPaise: number;
  breakdown: InterestBreakdownSegment[];
}

export interface CalculateInterestInput {
  originalPrincipalPaise: number;
  terms: Pick<
    InterestTerms,
    | 'frequency'
    | 'calculation_method'
    | 'rate_bps'
    | 'fixed_interest_paise'
    | 'monthly_billing_rule'
    | 'annual_day_count'
    | 'interest_start_date'
    | 'stop_interest_on_zero_principal'
  >;
  principalReductions: PrincipalReductionEvent[];
  paidInterestPaise?: number;
  waivedInterestPaise?: number;
  correctionInterestPaise?: number;
  asOfDate: string;
}

/**
 * Computes interest for a single segment [segStart, segEnd] given an active principal base.
 */
function calculateSegmentInterest(
  principalBasePaise: number,
  segStart: string,
  segEnd: string,
  terms: CalculateInterestInput['terms'],
  anchorDay: number
): { accruedPaise: number; days: number; methodNote: string } {
  const days = diffDays(segStart, segEnd);
  if (days <= 0 || principalBasePaise <= 0 || terms.frequency === 'interest_free') {
    return { accruedPaise: 0, days: Math.max(0, days), methodNote: 'Zero accrual' };
  }

  const principal = BigInt(principalBasePaise);
  const rateBps = BigInt(terms.rate_bps);
  const isFixedPerPeriod = terms.calculation_method === 'fixed_amount';

  if (terms.frequency === 'daily') {
    if (isFixedPerPeriod) {
      const accruedPaise = terms.fixed_interest_paise * days;
      return {
        accruedPaise,
        days,
        methodNote: `${days} day(s) @ ₹${(terms.fixed_interest_paise / 100).toFixed(2)}/day`,
      };
    }
    const accruedPaise = divideRoundHalfUp(principal * rateBps * BigInt(days), 10000n);
    return {
      accruedPaise,
      days,
      methodNote: `${days} day(s) @ ${(terms.rate_bps / 100).toFixed(2)}%/day`,
    };
  }

  if (terms.frequency === 'annual') {
    const dayCount = BigInt(terms.annual_day_count || 365);
    const accruedPaise = divideRoundHalfUp(
      principal * rateBps * BigInt(days),
      10000n * dayCount
    );
    return {
      accruedPaise,
      days,
      methodNote: `${days}/${terms.annual_day_count} yr @ ${(terms.rate_bps / 100).toFixed(2)}% p.a.`,
    };
  }

  if (terms.frequency === 'monthly') {
    const rule = terms.monthly_billing_rule;

    if (rule === 'calendar_month') {
      // Walk month by month across calendar boundaries
      let totalNumerator = 0n;
      const scale = 1000000n;
      let cursor = segStart;

      while (compareDates(cursor, segEnd) < 0) {
        const { year, month } = parseISODate(cursor);
        const dim = daysInMonth(year, month);
        const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(dim).padStart(2, '0')}`;
        // Next month 1st
        const nextMonthFirst = addMonthsClamped(`${year}-${String(month).padStart(2, '0')}-01`, 1, 1);
        const sliceEnd = compareDates(segEnd, nextMonthFirst) <= 0 ? segEnd : nextMonthFirst;
        const sliceDays = diffDays(cursor, sliceEnd);
        if (sliceDays > 0) {
          totalNumerator += (BigInt(sliceDays) * scale) / BigInt(dim);
        }
        if (compareDates(sliceEnd, segEnd) >= 0) break;
        cursor = sliceEnd;
        // Safety against infinite loop
        if (cursor === monthEnd && sliceDays === 0) break;
      }

      const accruedPaise = isFixedPerPeriod
        ? divideRoundHalfUp(BigInt(terms.fixed_interest_paise) * totalNumerator, scale)
        : divideRoundHalfUp(principal * rateBps * totalNumerator, 10000n * scale);
      return {
        accruedPaise,
        days,
        methodNote: isFixedPerPeriod
          ? `Calendar-month prorated (${days}d) @ ₹${(terms.fixed_interest_paise / 100).toFixed(2)}/mo`
          : `Calendar-month prorated (${days}d) @ ${(terms.rate_bps / 100).toFixed(2)}%/mo`,
      };
    }

    // Anniversary, prorated, or full_month
    let fullMonths = 0;
    let cursor = segStart;
    while (true) {
      const nextAnniv = addMonthsClamped(cursor, 1, anchorDay);
      if (compareDates(nextAnniv, segEnd) <= 0) {
        fullMonths += 1;
        cursor = nextAnniv;
      } else {
        break;
      }
    }

    const remDays = diffDays(cursor, segEnd);
    const { year, month } = parseISODate(cursor);
    const dim = daysInMonth(year, month);

    if (rule === 'full_month') {
      const billedMonths = remDays > 0 ? fullMonths + 1 : fullMonths;
      const accruedPaise = isFixedPerPeriod
        ? terms.fixed_interest_paise * billedMonths
        : divideRoundHalfUp(principal * rateBps * BigInt(billedMonths), 10000n);
      return {
        accruedPaise,
        days,
        methodNote: isFixedPerPeriod
          ? `${billedMonths} full month(s) @ ₹${(terms.fixed_interest_paise / 100).toFixed(2)}/mo`
          : `${billedMonths} full month(s) @ ${(terms.rate_bps / 100).toFixed(2)}%/mo`,
      };
    }

    // 'anniversary' or 'prorated': fullMonths + remDays / dim
    const monthInterest = isFixedPerPeriod
      ? divideRoundHalfUp(
          BigInt(terms.fixed_interest_paise) * (BigInt(fullMonths) * BigInt(dim) + BigInt(remDays)),
          BigInt(dim)
        )
      : divideRoundHalfUp(
          principal * rateBps * (BigInt(fullMonths) * BigInt(dim) + BigInt(remDays)),
          10000n * BigInt(dim)
        );
    return {
      accruedPaise: monthInterest,
      days,
      methodNote: isFixedPerPeriod
        ? `${fullMonths}m + ${remDays}/${dim}d @ ₹${(terms.fixed_interest_paise / 100).toFixed(2)}/mo`
        : `${fullMonths}m + ${remDays}/${dim}d @ ${(terms.rate_bps / 100).toFixed(2)}%/mo`,
    };
  }

  return { accruedPaise: 0, days, methodNote: 'Unsupported frequency' };
}

/**
 * Centralized, deterministic, integer-paise interest calculation engine.
 * - Supports daily, monthly (calendar, anniversary, prorated, full_month), annual, fixed, interest-free.
 * - Supports reducing_balance and original_principal.
 * - Preserves previously accrued interest when principal reduces.
 * - Stops future interest when remaining principal reaches zero (unless configured otherwise).
 * - Never auto-compounds or auto-capitalizes unpaid interest.
 */
export function calculateLoanInterest(input: CalculateInterestInput): InterestCalculationResult {
  const {
    originalPrincipalPaise,
    terms,
    principalReductions,
    paidInterestPaise = 0,
    waivedInterestPaise = 0,
    correctionInterestPaise = 0,
    asOfDate,
  } = input;

  // Group principal reductions by date up to asOfDate
  const reductionsByDate = new Map<string, number>();
  let totalReduced = 0;

  for (const ev of principalReductions) {
    const evDate = ev.date.slice(0, 10);
    if (compareDates(evDate, asOfDate) <= 0 && ev.amountPaise > 0) {
      reductionsByDate.set(evDate, (reductionsByDate.get(evDate) ?? 0) + ev.amountPaise);
      totalReduced += ev.amountPaise;
    }
  }

  const remainingPrincipalPaise = Math.max(0, originalPrincipalPaise - totalReduced);

  // Fixed interest or interest-free shortcut
  if (terms.frequency === 'interest_free') {
    return {
      asOfDate,
      originalPrincipalPaise,
      remainingPrincipalPaise,
      totalAccruedPaise: 0,
      totalWaivedPaise: waivedInterestPaise,
      totalCorrectionPaise: correctionInterestPaise,
      netAccruedPaise: Math.max(0, correctionInterestPaise - waivedInterestPaise),
      paidInterestPaise,
      unpaidInterestPaise: Math.max(0, correctionInterestPaise - waivedInterestPaise - paidInterestPaise),
      breakdown: [],
    };
  }

  if (terms.frequency === 'fixed') {
    const accrued = compareDates(asOfDate, terms.interest_start_date) >= 0 ? terms.fixed_interest_paise : 0;
    const netAccrued = Math.max(0, accrued + correctionInterestPaise - waivedInterestPaise);
    return {
      asOfDate,
      originalPrincipalPaise,
      remainingPrincipalPaise,
      totalAccruedPaise: accrued,
      totalWaivedPaise: waivedInterestPaise,
      totalCorrectionPaise: correctionInterestPaise,
      netAccruedPaise: netAccrued,
      paidInterestPaise,
      unpaidInterestPaise: Math.max(0, netAccrued - paidInterestPaise),
      breakdown: accrued > 0 ? [
        {
          periodStart: terms.interest_start_date,
          periodEnd: asOfDate,
          days: Math.max(0, diffDays(terms.interest_start_date, asOfDate)),
          principalBasePaise: originalPrincipalPaise,
          accruedPaise: accrued,
          methodNote: 'Agreed fixed interest amount',
        },
      ] : [],
    };
  }

  if (compareDates(asOfDate, terms.interest_start_date) <= 0) {
    const netAccrued = Math.max(0, correctionInterestPaise - waivedInterestPaise);
    return {
      asOfDate,
      originalPrincipalPaise,
      remainingPrincipalPaise,
      totalAccruedPaise: 0,
      totalWaivedPaise: waivedInterestPaise,
      totalCorrectionPaise: correctionInterestPaise,
      netAccruedPaise: netAccrued,
      paidInterestPaise,
      unpaidInterestPaise: Math.max(0, netAccrued - paidInterestPaise),
      breakdown: [],
    };
  }

  // Sort event dates strictly after interest_start_date and <= asOfDate
  const sortedDates = Array.from(reductionsByDate.keys()).sort(compareDates);
  let activePrincipal = originalPrincipalPaise;

  // Apply any reductions that occurred on or before interest_start_date
  for (const d of sortedDates) {
    if (compareDates(d, terms.interest_start_date) <= 0) {
      activePrincipal = Math.max(0, activePrincipal - (reductionsByDate.get(d) ?? 0));
    }
  }

  const breakdown: InterestBreakdownSegment[] = [];
  let cursor = terms.interest_start_date;
  const anchorDay = parseISODate(terms.interest_start_date).day;
  let totalAccruedPaise = 0;

  for (const evDate of sortedDates) {
    if (compareDates(evDate, terms.interest_start_date) <= 0) continue;
    if (compareDates(evDate, asOfDate) > 0) break;

    if (activePrincipal > 0 || !terms.stop_interest_on_zero_principal) {
      const principalBase =
        terms.calculation_method === 'original_principal'
          ? activePrincipal > 0
            ? originalPrincipalPaise
            : 0
          : activePrincipal;

      const seg = calculateSegmentInterest(principalBase, cursor, evDate, terms, anchorDay);
      if (seg.days > 0) {
        breakdown.push({
          periodStart: cursor,
          periodEnd: evDate,
          days: seg.days,
          principalBasePaise: principalBase,
          accruedPaise: seg.accruedPaise,
          methodNote: seg.methodNote,
        });
        totalAccruedPaise += seg.accruedPaise;
      }
    }

    activePrincipal = Math.max(0, activePrincipal - (reductionsByDate.get(evDate) ?? 0));
    cursor = evDate;
  }

  // Final segment from last reduction date (or start date) to asOfDate
  if (compareDates(cursor, asOfDate) < 0) {
    if (activePrincipal > 0 || !terms.stop_interest_on_zero_principal) {
      const principalBase =
        terms.calculation_method === 'original_principal'
          ? activePrincipal > 0
            ? originalPrincipalPaise
            : 0
          : activePrincipal;

      const seg = calculateSegmentInterest(principalBase, cursor, asOfDate, terms, anchorDay);
      if (seg.days > 0) {
        breakdown.push({
          periodStart: cursor,
          periodEnd: asOfDate,
          days: seg.days,
          principalBasePaise: principalBase,
          accruedPaise: seg.accruedPaise,
          methodNote: seg.methodNote,
        });
        totalAccruedPaise += seg.accruedPaise;
      }
    }
  }

  const netAccruedPaise = Math.max(0, totalAccruedPaise + correctionInterestPaise - waivedInterestPaise);
  const unpaidInterestPaise = Math.max(0, netAccruedPaise - paidInterestPaise);

  return {
    asOfDate,
    originalPrincipalPaise,
    remainingPrincipalPaise,
    totalAccruedPaise,
    totalWaivedPaise: waivedInterestPaise,
    totalCorrectionPaise: correctionInterestPaise,
    netAccruedPaise,
    paidInterestPaise,
    unpaidInterestPaise,
    breakdown,
  };
}
