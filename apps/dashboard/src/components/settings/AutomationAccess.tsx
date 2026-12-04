import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const WRITE_SCOPE = 'applications:readwrite';

export function AutomationAccess() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [allowWrite, setAllowWrite] = useState(false);

  useEffect(() => {
    fetch('/api/automation/key', { credentials: 'include' })
      .then((response) => {
        if (!response.ok) throw new Error('load failed');
        return response.json() as Promise<{ configured: boolean; scopes?: string[] }>;
      })
      .then((data) => {
        const write = Boolean(data.scopes?.includes(WRITE_SCOPE));
        setConfigured(data.configured);
        setCanWrite(write);
        setAllowWrite(write);
      })
      .catch(() => toast.error("Impossible de charger l'accès n8n"));
  }, []);

  async function generate() {
    if (configured && !window.confirm('Régénérer la clé ? La clé utilisée par n8n cessera de fonctionner immédiatement.')) return;
    setBusy(true);
    try {
      const response = await fetch('/api/automation/key', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopes: allowWrite ? [WRITE_SCOPE] : [] }),
      });
      if (!response.ok) throw new Error('generate failed');
      const data = await response.json() as { token: string; scopes?: string[] };
      setToken(data.token);
      setConfigured(true);
      setCanWrite(Boolean(data.scopes?.includes(WRITE_SCOPE)));
    } catch {
      toast.error('Impossible de générer la clé n8n');
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!window.confirm("Révoquer la clé ? Le workflow n8n perdra l'accès aux plateformes.")) return;
    setBusy(true);
    try {
      const response = await fetch('/api/automation/key', {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error('revoke failed');
      setToken('');
      setConfigured(false);
      setCanWrite(false);
      toast.success('Clé n8n révoquée');
    } catch {
      toast.error('Impossible de révoquer la clé n8n');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      toast.success('Clé copiée');
    } catch {
      toast.error('Copie impossible, sélectionne la clé manuellement');
    }
  }

  return (
    <div className="rounded-lg border p-4 flex flex-col gap-3">
      <div>
        <p className="text-sm font-medium">Accès n8n</p>
        <p className="text-xs text-muted-foreground mt-1">
          Par défaut, cette clé permet uniquement de lire la liste de tes plateformes.
        </p>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="automation-applications-write"
          checked={allowWrite}
          disabled={busy || configured === null}
          onCheckedChange={(value) => setAllowWrite(value === true)}
        />
        <Label htmlFor="automation-applications-write" className="text-xs font-normal leading-snug">
          Autoriser aussi la lecture et la gestion des candidatures : la clé pourra lire tes candidatures et tes
          offres (sans les notes ni les contacts), ajouter une offre, changer un statut et ajouter un entretien ou un
          événement. Elle ne pourra ni supprimer, ni modifier l'historique, les notes, les contacts ou les relances.
          Garde-la secrète : elle n'expire pas tant que tu ne la révoques pas. S'applique à la prochaine clé générée.
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">
        {configured === null
          ? 'Chargement…'
          : configured
            ? canWrite ? 'Clé active — plateformes + lecture et gestion des candidatures' : 'Clé active — lecture des plateformes'
            : 'Aucune clé active'}
      </p>
      {token && (
        <div className="flex flex-col gap-2">
          <p className="text-xs">Copie cette clé dans n8n maintenant. Elle ne sera plus affichée après avoir quitté cette page.</p>
          <Input value={token} readOnly autoComplete="off" spellCheck={false} aria-label="Clé n8n" />
          <Button variant="outline" size="sm" className="w-fit" onClick={copy}>Copier la clé</Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={generate} disabled={busy || configured === null}>
          {configured ? 'Régénérer la clé' : 'Créer une clé'}
        </Button>
        {configured && (
          <Button variant="outline" size="sm" onClick={revoke} disabled={busy}>Révoquer</Button>
        )}
      </div>
    </div>
  );
}
