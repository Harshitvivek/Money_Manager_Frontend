import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { getPersonalDebtSummary } from '../../api/personal.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import { absoluteCurrency, compareCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import ReferenceSelect from '../transactions/ReferenceSelect.jsx'
import { debtPaymentDirection, debtPaymentFormSchema, debtPaymentPayload, remainingAfterPayment } from './debtPaymentForm.js'
import { personalKeys } from './personalQueries.js'

const fields = ['moneyAccountId', 'amount', 'transactionDate', 'description']

function DebtPaymentForm({ debt, onSubmit, onClose }) {
  const client = useQueryClient()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  const outstanding = absoluteCurrency(debt.signedOutstanding)
  const direction = debtPaymentDirection(debt.signedOutstanding)
  const { control, register, handleSubmit, setError, setValue, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(debtPaymentFormSchema),
    defaultValues: { moneyAccountId: '', amount: '', transactionDate: new Date().toISOString().slice(0, 10), description: '' },
  })
  const amount = useWatch({ control, name: 'amount' })
  const remaining = remainingAfterPayment(debt.signedOutstanding, amount || '')
  const close = () => { if (!lock.current) onClose() }

  async function submit(values) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage(null)
    let writing = false
    try {
      const current = await getPersonalDebtSummary(debt.debtRef)
      if (current.revision !== debt.revision || compareCurrency(current.signedOutstanding, debt.signedOutstanding) !== 0) {
        void client.invalidateQueries({ queryKey: personalKeys.all })
        setMessage('This debt changed since it was loaded. Close the form and review the current outstanding amount.')
        return
      }
      if (compareCurrency(values.amount, outstanding) > 0) {
        setError('amount', { type: 'validate', message: 'Amount cannot exceed the current outstanding amount.' })
        return
      }
      writing = true
      await onSubmit(debtPaymentPayload(current, values))
      onClose()
    } catch (failure) {
      if (failure.errors && typeof failure.errors === 'object' && !Array.isArray(failure.errors)) {
        Object.entries(failure.errors).forEach(([field, text]) => {
          if (fields.includes(field) && typeof text === 'string') setError(field, { type: 'server', message: text })
        })
      }
      setMessage(`${failure.message}${writing && (!failure.status || failure.status >= 500) ? ' If the outcome is uncertain, close this form and retry the saved operation shown on the page.' : ''}`)
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  return <Modal open onClose={close} title="Record debt settlement">
    <form data-financial-form="true" data-dirty={isDirty} className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
      <div className="rounded-xl bg-canvas p-4 text-sm">
        <p className="break-words">{debt.personAccountName} · {direction === 'RECEIVED' ? 'They owe you' : 'You owe them'}</p>
        <p className="mt-1">Current outstanding: <DashboardAmount amount={outstanding} tone="neutral" className="font-semibold" /></p>
        <p className="mt-1 text-muted">{direction === 'RECEIVED' ? 'The money account you choose will increase.' : 'The money account you choose will decrease.'} This is not income or an expense.</p>
      </div>
      <Controller name="moneyAccountId" control={control} render={({ field }) =>
        <ReferenceSelect label={direction === 'RECEIVED' ? 'Received into' : 'Paid from'} value={field.value} onChange={field.onChange} error={errors.moneyAccountId?.message} group="MONEY" />} />
      <Input label="Amount" inputMode="decimal" required {...register('amount')} error={errors.amount?.message}
        endAdornment={<Button variant="ghost" className="min-h-9 px-3" onClick={() => setValue('amount', outstanding, { shouldValidate: true })}>Full</Button>} />
      {remaining && <p className="text-sm text-muted">Outstanding after this payment: <DashboardAmount amount={remaining} tone="neutral" className="font-semibold" /></p>}
      <Input label="Payment date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      <Textarea label="Description (optional)" maxLength={500} {...register('description')} error={errors.description?.message} />
      <div className="flex flex-wrap justify-end gap-3"><Button variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending || !direction}>{pending ? 'Saving…' : 'Record settlement'}</Button></div>
    </form>
  </Modal>
}

export default DebtPaymentForm
