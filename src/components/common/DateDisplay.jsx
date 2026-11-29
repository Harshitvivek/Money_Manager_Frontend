function DateDisplay({ value, locale, options = { year: 'numeric', month: 'short', day: 'numeric' } }) {
  if (value == null || value === '') return <span>—</span>

  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value)
  const formatted = new Intl.DateTimeFormat(locale, dateOnly ? { ...options, timeZone: 'UTC' } : options).format(date)
  return <time dateTime={date.toISOString()}>{formatted}</time>
}

export default DateDisplay
