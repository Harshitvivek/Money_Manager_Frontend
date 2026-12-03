import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { getAccount } from '../../api/account.api.js'
import { getCategory } from '../../api/category.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import ReferenceSelect from './ReferenceSelect.jsx'
import { fixedAccountField, transactionFormSchema, transactionPayload } from './transactionForm.js'

function TransactionForm({ transaction, account, onSubmit, onClose }) {
  const [pending, setPending] = useState(false)
  const [error, setMessage] = useState(null)
  const lock = useRef(false)
  const person = account?.accountGroup === 'PERSON'
  const initialType = transaction?.type || (person ? 'LEND' : 'EXPENSE')
  const { control, register, handleSubmit, setError, setValue, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      type: initialType, amount: transaction?.amount || '',
      transactionDate: transaction?.transactionDate || new Date().toISOString().slice(0, 10),
      sourceAccountId: transaction?.sourceAccountId || '', destinationAccountId: transaction?.destinationAccountId || '',
      personAccountId: transaction?.personAccountId || '', categoryId: transaction?.categoryId || '',
      dueDate: transaction?.dueDate || '', description: transaction?.description || '', notes: transaction?.notes || '',
      ...(account && { [fixedAccountField(account.accountGroup, initialType)]: account.id }),
    },
  })
  const type = useWatch({ control, name: 'type' })
  const source = useWatch({ control, name: 'sourceAccountId' })
  const destination = useWatch({ control, name: 'destinationAccountId' })
  const amount = useWatch({ control, name: 'amount' })
  const date = useWatch({ control, name: 'transactionDate' })
  const close = () => { if (!lock.current) onClose() }
  async function submit(values) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage(null)
    const body = transactionPayload(values)
    let writing = false
    try {
      const fields = ['sourceAccountId', 'destinationAccountId', 'personAccountId'].filter((field) => body[field])
      const refs = await Promise.all(fields.map((field) => getAccount(body[field])))
      let invalid = false
      refs.forEach((account, index) => {
        const field = fields[index]
        if (account.id !== body[field] || account.status !== 'ACTIVE' || account.accountGroup !== (field === 'personAccountId' ? 'PERSON' : 'MONEY')) {
          setError(field, { type: 'server', message: 'Select an active account of the required group.' })
          invalid = true
        }
      })
      if (body.categoryId) {
        const category = await getCategory(body.categoryId)
        if (category.id !== body.categoryId || category.status !== 'ACTIVE' || category.type !== body.type) {
          setError('categoryId', { type: 'server', message: 'Select an active category matching the transaction type.' })
          invalid = true
        }
      }
      if (invalid) return
      writing = true
      await onSubmit(transaction ? { kind: 'update', id: transaction.id, payload: body } : { kind: 'create', payload: body })
      onClose()
    } catch (failure) {
      if (failure.errors && typeof failure.errors === 'object' && !Array.isArray(failure.errors)) {
        Object.entries(failure.errors).forEach(([field, message]) => {
          if (['type', 'amount', 'transactionDate', 'sourceAccountId', 'destinationAccountId', 'personAccountId', 'categoryId', 'dueDate', 'description', 'notes'].includes(field) && typeof message === 'string') setError(field, { type: 'server', message })
        })
      }
      setMessage(`${failure.message}${writing ? ' If the outcome is uncertain, close this form and retry the saved operation shown on the page.' : ''}`)
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  const reference = (field, label, props) => field === fixedAccountField(account?.accountGroup, type)
    ? <Input label={label} value={account.name} readOnly error={errors[field]?.message} />
    : <Controller name={field} control={control} render={({ field: input }) =>
    <ReferenceSelect key={`${field}-${type}`} label={label} value={input.value} onChange={input.onChange} error={errors[field]?.message} {...props} />} />
  return <Modal open onClose={close} title={transaction ? 'Correct transaction' : 'New transaction'} wide>
    <form data-financial-form="true" data-dirty={isDirty} className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_14rem]" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      <div className="min-w-0 space-y-4">
      {error && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{error}</p>}
      <Select label="Transaction type" {...register('type', { onChange: (event) => {
        if (account?.accountGroup === 'MONEY') {
          const fixed = fixedAccountField('MONEY', event.target.value)
          setValue('sourceAccountId', fixed === 'sourceAccountId' ? account.id : '')
          setValue('destinationAccountId', fixed === 'destinationAccountId' ? account.id : '')
        }
        setValue('categoryId', '')
      } })} error={errors.type?.message}>
        {!person && <><option value="EXPENSE">Expense</option><option value="INCOME">Income</option></>}<option value="LEND">Lend</option><option value="BORROW">Borrow</option>{!person && <option value="TRANSFER">Transfer</option>}
      </Select>
      <Input label="Amount" inputMode="decimal" required {...register('amount')} error={errors.amount?.message} />
      <Input label="Transaction date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      {['EXPENSE', 'LEND', 'TRANSFER'].includes(type) && reference('sourceAccountId', type === 'TRANSFER' ? 'Source money account' : 'Money account', { group: 'MONEY', exclude: type === 'TRANSFER' ? destination : undefined })}
      {['INCOME', 'BORROW', 'TRANSFER'].includes(type) && reference('destinationAccountId', type === 'TRANSFER' ? 'Destination money account' : 'Money account', { group: 'MONEY', exclude: type === 'TRANSFER' ? source : undefined })}
      {['LEND', 'BORROW'].includes(type) && reference('personAccountId', 'Person account', { group: 'PERSON' })}
      {['EXPENSE', 'INCOME'].includes(type) && reference('categoryId', `${type === 'EXPENSE' ? 'Expense' : 'Income'} category`, { categoryType: type })}
      {['LEND', 'BORROW'].includes(type) && <Input label="Due date (optional)" type="date" {...register('dueDate')} error={errors.dueDate?.message} />}
      <Textarea label="Description" required maxLength={500} {...register('description')} error={errors.description?.message} />
      <Textarea label="Notes (optional)" maxLength={2000} {...register('notes')} error={errors.notes?.message} />
      <div className="flex flex-wrap justify-end gap-3"><Button variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : transaction ? 'Save correction' : 'Create transaction'}</Button></div>
      </div>
      <aside aria-label="Transaction review" className="hidden min-w-0 rounded-xl bg-canvas p-4 text-sm md:block">
        <h3 className="font-semibold">Review details</h3>
        <dl className="mt-4 space-y-3">
          <div><dt className="text-muted">Type</dt><dd className="mt-1 break-words font-medium">{type.replaceAll('_', ' ').toLowerCase()}</dd></div>
          <div><dt className="text-muted">Amount entered</dt><dd className="mt-1 break-all font-medium">{amount || 'Not entered'}</dd></div>
          <div><dt className="text-muted">Date</dt><dd className="mt-1 break-words font-medium">{date || 'Not entered'}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted">The server validates the transaction when you submit it.</p>
      </aside>
    </form>
  </Modal>
}

export default TransactionForm
