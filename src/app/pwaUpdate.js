export function hasUnsavedFinancialForm(forms) {
  return Array.from(forms).some((form) => !form.closest('[inert]') && form.dataset.financialForm === 'true' && form.dataset.dirty === 'true')
}
