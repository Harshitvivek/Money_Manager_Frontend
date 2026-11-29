import { MutationCache, QueryClient } from '@tanstack/react-query'
import { dashboardKeys } from '../features/dashboard/dashboardKeys.js'

export function createAppQueryClient() {
  const client = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _context, mutation) => {
        if (mutation.meta?.affectsDashboard === true) {
          return client.invalidateQueries({ queryKey: dashboardKeys.all })
        }
      },
    }),
  })
  return client
}

export const queryClient = createAppQueryClient()
