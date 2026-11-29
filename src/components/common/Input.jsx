import { useId } from 'react'
import FormField from './FormField.jsx'
import { controlStyles, cx } from './styles.js'

function Input({ id, label, hint, error, className, prefix, endAdornment, 'aria-describedby': describedBy, ...props }) {
  const generatedId = useId()
  const inputId = id || generatedId
  const description = cx(describedBy, hint && `${inputId}-hint`, error && `${inputId}-error`) || undefined

  return (
    <FormField id={inputId} label={label} hint={hint} error={error}>
      <div className="relative">
        {prefix && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium">{prefix}</span>}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={description}
          className={cx(controlStyles, error && 'border-negative', prefix && 'pl-14', endAdornment && 'pr-14', className)}
          {...props}
        />
        {endAdornment && <div className="absolute inset-y-0 right-1 flex items-center">{endAdornment}</div>}
      </div>
    </FormField>
  )
}

export default Input
