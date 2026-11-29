import { ChevronDown, Menu, UserRound } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { navigation } from '../../app/navigation.js'

function Header({ navigationOpen, onOpenNavigation }) {
  const { pathname } = useLocation()
  const currentPage = navigation.find((item) => item.path === pathname)

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-white">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenNavigation}
            aria-label="Open navigation"
            aria-haspopup="dialog"
            aria-controls="mobile-navigation"
            aria-expanded={navigationOpen}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-ink hover:bg-canvas lg:hidden"
          >
            <Menu size={21} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="hidden text-xs text-muted sm:block">Workspace</p>
            <p className="truncate text-sm font-semibold text-ink">{currentPage?.label ?? 'Money Manager'}</p>
          </div>
        </div>
        <details className="group relative">
          <summary aria-label="My account" className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-2 hover:bg-canvas [&::-webkit-details-marker]:hidden">
            <span className="grid size-9 place-items-center rounded-full bg-brand-soft text-brand">
              <UserRound size={18} aria-hidden="true" />
            </span>
            <span className="hidden text-sm font-medium sm:block">My account</span>
            <ChevronDown size={16} className="text-muted" aria-hidden="true" />
          </summary>
          <div className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-line bg-white p-1.5 shadow-panel">
            {['Profile', 'Settings'].map((label) => (
              <Link
                key={label}
                to={`/${label.toLowerCase()}`}
                onClick={(event) => event.currentTarget.closest('details').removeAttribute('open')}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-canvas"
              >
                {label}
              </Link>
            ))}
          </div>
        </details>
      </div>
    </header>
  )
}

export default Header
