import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getLendingReport } from '../../api/report.api.js'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Table from '../../components/common/Table.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { Amounts, FilterButtons, ReportPagination } from './ReportCommon.jsx'
import ReportAccountSelect from './ReportAccountSelect.jsx'

function LendingReport() {
  const [draft, setDraft] = useState('')
  const [personId, setPersonId] = useState('')
  const [page, setPage] = useState(0)
  const params = { ...(personId ? { personId } : {}), page, size: 20 }
  const query = useQuery({ queryKey: ['reports', 'lending', params], queryFn: ({ signal }) => getLendingReport(params, { signal }), retry: 1 })
  return <Card className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold">Lending and borrowing</h2>
    <form className="mt-5 grid gap-4 sm:grid-cols-2 sm:items-end" onSubmit={(event) => { event.preventDefault(); setPersonId(draft); setPage(0) }}>
      <ReportAccountSelect label="Person (optional)" group="PERSON" value={draft} onChange={setDraft} />
      <FilterButtons onClear={() => { setDraft(''); setPersonId(''); setPage(0) }} />
    </form>
    <DashboardResult query={query} label="lending and borrowing report">{(data) => <div className="mt-6">
      <Amounts items={[[ 'Total lent', data.totalLent ], [ 'Total borrowed', data.totalBorrowed ],
        [ 'Total received', data.totalReceivedThroughRepayments ], [ 'Total repaid', data.totalRepaid ],
        [ 'Outstanding receivable', data.currentReceivable, 'positive' ], [ 'Outstanding payable', data.currentPayable, 'negative' ],
        ...(data.combinedReceivable && data.combinedPayable ? [
          [ 'Paid on behalf, receivable', data.directPersonalReceivable, 'positive' ], [ 'Paid on behalf, payable', data.directPersonalPayable, 'negative' ],
          [ 'Total receivable', data.combinedReceivable, 'positive' ], [ 'Total payable', data.combinedPayable, 'negative' ]] : [])]} />
      <p className="mt-5 text-sm text-muted">Totals cover all people; the person filter applies only to the loan list. Loan totals exclude opening balances and are not netted by person.</p>
      {data.outstanding.items.length === 0 ? <EmptyState title="No loans found" description="No loans match the selected filter and page." /> :
        <div className="mt-5"><Table caption="Lending and borrowing details"><thead><tr className="bg-canvas"><th className="p-3">Person</th><th className="p-3">Original loan</th><th className="p-3">Date</th><th className="p-3">Original</th><th className="p-3">Repaid</th><th className="p-3">Outstanding</th><th className="p-3">Status</th></tr></thead>
          <tbody>{data.outstanding.items.map((item) => <tr key={item.originalTransactionId} className="border-t border-line"><td className="p-3">{item.personAccountName}</td>
            <td className="p-3"><Link className="font-semibold text-brand" to={`/transactions/${item.originalTransactionId}`}>{item.type === 'LEND' ? 'Lent' : 'Borrowed'} #{item.originalTransactionId}</Link></td>
            <td className="p-3"><DateDisplay value={item.transactionDate} /></td><td className="p-3"><DashboardAmount amount={item.originalAmount} tone="neutral" /></td>
            <td className="p-3"><DashboardAmount amount={item.totalRepaid} tone="neutral" /></td><td className="p-3"><DashboardAmount amount={item.remainingAmount} tone="neutral" /></td>
            <td className="p-3">{item.status.replaceAll('_', ' ')}{item.overdue ? ' · Overdue' : ''}</td></tr>)}</tbody></Table></div>}
      <ReportPagination data={data.outstanding} onPageChange={setPage} />
      <Link to="/repayments" className="mt-5 inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold">View repayments</Link>
    </div>}</DashboardResult>
  </Card>
}

export default LendingReport
