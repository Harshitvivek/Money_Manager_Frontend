import { z } from 'zod'
import { isCurrencyAmount } from '../utils/currency.js'

const money = z.string().refine(isCurrencyAmount)
const id = z.string().regex(/^\d+$/)
const count = id.transform(Number).pipe(z.number().int().nonnegative().safe())
const text = z.string()
const nullableText = text.nullable()
const date = z.iso.date()
const year = count.pipe(z.number().int().min(1).max(9999))
const month = count.pipe(z.number().int().min(1).max(12))

const account = z.object({
  id, name: text, accountGroup: text, accountType: nullableText, status: text, balance: money,
})

const debtRef = z.string().regex(/^(origin|loan):[1-9]\d{0,17}$/)

/** One documented accounting effect of a personal operation or debt payment (null fields are omitted by the API). */
export const financialComponentSchema = z.strictObject({
  kind: z.enum(['MONEY', 'EXPENSE', 'PERSON']),
  accountId: id.optional(), categoryId: id.optional(), signedAmount: money.optional(),
  amount: money.optional(), debtRef: debtRef.optional(),
}).refine((component) => component.kind === 'EXPENSE'
  ? component.categoryId != null && component.amount != null && component.accountId == null &&
    component.signedAmount == null && component.debtRef == null
  : component.accountId != null && component.signedAmount != null && component.categoryId == null &&
    component.amount == null && (component.kind === 'PERSON' || component.debtRef == null))

// A reversed operation has no current-revision effects, so the backend returns an empty list for it.
export const financialComponentsSchema = z.array(financialComponentSchema)

const composedTypes = new Set(['ON_BEHALF', 'DEBT_PAYMENT'])

/** New row types must carry their composition; legacy row types must not, so undocumented shapes are rejected. */
export function hasDocumentedComposition(row) {
  const present = [row.operationId, row.ownExpenseAmount, row.components].map((value) => value !== undefined)
  if (!composedTypes.has(row.type)) return present.every((value) => !value)
  return present.every(Boolean) && (row.components.length > 0 || row.status === 'REVERSED')
}

export const summarySchema = z.object({
  totalAvailableMoney: money,
  totalReceivable: money,
  totalPayable: money,
  netFinancialPosition: money,
  currentPeriodIncome: money,
  currentPeriodExpenses: money,
  year,
  month,
})

export const dashboardAccountsSchema = z.object({
  moneyAccounts: z.array(account),
  personAccounts: z.array(account),
})

export const recentTransactionsSchema = z.array(z.object({
  id, type: text, amount: money, transactionDate: date, status: text,
  accountName: nullableText, sourceAccountName: nullableText, destinationAccountName: nullableText,
  personName: nullableText, categoryName: nullableText, description: nullableText,
  operationId: id.optional(), ownExpenseAmount: money.optional(), components: financialComponentsSchema.optional(),
}).refine(hasDocumentedComposition))

export const monthlySummarySchema = z.object({ year, month, income: money, expenses: money })

// Additive Chunk 04 totals stay optional so a frontend deployed before the backend still renders loan totals.
const personalTotals = {
  directPersonalReceivable: money.optional(),
  directPersonalPayable: money.optional(),
  combinedReceivable: money.optional(),
  combinedPayable: money.optional(),
}

export const outstandingSummarySchema = z.object({
  totalMoneyLent: money,
  totalMoneyBorrowed: money,
  totalReceivedThroughRepayments: money,
  totalAmountRepaid: money,
  currentReceivable: money,
  currentPayable: money,
  ...personalTotals,
})

export const customAccountsSchema = z.object({
  items: z.array(z.object({ id, name: text, accountGroup: z.literal('CUSTOM'), status: text })),
  page: count,
  totalPages: count,
  totalElements: count,
})

export const accountSchema = z.object({
  id, name: text, accountGroup: z.enum(['MONEY', 'PERSON', 'CUSTOM']),
  accountType: z.enum(['CASH', 'BANK', 'WALLET', 'OTHER']).nullable(),
  openingBalance: money, description: nullableText, status: z.enum(['ACTIVE', 'ARCHIVED']),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
})

export const accountPageSchema = z.object({
  items: z.array(accountSchema), page: count, size: count, totalElements: count, totalPages: count,
})

export const accountBalanceSchema = z.object({
  accountId: id, accountGroup: z.enum(['MONEY', 'PERSON', 'CUSTOM']), balance: money,
})

export const accountStatementSchema = z.object({
  accountId: id, accountGroup: z.enum(['MONEY', 'PERSON', 'CUSTOM']), openingBalance: money,
  balance: money,
  transactions: z.array(z.object({
    entryId: id, transactionId: id, revision: count,
    entryKind: z.enum(['POST', 'CORRECTION_REVERSAL', 'CORRECTION_POST', 'REVERSAL']),
    signedAmount: money, createdAt: z.iso.datetime(),
  })),
})

export const outstandingLoansSchema = z.object({
  items: z.array(z.object({
    originalTransactionId: id,
    type: z.enum(['LEND', 'BORROW']),
    remainingAmount: money,
    personAccountName: text,
    transactionDate: date,
    dueDate: date.nullable(),
    status: z.enum(['ACTIVE', 'PARTIALLY_REPAID']),
    overdue: z.boolean(),
  })),
  page: count,
  totalPages: count,
  totalElements: count,
})

export const outstandingItemSchema = z.object({
  originalTransactionId: id, type: z.enum(['LEND', 'BORROW']),
  originalAmount: money, totalRepaid: money, remainingAmount: money,
  personAccountId: id, personAccountName: text, transactionDate: date, dueDate: date.nullable(),
  status: z.enum(['ACTIVE', 'PARTIALLY_REPAID', 'FULLY_REPAID']), overdue: z.boolean(),
})

export const outstandingPageSchema = z.object({
  items: z.array(outstandingItemSchema), page: count, size: count, totalElements: count, totalPages: count,
})

export const repaymentSchema = z.object({
  id, originalTransactionId: id, repaymentTransactionId: id,
  type: z.enum(['REPAYMENT_RECEIVED', 'REPAYMENT_MADE']), amount: money, accountId: id, personAccountId: id,
  transactionDate: date, description: nullableText, createdAt: z.iso.datetime(),
})

export const repaymentPageSchema = z.object({
  items: z.array(repaymentSchema), page: count, size: count, totalElements: count, totalPages: count,
})

export const reportMonthlySchema = z.object({
  year, month, totalIncome: money, totalExpenses: money, netIncome: money, transactionCount: count,
})

export const reportCategorySchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']), fromDate: date, toDate: date, totalAmount: money,
  categories: z.array(z.object({ categoryId: id, categoryName: text, totalAmount: money, transactionCount: count, percentage: money })),
})

export const reportStatementSchema = z.object({
  accountId: id, accountName: text, accountGroup: z.enum(['MONEY', 'PERSON', 'CUSTOM']),
  fromDate: date, toDate: date, openingBalance: money, closingBalance: money,
  transactions: z.object({
    items: z.array(z.object({
      entryId: id, transactionId: id, transactionType: text, transactionDate: date,
      createdAt: z.iso.datetime(), description: nullableText, signedMovement: money,
      debit: money, credit: money, personMovement: nullableText, runningBalance: money,
      entryKind: z.enum(['POST', 'CORRECTION_REVERSAL', 'CORRECTION_POST', 'REVERSAL']).optional(),
      revision: count.optional(),
    })),
    page: count, size: count, totalElements: count, totalPages: count,
  }),
})

export const reportLendingSchema = z.object({
  totalLent: money, totalBorrowed: money, totalReceivedThroughRepayments: money,
  totalRepaid: money, currentReceivable: money, currentPayable: money, outstanding: outstandingPageSchema,
  ...personalTotals,
})

export const capabilitiesSchema = z.object({
  financialContract: count, personalExpenseOperations: z.boolean(), personalDebtPayments: z.boolean(),
  personalOperationPreview: z.boolean().optional(),
  groupIdentity: z.boolean().optional(), groupFinancials: z.boolean().optional(), groupMembership: z.boolean().optional(),
  groupSharedExpenses: z.boolean().optional(), groupBusinessExpenses: z.boolean().optional(),
  groupSettlements: z.boolean().optional(),
  groupPersonalProjection: z.boolean().optional(),
  groupReports: z.boolean().optional(),
})

const debtDirection = z.enum(['RECEIVABLE', 'PAYABLE', 'SETTLED'])

export const operationPreviewSchema = z.strictObject({
  change: z.enum(['CREATE', 'CORRECTION', 'REVERSAL']), kind: z.enum(['OTHER_PAID_FOR_ME', 'I_PAID_FOR_OTHERS']),
  expectedRevision: count.nullable(), transactionDate: date, paidAmount: money, ownExpenseAmount: money,
  expenseCategoryId: id.nullable(), previousOwnExpenseAmount: money.nullable(),
  moneyEffects: z.array(z.strictObject({ accountId: id, change: money, balanceBefore: money, balanceAfter: money, sufficient: z.boolean() })),
  debtEffects: z.array(z.strictObject({
    debtRef: debtRef.nullable(), personAccountId: id, change: money, outstandingBefore: money, outstandingAfter: money,
    directionAfter: debtDirection,
  })),
  sufficientFunds: z.boolean(),
}).refine((preview) => (preview.change === 'CREATE') === (preview.expectedRevision === null && preview.previousOwnExpenseAmount === null))

export const personalOperationSchema = z.object({
  operationId: id, transactionId: id, kind: z.enum(['OTHER_PAID_FOR_ME', 'I_PAID_FOR_OTHERS']),
  revision: count, status: z.enum(['POSTED', 'REVERSED']), transactionDate: date,
  paidAmount: money, ownExpenseAmount: money, description: nullableText,
  components: financialComponentsSchema,
  debts: z.array(z.object({
    debtRef, personAccountId: id, originDirection: debtDirection, direction: debtDirection,
    signedOutstanding: money, revision: count,
  })),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
}).refine((operation) => operation.components.length > 0 || operation.status === 'REVERSED')

export const operationRevisionsSchema = z.array(z.object({
  revision: count, changeKind: z.enum(['CREATE', 'CORRECTION', 'REVERSAL']), reason: nullableText,
  before: z.unknown(), after: z.unknown(), createdAt: z.iso.datetime(),
}))

export const personalDebtSchema = z.object({
  debtRef, originKind: z.enum(['DIRECT', 'GROUP', 'LEGACY_LOAN']), operationId: id.nullable(), transactionId: id,
  personAccountId: id, personAccountName: text, groupId: id.nullable(), groupPositionId: id.nullable(),
  revision: count.nullable(), sourceRevision: count.nullable(), direction: debtDirection, amount: money,
  signedOutstanding: money, transactionDate: date,
})

export const personalDebtPageSchema = z.object({
  items: z.array(personalDebtSchema), page: count, size: count, totalElements: count, totalPages: count,
})

const debtEventSchema = z.object({
  eventKind: z.enum(['ORIGIN', 'CORRECTION_ADJUSTMENT', 'REVERSAL_ADJUSTMENT', 'PAYMENT']),
  signedAmount: money, positionRevision: count, operationRevision: count, transactionId: id.nullable(),
  paymentId: id.nullable(), effectiveDate: date, createdAt: z.iso.datetime(),
})
export const personalDebtDetailSchema = z.object({
  debt: personalDebtSchema, history: z.array(debtEventSchema),
})
export const personalDebtHistoryPageSchema = z.object({
  items: z.array(debtEventSchema), page: count, size: count, totalElements: count, totalPages: count,
})

export const debtPaymentSchema = z.object({
  paymentId: id, debtRef, transactionId: id, direction: z.enum(['RECEIVED', 'MADE']), amount: money,
  moneyAccountId: id, personAccountId: id, transactionDate: date, description: nullableText,
  positionRevision: count, debt: personalDebtSchema, createdAt: z.iso.datetime(),
})
