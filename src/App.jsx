import { useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import Button from './components/common/Button.jsx'
import PageLoader from './components/common/PageLoader.jsx'
import PwaUpdatePrompt from './components/common/PwaUpdatePrompt.jsx'
import { initializeSession } from './features/auth/session.js'
import { useAuthStore } from './store/auth.store.js'
import { queryClient } from './app/queryClient.js'
import { router } from './app/router.jsx'

function App() {
  const status = useAuthStore((state) => state.initializationStatus)
  const message = useAuthStore((state) => state.initializationError)

  useEffect(() => {
    void initializeSession()
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <PwaUpdatePrompt />
      {status === 'error' ? (
        <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-xl font-semibold">Unable to initialize your session</h1>
          <p role="alert" className="text-sm text-muted">{message}</p>
          <Button onClick={() => void initializeSession()}>Try again</Button>
        </main>
      ) : status !== 'ready' ? (
        <PageLoader label="Initializing session" />
      ) : (
        <RouterProvider router={router} />
      )}
    </QueryClientProvider>
  )
}

export default App
