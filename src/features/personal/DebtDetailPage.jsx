import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useParams } from 'react-router-dom'
import { debtRefPattern } from '../../api/personal.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { absoluteCurrency, isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import DebtPaymentForm from './DebtPaymentForm.jsx'
import { debtEventLabels, personEffect, signedTone } from './personalFormat.js'
import { capabilitiesOptions, personalDebtOptions } from './personalQueries.js'

function DebtDetail({ debtRef }) {
  const query = useQuery(personalDebtOptions(debtRef))
  const capabilities = useQuery(capabilitiesOptions())
  const operation = useTransactionOperation()
  const [paying, setPaying] = useState(false)
  const disabled = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  return <div className="space-y-6">
    <Link to="/repayments" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to repayments</Link>
    <PendingTransaction operation={operation} />
    <DashboardResult query={query} label="debt">{({ debt, history }) => {
      const open = !isZeroCurrency(debt.signedOutstanding)
      const payable = open && debt.originKind === 'DIRECT' && capabilities.data?.personalDebtPayments === true
      return <>
        <PageHeader title={debt.personAccountName} description={`${personEffect(debt.signedOutstanding)} · ${debt.debtRef}`}
          actions={payable && <Button disabled={disabled} onClick={() => setPaying(true)}>Record settlement</Button>} />
        <Card className="space-y-5 p-6">
          <Badge variant={signedTone(debt.signedOutstanding)}>{open ? 'Open' : 'Settled'}</Badge>
          <div className="grid gap-5 sm:grid-cols-3">
            <div><p className="text-xs text-muted">Original amount</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={debt.amount} tone="neutral" /></p></div>
            <div><p className="text-xs text-muted">Outstanding</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={absoluteCurrency(debt.signedOutstanding)} tone={signedTone(debt.signedOutstanding)} /></p></div>
            <div><p className="text-xs text-muted">Date</p><p className="mt-1"><DateDisplay value={debt.transactionDate} /></p></div>
          </div>
          {debt.originKind === 'GROUP' && <p className="text-sm text-muted">Group balances are settled from the group, not here.</p>}
          {debt.operationId && <Link className="inline-block text-sm font-semibold text-brand" to={`/personal-operations/${debt.operationId}`}>View original payment on behalf</Link>}
        </Card>
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">History</h2>
          <ol className="divide-y divide-line">{history.map((event, index) => <li key={`${event.positionRevision}-${index}`} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{debtEventLabels[event.eventKind]}</p>
              <p className="mt-1 text-muted"><DateDisplay value={event.effectiveDate} />{event.transactionId && <> · <Link className="text-brand" to={`/transactions/${event.transactionId}`}>Transaction #{event.transactionId}</Link></>}</p>
            </div>
            <DashboardAmount amount={event.signedAmount} tone={signedTone(event.signedAmount)} className="max-w-[50%] break-all font-semibold" />
          </li>)}</ol>
          <p className="text-xs text-muted">Positive amounts increase what they owe you; negative amounts increase what you owe them or record money settled. Payments cannot be edited; corrections to the original add adjustments.</p>
        </Card>
        {paying && <DebtPaymentForm debt={debt} onClose={() => setPaying(false)} onSubmit={operation.run} />}
      </>
    }}</DashboardResult>
  </div>
}

function DebtDetailPage() {
  const { debtRef } = useParams()
  if (!debtRefPattern.test(debtRef || '')) return <ErrorState title="Debt not found" description="This debt reference is not valid." />
  if (debtRef.startsWith('loan:')) return <Navigate to={`/repayments/loan/${debtRef.slice(5)}`} replace />
  return <DebtDetail key={debtRef} debtRef={debtRef} />
}

export default DebtDetailPage
