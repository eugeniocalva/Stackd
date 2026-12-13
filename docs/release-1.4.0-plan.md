# Release 1.4.0 — Google Play and the App Store (plan, 2026-12-13)

One version on both stores, from one commit (unified release policy). Both
stores carry **1.3.1**:

| Store | Live today | Ships now |
|---|---|---|
| Google Play | 1.3.1 · versionCode 10301 | **1.4.0 · versionCode 10400** |
| App Store | 1.3.1 · build 10305 | **1.4.0 · build 10405** (TestFlight 10400–10404 were test builds of the same version) |

App code: commit `6761c5a` (TestFlight 10405 and the Android bundle are built
from it). `docs/release-checklist.md` is the mechanical list;
`docs/release-1.3.1-plan.md` and `release-1.2.2-plan.md` have the console
lessons.

---

## 1. What ships (since 1.3.1)

- **Quick add** — a typed line in the + menu fills an entry (`quick-add-plan.md`).
- **Money pad** — a calculator on every money field (`money-pad-plan.md`).
- **Tags picker** — create, edit, remove and delete tags in the sheet.
- **Keyboard** — closes on a sheet, a tap outside or a drag; no ‹ › ✓ bar on iPhone; follows the app theme.
- **Look** — dark theme on pure black, a bigger app icon with iPhone Dark /
  Tinted and Android Themed versions, a one-line launch screen on black.
- **Analytics** — the figures count between Today and the month end; the
  upcoming note on two lines; the selected ring slice is never cut.
- **Goals** — the % inside a 24 px bar, today's tick, rollover lines, the
  editor header like the other edit pages.
- **Opening balances** belong to the account (no "Adjustment" category to pick or budget).
- **Fix** — an account emptied to zero no longer shows "-€0.00" (BUG-221).

Data collected: unchanged (*Data Not Collected* on Apple, nothing on Play's
Data safety). Quick add reads only the typed line, on the device.

---

## 2. Release notes (paste into both stores)

Under Play's 500 characters each. Feature names are the app's own
(`qa.label`, `nav.analytics`, `budget.title`).

**English (en-US, en-GB)** (445)
> New Quick add: type a line like “24.80 lunch yesterday” in the + menu and Stack'd fills in the entry. Amount fields open a calculator, so you can add up a bill as you go. Create and manage tags right in the tag picker. A true-black dark theme, a bigger app icon with Dark and Tinted versions, and a new launch screen. Goals show today on each budget bar and which budgets roll over. Analytics counts up to the month-end balance. Plus many fixes.

**Français (fr-FR)**
> Nouvel Ajout rapide : tapez une ligne comme « 24,80 déjeuner hier » dans le menu + et Stack'd remplit l'opération. Les montants s'ouvrent sur une calculatrice pour additionner une note. Créez et gérez vos étiquettes depuis le sélecteur. Un thème sombre noir intense, une icône plus grande avec versions sombre et teintée, et un nouvel écran de lancement. Objectifs montre aujourd'hui sur chaque barre et les budgets avec report. Et de nombreuses corrections.

**Italiano (it-IT)**
> Nuova Aggiunta rapida: scrivi una riga come “24,80 pranzo ieri” nel menu + e Stack'd compila la voce. I campi importo aprono una calcolatrice per sommare un conto. Crea e gestisci i tag direttamente dal selettore. Un tema scuro nero puro, un'icona più grande con versioni scura e colorata e una nuova schermata di avvio. Obiettivi mostra oggi su ogni barra e quali budget hanno il riporto. Statistiche conta fino al saldo di fine mese. E molte correzioni.

**Español (es-ES)**
> Nuevo Añadido rápido: escribe una línea como «24,80 comida ayer» en el menú + y Stack'd rellena el registro. Los importes abren una calculadora para sumar una cuenta. Crea y gestiona etiquetas desde el selector. Un tema oscuro negro puro, un icono más grande con versiones oscura y tintada, y una nueva pantalla de inicio. Objetivos muestra hoy en cada barra y qué presupuestos tienen arrastre. Estadísticas cuenta hasta el saldo de fin de mes. Y muchas correcciones.

**Português (pt-PT)**
> Nova Adição rápida: escreva uma linha como «24,80 almoço ontem» no menu + e o Stack'd preenche o registo. Os montantes abrem uma calculadora para somar uma conta. Crie e gira etiquetas no seletor. Um tema escuro preto puro, um ícone maior com versões escura e tingida e um novo ecrã de arranque. Objetivos mostra hoje em cada barra e que orçamentos têm transição. Estatísticas conta até ao saldo de fim do mês. E muitas correções.

**Play format** — one box: wrap each text in its tag, `<en-GB>…</en-GB>`,
`<fr-FR>…</fr-FR>`, `<it-IT>…</it-IT>`, `<es-ES>…</es-ES>`, `<pt-PT>…</pt-PT>`.

---

## 3. Description — two bullets change (both stores, every language)

The full description (`store-listing.md` §1b) stays, except bullet 2 (logging)
and bullet 5 (Goals), which now name Quick add, the calculator and the
rollover. Replace those two lines:

- **en** — `- Log an expense, an income or a transfer in a few taps, or type one line ("24.80 lunch yesterday") and Quick add fills it in. Amount fields open a calculator. Each category keeps its own tags, so the right ones come first.`
  `- Goals: a monthly budget per category, with today marked on each bar, rollover budgets that carry what's left (or what's over) into next month, and how the month will actually end.`
- **fr** — `- Enregistrez une dépense, un revenu ou un virement en quelques touches, ou tapez une ligne (« 24,80 déjeuner hier ») et l'Ajout rapide la remplit. Les montants s'ouvrent sur une calculatrice. Chaque catégorie garde ses propres étiquettes, proposées en premier.`
  `- Objectifs : un budget mensuel par catégorie, avec aujourd'hui marqué sur chaque barre, des budgets avec report qui reportent le reste (ou le dépassement) sur le mois suivant, et comment le mois va réellement se terminer.`
- **it** — `- Registra una spesa, un'entrata o un trasferimento in pochi tocchi, oppure scrivi una riga ("24,80 pranzo ieri") e l'Aggiunta rapida la compila. I campi importo aprono una calcolatrice. Ogni categoria ha i suoi tag, proposti per primi.`
  `- Obiettivi: un budget mensile per categoria, con oggi segnato su ogni barra, budget con riporto che portano l'avanzo (o lo sforamento) al mese dopo, e come finirà davvero il mese.`
- **es** — `- Registra un gasto, un ingreso o una transferencia en unos toques, o escribe una línea («24,80 comida ayer») y el Añadido rápido la rellena. Los importes abren una calculadora. Cada categoría tiene sus propias etiquetas, que aparecen primero.`
  `- Objetivos: un presupuesto mensual por categoría, con hoy marcado en cada barra, presupuestos con arrastre que pasan lo que sobra (o lo que se pasa) al mes siguiente, y cómo va a terminar el mes de verdad.`
- **pt** — `- Registe uma despesa, um rendimento ou uma transferência em poucos toques, ou escreva uma linha («24,80 almoço ontem») e a Adição rápida preenche-a. Os montantes abrem uma calculadora. Cada categoria tem as suas etiquetas, que aparecem primeiro.`
  `- Objetivos: um orçamento mensal por categoria, com hoje marcado em cada barra, orçamentos com transição que passam o que sobra (ou o que excede) para o mês seguinte, e como o mês vai realmente acabar.`

Subtitle, short description, keywords and promotional text are unchanged.

---

## 4. Images

All regenerated from the 1.4.0 app (dark on pure black, demo data of
`tools/seed.cjs`), copied to `Desktop\Stackd-1.4.0-store-assets\`. No alpha
channel except the Pro product icon (Play asks for 32-bit there).

| Folder | What | Goes to |
|---|---|---|
| `apple-6.3/<lang>/` | 9 per language, 1206×2622: 01 home, 02 quick add, 03 goals, 04 analytics, 05 history, 06 money pad, 07 insights, 08 home (light), 09 loans | App Store Connect → 1.4.0 → *iPhone com Dynamic Island (ecrã médio)* — replace all |
| `play/<lang>/` | the same 9 at 1080×1920; **upload 01–08** (Play allows 8; 09 loans is Apple-only) | Play → Main store listing → Phone screenshots — replace all (the old `00-widgets` shot showed the navy widgets: remove it) |
| `apple-banners/<lang>/` | header 3840×1646, search 3840×2560, black | App Store Connect → Informação da página de produto (optional artwork) |
| `play/feature-graphic.png` | 1024×500, black | Play → Main store listing → Feature graphic |
| `play/icon-512.png` | 512×512, the new 58 % logo | Play → Main store listing → App icon |
| `play/pro-icon-512.png` | 512×512 | Play → stackd_pro product icon (unchanged design, black ground) |

The App Store icon comes from the build (10405), nothing to upload.

---

## 5. Who does what

### A. Me
Screenshots and graphics (§4), notes (§2, §3), the Android bundle
`Desktop\Stackd-1.4.0-10400.aab`. After both submissions: tag **`v1.4.0`** on
`6761c5a` and push it.

### B. You — Google Play Console
1. **Test and release → Production → Create new release**: upload
   `Stackd-1.4.0-10400.aab`, release name `1.4.0`, paste the Play-format notes (§2).
2. **Main store listing** (each language): replace the phone screenshots
   (01–08), the feature graphic and the app icon; edit bullets 2 and 5 of the
   full description (§3).
3. App content: nothing changes.
4. Rollout: staged 20 % recommended (`release-checklist.md` §10) → **Send for review**.

### C. You — App Store Connect
1. **+ → iOS → `1.4.0`**, build **1.4.0 (10405)**.
2. **What's New**: each localization from §2; **Description**: bullets 2 and 5 (§3).
3. **Screenshots**: replace all 9 per localization; optional header / search artwork.
4. **App Review notes** (suggested): *1.4.0 adds Quick add (a typed line in the
   + menu fills a new entry) and a calculator on amount fields. Everything runs
   on the device; no data leaves it.*
5. Release: manual if Play is held for review, else automatic; phased release optional.
   **Add for Review → Submit**.

### D. After release
Both store pages show 1.4.0, the new screenshots, *Get / Install* (not a
price). Update on your phones: the new icon, the black launch screen.
A fix after submission: iOS build **10406+** (same version); a new Play bundle
needs **1.4.1 / 10401**, and iOS then moves to 1.4.1 too.

---

## 6. Not in this release

The website (stackdplatform.com, `StackdSite`) still shows the navy dark
theme and the old icon in its hero and link-preview images — a separate
update in that repository.
