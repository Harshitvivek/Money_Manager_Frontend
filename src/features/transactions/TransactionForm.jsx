import { useId, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueries } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { ArrowDown, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, ChevronDown, Ellipsis, FileText, Info, LoaderCircle, LockKeyhole, NotebookPen, ReceiptText, Tag, Wallet } from 'lucide-react'
import { getAccount } from '../../api/account.api.js'
import { getCategory } from '../../api/category.api.js'
import Button from '../../components/common/Button.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Modal from '../../components/common/Modal.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { accountKeys } from '../accounts/accountKeys.js'
import { formatCurrency } from '../../utils/currency.js'
import ReferenceSelect from './ReferenceSelect.jsx'
import { fixedAccountField, transactionFormSchema, transactionPayload } from './transactionForm.js'
import './transactionForm.css'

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
  const [moreOpen, setMoreOpen] = useState(false)
  const [editingAmount, setEditingAmount] = useState(false)
  const formId = useId()
  const notesId = useId()
  const moreId = useId()
  const amountId = useId()
  const descriptionId = useId()
  const dateId = useId()
  const dueId = useId()
  const lock = useRef(false)
  const moreButton = useRef(null)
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
  const secondaryType = !['EXPENSE', 'INCOME'].includes(type)
  const MoreIcon = secondaryType ? selectedType.icon : Ellipsis
  const transfer = type === 'TRANSFER'
  const outgoing = ['EXPENSE', 'LEND'].includes(type)
  const moneySelected = Boolean(outgoing ? source : destination)
  const validAmount = transactionFormSchema.shape.amount.safeParse(amount).success
  const validDate = transactionFormSchema.shape.transactionDate.safeParse(date).success
  const accountQueries = useQueries({ queries: [source, destination].map((id) => ({
    queryKey: accountKeys.detail(id), queryFn: ({ signal }) => getAccount(id, { signal }),
    enabled: Boolean(id) && id !== account?.id, staleTime: 30_000, retry: 1,
  })) })
  const accountName = (id, index, fallback) => !id ? fallback
    : id === account?.id ? account.name
      : accountQueries[index].data?.name || (accountQueries[index].isError ? 'Account unavailable' : 'Loading account…')
  const sourceName = accountName(source, 0, 'choose a source account')
  const destinationName = accountName(destination, 1, 'choose a destination account')
  const transferDescription = !source && !destination ? 'Choose the From and To accounts.'
    : !source ? `Choose the From account to transfer to ${destinationName}.`
      : !destination ? `Choose the To account to transfer from ${sourceName}.`
        : `from ${sourceName} to ${destinationName}`
  const loanEffect = type === 'LEND' ? 'Records the amount the person owes you.'
    : type === 'BORROW' ? 'Records the amount you owe the person.' : null
  const amountText = !editingAmount && validAmount ? formatCurrency(amount, 'INR', 'en-IN').replace(/^₹\s*/, '') : amount
  const saveLabel = transaction ? 'Save correction' : {
    EXPENSE: 'Save expense', INCOME: 'Save income', TRANSFER: 'Record transfer', LEND: 'Record lending', BORROW: 'Record borrowing',
  }[type]
  const moneyEffect = type === 'TRANSFER'
    ? 'Moves money between the source and destination accounts.'
    : moneySelected
      ? `${outgoing ? 'Deducts from' : 'Adds to'} the selected money account.`
      : 'No money account selected. Money account balances will not change.'
  const close = () => { if (!lock.current) onClose() }
  function changeType(nextType) {
    setValue('type', nextType, { shouldDirty: true })
    setMoreOpen(false)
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
          if (['type', 'amount', 'transactionDate', 'sourceAccountId', 'destinationAccountId', 'personAccountId', 'categoryId', 'dueDate', 'description', 'notes'].includes(field) && typeof message === 'string') {
            setError(field, { type: 'server', message })
            if (field === 'notes') setNotesOpen(true)
          }
        })
      }
      setMessage(`${failure.message}${writing ? ' If the outcome is uncertain, close this form and retry the saved operation shown on the page.' : ''}`)
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  const reference = (field, label, props) => field === fixedAccountField(account?.accountGroup, type)
    ? <div><label className="personal-field"><Wallet size={20} aria-hidden="true" />
      <span className="personal-field-content"><span className="personal-label">{label}</span>
        <input aria-label={label} value={account.name} readOnly aria-invalid={Boolean(errors[field])}
          aria-describedby={`${formId}-${field}-hint${errors[field] ? ` ${formId}-${field}-error` : ''}`} /></span>
      <LockKeyhole size={18} aria-hidden="true" /></label>
      <p id={`${formId}-${field}-hint`} className="personal-field-hint">Fixed to the account you opened.</p>
      {errors[field] && <p id={`${formId}-${field}-error`} role="alert" className="personal-error">{errors[field].message}</p>}
    </div>
    : <Controller name={field} control={control} render={({ field: input }) =>
    <ReferenceSelect key={`${field}-${type}`} variant="row" label={label} value={input.value} onChange={input.onChange}
      onBlur={input.onBlur} inputRef={input.ref} error={errors[field]?.message} {...props} />} />
  const descriptionField = <div>
    <label htmlFor={descriptionId} className="personal-field"><FileText size={20} aria-hidden="true" />
      <span className="personal-field-content"><span className="personal-label">{transfer ? 'Description' : 'What was it for?'}</span>
        <input id={descriptionId} placeholder="Add a description" required maxLength={500} {...register('description')}
          aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? `${descriptionId}-error` : undefined} /></span>
    </label>
    {errors.description && <p id={`${descriptionId}-error`} role="alert" className="personal-error">{errors.description.message}</p>}
  </div>
  const transferSummary = <div className="personal-transfer-summary" role="status" aria-atomic="true">
    <strong>{validAmount ? <DashboardAmount amount={amount} tone="neutral" /> : 'Enter an amount'}</strong>
    <span className={source && destination ? 'personal-transfer-route' : undefined} title={transferDescription}>
      {source && destination ? <>from <span>{sourceName}</span> to <span>{destinationName}</span></> : transferDescription}
    </span>
  </div>
  return <Modal open onClose={close} title={transaction ? 'Correct transaction' : transfer ? 'Record transfer' : 'New transaction'} wide
    fitViewport className="personal-transaction"
    mobileHeader={<div className="personal-mobile-header"><button type="button" onClick={close} disabled={pending} aria-label="Back">
      <ArrowLeft size={20} aria-hidden="true" /></button><span>Money Manager</span><span aria-hidden="true" /></div>}
    footer={<>
      {transfer && transferSummary}
      <div className="personal-actions"><Button variant="secondary" className="personal-cancel" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" form={formId} disabled={pending} className="personal-save">
          {pending && <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" />}
          {pending ? 'Saving…' : saveLabel}
        </Button></div>
    </>}>
    <form id={formId} data-financial-form="true" data-dirty={isDirty} noValidate aria-busy={pending}
      onSubmit={(event) => void handleSubmit(submit, (invalid) => { if (invalid.notes) setNotesOpen(true) })(event)}>
      {error && <p role="alert" className="personal-error personal-server-error">{error}</p>}
      <fieldset disabled={pending} className="personal-form-layout">
        <div className="personal-form-fields">
          <div className={`personal-segments ${person ? 'personal-segments-pair' : ''}`} role="group" aria-label="Transaction type"
            aria-describedby={errors.type ? `${moreId}-error` : undefined}>
            {transactionTypes.filter((option) => person ? ['LEND', 'BORROW'].includes(option.value) : ['EXPENSE', 'INCOME'].includes(option.value))
              .map(({ value, label, icon: Icon }) => <button type="button" key={value} aria-pressed={type === value} onClick={() => changeType(value)}>
                <Icon size={18} aria-hidden="true" />{label}</button>)}
            {!person && <button type="button" ref={moreButton} aria-pressed={secondaryType} aria-expanded={moreOpen}
              aria-controls={moreOpen ? moreId : undefined} aria-label={secondaryType ? `${selectedType.label}, more transaction types` : 'More'}
              onClick={() => setMoreOpen((open) => !open)}><MoreIcon size={18} aria-hidden="true" />{secondaryType ? selectedType.label : 'More'}
              {secondaryType && <ChevronDown size={14} aria-hidden="true" />}</button>}
          </div>
          <div id={moreId} hidden={!moreOpen} inert={!moreOpen || undefined} className="personal-more" role="group" aria-label="More transaction types">
            {transactionTypes.filter((option) => ['LEND', 'BORROW', 'TRANSFER'].includes(option.value)).map(({ value, label, icon: Icon }) =>
              <button type="button" key={value} aria-pressed={type === value} onClick={() => { changeType(value); moreButton.current?.focus() }}>
                <Icon size={18} aria-hidden="true" />{label}</button>)}
          </div>
          {errors.type && <p id={`${moreId}-error`} role="alert" className="personal-error">{errors.type.message}</p>}
          <div className="personal-amount-block">
            <label htmlFor={amountId} className="sr-only">Amount</label>
            <div className={`personal-amount ${amountText?.length > 12 ? 'personal-amount-long' : ''} ${amountText?.length > 22 ? 'personal-amount-extra-long' : ''}`}>
              <span className="personal-currency" aria-hidden="true">₹</span>
              <span className="personal-amount-value" style={{ width: `${Math.max(4, amountText?.length || 4)}ch` }}>
                {/* Keep the raw input value stable so focusing cannot reset a text selection. */}
                <Controller name="amount" control={control} render={({ field }) => <input {...field} id={amountId} inputMode="decimal"
                  placeholder="0.00" autoComplete="off" required className={!editingAmount && validAmount ? 'personal-amount-unfocused' : ''}
                  aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${amountId}-error` : undefined}
                  onFocus={() => setEditingAmount(true)} onBlur={() => { field.onBlur(); setEditingAmount(false) }} />} />
                {!editingAmount && validAmount && <span className="personal-amount-formatted" aria-hidden="true">{amountText}</span>}
              </span>
            </div>
            {errors.amount && <p id={`${amountId}-error`} role="alert" className="personal-error">{errors.amount.message}</p>}
          </div>
          <div className="personal-field-stack">
            {!transfer && descriptionField}
            {['EXPENSE', 'LEND', 'TRANSFER'].includes(type) && reference('sourceAccountId', transfer ? 'From' : 'Paid from',
              { group: 'MONEY', exclude: transfer ? destination : undefined, placeholder: transfer ? 'Choose source account' : 'No money account', required: transfer })}
            {transfer && <div className="personal-transfer-arrow"><ArrowDown size={18} aria-hidden="true" /></div>}
            {['INCOME', 'BORROW', 'TRANSFER'].includes(type) && reference('destinationAccountId', transfer ? 'To' : 'Received into',
              { group: 'MONEY', exclude: transfer ? source : undefined, placeholder: transfer ? 'Choose destination account' : 'No money account', required: transfer })}
            {['LEND', 'BORROW'].includes(type) && reference('personAccountId', 'Person account', { group: 'PERSON', required: true })}
            {['EXPENSE', 'INCOME'].includes(type) && reference('categoryId', 'Category', { categoryType: type, icon: Tag, required: true })}
            <div>
              <label htmlFor={dateId} className="personal-field personal-date"><CalendarDays size={20} aria-hidden="true" />
                <span className="personal-field-content"><span className="personal-label">Date</span>
                  <span>{validDate ? date === new Date().toISOString().slice(0, 10) ? 'Today' : <DateDisplay value={date} /> : 'Choose a date'}</span></span>
                <ChevronDown size={18} aria-hidden="true" />
                <input id={dateId} aria-label="Date" type="date" required {...register('transactionDate')}
                  aria-invalid={Boolean(errors.transactionDate)} aria-describedby={errors.transactionDate ? `${dateId}-error` : undefined} />
              </label>
              {errors.transactionDate && <p id={`${dateId}-error`} role="alert" className="personal-error">{errors.transactionDate.message}</p>}
            </div>
            {transfer && descriptionField}
            {['LEND', 'BORROW'].includes(type) && <div>
              <label htmlFor={dueId} className="personal-field"><CalendarDays size={20} aria-hidden="true" />
                <span className="personal-field-content"><span className="personal-label">Due date · Optional</span>
                  <input id={dueId} type="date" {...register('dueDate')} aria-invalid={Boolean(errors.dueDate)} aria-describedby={errors.dueDate ? `${dueId}-error` : undefined} /></span>
              </label>
              {errors.dueDate && <p id={`${dueId}-error`} role="alert" className="personal-error">{errors.dueDate.message}</p>}
            </div>}
          </div>
          <button type="button" className="personal-notes-toggle" aria-expanded={notesOpen || Boolean(errors.notes)} aria-controls={notesId} onClick={() => setNotesOpen((open) => !open)}>
            <NotebookPen size={18} aria-hidden="true" />{notes ? 'Notes' : 'Add notes'}<span>Optional</span>
            <ChevronDown size={16} aria-hidden="true" className={notesOpen || errors.notes ? 'rotate-180' : ''} />
          </button>
          <div id={notesId} hidden={!notesOpen && !errors.notes} inert={!notesOpen && !errors.notes || undefined} className="personal-notes">
            <Textarea label="Notes (optional)" placeholder="Anything else to remember?" maxLength={2000} {...register('notes')} error={errors.notes?.message} />
          </div>
          {!transfer && <p className="personal-money-effect" role="status">{moneyEffect}{loanEffect && <> {loanEffect}</>}</p>}
        </div>
        <aside aria-label="Transaction review" className="personal-review">
          <h3><ReceiptText size={18} aria-hidden="true" />Transaction summary</h3>
          <span className="personal-label">{selectedType.label} amount</span>
          <p className="personal-review-amount">{validAmount ? <DashboardAmount amount={amount} tone="neutral" /> : 'Not entered'}</p>
          <dl>
            {source && ['EXPENSE', 'LEND', 'TRANSFER'].includes(type) && <div><dt>From</dt><dd>{sourceName}</dd></div>}
            {destination && ['INCOME', 'BORROW', 'TRANSFER'].includes(type) && <div><dt>To</dt><dd>{destinationName}</dd></div>}
            <div><dt>Date</dt><dd>{validDate ? <DateDisplay value={date} /> : 'Choose a date'}</dd></div>
            {description?.trim() && <div><dt>Description</dt><dd>{description.trim()}</dd></div>}
          </dl>
          {accountQueries.filter((query) => query.isError).map((query, index) => <p role="alert" className="personal-error" key={index}>
            {query.error.message}<button type="button" onClick={() => void query.refetch()}>Retry account</button></p>)}
          <p className="personal-review-effect"><Info size={18} aria-hidden="true" /><span>{moneyEffect}</span></p>
          {loanEffect && <p>{loanEffect}</p>}
          <p className="personal-review-footnote">Balances and account availability are checked when you save.</p>
        </aside>
      </fieldset>
    </form>
  </Modal>
}

export default TransactionForm
