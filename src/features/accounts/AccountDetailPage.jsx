import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { getAccount, getAccountBalance, getAccountStatement } from '../../api/account.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import AccountBalance from './AccountBalance.jsx'
import AccountForm from './AccountForm.jsx'
import AccountStatusDialog from './AccountStatusDialog.jsx'
import { accountKeys } from './accountKeys.js'
import TransactionForm from '../transactions/TransactionForm.jsx'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'

function AccountDetailPage() {
  const { id } = useParams()
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [creating, setCreating] = useState(false)
  const operation = useTransactionOperation()
  const account = useQuery({ queryKey: accountKeys.detail(id), queryFn: ({ signal }) => getAccount(id, { signal }), retry: 1 })
  const balance = useQuery({ queryKey: accountKeys.balance(id), queryFn: ({ signal }) => getAccountBalance(id, { signal }), retry: 1 })
  const statement = useQuery({ queryKey: accountKeys.statement(id), queryFn: ({ signal }) => getAccountStatement(id, { signal }), retry: 1 })

  return <div className="space-y-6">
    <Link to="/accounts" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to accounts</Link>
    <DashboardResult query={account} label="account details">{(data) => <>
      <PageHeader title={data.name} description={`${data.accountGroup === 'MONEY' ? `Money · ${data.accountType}` : data.accountGroup === 'PERSON' ? 'Person account' : 'Custom account · Tracking only'}`}
        actions={<>{data.status === 'ACTIVE' && data.accountGroup !== 'CUSTOM' &&
          <Button disabled={operation.busy || Boolean(operation.storageError || (operation.pending && !operation.pending.definitive))} onClick={() => setCreating(true)}>Add transaction</Button>}
          <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button><Button variant="secondary" onClick={() => setConfirming(true)}>{data.status === 'ACTIVE' ? 'Archive' : 'Restore'}</Button></>} />
      <PendingTransaction operation={operation} />
      <Card className="space-y-5 p-6">
        <Badge>{data.status === 'ACTIVE' ? 'Active' : 'Archived'}</Badge>
        {data.status === 'ARCHIVED' && <p className="text-sm text-muted">Archived accounts remain in history and cannot be used for new operations.</p>}
        {data.description && <p className="break-words text-sm text-muted">{data.description}</p>}
        <div className="grid gap-5 sm:grid-cols-2">
          <DashboardResult query={balance} label="current balance">{(result) => <AccountBalance group={data.accountGroup} amount={result.balance} />}</DashboardResult>
          {data.accountGroup !== 'CUSTOM' && <div><p className="text-xs text-muted">Opening balance</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={data.openingBalance} /></p></div>}
        </div>
        {data.accountGroup === 'CUSTOM' && <p className="text-sm text-muted">Tracking only; excluded from financial totals and financial transactions.</p>}
      </Card>
      {editing && <AccountForm account={data} onClose={() => setEditing(false)} />}
      {creating && data.status === 'ACTIVE' && data.accountGroup !== 'CUSTOM' &&
        <TransactionForm key={data.id} account={data} onClose={() => setCreating(false)} onSubmit={operation.run} />}
      {confirming && <AccountStatusDialog account={data} onClose={() => setConfirming(false)} />}
    </>}</DashboardResult>
    <Card className="overflow-hidden">
      <div className="border-b border-line px-6 py-5"><h2 className="text-lg font-semibold">Account statement</h2><p className="mt-1 text-sm text-muted">Ledger entries include corrections and reversals. Transaction IDs refer to the original records.</p></div>
      <DashboardResult query={statement} label="account statement">{(data) => <div className="p-6">
        {data.transactions.length === 0 ? <p className="text-sm text-muted">No statement entries yet.</p> :
          <ul className="divide-y divide-line">{data.transactions.map((entry) => <li key={entry.entryId} className="flex flex-wrap items-start justify-between gap-3 py-4">
            <div><p className="text-sm font-semibold">Transaction #{entry.transactionId}</p><p className="mt-1 text-xs text-muted">{entry.entryKind.replaceAll('_', ' ')} · Revision {entry.revision} · <DateDisplay value={entry.createdAt} /></p></div>
            <DashboardAmount amount={entry.signedAmount} className="break-all font-semibold" />
          </li>)}</ul>}
      </div>}</DashboardResult>
    </Card>
  </div>
}

export default AccountDetailPage
