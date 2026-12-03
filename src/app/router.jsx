import { Navigate, createBrowserRouter } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout.jsx'
import DashboardRoute from '../features/dashboard/DashboardRoute.jsx'
import { LoginRoute, RegisterRoute } from '../features/auth/AuthRoutes.jsx'
import RequireAuth from '../features/auth/RequireAuth.jsx'

import { AccountsRoute, AccountDetailRoute } from '../features/accounts/AccountRoutes.jsx'
import CategoriesRoute from '../features/categories/CategoriesRoute.jsx'
import { TransactionsRoute, TransactionDetailRoute } from '../features/transactions/TransactionRoutes.jsx'
import { RepaymentsRoute, RepaymentHistoryRoute, RepaymentDetailRoute } from '../features/repayments/RepaymentRoutes.jsx'
import { DebtDetailRoute, PersonalOperationRoute } from '../features/personal/PersonalRoutes.jsx'
import { ReportsRoute, ProfileRoute, SettingsRoute } from '../features/reports/ReportRoutes.jsx'
import {
  GroupWorkspaceRoute, GroupExpenseCorrectRoute, GroupExpenseCreateRoute, GroupExpenseDetailRoute, GroupExpenseReverseRoute, GroupReconciliationRoute, GroupReportsRoute, GroupSettlementDetailRoute, GroupSettlementProposeRoute, GroupSettlementsRoute, GroupsRoute,
  JoinGroupRoute,
} from '../features/groups/GroupRoutes.jsx'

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
          { path: 'repayments/debts/:debtRef', element: <DebtDetailRoute /> },
          { path: 'repayments/:id', element: <RepaymentDetailRoute /> },
          { path: 'personal-operations/:id', element: <PersonalOperationRoute /> },
          { path: 'groups', element: <GroupsRoute /> },
          { path: 'groups/reconciliation', element: <GroupReconciliationRoute /> },
          { path: 'groups/join', element: <JoinGroupRoute /> },
          { path: 'groups/:groupId', element: <GroupWorkspaceRoute />, children: [
            { index: true },
            { path: 'expenses/new', element: <GroupExpenseCreateRoute /> },
          ] },
          { path: 'groups/:groupId/reports', element: <GroupReportsRoute /> },
          { path: 'groups/:groupId/expenses/:expenseId', element: <GroupExpenseDetailRoute /> },
      { path: 'groups/:groupId/expenses/:expenseId/correct', element: <GroupExpenseCorrectRoute /> },
      { path: 'groups/:groupId/expenses/:expenseId/reverse', element: <GroupExpenseReverseRoute /> },
          { path: 'groups/:groupId/settlements', element: <GroupSettlementsRoute /> },
          { path: 'groups/:groupId/settlements/new', element: <GroupSettlementProposeRoute /> },
          { path: 'groups/:groupId/settlements/:settlementId', element: <GroupSettlementDetailRoute /> },
          { path: 'reports', element: <ReportsRoute /> },
          { path: 'profile', element: <ProfileRoute /> },
          { path: 'settings', element: <SettingsRoute /> },
        ],
      },
    ],
  },
])
