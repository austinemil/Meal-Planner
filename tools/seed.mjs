// Nightly recipe fill: pulls Spoonacular recipes into the shared Firestore library.
// Reads the Firebase config from index.html and the Spoonacular key from Firestore public/config.
import fs from 'node:fs';
const STATE = new URL('./seed-state.json', import.meta.url);
const RESERVE_MIN = +process.env.RESERVE_POINTS || 20; // at least this many points stay for people searching in the app (12% of the daily limit)
const MAX_CALLS = +process.env.MAX_CALLS || 200;

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cfg = JSON.parse(/window\.MP_FB=(\{.*?\});<\/script>/.exec(html)[1]);
const DB = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents`;

// Main cuisines first (Austin: popular dishes from the main cuisine types come first).
const MAIN = ['Mexican', 'Italian', 'American', 'Chinese', 'Indian', 'Thai', 'Japanese', 'Mediterranean', 'Greek', 'Korean', 'French', 'Southern'];
const CUISINES = [...MAIN, 'Cajun', 'Latin American', 'Middle Eastern', 'Vietnamese', 'Spanish', 'Caribbean', 'British', 'German', 'Irish', 'African', 'Eastern European', 'European', 'Jewish', 'Nordic'];
const TYPES = ['main course', 'breakfast', 'dessert', 'side dish', 'soup', 'salad', 'appetizer', 'snack'];
const WORDS = ['chicken', 'beef', 'pork', 'shrimp', 'salmon', 'turkey', 'pasta', 'rice', 'tacos', 'soup', 'casserole', 'slow cooker', 'instant pot', 'air fryer', 'sheet pan', 'one pot', 'grill', 'vegetarian', 'healthy', 'kid friendly', 'sandwich', 'pizza', 'burger', 'curry', 'stir fry', 'salad', 'bread', 'cookies', 'cake', 'pie'];
const DIETS = ['vegetarian', 'vegan', 'gluten free', 'ketogenic', 'paleo', 'pescetarian'];
// Pass 1 takes the 300 most popular recipes of each main cuisine, then everything goes wider and deeper.
const QUERIES = [...MAIN.flatMap(c => [0, 100, 200].map(o => ({ cuisine: c, _o: o }))), ...CUISINES.map(c => ({ cuisine: c })), ...TYPES.map(t => ({ type: t })), ...WORDS.map(w => ({ query: w })), ...DIETS.map(d => ({ diet: d })),
  ...CUISINES.flatMap(c => TYPES.map(t => ({ cuisine: c, type: t })))];
const SPU = { tbsps: 'tbsp', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsps: 'tsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', cup: 'cup', cups: 'cup', c: 'cup', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', g: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', pinch: 'pinch', pinches: 'pinch', dash: 'dash', clove: 'clove', cloves: 'clove', can: 'can', cans: 'can', slice: 'slice', slices: 'slice', large: '', medium: '', small: '', serving: '', servings: '' };

// Same shape as fromSp() in the app.
function fromSp(x) {
  const dt = (x.dishTypes || []).join(' ');
  const meal = /breakfast|brunch|morning/.test(dt) ? 'b' : /dessert/.test(dt) ? 'x' : /main course|dinner|main dish/.test(dt) ? 'd' : /side dish|appetizer|antipasti|starter|snack|fingerfood/.test(dt) ? 's' : /lunch|salad|soup/.test(dt) ? 'l' : 'd';
  const src = x.extendedIngredients || [].concat(x.missedIngredients || [], x.usedIngredients || []);
  const ing = src.map(i => { const m = (i.measures && i.measures.us) || {}; const q = +(m.amount ?? i.amount) || 0; const u0 = String(m.unitShort || i.unit || '').toLowerCase().replace(/\.$/, ''); return { q: Math.round(q * 100) / 100, u: SPU[u0] ?? u0, n: String(i.nameClean || i.name || '').toLowerCase(), note: '' }; }).filter(i => i.n);
  const st = (x.analyzedInstructions || []).flatMap(a => (a.steps || []).map(t => t.step)).filter(Boolean);
  return { id: 'sp' + x.id, spid: x.id, n: String(x.title || 'Recipe'), meal, min: +x.readyInMinutes || 30, sv: +x.servings || 4, cu: (x.cuisines || [])[0] || 'Other', img: /^https:\/\//.test(x.image || '') ? x.image.replace(/-\d{2,3}x\d{2,3}\.(jpe?g|png)$/i, '-636x393.$1') : '', src: x.sourceUrl || x.spoonacularSourceUrl || '', ing, st, rt: x.spoonacularScore > 0 ? { v: Math.round(x.spoonacularScore / 2) / 10, n: +x.aggregateLikes || 0, k: 'likes', by: 'Spoonacular' } : null };
}

const LIBDIR = new URL('../data/lib/', import.meta.url);
const PACK = 500;
function loadPacks() {
  fs.mkdirSync(LIBDIR, { recursive: true });
  const ixp = new URL('index.json', LIBDIR);
  const ix = fs.existsSync(ixp) ? JSON.parse(fs.readFileSync(ixp, 'utf8')) : { packs: [] };
  const ids = new Set();
  for (const p of ix.packs) for (const r of JSON.parse(fs.readFileSync(new URL(p.f, LIBDIR), 'utf8'))) ids.add(r.id);
  return { ix, ids };
}
function savePacks(ix, fresh) {
  let last = ix.packs[ix.packs.length - 1];
  let cur = last ? JSON.parse(fs.readFileSync(new URL(last.f, LIBDIR), 'utf8')) : [];
  const write = () => {
    const body = JSON.stringify(cur);
    let h = 0; for (let i = 0; i < body.length; i++) h = (Math.imul(h, 31) + body.charCodeAt(i)) | 0;
    fs.writeFileSync(new URL(last.f, LIBDIR), body);
    last.n = cur.length; last.h = (h >>> 0).toString(36);
  };
  for (const r of fresh) {
    if (!last || cur.length >= PACK) { if (last) write(); last = { f: `p${ix.packs.length}.json`, n: 0, h: '' }; ix.packs.push(last); cur = []; }
    cur.push(r);
  }
  if (last && fresh.length) write();
  ix.total = ix.packs.reduce((a, p) => a + p.n, 0); ix.updated = new Date().toISOString();
  fs.writeFileSync(new URL('index.json', LIBDIR), JSON.stringify(ix, null, 1) + '\n');
}

async function main() {
  const auth = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  if (!auth.idToken) throw new Error('Firebase sign-in failed');
  const conf = await (await fetch(`${DB}/public/config`, { headers: { Authorization: 'Bearer ' + auth.idToken } })).json();
  const key = conf.fields && conf.fields.spoonacularKey && conf.fields.spoonacularKey.stringValue;
  if (!key) throw new Error('No Spoonacular key in public/config');

  const { ix, ids } = loadPacks();
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { q: 0, off: 0, added: 0 };
  const fresh = []; let calls = 0, reserve = null, laps = 0;
  // Every query at offset 0, then every query at offset 100, and so on up to 900.
  const advance = () => { state.q++; if (state.q >= QUERIES.length) { state.q = 0; state.off += 100; if (state.off >= 1000) { state.off = 0; state.done = []; laps++; } } };
  while (calls < MAX_CALLS) {
    state.tot = state.tot || {};
    const qi = state.q % QUERIES.length, q = QUERIES[qi], { _o, ...qp } = q;
    const off = _o !== undefined ? _o : state.off;
    const tk = JSON.stringify(qp);
    state.done = state.done || [];
    if ((_o !== undefined && state.off > 0) || (state.tot[tk] !== undefined && off >= state.tot[tk]) || state.done.includes(tk + '@' + off)) { advance(); if (laps) break; continue; }
    const p = new URLSearchParams({ ...qp, number: '100', offset: String(off), sort: 'popularity', instructionsRequired: 'true', addRecipeInformation: 'true', addRecipeInstructions: 'true', fillIngredients: 'true', apiKey: key });
    const r = await fetch('https://api.spoonacular.com/recipes/complexSearch?' + p);
    calls++;
    if (r.status === 402) { console.log('Daily points used up.'); break; }
    if (!r.ok) { console.log('Spoonacular error ' + r.status); break; }
    const left = +r.headers.get('x-api-quota-left'), used = +r.headers.get('x-api-quota-used');
    if (reserve === null) reserve = Math.max(RESERVE_MIN, Math.round((left + used) * 0.12));
    const d = await r.json(); let got = 0;
    for (const x of d.results || []) {
      const rec = fromSp(x);
      if (!rec.ing.length || !rec.st.length || ids.has(rec.id)) continue;
      ids.add(rec.id); fresh.push(rec); got++;
    }
    state.tot[tk] = Math.min(1000, d.totalResults || 0); state.done.push(tk + '@' + off);
    console.log(`${tk} offset ${off}: ${got} new of ${(d.results || []).length}, points left ${left}`);
    advance();
    if (laps > 0 || !(left > reserve + 12)) break;
  }
  savePacks(ix, fresh);
  state.added += fresh.length; state.last = new Date().toISOString();
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
  console.log(`Added ${fresh.length} new recipes. Library now has ${ix.total}.`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
