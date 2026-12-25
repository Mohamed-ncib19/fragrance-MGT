import { AppError } from '@shared/result'

const LOCKED = ['EBUSY', 'EPERM', 'EACCES', 'EROFS']
const UNREACHABLE = ['ENOENT', 'ENOTDIR', 'ENODEV', 'ENXIO', 'EIO', 'ENOTCONN', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'UNKNOWN']

/** What a person can do about a disk error. Null when it is not one. */
export function fileProblem(error: unknown): AppError | null {
  if (error instanceof AppError) return error
  const code = (error as NodeJS.ErrnoException | null)?.code ?? ''
  if (LOCKED.includes(code)) {
    return new AppError('CONFLICT', "Impossible d'écrire ce fichier. S'il est ouvert, fermez-le, ou choisissez un autre emplacement.")
  }
  if (['ENOSPC', 'EDQUOT', 'SQLITE_FULL'].includes(code)) return new AppError('CONFLICT', "Il n'y a plus assez de place sur ce disque.")
  if (UNREACHABLE.includes(code)) {
    return new AppError('NOT_FOUND', "Cet emplacement n'est pas accessible. Vérifiez que la clé USB, le disque ou le réseau est bien connecté.")
  }
  return null
}
