import { lazy, Suspense } from 'react'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { isZeroCurrency } from '../../utils/currency.js'

const MonthlyChart = lazy(() => import('../dashboard/MonthlyChart.jsx'))

export function DateFields({ draft, setDraft }) {
  return <>
    <Input label="From date" type="date" required value={draft.fromDate} onChange={(event) => setDraft((old) => ({ ...old, fromDate: event.target.value }))} />
    <Input label="To date" type="date" required min={draft.fromDate} value={draft.toDate} onChange={(event) => setDraft((old) => ({ ...old, toDate: event.target.value }))} />
  </>
}

export function FilterButtons({ onClear, disabled = false }) {
  return <div className="flex flex-wrap items-end gap-2"><Button type="submit" disabled={disabled}>Apply filters</Button><Button variant="secondary" onClick={onClear}>Clear</Button></div>
}

export function Amounts({ items }) {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label, amount, tone]) => <div key={label}>
    <p className="text-sm text-muted">{label}</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={amount} tone={tone || 'neutral'} /></p>
  </div>)}</div>
}

export function ReportChart({ items }) {
  const data = items.map((item) => ({ ...item, amount: Number(item.raw) }))
  if (data.some((item) => !Number.isFinite(item.amount) || (item.amount === 0 && !isZeroCurrency(item.raw)))) {
    return <p className="mt-5 text-sm text-muted">Chart unavailable for these amounts. Exact values are shown above.</p>
  }
  if (data.every((item) => isZeroCurrency(item.raw))) return <p className="mt-5 text-sm text-muted">No activity for the selected filters.</p>
  return <Suspense fallback={<SkeletonLoader label="Loading chart" className="mt-6 h-52 w-full" />}><MonthlyChart data={data} /></Suspense>
}

export function ReportPagination({ data, onPageChange }) {
  if (data.page > 0 && data.page >= data.totalPages) return <div className="mt-4"><p className="text-sm text-muted">This page is no longer available.</p>
    <Button variant="secondary" onClick={() => onPageChange(Math.max(0, data.totalPages - 1))}>Go to available page</Button></div>
  if (data.totalPages <= 1) return null
  return <div className="mt-5"><Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(page) => onPageChange(page - 1)} /></div>
}
