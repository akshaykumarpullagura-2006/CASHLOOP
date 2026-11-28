import type { PaymentAllocationMode } from '@/types/finance';

export interface AllocationInput {
  totalPaymentPaise: number;
  remainingPrincipalPaise: number;
  unpaidInterestPaise: number;
  mode: PaymentAllocationMode;
  manualPrincipalPaise?: number;
  manualInterestPaise?: number;
}

export interface AllocationResult {
  principalPaise: number;
  interestPaise: number;
  totalPaise: number;
  remainingPrincipalAfterPaise: number;
  remainingInterestAfterPaise: number;
  isFullySettled: boolean;
}

/**
 * Allocates a payment into principal and interest components and validates all invariants.
 * - Total payment must be > 0.
 * - Principal component must never exceed remaining principal.
 * - Total payment must equal principal + interest.
 */
export function allocatePayment(input: AllocationInput): AllocationResult {
  const {
    totalPaymentPaise,
    remainingPrincipalPaise,
    unpaidInterestPaise,
    mode,
    manualPrincipalPaise,
    manualInterestPaise,
  } = input;

  if (!Number.isInteger(totalPaymentPaise) || totalPaymentPaise <= 0) {
    throw new Error('Payment amount must be a positive integer in paise.');
  }

  let principalPaise = 0;
  let interestPaise = 0;

  if (mode === 'manual') {
    principalPaise = manualPrincipalPaise ?? 0;
    interestPaise = manualInterestPaise ?? 0;
    if (principalPaise < 0 || interestPaise < 0) {
      throw new Error('Principal and interest components cannot be negative.');
    }
    if (principalPaise + interestPaise !== totalPaymentPaise) {
      throw new Error(
        `Total payment (${totalPaymentPaise}) must equal principal (${principalPaise}) + interest (${interestPaise}).`
      );
    }
  } else if (mode === 'interest_first') {
    interestPaise = Math.min(totalPaymentPaise, Math.max(0, unpaidInterestPaise));
    principalPaise = totalPaymentPaise - interestPaise;
  } else if (mode === 'principal_first') {
    principalPaise = Math.min(totalPaymentPaise, Math.max(0, remainingPrincipalPaise));
    interestPaise = totalPaymentPaise - principalPaise;
  }

  if (principalPaise > remainingPrincipalPaise) {
    throw new Error(
      `Principal component (${principalPaise} paise) cannot exceed remaining principal (${remainingPrincipalPaise} paise).`
    );
  }

  if (totalPaymentPaise > remainingPrincipalPaise + Math.max(0, unpaidInterestPaise)) {
    throw new Error(
      `Total payment (${totalPaymentPaise} paise) exceeds total outstanding principal + interest (${remainingPrincipalPaise + Math.max(0, unpaidInterestPaise)} paise).`
    );
  }

  const remainingPrincipalAfterPaise = remainingPrincipalPaise - principalPaise;
  const remainingInterestAfterPaise = Math.max(0, unpaidInterestPaise - interestPaise);
  const isFullySettled = remainingPrincipalAfterPaise === 0 && remainingInterestAfterPaise === 0;

  return {
    principalPaise,
    interestPaise,
    totalPaise: totalPaymentPaise,
    remainingPrincipalAfterPaise,
    remainingInterestAfterPaise,
    isFullySettled,
  };
}
