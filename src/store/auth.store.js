import { create } from 'zustand'

export const useAuthStore = create((set) => ({
  accessToken: null,
  user: null,
  isAuthenticated: false,
  isInitializing: true,
  initializationStatus: 'idle',
  initializationError: null,
  isSigningOut: false,
  logoutFailed: false,
  notice: null,
  sessionVersion: 0,
  setAccessToken: (accessToken) => set({ accessToken }),
  setAuthenticated: (user) => set({ user, isAuthenticated: true, notice: null }),
  clearSession: (notice = null) => set((state) => ({
    accessToken: null,
    user: null,
    isAuthenticated: false,
    notice,
    sessionVersion: state.sessionVersion + 1,
  })),
  setInitialization: (initializationStatus, initializationError = null) => set({
    initializationStatus,
    initializationError,
    isInitializing: initializationStatus === 'idle' || initializationStatus === 'initializing',
  }),
  setSigningOut: (isSigningOut) => set({ isSigningOut }),
  setLogoutFailed: (logoutFailed) => set({ logoutFailed }),
  setNotice: (notice) => set({ notice }),
}))
