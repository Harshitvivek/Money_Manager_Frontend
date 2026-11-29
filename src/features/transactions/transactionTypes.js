import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, HandCoins, Landmark, Redo2, Undo2 } from 'lucide-react'

export const transactionTypes = {
  INCOME: { label: 'Income', tone: 'positive', icon: ArrowDownLeft },
  EXPENSE: { label: 'Expense', tone: 'negative', icon: ArrowUpRight },
  LEND: { label: 'Lent', tone: 'negative', icon: HandCoins },
  BORROW: { label: 'Borrowed', tone: 'positive', icon: Landmark },
  TRANSFER: { label: 'Transfer', tone: 'neutral', icon: ArrowLeftRight },
  REPAYMENT_RECEIVED: { label: 'Repayment received', tone: 'positive', icon: Undo2 },
  REPAYMENT_MADE: { label: 'Repayment made', tone: 'negative', icon: Redo2 },
}

export function transactionTypeInfo(type) {
  const value = String(type)
  return transactionTypes[value] || { label: (value.charAt(0) + value.slice(1).toLowerCase()).replaceAll('_', ' '), tone: 'neutral', icon: ArrowLeftRight }
}
