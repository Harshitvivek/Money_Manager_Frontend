import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronRight, ReceiptText } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getStatementReport } from '../../api/report.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import { cx } from '../../components/common/styles.js'
import { absoluteCurrency, isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { ReportPagination } from '../reports/ReportCommon.jsx'
import { transactionTypeInfo } from '../transactions/transactionTypes.js'
import { accountKeys } from './accountKeys.js'
import { activityPeriods, periodRange } from './activityPeriods.js'

const entryLabels = {
  REVERSAL: 'Reversal',
  CORRECTION_REVERSAL: 'Correction · previous values undone',
  CORRECTION_POST: 'Corrected',
}

const toneStyles = {
  positive: 'bg-brand-soft text-brand',
  negative: 'bg-negative-soft text-negative',
  neutral: 'bg-canvas text-muted',
}

const dayFormat = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }

function movementTone(amount) {
  if (isZeroCurrency(amount)) return 'neutral'
  return amount.startsWith('-') ? 'negative' : 'positive'
}

function runningLabel(group, amount) {
  if (group !== 'PERSON') return 'Balance'
  if (isZeroCurrency(amount)) return 'Settled'
  return amount.startsWith('-') ? 'Payable' : 'Receivable'
}

function groupByDate(items) {
  const groups = []
  for (const item of items) {
    const last = groups.at(-1)
    if (last && last.date === item.transactionDate) last.items.push(item)
    else groups.push({ date: item.transactionDate, items: [item] })
  }
  return groups
}

function ActivityRow({ item, group }) {
  const info = transactionTypeInfo(item.transactionType)
  const tone = movementTone(item.signedMovement)
  const Icon = info.icon
  const correction = item.entryKind && item.entryKind !== 'POST'
  const person = group === 'PERSON'
  return <li>
    <Link to={`/transactions/${item.transactionId}`} className="group flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-canvas focus-visible:bg-canvas sm:px-3">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', toneStyles[correction || person ? 'neutral' : tone])}><Icon size={18} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-sm font-semibold text-ink">{item.description || info.label}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {item.description && <span>{info.label}</span>}
          {correction && <Badge className="py-0.5">{entryLabels[item.entryKind] || item.entryKind}{item.revision != null && ` · revision ${item.revision}`}</Badge>}
        </div>
      </div>
      <div className="max-w-[45%] shrink-0 text-right">
        <p className={cx('break-all text-sm font-semibold', !person && tone === 'positive' && 'text-brand')}>{person && 'Movement '}{tone === 'positive' && '+'}<DashboardAmount amount={item.signedMovement} tone={person ? 'neutral' : undefined} /></p>
        <p className="mt-1 break-all text-xs text-muted">{runningLabel(group, item.runningBalance)} <DashboardAmount amount={person ? absoluteCurrency(item.runningBalance) : item.runningBalance} tone="neutral" /></p>
      </div>
      <ChevronRight size={16} className="hidden shrink-0 text-muted transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
    </Link>
  </li>
}

function AccountActivity({ accountId, accountGroup }) {
  const [period, setPeriod] = useState('month')
  const [custom, setCustom] = useState(() => periodRange('month'))
  const [draft, setDraft] = useState(custom)
  const [page, setPage] = useState(0)
  const range = period === 'custom' ? custom : periodRange(period)
  const params = { accountId: String(accountId), ...range, page, size: 20 }
  const query = useQuery({
    queryKey: [...accountKeys.statement(String(accountId)), 'activity', params],
    queryFn: ({ signal }) => getStatementReport(params, { signal }),
    placeholderData: keepPreviousData,
    retry: 1,
  })
  const groups = useMemo(() => groupByDate(query.data?.transactions.items || []), [query.data])

  function choose(value) {
    setPeriod(value)
    setPage(0)
  }

  function applyCustom(event) {
    event.preventDefault()
    setCustom(draft)
    setPage(0)
  }

  return <Card className="overflow-hidden">
    <div className="space-y-4 border-b border-line px-4 py-5 sm:px-6">
      <div><h2 className="text-lg font-semibold">Activity</h2><p className="mt-1 text-sm text-muted">Select an entry to view, correct or reverse the transaction.</p></div>
      <div role="group" aria-label="Activity period" className="flex flex-wrap gap-2">
        {activityPeriods.map((option) => <button key={option.value} type="button" aria-pressed={period === option.value} onClick={() => choose(option.value)}
          className={cx('min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors', period === option.value ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:bg-canvas')}>
          {option.label}
        </button>)}
      </div>
      {period === 'custom' && <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={applyCustom}>
        <Input label="From date" type="date" required value={draft.fromDate} onChange={(event) => setDraft((old) => ({ ...old, fromDate: event.target.value }))} />
        <Input label="To date" type="date" required min={draft.fromDate} value={draft.toDate} onChange={(event) => setDraft((old) => ({ ...old, toDate: event.target.value }))} />
        <Button type="submit" disabled={!draft.fromDate || !draft.toDate || draft.fromDate > draft.toDate}>Apply</Button>
      </form>}
    </div>
    <DashboardResult query={query} label="account activity">{(data) => <div className={cx('px-2 py-4 sm:px-3', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
      {accountGroup !== 'CUSTOM' && <div className="mx-2 mb-2 grid grid-cols-2 gap-3 rounded-xl bg-canvas p-4 sm:mx-3">
        <div><p className="text-xs text-muted">Opening balance</p><p className="mt-1 break-all text-sm font-semibold"><DashboardAmount amount={data.openingBalance} tone="neutral" /></p></div>
        <div className="text-right"><p className="text-xs text-muted">Closing balance</p><p className="mt-1 break-all text-sm font-semibold"><DashboardAmount amount={data.closingBalance} tone="neutral" /></p></div>
      </div>}
      {groups.length === 0
        ? <EmptyState icon={ReceiptText} title="No activity in this period" description="Transactions posted to this account will appear here."
          action={period !== 'all' && <Button variant="secondary" onClick={() => choose('all')}>Show all time</Button>} />
        : groups.map((day) => <section key={day.date} className="mt-3 first:mt-1">
          <h3 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted sm:px-3"><DateDisplay value={day.date} locale="en-IN" options={dayFormat} /></h3>
          <ul className="divide-y divide-line">{day.items.map((item) => <ActivityRow key={item.entryId} item={item} group={accountGroup} />)}</ul>
        </section>)}
      <div className="px-2 sm:px-3"><ReportPagination data={data.transactions} onPageChange={setPage} /></div>
    </div>}</DashboardResult>
  </Card>
}

export default AccountActivity
