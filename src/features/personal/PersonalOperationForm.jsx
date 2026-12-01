import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import { absoluteCurrency, compareCurrency, isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import ReferenceSelect from '../transactions/ReferenceSelect.jsx'
import OperationPreview from './OperationPreview.jsx'
import { operationModeLabels } from './personalFormat.js'
import {
  I_PAID_FOR_OTHERS, MAX_SHARES, OTHER_PAID_FOR_ME, emptyPersonalForm, formFromOperation, mapPersonalFieldErrors,
  personalOperationFormSchema, personalOperationPayload, personalPreviewRequest, remainingForShare, splitRemainder,
} from './personalOperationForm.js'

/** Exact split-balance hint (input validation only); effects come from the backend preview. */
function SplitRemainder({ values }) {
  if (values.mode !== I_PAID_FOR_OTHERS) return null
  const remaining = splitRemainder(values)
  if (remaining === null || isZeroCurrency(remaining)) return null
  return <p className="text-sm text-negative">
    {compareCurrency(remaining, '0') > 0 ? 'Not yet assigned: ' : 'Over-assigned: '}<DashboardAmount amount={absoluteCurrency(remaining)} tone="negative" />
  </p>
}

function PersonalOperationForm({ operation, initialMode = OTHER_PAID_FOR_ME, onSubmit, onClose }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  const correcting = Boolean(operation)
  const { control, register, handleSubmit, setError, setValue, getValues, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(personalOperationFormSchema),
    defaultValues: operation ? formFromOperation(operation) : emptyPersonalForm(initialMode),
  })
  const shares = useFieldArray({ control, name: 'shares' })
  const values = useWatch({ control })
  const mode = values.mode
  const close = () => { if (!lock.current) onClose() }

  async function submit(form) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage(null)
    try {
      const body = personalOperationPayload(form)
      const result = await onSubmit(correcting
        ? { kind: 'personal-correct', id: operation.operationId, payload: { expectedRevision: operation.revision, reason: form.reason.trim(), replacement: body } }
        : { kind: 'personal-create', payload: body })
      onClose(result)
    } catch (failure) {
      for (const [field, text] of mapPersonalFieldErrors(failure.errors)) setError(field, { type: 'server', message: text })
      const conflict = failure.errorCode === 'REVISION_CONFLICT' ? ' This operation changed elsewhere; close the form and reload it before correcting again.' : ''
      setMessage(`${failure.message}${conflict}${!failure.status || failure.status >= 500 ? ' If the outcome is uncertain, close this form and retry the saved operation shown on the page.' : ''}`)
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  const reference = (name, label, props) => <Controller name={name} control={control} render={({ field }) =>
    <ReferenceSelect label={label} value={field.value} onChange={field.onChange} error={errors[name]?.message} {...props} />} />

  return <Modal open onClose={close} title={correcting ? 'Correct payment on behalf' : 'Payment on behalf'}>
    <form data-financial-form="true" data-dirty={isDirty} className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
      <Select label="What happened?" disabled={correcting} {...register('mode')} error={errors.mode?.message}>
        <option value={OTHER_PAID_FOR_ME}>{operationModeLabels[OTHER_PAID_FOR_ME]}</option>
        <option value={I_PAID_FOR_OTHERS}>{operationModeLabels[I_PAID_FOR_OTHERS]}</option>
      </Select>
      {mode === OTHER_PAID_FOR_ME ? <>
        <Input label="My share" inputMode="decimal" required {...register('myShare')} error={errors.myShare?.message}
          hint="Enter only the part that was your expense, not the whole bill they paid." />
        {reference('payerPersonAccountId', 'Who paid', { group: 'PERSON' })}
        {reference('expenseCategoryId', 'Expense category', { categoryType: 'EXPENSE' })}
        <p className="text-sm text-muted">No money leaves your accounts. You will owe this amount to the person who paid.</p>
      </> : <>
        <Input label="Amount I paid" inputMode="decimal" required {...register('paidAmount')} error={errors.paidAmount?.message}
          hint="The full amount that left your money account." />
        {reference('moneyAccountId', 'Paid from', { group: 'MONEY' })}
        <Controller name="includeOwnShare" control={control} render={({ field }) =>
          <Select label="Was part of it your own expense?" value={field.value ? 'yes' : 'no'}
            onChange={(event) => field.onChange(event.target.value === 'yes')}>
            <option value="no">No, I paid only for others</option>
            <option value="yes">Yes, include my own share</option>
          </Select>} />
        {values.includeOwnShare && <>
          <Input label="My share" inputMode="decimal" required {...register('ownExpenseAmount')} error={errors.ownExpenseAmount?.message} />
          {reference('expenseCategoryId', 'Expense category for my share', { categoryType: 'EXPENSE' })}
        </>}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Who owes you</legend>
          {shares.fields.map((share, index) => <div key={share.id} className="space-y-2 rounded-xl border border-line p-3">
            <Controller name={`shares.${index}.personAccountId`} control={control} render={({ field }) =>
              <ReferenceSelect label={`Person ${index + 1}`} value={field.value} onChange={field.onChange} group="PERSON"
                error={errors.shares?.[index]?.personAccountId?.message} />} />
            <Input label={`Person ${index + 1} share`} inputMode="decimal" required {...register(`shares.${index}.amount`)}
              error={errors.shares?.[index]?.amount?.message} />
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => {
                const remaining = remainingForShare(getValues(), index)
                if (remaining) setValue(`shares.${index}.amount`, remaining, { shouldValidate: true })
              }}>Fill remaining</Button>
              {shares.fields.length > 1 && <Button variant="ghost" onClick={() => shares.remove(index)}><Trash2 size={16} aria-hidden="true" /> Remove</Button>}
            </div>
          </div>)}
          {errors.shares?.root?.message && <p role="alert" className="text-sm text-negative">{errors.shares.root.message}</p>}
          <SplitRemainder values={values} />
          {shares.fields.length < MAX_SHARES && <Button variant="secondary" onClick={() => shares.append({ personAccountId: '', amount: '' })}><Plus size={16} aria-hidden="true" /> Add person</Button>}
        </fieldset>
      </>}
      <Input label="Date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      <Textarea label="Description (optional)" maxLength={500} {...register('description')} error={errors.description?.message} />
      {correcting && <Textarea label="Reason for correction" required maxLength={500} {...register('reason')} error={errors.reason?.message} />}
      <OperationPreview request={personalPreviewRequest(values, operation)} />
      <div className="flex flex-wrap justify-end gap-3"><Button variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : correcting ? 'Save correction' : 'Record payment'}</Button></div>
    </form>
  </Modal>
}

export default PersonalOperationForm
