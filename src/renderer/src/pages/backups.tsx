import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { ArchiveRestore, CircleCheck, FileDown, FolderOpen, HardDriveDownload, MessageCircle, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { readablePhone } from '@shared/phone'
import { whatsappSchema } from '@shared/schemas'
import type { BackupEntry, BackupState } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { fileSize, plural, useFormat } from '@/lib/format'
import { BACKUP_KIND_LABELS, BACKUP_OPTIONS } from '@/lib/labels'
import { backupsQuery, queryClient, settingsQuery } from '@/lib/session'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { RestoreDialog } from '@/components/restore-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const DAY_MS = 86_400_000
/** Beyond this, a copy outside the computer no longer protects much. */
const STALE_DAYS = 7

const refresh = (): void => {
  for (const { queryKey } of [backupsQuery, settingsQuery]) void queryClient.invalidateQueries({ queryKey })
}

export function BackupsPage() {
  const state = useQuery(backupsQuery)
  const create = useMutation({
    mutationFn: () => call(api.backups.create()),
    onSuccess: (file) => file && toast.success('Sauvegarde créée et vérifiée', { description: file.name }),
    onSettled: refresh
  })
  const choose = useMutation({
    mutationFn: (source: number | File | null) =>
      call(source === null ? api.backups.pick() : typeof source === 'number' ? api.backups.preview({ id: source }) : api.backups.drop(source)),
    onError: refresh
  })
  const preview = choose.data
  const error = create.error ?? choose.error

  return (
    <>
      <PageHeader
        title="Sauvegardes" description="Des copies complètes de vos données : ventes, clients, stock, comptes et photos."
        actions={
          <>
            <SubmitButton type="button" variant="outline" pending={choose.isPending && choose.variables === null} onClick={() => choose.mutate(null)}>
              {!(choose.isPending && choose.variables === null) && <ArchiveRestore />}Restaurer un fichier
            </SubmitButton>
            <SubmitButton type="button" pending={create.isPending} onClick={() => create.mutate()}>
              {!create.isPending && <HardDriveDownload />}Sauvegarder maintenant
            </SubmitButton>
          </>
        }
      />
      <FormError message={error && errorMessage(error)} />
      {state.isPending && <Panel><ListSkeleton rows={6} /></Panel>}
      {state.isError && <Panel><ErrorState error={state.error} onRetry={() => void state.refetch()} /></Panel>}
      {state.data && (
        <>
          <Safety state={state.data} now={state.dataUpdatedAt} />
          <Automatic state={state.data} />
          <WhatsApp saved={state.data.whatsappPhone} />
          <DropZone pending={choose.isPending && choose.variables instanceof File} onFile={(file) => choose.mutate(file)} />
          <History entries={state.data.entries} localFolder={state.data.localFolder} busyId={choose.isPending && typeof choose.variables === 'number' ? choose.variables : null} onRestore={(id) => choose.mutate(id)} />
        </>
      )}
      {preview && (
        <RestoreDialog
          preview={preview} onClose={() => choose.reset()}
          restore={(password) => call(api.backups.restore({ token: preview.token, password }))}
        />
      )}
    </>
  )
}

/** The one question that matters: would the shop survive the loss of this computer? */
function Safety({ state, now }: { state: BackupState; now: number }) {
  const { moment } = useFormat()
  const { lastOutsideAt, lastSuccessAt } = state
  const days = lastOutsideAt === null ? null : Math.floor((now - lastOutsideAt) / DAY_MS)
  const isSafe = days !== null && days < STALE_DAYS
  const Icon = isSafe ? ShieldCheck : ShieldAlert
  return (
    <Panel guide="backup-place" className="flex items-center gap-5 p-6">
      <Icon className={isSafe ? 'size-9 shrink-0 text-success' : 'size-9 shrink-0 text-warning'} />
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">
          {isSafe ? 'Vos données ont une copie ailleurs' : days === null ? "Aucune copie en dehors de cet ordinateur" : `Votre copie extérieure a ${plural(days, 'jour')}`}
        </h2>
        <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">
          {isSafe
            ? `Dernière copie extérieure le ${moment(lastOutsideAt!)}.`
            : "En cas de panne ou de vol, ce qui n'est que sur cet ordinateur est perdu. Choisissez un dossier sur une clé USB ou un autre disque."}
          {lastSuccessAt !== null && lastSuccessAt !== lastOutsideAt && ` Dernière sauvegarde sur cet ordinateur le ${moment(lastSuccessAt)}.`}
        </p>
      </div>
    </Panel>
  )
}

function Automatic({ state }: { state: BackupState }) {
  const configure = useMutation({
    mutationFn: (autoBackup: BackupState['autoBackup']) => call(api.backups.configure({ autoBackup })),
    onSuccess: () => toast.success('Fréquence enregistrée'), onSettled: refresh
  })
  const pick = useMutation({ mutationFn: () => call(api.backups.pickFolder()), onSettled: refresh })
  const forget = useMutation({
    mutationFn: () => call(api.backups.forgetFolder()), onSuccess: () => toast.success('Dossier retiré. Ses fichiers y restent.'), onSettled: refresh
  })
  const error = configure.error ?? pick.error ?? forget.error
  const isOff = state.autoBackup === 'off'
  return (
    <Panel className="grid gap-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Sauvegarde automatique</h2>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
            {isOff
              ? 'Arrêtée. Pensez à sauvegarder vous-même.'
              : `Faite peu après l'ouverture de l'application. Les 30 dernières sont gardées dans chaque dossier.`}
          </p>
        </div>
        <Field label="Fréquence" className="w-48">
          {(props) => (
            <Select value={state.autoBackup} onValueChange={(value) => configure.mutate(value as BackupState['autoBackup'])}>
              <SelectTrigger {...props} disabled={configure.isPending}><SelectValue /></SelectTrigger>
              <SelectContent position="popper">
                {BACKUP_OPTIONS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <dl className="grid divide-y rounded-lg border">
        <Place label="Sur cet ordinateur" path={state.localFolder}>
          <Button variant="ghost" onClick={() => void api.backups.openFolder()}><FolderOpen />Ouvrir</Button>
        </Place>
        <Place
          label="Copie ailleurs" path={state.folder}
          empty="Clé USB, disque externe, dossier du réseau, Google Drive ou OneDrive. Choisissez un endroit privé : la sauvegarde n'est pas protégée par un mot de passe."
          status={state.folder && (state.isFolderAvailable
            ? <StatusBadge tone={state.isFolderOutside ? 'success' : 'warning'}>{state.isFolderOutside ? 'Accessible' : 'Même disque'}</StatusBadge>
            : <StatusBadge tone="warning">Non connecté</StatusBadge>)}
          note={state.folder && state.isFolderAvailable && !state.isFolderOutside
            ? "Ce dossier est sur le même disque que vos données : une panne les emporterait ensemble. Préférez une clé USB ou un disque externe."
            : undefined}
        >
          {state.folder && <Button variant="ghost" disabled={forget.isPending} onClick={() => forget.mutate()}>Retirer</Button>}
          <SubmitButton type="button" variant="outline" pending={pick.isPending} onClick={() => pick.mutate()}>
            {state.folder ? 'Changer' : 'Choisir un dossier'}
          </SubmitButton>
        </Place>
      </dl>
      <FormError message={error && errorMessage(error)} />
    </Panel>
  )
}

function Place({ label, path, empty, status, note, children }: {
  label: string; path: string | null; empty?: string; status?: React.ReactNode; note?: string | undefined; children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div className="min-w-64 flex-1">
        <dt className="flex items-center gap-2 text-sm font-medium">{label}{status}</dt>
        <dd className="mt-0.5 max-w-[80ch] text-sm break-all text-muted-foreground">{path ?? <span className="break-normal">{empty}</span>}</dd>
        {note && <dd className="mt-1 max-w-[80ch] text-sm text-warning">{note}</dd>}
      </div>
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

/** No web page can be handed a file: the application brings both side by side, the person drops it in. */
function WhatsApp({ saved }: { saved: string }) {
  type PhoneForm = z.input<typeof whatsappSchema>
  const form = useForm<PhoneForm, unknown, z.output<typeof whatsappSchema>>({
    resolver: zodResolver(whatsappSchema), defaultValues: { phone: saved && readablePhone(saved) }
  })
  const [error, setError] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: async ({ phone }: z.output<typeof whatsappSchema>) => ({ phone, file: await call(api.backups.whatsapp({ phone: `+${phone}` })) }),
    onSuccess: ({ phone }) => form.reset({ phone: readablePhone(phone) }),
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['phone'])),
    onSettled: refresh
  })
  return (
    <Panel guide="backup-whatsapp" className="grid gap-5 p-6">
      <div>
        <h2 className="text-lg font-semibold">Copie par WhatsApp</h2>
        <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">
          Gardez une copie dans votre propre conversation WhatsApp. Elle contient vos clients et vos comptes, sans mot de passe : ne l'envoyez à personne d'autre.
        </p>
      </div>
      <form
        noValidate className="flex flex-wrap items-start gap-x-3 gap-y-4"
        onSubmit={form.handleSubmit((values) => {
          setError(null)
          send.mutate(values)
        })}
      >
        <Field label="Votre numéro WhatsApp" className="w-64" error={form.formState.errors.phone?.message}>
          {(props) => <Input {...props} type="tel" autoComplete="off" placeholder="98 123 456" {...form.register('phone')} />}
        </Field>
        <SubmitButton className="mt-5" pending={send.isPending}>
          {!send.isPending && <MessageCircle />}Préparer la copie et ouvrir WhatsApp
        </SubmitButton>
      </form>
      <FormError message={error} />
      {send.data && !send.isPending && (
        <div role="status" className="grid gap-3 rounded-lg border border-gold/35 bg-accent px-4 py-3.5 text-sm">
          <p className="flex items-start gap-2 font-medium"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /><span className="break-all">Copie prête : {send.data.file.name}</span></p>
          <ol className="grid list-decimal gap-1 pl-5">
            <li>WhatsApp Web s'ouvre dans votre navigateur, sur la conversation du {readablePhone(send.data.phone)}. Connectez-vous si on vous le demande.</li>
            <li>Glissez le fichier, déjà sélectionné dans son dossier, jusque dans la conversation.</li>
            <li>Appuyez sur Envoyer. L'application ne peut pas voir s'il est parti : vérifiez-le dans la conversation.</li>
          </ol>
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void api.backups.openFolder()}><FolderOpen />Ouvrir le dossier</Button>
        </div>
      )}
    </Panel>
  )
}

function DropZone({ pending, onFile }: { pending: boolean; onFile: (file: File) => void }) {
  const [isOver, setIsOver] = useState(false)
  return (
    <section
      data-guide="backup-drop" aria-label="Déposer une sauvegarde" aria-busy={pending}
      className={cn('flex items-center gap-4 rounded-xl border-2 border-dashed border-input px-6 py-7', isOver && 'border-gold bg-accent')}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setIsOver(true)
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setIsOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setIsOver(false)
        const [file] = event.dataTransfer.files
        if (file && !pending) onFile(file)
      }}
    >
      <FileDown className={cn('size-8 shrink-0 text-muted-foreground', isOver && 'text-gold-deep')} />
      <div>
        <h2 className="font-semibold">{pending ? 'Vérification du fichier' : isOver ? 'Lâchez le fichier ici' : 'Déposez ici une sauvegarde pour la restaurer'}</h2>
        <p className="mt-0.5 max-w-[70ch] text-sm text-muted-foreground">
          Celle d'une clé USB, ou celle que vous avez téléchargée depuis WhatsApp. Vous verrez ce qu'elle contient avant de confirmer.
        </p>
      </div>
    </section>
  )
}

function History({ entries, localFolder, busyId, onRestore }: {
  entries: BackupEntry[]; localFolder: string; busyId: number | null; onRestore: (id: number) => void
}) {
  const { moment } = useFormat()
  return (
    <Panel>
      <h2 className="border-b px-5 py-4 text-lg font-semibold">Historique</h2>
      {entries.length === 0 ? (
        <EmptyState title="Aucune sauvegarde pour le moment" description="La première sera faite dans les minutes qui suivent l'ouverture, ou tout de suite avec « Sauvegarder maintenant »." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40 pl-5">Date</TableHead>
              <TableHead>Sauvegarde</TableHead>
              <TableHead>Emplacement</TableHead>
              <TableHead className="w-24 text-right">Taille</TableHead>
              <TableHead className="w-36 pr-5"><span className="sr-only">Action</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="py-2.5 pl-5">{moment(entry.at)}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{BACKUP_KIND_LABELS[entry.kind]}</span>
                  {entry.error && <span className="block text-sm text-destructive">{entry.error}</span>}
                </TableCell>
                <TableCell className="max-w-64 truncate text-muted-foreground" title={entry.folder}>
                  {entry.folder === localFolder ? 'Cet ordinateur' : entry.folder}
                </TableCell>
                <TableCell className="text-right">{entry.sizeBytes === null ? '' : fileSize(entry.sizeBytes)}</TableCell>
                <TableCell className="pr-5 text-right">
                  {entry.error && <StatusBadge tone="danger">Échec</StatusBadge>}
                  {!entry.error && !entry.isAvailable && <StatusBadge tone="neutral">Introuvable</StatusBadge>}
                  {entry.isAvailable && (
                    <SubmitButton type="button" variant="ghost" size="sm" pending={busyId === entry.id} disabled={busyId !== null} onClick={() => onRestore(entry.id)}>
                      Restaurer
                    </SubmitButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  )
}
