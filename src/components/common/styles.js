export function cx(...values) {
  return values.filter(Boolean).join(' ')
}

export const controlStyles = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm placeholder:text-muted/70 hover:border-muted/50 focus:border-brand disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted'
