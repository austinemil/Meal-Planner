// Nightly recipe fill: pulls Spoonacular recipes into the shared Firestore library.
// Reads the Firebase config from index.html and the Spoonacular key from Firestore public/config.
import fs from 'node:fs';
const STATE = new URL('./seed-state.json', import.meta.url);
const RESERVE = +process.env.RESERVE_POINTS || 25; // points left for people searching in the app
const MAX_CALLS = +process.env.MAX_CALLS || 10;

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cfg = JSON.parse(/window\.MP_FB=(\{.*?\});<\/script>/.exec(html)[1]);
const DB = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents`;

const CUISINES = ['Mexican', 'Italian', 'Chinese', 'American', 'Indian', 'Thai', 'Japanese', 'Korean', 'Mediterranean', 'Greek', 'French', 'Southern', 'Cajun', 'Latin American', 'Middle Eastern', 'Vietnamese', 'Spanish', 'Caribbean', 'British', 'German', 'Irish', 'African', 'Eastern European', 'European', 'Jewish', 'Nordic'];
const TYPES = ['main course', 'breakfast', 'dessert', 'side dish', 'soup', 'salad', 'appetizer', 'snack'];
const QUERIES = [...CUISINES.map(c => ({ cuisine: c })), ...TYPES.map(t => ({ type: t }))];
const SPU = { tbsps: 'tbsp', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsps: 'tsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', cup: 'cup', cups: 'cup', c: 'cup', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', g: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', pinch: 'pinch', pinches: 'pinch', dash: 'dash', clove: 'clove', cloves: 'clove', can: 'can', cans: 'can', slice: 'slice', slices: 'slice', large: '', medium: '', small: '', serving: '', servings: '' };

// Same shape as fromSp() in the app.
function fromSp(x) {
  const dt = (x.dishTypes || []).join(' ');
  const meal = /breakfast|brunch|morning/.test(dt) ? 'b' : /dessert/.test(dt) ? 'x' : /main course|dinner|main dish/.test(dt) ? 'd' : /side dish|appetizer|antipasti|starter|snack|fingerfood/.test(dt) ? 's' : /lunch|salad|soup/.test(dt) ? 'l' : 'd';
  const src = x.extendedIngredients || [].concat(x.missedIngredients || [], x.usedIngredients || []);
  const ing = src.map(i => { const m = (i.measures && i.measures.us) || {}; const q = +(m.amount ?? i.amount) || 0; const u0 = String(m.unitShort || i.unit || '').toLowerCase().replace(/\.$/, ''); return { q: Math.round(q * 100) / 100, u: SPU[u0] ?? u0, n: String(i.nameClean || i.name || '').toLowerCase(), note: '' }; }).filter(i => i.n);
  const st = (x.analyzedInstructions || []).flatMap(a => (a.steps || []).map(t => t.step)).filter(Boolean);
  return { id: 'sp' + x.id, spid: x.id, n: String(x.title || 'Recipe'), meal, min: +x.readyInMinutes || 30, sv: +x.servings || 4, cu: (x.cuisines || [])[0] || 'Other', img: /^https:\/\//.test(x.image || '') ? x.image : '', src: x.sourceUrl || x.spoonacularSourceUrl || '', ing, st, rt: x.spoonacularScore > 0 ? { v: Math.round(x.spoonacularScore / 2) / 10, n: +x.aggregateLikes || 0, k: 'likes', by: 'Spoonacular' } : null };
}

async function main() {
  const auth = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  if (!auth.idToken) throw new Error('Firebase sign-in failed');
  const H = { Authorization: 'Bearer ' + auth.idToken, 'Content-Type': 'application/json' };
  const conf = await (await fetch(`${DB}/public/config`, { headers: H })).json();
  const key = conf.fields && conf.fields.spoonacularKey && conf.fields.spoonacularKey.stringValue;
  if (!key) throw new Error('No Spoonacular key in public/config');

  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { q: 0, off: 0, added: 0 };
  let calls = 0, added = 0, dupes = 0;
  while (calls < MAX_CALLS) {
    const q = QUERIES[state.q % QUERIES.length];
    const p = new URLSearchParams({ ...q, number: '100', offset: String(state.off), sort: 'popularity', instructionsRequired: 'true', addRecipeInformation: 'true', addRecipeInstructions: 'true', fillIngredients: 'true', apiKey: key });
    const r = await fetch('https://api.spoonacular.com/recipes/complexSearch?' + p);
    calls++;
    const left = +r.headers.get('x-api-quota-left');
    if (r.status === 402) { console.log('Daily points used up.'); break; }
    if (!r.ok) throw new Error('Spoonacular error ' + r.status);
    const d = await r.json();
    for (const x of d.results || []) {
      const rec = fromSp(x);
      if (!rec.ing.length || !rec.st.length) continue;
      const res = await fetch(`${DB}:commit`, { method: 'POST', headers: H, body: JSON.stringify({ writes: [{ update: { name: `projects/${cfg.projectId}/databases/(default)/documents/library/${rec.id}`, fields: { r: { stringValue: JSON.stringify(rec) } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) });
      if (res.ok) added++; else dupes++;
    }
    console.log(`${JSON.stringify(q)} offset ${state.off}: ${(d.results || []).length} results, ${d.totalResults} total, points left ${left}`);
    state.off += 100;
    if (state.off >= Math.min(900, d.totalResults || 0)) { state.q++; state.off = 0; }
    if (!(left > RESERVE + 10)) break;
  }
  state.added += added; state.last = new Date().toISOString();
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
  console.log(`Added ${added} new recipes (${dupes} already saved). ${state.added} added in total.`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
