import { Inbox } from 'lucide-react'

function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center sm:py-16">
      <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
        <Icon size={24} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-base font-semibold text-ink">{title}</h2>
      {description && <p className="mt-2 max-w-sm text-sm leading-6 text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export default EmptyState
