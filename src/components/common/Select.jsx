import { useId } from 'react'
import FormField from './FormField.jsx'
import { controlStyles, cx } from './styles.js'

function Select({ id, label, hint, error, className, children, 'aria-describedby': describedBy, ...props }) {
  const generatedId = useId()
  const inputId = id || generatedId
  const description = cx(describedBy, hint && `${inputId}-hint`, error && `${inputId}-error`) || undefined

  return (
    <FormField id={inputId} label={label} hint={hint} error={error}>
      <select id={inputId} aria-invalid={error ? true : undefined} aria-describedby={description} className={cx(controlStyles, error && 'border-negative', className)} {...props}>
        {children}
      </select>
    </FormField>
  )
}

export default Select
