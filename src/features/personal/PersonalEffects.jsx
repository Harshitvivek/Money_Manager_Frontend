import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getAccount } from '../../api/account.api.js'
import { accountKeys } from '../accounts/accountKeys.js'
import { categoryDetailOptions } from '../categories/categoryQueries.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { personEffect, signedTone } from './personalFormat.js'

export function AccountName({ id }) {
  const query = useQuery({ queryKey: accountKeys.detail(id), queryFn: ({ signal }) => getAccount(id, { signal }), enabled: Boolean(id), retry: 1, staleTime: 60_000 })
  if (!id) return <span className="text-muted">Not selected</span>
  return <Link className="break-words text-brand" to={`/accounts/${id}`}>{query.data?.name || `Account #${id}`}</Link>
}

export function CategoryName({ id }) {
  const query = useQuery({ ...categoryDetailOptions(id), enabled: Boolean(id), staleTime: 60_000 })
  if (!id) return <span className="text-muted">Not selected</span>
  return <span className="break-words">{query.data?.name || `Category #${id}`}</span>
}

/** Renders documented components: MONEY movement, my EXPENSE share and PERSON debt effects. */
export function ComponentList({ components, settlement = false }) {
  if (components.length === 0) return <p className="rounded-xl border border-line p-4 text-sm text-muted">Reversed: no current money, expense or debt effects. Earlier effects remain in the history.</p>
  return <ul className="divide-y divide-line rounded-xl border border-line">
    {components.map((component, index) => <li key={`${component.kind}-${component.accountId || component.categoryId}-${index}`} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
      <div className="min-w-0">
        <p className="font-semibold">{component.kind === 'MONEY' ? 'Money account' : component.kind === 'EXPENSE' ? 'My expense' : personEffect(component.signedAmount, settlement)}</p>
        <p className="mt-1 text-muted">{component.kind === 'EXPENSE' ? <CategoryName id={component.categoryId} /> : <AccountName id={component.accountId} />}</p>
        {component.debtRef && <Link className="mt-1 inline-block text-xs font-semibold text-brand" to={`/repayments/debts/${component.debtRef}`}>View debt</Link>}
      </div>
      <p className="max-w-[50%] break-all text-right font-semibold">{component.kind === 'EXPENSE'
        ? <DashboardAmount amount={component.amount} tone="neutral" />
        : <DashboardAmount amount={component.signedAmount} tone={signedTone(component.signedAmount)} />}</p>
    </li>)}
  </ul>
}
