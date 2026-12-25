import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { refreshShop } from '@/lib/shop'

/** Empty numbers start as null: the schema then says what is missing. */
export const blank = null as unknown as number

/** Saves the form of a side panel, says so, then closes it. */
export function useSave<Values, Result>(
  save: (values: Values) => Promise<Result>, message: string | ((result: Result) => string), onClose: () => void
) {
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: (result) => {
      refreshShop()
      toast.success(typeof message === 'string' ? message : message(result))
      onClose()
    }
  })
  return { error, setError, mutation }
}
