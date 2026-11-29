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
}))

export const monthlySummarySchema = z.object({ year, month, income: money, expenses: money })

export const outstandingSummarySchema = z.object({
  totalMoneyLent: money,
  totalMoneyBorrowed: money,
  totalReceivedThroughRepayments: money,
  totalAmountRepaid: money,
  currentReceivable: money,
  currentPayable: money,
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
    })),
    page: count, size: count, totalElements: count, totalPages: count,
  }),
})

export const reportLendingSchema = z.object({
  totalLent: money, totalBorrowed: money, totalReceivedThroughRepayments: money,
  totalRepaid: money, currentReceivable: money, currentPayable: money, outstanding: outstandingPageSchema,
})
