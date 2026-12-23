import { useId, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, ChevronDown, Info, LoaderCircle, LockKeyhole, NotebookPen, ReceiptText, Wallet } from 'lucide-react'
import { getAccount } from '../../api/account.api.js'
import { getCategory } from '../../api/category.api.js'
import Button from '../../components/common/Button.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import ReferenceSelect from './ReferenceSelect.jsx'
import { fixedAccountField, transactionFormSchema, transactionPayload } from './transactionForm.js'

const transactionTypes = [
  { value: 'EXPENSE', label: 'Expense', caption: 'Money out', icon: ArrowUpRight },
  { value: 'INCOME', label: 'Income', caption: 'Money in', icon: ArrowDownLeft },
  { value: 'LEND', label: 'Lend', caption: 'They owe you', icon: ArrowUpRight },
  { value: 'BORROW', label: 'Borrow', caption: 'You owe them', icon: ArrowDownLeft },
  { value: 'TRANSFER', label: 'Transfer', caption: 'Move money', icon: ArrowLeftRight },
]

function TransactionForm({ transaction, account, onSubmit, onClose }) {
  const [pending, setPending] = useState(false)
  const [error, setMessage] = useState(null)
  const [notesOpen, setNotesOpen] = useState(Boolean(transaction?.notes))
  const formId = useId()
  const notesId = useId()
  const lock = useRef(false)
  const person = account?.accountGroup === 'PERSON'
  const initialType = transaction?.type || (person ? 'LEND' : 'EXPENSE')
  const { control, register, handleSubmit, setError, setValue, clearErrors, formState: { errors, isDirty } } = useForm({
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
  const description = useWatch({ control, name: 'description' })
  const notes = useWatch({ control, name: 'notes' })
  const selectedType = transactionTypes.find((option) => option.value === type)
  const TypeIcon = selectedType.icon
  const outgoing = ['EXPENSE', 'LEND'].includes(type)
  const moneySelected = Boolean(outgoing ? source : destination)
  const validAmount = transactionFormSchema.shape.amount.safeParse(amount).success
  const validDate = transactionFormSchema.shape.transactionDate.safeParse(date).success
  const moneyLabel = account?.accountGroup === 'MONEY' ? 'Money account' : 'Money account (optional)'
  const moneyEffect = type === 'TRANSFER'
    ? 'Moves money between the source and destination accounts.'
    : moneySelected
      ? `${outgoing ? 'Deducts from' : 'Adds to'} the selected money account.`
      : 'No money account selected. Money account balances will not change.'
  const close = () => { if (!lock.current) onClose() }
  function changeType(event) {
    const nextType = event.target.value
    if (account?.accountGroup === 'MONEY') {
      const fixed = fixedAccountField('MONEY', nextType)
      setValue('sourceAccountId', fixed === 'sourceAccountId' ? account.id : '', { shouldDirty: true })
      setValue('destinationAccountId', fixed === 'destinationAccountId' ? account.id : '', { shouldDirty: true })
    }
    setValue('categoryId', '', { shouldDirty: true })
    clearErrors(['sourceAccountId', 'destinationAccountId', 'personAccountId', 'categoryId', 'dueDate'])
  }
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
    ? <Input label={label} value={account.name} readOnly error={errors[field]?.message}
      hint="Fixed to the account you opened." endAdornment={<LockKeyhole size={16} aria-hidden="true" className="mr-3 text-muted" />} />
    : <Controller name={field} control={control} render={({ field: input }) =>
    <ReferenceSelect key={`${field}-${type}`} label={label} value={input.value} onChange={input.onChange} error={errors[field]?.message} {...props} />} />
  return <Modal open onClose={close} title={transaction ? 'Correct transaction' : 'New transaction'} wide
    footerClassName="sticky bottom-0 z-10 flex-col-reverse bg-surface pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row"
    footer={<>
      <Button variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
      <Button type="submit" form={formId} disabled={pending} className="sm:min-w-44">
        {pending ? <LoaderCircle size={17} aria-hidden="true" className="motion-safe:animate-spin" /> : <Check size={17} aria-hidden="true" />}
        {pending ? 'Saving…' : transaction ? 'Save correction' : 'Create transaction'}
      </Button>
    </>}>
    <form id={formId} data-financial-form="true" data-dirty={isDirty} className="space-y-6" noValidate aria-busy={pending} onSubmit={(event) => void handleSubmit(submit)(event)}>
      {error && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{error}</p>}
      <fieldset disabled={pending} className="min-w-0 space-y-6">
        <fieldset className="min-w-0">
          <legend className="mb-3 text-sm font-semibold">Transaction type</legend>
          <div className={`grid gap-2 ${person ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-5'}`}>
            {transactionTypes.filter((option) => !person || ['LEND', 'BORROW'].includes(option.value)).map(({ value, label, caption, icon: Icon }) =>
              <label key={value} className={`relative min-w-0 ${!person && value === 'TRANSFER' ? 'col-span-2 sm:col-span-1' : ''}`}>
                <input type="radio" value={value} {...register('type', { onChange: changeType })} className="peer sr-only" />
                <span className="motion-feedback flex h-full cursor-pointer flex-col gap-2 rounded-xl border border-line bg-surface p-3 peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-dark peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:cursor-wait peer-disabled:opacity-60 hover:border-brand/50">
                  <span className="flex items-center justify-between gap-1">
                    <Icon size={18} aria-hidden="true" />
                    {type === value && <Check size={14} aria-hidden="true" />}
                  </span>
                  <span className="text-sm font-semibold">{label}</span>
                  <span className="text-xs text-muted">{caption}</span>
                </span>
              </label>)}
          </div>
        </fieldset>
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_13rem]">
          <div className="min-w-0 space-y-5">
            <section aria-label="Amount and date" className="space-y-4 rounded-2xl border border-brand/15 bg-brand-soft/40 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-brand-dark"><TypeIcon size={17} aria-hidden="true" />{selectedType.caption}</span>
                <span className="rounded-full border border-brand/15 bg-surface px-2.5 py-1 text-xs font-semibold text-brand-dark">INR</span>
              </div>
              <Input label="Amount" inputMode="decimal" placeholder="0.00" prefix="₹" autoComplete="off" required
                className="min-h-16 text-3xl! font-semibold tracking-tight tabular-nums" {...register('amount')} error={errors.amount?.message} />
              <Input label="Transaction date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
            </section>
            <section aria-label="Accounts and category" className="space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><Wallet size={17} aria-hidden="true" className="text-brand" />Accounts & category</h3>
              {['EXPENSE', 'LEND', 'TRANSFER'].includes(type) && reference('sourceAccountId', type === 'TRANSFER' ? 'Source money account' : moneyLabel,
                { group: 'MONEY', exclude: type === 'TRANSFER' ? destination : undefined, placeholder: type === 'TRANSFER' ? 'Choose source account' : 'No money account' })}
              {type === 'TRANSFER' && <div className="flex items-center gap-2 text-xs text-muted"><ArrowDownLeft size={16} aria-hidden="true" />Transfer to</div>}
              {['INCOME', 'BORROW', 'TRANSFER'].includes(type) && reference('destinationAccountId', type === 'TRANSFER' ? 'Destination money account' : moneyLabel,
                { group: 'MONEY', exclude: type === 'TRANSFER' ? source : undefined, placeholder: type === 'TRANSFER' ? 'Choose destination account' : 'No money account' })}
              {['LEND', 'BORROW'].includes(type) && reference('personAccountId', 'Person account', { group: 'PERSON' })}
              {['EXPENSE', 'INCOME'].includes(type) && reference('categoryId', `${type === 'EXPENSE' ? 'Expense' : 'Income'} category`, { categoryType: type })}
              {['LEND', 'BORROW'].includes(type) && <Input label="Due date (optional)" type="date" {...register('dueDate')} error={errors.dueDate?.message} />}
            </section>
            <div className="space-y-3 border-t border-line pt-5">
              <Textarea label="Description" placeholder="What was this transaction for?" rows={2} className="min-h-20!" required maxLength={500}
                {...register('description')} error={errors.description?.message} />
              <button type="button" aria-expanded={notesOpen || Boolean(errors.notes)} aria-controls={notesId} onClick={() => setNotesOpen((open) => !open)}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-sm font-semibold text-brand hover:bg-brand-soft/50">
                <NotebookPen size={17} aria-hidden="true" />{notes ? 'Additional notes' : 'Add a note'}
                <span className="text-xs font-normal text-muted">Optional</span>
                <ChevronDown size={16} aria-hidden="true" className={`ml-auto ${notesOpen || errors.notes ? 'rotate-180' : ''}`} />
              </button>
              <div id={notesId} hidden={!notesOpen && !errors.notes}>
                <Textarea label="Notes (optional)" placeholder="Any extra details to remember…" maxLength={2000} {...register('notes')} error={errors.notes?.message} />
              </div>
            </div>
          </div>
          <aside aria-label="Transaction review" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-canvas md:sticky md:top-5">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold"><ReceiptText size={17} aria-hidden="true" className="text-brand" />Live preview</div>
            <div className="space-y-4 p-4">
              <div>
                <p className="text-xs text-muted">{selectedType.label} amount</p>
                <p className="mt-1 break-all text-2xl font-semibold tracking-tight">
                  {validAmount ? <DashboardAmount amount={amount} tone={type === 'EXPENSE' ? 'negative' : type === 'INCOME' ? 'positive' : 'neutral'} /> : <span className="text-muted">Not entered</span>}
                </p>
              </div>
              <dl className="space-y-3 text-sm">
                <div><dt className="text-xs text-muted">Transaction date</dt><dd className="mt-1">{validDate ? <DateDisplay value={date} /> : 'Choose a date'}</dd></div>
                {description?.trim() && <div><dt className="text-xs text-muted">Description</dt><dd className="mt-1 line-clamp-3 break-words">{description.trim()}</dd></div>}
              </dl>
              <div className="space-y-2 border-t border-line pt-4 text-xs leading-relaxed" role="status" aria-atomic="true">
                <p className="flex items-start gap-2"><Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-brand" /><span>{moneyEffect}</span></p>
                {['LEND', 'BORROW'].includes(type) && <p className="text-muted">{type === 'LEND' ? 'Records the amount the person owes you.' : 'Records the amount you owe the person.'}</p>}
              </div>
              <p className="text-xs leading-relaxed text-muted">Preview only. Balances and account availability are checked when you save.</p>
            </div>
          </aside>
        </div>
      </fieldset>
    </form>
  </Modal>
}

export default TransactionForm
