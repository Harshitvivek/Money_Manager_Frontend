import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMonthlyReport } from '../../api/report.api.js'
import Card from '../../components/common/Card.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { Amounts, FilterButtons, ReportChart } from './ReportCommon.jsx'

function currentPeriod() {
  const now = new Date()
  return { year: String(now.getUTCFullYear()), month: String(now.getUTCMonth() + 1) }
}

function MonthlyReport() {
  const [draft, setDraft] = useState(currentPeriod)
  const [filters, setFilters] = useState(draft)
  const query = useQuery({ queryKey: ['reports', 'monthly', filters], queryFn: ({ signal }) => getMonthlyReport(filters, { signal }), retry: 1 })
  return <Card className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold">Monthly summary</h2>
    <form className="mt-5 grid gap-4 sm:grid-cols-3 sm:items-end" onSubmit={(event) => { event.preventDefault(); setFilters(draft) }}>
      <Input label="Year" type="number" min="1" max="9999" step="1" required value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })} />
      <Select label="Month" value={draft.month} onChange={(event) => setDraft({ ...draft, month: event.target.value })}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1)))}</option>)}
      </Select>
      <FilterButtons onClear={() => { const value = currentPeriod(); setDraft(value); setFilters(value) }} />
    </form>
    <DashboardResult query={query} label="monthly report">{(data) => <div className="mt-6">
      <Amounts items={[[ 'Income', data.totalIncome, 'positive' ], [ 'Expenses', data.totalExpenses, 'negative' ], [ 'Net difference', data.netIncome ]]} />
      <p className="mt-4 text-sm text-muted">{data.transactionCount} posted income and expense transactions</p>
      <ReportChart items={[{ name: 'Income', raw: data.totalIncome, color: '#167557' }, { name: 'Expenses', raw: data.totalExpenses, color: '#b83c3c' }]} />
    </div>}</DashboardResult>
  </Card>
}

export default MonthlyReport
