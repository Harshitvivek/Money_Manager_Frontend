import { useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { absoluteCurrency, isCurrencyAmount } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import PersonalOperationForm from './PersonalOperationForm.jsx'
import { AccountName, ComponentList } from './PersonalEffects.jsx'
import OperationPreview from './OperationPreview.jsx'
import { operationModeLabels, personEffect, signedTone } from './personalFormat.js'
import { useCapabilities, operationRevisionsOptions, personalOperationOptions } from './personalQueries.js'

const changeLabels = { CREATE: 'Recorded', CORRECTION: 'Corrected', REVERSAL: 'Reversed' }

function snapshotAmount(snapshot, field) {
  const value = snapshot && typeof snapshot === 'object' ? snapshot[field] : null
  return typeof value === 'string' && isCurrencyAmount(value) ? value : null
}

function RevisionHistory({ id }) {
  const query = useQuery(operationRevisionsOptions(id))
  return <Card className="space-y-4 p-6">
    <h2 className="text-lg font-semibold">Revision history</h2>
    <DashboardResult query={query} label="revision history">{(items) => <ol className="space-y-3">
      {items.map((item) => {
        const paid = snapshotAmount(item.after, 'paidAmount')
        const own = snapshotAmount(item.after, 'ownExpenseAmount')
        return <li key={item.revision} className="rounded-xl border border-line p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Revision {item.revision} · {changeLabels[item.changeKind]}</p>
            <DateDisplay value={item.createdAt} />
          </div>
          {item.reason && <p className="mt-2 whitespace-pre-wrap break-words text-muted">Reason: {item.reason}</p>}
          {item.changeKind !== 'REVERSAL' && paid && <p className="mt-2 text-muted">Amount <DashboardAmount amount={paid} tone="neutral" />
            {own && <> · my expense <DashboardAmount amount={own} tone="neutral" /></>}</p>}
        </li>
      })}
    </ol>}</DashboardResult>
    <p className="text-xs text-muted">Earlier revisions stay in history. Settled amounts are never deleted; corrections add adjustments instead.</p>
  </Card>
}

function PersonalOperationPage() {
  const { id } = useParams()
  const query = useQuery(personalOperationOptions(id))
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const [editing, setEditing] = useState(false)
  const [reversing, setReversing] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)
  const lock = useRef(false)
  const disabled = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)

  async function reverse(item) {
    if (lock.current) return
    if (!reason.trim()) { setError('Explain why this is being reversed.'); return }
    lock.current = true
    setError(null)
    try {
      await operation.run({ kind: 'personal-reverse', id: item.operationId, payload: { expectedRevision: item.revision, reason: reason.trim() } })
      setReversing(false)
    } catch (failure) {
      setError(failure.errorCode === 'REVISION_CONFLICT' ? `${failure.message} Reload this page before trying again.` : failure.message)
    } finally {
      lock.current = false
    }
  }

  return <div className="space-y-6">
    <Link to="/transactions" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to transactions</Link>
    <PendingTransaction operation={operation} />
    <DashboardResult query={query} label="payment on behalf">{(item) => {
      const posted = item.status === 'POSTED'
      return <>
        <PageHeader title={operationModeLabels[item.kind]} description={`Payment on behalf #${item.operationId} · Revision ${item.revision}`}
          actions={posted && <>
            {capabilities.data?.personalExpenseOperations && <Button variant="secondary" disabled={disabled} onClick={() => setEditing(true)}>Correct</Button>}
            <Button variant="secondary" disabled={disabled} onClick={() => { setError(null); setReason(''); setReversing(true) }}>Reverse</Button>
          </>} />
        <Card className="space-y-5 p-6">
          <Badge>{posted ? 'Posted' : 'Reversed'}</Badge>
          <div className="grid gap-5 sm:grid-cols-3">
            <div><p className="text-xs text-muted">{item.kind === 'OTHER_PAID_FOR_ME' ? 'My share (paid by someone else)' : 'Amount I paid'}</p>
              <p className="mt-1 break-all font-semibold"><DashboardAmount amount={item.paidAmount} tone="neutral" /></p></div>
            <div><p className="text-xs text-muted">My expense</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={item.ownExpenseAmount} tone="neutral" /></p></div>
            <div><p className="text-xs text-muted">Date</p><p className="mt-1"><DateDisplay value={item.transactionDate} /></p></div>
          </div>
          {item.description && <div><p className="text-xs text-muted">Description</p><p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p></div>}
          <div className="space-y-2"><h2 className="font-semibold">Effects</h2><ComponentList components={item.components} /></div>
          <Link className="inline-block text-sm font-semibold text-brand" to={`/transactions/${item.transactionId}`}>Ledger transaction #{item.transactionId}</Link>
        </Card>
        {item.debts.length > 0 && <Card className="space-y-3 p-6">
          <h2 className="text-lg font-semibold">Debts from this payment</h2>
          <p className="mt-1 text-sm text-muted">Current outstanding after settlements and adjustments.</p>
          <ul className="divide-y divide-line">{item.debts.map((debt) => <li key={debt.debtRef} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0"><AccountName id={debt.personAccountId} /><p className="mt-1 text-muted">{personEffect(debt.signedOutstanding)}</p></div>
            <div className="flex items-center gap-3"><DashboardAmount amount={absoluteCurrency(debt.signedOutstanding)} tone={signedTone(debt.signedOutstanding)} className="break-all font-semibold" />
              <Link className="font-semibold text-brand" to={`/repayments/debts/${debt.debtRef}`}>Details</Link></div>
          </li>)}</ul>
        </Card>}
        <RevisionHistory id={item.operationId} />
        <AnimatePresence>
        {editing && <PersonalOperationForm key="edit" operation={item} onClose={() => setEditing(false)} onSubmit={operation.run} />}
        {reversing && <ConfirmDialog key="reverse" open onClose={() => { if (!lock.current) setReversing(false) }} onConfirm={() => void reverse(item)} pending={operation.busy}
          title="Reverse payment on behalf?" confirmLabel={operation.busy ? 'Reversing…' : 'Reverse'} destructive>
          <p>Reversal undoes the money, expense and debt effects with compensating entries. Settlements already recorded are kept; any amount already settled becomes an adjustment to settle back.</p>
          <div className="mt-3"><OperationPreview request={{ kind: 'personal-reverse', id: item.operationId, payload: { expectedRevision: item.revision } }} delay={0} /></div>
          <div className="mt-3"><Textarea label="Reason" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
          {error && <p role="alert" className="mt-3 text-negative">{error}</p>}
        </ConfirmDialog>}
        </AnimatePresence>
      </>
    }}</DashboardResult>
  </div>
}

export default PersonalOperationPage
