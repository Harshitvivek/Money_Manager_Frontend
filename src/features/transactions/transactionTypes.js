import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, HandCoins, Handshake, Landmark, Redo2, ReceiptText, Undo2 } from 'lucide-react'

export const transactionTypes = {
  INCOME: { label: 'Income', tone: 'positive', icon: ArrowDownLeft },
  EXPENSE: { label: 'Expense', tone: 'negative', icon: ArrowUpRight },
  LEND: { label: 'Lent', tone: 'negative', icon: HandCoins },
  BORROW: { label: 'Borrowed', tone: 'positive', icon: Landmark },
  TRANSFER: { label: 'Transfer', tone: 'neutral', icon: ArrowLeftRight },
  REPAYMENT_RECEIVED: { label: 'Repayment received', tone: 'positive', icon: Undo2 },
  REPAYMENT_MADE: { label: 'Repayment made', tone: 'negative', icon: Redo2 },
  ON_BEHALF: { label: 'Payment on behalf', tone: 'neutral', icon: ReceiptText },
  DEBT_PAYMENT: { label: 'Debt settlement', tone: 'neutral', icon: Handshake },
  GROUP_EXPENSE: { label: 'Group expense projection', tone: 'neutral', icon: ReceiptText },
  GROUP_SETTLEMENT: { label: 'Group settlement projection', tone: 'neutral', icon: Handshake },
}

export const isOrdinaryTransactionType = (type) => ['EXPENSE', 'INCOME', 'LEND', 'BORROW', 'TRANSFER'].includes(type)

export function groupTransactionSourceHref(row) {
  const source = row.groupSource
  if (!source) return null
  if (row.type === 'GROUP_EXPENSE' && source.kind === 'EXPENSE') return `/groups/${source.groupId}/expenses/${source.sourceId}`
  if (row.type === 'GROUP_SETTLEMENT' && source.kind === 'SETTLEMENT') return `/groups/${source.groupId}/settlements/${source.settlementId}`
  return null
}

/** Personal operations are labelled from their components so they are never presented as cash borrowing/lending. */
export function transactionRowInfo(row) {
  const info = transactionTypeInfo(row.type)
  if (row.type === 'ON_BEHALF' && row.components) {
    const paidByMe = row.components.some((component) => component.kind === 'MONEY')
    return { ...info, label: paidByMe ? 'I paid for others' : 'Paid for me' }
  }
  if (row.type === 'DEBT_PAYMENT' && row.components) {
    const money = row.components.find((component) => component.kind === 'MONEY')
    if (money) return { ...info, label: money.signedAmount.startsWith('-') ? 'Debt settled by me' : 'Debt settlement received' }
  }
  return info
}

export function transactionTypeInfo(type) {
  const value = String(type)
  return transactionTypes[value] || { label: (value.charAt(0) + value.slice(1).toLowerCase()).replaceAll('_', ' '), tone: 'neutral', icon: ArrowLeftRight }
}
