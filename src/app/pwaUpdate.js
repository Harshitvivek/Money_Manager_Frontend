export function hasUnsavedFinancialForm(forms) {
  return Array.from(forms).some((form) => form.dataset.financialForm === 'true' && form.dataset.dirty === 'true')
}
