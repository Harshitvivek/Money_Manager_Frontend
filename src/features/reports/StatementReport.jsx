import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getStatementReport } from '../../api/report.api.js'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Table from '../../components/common/Table.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { Amounts, DateFields, FilterButtons, ReportPagination } from './ReportCommon.jsx'
import { defaultDates } from './reportDates.js'
import ReportAccountSelect from './ReportAccountSelect.jsx'
import { transactionTypeInfo } from '../transactions/transactionTypes.js'

function StatementReport() {
  const initial = () => ({ accountId: '', ...defaultDates() })
  const [draft, setDraft] = useState(initial)
  const [filters, setFilters] = useState(null)
  const [page, setPage] = useState(0)
  const params = filters ? { ...filters, page, size: 20 } : null
  const query = useQuery({ queryKey: ['reports', 'statement', params], queryFn: ({ signal }) => getStatementReport(params, { signal }), enabled: Boolean(params), retry: 1 })
  function clear() { setDraft(initial()); setFilters(null); setPage(0) }
  return <Card className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold">Account statement</h2>
    <p className="mt-1 text-sm text-muted">Archived accounts can be included in historical reports.</p>
    <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end" onSubmit={(event) => { event.preventDefault(); setFilters(draft); setPage(0) }}>
      <ReportAccountSelect label="Account" required value={draft.accountId} onChange={(accountId) => setDraft({ ...draft, accountId })} />
      <DateFields draft={draft} setDraft={setDraft} /><FilterButtons onClear={clear} disabled={!draft.accountId} />
    </form>
    {!params ? <p className="mt-6 text-sm text-muted">Choose an account and date range to view its statement.</p> :
      <DashboardResult query={query} label="account statement">{(data) => <div className="mt-6">
        <h3 className="mb-4 font-semibold">{data.accountName} · {data.accountGroup}</h3>
        <Amounts items={[[ 'Opening balance', data.openingBalance ], [ 'Closing balance', data.closingBalance ]]} />
        {data.transactions.items.length === 0 ? <EmptyState title="No transactions found" description="No entries match this date range and page." /> :
          <div className="mt-5"><Table caption="Account statement"><thead><tr className="bg-canvas"><th className="p-3">Date</th><th className="p-3">Transaction</th><th className="p-3">Description</th><th className="p-3">Signed amount</th><th className="p-3">Running balance</th></tr></thead>
            <tbody>{data.transactions.items.map((item) => <tr key={item.entryId} className="border-t border-line"><td className="p-3"><DateDisplay value={item.transactionDate} /></td>
              <td className="p-3"><Link className="font-semibold text-brand" to={`/transactions/${item.transactionId}`}>{['ON_BEHALF', 'DEBT_PAYMENT'].includes(item.transactionType) ? transactionTypeInfo(item.transactionType).label : item.transactionType.replaceAll('_', ' ')} #{item.transactionId}</Link></td>
              <td className="p-3">{item.description || '—'}</td><td className="p-3"><DashboardAmount amount={item.signedMovement} /></td>
              <td className="p-3"><DashboardAmount amount={item.runningBalance} tone="neutral" /></td></tr>)}</tbody></Table></div>}
        <ReportPagination data={data.transactions} onPageChange={setPage} />
      </div>}</DashboardResult>}
  </Card>
}

export default StatementReport
