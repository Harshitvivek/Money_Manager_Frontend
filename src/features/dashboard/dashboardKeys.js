export const dashboardKeys = {
  all: ['dashboard'],
  summary: () => [...dashboardKeys.all, 'summary'],
  accounts: () => [...dashboardKeys.all, 'accounts'],
  customAccounts: (page) => [...dashboardKeys.all, 'custom-accounts', page],
  recent: () => [...dashboardKeys.all, 'recent'],
  monthly: (period) => [...dashboardKeys.all, 'monthly', period],
  outstanding: () => [...dashboardKeys.all, 'outstanding'],
  loans: (status, page) => [...dashboardKeys.all, 'loans', status, page],
}
