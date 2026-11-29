import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { getAccount } from '../../api/account.api.js'
import { compareCurrency, isZeroCurrency } from '../../utils/currency.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import ReferenceSelect from '../transactions/ReferenceSelect.jsx'
import { getCurrentLoan, outstandingOptions, repaymentKeys } from './repaymentQueries.js'
import { repaymentFormSchema, repaymentPayload } from './repaymentForm.js'

function RepaymentForm({ initialLoan, onSubmit, onClose }) {
  const client = useQueryClient()
  const [selected, setSelected] = useState(initialLoan || null)
  const [page, setPage] = useState(0)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  const { register, control, handleSubmit, setValue, setError, formState: { errors } } = useForm({
    resolver: zodResolver(repaymentFormSchema),
    defaultValues: {
      originalTransactionId: initialLoan?.originalTransactionId || '', accountId: '', amount: '',
      transactionDate: new Date().toISOString().slice(0, 10), description: '',
    },
  })
  const list = useQuery(outstandingOptions({ page, size: 20 }))
  const loan = useQuery({
    queryKey: repaymentKeys.loan(selected?.originalTransactionId || ''),
    queryFn: ({ signal }) => getCurrentLoan(selected, signal),
    enabled: Boolean(selected), retry: 1,
  })
  const choices = (list.data?.items || []).filter((item) => item.status !== 'FULLY_REPAID' && !isZeroCurrency(item.remainingAmount))
  const close = () => { if (!lock.current) onClose() }
  async function submit(values) {
    if (lock.current) return
    if (!selected || values.originalTransactionId !== selected.originalTransactionId) {
      setError('originalTransactionId', { type: 'validate', message: 'Select an outstanding loan.' })
      return
    }
    lock.current = true
    setPending(true)
    setMessage(null)
    let writing = false
    try {
      const current = await getCurrentLoan(selected)
      client.setQueryData(repaymentKeys.loan(current.originalTransactionId), current)
      if (current.status === 'FULLY_REPAID' || compareCurrency(current.remainingAmount, '0') <= 0) {
        setError('originalTransactionId', { type: 'validate', message: 'This loan is fully repaid.' })
        return
      }
      if (compareCurrency(values.amount, current.remainingAmount) > 0) {
        setError('amount', { type: 'validate', message: 'Amount cannot exceed the current outstanding amount.' })
        return
      }
      const [money, person] = await Promise.all([getAccount(values.accountId), getAccount(current.personAccountId)])
      if (money.id !== values.accountId || money.accountGroup !== 'MONEY' || money.status !== 'ACTIVE') {
        setError('accountId', { type: 'validate', message: 'Select an active money account.' })
        return
      }
      if (person.id !== current.personAccountId || person.accountGroup !== 'PERSON' || person.status !== 'ACTIVE') {
        setError('originalTransactionId', { type: 'validate', message: 'The person account is unavailable or archived.' })
        return
      }
      writing = true
      await onSubmit({ kind: 'repayment', payload: repaymentPayload(values) })
      onClose()
    } catch (error) {
      if (error.errors && typeof error.errors === 'object' && !Array.isArray(error.errors)) {
        Object.entries(error.errors).forEach(([field, text]) => {
          if (['originalTransactionId', 'accountId', 'amount', 'transactionDate', 'description'].includes(field) && typeof text === 'string') setError(field, { type: 'server', message: text })
        })
      }
      setMessage(`${error.message}${writing ? ' If the outcome is uncertain, close this form and retry the saved operation shown on the page.' : ''}`)
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  return <Modal open onClose={close} title="Add repayment">
    <form className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
      <Select label="Original loan" value={selected?.originalTransactionId || ''} error={errors.originalTransactionId?.message} disabled={list.isPending || list.isError}
        onChange={(event) => {
          const item = choices.find((entry) => entry.originalTransactionId === event.target.value) || null
          setSelected(item)
          setValue('originalTransactionId', item?.originalTransactionId || '', { shouldValidate: true })
        }}>
        <option value="">Select an outstanding loan</option>
        {selected && !choices.some((item) => item.originalTransactionId === selected.originalTransactionId) &&
          <option value={selected.originalTransactionId}>{selected.personAccountName} · loan #{selected.originalTransactionId}</option>}
        {choices.map((item) => <option key={item.originalTransactionId} value={item.originalTransactionId}>{item.personAccountName} · {item.type === 'LEND' ? 'To receive' : 'To pay'} · #{item.originalTransactionId}</option>)}
      </Select>
      {list.isError && <p role="alert" className="text-sm text-negative">{list.error.message} <button type="button" className="underline" onClick={() => void list.refetch()}>Retry</button></p>}
      {list.data && list.data.totalPages > 1 && <div className="flex items-center gap-2 text-xs text-muted">
        <Button variant="secondary" disabled={page === 0} onClick={() => setPage((old) => old - 1)}>Previous loans</Button>
        <span>{page + 1} / {list.data.totalPages}</span>
        <Button variant="secondary" disabled={page + 1 >= list.data.totalPages} onClick={() => setPage((old) => old + 1)}>Next loans</Button>
      </div>}
      {selected && <DashboardResult query={loan} label="current outstanding amount">{(data) => <div className="rounded-xl bg-canvas p-4 text-sm">
        <p>{data.personAccountName} · {data.type === 'LEND' ? 'Money to receive' : 'Money to pay'}</p>
        <p className="mt-1">Current outstanding: <DashboardAmount amount={data.remainingAmount} className="font-semibold" /></p>
        {data.status === 'FULLY_REPAID' && <p className="mt-1 text-negative">This loan is fully repaid.</p>}
      </div>}</DashboardResult>}
      <Controller name="accountId" control={control} render={({ field }) =>
        <ReferenceSelect label="Money account" value={field.value} onChange={field.onChange} error={errors.accountId?.message} group="MONEY" />} />
      <Input label="Amount" inputMode="decimal" required {...register('amount')} error={errors.amount?.message} />
      <Input label="Repayment date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      <Textarea label="Description (optional)" maxLength={500} {...register('description')} error={errors.description?.message} />
      <div className="flex flex-wrap justify-end gap-3"><Button variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending || !selected || loan.isPending || loan.isError || loan.data?.status === 'FULLY_REPAID'}>{pending ? 'Saving…' : 'Add repayment'}</Button></div>
    </form>
  </Modal>
}

export default RepaymentForm
