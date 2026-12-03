import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock3, History, PencilLine, ReceiptText, RotateCcw, XCircle } from 'lucide-react'
import { getMyGroupBalance, listFinancialActivity } from '../../api/groupExpense.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { activityDayKey, activityTitle, relativeActivityDay } from './groupActivityFormat.js'
import { netDirection } from './groupExpenseFormat.js'
import { confirmedNewEntries } from './groupMotion.js'
import { groupKeys } from './groupRules.js'
import { PaymentDecisions } from './GroupBalances.jsx'
import { rememberExpenseFocus, restoreExpenseFocus } from './groupExpenseNavigation.js'

const feedKey = (userId, groupId) => ['group-financial-feed', String(userId), groupId]
const storageKey = (userId, groupId) => `group-feed-position:${userId}:${groupId}`

function eventIcon(event) {
  if (event.kind === 'CORRECTED') return PencilLine
  if (event.kind === 'REVERSED') return RotateCcw
  if (event.kind !== 'SETTLEMENT') return ReceiptText
  return { PENDING: Clock3, CONFIRMED: CheckCircle2, REJECTED: XCircle, CANCELLED: RotateCcw, INVALIDATED: AlertCircle }[event.status] ?? History
}

function BalanceSummary({ userId, group }) {
  const query = useQuery({
    queryKey: [...groupKeys.group(userId, group.id), 'my-balance'],
    queryFn: ({ signal }) => getMyGroupBalance(group.id, { signal }),
  })
  return <div className="rounded-panel border border-line bg-brand-soft shadow-panel">
    <DashboardResult query={query} label="your balance">{({ netOutstanding }) => {
      const { sign, amount } = netDirection(netOutstanding)
      const direction = group.type === 'BUSINESS_EXPENSES'
        ? (sign > 0 ? 'Business owes you' : 'You owe the business')
        : (sign > 0 ? 'You get back' : 'You owe')
      return <Link to="?tab=balances" className="flex min-h-16 items-center justify-between gap-3 rounded-panel px-4 py-3 hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
        <span className="min-w-0"><span className="block text-xs font-medium text-muted">Overall balance</span>
          <span className="block text-sm font-semibold text-ink">{sign === 0 ? 'Settled up' : direction}</span></span>
        <span className="flex min-w-0 items-center gap-2 text-right font-semibold text-ink">
          <span className="break-all"><DashboardAmount amount={amount} tone="neutral" /></span><span aria-hidden="true">→</span>
        </span>
      </Link>
    }}</DashboardResult>
  </div>
}

export default function GroupFinancialActivity({ userId, group, active, openExpense }) {
  const client = useQueryClient()
  const restored = useRef(false)
  const animationTimer = useRef(null)
  const [animated, setAnimated] = useState([])
  const key = feedKey(userId, group.id)
  const feed = useInfiniteQuery({
    queryKey: key, initialPageParam: null,
    queryFn: ({ pageParam, signal }) => listFinancialActivity(group.id, { cursor: pageParam, signal }),
    getNextPageParam: (last) => last.next ?? undefined,
    staleTime: Infinity, refetchOnWindowFocus: false,
  })
  const latest = useQuery({
    queryKey: [...groupKeys.group(userId, group.id), 'financial-activity-head'],
    queryFn: ({ signal }) => listFinancialActivity(group.id, { size: 1, signal }),
    refetchInterval: active ? 30000 : false,
  })
  const events = feed.data?.pages.flatMap((page) => page.items) ?? []
  const newest = latest.data?.items[0]
  const first = events[0]
  const hasNew = newest && (!first || newest.id !== first.id || newest.source !== first.source)
  useEffect(() => () => window.clearTimeout(animationTimer.current), [])

  useEffect(() => {
    if (!active || restored.current || !feed.data) return
    restored.current = true
    const saved = sessionStorage.getItem(storageKey(userId, group.id))
    if (saved !== null) {
      sessionStorage.removeItem(storageKey(userId, group.id))
      const position = Number(saved)
      if (Number.isFinite(position) && position >= 0) requestAnimationFrame(() => {
        window.scrollTo(0, position)
        restoreExpenseFocus(userId, group.id, 'activity')
      })
    }
  }, [active, feed.data, group.id, userId])

  const remember = () => sessionStorage.setItem(storageKey(userId, group.id), String(window.scrollY))
  const jump = async () => {
    await client.resetQueries({ queryKey: key, exact: true })
    const refreshed = client.getQueryData(key)?.pages[0]?.items ?? []
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.clearTimeout(animationTimer.current)
    setAnimated(reduced ? [] : confirmedNewEntries(events, refreshed))
    animationTimer.current = window.setTimeout(() => setAnimated([]), 500)
    window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
  }
  return <div className="space-y-4">
    <BalanceSummary userId={userId} group={group} />
    <PaymentDecisions userId={userId} group={group} shortcut active={active} />
    {hasNew && <Button variant="secondary" onClick={() => void jump()}>New activity · jump to latest</Button>}
    <section aria-labelledby="group-financial-activity" className="space-y-3">
      <h2 id="group-financial-activity" className="font-semibold">Financial activity</h2>
      <DashboardResult query={feed} label="financial activity">{() => events.length === 0
        ? <Card><EmptyState icon={History} title="No financial activity yet" description="Expenses and settlements will appear here." /></Card>
        : <ol className="space-y-3">{events.map((event, index) => {
          const eventDate = activityDayKey(event.createdAt)
          const separator = index === 0 || eventDate !== activityDayKey(events[index - 1].createdAt)
          const target = event.kind === 'SETTLEMENT' ? 'settlements' : 'expenses'
          const Icon = eventIcon(event)
          const actor = event.displayName || (event.username ? `@${event.username}` : 'The system')
          const relative = relativeActivityDay(event.createdAt)
          return <li key={`${event.source}:${event.id}`}>
            {separator && <div className="mb-2 pt-1 text-xs font-semibold text-muted">
              {relative ? <time dateTime={event.createdAt}>{relative}</time> : <DateDisplay value={event.createdAt} />}
            </div>}
            <Link to={`/groups/${group.id}/${target}/${event.resourceId}`} state={{ groupReturn: '?tab=activity' }}
              onClick={(click) => {
                if (target !== 'expenses' || !openExpense?.(click, event.resourceId)) {
                  remember()
                  if (target === 'expenses') rememberExpenseFocus(userId, group.id, 'activity', event.resourceId)
                }
              }}
              className="flex min-h-16 items-center gap-3 rounded-panel border border-line bg-white px-4 py-3 shadow-panel hover:bg-canvas">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="block min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-ink">
                  <span className={animated.includes(`${event.source}:${event.id}`) ? 'motion-feed-entry' : ''}
                    onAnimationEnd={() => setAnimated((current) => current.filter((entry) => entry !== `${event.source}:${event.id}`))}>
                    {activityTitle(event)}
                  </span>
                </span>
                <span className="block break-words text-xs text-muted">{actor}
                  {event.kind === 'CREATED' && <> · {event.expenseKind === 'BUSINESS' ? 'Work expense' : 'Expense'} posted</>}
                  {event.kind !== 'CREATED' && event.description && <> · {event.description}</>}
                  {event.myShare != null && <> · Your share <DashboardAmount amount={event.myShare} tone="neutral" /></>}
                </span></span>
              <span className="max-w-[45%] shrink-0 break-all text-right text-sm font-semibold">
                {event.amount != null && <DashboardAmount amount={event.amount} tone="neutral" />}
              </span>
            </Link>
          </li>
        })}</ol>}
      </DashboardResult>
      {feed.hasNextPage && <div><Button variant="secondary" disabled={feed.isFetchingNextPage}
        onClick={() => void feed.fetchNextPage()}>{feed.isFetchingNextPage ? 'Loading…' : 'Load older activity'}</Button></div>}
      {feed.isFetchNextPageError && <p role="alert" className="text-sm text-negative">Could not load older activity. Try again.</p>}
    </section>
  </div>
}
