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
const WORDS = ["chicken tikka masala", "butter chicken", "carnitas", "birria", "chicken enchiladas", "beef enchiladas", "chile relleno", "pozole", "tamales", "carne asada", "chicken fajitas", "steak fajitas", "quesadillas", "chilaquiles", "huevos rancheros", "elote", "churros", "tres leches cake", "mexican rice", "refried beans", "black bean soup", "chicken tortilla soup", "taco salad", "fish tacos", "shrimp tacos", "al pastor", "barbacoa", "chicken mole", "guacamole", "pico de gallo", "queso dip", "nachos", "burrito bowl", "spaghetti carbonara", "fettuccine alfredo", "lasagna", "chicken parmesan", "eggplant parmesan", "baked ziti", "penne alla vodka", "risotto", "gnocchi", "minestrone", "chicken piccata", "chicken marsala", "osso buco", "bruschetta", "caprese salad", "tiramisu", "panna cotta", "meatballs", "spaghetti and meatballs", "pesto pasta", "shrimp scampi", "lemon chicken", "stuffed shells", "manicotti", "pizza margherita", "calzone", "focaccia", "kung pao chicken", "general tso chicken", "orange chicken", "sweet and sour chicken", "beef and broccoli", "mongolian beef", "lo mein", "chow mein", "fried rice", "egg fried rice", "dumplings", "pot stickers", "wonton soup", "hot and sour soup", "mapo tofu", "sesame chicken", "egg rolls", "char siu", "teriyaki chicken", "chicken katsu", "ramen", "miso soup", "sushi bowl", "yakitori", "gyoza", "tonkatsu", "okonomiyaki", "udon", "pad thai", "green curry", "red curry", "massaman curry", "tom yum soup", "tom kha", "thai basil chicken", "drunken noodles", "mango sticky rice", "larb", "satay", "chana masala", "palak paneer", "dal", "biryani", "tandoori chicken", "samosas", "aloo gobi", "korma", "vindaloo", "naan", "raita", "bulgogi", "bibimbap", "japchae", "kimchi fried rice", "korean fried chicken", "tteokbokki", "galbi", "pho", "banh mi", "spring rolls", "lemongrass chicken", "gyros", "souvlaki", "moussaka", "spanakopita", "greek salad", "tzatziki", "falafel", "hummus", "shawarma", "shakshuka", "tabbouleh", "kofta", "baba ganoush", "paella", "gazpacho", "patatas bravas", "ratatouille", "coq au vin", "beef bourguignon", "quiche", "french onion soup", "crepes", "croque monsieur", "jambalaya", "gumbo", "red beans and rice", "shrimp and grits", "fried chicken", "biscuits and gravy", "cornbread", "collard greens", "mac and cheese", "pulled pork", "brisket", "ribs", "meatloaf", "pot roast", "beef stew", "chicken pot pie", "chicken and dumplings", "shepherds pie", "chili", "white chicken chili", "sloppy joes", "chicken noodle soup", "clam chowder", "corn chowder", "potato soup", "broccoli cheddar soup", "tomato soup", "grilled cheese", "cheeseburger", "turkey burger", "philly cheesesteak", "buffalo wings", "chicken tenders", "crab cakes", "lobster roll", "cobb salad", "caesar salad", "potato salad", "coleslaw", "deviled eggs", "baked beans", "stuffed peppers", "cabbage rolls", "swedish meatballs", "beef stroganoff", "chicken cacciatore", "jerk chicken", "rice and peas", "oxtail", "plantains", "empanadas", "arepas", "ceviche", "lomo saltado", "feijoada", "tikka", "kebab", "pilaf", "couscous", "tagine", "jollof rice", "peanut stew", "pierogi", "goulash", "schnitzel", "bratwurst", "sauerkraut", "irish stew", "soda bread", "fish and chips", "bangers and mash", "cottage pie", "scones", "pancakes", "waffles", "french toast", "omelette", "frittata", "breakfast burrito", "eggs benedict", "breakfast casserole", "overnight oats", "granola", "banana bread", "blueberry muffins", "cinnamon rolls", "chocolate chip cookies", "brownies", "cheesecake", "apple pie", "pumpkin pie", "pecan pie", "carrot cake", "chocolate cake", "banana pudding", "peach cobbler", "lemon bars", "sugar cookies", "snickerdoodles", "key lime pie", "strawberry shortcake", "rice pudding", "bread pudding", "salmon", "baked salmon", "grilled salmon", "tilapia", "cod", "shrimp", "garlic shrimp", "scallops", "tuna salad", "poke bowl", "chicken salad", "chicken thighs", "chicken breast", "whole roasted chicken", "pork chops", "pork tenderloin", "steak", "flank steak", "short ribs", "lamb chops", "ground beef", "ground turkey", "tofu", "lentil soup", "chickpea curry", "vegetable stir fry", "veggie burger", "stuffed mushrooms", "zucchini noodles", "cauliflower rice", "sweet potato", "roasted vegetables", "green bean casserole", "mashed potatoes", "scalloped potatoes", "roasted potatoes", "garlic bread", "dinner rolls", "chicken casserole", "tuna casserole", "enchilada casserole", "taco casserole", "tater tot casserole", "crock pot chicken", "instant pot beef", "air fryer chicken", "sheet pan dinner", "one pan pasta", "freezer meals", "meal prep", "30 minute meals", "5 ingredient", "budget dinner", "smoothie", "energy balls", "trail mix", "salsa", "dip", "wings", "sliders", "flatbread", "wraps", "quesadilla", "tacos", "burritos", "bowls", "noodles", "stir fry", "soup", "stew", "casserole", "salad", "sandwich", "pasta salad", "grain bowl"];
const DIETS = ['vegetarian', 'vegan', 'gluten free', 'ketogenic', 'paleo', 'pescetarian'];
// Pass 1 takes the 300 most popular recipes of each main cuisine, then everything goes wider and deeper.
// Each full lap uses the next sort order, so big categories (capped at 1,000 results per sort) give up different recipes each lap
const SORTS = ['popularity', 'healthiness', 'time', 'price', 'calories', 'protein', 'carbs', 'fat', 'sugar', 'fiber', 'sodium', 'random'];
const QUERIES = [...MAIN.flatMap(c => [0, 100, 200].map(o => ({ cuisine: c, _o: o }))), ...WORDS.map(w => ({ query: w })), ...CUISINES.map(c => ({ cuisine: c })), ...TYPES.map(t => ({ type: t })), ...DIETS.map(d => ({ diet: d })),
  ...CUISINES.flatMap(c => TYPES.map(t => ({ cuisine: c, type: t })))];
const SPU = { tbsps: 'tbsp', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsps: 'tsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', cup: 'cup', cups: 'cup', c: 'cup', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', g: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', pinch: 'pinch', pinches: 'pinch', dash: 'dash', clove: 'clove', cloves: 'clove', can: 'can', cans: 'can', slice: 'slice', slices: 'slice', large: '', medium: '', small: '', serving: '', servings: '' };

// Nutrition per serving: calories, protein g, carbs g, fat g, fiber g, sugar g, sodium mg
function nuOf(x) {
  const N = {}; for (const n of (x.nutrition && x.nutrition.nutrients) || []) N[n.name] = n.amount;
  if (N.Calories === undefined) return null;
  const r = v => v === undefined ? null : Math.round(+v);
  return { cal: r(N.Calories), p: r(N.Protein), c: r(N.Carbohydrates), f: r(N.Fat), fib: r(N.Fiber), sug: r(N.Sugar), na: r(N.Sodium) };
}
// Same shape as fromSp() in the app.
function fromSp(x) {
  const dt = (x.dishTypes || []).join(' ');
  const meal = /breakfast|brunch|morning/.test(dt) ? 'b' : /dessert/.test(dt) ? 'x' : /main course|dinner|main dish/.test(dt) ? 'd' : /side dish|appetizer|antipasti|starter|snack|fingerfood/.test(dt) ? 's' : /lunch|salad|soup/.test(dt) ? 'l' : 'd';
  const src = x.extendedIngredients || [].concat(x.missedIngredients || [], x.usedIngredients || []);
  const ing = src.map(i => { const m = (i.measures && i.measures.us) || {}; const q = +(m.amount ?? i.amount) || 0; const u0 = String(m.unitShort || i.unit || '').toLowerCase().replace(/\.$/, ''); return { q: Math.round(q * 100) / 100, u: SPU[u0] ?? u0, n: String(i.nameClean || i.name || '').toLowerCase(), note: '' }; }).filter(i => i.n);
  const st = (x.analyzedInstructions || []).flatMap(a => (a.steps || []).map(t => t.step)).filter(Boolean);
  return { id: 'sp' + x.id, spid: x.id, n: String(x.title || 'Recipe'), meal, min: +x.readyInMinutes || 30, sv: +x.servings || 4, cu: (x.cuisines || [])[0] || 'Other', img: /^https:\/\//.test(x.image || '') ? x.image.replace(/-\d{2,3}x\d{2,3}\.(jpe?g|png)$/i, '-636x393.$1') : '', src: x.sourceUrl || x.spoonacularSourceUrl || '', ing, st, rt: x.spoonacularScore > 0 ? { v: Math.round(x.spoonacularScore / 2) / 10, n: +x.aggregateLikes || 0, k: 'likes', by: 'Spoonacular' } : null, nu: nuOf(x) };
}

const LIBDIR = new URL('../data/lib/', import.meta.url);
const PACK = 500;
const FILL = new Set('easy best the homemade recipe simple quick perfect ultimate classic authentic delicious my favorite favourite healthy tasty amazing super'.split(' '));
const tkey = t => String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !FILL.has(w)).join(' ');
async function firestoreLibrary(token) {
  const ids = new Set(), titles = new Set(); let tok = '';
  do {
    const d = await (await fetch(`${DB}/library?pageSize=300${tok ? '&pageToken=' + tok : ''}`, { headers: { Authorization: 'Bearer ' + token } })).json();
    for (const x of d.documents || []) { ids.add(x.name.split('/').pop()); try { titles.add(tkey(JSON.parse(x.fields.r.stringValue).n)); } catch (e) {} }
    tok = d.nextPageToken || '';
  } while (tok);
  return { ids, titles };
}
function loadPacks() {
  fs.mkdirSync(LIBDIR, { recursive: true });
  const ixp = new URL('index.json', LIBDIR);
  const ix = fs.existsSync(ixp) ? JSON.parse(fs.readFileSync(ixp, 'utf8')) : { packs: [] };
  const ids = new Set(), titles = new Set(), packs = {}, noNu = new Map();
  for (const p of ix.packs) { const arr = JSON.parse(fs.readFileSync(new URL(p.f, LIBDIR), 'utf8')); packs[p.f] = arr; arr.forEach((r, i) => { ids.add(r.id); titles.add(tkey(r.n)); if (!r.nu) noNu.set(r.id, [p.f, i]); }); }
  return { ix, ids, titles, packs, noNu };
}
function packHash(body) { let h = 0; for (let i = 0; i < body.length; i++) h = (Math.imul(h, 31) + body.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function saveChanged(ix, packs, changed) {
  for (const f of changed) { const body = JSON.stringify(packs[f]); fs.writeFileSync(new URL(f, LIBDIR), body); const p = ix.packs.find(x => x.f === f); if (p) p.h = packHash(body); }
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

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Spoonacular allows a few requests per second; pause between calls and retry a 429 with a growing wait
async function sp(url) { for (let k = 0; k < 5; k++) { await sleep(400 + k * 2000); const r = await fetch(url); if (r.status !== 429) return r; console.log('Rate limited, waiting…'); } return fetch(url); }
async function main() {
  const auth = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  if (!auth.idToken) throw new Error('Firebase sign-in failed');
  const conf = await (await fetch(`${DB}/public/config`, { headers: { Authorization: 'Bearer ' + auth.idToken } })).json();
  const key = conf.fields && conf.fields.spoonacularKey && conf.fields.spoonacularKey.stringValue;
  if (!key) throw new Error('No Spoonacular key in public/config');

  const { ix, ids, titles, packs, noNu } = loadPacks();
  const changed = new Set();
  const fillNu = results => { let n = 0; for (const x of results || []) { const at = noNu.get('sp' + x.id); const nu = at && nuOf(x); if (nu) { packs[at[0]][at[1]].nu = nu; changed.add(at[0]); noNu.delete('sp' + x.id); n++; } } return n; };
  const fsLib = await firestoreLibrary(auth.idToken).catch(() => ({ ids: new Set(), titles: new Set() }));
  fsLib.ids.forEach(i => ids.add(i)); fsLib.titles.forEach(t => titles.add(t));
  let skipped = 0;
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { q: 0, off: 0, added: 0 };
  const fresh = []; let calls = 0, reserve = null, laps = 0;
  // Nutrition backfill: replay the pages already fetched (cheap search pages) until every pack recipe has nutrition
  state.nuI = state.nuI || 0; let stop = false;
  while (noNu.size && state.nuI < (state.done || []).length && calls < MAX_CALLS) {
    const [tk, off] = [state.done[state.nuI].replace(/@\d+$/, ''), +state.done[state.nuI].split('@').pop()];
    const p = new URLSearchParams({ ...JSON.parse(tk), number: '100', offset: String(off), sort: 'popularity', instructionsRequired: 'true', addRecipeInformation: 'true', addRecipeNutrition: 'true', apiKey: key });
    const r = await sp('https://api.spoonacular.com/recipes/complexSearch?' + p); calls++;
    if (r.status === 402) { console.log('Daily points used up.'); stop = true; break; }
    if (!r.ok) { console.log('Spoonacular error ' + r.status); stop = true; break; }
    const left = +r.headers.get('x-api-quota-left'), used = +r.headers.get('x-api-quota-used');
    if (reserve === null) reserve = Math.max(RESERVE_MIN, Math.round((left + used) * 0.12));
    const got = fillNu((await r.json()).results); state.nuI++;
    console.log(`nutrition ${tk} offset ${off}: ${got} filled, ${noNu.size} still missing, points left ${left}`);
    if (!(left > reserve + 12)) { stop = true; break; }
  }
  if (stop) { saveChanged(ix, packs, changed); fs.writeFileSync(new URL('index.json', LIBDIR), JSON.stringify(ix, null, 1) + '\n'); fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n'); console.log('Stopped during the nutrition backfill.'); return; }
  // Every query at offset 0, then every query at offset 100, and so on up to 900.
  const advance = () => { state.q++; if (state.q >= QUERIES.length) { state.q = 0; state.off += 100; if (state.off >= 1000) { state.off = 0; state.done = []; state.sortI = (state.sortI || 0) + 1; laps++; } } };
  while (calls < MAX_CALLS) {
    state.tot = state.tot || {};
    const qi = state.q % QUERIES.length, q = QUERIES[qi], { _o, ...qp } = q;
    const off = _o !== undefined ? _o : state.off;
    const tk = JSON.stringify(qp);
    state.done = state.done || [];
    const sortBy = SORTS[(state.sortI || 0) % SORTS.length];
    // after the first lap only categories with more than 1,000 results can still hold new recipes
    if ((_o !== undefined && (state.off > 0 || state.sortI)) || (state.sortI && state.tot[tk] !== undefined && state.tot[tk] < 1000) || (state.tot[tk] !== undefined && off >= state.tot[tk]) || state.done.includes(tk + '@' + off)) { advance(); if (laps > 1) break; continue; }
    const p = new URLSearchParams({ ...qp, number: '100', offset: String(off), sort: sortBy, instructionsRequired: 'true', addRecipeInformation: 'true', addRecipeInstructions: 'true', fillIngredients: 'true', addRecipeNutrition: 'true', apiKey: key });
    const r = await sp('https://api.spoonacular.com/recipes/complexSearch?' + p);
    calls++;
    if (r.status === 402) { console.log('Daily points used up.'); break; }
    if (!r.ok) { console.log('Spoonacular error ' + r.status); break; }
    const left = +r.headers.get('x-api-quota-left'), used = +r.headers.get('x-api-quota-used');
    if (reserve === null) reserve = Math.max(RESERVE_MIN, Math.round((left + used) * 0.12));
    const d = await r.json(); let got = 0; fillNu(d.results);
    for (const x of d.results || []) {
      const rec = fromSp(x);
      if (!rec.ing.length || !rec.st.length || ids.has(rec.id)) continue;
      const k = tkey(rec.n); ids.add(rec.id);
      if (titles.has(k)) { skipped++; continue; } // same dish name is already in the app
      titles.add(k); fresh.push(rec); got++;
    }
    if (!state.sortI) state.tot[tk] = Math.min(1000, d.totalResults || 0); state.done.push(tk + '@' + off);
    console.log(`${tk} ${sortBy} offset ${off}: ${got} new of ${(d.results || []).length}, points left ${left}`);
    advance();
    if (laps > 1 || !(left > reserve + 12)) break;
  }
  saveChanged(ix, packs, changed);
  savePacks(ix, fresh);
  state.added += fresh.length; state.last = new Date().toISOString();
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
  console.log(`Added ${fresh.length} new recipes (skipped ${skipped} with a name already in the app). Library now has ${ix.total}.`);
}
main().catch(e => { console.error(e.message); process.exit(1); });
