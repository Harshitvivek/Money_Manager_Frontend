import { useEffect, useMemo, useRef } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, History, PencilLine, ReceiptText, RotateCcw, Send, XCircle } from 'lucide-react'
import { getMyGroupBalance, listFinancialActivity } from '../../api/groupExpense.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { activityDayKey, activityTitle, balanceLabel, relativeActivityDay } from './groupActivityFormat.js'
import { netDirection } from './groupExpenseFormat.js'
import { takeConfirmedFeed } from './groupMotion.js'
import { groupKeys } from './groupRules.js'
import { PaymentDecisions } from './GroupBalances.jsx'
import { rememberExpenseFocus, restoreExpenseFocus } from './groupExpenseNavigation.js'

const feedKey = (userId, groupId) => ['group-financial-feed', String(userId), groupId]
const storageKey = (userId, groupId) => `group-feed-position:${userId}:${groupId}`

function eventIcon(event) {
  if (event.kind === 'CORRECTED') return PencilLine
  if (event.kind === 'REVERSED') return RotateCcw
  if (event.kind !== 'SETTLEMENT') return ReceiptText
  return { PENDING: Send, CONFIRMED: CheckCircle2, REJECTED: XCircle, CANCELLED: RotateCcw, INVALIDATED: AlertCircle }[event.status] ?? History
}

function BalanceSummary({ userId, group }) {
  const query = useQuery({
    queryKey: [...groupKeys.group(userId, group.id), 'my-balance'],
    queryFn: ({ signal }) => getMyGroupBalance(group.id, { signal }),
  })
  return <div className="rounded-xl bg-brand-soft">
    <DashboardResult query={query} label="your balance">{({ netOutstanding }) => {
      const { sign, amount } = netDirection(netOutstanding)
      return <Link to="?tab=balances" className="group-balance-strip flex min-h-14 items-center justify-between gap-2 rounded-xl px-3 py-3 text-ink focus-visible:outline-2 focus-visible:outline-brand">
        <span className="min-w-0 flex-1 text-[15px] font-semibold">{balanceLabel(group.type, sign)}</span>
        <span className="max-w-[55%] shrink-0 break-all text-right text-[1.375rem] font-semibold"><DashboardAmount amount={amount} tone="neutral" /></span>
      </Link>
    }}</DashboardResult>
  </div>
}

export default function GroupFinancialActivity({ userId, group, active, openExpense }) {
  const client = useQueryClient()
  const restored = useRef(false)
  const rowsRef = useRef(null)
  const key = useMemo(() => feedKey(userId, group.id), [userId, group.id])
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
  useEffect(() => {
    if (!active || !feed.data || feed.isFetching || feed.isError
        || client.getQueryState(key)?.isInvalidated) return undefined
    const timers = new Map()
    const tryAnimations = () => {
      const rows = Array.from(rowsRef.current?.querySelectorAll('[data-event-key]') ?? [])
      for (const event of feed.data.pages.flatMap((page) => page.items)) {
        const eventKey = `${event.source}:${event.id}`
        const row = rows.find((element) => element.dataset.eventKey === eventKey)
        if (!row) continue
        const rect = row.getBoundingClientRect()
        if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) continue
        if (!takeConfirmedFeed(userId, group.id, event, feed.dataUpdatedAt)) continue
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) continue
        row.classList.add('motion-feed-entry')
        timers.set(row, window.setTimeout(() => {
          row.classList.remove('motion-feed-entry')
          timers.delete(row)
        }, 300))
      }
    }
    tryAnimations()
    window.addEventListener('scroll', tryAnimations, { passive: true })
    window.addEventListener('resize', tryAnimations)
    return () => {
      window.removeEventListener('scroll', tryAnimations)
      window.removeEventListener('resize', tryAnimations)
      timers.forEach((timer, row) => { window.clearTimeout(timer); row.classList.remove('motion-feed-entry') })
    }
  }, [active, client, feed.data, feed.dataUpdatedAt, feed.isError, feed.isFetching, group.id, key, userId])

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
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
  }
  return <div className="space-y-4">
    <BalanceSummary userId={userId} group={group} />
    <PaymentDecisions userId={userId} group={group} shortcut active={active} />
    {hasNew && <Button variant="secondary" onClick={() => void jump()}>New activity · jump to latest</Button>}
    <section aria-labelledby="group-financial-activity" className="space-y-2">
      <h2 id="group-financial-activity" className="sr-only">Financial activity</h2>
      <DashboardResult query={feed} label="financial activity">{() => events.length === 0
        ? <Card><EmptyState icon={History} title="No financial activity yet" description="Expenses and settlements will appear here." /></Card>
        : <ol ref={rowsRef} className="space-y-2.5">{events.map((event, index) => {
          const eventDate = activityDayKey(event.createdAt)
          const separator = index === 0 || eventDate !== activityDayKey(events[index - 1].createdAt)
          const target = event.kind === 'SETTLEMENT' ? 'settlements' : 'expenses'
          const Icon = eventIcon(event)
          const actor = event.displayName || (event.username ? `@${event.username}` : 'The system')
          const relative = relativeActivityDay(event.createdAt)
          return <li key={`${event.source}:${event.id}`}>
            {separator && <div className="group-activity-date mb-2 pt-1 text-sm font-semibold text-muted">
              {relative ? <time dateTime={event.createdAt}>{relative}</time> : <DateDisplay value={event.createdAt} />}
            </div>}
            <Link to={`/groups/${group.id}/${target}/${event.resourceId}`} state={{ groupReturn: '?tab=activity' }}
              data-event-key={`${event.source}:${event.id}`}
              onClick={(click) => {
                if (target !== 'expenses' || !openExpense?.(click, event.resourceId)) {
                  remember()
                  if (target === 'expenses') rememberExpenseFocus(userId, group.id, 'activity', event.resourceId)
                }
              }}
              className="group-activity-card flex min-h-16 items-start gap-3 rounded-2xl bg-white px-3 py-3 hover:bg-canvas">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="block min-w-0 flex-1">
                <span className="group-activity-title block break-words text-base font-semibold leading-tight text-ink">
                  {activityTitle(event)}
                </span>
                <span className="block break-words text-[13px] leading-snug text-muted">
                  {event.kind === 'CREATED' ? (event.displayName || event.username ? `${actor} paid` : 'Payer not shown') : actor}
                  {event.kind !== 'CREATED' && event.description && <> · {event.description}</>}
                  {event.myShare != null && <> · Your share <DashboardAmount amount={event.myShare} tone="neutral" /></>}
                </span>
                {event.kind === 'SETTLEMENT' && event.status === 'PENDING' && <span className="mt-1 inline-block rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-ink">
                  Awaiting confirmation
                </span>}
              </span>
              <span className="group-activity-amount max-w-[42%] shrink-0 break-all text-right text-[1.0625rem] font-semibold leading-tight">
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
