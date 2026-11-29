import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getCategoryReport } from '../../api/report.api.js'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Select from '../../components/common/Select.jsx'
import Table from '../../components/common/Table.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { Amounts, DateFields, FilterButtons, ReportChart } from './ReportCommon.jsx'
import { defaultDates } from './reportDates.js'

function CategoryReport() {
  const initial = () => ({ type: 'EXPENSE', ...defaultDates() })
  const [draft, setDraft] = useState(initial)
  const [filters, setFilters] = useState(draft)
  const query = useQuery({ queryKey: ['reports', 'category', filters], queryFn: ({ signal }) => getCategoryReport(filters, { signal }), retry: 1 })
  function clear() { const value = initial(); setDraft(value); setFilters(value) }
  return <Card className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold">Category summary</h2>
    <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end" onSubmit={(event) => { event.preventDefault(); setFilters(draft) }}>
      <Select label="Type" value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}><option value="EXPENSE">Expense</option><option value="INCOME">Income</option></Select>
      <DateFields draft={draft} setDraft={setDraft} /><FilterButtons onClear={clear} />
    </form>
    <DashboardResult query={query} label="category report">{(data) => <div className="mt-6">
      <Amounts items={[[ 'Total', data.totalAmount ]]} />
      {data.categories.length === 0 ? <EmptyState title="No categories found" description="No activity matches the selected filters." /> : <>
        <div className="mt-5"><Table caption="Category summary"><thead><tr className="bg-canvas"><th className="p-3">Category</th><th className="p-3">Amount</th><th className="p-3">Share</th><th className="p-3">Transactions</th></tr></thead>
          <tbody>{data.categories.map((item) => <tr key={item.categoryId} className="border-t border-line"><td className="p-3">{item.categoryName}</td><td className="p-3"><DashboardAmount amount={item.totalAmount} tone="neutral" /></td><td className="p-3">{item.percentage}%</td><td className="p-3">{item.transactionCount}</td></tr>)}</tbody></Table></div>
        <ReportChart items={data.categories.map((item) => ({ name: item.categoryName, raw: item.totalAmount, color: '#167557' }))} />
      </>}
    </div>}</DashboardResult>
  </Card>
}

export default CategoryReport
