export function defaultDates() {
  const today = new Date().toISOString().slice(0, 10)
  return { fromDate: `${today.slice(0, 7)}-01`, toDate: today }
}
