import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import { absoluteCurrency, isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import DebtPaymentForm from './DebtPaymentForm.jsx'
import { personEffect, signedTone } from './personalFormat.js'
import { useCapabilities, personalDebtsOptions } from './personalQueries.js'

const statuses = [['OPEN', 'Open'], ['SETTLED', 'Settled']]

/** Debts created by payments on behalf. Legacy loans stay in the loan list above with their own repayment flow. */
function PersonalDebtsSection({ operation }) {
  const [status, setStatus] = useState('OPEN')
  const [page, setPage] = useState(0)
  const [paying, setPaying] = useState(null)
  const capabilities = useCapabilities()
  const params = { originKind: 'DIRECT', status, page, size: 12 }
  const query = useQuery({ ...personalDebtsOptions(params), placeholderData: keepPreviousData })
  const disabled = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const canPay = capabilities.data?.personalDebtPayments === true
  return <section className="space-y-4" aria-labelledby="personal-debts-title">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 id="personal-debts-title" className="text-xl font-semibold">Payments on behalf</h2>
        <p className="mt-1 text-sm text-muted">Amounts owed because someone paid for you or you paid for someone. These are not cash loans.</p></div>
      <div className="flex gap-2" role="group" aria-label="Debt status">{statuses.map(([value, label]) => <Button key={value}
        variant={status === value ? 'primary' : 'secondary'} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(0) }}>{label}</Button>)}</div>
    </div>
    <DashboardResult query={query} label="payments on behalf debts">{(data) => <div className="space-y-4">
      {data.items.length === 0 ? <Card><EmptyState title={status === 'OPEN' ? 'Nothing outstanding' : 'No settled debts'} description="Debts from payments on behalf will appear here." /></Card>
        : <div className="grid gap-4 lg:grid-cols-2">{data.items.map((debt) => <Card key={debt.debtRef} className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><h3 className="break-words font-semibold">{debt.personAccountName}</h3><p className="mt-1 text-sm text-muted">{personEffect(debt.signedOutstanding)}</p></div>
            <Badge variant={isZeroCurrency(debt.signedOutstanding) ? 'neutral' : signedTone(debt.signedOutstanding)}>{debt.direction === 'SETTLED' ? 'Settled' : 'Open'}</Badge>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-muted">Original amount</p><DashboardAmount amount={debt.amount} tone="neutral" className="break-all font-semibold" /></div>
            <div><p className="text-muted">Outstanding</p><DashboardAmount amount={absoluteCurrency(debt.signedOutstanding)} tone={signedTone(debt.signedOutstanding)} className="break-all font-semibold" /></div>
          </div>
          <p className="text-sm text-muted">Date <DateDisplay value={debt.transactionDate} /></p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link className="font-semibold text-brand" to={`/repayments/debts/${debt.debtRef}`}>Details and history</Link>
            {debt.operationId && <Link className="font-semibold text-brand" to={`/personal-operations/${debt.operationId}`}>Original payment</Link>}
            {canPay && !isZeroCurrency(debt.signedOutstanding) && <Button variant="secondary" disabled={disabled} onClick={() => setPaying(debt)}>Record settlement</Button>}
          </div>
        </Card>)}</div>}
      {data.totalPages > 1 && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(value) => setPage(value - 1)} />}
    </div>}</DashboardResult>
    <AnimatePresence>{paying && <DebtPaymentForm key="payment" debt={paying} onClose={() => setPaying(null)} onSubmit={operation.run} />}</AnimatePresence>
  </section>
}

export default PersonalDebtsSection
