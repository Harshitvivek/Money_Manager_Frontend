import { Navigate, createBrowserRouter } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout.jsx'
import DashboardRoute from '../features/dashboard/DashboardRoute.jsx'
import { LoginRoute, RegisterRoute } from '../features/auth/AuthRoutes.jsx'
import RequireAuth from '../features/auth/RequireAuth.jsx'

import { AccountsRoute, AccountDetailRoute } from '../features/accounts/AccountRoutes.jsx'
import CategoriesRoute from '../features/categories/CategoriesRoute.jsx'
import { TransactionsRoute, TransactionDetailRoute } from '../features/transactions/TransactionRoutes.jsx'
import { RepaymentsRoute, RepaymentHistoryRoute, RepaymentDetailRoute } from '../features/repayments/RepaymentRoutes.jsx'
import { ReportsRoute, ProfileRoute, SettingsRoute } from '../features/reports/ReportRoutes.jsx'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginRoute /> },
  { path: '/register', element: <RegisterRoute /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardRoute /> },
          { path: 'accounts', element: <AccountsRoute /> },
          { path: 'accounts/:id', element: <AccountDetailRoute /> },
          { path: 'categories', element: <CategoriesRoute /> },
          { path: 'transactions', element: <TransactionsRoute /> },
          { path: 'transactions/:id', element: <TransactionDetailRoute /> },
          { path: 'repayments', element: <RepaymentsRoute /> },
          { path: 'repayments/history', element: <RepaymentHistoryRoute /> },
          { path: 'repayments/loan/:id', element: <RepaymentHistoryRoute /> },
          { path: 'repayments/:id', element: <RepaymentDetailRoute /> },
          { path: 'reports', element: <ReportsRoute /> },
          { path: 'profile', element: <ProfileRoute /> },
          { path: 'settings', element: <SettingsRoute /> },
        ],
      },
    ],
  },
])
