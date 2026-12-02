import {
  ArrowLeftRight, ChartNoAxesCombined, CircleUserRound, FolderKanban,
  HandCoins, LayoutDashboard, Settings, UsersRound, WalletCards,
} from 'lucide-react'

/** Items with `capability` are shown only when the backend advertises that capability as `true`. */
export function visibleNavigation(items, capabilities) {
  return items.filter((item) => !item.capability || capabilities?.[item.capability] === true)
}

/** Same query as `capabilitiesOptions()`, but loads the schema/API code lazily to keep it out of the entry bundle. */
export const navigationCapabilitiesOptions = () => ({
  queryKey: ['capabilities'],
  queryFn: async (context) => (await import('../features/personal/personalQueries.js')).capabilitiesOptions().queryFn(context),
  staleTime: 300_000,
  retry: false,
})

export const mainNavigation = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Accounts', path: '/accounts', icon: WalletCards },
  { label: 'Repayments', path: '/repayments', icon: HandCoins },
  { label: 'Groups', path: '/groups', icon: UsersRound, capability: 'groupIdentity' },
  { label: 'Transactions', path: '/transactions', icon: ArrowLeftRight },
  { label: 'Categories', path: '/categories', icon: FolderKanban },
  { label: 'Reports', path: '/reports', icon: ChartNoAxesCombined },
]

export const accountNavigation = [
  { label: 'Profile', path: '/profile', icon: CircleUserRound },
  { label: 'Settings', path: '/settings', icon: Settings },
]

export const navigation = [...mainNavigation, ...accountNavigation]
