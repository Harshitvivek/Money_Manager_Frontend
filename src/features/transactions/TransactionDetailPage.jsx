import { useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import PendingTransaction from './PendingTransaction.jsx'
import TransactionForm from './TransactionForm.jsx'
import { transactionDetailOptions } from './transactionQueries.js'
import useTransactionOperation from './useTransactionOperation.js'
import { groupTransactionSourceHref, isOrdinaryTransactionType, transactionRowInfo } from './transactionTypes.js'
import { ComponentList } from '../personal/PersonalEffects.jsx'
import { useCapabilities } from '../personal/personalQueries.js'

function TransactionDetailPage() {
  const { id } = useParams()
  const transaction = useQuery(transactionDetailOptions(id))
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const [editing, setEditing] = useState(false)
  const [reversing, setReversing] = useState(false)
  const [error, setError] = useState(null)
  const lock = useRef(false)
  async function reverse() {
    if (lock.current) return
    lock.current = true
    setError(null)
    try {
      await operation.run({ kind: 'reverse', id })
      setReversing(false)
    } catch (failure) {
      setError(failure.message)
    } finally {
      lock.current = false
    }
  }
  return <div className="space-y-6">
    <Link to="/transactions" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to transactions</Link>
    <PendingTransaction operation={operation} />
    <DashboardResult query={transaction} label="transaction">{(item) => {
      const composed = ['ON_BEHALF', 'DEBT_PAYMENT'].includes(item.type)
      const groupManaged = ['GROUP_EXPENSE', 'GROUP_SETTLEMENT'].includes(item.type)
      const sourceHref = groupTransactionSourceHref(item)
      const editable = item.status === 'POSTED' && isOrdinaryTransactionType(item.type)
      const disabled = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
      return <>
        <PageHeader title={`Transaction #${item.id}`} description={`${composed || groupManaged ? transactionRowInfo(item).label : item.type.replaceAll('_', ' ')} · Revision ${item.revision}`}
          actions={editable && <><Button variant="secondary" disabled={disabled} onClick={() => setEditing(true)}>Correct</Button><Button variant="secondary" disabled={disabled} onClick={() => { setError(null); setReversing(true) }}>Reverse</Button></>} />
        <Card className="space-y-5 p-6">
          <Badge>{item.status === 'POSTED' ? 'Posted' : 'Reversed'}</Badge>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><p className="text-xs text-muted">Amount</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={item.amount} tone={item.type === 'INCOME' ? 'positive' : item.type === 'EXPENSE' ? 'negative' : 'neutral'} /></p></div>
            <div><p className="text-xs text-muted">Date</p><p className="mt-1"><DateDisplay value={item.transactionDate} /></p></div>
            {item.sourceAccountId && <div><p className="text-xs text-muted">Source account</p><Link className="text-brand" to={`/accounts/${item.sourceAccountId}`}>Account #{item.sourceAccountId}</Link></div>}
            {item.destinationAccountId && <div><p className="text-xs text-muted">Destination account</p><Link className="text-brand" to={`/accounts/${item.destinationAccountId}`}>Account #{item.destinationAccountId}</Link></div>}
            {item.personAccountId && <div><p className="text-xs text-muted">Person account</p><Link className="text-brand" to={`/accounts/${item.personAccountId}`}>Account #{item.personAccountId}</Link></div>}
            {item.categoryId && <div><p className="text-xs text-muted">Category</p><p>Category #{item.categoryId}</p></div>}
            {item.dueDate && <div><p className="text-xs text-muted">Due date</p><DateDisplay value={item.dueDate} /></div>}
          </div>
          {item.description && <div><p className="text-xs text-muted">Description</p><p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p></div>}
          {item.notes && <div><p className="text-xs text-muted">Notes</p><p className="mt-1 whitespace-pre-wrap break-words">{item.notes}</p></div>}
          {item.type.startsWith('REPAYMENT_') && <p className="text-sm text-muted">Repayments are managed separately, not as income or expenses.</p>}
          {groupManaged && <div className="space-y-2 text-sm">
            <p className="text-muted">This entry is managed through its group source and private reconciliation, not by generic transaction correction or reversal.</p>
            {sourceHref && capabilities.data?.groupIdentity === true && <Link className="inline-block font-semibold text-brand" to={sourceHref}>Open group source</Link>}
          </div>}
          {composed && item.components && <div className="space-y-2">
            <h2 className="font-semibold">Effects</h2>
            <ComponentList components={item.components} settlement={item.type === 'DEBT_PAYMENT'} />
            <p className="text-sm text-muted">{item.type === 'ON_BEHALF' ? 'Corrections and reversal are made on the payment on behalf so all effects change together.' : 'Debt settlements are not income or expenses and cannot be edited.'}</p>
            {item.operationId && <Link className="inline-block text-sm font-semibold text-brand" to={`/personal-operations/${item.operationId}`}>{item.type === 'ON_BEHALF' ? 'Open payment on behalf' : 'Open original payment on behalf'}</Link>}
          </div>}
          {['LEND', 'BORROW'].includes(item.type) && <Link className="inline-block text-sm font-semibold text-brand" to={`/repayments/loan/${item.id}`}>View repayment history</Link>}
        </Card>
        <AnimatePresence>
        {editing && <TransactionForm key="edit" transaction={item} onClose={() => setEditing(false)} onSubmit={operation.run} />}
        {reversing && <ConfirmDialog key="reverse" open onClose={() => { if (!lock.current) setReversing(false) }} onConfirm={() => void reverse()} pending={operation.busy}
          title="Reverse transaction?" confirmLabel={operation.busy ? 'Reversing…' : 'Reverse transaction'} destructive>
          <p>Reversal creates compensating ledger entries and preserves this transaction in history. The backend checks available balances and dependencies.</p>
          {error && <p role="alert" className="mt-3 text-negative">{error}</p>}
        </ConfirmDialog>}
        </AnimatePresence>
      </>
    }}</DashboardResult>
  </div>
}

export default TransactionDetailPage
