# JobLog

Tracker de candidatures emploi : enregistrez vos offres depuis n'importe quel site, suivez leur avancement, analysez votre CV face à l'offre grâce à l'IA, et configurez des rappels de relance automatiques.

Le projet est composé d'une application web (dashboard + API) et d'une extension navigateur qui s'intègre sur les principaux sites d'offres d'emploi.

## Structure

```
apps/
  dashboard/    React 19 SPA + API Vercel serverless (Node)
  extension/    Extension navigateur (WXT)
packages/
  shared/       Constantes et schémas Zod partagés (@joblog/shared)
```

## Stack

- **Dashboard** : React 19, Vite, TypeScript strict, TanStack Router + Query + Table, Tailwind CSS v4, shadcn/Radix UI, Sonner
- **API** : Vercel serverless functions (point d'entrée unique `api/index.ts`), MongoDB, better-auth, Resend (emails), web-push, Gemini (analyse IA + extraction d'offres), Jina/Firecrawl (scraping de pages tierces), `@vercel/queue` (scraping asynchrone)
- **Extension** : WXT, React 19 — supporte LinkedIn, WTTJ, Indeed, JobTeaser, HelloWork, Glassdoor
- **Shared** : Zod (schémas et types communs)
- **Monorepo** : pnpm workspaces

## Développement

```bash
pnpm install

# Dashboard (port 3000, front + API servies par le même serveur Vite)
pnpm dev:dashboard

# Extension (build watch + navigateur)
pnpm dev:extension

# Builds de production
pnpm build:dashboard
pnpm build:extension

# Tests (tout le monorepo : packages/shared + apps/dashboard)
pnpm test
```

## API d'automatisation (n8n, scripts)

Depuis **Paramètres → Accès n8n**, chaque utilisateur peut générer une clé `jl_n8n_…` (une seule active, affichée une fois, stockée hashée en SHA-256, sans expiration tant qu'elle n'est pas révoquée). Elle s'envoie en `Authorization: Bearer <clé>`.

- **Par défaut** : lecture seule de la liste des plateformes (`GET /api/automation/platforms`).
- **Avec la case cochée** (scope `applications:readwrite`) : **lecture** des candidatures et offres (sans `notes` ni `contact`) et **écritures non destructives** sur une liste blanche d'endpoints existants. Même logique métier et même scoping `userId` que le dashboard.

| Action | Requête | Avec la clé |
|---|---|---|
| Rechercher ses candidatures | `GET /api/applications?search=Devoteam` | `notes` et `contact` retirés |
| Lire une candidature | `GET /api/applications/:id` | `notes` et `contact` retirés |
| Créer une offre | `POST /api/job-postings` (`url`, `source: "manual"`, `title`, `company`, …) | une offre déjà existante (même URL) n'est jamais réécrite : son id est renvoyé avec `cached: true` |
| Créer la candidature liée | `POST /api/applications` (`jobPostingId`, `status`) | idempotent |
| Changer le statut | `PATCH /api/applications/:id` → `{ "status": "rejected" }` | seuls `{ status }` et `{ event }` sont acceptés |
| Ajouter un entretien / un événement | `PATCH /api/applications/:id` → `{ "event": { "type": "interview_scheduled", "at": "2026-12-10T14:30:00.000Z" } }` | |

Interdit avec la clé : suppression (candidature, événement), modification de l'historique, des notes, du contact, des relances ou des champs d'une offre. Limite par clé : 60 lectures et 20 écritures par minute. L'usage de la clé compte comme une activité du compte.

```bash
curl -X PATCH https://joblog.arthurjenck.com/api/applications/<id> \
  -H "Authorization: Bearer $JOBLOG_KEY" -H "Content-Type: application/json" \
  -d '{"event":{"type":"interview_scheduled","at":"2026-12-10T14:30:00.000Z"}}'
```

Côté code, un endpoint n'accepte la clé que s'il le déclare (`automation: 'applications:readwrite'` dans son `method(...)`), et peut restreindre le corps accepté avec `automationBody`. Le `handle` reçoit `authMethod` (`'session' | 'automation' | 'cron' | 'public'`). Les clés existantes, créées sans scope, restent en lecture seule.

## TODO / Roadmap

- **Publication sur les stores** — Chrome Web Store, Firefox AMO, Edge Add-ons. L'extension est buildable mais non soumise. Vérifier les builds Firefox / Edge (WXT les supporte, non testés).
- **Stats avancées** — la sidebar affiche des compteurs ; pas de visualisation (funnel, sources, évolution dans le temps).

---

## Auteur

Arthur Jenck
