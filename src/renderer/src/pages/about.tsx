import { useQuery } from '@tanstack/react-query'
import { api, call } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { useUser } from '@/lib/session'
import { AppIcon } from '@/components/brand/logo'
import { ErrorState, ListSkeleton, PageHeader, Panel } from '@/components/feedback'
import { UpdatePanel } from '@/components/update-panel'
import { Button } from '@/components/ui/button'

export function AboutPage() {
  const user = useUser()
  const { cart } = useCart()
  const info = useQuery({ queryKey: ['app-info'], queryFn: () => call(api.app.info()) })
  return (
    <>
      <PageHeader title="Application" description="La version installée, ses mises à jour et l'emplacement de vos données." />
      <Panel>
        {info.isPending && <ListSkeleton rows={2} />}
        {info.isError && <ErrorState error={info.error} onRetry={() => void info.refetch()} />}
        {info.data && (
          <div className="grid gap-6 p-6">
            <div className="flex items-center gap-4">
              <AppIcon className="size-14" />
              <div>
                <p className="text-2xl leading-tight font-semibold tracking-tight">{info.data.name}</p>
                <p className="text-muted-foreground">Version {info.data.version}</p>
              </div>
            </div>
            <dl className="grid gap-4 text-sm">
              <div>
                <dt className="font-medium">Vos données</dt>
                <dd className="mt-1 break-all text-muted-foreground">{info.data.dataFolder}</dd>
              </div>
              <div>
                <dt className="font-medium">Version de la base</dt>
                <dd className="mt-1 text-muted-foreground">{info.data.schemaVersion}</dd>
              </div>
            </dl>
            {user.can('settings.manage') && (
              <Button variant="outline" className="justify-self-start" onClick={() => void api.app.openDataFolder()}>
                Ouvrir le dossier de données
              </Button>
            )}
          </div>
        )}
      </Panel>
      {user.can('updates.manage') && (
        <Panel className="p-6">
          <UpdatePanel
            check={api.updates.check} install={api.updates.install}
            blocked={cart.lines.length > 0 ? 'Une vente est en cours. Terminez-la ou videz le panier avant d\'installer.' : null}
          />
        </Panel>
      )}
    </>
  )
}
