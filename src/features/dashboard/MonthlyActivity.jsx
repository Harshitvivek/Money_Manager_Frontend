import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMonthlySummary } from '../../api/dashboard.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import { isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, index, 1))),
)
const MonthlyChart = lazy(() => import('./MonthlyChart.jsx'))

function PeriodFilter({ initialPeriod, onApply }) {
  const [year, setYear] = useState(String(initialPeriod.year))
  const [month, setMonth] = useState(String(initialPeriod.month))

  function submit(event) {
    event.preventDefault()
    onApply({ year: Number(year), month: Number(month) })
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <Select label="Month" value={month} onChange={(event) => setMonth(event.target.value)}>
        {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
      </Select>
      <Input label="Year" type="number" min="1" max="9999" step="1" required value={year} onChange={(event) => setYear(event.target.value)} />
      <Button type="submit" variant="secondary">Apply</Button>
    </form>
  )
}

function MonthlyActivity() {
  const [period, setPeriod] = useState(null)
  const query = useQuery({
    queryKey: dashboardKeys.monthly(period),
    queryFn: ({ signal }) => getMonthlySummary({ signal, params: period ?? undefined }),
    staleTime: 60_000,
    retry: 1,
  })
  const filterPeriod = period ?? query.data

  function applyPeriod(next) {
    if (query.data?.year === next.year && query.data?.month === next.month) {
      if (query.isError) void query.refetch()
      return
    }
    setPeriod(next)
  }

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-6 py-5">
        <h2 className="text-lg font-semibold">Monthly activity</h2>
        <p className="mt-1 text-sm text-muted">Posted income and expenses for the selected UTC month.</p>
        {filterPeriod && <div className="mt-5"><PeriodFilter key={`${filterPeriod.year}-${filterPeriod.month}`} initialPeriod={filterPeriod} onApply={applyPeriod} /></div>}
      </div>
      <DashboardResult query={query} label="monthly activity">
        {(data) => {
          const income = Number(data.income)
          const expenses = Number(data.expenses)
          const incomeIsZero = isZeroCurrency(data.income)
          const expensesAreZero = isZeroCurrency(data.expenses)
          const finite = Number.isFinite(income) && Number.isFinite(expenses) &&
            (income !== 0 || incomeIsZero) && (expenses !== 0 || expensesAreZero)
          const chartData = [
            { name: 'Income', amount: income, raw: data.income, color: '#167557' },
            { name: 'Expenses', amount: expenses, raw: data.expenses, color: '#b83c3c' },
          ]
          return (
            <div className="p-6">
              <p className="mb-5 text-sm font-medium text-muted">{months[data.month - 1]} {data.year}</p>
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-sm text-muted">Income</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.income} tone="positive" /></p></div>
                <div><p className="text-sm text-muted">Expenses</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.expenses} tone="negative" /></p></div>
              </div>
              {!finite ? (
                <p className="mt-6 text-sm text-muted">Chart unavailable for these amounts. The exact values are shown above.</p>
              ) : incomeIsZero && expensesAreZero ? (
                <p className="mt-6 rounded-xl bg-canvas p-5 text-center text-sm text-muted">No income or expenses for this month.</p>
              ) : (
                <Suspense fallback={<SkeletonLoader label="Loading chart" className="mt-6 h-52 w-full" />}>
                  <MonthlyChart data={chartData} />
                </Suspense>
              )}
            </div>
          )
        }}
      </DashboardResult>
    </Card>
  )
}

export default MonthlyActivity
