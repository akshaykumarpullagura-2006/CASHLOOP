import type { TransactionCategory } from '@/types/finance';

export interface LedgerPostingLine {
  accountCode: '1000' | '1200' | '1210' | '2000' | '2010' | '3000' | '4000' | '5000' | '5100' | '5200';
  debitPaise: number;
  creditPaise: number;
  description: string;
}

/**
 * Generates balanced double-entry ledger lines for any CashLoop transaction.
 * Asserts SUM(debits) === SUM(credits) before returning.
 */
export function buildDoubleEntryLines(params: {
  category: TransactionCategory;
  totalAmountPaise: number;
  principalPaise: number;
  interestPaise: number;
  notes?: string | null;
}): LedgerPostingLine[] {
  const { category, totalAmountPaise, principalPaise, interestPaise, notes } = params;
  const desc = notes || category.replace(/_/g, ' ');
  const lines: LedgerPostingLine[] = [];

  switch (category) {
    case 'money_borrowed':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Borrowed cash: ${desc}` });
      lines.push({ accountCode: '2000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Loan payable: ${desc}` });
      break;

    case 'money_lent':
      lines.push({ accountCode: '1200', debitPaise: totalAmountPaise, creditPaise: 0, description: `Loan receivable: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Lent cash: ${desc}` });
      break;

    case 'borrowed_principal_repaid':
      lines.push({ accountCode: '2000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Principal repaid: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Cash paid: ${desc}` });
      break;

    case 'lent_principal_collected':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Principal collected: ${desc}` });
      lines.push({ accountCode: '1200', debitPaise: 0, creditPaise: totalAmountPaise, description: `Receivable reduced: ${desc}` });
      break;

    case 'interest_paid':
      lines.push({ accountCode: '5000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Interest expense: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Cash paid: ${desc}` });
      break;

    case 'interest_received':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Interest received: ${desc}` });
      lines.push({ accountCode: '4000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Interest income: ${desc}` });
      break;

    case 'combined_repayment':
      if (principalPaise > 0) {
        lines.push({ accountCode: '2000', debitPaise: principalPaise, creditPaise: 0, description: `Principal repaid: ${desc}` });
      }
      if (interestPaise > 0) {
        lines.push({ accountCode: '5000', debitPaise: interestPaise, creditPaise: 0, description: `Interest expense: ${desc}` });
      }
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Combined repayment: ${desc}` });
      break;

    case 'combined_collection':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Combined collection: ${desc}` });
      if (principalPaise > 0) {
        lines.push({ accountCode: '1200', debitPaise: 0, creditPaise: principalPaise, description: `Principal collected: ${desc}` });
      }
      if (interestPaise > 0) {
        lines.push({ accountCode: '4000', debitPaise: 0, creditPaise: interestPaise, description: `Interest income: ${desc}` });
      }
      break;

    case 'personal_capital_contribution':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Capital added: ${desc}` });
      lines.push({ accountCode: '3000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Owner capital: ${desc}` });
      break;

    case 'personal_withdrawal':
      lines.push({ accountCode: '3000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Owner withdrawal: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Cash withdrawn: ${desc}` });
      break;

    case 'account_transfer':
      lines.push({ accountCode: '1000', debitPaise: totalAmountPaise, creditPaise: 0, description: `Transfer in: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Transfer out: ${desc}` });
      break;

    case 'lending_expense':
      lines.push({ accountCode: '5100', debitPaise: totalAmountPaise, creditPaise: 0, description: `Lending expense: ${desc}` });
      lines.push({ accountCode: '1000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Cash paid: ${desc}` });
      break;

    case 'principal_loss':
      lines.push({ accountCode: '5200', debitPaise: totalAmountPaise, creditPaise: 0, description: `Principal loss: ${desc}` });
      lines.push({ accountCode: '1200', debitPaise: 0, creditPaise: totalAmountPaise, description: `Receivable written off: ${desc}` });
      break;

    case 'interest_waiver':
    case 'financial_adjustment':
    case 'transaction_reversal':
      lines.push({ accountCode: '5100', debitPaise: totalAmountPaise, creditPaise: 0, description: `Adjustment/Reversal: ${desc}` });
      lines.push({ accountCode: '3000', debitPaise: 0, creditPaise: totalAmountPaise, description: `Adjustment offset: ${desc}` });
      break;
  }

  const totalDebits = lines.reduce((s, l) => s + l.debitPaise, 0);
  const totalCredits = lines.reduce((s, l) => s + l.creditPaise, 0);
  if (totalDebits !== totalCredits || totalDebits !== totalAmountPaise) {
    throw new Error(`Unbalanced ledger entry for ${category}: debits=${totalDebits}, credits=${totalCredits}`);
  }

  return lines;
}
