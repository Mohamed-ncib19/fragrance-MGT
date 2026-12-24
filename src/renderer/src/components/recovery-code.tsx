import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** Shown once. Leaving requires confirming that the code was written down. */
export function RecoveryCode({ code, doneLabel, onDone }: { code: string; doneLabel: string; onDone: () => void }) {
  const [noted, setNoted] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <div className="grid gap-5">
      <div className="rounded-xl border border-gold/50 bg-card p-5">
        <p className="text-sm font-medium">Votre code de secours</p>
        <p data-selectable data-testid="recovery-code" className="mt-2 text-2xl font-semibold tracking-wide break-words">
          {code}
        </p>
        <Button
          type="button" variant="outline" size="sm" className="mt-3"
          onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? 'Code copié' : 'Copier le code'}
        </Button>
      </div>
      <p className="max-w-[60ch] text-sm text-muted-foreground">
        Ce code est le seul moyen de retrouver l'accès si vous oubliez votre mot de passe. Notez-le sur papier et
        gardez-le hors de la boutique. Il ne sera plus affiché.
      </p>
      <Label className="items-start gap-3 leading-snug font-normal">
        <Checkbox checked={noted} onCheckedChange={(value) => setNoted(value === true)} />
        J'ai noté ce code dans un endroit sûr
      </Label>
      <Button size="lg" disabled={!noted} onClick={onDone} className="justify-self-start">
        {doneLabel}
      </Button>
    </div>
  )
}
