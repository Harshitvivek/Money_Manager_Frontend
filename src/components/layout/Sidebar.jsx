import { useQuery } from '@tanstack/react-query'
import { LogOut, Wallet } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { accountNavigation, mainNavigation, navigationCapabilitiesOptions, visibleNavigation } from '../../app/navigation.js'
import { logout } from '../../features/auth/session.js'

function NavigationGroup({ items, onNavigate, compact }) {
  return (
    <ul className="space-y-1">
      {items.map(({ label, path, icon: Icon }) => (
        <li key={path}>
          <NavLink
            to={path}
            title={compact ? label : undefined}
            aria-label={compact ? label : undefined}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${compact ? 'justify-center' : ''} ${
                isActive
                  ? 'bg-brand-soft text-brand-dark'
                  : 'text-muted hover:bg-canvas hover:text-ink'
              }`
            }
          >
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            {!compact && label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function Sidebar({ onNavigate, compact = false, more = false }) {
  const capabilities = useQuery(navigationCapabilitiesOptions())
  const workspaceItems = more ? mainNavigation.filter((item) => !['/dashboard', '/transactions', '/groups'].includes(item.path)) : mainNavigation
  return (
    <div className={`flex h-full flex-col overflow-y-auto py-7 ${compact ? 'px-2' : 'px-5'}`}>
      <div className="flex items-center gap-3 px-1">
        <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
          <Wallet size={21} strokeWidth={1.8} aria-hidden="true" />
        </span>
        {!compact && <div>
          <p className="text-[15px] font-bold tracking-tight text-ink">Money Manager</p>
          <p className="text-xs text-muted">Your finances, in focus</p>
        </div>}
      </div>

      <nav aria-label="Main navigation" className="mt-11 flex flex-1 flex-col">
        {!compact && <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
          {more ? 'Manage money' : 'Workspace'}
        </p>}
        <NavigationGroup items={visibleNavigation(workspaceItems, capabilities.isError ? undefined : capabilities.data)} onNavigate={onNavigate} compact={compact} />
        {!more && capabilities.isPending && <p role="status" className="px-3 py-2 text-xs text-muted">Checking feature availability…</p>}
        {!more && capabilities.isError && <div role="alert" className="space-y-1 px-3 py-2 text-xs text-negative">
          <p>{capabilities.error?.errorCode === 'INVALID_CAPABILITIES_RESPONSE'
            ? 'The feature availability response was invalid.' : 'Feature availability could not be checked.'}</p>
          <button type="button" className="min-h-11 font-semibold underline" disabled={capabilities.isFetching}
            onClick={() => void capabilities.refetch()}>{capabilities.isFetching ? 'Checking…' : 'Retry'}</button>
        </div>}
        <div className="mt-auto pt-10">
          {!compact && <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Account
          </p>}
          <NavigationGroup items={accountNavigation} onNavigate={onNavigate} compact={compact} />
          <button
            type="button"
            onClick={() => void logout()}
            aria-label={compact ? 'Logout' : undefined}
            title={compact ? 'Logout' : undefined}
            className={`mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-muted hover:bg-canvas hover:text-ink ${compact ? 'justify-center' : ''}`}
          >
            <LogOut size={19} strokeWidth={1.8} aria-hidden="true" />
            {!compact && 'Logout'}
          </button>
        </div>
      </nav>
    </div>
  )
}

export default Sidebar
