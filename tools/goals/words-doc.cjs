// 1.5.0 (GL-4): writes docs/goals-words.md, the owner's review copy of the goal
// reader's word lists, straight from src/goals.js (Goals.GW) and the
// dictionaries, so the page always matches what the app reads.
//   node tools/goals/words-doc.cjs
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const win = {};
new Function('window', read('src/goals.js'))(win);
const G = win.Goals;
const LANGS = ['en', 'fr', 'it', 'es', 'pt'];
const L = { en: 'English', fr: 'French', it: 'Italian', es: 'Spanish', pt: 'Portuguese' };
const names = {};
for (const l of LANGS) {
  names[l] = {};
  for (const m of read(`src/i18n/${l}.js`).matchAll(/'goals\.purpose\.(\w+)': ("(?:[^"\\]|\\.)*"),/g)) names[l][m[1]] = JSON.parse(m[2]);
}
let md = `# Goals: the reader's words (review copy)

1.5.0, Phase 4 (GL-4), [docs/goals-plan.md](goals-plan.md). Owner review (Q8).

\`Goals.read\` (\`src/goals.js\`) reads one typed line into a goal draft. This page is
generated from the word lists in the code (\`Goals.GW\`) by
\`node tools/goals/words-doc.cjs\`, so it always matches what the app reads.

**How to review:**
- Strike or fix a word in place, and add missing ones to the end of a row. Any note
  is fine; I'll carry it into the code.
- Words are matched without accents or capitals, and English is always read as well.
- The suggested names (last column) come from the dictionaries (\`goals.purpose.*\`).
  The user can always change a name.

## 1. Purposes: the words, then the suggested name
`;
for (const p of Object.keys(G.GW.en.purposes)) {
  md += `\n### ${p} ${G.PURPOSE_EMOJI[p]}\n\n| Language | Words read | Suggested name |\n|---|---|---|\n`;
  for (const l of LANGS) {
    const nm = names[l][p] + (p === 'holiday' ? ` (with summer: ${names[l].holidaySummer})` : '');
    md += `| ${L[l]} | ${(G.GW[l].purposes[p] || []).join(', ')} | ${nm} |\n`;
  }
}
md += `\n### emergency ${G.PURPOSE_EMOJI.emergency}\n\nAn emergency fund has no end date: its target is 3 or 6 months of fixed costs.\n\n| Language | Words read | Name |\n|---|---|---|\n`;
for (const l of LANGS) md += `| ${L[l]} | ${G.GW[l].emergency.join(', ')} | ${names[l].emergency} |\n`;
md += `\n## 2. Time\n\nMonth names come from the system, so every month name in each language works without a list. A month already past this year means next year. A short form ("Aug", "ago") is read only after one of the "by" words. "May" on its own is not read as the month in English.\n\n| Language | "by" words before a month | "in N months / years" | Seasons: summer · spring · autumn · winter | Next year | Christmas |\n|---|---|---|---|---|---|\n`;
for (const l of LANGS) {
  const g = G.GW[l];
  const within = g.within.map(r => r.source.replace(/\\b/g, '').replace(/\(\?:/g, '(')).join(' ');
  const se = ['summer', 'spring', 'autumn', 'winter'].map(k => g.seasons[k].join(' / ')).join(' · ');
  md += `| ${L[l]} | ${g.byCue.join(', ')} | \`${within}\` | ${se} | ${g.nextYear.join(', ')} | ${g.christmas.join(', ')} |\n`;
}
md += `\nSeasons follow the hemisphere of the phone's region (Q7). In Brazil, Argentina, Australia, South Africa, New Zealand and the other southern regions, summer is December to February.\n`;
md += `\n## 3. Amounts\n\n- The first number in the line, except a count of months or years ("in 6 months") or a year (2027).\n- "3,000", "3.000" and "3 000" are three thousand in every language: a goal is never in thousandths.\n\n| Language | "thousand" words | Currency words |\n|---|---|---|\n`;
for (const l of LANGS) md += `| ${L[l]} | ${G.GW[l].thousand.join(', ')} | ${G.GW[l].currency.join(', ')} |\n`;
md += `\n## 4. A name when no purpose word matches\n\nThe words after "for" are kept as typed, up to a time word or a number: "800 for a guitar" becomes "Guitar". These small words at the start are skipped.\n\n| Language | "for" words | Skipped |\n|---|---|---|\n`;
for (const l of LANGS) md += `| ${L[l]} | ${G.GW[l].forCue.join(', ')} | ${G.GW[l].skipAfterFor.join(', ')} |\n`;
md += `\n## 5. Lines that must work (tested)\n\nThey live in \`tests/unit/goalsRead.test.js\`, each with what it gives. To add one, write the line and what you'd expect.\n`;
const t = read('tests/unit/goalsRead.test.js');
for (const l of ['fr', 'it', 'es', 'pt']) {
  const block = t.split(`['${l}', [`)[1].split('\n  ], ')[0];
  const lines = [...block.matchAll(/\[(["'])(.*?)\1, \{/g)].map(m => m[2]);
  md += `\n**${L[l]}:**\n\n` + lines.map(x => `- ${x}`).join('\n') + '\n';
}
fs.writeFileSync(path.join(root, 'docs/goals-words.md'), md);
console.log('docs/goals-words.md', md.length, 'chars');
