import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import type { MiskApi } from '@shared/ipc/contract'
import type { AppErrorShape, ErrorCode, Result } from '@shared/result'

declare global {
  interface Window {
    misk: MiskApi
  }
}

export class ApiError extends Error {
  readonly code: ErrorCode
  readonly fields: Record<string, string>

  constructor({ code, message, fields }: AppErrorShape) {
    super(message)
    this.code = code
    this.fields = fields ?? {}
  }
}

/** Turns a refused operation into an exception, as queries and forms expect. */
export async function call<T>(request: Promise<Result<T>>): Promise<T> {
  const result = await request
  if (!result.ok) throw new ApiError(result.error)
  return result.data
}

export const api = window.misk

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Une erreur inattendue s'est produite."

/**
 * Puts the server's messages under the fields they concern. Returns the general
 * message when no field of this form could show it.
 */
export function showFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  names: readonly Path<T>[]
): string | null {
  const fields = error instanceof ApiError ? error.fields : {}
  const shown = names.filter((name) => fields[name])
  shown.forEach((name, index) => setError(name, { message: fields[name] }, { shouldFocus: index === 0 }))
  return shown.length > 0 ? null : errorMessage(error)
}
