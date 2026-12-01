import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { cx } from '../../components/common/styles.js'
import { absoluteCurrency, isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { AccountName, CategoryName } from './PersonalEffects.jsx'
import { personEffect, signedTone } from './personalFormat.js'
import { capabilitiesOptions, operationPreviewOptions } from './personalQueries.js'

function useDebounced(value, delay) {
  const [current, setCurrent] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setCurrent(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return current
}

function Note({ children, alert = false }) {
  return <p role={alert ? 'alert' : undefined} className={cx('rounded-xl bg-canvas p-4 text-sm', alert ? 'text-negative' : 'text-muted')}>{children}</p>
}

function Outstanding({ amount }) {
  return <span>{personEffect(amount)}{!isZeroCurrency(amount) && <> <DashboardAmount amount={absoluteCurrency(amount)} tone={signedTone(amount)} /></>}</span>
}

function Row({ label, children }) {
  return <div className="flex flex-wrap justify-between gap-x-3 gap-y-1"><span className="min-w-0 text-muted">{label}</span><span className="break-all text-right font-semibold">{children}</span></div>
}

function Effects({ preview }) {
  const ownChanged = preview.previousOwnExpenseAmount !== null
  return <>
    <Row label="My expense">{ownChanged && <><DashboardAmount amount={preview.previousOwnExpenseAmount} tone="neutral" /> → </>}
      <DashboardAmount amount={preview.ownExpenseAmount} tone="neutral" /></Row>
    {preview.expenseCategoryId && <Row label="Category"><CategoryName id={preview.expenseCategoryId} /></Row>}
    {preview.moneyEffects.length === 0
      ? <Row label="Money accounts">No money moves</Row>
      : preview.moneyEffects.map((effect) => <div key={effect.accountId} className="space-y-1 border-t border-line pt-2">
        <Row label={<AccountName id={effect.accountId} />}><DashboardAmount amount={effect.change} tone={signedTone(effect.change)} /></Row>
        <p className="text-xs text-muted">Balance <DashboardAmount amount={effect.balanceBefore} tone="neutral" /> → <DashboardAmount amount={effect.balanceAfter} tone="neutral" /></p>
        {!effect.sufficient && <p className="text-xs text-negative">Not enough balance: this account would go below zero, so saving will be rejected.</p>}
      </div>)}
    {preview.debtEffects.map((effect) => <div key={`${effect.personAccountId}-${effect.debtRef}`} className="space-y-1 border-t border-line pt-2">
      <Row label={<><AccountName id={effect.personAccountId} />{!effect.debtRef && ' · new debt'}</>}>
        <DashboardAmount amount={effect.change} tone={signedTone(effect.change)} /></Row>
      <p className="text-xs text-muted"><Outstanding amount={effect.outstandingBefore} /> → <Outstanding amount={effect.outstandingAfter} /></p>
    </div>)}
  </>
}

/**
 * Shows the backend-calculated effects of a create, correction or reversal request. No financial arithmetic is done
 * here; when the backend does not advertise previews nothing is estimated.
 */
function OperationPreview({ request, delay = 400 }) {
  const key = request ? JSON.stringify(request) : null
  const settledKey = useDebounced(key, delay)
  const settled = useMemo(() => (settledKey ? JSON.parse(settledKey) : null), [settledKey])
  const capabilities = useQuery(capabilitiesOptions())
  const available = capabilities.data?.personalOperationPreview === true
  const query = useQuery({ ...operationPreviewOptions(settled), enabled: available && Boolean(settled), placeholderData: keepPreviousData })

  if (capabilities.isPending) return <Note>Checking whether effects can be previewed…</Note>
  if (!available) return <Note>An effects preview is not available from this server. The exact effects are shown after saving.</Note>
  if (!request) return <Note>Complete the required fields to preview the effects.</Note>
  if (query.isError) {
    const details = [...new Set(Object.values(query.error.errors || {}).filter((value) => typeof value === 'string'))]
    return <Note alert>Cannot preview: {query.error.message}{details.length > 0 && ` ${details.join(' ')}`}</Note>
  }
  if (!query.data) return <Note>Calculating effects…</Note>
  const stale = key !== settledKey || query.isPlaceholderData
  const preview = query.data
  return <section aria-label="Effects preview" aria-busy={stale || query.isFetching} className={cx('space-y-2 rounded-xl bg-canvas p-4 text-sm', stale && 'opacity-60')}>
    <h3 className="font-semibold">Effects preview</h3>
    <Effects preview={preview} />
    {!preview.sufficientFunds && <p role="alert" className="font-semibold text-negative">Saving will be rejected for insufficient balance.</p>}
    <p className="text-xs text-muted">Calculated by the server from current balances; nothing is saved yet and amounts are checked again when saving. Nothing counts as income.</p>
  </section>
}

export default OperationPreview
