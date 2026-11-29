import FormError from './FormError.jsx'

function FormField({ id, label, hint, error, children }) {
  return (
    <div>
      {label && <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>}
      {children}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>}
      <FormError id={`${id}-error`}>{error}</FormError>
    </div>
  )
}

export default FormField
