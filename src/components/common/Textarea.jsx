import { useId } from 'react'
import FormField from './FormField.jsx'
import { controlStyles, cx } from './styles.js'

function Textarea({ id, label, hint, error, className, 'aria-describedby': describedBy, ...props }) {
  const generatedId = useId()
  const inputId = id || generatedId
  const description = cx(describedBy, hint && `${inputId}-hint`, error && `${inputId}-error`) || undefined

  return (
    <FormField id={inputId} label={label} hint={hint} error={error}>
      <textarea id={inputId} aria-invalid={error ? true : undefined} aria-describedby={description} className={cx(controlStyles, 'min-h-28', error && 'border-negative', className)} {...props} />
    </FormField>
  )
}

export default Textarea
