/**
 * Integer-paise monetary utilities for CashLoop.
 * 1 INR = 100 paise. Never use floating-point arithmetic for ledger or interest math.
 */

export function rupeesToPaise(rupees: number | string): number {
  const str = typeof rupees === 'number' ? rupees.toFixed(2) : String(rupees).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`Invalid rupee amount: "${rupees}"`);
  }
  const negative = str.startsWith('-');
  const abs = negative ? str.slice(1) : str;
  const [wholePart, fracPart = ''] = abs.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Amount exceeds safe integer paise range: "${rupees}"`);
  }
  return negative ? -paise : paise;
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/**
 * Formats integer paise in Indian Numbering System (en-IN) with ₹ symbol.
 */
export function formatINR(paise: number, options?: { showDecimals?: boolean; showSign?: boolean }): string {
  const showDecimals = options?.showDecimals ?? (paise % 100 !== 0);
  const showSign = options?.showSign ?? false;
  const isNegative = paise < 0;
  const absRupees = Math.abs(paise) / 100;

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absRupees);

  const prefix = isNegative ? '-₹' : showSign && paise > 0 ? '+₹' : '₹';
  return `${prefix}${formatted}`;
}

/**
 * Converts a percentage rate (e.g., 2.5 for 2.5%) to basis points (250).
 */
export function percentToBps(percent: number): number {
  const bps = Math.round(percent * 100);
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new Error(`Invalid percentage rate: ${percent}`);
  }
  return bps;
}

export function bpsToPercent(bps: number): number {
  return bps / 100;
}

export function formatRate(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(2)}%`;
}

/**
 * Half-up integer division for positive/non-negative BigInt numerators and denominators.
 */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) {
    throw new Error('Denominator must be positive');
  }
  if (numerator === 0n) return 0;
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const quotient = (absNum + denominator / 2n) / denominator;
  const result = Number(negative ? -quotient : quotient);
  if (!Number.isSafeInteger(result)) {
    throw new Error('Result exceeds safe integer range');
  }
  return result;
}
