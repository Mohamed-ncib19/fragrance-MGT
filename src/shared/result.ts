export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LOCKED'
  | 'INVALID_STATE'
  | 'INTERNAL'

export interface AppErrorShape {
  code: ErrorCode
  /** Shown to the user as is: French, specific, says what to do. */
  message: string
  /** Field path → message, for forms. */
  fields?: Record<string, string>
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorShape }

/** An expected failure. Anything else thrown is treated as a bug and hidden. */
export class AppError extends Error implements AppErrorShape {
  readonly code: ErrorCode
  readonly fields?: Record<string, string>

  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.fields = fields
  }
}
