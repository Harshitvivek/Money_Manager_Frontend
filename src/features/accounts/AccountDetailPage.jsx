import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { getAccount, getAccountBalance } from '../../api/account.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import AccountActivity from './AccountActivity.jsx'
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
  const [showActivity, setShowActivity] = useState(false)
  const operation = useTransactionOperation()
  const account = useQuery({ queryKey: accountKeys.detail(id), queryFn: ({ signal }) => getAccount(id, { signal }), retry: 1 })
  const balance = useQuery({ queryKey: accountKeys.balance(id), queryFn: ({ signal }) => getAccountBalance(id, { signal }), retry: 1 })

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
      <AnimatePresence>
      {editing && <AccountForm key="edit" account={data} onClose={() => setEditing(false)} />}
      {creating && data.status === 'ACTIVE' && data.accountGroup !== 'CUSTOM' &&
        <TransactionForm key={data.id} account={data} onClose={() => setCreating(false)} onSubmit={operation.run} />}
      {confirming && <AccountStatusDialog key="status" account={data} onClose={() => setConfirming(false)} />}
      </AnimatePresence>
    </>}</DashboardResult>
    {showActivity
      ? <AccountActivity accountId={id} accountGroup={account.data?.accountGroup} />
      : <Card className="p-5"><h2 className="text-lg font-semibold">Statement and activity</h2>
        <p className="mt-1 text-sm text-muted">Load dated entries and balances for a selected period.</p>
        <Button className="mt-4" variant="secondary" onClick={() => setShowActivity(true)}>Open statement</Button></Card>}
  </div>
}

export default AccountDetailPage
