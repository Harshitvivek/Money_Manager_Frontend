import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import Table from '../../components/common/Table.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import { DateFields, Amounts, ReportChart, ReportPagination } from '../reports/ReportCommon.jsx'
import { defaultDates } from '../reports/reportDates.js'
import { listGroupExpenses } from '../../api/groupExpense.api.js'
import { useAuthStore } from '../../store/auth.store.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { groupKeys, groupQueries, parseGroupId, groupTypeInfo } from './groupRules.js'
import { groupReportsEnabled, groupReportQueries } from './groupReportQueries.js'
import { BalancesPanel, PositionsPanel } from './GroupExpenses.jsx'

const initialFilters = () => ({ ...defaultDates(), memberMembershipId: '', groupCategoryId: '', status: '' })
const filtersForApi = ({ fromDate, toDate, memberMembershipId, groupCategoryId, status }) => ({
  fromDate, toDate,
  ...(memberMembershipId && { memberMembershipId }),
  ...(groupCategoryId && { groupCategoryId }),
  ...(status && { status }),
})

function FilterForm({ draft, setDraft, onApply, onClear, categories, members, restricted }) {
  const update = (key) => (event) => setDraft((current) => ({ ...current, [key]: event.target.value }))
  return <form className="grid gap-4 border-b border-line p-5 sm:grid-cols-2 lg:grid-cols-3 sm:p-6"
    onSubmit={(event) => { event.preventDefault(); onApply() }}>
    <DateFields draft={draft} setDraft={setDraft} />
    {!restricted && <>
      <Select label="Member" value={draft.memberMembershipId} onChange={update('memberMembershipId')}>
        <option value="">All members</option>
        {(members ?? []).map((member) => <option key={member.id} value={member.id}>
          @{member.username}{member.displayName ? ` · ${member.displayName}` : ''}
        </option>)}
      </Select>
      <Select label="Group category" value={draft.groupCategoryId} onChange={update('groupCategoryId')}>
        <option value="">All categories</option>
        {(categories ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </Select>
    </>}
    <Select label="Expense status" value={draft.status} onChange={update('status')}>
      <option value="">All statuses (posted totals only)</option><option value="POSTED">Posted</option><option value="REVERSED">Reversed</option>
    </Select>
    <div className="flex items-end gap-2">
      <button type="submit" className="min-h-11 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Apply filters</button>
      <button type="button" onClick={onClear} className="min-h-11 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">Clear</button>
    </div>
  </form>
}

function SummaryPanel({ query }) {
  return <Card className="overflow-hidden">
    <div className="border-b border-line px-5 py-4 sm:px-6">
      <h2 className="text-lg font-semibold">Summary</h2>
      <p className="mt-1 text-sm text-muted">Group totals are separate from your private accounts and personal reports.</p>
    </div>
    <DashboardResult query={query} label="group report">{(data) => <>
      {data.visibility === 'PERSONAL_SLICE'
        ? <p role="status" className="p-5 text-sm text-muted">This report is limited to your own entitled group history. Group-wide totals are not shown.</p>
        : <div className="p-5 sm:p-6">
          <Amounts items={[
            [data.groupType === 'BUSINESS_EXPENSES' ? 'Business spend in period' : 'Total group spend in period', data.totalExpense],
            ['Member paid', data.totalPaid],
            ...(data.groupType === 'SHARED_EXPENSES' ? [['Allocated shares', data.totalAllocatedShare]] : []),
            ['Confirmed settlements', data.confirmedSettlementAmount],
            ['Confirmed compensation credits', data.confirmedCompensationAmount],
          ]} />
          <p className="mt-4 text-sm text-muted">{data.expenseCount} posted expense{data.expenseCount === 1 ? '' : 's'} in the selected period and scope.</p>
          {data.business && <div className="mt-6 rounded-xl bg-canvas p-4">
            <h3 className="font-semibold text-ink">Business reimbursements in period</h3>
            <p className="mt-1 text-sm text-muted">Reimbursements are confirmed external payments, not income or a second expense.</p>
            <div className="mt-4"><Amounts items={[
              ['Business spend', data.business.businessSpend], ['Claimant paid', data.business.claimantPaid],
              ['Confirmed reimbursements', data.business.reimbursements],
              ['Confirmed compensation credits', data.business.compensationCredits],
              ['Net reimbursed', data.business.netReimbursed],
            ]} /></div>
          </div>}
          {data.members.length > 0 && <div className="mt-6 overflow-x-auto">
            <Table caption="Member paid and allocated share">
              <thead><tr className="bg-canvas"><th className="p-3 text-left">Member</th><th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Allocated share</th></tr></thead>
              <tbody>{data.members.map((member) => <tr key={member.membershipId} className="border-t border-line">
                <td className="p-3">@{member.member.username}{member.member.displayName && ` · ${member.member.displayName}`}</td>
                <td className="p-3 text-right"><DashboardAmount amount={member.paid} tone="neutral" /></td>
                <td className="p-3 text-right">{data.groupType === 'BUSINESS_EXPENSES'
                  ? <span className="text-muted">Not split</span>
                  : <DashboardAmount amount={member.allocatedShare} tone="neutral" />}</td>
              </tr>)}</tbody>
            </Table>
          </div>}
        </div>}
      <div className="border-t border-line px-5 py-4 text-xs leading-5 text-muted sm:px-6">
        <p>Expense dates use each current effective revision’s transaction date. A correction replaces that revision; its posting time is not counted as another expense.</p>
        <p className="mt-1">Settlement and compensation totals use their own dates and the selected member filter; expense category/status filters do not apply to them. Pending proposals and personal imports are excluded. Current balances below are lifetime positions.</p>
      </div>
    </>}</DashboardResult>
  </Card>
}

function CategoryPanel({ query }) {
  return <Card className="overflow-hidden">
    <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="text-lg font-semibold">Spend by group category</h2>
      <p className="mt-1 text-sm text-muted">Only posted effective expense revisions are counted. Uncategorised activity is shown separately.</p></div>
    <DashboardResult query={query} label="group category report">{(data) => data.categories.length === 0
      ? <div className="p-5"><EmptyState title="No category activity" description="No posted expenses match these filters." /></div>
      : <div className="p-5 sm:p-6">
        {data.visibility === 'PERSONAL_SLICE' && <p role="status" className="mb-4 text-sm text-muted">Amounts show only your own entitled paid or allocated history; no group-wide totals are included.</p>}
        {data.totalExpense != null && <div className="mb-5"><Amounts items={[['Total group spend', data.totalExpense]]} /></div>}
        <div className="overflow-x-auto"><Table caption="Group expense category totals">
          <thead><tr className="bg-canvas"><th className="p-3 text-left">Category</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Expenses</th></tr></thead>
          <tbody>{data.categories.map((row) => <tr key={row.groupCategoryId ?? 'uncategorised'} className="border-t border-line">
            <td className="p-3">{row.categoryName ?? 'Uncategorised'}</td>
            <td className="p-3 text-right"><DashboardAmount amount={row.totalExpense} tone="neutral" /></td>
            <td className="p-3 text-right">{row.expenseCount}</td>
          </tr>)}</tbody>
        </Table></div>
        <ReportChart items={data.categories.map((row) => ({ name: row.categoryName ?? 'Uncategorised', raw: row.totalExpense, color: '#167557' }))} />
      </div>}
    </DashboardResult>
  </Card>
}

function ExpenseActivity({ userId, group, filters }) {
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(0)
  const params = {
    ...filters, page, size: 20,
    ...(appliedSearch.trim() && { searchTerm: appliedSearch.trim() }),
  }
  const query = useQuery({
    queryKey: [...groupKeys.group(userId, group.id), 'report-activity', params],
    queryFn: ({ signal }) => listGroupExpenses(group.id, { params, signal }),
    retry: 1,
  })
  return <Card className="overflow-hidden">
    <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="text-lg font-semibold">Expense activity</h2>
      <p className="mt-1 text-sm text-muted">Search descriptions and page through the backend-filtered expense history.</p>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search); setPage(0) }}>
        <div className="min-w-0 flex-1 basis-56"><Input label="Search descriptions" value={search} maxLength={100}
          onChange={(event) => setSearch(event.target.value)} /></div>
        <button type="submit" className="min-h-11 self-end rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Search</button>
      </form>
    </div>
    <DashboardResult query={query} label="group expense activity">{(data) => data.items.length === 0
      ? <div className="p-5"><EmptyState title="No matching activity" description="Try a different search or report filter." /></div>
      : <>
        <ul className="divide-y divide-line">{data.items.map((expense) => <li key={expense.id}>
          <Link to={`/groups/${group.id}/expenses/${expense.id}`} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 hover:bg-canvas sm:px-6">
            <span className="min-w-0"><span className="block break-words font-medium text-ink">{expense.description}</span>
              <span className="mt-1 block text-sm text-muted">{expense.transactionDate} · {expense.status} · {expense.expenseKind === 'BUSINESS' ? 'Business claim' : 'Shared expense'}
                {expense.groupCategory && ` · ${expense.groupCategory.name}`}</span></span>
            <span className="font-semibold">{expense.amount == null ? 'Your part only' : <DashboardAmount amount={expense.amount} tone="neutral" />}</span>
          </Link>
        </li>)}</ul>
        <div className="border-t border-line p-4"><ReportPagination data={data} onPageChange={setPage} /></div>
      </>}
    </DashboardResult>
  </Card>
}

function GroupReportsPage() {
  const { groupId: rawGroupId } = useParams()
  const groupId = parseGroupId(rawGroupId)
  const [draft, setDraft] = useState(initialFilters)
  const [filters, setFilters] = useState(() => filtersForApi(initialFilters()))
  const userId = useAuthStore((state) => state.user?.id)
  const capabilities = useQuery(capabilitiesOptions())
  const group = useQuery({ ...groupQueries.detail(userId, groupId), enabled: groupId != null && Boolean(userId) })
  const enabled = groupId != null && groupReportsEnabled(capabilities.data)
  const summary = useQuery({ ...groupReportQueries.summary(userId, groupId, filters), enabled })
  const categories = useQuery({ ...groupReportQueries.categories(userId, groupId, filters), enabled })
  const members = useQuery({
    ...groupExpenseQueries.reportMembers(userId, groupId),
    enabled: enabled && group.data?.myMembership?.status === 'ACTIVE',
  })
  const expenseCategories = useQuery({ ...groupExpenseQueries.reportCategories(userId, groupId),
    enabled: enabled && group.data?.myMembership?.status === 'ACTIVE',
  })
  if (groupId == null) return <div className="space-y-5"><PageHeader title="Group reports" /><p role="alert">This group is not available.</p></div>
  if (capabilities.isLoading || capabilities.isError) return <div className="space-y-5"><PageHeader title="Group reports" />
    <DashboardResult query={capabilities} label="application capabilities">{() => null}</DashboardResult></div>
  if (!groupReportsEnabled(capabilities.data)) return <div className="space-y-5"><PageHeader title="Group reports" />
    <Card className="p-5"><p role="status" className="text-sm text-muted">Group reports are not enabled for this application.</p>
      <Link to={`/groups/${groupId}`} className="mt-3 inline-block font-semibold text-brand">Back to group</Link></Card></div>
  if (!group.data) return <div className="space-y-5"><PageHeader title="Group reports" />
    <DashboardResult query={group} label="group">{() => null}</DashboardResult></div>

  const isActive = group.data.myMembership.status === 'ACTIVE'
  return <div className="space-y-6">
    <PageHeader eyebrow={<Link to={`/groups/${groupId}`} className="hover:text-ink">{group.data.name}</Link>}
      title="Group reports" description={`${groupTypeInfo[group.data.type].label} · ${group.data.currency}`} />
    <Card className="overflow-hidden">
      <FilterForm draft={draft} setDraft={setDraft} restricted={!isActive} onApply={() => { setFilters(filtersForApi(draft)) }}
        onClear={() => { const clean = initialFilters(); setDraft(clean); setFilters(filtersForApi(clean)) }}
        categories={expenseCategories.data?.items} members={members.data?.items} />
      {expenseCategories.data?.truncated && <p className="px-5 py-3 text-xs text-muted sm:px-6">The category filter includes the first 500 group categories only.</p>}
      {members.data?.truncated && <p className="px-5 py-3 text-xs text-muted sm:px-6">The member filter includes the first 1,000 group memberships only.</p>}
    </Card>
    <SummaryPanel query={summary} />
    <CategoryPanel query={categories} />
    <ExpenseActivity key={JSON.stringify(filters)} userId={userId} group={group.data} filters={filters} />
    {group.data.type === 'SHARED_EXPENSES' && <PositionsPanel userId={userId} group={group.data} />}
    {group.data.type === 'BUSINESS_EXPENSES' && <BalancesPanel userId={userId} group={group.data} />}
  </div>
}

export default GroupReportsPage
