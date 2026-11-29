function FormError({ children, id }) {
  if (!children) return null
  return <p id={id} className="mt-1.5 text-sm text-negative">{children}</p>
}

export default FormError
