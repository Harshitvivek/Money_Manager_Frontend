import { getGroupCategoryReport, getGroupReportSummary } from '../../api/groupReport.api.js'
import { groupKeys } from './groupRules.js'

const sub = (userId, groupId, report, filters) =>
  [...groupKeys.group(userId, groupId), 'reports', report, filters]

export const groupReportsEnabled = (capabilities) => capabilities?.groupReports === true

export const groupReportQueries = {
  summary: (userId, groupId, filters) => ({
    queryKey: sub(userId, groupId, 'summary', filters),
    queryFn: ({ signal }) => getGroupReportSummary(groupId, filters, { signal }),
    retry: (count, error) => !(error?.status >= 400 && error.status < 500) && count < 2,
  }),
  categories: (userId, groupId, filters) => ({
    queryKey: sub(userId, groupId, 'categories', filters),
    queryFn: ({ signal }) => getGroupCategoryReport(groupId, filters, { signal }),
    retry: (count, error) => !(error?.status >= 400 && error.status < 500) && count < 2,
  }),
}
