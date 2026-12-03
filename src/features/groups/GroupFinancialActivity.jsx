import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { History } from 'lucide-react'
import { getMyGroupBalance, listFinancialActivity } from '../../api/groupExpense.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { netDirection } from './groupExpenseFormat.js'
import { confirmedNewEntries } from './groupMotion.js'
import { groupKeys } from './groupRules.js'
import { PaymentDecisions } from './GroupBalances.jsx'
import { rememberExpenseFocus, restoreExpenseFocus } from './groupExpenseNavigation.js'

const feedKey = (userId, groupId) => ['group-financial-feed', String(userId), groupId]
const storageKey = (userId, groupId) => `group-feed-position:${userId}:${groupId}`

function eventText(event) {
  const actor = event.displayName || (event.username ? `@${event.username}` : 'The system')
  if (event.kind === 'SETTLEMENT') {
    const action = { PENDING: 'requested a settlement', CONFIRMED: 'confirmed a settlement',
      REJECTED: 'rejected a settlement', CANCELLED: 'withdrew a settlement', INVALIDATED: 'invalidated a settlement' }
    return `${actor} ${action[event.status] ?? 'updated a settlement'}`
  }
  const noun = event.expenseKind === 'BUSINESS' ? 'work expense' : 'expense'
  const action = { CREATED: 'added', CORRECTED: 'corrected', REVERSED: 'reversed' }[event.kind]
  return `${actor} ${action} ${noun}`
}

function BalanceSummary({ userId, group }) {
  const query = useQuery({
    queryKey: [...groupKeys.group(userId, group.id), 'my-balance'],
    queryFn: ({ signal }) => getMyGroupBalance(group.id, { signal }),
  })
  return <Card className="p-4">
    <p className="text-xs font-medium text-muted">Your group balance</p>
    <DashboardResult query={query} label="your balance">{({ netOutstanding }) => {
      const { sign, amount } = netDirection(netOutstanding)
      const direction = group.type === 'BUSINESS_EXPENSES'
        ? (sign > 0 ? 'Business owes you' : 'You owe the business')
        : (sign > 0 ? 'You get back' : 'You owe')
      return <Link to="?tab=balances" className="mt-1 flex min-h-11 items-center gap-2 font-semibold text-brand hover:text-brand-dark">
        {sign === 0 ? 'Settled up' : <>{direction} <DashboardAmount amount={amount} tone="neutral" /></>}
        <span aria-hidden="true">→</span>
      </Link>
    }}</DashboardResult>
  </Card>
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
    <Card>
      <div className="border-b border-line px-5 py-4"><h2 className="font-semibold">Financial activity</h2></div>
      <DashboardResult query={feed} label="financial activity">{() => events.length === 0
        ? <EmptyState icon={History} title="No financial activity yet" description="Expenses and settlements will appear here." />
        : <ol>{events.map((event, index) => {
          const eventDate = event.createdAt.slice(0, 10)
          const separator = index === 0 || eventDate !== events[index - 1].createdAt.slice(0, 10)
          const target = event.kind === 'SETTLEMENT' ? 'settlements' : 'expenses'
          return <li key={`${event.source}:${event.id}`}>
            {separator && <div className="bg-canvas px-5 py-2 text-xs font-semibold text-muted"><DateDisplay value={eventDate} /></div>}
            <Link to={`/groups/${group.id}/${target}/${event.resourceId}`} state={{ groupReturn: '?tab=activity' }}
              onClick={(click) => {
                if (target !== 'expenses' || !openExpense?.(click, event.resourceId)) {
                  remember()
                  if (target === 'expenses') rememberExpenseFocus(userId, group.id, 'activity', event.resourceId)
                }
              }}
              className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-5 py-3 hover:bg-canvas">
              <span className="block min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  <span className={animated.includes(`${event.source}:${event.id}`) ? 'motion-feed-entry' : ''}
                    onAnimationEnd={() => setAnimated((current) => current.filter((entry) => entry !== `${event.source}:${event.id}`))}>
                    {eventText(event)}
                  </span>
                </span>
                <span className="block truncate text-xs text-muted">{event.description || event.status}
                  {event.myShare != null && <> · Your share <DashboardAmount amount={event.myShare} tone="neutral" /></>}</span></span>
              <span className="shrink-0 text-right text-sm font-semibold">
                {event.amount != null && <DashboardAmount amount={event.amount} tone="neutral" />}
              </span>
            </Link>
          </li>
        })}</ol>}
      </DashboardResult>
      {feed.hasNextPage && <div className="p-4"><Button variant="secondary" disabled={feed.isFetchingNextPage}
        onClick={() => void feed.fetchNextPage()}>{feed.isFetchingNextPage ? 'Loading…' : 'Load older activity'}</Button></div>}
      {feed.isFetchNextPageError && <p role="alert" className="px-5 pb-4 text-sm text-negative">Could not load older activity. Try again.</p>}
    </Card>
  </div>
}
