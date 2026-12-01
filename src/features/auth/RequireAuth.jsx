import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../store/auth.store.js'
import { captureInvite } from '../groups/inviteCode.js'

function RequireAuth() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const location = useLocation()
  if (isAuthenticated) return <Outlet />
  // The invite code is kept for this tab only; the fragment itself is never carried into the return path.
  captureInvite(location)
  return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
}

export default RequireAuth
