import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { capabilitiesOptions } from '../src/features/personal/personalQueries.js'
import { initializeSession, login, logout, logoutAll } from '../src/features/auth/session.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('authentication lifecycle and refresh coordination', async (t) => {
  const csrf = 'test-csrf'
  const firstToken = 'test-access-one'
  const nextToken = 'test-access-two'
  let csrfCalls = 0
  let refreshCalls = 0
  let refreshMode = 'invalid'
  let loginMode = 'success'
  let logoutMode = 'success'
  let activeToken = firstToken
  let refreshDelay = 0
  let profileCalls = 0
  let forceProfileUnauthorized = false
  const events = []

  apiClient.defaults.adapter = async (config) => {
    assert.equal(config.withCredentials, true)
    const success = (data) => ({ data: { success: true, message: 'Success', data }, status: 200, statusText: 'OK', headers: {}, config })
    const unauthorized = () => {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
        status: 401,
        data: { success: false, message: 'Unauthorized', errorCode: 'UNAUTHORIZED', errors: null },
        config,
      })
    }

    if (config.url === '/auth/csrf') {
      csrfCalls += 1
      assert.equal(config.headers.has('Authorization'), false)
      return success({ token: csrf })
    }
    if (config.url.startsWith('/auth/')) {
      assert.equal(config.headers.get('X-CSRF-TOKEN') === csrf, true)
      if (config.url === '/auth/refresh') {
        refreshCalls += 1
        assert.equal(config.headers.has('Authorization'), false)
        if (refreshDelay) await new Promise((resolve) => setTimeout(resolve, refreshDelay))
        if (refreshMode === 'network') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
        if (refreshMode === 'forbidden') {
          throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
            status: 403,
            data: { success: false, message: 'Access denied', errorCode: 'FORBIDDEN', errors: null },
            config,
          })
        }
        if (refreshMode === 'invalid') return unauthorized()
        activeToken = nextToken
        events.push('refresh-complete')
        return success({ accessToken: activeToken })
      }
      if (config.url === '/auth/login') {
        assert.equal(config.headers.has('Authorization'), false)
        const credentials = JSON.parse(config.data)
        assert.equal(credentials.mobileNumber === 'test-mobile' && credentials.password === 'test-password', true)
        if (loginMode === 'invalid') return unauthorized()
        activeToken = firstToken
        return success({ accessToken: activeToken })
      }
      if (config.url === '/auth/logout') {
        events.push('logout')
        if (logoutMode === 'error') {
          throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
        }
        return success(null)
      }
      if (config.url === '/auth/logout-all') {
        if (config.headers.get('Authorization') !== `Bearer ${activeToken}`) return unauthorized()
        return success(null)
      }
    }
    if (config.url === '/users/me') {
      profileCalls += 1
      if (forceProfileUnauthorized || config.headers.get('Authorization') !== `Bearer ${activeToken}`) return unauthorized()
      return success({ id: 1, displayName: 'Test' })
    }
    if (config.url === '/capabilities') {
      if (config.headers.get('Authorization') !== `Bearer ${activeToken}`) {
        throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
          status: 401, data: '{"success":false,"message":"Unauthorized","errorCode":"UNAUTHORIZED","errors":null}', config,
        })
      }
      return { data: '{"success":true,"data":{"financialContract":2,"personalExpenseOperations":true,"personalDebtPayments":true,"groupIdentity":true}}',
        status: 200, config, headers: {} }
    }
    if (config.url.startsWith('/protected')) {
      if (config.url === '/protected/always-unauthorized') return unauthorized()
      if (config.headers.get('Authorization') !== `Bearer ${activeToken}`) return unauthorized()
      return success({ ok: true })
    }
    throw new Error('Unexpected test request')
  }

  await t.test('invalid refresh completes initialization without authenticating', async () => {
    await initializeSession()
    const state = useAuthStore.getState()
    assert.equal(csrfCalls, 1)
    assert.equal(refreshCalls, 1)
    assert.equal(state.initializationStatus, 'ready')
    assert.equal(state.isAuthenticated, false)
    assert.equal(state.accessToken, null)
  })

  await t.test('bad login credentials do not trigger refresh', async () => {
    loginMode = 'invalid'
    const before = refreshCalls
    await assert.rejects(login({ mobileNumber: 'test-mobile', password: 'test-password' }), (error) => error.status === 401)
    assert.equal(refreshCalls, before)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    loginMode = 'success'
  })

  await t.test('login stores access token in memory and loads the profile', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    const state = useAuthStore.getState()
    assert.equal(state.accessToken === firstToken, true)
    assert.equal(state.isAuthenticated, true)
    assert.equal(state.user.id, 1)
    assert.equal(profileCalls, 1)
  })

  await t.test('concurrent 401s share one refresh and retry with the new token', async () => {
    refreshMode = 'success'
    refreshDelay = 30
    activeToken = nextToken
    const before = refreshCalls
    const responses = await Promise.all([
      apiClient.get('/protected/one'),
      apiClient.get('/protected/two'),
      apiClient.get('/protected/three'),
    ])
    assert.equal(responses.every((response) => response.data.data.ok), true)
    assert.equal(refreshCalls - before, 1)
    assert.equal(useAuthStore.getState().accessToken === nextToken, true)
  })

  await t.test('failed renewal clears session and preserves normalized status', async () => {
    refreshMode = 'invalid'
    activeToken = firstToken
    await assert.rejects(apiClient.get('/protected/expired'), (error) => error.status === 401)
    const state = useAuthStore.getState()
    assert.equal(state.accessToken, null)
    assert.equal(state.user, null)
    assert.equal(state.isAuthenticated, false)
    assert.ok(state.notice)
  })

  await t.test('logout waits for a rotation and prevents session resurrection', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    refreshMode = 'success'
    refreshDelay = 60
    activeToken = nextToken
    const before = refreshCalls
    const request = apiClient.get('/protected/race').then(() => false, () => true)
    for (let attempt = 0; refreshCalls === before && attempt < 100; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1))
    }
    assert.equal(refreshCalls, before + 1)
    const eventsBefore = events.length
    assert.equal(await logout(), true)
    assert.equal(await request, true)
    assert.deepEqual(events.slice(eventsBefore), ['refresh-complete', 'logout'])
    assert.equal(useAuthStore.getState().accessToken, null)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
  })

  await t.test('logout revokes and clears the local session', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    assert.equal(await logout(), true)
    const state = useAuthStore.getState()
    assert.equal(state.accessToken, null)
    assert.equal(state.user, null)
    assert.equal(state.isAuthenticated, false)
    assert.equal(state.isSigningOut, false)
  })

  await t.test('logout-all sends both bearer and CSRF credentials', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    assert.equal(await logoutAll(), true)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    assert.equal(useAuthStore.getState().accessToken, null)
  })

  await t.test('logout failure is visible and still clears the local session', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    logoutMode = 'error'
    assert.equal(await logout(), false)
    assert.equal(useAuthStore.getState().accessToken, null)
    assert.equal(useAuthStore.getState().logoutFailed, true)
    assert.ok(useAuthStore.getState().notice)
    logoutMode = 'success'
    assert.equal(await logout(), true)
    assert.equal(useAuthStore.getState().logoutFailed, false)
  })

  await t.test('session restores on a new initialization', async () => {
    useAuthStore.getState().clearSession()
    useAuthStore.getState().setInitialization('idle')
    refreshMode = 'success'
    refreshDelay = 30
    const initializing = initializeSession()
    assert.equal(useAuthStore.getState().isInitializing, true)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    await initializing
    assert.equal(useAuthStore.getState().initializationStatus, 'ready')
    assert.equal(useAuthStore.getState().isAuthenticated, true)
    assert.equal(useAuthStore.getState().accessToken === nextToken, true)
  })

  await t.test('profile rejection after refresh does not leave initialization stuck', async () => {
    useAuthStore.getState().clearSession()
    useAuthStore.getState().setInitialization('idle')
    forceProfileUnauthorized = true
    await initializeSession()
    assert.equal(useAuthStore.getState().initializationStatus, 'ready')
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    forceProfileUnauthorized = false
  })

  await t.test('network errors during startup are shown and can be retried', async () => {
    useAuthStore.getState().setInitialization('idle')
    refreshMode = 'network'
    await initializeSession()
    assert.equal(useAuthStore.getState().initializationStatus, 'error')
    assert.ok(useAuthStore.getState().initializationError)
    refreshMode = 'success'
    await initializeSession()
    assert.equal(useAuthStore.getState().isAuthenticated, true)
    assert.equal(useAuthStore.getState().initializationStatus, 'ready')
  })

  await t.test('a forbidden authentication request refreshes CSRF on the next attempt', async () => {
    useAuthStore.getState().clearSession()
    useAuthStore.getState().setInitialization('idle')
    refreshMode = 'forbidden'
    const before = csrfCalls
    await initializeSession()
    assert.equal(useAuthStore.getState().initializationStatus, 'error')
    refreshMode = 'success'
    await initializeSession()
    assert.equal(csrfCalls, before + 1)
    assert.equal(useAuthStore.getState().isAuthenticated, true)
  })

  await t.test('a retried 401 ends the session without a refresh loop', async () => {
    const before = refreshCalls
    await assert.rejects(apiClient.get('/protected/always-unauthorized'), (error) => error.status === 401)
    assert.equal(refreshCalls - before, 1)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
  })

  await t.test('capability reads preserve refresh and expired-session handling', async () => {
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    refreshMode = 'success'
    activeToken = nextToken
    const before = refreshCalls
    assert.equal((await capabilitiesOptions().queryFn({})).groupIdentity, true)
    assert.equal(refreshCalls, before + 1)
    await login({ mobileNumber: 'test-mobile', password: 'test-password' })
    activeToken = nextToken
    refreshMode = 'invalid'
    await assert.rejects(capabilitiesOptions().queryFn({}), (error) => error.status === 401)
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    assert.equal(useAuthStore.getState().accessToken, null)
  })

  await t.test('cancelled requests and off-origin URLs do not leak credentials', async () => {
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(apiClient.get('/protected/cancelled', { signal: controller.signal }), (error) => error.cancelled === true)
    await assert.rejects(apiClient.get('https://outside.invalid/api/v1/protected'), (error) => error.message.includes('outside the configured API'))
  })
})
