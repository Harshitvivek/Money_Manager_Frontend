import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getDashboardAccounts } from '../../api/dashboard.api.js'
import { getCustomAccounts } from '../../api/account.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

function FinancialAccounts({ title, accounts }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {accounts.length === 0 ? <p className="mt-3 text-sm text-muted">No accounts in this group.</p> : (
        <ul className="mt-2 divide-y divide-line">
          {accounts.map((account) => (
            <li key={account.id} className="flex items-start justify-between gap-4 py-3 text-sm">
              <div className="min-w-0"><p className="break-words font-medium">{account.name}</p><p className="mt-1 text-xs text-muted">{account.accountType || 'Person'}{account.status === 'ARCHIVED' ? ' · Archived' : ''}</p></div>
              <span className="break-all text-right font-semibold"><DashboardAmount amount={account.balance} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function AccountOverview() {
  const [page, setPage] = useState(0)
  const accounts = useQuery({
    queryKey: dashboardKeys.accounts(),
    queryFn: ({ signal }) => getDashboardAccounts({ signal }),
    staleTime: 60_000,
    retry: 1,
  })
  const custom = useQuery({
    queryKey: dashboardKeys.customAccounts(page),
    queryFn: ({ signal }) => getCustomAccounts({ page, signal }),
    staleTime: 60_000,
    retry: 1,
  })

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
        <div><h2 className="text-lg font-semibold">Account overview</h2><p className="mt-1 text-sm text-muted">Balances include archived financial accounts.</p></div>
        <Link to="/accounts" className="shrink-0 rounded-lg text-sm font-semibold text-brand hover:text-brand-dark">View accounts</Link>
      </div>
      <DashboardResult query={accounts} label="account balances">
        {(data) => <div className="space-y-6 p-6"><FinancialAccounts title="Money accounts" accounts={data.moneyAccounts} /><FinancialAccounts title="Person accounts" accounts={data.personAccounts} /></div>}
      </DashboardResult>
      <section className="border-t border-line">
        <div className="px-6 pt-5"><h3 className="text-sm font-semibold">Custom accounts</h3><p className="mt-1 text-xs text-muted">Tracking only; excluded from financial totals. Balances are not provided in this list.</p></div>
        <DashboardResult query={custom} label="custom accounts">
          {(data) => (
            <div className="p-6 pt-3">
              {data.page > 0 && data.page >= data.totalPages ? (
                <div className="space-y-3"><p className="text-sm text-muted">This page is no longer available.</p><Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available accounts</Button></div>
              ) : data.items.length === 0 ? <p className="text-sm text-muted">No custom accounts.</p> : (
                <ul className="divide-y divide-line">{data.items.map((account) => <li key={account.id} className="flex justify-between gap-3 py-3 text-sm"><span className="break-words font-medium">{account.name}</span><span className="shrink-0 text-muted">{account.status === 'ARCHIVED' ? 'Archived' : 'Tracking'}</span></li>)}</ul>
              )}
              {data.totalPages > 1 && <div className="mt-4"><Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(next) => setPage(next - 1)} /></div>}
            </div>
          )}
        </DashboardResult>
      </section>
    </Card>
  )
}

export default AccountOverview
