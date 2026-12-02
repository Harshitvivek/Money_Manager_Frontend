import { z } from 'zod'
import { apiClient } from './client.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { isCurrencyAmount } from '../utils/currency.js'
import { positiveLongId, positiveLongIdSchema } from '../utils/longId.js'

const money = z.string().refine(isCurrencyAmount)
const id = positiveLongIdSchema
const count = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe())
const date = z.iso.date()
const text = z.string()
const nullableText = text.nullable()
const page = (item) => z.strictObject({
  items: z.array(item), page: count, size: count, totalElements: count, totalPages: count,
})
const memberTotals = z.strictObject({
  membershipId: id,
  member: z.strictObject({ username: text, displayName: nullableText }),
  paid: money, allocatedShare: money,
})

export const groupReportSummarySchema = z.strictObject({
  groupId: id, groupType: z.enum(['SHARED_EXPENSES', 'BUSINESS_EXPENSES']), currency: z.literal('INR'),
  visibility: z.enum(['FULL', 'PERSONAL_SLICE']), fromDate: date, toDate: date,
  expenseDateBasis: text, correctionDateBasis: text, settlementDateBasis: text,
  totalExpense: money.nullable(), expenseCount: count.nullable(), totalPaid: money, totalAllocatedShare: money,
  confirmedSettlementAmount: money, confirmedCompensationAmount: money,
  business: z.strictObject({
    businessSpend: money, claimantPaid: money, reimbursements: money, compensationCredits: money, netReimbursed: money,
  }).nullable(),
  members: z.array(memberTotals),
})

export const groupCategoryReportSchema = z.strictObject({
  groupId: id, currency: z.literal('INR'), visibility: z.enum(['FULL', 'PERSONAL_SLICE']),
  fromDate: date, toDate: date, totalExpense: money.nullable(),
  categories: z.array(z.strictObject({
    groupCategoryId: id.nullable(), categoryName: nullableText, totalExpense: money, expenseCount: count,
  })),
})

export const dashboardGroupActivitySchema = z.strictObject({
  activity: page(z.strictObject({
    id, groupId: id, groupName: text, groupType: z.enum(['SHARED_EXPENSES', 'BUSINESS_EXPENSES']),
    visibility: z.enum(['FULL', 'PERSONAL_SLICE']), status: z.enum(['POSTED', 'REVERSED']),
    transactionDate: date, amount: money.nullable(), description: text, recordedAt: z.iso.datetime({ offset: true }),
  })),
})

const config = { transformResponse: [parseFinancialResponse] }
const groupPath = (groupId) => {
  const id = positiveLongId(groupId)
  if (!id) throw new Error('Invalid group.')
  return `/groups/${id}/reports`
}

async function get(path, schema, params, signal) {
  return financialData(await apiClient.get(path, { ...config, params, signal }), schema)
}

export async function getGroupReportSummary(groupId, params, { signal } = {}) {
  const data = await get(`${groupPath(groupId)}/summary`, groupReportSummarySchema, params, signal)
  if (data.groupId !== String(groupId) || data.fromDate !== params.fromDate || data.toDate !== params.toDate) {
    throw new Error('The service returned different group report filters.')
  }
  return data
}

export async function getGroupCategoryReport(groupId, params, { signal } = {}) {
  const data = await get(`${groupPath(groupId)}/categories`, groupCategoryReportSchema, params, signal)
  if (data.groupId !== String(groupId) || data.fromDate !== params.fromDate || data.toDate !== params.toDate) {
    throw new Error('The service returned different group category filters.')
  }
  return data
}

export async function getDashboardGroupActivity({ page = 0, size = 10, signal } = {}) {
  return get('/dashboard/group-activity', dashboardGroupActivitySchema, { page, size }, signal)
}
