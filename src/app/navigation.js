import {
  ArrowLeftRight, ChartNoAxesCombined, CircleUserRound, FolderKanban,
  HandCoins, LayoutDashboard, Settings, WalletCards,
} from 'lucide-react'

export const mainNavigation = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Transactions', path: '/transactions', icon: ArrowLeftRight },
  { label: 'Accounts', path: '/accounts', icon: WalletCards },
  { label: 'Repayments', path: '/repayments', icon: HandCoins },
  { label: 'Categories', path: '/categories', icon: FolderKanban },
  { label: 'Reports', path: '/reports', icon: ChartNoAxesCombined },
]

export const accountNavigation = [
  { label: 'Profile', path: '/profile', icon: CircleUserRound },
  { label: 'Settings', path: '/settings', icon: Settings },
]

export const navigation = [...mainNavigation, ...accountNavigation]
