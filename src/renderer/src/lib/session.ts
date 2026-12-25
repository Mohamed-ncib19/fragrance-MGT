import { createContext, useContext } from 'react'
import { QueryCache, MutationCache, QueryClient, queryOptions } from '@tanstack/react-query'
import type { PermissionKey } from '@shared/permissions'
import type { Result } from '@shared/result'
import type { AppState, SessionUser, UpdateState } from '@shared/types'
import { ApiError, api, call } from './api'

export const appStateQuery = queryOptions({
  queryKey: ['app-state'],
  queryFn: () => call(api.app.state()),
  staleTime: Infinity
})

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => call(api.auth.me()),
  staleTime: Infinity
})

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: () => call(api.settings.get())
})

/** Read again at each visit: a disk may have been unplugged meanwhile. */
export const backupsQuery = queryOptions({
  queryKey: ['backups'],
  queryFn: () => call(api.backups.state())
})

const BUSY: readonly UpdateState['status'][] = ['checking', 'downloading', 'installing']

/** Read often while something moves, rarely otherwise. The recovery screen has its own access. */
export const updateQuery = (read: () => Promise<Result<UpdateState>> = api.updates.state) => queryOptions({
  queryKey: ['update'],
  queryFn: () => call(read()),
  refetchInterval: ({ state: { data } }) => (data?.status === 'unsupported' ? false : data && BUSY.includes(data.status) ? 700 : 60_000)
})

/** Rights may have changed since the screen opened: read them again. */
const onRefused = (error: unknown): void => {
  if (error instanceof ApiError && ['UNAUTHENTICATED', 'FORBIDDEN', 'PASSWORD_CHANGE_REQUIRED'].includes(error.code)) {
    void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey })
  }
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onRefused }),
  mutationCache: new MutationCache({ onError: onRefused }),
  defaultOptions: {
    // Local calls either work or fail for a reason: retrying hides it.
    queries: { retry: false, refetchOnWindowFocus: false, networkMode: 'always' },
    mutations: { retry: false, networkMode: 'always' }
  }
})

/** Forgets everything read under the previous account. */
export function startSession(user: SessionUser | null): void {
  queryClient.removeQueries({
    predicate: ({ queryKey }) => queryKey[0] !== 'app-state' && queryKey[0] !== 'session'
  })
  queryClient.setQueryData(sessionQuery.queryKey, user)
}

/** After a restoration: other data, other accounts, everybody signs in again. */
export function adoptRestored(state: AppState): void {
  startSession(null)
  queryClient.setQueryData(appStateQuery.queryKey, state)
}

/**
 * Given by the gate that chooses between the login and the application. Reading
 * the session query in each screen instead would let a screen redraw after the
 * sign-out but before the gate has removed it, with nobody signed in.
 */
export const UserContext = createContext<SessionUser | null>(null)

/** The signed-in user. Only used under the signed-in part of the application. */
export function useUser(): SessionUser & { can: (permission: PermissionKey) => boolean } {
  const data = useContext(UserContext)
  if (!data) throw new Error('useUser requires a session')
  return { ...data, can: (permission) => data.permissions.includes(permission) }
}
