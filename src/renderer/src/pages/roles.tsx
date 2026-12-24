import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { PERMISSION_KEYS, type PermissionKey } from '@shared/permissions'
import { roleInputSchema } from '@shared/schemas'
import type { RoleSummary } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { useUser } from '@/lib/session'
import { EditSheet } from '@/components/edit-sheet'
import { ConfirmDialog, ErrorState, ListSkeleton, PageHeader, Panel } from '@/components/feedback'
import { Field } from '@/components/form'
import { PermissionEditor } from '@/components/permission-editor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { refreshTeam, rolesQuery } from './users'

export function RolesPage() {
  const me = useUser()
  const roles = useQuery(rolesQuery)
  const [editing, setEditing] = useState<RoleSummary | 'new' | null>(null)
  const [removing, setRemoving] = useState<RoleSummary | null>(null)
  const remove = useMutation({
    mutationFn: (role: RoleSummary) => call(api.roles.remove({ id: role.id })),
    onSuccess: (_data, role) => {
      refreshTeam()
      toast.success(`Rôle « ${role.name} » supprimé`)
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  const canEdit = (role: RoleSummary): boolean => role.canEdit && (me.isOwner || me.roleName !== role.name)

  return (
    <>
      <PageHeader
        title="Rôles et droits"
        description="Un rôle regroupe les droits d'un poste. Le modifier change aussitôt les droits de toutes les personnes qui l'ont."
        actions={<Button onClick={() => setEditing('new')}><Plus />Créer un rôle</Button>}
      />
      <Panel>
        {roles.isPending && <ListSkeleton />}
        {roles.isError && <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />}
        {roles.data && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Rôle</TableHead>
                <TableHead className="text-right">Droits</TableHead>
                <TableHead className="text-right">Personnes</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.data.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="py-3 pl-5 whitespace-normal">
                    <p className="font-medium">{role.name}</p>
                    <p className="text-muted-foreground">{role.description}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    {role.grantsAll ? 'Tous' : `${role.permissions.length} sur ${PERMISSION_KEYS.length}`}
                  </TableCell>
                  <TableCell className="text-right">{role.userCount}</TableCell>
                  <TableCell className="w-56 pr-4 text-right">
                    {!role.isSystem && role.userCount === 0 && canEdit(role) && (
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setRemoving(role)}>
                        Supprimer
                      </Button>
                    )}
                    {canEdit(role) && (
                      <Button variant="outline" size="sm" className="ml-2" onClick={() => setEditing(role)}
                        aria-label={`Modifier le rôle ${role.name}`}>
                        Modifier
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {editing && <RoleSheet {...(editing !== 'new' && { role: editing })} onClose={() => setEditing(null)} />}
      {removing && (
        <ConfirmDialog
          open onOpenChange={(open) => !open && setRemoving(null)} destructive
          title={`Supprimer le rôle « ${removing.name} » ?`} description="Personne n'a ce rôle. Cette suppression est définitive."
          confirmLabel="Supprimer le rôle" onConfirm={() => remove.mutate(removing)}
        />
      )}
    </>
  )
}

const roleForm = roleInputSchema.omit({ permissions: true })
type RoleForm = z.input<typeof roleForm>

function RoleSheet({ role, onClose }: { role?: RoleSummary; onClose: () => void }) {
  const form = useForm<RoleForm>({
    resolver: zodResolver(roleForm),
    defaultValues: { name: role?.name ?? '', description: role?.description ?? '' }
  })
  const [permissions, setPermissions] = useState(new Set<PermissionKey>(role?.permissions))
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (values: RoleForm) => {
      const input = { ...values, permissions: [...permissions] }
      return call(role ? api.roles.update({ ...input, id: role.id }) : api.roles.create(input))
    },
    onSuccess: (saved) => {
      refreshTeam()
      toast.success(role ? `Rôle « ${saved.name} » enregistré` : `Rôle « ${saved.name} » créé`)
      onClose()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'description']))
  })
  const { errors } = form.formState
  return (
    <EditSheet
      title={role?.name ?? 'Nouveau rôle'}
      description={role ? `${role.userCount} personne${role.userCount > 1 ? 's' : ''} avec ce rôle` : 'Nommez le poste, puis cochez ce qu\'il permet.'}
      error={error} pending={save.isPending} submitLabel={role ? 'Enregistrer' : 'Créer le rôle'} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        save.mutate(values)
      })}
    >
      <Field label="Nom du rôle" error={errors.name?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('name')} />}
      </Field>
      <Field label="Description" optional error={errors.description?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('description')} />}
      </Field>
      <div className="border-t pt-5">
        <PermissionEditor value={permissions} onChange={setPermissions} />
      </div>
    </EditSheet>
  )
}
