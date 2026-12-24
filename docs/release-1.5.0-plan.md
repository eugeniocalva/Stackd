# Release 1.5.0 — Savings Goals (plan, 2026-12-20)

Branch `goals`. Version `1.5.0`: versionCode and iOS build **10500**, iOS
marketing version 1.5 (`npm run version:sync`). Nothing is built, uploaded or
submitted yet: that waits for the owner's go (unified release policy — one
version on both stores). `docs/release-checklist.md` is the mechanical list.

## 1. What ships (since 1.4.0)

- **Savings Goals** — a new Goals tab (piggy bank). Write a goal in one line
  ("3,000 for a holiday next summer"); Stack'd reads it on the phone, asks only
  for what is missing, and plans a monthly amount from your typical month,
  with a comfort level (Comfortable / Tight / At risk), Move / Lower fixes and
  "Why this number?". Mark each month paid when you move the money (one
  transfer in History), pause, edit, catch up, finish. Emergency fund = months
  of fixed costs. `docs/goals-plan.md`.
- **Suggestions** — last month's budget leftover and irregular income can go
  to a goal; a monthly re-check when a plan no longer fits; a short new-month
  check on Home. Every change is previewed and has Undo.
- **Smart Insights** — a Goals section (behind, now Tight / At risk, on track,
  last month's money waiting).
- **Budget** — the old Goals tab (budgets) is now called Budget everywhere. It
  works as before.
- **Tab bar** — six tabs; on narrower phones the bar scrolls sideways.
- **Backup** — goals are in the backup file (Add or Replace on restore).
- **Pro** — the free plan has one active goal; Stack'd Pro has no limit.

Data collected: unchanged (*Data Not Collected* on Apple, nothing on Play's
Data safety). The goal reader and the plan work only on the device, from the
user's own entries; nothing is sent anywhere.

## 2. Release notes (paste into both stores)

Under Play's 500 characters each. Feature names are the app's own
(`nav.goals`, `nav.budget`, `insights.title`).

**English (en-US, en-GB)** (487)
> New Goals tab: write a goal in one line, like “3,000 for a holiday next summer”, and Stack'd plans a monthly amount from your own spending and says how comfortable it is. Mark each month paid when you move the money, pause or catch up anytime. Add last month's budget leftover to a goal, and get a short check at the start of each month. Your budgets now live in the Budget tab. Goals are in your backup. Everything stays on your phone. On your home screen the app is now called Finance.

**Français (fr-FR)**
> Nouvel onglet Objectifs : écrivez un objectif en une ligne, comme « 3 000 pour des vacances l'été prochain », et Stack'd prévoit un montant mensuel d'après vos propres dépenses en indiquant s'il est confortable. Marquez chaque mois payé quand vous déplacez l'argent, mettez en pause ou rattrapez à tout moment. Ajoutez le reste des budgets du mois dernier à un objectif. Vos budgets sont dans l'onglet Budget. Tout reste sur votre téléphone. Sur l'écran d'accueil, l'app s'appelle désormais Finance.

**Italiano (it-IT)**
> Nuova scheda Obiettivi: scrivi un obiettivo in una riga, come “3.000 per una vacanza la prossima estate”, e Stack'd pianifica un importo mensile dalle tue spese e ti dice quanto è sostenibile. Segna ogni mese pagato quando sposti i soldi, metti in pausa o recupera quando vuoi. Aggiungi a un obiettivo l'avanzo dei budget del mese scorso. I budget ora sono nella scheda Budget. Tutto resta sul tuo telefono. Nella schermata Home l'app ora si chiama Finance.

**Español (es-ES)**
> Nueva pestaña Objetivos: escribe un objetivo en una línea, como «3.000 para unas vacaciones el próximo verano», y Stack'd planifica un importe mensual a partir de tus gastos y te dice si es cómodo. Marca cada mes como pagado cuando muevas el dinero, pausa o ponte al día cuando quieras. Añade a un objetivo el sobrante de presupuestos del mes pasado. Tus presupuestos están ahora en la pestaña Presupuesto. Todo se queda en tu teléfono. En tu pantalla de inicio, la app ahora se llama Finance.

**Português (pt-PT)**
> Novo separador Objetivos: escreva um objetivo numa linha, como «3.000 para umas férias no próximo verão», e o Stack'd planeia um valor mensal a partir das suas despesas e diz se é confortável. Marque cada mês como pago quando mover o dinheiro, pause ou recupere quando quiser. Junte a um objetivo a sobra dos orçamentos do mês passado. Os orçamentos estão agora no separador Orçamento. Tudo fica no seu telemóvel. No ecrã principal, a app chama-se agora Finance.

**Play format** — one box: wrap each text in its tag, `<en-GB>…</en-GB>`,
`<fr-FR>…</fr-FR>`, `<it-IT>…</it-IT>`, `<es-ES>…</es-ES>`, `<pt-PT>…</pt-PT>`.

## 3. Description — one new bullet (both stores, every language)

To be written with the store copy (`docs/store-listing.md`): a Goals bullet
next to the Budget one, and every "Goals" that meant budgets renamed to
"Budget".

## 4. Images

Refresh the store screenshots (`tools/store/*`): the six-tab bar, a Goals
list, a goal page and the new-goal plan card. Not done yet.

## 5. Before release

| Step | State |
|---|---|
| Version 1.5.0 / 10500 | done (`version:sync`, `versionSync.test.js` passes) |
| Gates: lint, unit, e2e | see the Phase 7 commit; re-run on the release build |
| `/security-review` (owner rule) | run 2026-12-20 on `goals` vs `main` (src/): no findings. Every new markup sink escapes stored text (goal name, emoji, notes, account and category names), ids from files pass `fileId`/`safeId`, restored goal records are rebuilt field by field by `_goalClean`, and Insights hrefs use `encodeURIComponent` on a `safeId` id. Re-run on the release build. |
| Device checks | open: money pad and keyboard on iOS, Back on Android, the scrolling tab bar by touch, the new-month sheet with the App lock |
| Owner review of `docs/goals-words.md` (Q8) | open |
| UX designer feedback | open |
| Journey steps and capture shots for Goals | open |
| Store description, screenshots | open |
| Merge `goals` into `main`, build AAB + TestFlight, submit | owner's go |
