# Goals: the reader's words (review copy)

1.5.0, Phase 4 (GL-4), [docs/goals-plan.md](goals-plan.md). Owner review (Q8).

`Goals.read` (`src/goals.js`) reads one typed line into a goal draft. This page is
generated from the word lists in the code (`Goals.GW`) by
`node tools/goals/words-doc.cjs`, so it always matches what the app reads.

**How to review:**
- Strike or fix a word in place, and add missing ones to the end of a row. Any note
  is fine; I'll carry it into the code.
- Words are matched without accents or capitals, and English is always read as well.
- The suggested names (last column) come from the dictionaries (`goals.purpose.*`).
  The user can always change a name.

## 1. Purposes: the words, then the suggested name

### holiday ✈️

| Language | Words read | Suggested name |
|---|---|---|
| English | holiday, holidays, vacation, getaway, trip, travel, honeymoon | Holiday (with summer: Summer holiday) |
| French | vacances, voyage, sejour, escapade, lune de miel | Vacances (with summer: Vacances d'été) |
| Italian | vacanza, vacanze, viaggio, ferie, luna di miele, weekend | Vacanza (with summer: Vacanza estiva) |
| Spanish | vacaciones, viaje, escapada, luna de miel | Vacaciones (with summer: Vacaciones de verano) |
| Portuguese | ferias, viagem, escapadinha, lua de mel | Férias (with summer: Férias de verão) |

### car 🚗

| Language | Words read | Suggested name |
|---|---|---|
| English | car | New car |
| French | voiture, auto | Nouvelle voiture |
| Italian | auto, macchina, automobile | Auto nuova |
| Spanish | coche, auto, carro | Coche nuevo |
| Portuguese | carro, automovel | Carro novo |

### bike 🚲

| Language | Words read | Suggested name |
|---|---|---|
| English | bike, bicycle, motorbike, scooter | New bike |
| French | velo, moto, scooter | Nouveau vélo |
| Italian | bici, bicicletta, moto, scooter, motorino | Bici nuova |
| Spanish | bici, bicicleta, moto, patinete | Bici nueva |
| Portuguese | bicicleta, bike, mota, moto, trotinete | Bicicleta nova |

### laptop 💻

| Language | Words read | Suggested name |
|---|---|---|
| English | laptop, computer, macbook, pc | New laptop |
| French | ordinateur, ordi, portable, macbook, pc | Nouvel ordinateur |
| Italian | portatile, computer, pc, macbook | Computer nuovo |
| Spanish | portatil, ordenador, computadora, pc, macbook | Ordenador nuevo |
| Portuguese | portatil, computador, notebook, pc, macbook | Computador novo |

### phone 📱

| Language | Words read | Suggested name |
|---|---|---|
| English | phone, iphone, smartphone | New phone |
| French | telephone, smartphone, iphone | Nouveau téléphone |
| Italian | telefono, cellulare, smartphone, iphone | Telefono nuovo |
| Spanish | telefono, movil, celular, iphone | Móvil nuevo |
| Portuguese | telemovel, telefone, celular, iphone | Telemóvel novo |

### home 🏠

| Language | Words read | Suggested name |
|---|---|---|
| English | house, home, flat, apartment, deposit, mortgage | Home deposit |
| French | maison, appartement, logement, apport, immobilier | Apport immobilier |
| Italian | casa, appartamento, anticipo, mutuo | Anticipo casa |
| Spanish | casa, piso, apartamento, entrada, hipoteca | Entrada de la casa |
| Portuguese | casa, apartamento, entrada, credito habitacao | Entrada da casa |

### wedding 💍

| Language | Words read | Suggested name |
|---|---|---|
| English | wedding | Wedding |
| French | mariage | Mariage |
| Italian | matrimonio, nozze | Matrimonio |
| Spanish | boda | Boda |
| Portuguese | casamento | Casamento |

### gifts 🎁

| Language | Words read | Suggested name |
|---|---|---|
| English | gift, gifts, present, presents, christmas, xmas | Gifts |
| French | cadeau, cadeaux, noel | Cadeaux |
| Italian | regalo, regali, natale | Regali |
| Spanish | regalo, regalos, navidad | Regalos |
| Portuguese | presente, presentes, prenda, prendas, natal | Prendas |

### course 🎓

| Language | Words read | Suggested name |
|---|---|---|
| English | course, school, study, tuition, degree | Course |
| French | formation, etudes, cours, ecole | Formation |
| Italian | corso, studi, universita, master, scuola | Corso |
| Spanish | curso, estudios, master, universidad, escuela | Curso |
| Portuguese | curso, estudos, mestrado, universidade, escola | Curso |

### baby 👶

| Language | Words read | Suggested name |
|---|---|---|
| English | baby | Baby |
| French | bebe | Bébé |
| Italian | bambino, bebe, neonato | Bebè |
| Spanish | bebe | Bebé |
| Portuguese | bebe | Bebé |

### renovation 🛠️

| Language | Words read | Suggested name |
|---|---|---|
| English | renovation, home renovation, house renovation, kitchen, bathroom, furniture, sofa | Home renovation |
| French | travaux, renovation, cuisine, salle de bain, meubles, canape | Travaux |
| Italian | ristrutturazione, lavori, cucina, bagno, mobili, divano | Ristrutturazione |
| Spanish | reforma, obras, cocina, bano, muebles, sofa | Reforma |
| Portuguese | obras, remodelacao, cozinha, casa de banho, moveis, sofa | Obras |

### emergency 🛟

An emergency fund has no end date: its target is 3 or 6 months of fixed costs.

| Language | Words read | Name |
|---|---|---|
| English | emergency, emergencies, rainy day, safety net, buffer, cushion | Emergency fund |
| French | urgence, urgences, imprevus, coup dur, matelas de securite, epargne de precaution, fonds de secours | Fonds d'urgence |
| Italian | emergenza, emergenze, imprevisti, fondo di emergenza, cuscinetto, fondo cassa | Fondo di emergenza |
| Spanish | emergencia, emergencias, imprevistos, colchon, fondo de emergencia | Fondo de emergencia |
| Portuguese | emergencia, emergencias, imprevistos, fundo de emergencia, almofada, reserva | Fundo de emergência |

## 2. Time

Month names come from the system, so every month name in each language works without a list. A month already past this year means next year. A short form ("Aug", "ago") is read only after one of the "by" words. "May" on its own is not read as the month in English.

| Language | "by" words before a month | "in N months / years" | Seasons: summer · spring · autumn · winter | Next year | Christmas |
|---|---|---|---|---|---|
| English | by, in, until, before, for, at | `in (\d+|a|one|two|three|four|five|six|nine|twelve|eighteen) (month|months|year|years)` | summer · spring · autumn / fall · winter | next year | christmas, xmas |
| French | d'ici, avant, en, pour, jusqu, a | `(dans|d'ici) (\d+|un|une|deux|trois|six|neuf|douze|dix-huit) (mois|an|ans|annee|annees)` | ete · printemps · automne · hiver | l'annee prochaine, l'an prochain, annee prochaine, an prochain | noel |
| Italian | entro, per, a, ad, in, prima di, fino a | `(tra|fra) (\d+|un|uno|una|due|tre|sei|nove|dodici|diciotto) (mese|mesi|anno|anni)` | estate · primavera · autunno · inverno | l'anno prossimo, anno prossimo, il prossimo anno, l'anno che viene | natale |
| Spanish | para, en, antes de, hasta, a | `(en|dentro de) (\d+|un|uno|una|dos|tres|seis|nueve|doce|dieciocho) (mes|meses|ano|anos)` | verano · primavera · otono · invierno | el ano que viene, ano que viene, el proximo ano, proximo ano | navidad, navidades |
| Portuguese | ate, em, antes de, para, no, na | `(em|daqui a) (\d+|um|uma|dois|duas|tres|seis|nove|doze|dezoito) (mes|meses|ano|anos)` | verao · primavera · outono · inverno | o proximo ano, proximo ano, para o ano, ano que vem | natal |

Seasons follow the hemisphere of the phone's region (Q7). In Brazil, Argentina, Australia, South Africa, New Zealand and the other southern regions, summer is December to February.

## 3. Amounts

- The first number in the line, except a count of months or years ("in 6 months") or a year (2027).
- "3,000", "3.000" and "3 000" are three thousand in every language: a goal is never in thousandths.

| Language | "thousand" words | Currency words |
|---|---|---|
| English | k, thousand, grand | eur, euro, euros, usd, dollar, dollars, gbp, pound, pounds |
| French | k, mille | eur, euro, euros |
| Italian | k, mila, mille | eur, euro |
| Spanish | k, mil | eur, euro, euros |
| Portuguese | k, mil | eur, euro, euros, reais, real |

## 4. A name when no purpose word matches

The words after "for" are kept as typed, up to a time word or a number: "800 for a guitar" becomes "Guitar". These small words at the start are skipped.

| Language | "for" words | Skipped |
|---|---|---|
| English | for, towards, toward | a, an, the, my, our, some, new |
| French | pour, pour un, pour une | un, une, le, la, les, l', mon, ma, mes, nouveau, nouvelle, des |
| Italian | per, per un, per una, per la, per il | un, uno, una, il, lo, la, i, gli, le, l', mio, mia, nuovo, nuova, delle, dei |
| Spanish | para, para un, para una, para el, para la | un, una, el, la, los, las, mi, mis, nuevo, nueva, unas, unos |
| Portuguese | para, pra, para um, para uma, para o, para a | um, uma, o, a, os, as, meu, minha, novo, nova, uns, umas |

## 5. Lines that must work (tested)

They live in `tests/unit/goalsRead.test.js`, each with what it gives. To add one, write the line and what you'd expect.

**French:**

- 3 000 € pour les vacances l'été prochain
- 1500 € pour un vélo avant mai
- 5000 pour un mariage dans 18 mois
- cadeaux de Noël 400
- 2k pour une voiture en mars 2028
- 800 pour une guitare

**Italian:**

- 3.000 euro per le vacanze la prossima estate
- 1500 per una bici nuova entro maggio
- 2 mila per il matrimonio tra 18 mesi
- regali di natale 400
- 10.000 per anticipo casa fra due anni
- 800 per una chitarra

**Spanish:**

- 3.000 € para unas vacaciones el próximo verano
- 1500 para una bici antes de mayo
- 2 mil para la boda en 18 meses
- regalos de navidad 400
- 5000 para un coche el año que viene
- 800 para una guitarra

**Portuguese:**

- 3.000 € para as férias no próximo verão
- 1500 para uma bicicleta até maio
- 2 mil para o casamento daqui a 18 meses
- prendas de natal 400
- 5000 para um carro em março de 2028
- 800 para uma guitarra
