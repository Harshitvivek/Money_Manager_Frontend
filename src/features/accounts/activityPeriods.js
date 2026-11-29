function isoDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export const activityPeriods = [
  { value: 'month', label: 'This month' },
  { value: 'quarter', label: 'Last 3 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom' },
]

// Preset ranges run to the end of the period because transactions may be future-dated.
export function periodRange(period, today = new Date()) {
  const year = today.getFullYear()
  const month = today.getMonth()
  const monthEnd = isoDate(new Date(year, month + 1, 0))
  switch (period) {
    case 'quarter': return { fromDate: isoDate(new Date(year, month - 2, 1)), toDate: monthEnd }
    case 'year': return { fromDate: `${year}-01-01`, toDate: `${year}-12-31` }
    case 'all': return { fromDate: '1900-01-01', toDate: '9999-12-31' }
    default: return { fromDate: isoDate(new Date(year, month, 1)), toDate: monthEnd }
  }
}
