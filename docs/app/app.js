'use strict';
// Yobalé – covoiturage au Sénégal
// Le pro publie un trajet (itinéraire OSRM / OpenStreetMap). Un passager le voit
// si son départ ET sa destination sont à moins de RADIUS mètres de l'itinéraire,
// dans le bon sens de circulation.
(() => {
const C = window.YOBALE_CONFIG || {}, R = +C.RADIUS || 100, NEAR = 500, DAKAR = [14.7167, -17.4677];
const OSRM = C.OSRM || 'https://router.project-osrm.org', NOMI = C.NOMINATIM || 'https://nominatim.openstreetmap.org';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fcfa = n => Math.round(n || 0).toLocaleString('fr-FR') + ' FCFA';
const km = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
const mins = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
const when = d => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const p2 = n => String(n).padStart(2, '0');
const hhmm = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const MAXREP = 3;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now() + Math.random().toString(16).slice(2));
const telFmt = t => String(t || '').replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
const appUrl = () => C.SHARE_URL || (NATIVE ? 'https://www.facebook.com/' : location.href.split('#')[0].split('?')[0]);
// GPS : plugin natif dans l'application, sinon celui du navigateur
const GeoP = () => NATIVE && window.Capacitor.Plugins?.Geolocation;
const geo = {
  async get(ok, ko, opt) {
    const P = GeoP();
    if (!P) return navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, ko, opt) : ko();
    try { const perm = await P.checkPermissions(); if (perm.location !== 'granted') { const r = await P.requestPermissions({ permissions: ['location'] }); if (r.location !== 'granted') return ko(); } ok(await P.getCurrentPosition(opt)); } catch (e) { ko(e); }
  },
  async watch(cb, ko, opt) {
    const P = GeoP();
    if (!P) return navigator.geolocation ? navigator.geolocation.watchPosition(cb, ko, opt) : null;
    try { const perm = await P.requestPermissions({ permissions: ['location'] }); if (perm.location !== 'granted') return ko(); } catch (e) { return ko(); }
    return P.watchPosition(opt, (p, err) => err ? ko(err) : p && cb(p));
  },
  clear(id) { const P = GeoP(); if (id == null) return; Promise.resolve(id).then(w => { if (w == null) return; P ? P.clearWatch({ id: w }) : navigator.geolocation.clearWatch(w); }); }
};
// Dans l'application, les liens (appel, WhatsApp, Facebook) s'ouvrent dans l'appli du téléphone
if (NATIVE) document.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a && (a.target === '_blank' || /^(tel|mailto|sms):/.test(a.getAttribute('href')))) { e.preventDefault(); location.href = a.href; } }, true);
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }

const PLACES = [["Plateau – Place de l'Indépendance", 14.6681, -17.4316], ["Almadies", 14.7453, -17.5136], ["Parcelles Assainies", 14.7636, -17.4430], ["Pikine", 14.7547, -17.3963], ["Aéroport LSS Yoff", 14.7397, -17.4902], ["Médina", 14.6862, -17.4497], ["Ouakam", 14.7225, -17.4893], ["Grand Yoff", 14.7339, -17.4573], ["Liberté 6", 14.7271, -17.4652], ["Guédiawaye", 14.7769, -17.3936], ["UCAD", 14.6920, -17.4630], ["Rufisque", 14.7167, -17.2667], ["Keur Massar", 14.7833, -17.3167], ["Diamniadio", 14.7236, -17.1844], ["Aéroport AIBD", 14.6700, -17.0733], ["Thiès", 14.7910, -16.9359], ["Mbour", 14.4167, -16.9667], ["Touba", 14.8500, -15.8833], ["Saint-Louis", 16.0333, -16.5000], ["Kaolack", 14.1500, -16.0667]];
// Yobalé Région : les 14 régions du Sénégal (chef-lieu)
const REGIONS = [['Dakar', 14.6928, -17.4467], ['Thiès', 14.7910, -16.9359], ['Diourbel', 14.6550, -16.2314], ['Fatick', 14.3390, -16.4111], ['Kaolack', 14.1500, -16.0667], ['Kaffrine', 14.1059, -15.5508], ['Kolda', 12.8939, -14.9411], ['Louga', 15.6144, -16.2286], ['Matam', 15.6559, -13.2554], ['Saint-Louis', 16.0179, -16.4896], ['Sédhiou', 12.7081, -15.5569], ['Tambacounda', 13.7707, -13.6673], ['Kédougou', 12.5579, -12.1747], ['Ziguinchor', 12.5681, -16.2719]];
const regionOf = n => REGIONS.find(r => r[0] === n) || REGIONS[1];
const CARS = ['Taxi', 'Clando', 'Berline', '7 places', 'Minibus', 'Moto Jakarta'];
const STL = { a_bord: 'À bord', en_attente: 'En attente', acceptee: 'Confirmée', refusee: 'Refusée', annulee: 'Annulée', publie: 'Publié', en_cours: 'En route', termine: 'Terminé', annule: 'Trajet annulé' };

// ---------- géométrie ----------
function dist(a, b) { const r = Math.PI / 180, x = (b[0] - a[0]) * r, y = (b[1] - a[1]) * r, h = Math.sin(x / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(y / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); }
// point le plus proche de p sur l'itinéraire : distance (m), segment i, fraction t, point projeté
function nearest(route, p) {
  const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540, px = p.lng * kx, py = p.lat * ky;
  let best = { d: Infinity, i: 0, t: 0, pt: route[0] };
  for (let i = 0; i < route.length - 1; i++) {
    const ax = route[i][1] * kx, ay = route[i][0] * ky, bx = route[i + 1][1] * kx, by = route[i + 1][0] * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best.d) best = { d, i, t, pt: [route[i][0] + t * (route[i + 1][0] - route[i][0]), route[i][1] + t * (route[i + 1][1] - route[i][1])] };
  }
  return best;
}
function thin(c) { const o = [c[0]]; for (let i = 1; i < c.length - 1; i++) if (dist(o[o.length - 1], c[i]) >= 12) o.push(c[i]); o.push(c[c.length - 1]); return o; }
function line(a, b) { const n = Math.max(2, Math.ceil(dist(a, b) / 40)); return Array.from({ length: n + 1 }, (_, i) => [+(a[0] + (b[0] - a[0]) * i / n).toFixed(5), +(a[1] + (b[1] - a[1]) * i / n).toFixed(5)]); }
const suggest = m => Math.max(200, Math.round((150 + m / 1000 * 60) / 50) * 50);

// ---------- temps d'attente : itinéraire OSRM + circulation de Dakar estimée ----------
function traffic(d = new Date()) { const h = d.getHours() + d.getMinutes() / 60, wd = d.getDay() !== 0; return wd && ((h >= 7 && h < 10) || (h >= 17 && h < 21)) ? 1.6 : 1.25; }
const ETAC = new Map();
async function driveTime(pts) {
  const key = pts.map(x => x.map(v => (+v).toFixed(4)).join(',')).join(';'), c = ETAC.get(key);
  if (c && Date.now() - c.at < 45e3) return c.v;
  let v;
  try { const r = await fetch(`${OSRM}/route/v1/driving/${pts.map(x => `${x[1]},${x[0]}`).join(';')}?overview=false`); const j = await r.json(); if (j.code === 'Ok') v = { s: j.routes[0].duration, m: j.routes[0].distance }; } catch (e) { }
  if (!v) { let m = 0; for (let i = 1; i < pts.length; i++) m += dist(pts[i - 1], pts[i]) * 1.35; v = { s: m / 7, m }; }
  ETAC.set(key, { at: Date.now(), v }); return v;
}
const along = (route, lat, lng) => { const n = nearest(route, { lat, lng }); return n.i + n.t; };
// ordre de prise en charge : points de montée encore devant le chauffeur, dans le sens du parcours
function queueOrder(t, pickups) { const pos = t.cur_lat ? along(t.route, t.cur_lat, t.cur_lng) : 0; return pickups.map(x => ({ ...x, p: along(t.route, x.lat, x.lng) })).filter(x => x.p >= pos - 0.3).sort((x, y) => x.p - y.p); }
async function etaTo(t, stops, target) { const v = await driveTime([[t.cur_lat, t.cur_lng], ...stops, target]); return { min: Math.max(1, Math.round((v.s * traffic() + stops.length * 90) / 60)), m: v.m }; }
const fresh = d => { if (!d) return ''; const s = Math.round((Date.now() - new Date(d)) / 1000); return s < 60 ? "à l'instant" : s < 3600 ? `il y a ${Math.round(s / 60)} min` : "il y a plus d'une heure"; };

// ---------- OpenStreetMap : itinéraires et adresses ----------
async function getRoutes(a, b) {
  const r = await fetch(`${OSRM}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&alternatives=3`);
  const j = await r.json();
  if (j.code !== 'Ok' || !j.routes?.length) throw new Error(j.message || 'Itinéraire introuvable');
  return j.routes.map(x => ({ coords: thin(x.geometry.coordinates.map(([lo, la]) => [+la.toFixed(5), +lo.toFixed(5)])), distance: x.distance, duration: x.duration }));
}
async function geocode(v, bias) {
  const lv = v.toLowerCase(), loc = PLACES.filter(p => p[0].toLowerCase().includes(lv)).map(p => ({ label: p[0], lat: p[1], lng: p[2] }));
  let web = [];
  try { const r = await fetch(`${NOMI}/search?format=json&limit=6&countrycodes=sn&accept-language=fr&viewbox=${bias ? `${bias[2] - .7},${bias[1] + .7},${bias[2] + .7},${bias[1] - .7}` : '-17.6,14.95,-16.9,14.55'}&q=${encodeURIComponent(v)}`); web = (await r.json()).map(x => ({ label: x.display_name.split(',').slice(0, 3).join(','), lat: +x.lat, lng: +x.lon })); } catch (e) { }
  return [...loc, ...web].slice(0, 8);
}
async function reverse(lat, lng) {
  try { const r = await fetch(`${NOMI}/reverse?format=json&zoom=17&accept-language=fr&lat=${lat}&lon=${lng}`); const j = await r.json(); if (j.display_name) return j.display_name.split(',').slice(0, 2).join(','); } catch (e) { }
  return 'Point sur la carte';
}

// ---------- stockage : mode démo (sur le téléphone) ----------
const MEMO = {};
const LS = {
  get(k, d) { try { const v = localStorage.getItem('yb_' + k); if (v != null) return JSON.parse(v); } catch (e) { } return MEMO[k] ?? d; },
  set(k, v) { MEMO[k] = v; const s = JSON.stringify(v); try { localStorage.setItem('yb_' + k, s); } catch (e) { } Pref()?.set({ key: 'yb_' + k, value: s }).catch(() => { }); },
  del(k) { delete MEMO[k]; try { localStorage.removeItem('yb_' + k); } catch (e) { } Pref()?.remove({ key: 'yb_' + k }).catch(() => { }); }
};
// Sur le téléphone, tout est aussi gardé dans le stockage natif : l'utilisateur reste connecté
function Pref() { return NATIVE ? window.Capacitor.Plugins?.Preferences : null; }
async function restorePrefs() {
  const P = Pref(); if (!P) return;
  try {
    const { keys } = await P.keys();
    for (const k of keys) if (k.startsWith('yb_')) {
      const { value } = await P.get({ key: k }); if (value == null) continue;
      try { if (localStorage.getItem(k) == null) localStorage.setItem(k, value); } catch (e) { MEMO[k.slice(3)] = JSON.parse(value); }
    }
  } catch (e) { }
}
const prefStorage = { getItem: async k => (await Pref().get({ key: k })).value, setItem: (k, v) => Pref().set({ key: k, value: v }), removeItem: k => Pref().remove({ key: k }) };
const nowIso = () => new Date().toISOString();
const Local = {
  online: false,
  async session() { return LS.get('me', null); },
  async sendCode(tel) { const code = String(Math.floor(100000 + Math.random() * 900000)); MEMO.otp = { tel, code, exp: Date.now() + 5 * 60e3 }; const rs = LS.get('codereqs', []).filter(r => r.tel !== tel); rs.unshift({ id: uid(), tel, code, status: 'en_attente', created_at: nowIso() }); LS.set('codereqs', rs.slice(0, 50)); return { demo: code }; },
  async codeRequests() { return LS.get('codereqs', []).filter(r => ['en_attente', 'envoye'].includes(r.status)); },
  async markSent(id) { const rs = LS.get('codereqs', []), r = rs.find(x => x.id === id); if (r) { r.status = 'envoye'; LS.set('codereqs', rs); } },
  async renewCode(id) { const rs = LS.get('codereqs', []), r = rs.find(x => x.id === id); if (r) { r.code = String(Math.floor(100000 + Math.random() * 900000)); r.status = 'en_attente'; LS.set('codereqs', rs); } },
  async verify(tel, code) {
    const o = MEMO.otp; if (!o || o.tel !== tel || o.code !== code || Date.now() > o.exp) throw new Error('bad');
    MEMO.otp = null; LS.set('codereqs', LS.get('codereqs', []).map(r => r.tel === tel ? { ...r, status: 'valide' } : r)); const me = LS.get('profiles', []).find(p => p.tel === tel && !p.demo) || null;
    if (me) LS.set('me', me); return me || { __new: true, tel };
  },
  async createProfile(p) { const ps = LS.get('profiles', []); const ex = ps.find(x => x.tel === p.tel && !x.demo); const me = { verif: 'aucun', ...(ex || { id: uid(), created_at: nowIso() }), ...p }; LS.set('profiles', [...ps.filter(x => x.id !== me.id), me]); LS.set('me', me); return me; },
  async saveProfile(p) { return this.createProfile(p); },
  async logout() { LS.del('me'); },
  async adminRecovery() { return String(Math.floor(10000000 + Math.random() * 89999999)); },
  async deleteAccount() { const id = S.me.id; LS.set('profiles', LS.get('profiles', []).filter(p => p.id !== id)); LS.set('trips', LS.get('trips', []).filter(t => t.driver_id !== id)); LS.set('bookings', LS.get('bookings', []).filter(b => b.passenger_id !== id)); DOCS.forEach(([k]) => LS.del(`doc_${id}_${k}`)); LS.del('me'); },
  async uploadDoc(kind, dataUrl) { LS.set(`doc_${S.me.id}_${kind}`, dataUrl); },
  async docUrl(id, kind) { return LS.get(`doc_${id}_${kind}`, null); },
  async submitDocs() { if (DOCS.some(([k]) => !LS.get(`doc_${S.me.id}_${k}`, null))) throw new Error('Il manque une pièce.'); return this.createProfile({ ...S.me, verif: 'soumis', verif_note: null }); },
  async pendingVerifs() { return LS.get('profiles', []).filter(p => p.role === 'pro' && p.verif === 'soumis'); },
  async setVerif(id, status, note) { const ps = LS.get('profiles', []), x = ps.find(p => p.id === id); if (x) { x.verif = status; x.verif_note = note || null; LS.set('profiles', ps); } },
  async profiles(ids) { return LS.get('profiles', []).filter(p => ids.includes(p.id)); },
  async openTrips() { const lim = Date.now() - 30 * 60e3; return LS.get('trips', []).filter(t => t.status === 'en_cours' || (t.status === 'publie' && new Date(t.depart_at) > lim)); },
  async regionTrips() { const lim = Date.now() - 30 * 60e3; return LS.get('trips', []).filter(t => t.kind === 'region' && t.status === 'publie' && t.seats_left > 0 && new Date(t.depart_at) > lim).sort((x, y) => new Date(x.depart_at) - new Date(y.depart_at)); },
  async myTrips(id) { return LS.get('trips', []).filter(t => t.driver_id === id).sort((a, b) => new Date(b.depart_at) - new Date(a.depart_at)).slice(0, 30); },
  async trip(id) { return LS.get('trips', []).find(t => t.id === id); },
  async tripsByIds(ids) { return LS.get('trips', []).filter(t => ids.includes(t.id)); },
  async saveTrip(t) { const ts = LS.get('trips', []); const i = ts.findIndex(x => x.id === t.id); if (i < 0) { t = { ...t, id: uid(), created_at: nowIso() }; ts.push(t); } else t = ts[i] = { ...ts[i], ...t }; LS.set('trips', ts); return t; },
  async bookingsForTrips(ids) { return LS.get('bookings', []).filter(b => ids.includes(b.trip_id)); },
  async myBookings(id) { return LS.get('bookings', []).filter(b => b.passenger_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
  async book(b) { const bs = LS.get('bookings', []); b = { ...b, id: uid(), status: 'en_attente', created_at: nowIso() }; bs.push(b); LS.set('bookings', bs); return b; },
  async respond(bid, accept) { const bs = LS.get('bookings', []), ts = LS.get('trips', []); const b = bs.find(x => x.id === bid), t = b && ts.find(x => x.id === b.trip_id); if (!b || b.status !== 'en_attente') return b?.status; if (accept && t.seats_left >= b.seats) { t.seats_left -= b.seats; b.status = 'acceptee'; } else b.status = 'refusee'; LS.set('bookings', bs); LS.set('trips', ts); return b.status; },
  async cancelBooking(bid) { const bs = LS.get('bookings', []), ts = LS.get('trips', []); const b = bs.find(x => x.id === bid), t = b && ts.find(x => x.id === b.trip_id); if (!b) return; if (b.status === 'acceptee' && t && t.status === 'publie') t.seats_left += b.seats; b.status = 'annulee'; LS.set('bookings', bs); LS.set('trips', ts); return 'annulee'; },
  async sharePax(bid, lat, lng) { const bs = LS.get('bookings', []), b = bs.find(x => x.id === bid); if (b) { Object.assign(b, { pax_lat: lat, pax_lng: lng, pax_at: nowIso() }); LS.set('bookings', bs); } },
  async postponeTrip(tid) {
    const ts = LS.get('trips', []), t = ts.find(x => x.id === tid);
    if (!t || t.status !== 'publie') throw new Error('Le trajet a déjà démarré ou est terminé');
    if ((t.delay_count || 0) >= MAXREP) throw new Error('Vous avez déjà reporté 3 fois : démarrez ou annulez le trajet');
    t.depart_initial = t.depart_initial || t.depart_at; t.depart_at = new Date(Math.max(new Date(t.depart_at), Date.now()) + 5 * 60e3).toISOString(); t.delay_count = (t.delay_count || 0) + 1;
    LS.set('trips', ts); return t.delay_count;
  },
  async markBoarded(bid) { const bs = LS.get('bookings', []), b = bs.find(x => x.id === bid); if (b) { Object.assign(b, { boarded_at: nowIso(), pax_lat: null, pax_lng: null }); LS.set('bookings', bs); } },
  async tripQueue(tid) { return LS.get('bookings', []).filter(b => b.trip_id === tid && b.status === 'acceptee' && !b.boarded_at && b.passenger_id !== S.me.id).map(b => [b.pickup_lat, b.pickup_lng]); },
  async rate(r) { const rs = LS.get('ratings', []).filter(x => !(x.trip_id === r.trip_id && x.from_id === r.from_id && x.to_id === r.to_id)); rs.push({ ...r, id: uid() }); LS.set('ratings', rs); },
  async ratings(ids) { return LS.get('ratings', []).filter(r => ids.includes(r.to_id)); },
  async myRatings(id) { return LS.get('ratings', []).filter(r => r.from_id === id); }
};

// Trajets d'exemple pour le mode démo (conducteurs fictifs, sans contact)
const SEED = [
  ['Moussa N.', 'Clando', 'DK-1234-A', 'Guédiawaye', "Plateau – Place de l'Indépendance", 1, 4, 600],
  ['Awa S.', 'Berline', 'DK-5678-B', 'Parcelles Assainies', 'UCAD', 2, 3, 500],
  ['Ibrahima D.', 'Taxi', 'DK-9012-C', 'Pikine', 'Aéroport LSS Yoff', 1.5, 3, 700],
  ['Fatou B.', 'Minibus', 'TH-3456-D', 'Rufisque', 'Médina', 3, 8, 800],
  ['Cheikh F.', 'Berline', 'DK-7890-E', 'Ouakam', 'Almadies', .75, 2, 400],
  ['Mariama K.', '7 places', 'DK-2468-F', 'Keur Massar', 'Liberté 6', 2.5, 6, 650]];
function seed() {
  const P = n => PLACES.find(p => p[0] === n);
  let ts = LS.get('trips', []);
  if (!LS.get('seeded', 0)) {
    const ps = LS.get('profiles', []);
    SEED.forEach(([name, vehicle, plate, f, to, h, seats, price]) => {
      const id = uid(), a = P(f), b = P(to); ps.push({ id, name, tel: '', role: 'pro', vehicle, plate, seats, demo: true });
      ts.push({ id: uid(), driver_id: id, from_label: a[0], to_label: b[0], from_lat: a[1], from_lng: a[2], to_lat: b[1], to_lng: b[2], route: line([a[1], a[2]], [b[1], b[2]]), distance_m: Math.round(dist([a[1], a[2]], [b[1], b[2]]) * 1.3), duration_s: Math.round(dist([a[1], a[2]], [b[1], b[2]]) / 6), depart_at: nowIso(), seats, seats_left: seats, price, note: 'Trajet exemple (démo)', status: 'publie', demo: true, h, created_at: nowIso() });
    });
    LS.set('profiles', ps); LS.set('seeded', 1);
  }
  if (!LS.get('seeded_rg', 0)) {
    const drv = LS.get('profiles', []).filter(p => p.demo), P2 = n => PLACES.find(p => p[0] === n);
    [['Parcelles Assainies', 'Thiès', 'Thiès', 18, 6, 2500], ['Guédiawaye', 'Touba', 'Diourbel', 22, 3, 5000], ['Plateau – Place de l\'Indépendance', 'Saint-Louis', 'Saint-Louis', 44, 4, 7000], ['Rufisque', 'Mbour', 'Thiès', 27, 7, 2000]].forEach(([f, to, region, h, seats, price], i) => {
      const a = P2(f), b = P2(to); if (!a || !b || !drv[i]) return;
      ts.push({ id: uid(), driver_id: drv[i].id, kind: 'region', region, from_label: a[0], to_label: b[0], from_lat: a[1], from_lng: a[2], to_lat: b[1], to_lng: b[2], route: line([a[1], a[2]], [b[1], b[2]]), distance_m: Math.round(dist([a[1], a[2]], [b[1], b[2]]) * 1.25), duration_s: Math.round(dist([a[1], a[2]], [b[1], b[2]]) * 1.25 / 18), depart_at: nowIso(), seats, seats_left: seats, price, note: 'Voyage exemple (démo)', status: 'publie', demo: true, h, created_at: nowIso() });
    });
    LS.set('seeded_rg', 1);
  }
  // les exemples repartent toujours dans 1 à 3 h
  ts.forEach(t => { if (t.demo && new Date(t.depart_at) < Date.now() + 20 * 60e3) { const d = new Date(Date.now() + (t.h || 1) * 36e5); d.setMinutes(Math.round(d.getMinutes() / 15) * 15, 0, 0); t.depart_at = d.toISOString(); t.status = 'publie'; t.seats_left = t.seats; } });
  LS.set('trips', ts);
  // remplace les lignes droites par les vraies routes OpenStreetMap
  ts.filter(t => t.demo && !t.osrm).forEach(async t => {
    try { const r = (await getRoutes({ lat: t.from_lat, lng: t.from_lng }, { lat: t.to_lat, lng: t.to_lng }))[0]; const all = LS.get('trips', []), x = all.find(y => y.id === t.id); if (x) { Object.assign(x, { route: r.coords, distance_m: Math.round(r.distance), duration_s: Math.round(r.duration), osrm: 1 }); LS.set('trips', all); } } catch (e) { }
  });
}

// ---------- stockage : mode en ligne (Supabase, gratuit) ----------
function Remote(sb) {
  const q = async p => { const { data, error } = await p; if (error) throw error; return data; };
  return {
    online: true,
    async session() {
      if (LS.get('out', 0)) return null;
      const { data: { session } } = await sb.auth.getSession(); if (!session) return null;
      const me = await q(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
      return me || { __new: true, tel: String(session.user.phone || LS.get('tel', '')).slice(-9) };
    },
    async sendCode(tel) {
      this.anon = false;
      if (OTP === 'manuel') {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; }
        await q(sb.rpc('request_code', { p_tel: tel }));
        const support = await q(sb.rpc('support_tel')).catch(() => null);
        return { manual: true, support };
      }
      if (OTP === 'none') { this.anon = true; return { skip: true }; }
      const { error } = await sb.auth.signInWithOtp({ phone: '+221' + tel, options: { channel: OTP === 'whatsapp' ? 'whatsapp' : 'sms' } });
      // 'auto' : tant que l'envoi de SMS n'est pas activé dans Supabase, on entre sans code
      if (error && OTP === 'auto' && /provider|signups are disabled|not enabled|unsupported/i.test(error.message)) { this.anon = true; return { skip: true }; }
      if (error) throw error; return {};
    },
    async verify(tel, code) {
      LS.set('tel', tel);
      if (OTP === 'manuel') { const r = await q(sb.rpc('verify_code', { p_code: code })); if (r === 'bad') throw new Error('bad'); }
      else if (OTP === 'none' || this.anon) { const { data: { session } } = await sb.auth.getSession(); if (!session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; } }
      else { const { error } = await sb.auth.verifyOtp({ phone: '+221' + tel, token: code, type: 'sms' }); if (error) throw (/expired|invalid|token/i.test(error.message) ? new Error('bad') : error); }
      LS.del('out'); return this.session();
    },
    async createProfile(p) { const { data: { user } } = await sb.auth.getUser(); const { verif, verif_note, is_admin, ...rest } = p; return q(sb.from('profiles').upsert({ ...rest, id: user.id }).select().single()); },
    async saveProfile(p) { return this.createProfile(p); },
    async logout() { if (OTP === 'manuel') { await sb.auth.signOut(); LS.del('tel'); return; } const { data: { user } } = await sb.auth.getUser(); if (!user || user.is_anonymous) LS.set('out', 1); else await sb.auth.signOut(); },
    codeRequests: () => q(sb.from('code_requests').select('*').in('status', ['en_attente', 'envoye']).gte('created_at', new Date(Date.now() - 864e5).toISOString()).order('created_at', { ascending: false })),
    markSent: id => q(sb.rpc('mark_code_sent', { p_id: id })),
    renewCode: id => q(sb.rpc('renew_code', { p_id: id })),
    profiles: ids => ids.length ? q(sb.from('profiles').select('id,name,tel,role,vehicle,plate,seats,verif').in('id', ids)) : [],
    adminRecovery: () => q(sb.rpc('set_admin_recovery')),
    async deleteAccount() {
      await sb.storage.from('pieces').remove(DOCS.map(([k]) => `${S.me.id}/${k}.jpg`)).catch(() => { });
      await q(sb.rpc('delete_my_account')); await sb.auth.signOut().catch(() => { }); LS.del('tel'); LS.del('out');
    },
    async uploadDoc(kind, dataUrl) { const b = await (await fetch(dataUrl)).blob(); await q(sb.storage.from('pieces').upload(`${S.me.id}/${kind}.jpg`, b, { upsert: true, contentType: 'image/jpeg' })); },
    async docUrl(id, kind) { const { data } = await sb.storage.from('pieces').createSignedUrl(`${id}/${kind}.jpg`, 600); return data?.signedUrl || null; },
    async submitDocs() { await q(sb.rpc('submit_docs')); return this.session(); },
    pendingVerifs: () => q(sb.from('profiles').select('*').eq('role', 'pro').eq('verif', 'soumis').order('created_at')),
    setVerif: (id, status, note) => q(sb.rpc('set_verif', { pro: id, status, note: note || null })),
    openTrips: () => q(sb.from('trips').select('*').or(`and(status.eq.publie,depart_at.gte.${new Date(Date.now() - 30 * 60e3).toISOString()}),status.eq.en_cours`).limit(500)),
    regionTrips: () => q(sb.from('trips').select('*').eq('kind', 'region').eq('status', 'publie').gt('seats_left', 0).gte('depart_at', new Date(Date.now() - 30 * 60e3).toISOString()).order('depart_at').limit(300)),
    myTrips: id => q(sb.from('trips').select('*').eq('driver_id', id).order('depart_at', { ascending: false }).limit(30)),
    trip: id => q(sb.from('trips').select('*').eq('id', id).single()),
    tripsByIds: ids => ids.length ? q(sb.from('trips').select('*').in('id', ids)) : [],
    async saveTrip(t) { if (t.id) { const { id, ...rest } = t; return q(sb.from('trips').update(rest).eq('id', id).select().single()); } return q(sb.from('trips').insert(t).select().single()); },
    bookingsForTrips: ids => ids.length ? q(sb.from('bookings').select('*').in('trip_id', ids)) : [],
    myBookings: id => q(sb.from('bookings').select('*').eq('passenger_id', id).order('created_at', { ascending: false }).limit(30)),
    book: b => q(sb.from('bookings').insert(b).select().single()),
    respond: (bid, accept) => q(sb.rpc('respond_booking', { bid, accept })),
    cancelBooking: bid => q(sb.rpc('cancel_booking', { bid })),
    rate: r => q(sb.from('ratings').upsert(r, { onConflict: 'trip_id,from_id,to_id' })),
    sharePax: (bid, lat, lng) => q(sb.rpc('share_pax_position', { bid, lat, lng })),
    markBoarded: bid => q(sb.rpc('mark_boarded', { bid })),
    postponeTrip: tid => q(sb.rpc('postpone_trip', { tid })),
    tripQueue: tid => q(sb.rpc('trip_queue', { tid })),
    ratings: ids => ids.length ? q(sb.from('ratings').select('to_id,stars').in('to_id', ids)) : [],
    myRatings: id => q(sb.from('ratings').select('trip_id,to_id').eq('from_id', id))
  };
}
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); });
let DB = Local;
const OTP = C.OTP_CHANNEL || 'auto';
async function initDB() {
  await restorePrefs();
  if (C.SUPABASE_URL && C.SUPABASE_ANON_KEY) {
    try {
      if (!window.supabase) await loadScript('lib/supabase.js');
      DB = Remote(window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, ...(Pref() ? { storage: prefStorage } : {}) } }));
      return;
    }
    catch (e) { console.warn(e); toast('Serveur indisponible : mode démo sur ce téléphone.'); }
  }
  seed();
}

// ---------- état ----------
const S = { me: null, from: LS.get('from', null), to: LS.get('to', null), pick: null, routes: null, ri: 0, form: null, view: null, arg: null, matches: [] };
let map, lay, pl, watchId = null, lastSent = 0, pollT, snap = {}, installEvt = null;

// ---------- connexion : numéro -> code de sécurité -> profil (une seule fois) ----------
let role = 'user', authTel = '', resendAt = 0, resendT;
$('#veh').innerHTML = CARS.map(c => `<option>${c}</option>`).join('');
$('#pseats').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 12, 15].map(n => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('');
$$('.seg button').forEach(b => b.onclick = () => { $$('.seg button').forEach(x => x.classList.remove('on')); b.classList.add('on'); role = b.dataset.r; $('#proF').style.display = role === 'pro' ? 'flex' : 'none'; });
const err = (n, m) => { $('#e' + n).textContent = m || ''; };
function step(n) { ['step1', 'step2', 'step3'].forEach(s => $('#' + s).style.display = s === 'step' + n ? 'flex' : 'none'); }
function codeErr(e) {
  const m = e?.message || '';
  if (/Trop|Aucune demande|invalide/.test(m)) return m;
  if (/anonymous/i.test(m)) return "Les inscriptions ne sont pas encore ouvertes sur le serveur. Réessayez plus tard.";
  if (/rate|too many|seconds/i.test(m)) return 'Trop de demandes. Patientez une minute puis réessayez.';
  if (/provider|sms|disabled|not enabled/i.test(m)) return "L'envoi des codes n'est pas encore activé sur le serveur (voir LISEZMOI, étape « Codes de sécurité »).";
  if (/fetch|network/i.test(m)) return 'Pas de connexion internet.';
  return m || 'Erreur, réessayez.';
}
function tickResend() {
  clearInterval(resendT); const b = $('#resend');
  const f = () => { const s = Math.ceil((resendAt - Date.now()) / 1000); b.disabled = s > 0; b.textContent = s > 0 ? `Renvoyer le code (${s} s)` : 'Renvoyer le code'; if (s <= 0) clearInterval(resendT); };
  f(); resendT = setInterval(f, 1000);
}
async function sendCode() {
  const r = await DB.sendCode(authTel);
  if (r?.skip) return afterVerify(await DB.verify(authTel, ''));
  $('#telShow').textContent = '+221 ' + telFmt(authTel);
  $('#otpHint').textContent = r?.demo ? `Mode démo, aucun SMS envoyé. Votre code : ${r.demo}` : r?.manual ? "Demande reçue par l'équipe Yobalé. Vous allez recevoir votre code à 6 chiffres par WhatsApp ou SMS : gardez cette page ouverte." : `Code envoyé par ${OTP === 'whatsapp' ? 'WhatsApp' : 'SMS'}. Il est valable quelques minutes.`;
  $('#otpHelp').innerHTML = r?.manual && r.support ? `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/221${esc(r.support)}?text=${encodeURIComponent('Bonjour, je demande mon code Yobalé pour le +221 ' + telFmt(authTel) + '.')}">Relancer sur WhatsApp</a>` : '';
  $('#otp').value = ''; err(2); step(2); $('#otp').focus(); resendAt = Date.now() + 60e3; tickResend();
}
$('#sendOtp').onclick = async () => {
  const t = $('#tel').value.replace(/\D/g, '').replace(/^221/, '');
  if (!/^7[05678]\d{7}$/.test(t)) return err(1, 'Numéro sénégalais invalide (ex : 77 123 45 67).');
  err(1); authTel = t; const b = $('#sendOtp'); b.disabled = true;
  try { await sendCode(); } catch (e) { err(1, codeErr(e)); }
  b.disabled = false;
};
$('#resend').onclick = async () => { try { await sendCode(); toast('Nouveau code envoyé.'); } catch (e) { err(2, codeErr(e)); } };
$('#back').onclick = () => step(1);
async function checkCode() {
  const c = $('#otp').value.replace(/\D/g, ''); if (c.length < 6) return err(2, 'Entrez les 6 chiffres du code (ou les 8 chiffres de votre clé de secours admin).');
  const b = $('#verify'); b.disabled = true; err(2);
  try { afterVerify(await DB.verify(authTel, c)); } catch (e) { err(2, e.message === 'bad' ? 'Code incorrect ou expiré.' : codeErr(e)); }
  b.disabled = false;
}
$('#verify').onclick = checkCode;
let otpT; $('#otp').oninput = () => { clearTimeout(otpT); const n = $('#otp').value.replace(/\D/g, '').length; if (n === 8) checkCode(); else if (n === 6) otpT = setTimeout(checkCode, 1500); };
function afterVerify(me) { if (me && !me.__new) return start(me); authTel = me?.tel || authTel; step(3); $('#name').focus(); }
$('#createP').onclick = async () => {
  const p = { tel: authTel, role, name: $('#name').value.trim(), vehicle: role === 'pro' ? $('#veh').value : null, plate: role === 'pro' ? $('#plate').value.trim().toUpperCase() : null, seats: role === 'pro' ? +$('#pseats').value : null };
  if (!p.name) return err(3, 'Indiquez votre prénom et votre nom.');
  if (role === 'pro' && !p.plate) return err(3, "Indiquez l'immatriculation du véhicule.");
  const b = $('#createP'); b.disabled = true; err(3);
  try { start(await DB.createProfile(p)); } catch (e) { err(3, 'Enregistrement impossible : ' + codeErr(e)); }
  b.disabled = false;
};

// ---------- pièces du pro : scan obligatoire avant le premier trajet ----------
const DOCS = [['permis', 'Permis de conduire', 'Recto, à plat, bien éclairé et lisible.'], ['carte_grise', 'Carte grise', 'Le nom et l\'immatriculation doivent être lisibles.'], ['photo', "Photo d'identité", 'Selfie de face, visage dégagé, sans lunettes de soleil.']];
const VERIF = { aucun: 'À faire', soumis: 'En cours de vérification', valide: 'Vérifié', refuse: 'Refusé' };
const docsOk = me => ['soumis', 'valide'].includes(me?.verif) && !(C.REQUIRE_VALIDATION && me.verif !== 'valide');
const isAdmin = me => !!(me?.is_admin || (!DB.online && (C.ADMIN_TELS || []).includes(me?.tel)));
const vBadge = p => p?.verif === 'valide' ? ' <span class="badge vb">✓ Vérifié</span>' : '';
function shrink(src, max, q) {
  return new Promise((ok, ko) => { const im = new Image(); im.onload = () => { const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', q)); }; im.onerror = () => ko(new Error('Image illisible')); im.src = src; });
}
function pickFile(front) {
  return new Promise((ok, ko) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', front ? 'user' : 'environment'); i.onchange = () => { const f = i.files[0]; if (!f) return ko(new Error('annulé')); const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); }; i.click(); });
}
async function capture(kind) {
  const front = kind === 'photo', Cam = NATIVE && window.Capacitor.Plugins?.Camera;
  let src;
  if (Cam) {
    const perm = await Cam.requestPermissions({ permissions: ['camera'] }).catch(() => ({}));
    if (perm.camera === 'denied') throw new Error("Autorisez l'appareil photo dans les réglages du téléphone.");
    src = (await Cam.getPhoto({ source: 'CAMERA', resultType: 'dataUrl', quality: 80, width: 1600, correctOrientation: true, saveToGallery: false, direction: front ? 'FRONT' : 'REAR' })).dataUrl;
  } else src = await pickFile(front);
  return shrink(src, 1400, .75);
}

// ---------- carte ----------
const mk = (c, t) => L.divIcon({ className: '', html: `<div class="mk" style="background:${c}">${t}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
const paxIcon = L.divIcon({ className: '', html: '<div class="paxm"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
const carIcon = L.divIcon({ className: '', html: '<div class="car"></div>', iconSize: [32, 32], iconAnchor: [16, 16] });
function initMap() {
  map = L.map('map', { zoomControl: false, maxZoom: 20 }).setView(DAKAR, 13);
  // Carte vectorielle nette (OpenFreeMap, gratuite, sans clé). Sans WebGL : carte OpenStreetMap classique.
  let vec = false;
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl && L.maplibreGL && window.maplibregl) {
      L.maplibreGL({ style: C.MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty', attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' }).addTo(map);
      vec = true;
    }
  } catch (e) { console.warn(e); }
  if (!vec) L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, detectRetina: true, attribution: '© OpenStreetMap' }).addTo(map);
  L.control.zoom({ position: 'topright' }).addTo(map);
  lay = L.layerGroup().addTo(map); pl = L.layerGroup().addTo(map);
  map.on('click', e => onMapClick(e.latlng));
}
function fit(b) { if (!b.length) return; if (b.length === 1) return map.setView(b[0], 15); map.fitBounds(b, { paddingTopLeft: [30, 70], paddingBottomRight: [30, ($('#sheet').offsetHeight || 200) + 16], maxZoom: 16 }); }
function drawPlaces(noFit) {
  pl.clearLayers(); const b = [], circ = S.me.role === 'user';
  [['from', '#0f7a4f', 'A'], ['to', '#d93025', 'B']].forEach(([k, c, t]) => {
    const p = S[k]; if (!p) return;
    L.marker([p.lat, p.lng], { icon: mk(c, t) }).addTo(pl).bindTooltip(p.label);
    if (circ) L.circle([p.lat, p.lng], { radius: R, color: c, weight: 1, fillOpacity: .08 }).addTo(pl);
    b.push([p.lat, p.lng]);
  });
  if (!noFit) fit(b);
}
const routeLine = (c, o = {}) => L.polyline(c, { color: '#0f7a4f', weight: 5, opacity: .85, ...o }).addTo(lay);

// ---------- champs de lieu ----------
function fieldHTML(k, label, ph) { return `<div class="fld"><label for="f_${k}">${label}</label><div class="frow"><input id="f_${k}" placeholder="${ph}" value="${esc(S[k]?.label || '')}" autocomplete="off"><button class="ic" data-gps="${k}" aria-label="Ma position" title="Ma position">◎</button><button class="ic ${S.pick === k ? 'on' : ''}" data-pick="${k}" aria-label="Choisir sur la carte" title="Choisir sur la carte">⌖</button></div><div class="sug" id="s_${k}" hidden></div></div>`; }
function bindFields() {
  ['from', 'to'].forEach(k => {
    const inp = $('#f_' + k), box = $('#s_' + k); if (!inp) return; let tm;
    inp.oninput = () => {
      clearTimeout(tm); const v = inp.value.trim(); if (v.length < 2) { box.hidden = true; return; }
      tm = setTimeout(async () => {
        const r = await geocode(v, S.view === 'regionTrip' && k === 'to' ? regionOf(S.region) : null); box.innerHTML = '';
        (r.length ? r : [{ label: 'Aucun résultat' }]).forEach(o => { const d = document.createElement('div'); d.textContent = o.label; if (o.lat != null) d.onclick = () => { box.hidden = true; setPlace(k, o); }; box.append(d); });
        box.hidden = false;
      }, 400);
    };
    inp.onblur = () => setTimeout(() => box.hidden = true, 250);
  });
  $$('[data-gps]').forEach(b => b.onclick = () => useGps(b.dataset.gps));
  $$('[data-pick]').forEach(b => b.onclick = () => { S.pick = S.pick === b.dataset.pick ? null : b.dataset.pick; $$('[data-pick]').forEach(x => x.classList.toggle('on', x.dataset.pick === S.pick)); if (S.pick) { $('#sheet').classList.add('min'); toast('Touchez la carte pour placer le ' + (S.pick === 'from' ? 'départ.' : 'point d\'arrivée.')); } });
}
function setPlace(k, o) {
  S[k] = { lat: +o.lat, lng: +o.lng, label: o.label }; LS.set(k, S[k]);
  const i = $('#f_' + k); if (i) i.value = o.label;
  drawPlaces(); if (['newTrip', 'regionTrip'].includes(S.view)) { S.form = null; calcRoute(); }
}
function useGps(k, quiet) {
  geo.get(async p => {
    const lat = p.coords.latitude, lng = p.coords.longitude; setPlace(k, { lat, lng, label: 'Ma position' });
    const l = await reverse(lat, lng); if (S[k] && S[k].lat === lat) { S[k].label = 'Ma position · ' + l; LS.set(k, S[k]); const i = $('#f_' + k); if (i) i.value = S[k].label; }
  }, () => quiet || toast('Autorisez la localisation dans les réglages du navigateur.'), { enableHighAccuracy: true, timeout: 10e3 });
}
async function onMapClick(ll) {
  if (!['search', 'newTrip', 'regionTrip'].includes(S.view)) return;
  const k = S.pick || (S.from ? 'to' : 'from'); S.pick = null; $('#sheet').classList.remove('min');
  setPlace(k, { lat: ll.lat, lng: ll.lng, label: 'Point sur la carte' });
  $$('[data-pick]').forEach(x => x.classList.remove('on'));
  const l = await reverse(ll.lat, ll.lng); if (S[k] && S[k].lat === ll.lat) { S[k].label = l; LS.set(k, S[k]); const i = $('#f_' + k); if (i) i.value = l; }
}

// ---------- interface ----------
const TABS = { user: [['search', '⌕', 'Ville'], ['region', '⇢', 'Région'], ['bookings', '▤', 'Réservations'], ['profile', '◉', 'Profil']], pro: [['newTrip', '+', 'Ville'], ['regionTrip', '⇢', 'Région'], ['myTrips', '▤', 'Trajets'], ['profile', '◉', 'Profil']] };
const ADMIN_TABS = [['codes', '#', 'Codes'], ['admin', '✓', 'Pièces']];
const ROOT = { regionDetail: 'region', tripDetail: 'search', results: 'search', bookingDetail: 'bookings', tripManage: 'myTrips', verify: 'newTrip' };
function sheet(h) { const s = $('#sheet'); s.innerHTML = '<div class="grab" id="grab" aria-label="Agrandir ou réduire"></div>' + h; s.classList.remove('min'); $('#grab').onclick = () => s.classList.toggle('min'); }
function badge(v, n) { const b = $(`#nav [data-v="${v}"] .nb`); if (b) { b.textContent = n; b.hidden = !n; } }
async function go(view, arg, quiet) {
  S.view = view; S.arg = arg; S.pick = null;
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === (ROOT[view] || view)));
  if (!quiet) { lay.clearLayers(); pl.clearLayers(); }
  try { await VIEWS[view](arg, quiet); }
  catch (e) { console.error(e); if (!quiet) sheet(`<h3>Oups</h3><p class="err">${esc(e.message || 'Erreur réseau')}</p><button id="rt">Réessayer</button>`), $('#rt').onclick = () => go(view, arg); }
}
function modal(h) { $('#modalBox').innerHTML = h; $('#modal').classList.add('on'); }
function closeModal() { $('#modal').classList.remove('on'); }
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
function ask(msg, ok = 'Confirmer') {
  return new Promise(res => { modal(`<p style="font-size:16px;margin-bottom:6px">${esc(msg)}</p><div class="acts"><button class="sec" data-a="0">Retour</button><button data-a="1">${ok}</button></div>`); $$('#modalBox [data-a]').forEach(b => b.onclick = () => { closeModal(); res(b.dataset.a === '1'); }); });
}
function rateModal(toId, tripId, name) {
  let n = 5;
  modal(`<h3>Noter ${esc(name)}</h3><p class="hint" style="margin:4px 0 10px">Votre note aide la communauté à voyager en confiance.</p><div class="stars">${[1, 2, 3, 4, 5].map(i => `<button data-s="${i}" class="on" aria-label="${i} étoile(s)">★</button>`).join('')}</div><input id="rc" maxlength="300" placeholder="Commentaire (facultatif)" style="margin:12px 0"><div class="acts"><button class="sec" id="rx">Plus tard</button><button id="rok">Envoyer</button></div>`);
  $$('[data-s]').forEach(b => b.onclick = () => { n = +b.dataset.s; $$('[data-s]').forEach(x => x.classList.toggle('on', +x.dataset.s <= n)); });
  $('#rx').onclick = closeModal;
  $('#rok').onclick = async () => { try { await DB.rate({ trip_id: tripId, from_id: S.me.id, to_id: toId, stars: n, comment: $('#rc').value.trim() || null }); closeModal(); toast('Merci pour votre note !'); go(S.view, S.arg, true); } catch (e) { toast('Note non enregistrée : ' + e.message); } };
}
async function profMap(ids) {
  ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return {};
  const [ps, rs] = await Promise.all([DB.profiles(ids), DB.ratings(ids)]); const m = {};
  ps.forEach(p => m[p.id] = { ...p, n: 0, sum: 0 }); rs.forEach(r => { if (m[r.to_id]) { m[r.to_id].n++; m[r.to_id].sum += r.stars; } });
  return m;
}
const stars = p => p && p.n ? ` <span class="rt">★ ${(p.sum / p.n).toFixed(1).replace('.', ',')} (${p.n})</span>` : '';
const pic = p => `<div class="pic">${esc((p?.name || '?')[0].toUpperCase())}</div>`;
function contact(p, txt) {
  if (!p || p.demo || !p.tel) return '<p class="hint">Conducteur fictif (exemple de démonstration) : pas de contact.</p>';
  return `<div class="acts"><a class="btn sec" href="tel:+221${esc(p.tel)}">Appeler ${esc(telFmt(p.tel))}</a><a class="btn wa" href="https://wa.me/221${esc(p.tel)}?text=${encodeURIComponent(txt || 'Bonjour, je vous contacte via Yobalé.')}" target="_blank" rel="noopener">WhatsApp</a></div>`;
}
const sos = '<h4>Sécurité</h4><div class="acts"><a class="btn sos" href="tel:17">Police · 17</a><a class="btn sos" href="tel:18">Pompiers · 18</a></div>';
function bStat(b, t) {
  if (['refusee', 'annulee'].includes(b.status)) return b.status;
  if (t?.status === 'annule') return 'annule';
  if (b.status === 'acceptee' && t && ['en_cours', 'termine'].includes(t.status)) return t.status;
  if (b.status === 'en_attente' && t && ['en_cours', 'termine'].includes(t.status)) return 'refusee';
  return b.status;
}
const stTag = s => `<span class="st ${s}">${STL[s] || s}</span>`;

const VIEWS = {
  // ===== PASSAGER =====
  search() {
    sheet(`<h3>Où allez-vous ?</h3><div class="sub">Pros dont l'itinéraire passe à moins de ${R} m de votre départ et de votre destination.</div>${fieldHTML('from', 'Départ', 'Ma position ou un lieu')}${fieldHTML('to', 'Destination', 'Quartier, adresse, lieu…')}<button id="doS" style="width:100%">Rechercher des pros</button><p class="hint" style="margin-top:8px">◎ = votre position · ⌖ puis touchez la carte pour un point précis.</p>`);
    bindFields(); drawPlaces();
    $('#doS').onclick = () => { if (!S.from || !S.to) return toast('Indiquez votre départ et votre destination.'); go('results'); };
    if (!S.from && !S.gpsAsked) { S.gpsAsked = 1; useGps('from', true); }
  },
  async results() {
    sheet('<h3>Recherche des pros…</h3>'); drawPlaces();
    const trips = await DB.openTrips(), ok = [], near = [];
    for (const t of trips) {
      if (t.kind === 'region' || t.driver_id === S.me.id || t.seats_left < 1 || !t.route?.length) continue;
      const a = nearest(t.route, S.from), b = nearest(t.route, S.to);
      if (a.i + a.t >= b.i + b.t) continue; // mauvais sens
      const m = Math.max(a.d, b.d);
      if (m <= R) ok.push({ t, a, b }); else if (m <= NEAR) near.push({ t, a, b });
    }
    const byDate = (x, y) => new Date(x.t.depart_at) - new Date(y.t.depart_at);
    ok.sort(byDate); near.sort(byDate); S.matches = [...ok, ...near];
    const drv = await profMap(S.matches.map(m => m.t.driver_id)); S.drv = drv;
    ok.forEach(m => routeLine(m.t.route, { weight: 4, opacity: .6 }));
    const card = (m, i) => { const p = drv[m.t.driver_id]; return `<div class="item" data-i="${i}">${pic(p)}<div class="i"><b>${esc(p?.name || 'Pro')} <span class="badge">PRO</span>${vBadge(p)}${stars(p)}</b><small>Vers ${esc(m.t.to_label)} · ${when(m.t.depart_at)}</small><small>${fcfa(m.t.price)} / place · ${m.t.seats_left} place(s) · montée à ${Math.round(m.a.d)} m</small></div></div>`; };
    sheet(`<h3>${ok.length ? ok.length + (ok.length > 1 ? ' pros passent' : ' pro passe') + ' par votre trajet' : 'Aucun pro sur votre trajet pour le moment'}</h3><div class="sub">${esc(S.from.label)} → ${esc(S.to.label)} · rayon ${R} m</div>
      ${ok.map(card).join('')}
      ${near.length ? `<h4>Un peu plus loin (moins de ${NEAR} m à pied)</h4>` + near.map((m, j) => card(m, ok.length + j)).join('') : ''}
      ${!S.matches.length ? '<p class="hint">Réessayez dans quelques minutes, ou déplacez votre point de départ vers un axe principal.</p>' : ''}
      <button class="sec" id="mod" style="width:100%;margin-top:6px">Modifier la recherche</button>`);
    $$('[data-i]').forEach(e => e.onclick = () => go('tripDetail', +e.dataset.i));
    $('#mod').onclick = () => go('search');
  },
  async tripDetail(i) {
    const m = S.matches[i]; if (!m) return go('search');
    const t = m.t, p = S.drv?.[t.driver_id];
    routeLine(t.route); drawPlaces(true);
    L.marker(m.a.pt, { icon: mk('#0f7a4f', 'M') }).addTo(lay).bindTooltip('Montée');
    L.marker(m.b.pt, { icon: mk('#d93025', 'D') }).addTo(lay).bindTooltip('Descente');
    L.polyline([[S.from.lat, S.from.lng], m.a.pt], { color: '#555', dashArray: '4 6', weight: 2 }).addTo(lay);
    L.polyline([m.b.pt, [S.to.lat, S.to.lng]], { color: '#555', dashArray: '4 6', weight: 2 }).addTo(lay);
    const mine = (await DB.myBookings(S.me.id)).find(b => b.trip_id === t.id && ['en_attente', 'acceptee'].includes(b.status));
    const max = Math.min(t.seats_left, 4);
    sheet(`<div class="item" style="cursor:default">${pic(p)}<div class="i"><b>${esc(p?.name || 'Pro')} <span class="badge">PRO</span>${vBadge(p)}${stars(p)}</b><small>${esc(p?.vehicle || 'Véhicule')} ${p?.plate ? '· ' + esc(p.plate) : ''}</small></div></div>
      <dl class="kv"><dt>Trajet</dt><dd>${esc(t.from_label)} → ${esc(t.to_label)}</dd><dt>Départ</dt><dd>${t.status === 'en_cours' ? 'Déjà en route' : when(t.depart_at)}${t.delay_count ? ` (reporté ${t.delay_count}/${MAXREP})` : ''}</dd><dt>Prix</dt><dd><b>${fcfa(t.price)}</b> par place</dd><dt>Places libres</dt><dd>${t.seats_left}</dd><dt>Montée (M)</dt><dd>à ${Math.round(m.a.d)} m de votre départ</dd><dt>Descente (D)</dt><dd>à ${Math.round(m.b.d)} m de votre destination</dd>${t.note ? `<dt>Note</dt><dd>${esc(t.note)}</dd>` : ''}</dl>
      ${mine ? `<p>Vous avez déjà une réservation : ${stTag(mine.status)}</p><button class="sec" id="seeB" style="width:100%;margin-top:8px">Voir ma réservation</button>`
        : `<div class="row" style="align-items:end"><div class="fld" style="flex:0 0 100px"><label for="nb">Places</label><select id="nb">${Array.from({ length: max }, (_, k) => `<option>${k + 1}</option>`).join('')}</select></div><div class="fld"><button id="bk">Demander à réserver</button></div></div><p class="hint">Le pro confirme votre demande. Paiement en espèces ou Wave/Orange Money directement au conducteur.</p>`}
      ${contact(p, `Bonjour, je souhaite monter à ${S.from.label} vers ${S.to.label} (Yobalé).`)}
      <button class="ghost" id="bk2" style="margin-top:8px">← Retour aux résultats</button>`);
    fit([m.a.pt, m.b.pt, [S.from.lat, S.from.lng], [S.to.lat, S.to.lng]]);
    $('#bk2').onclick = () => go('results');
    if (mine) $('#seeB').onclick = () => go('bookingDetail', mine.id);
    else $('#bk').onclick = async () => {
      $('#bk').disabled = true;
      try {
        const b = await DB.book({ trip_id: t.id, passenger_id: S.me.id, seats: +$('#nb').value, pickup_lat: m.a.pt[0], pickup_lng: m.a.pt[1], pickup_label: S.from.label, drop_lat: m.b.pt[0], drop_lng: m.b.pt[1], drop_label: S.to.label });
        snap[b.id] = b.status; toast('Demande envoyée ! Le pro va confirmer.'); go('bookingDetail', b.id);
      } catch (e) { toast('Réservation impossible : ' + e.message); $('#bk').disabled = false; }
    };
  },
  async bookings() {
    const bs = await DB.myBookings(S.me.id), ts = await DB.tripsByIds(bs.map(b => b.trip_id)), T = Object.fromEntries(ts.map(t => [t.id, t]));
    const drv = await profMap(ts.map(t => t.driver_id));
    sheet(`<h3>Mes réservations</h3><div class="sub">Touchez une réservation pour la suivre, contacter le pro ou annuler.</div>
      ${bs.length ? bs.map(b => { const t = T[b.trip_id], p = drv[t?.driver_id], s = bStat(b, t); return `<div class="item" data-b="${b.id}">${pic(p)}<div class="i"><b>${esc(p?.name || 'Pro')} ${stTag(s)}</b><small>${esc(b.pickup_label)} → ${esc(b.drop_label)}</small><small>${t ? when(t.depart_at) + ' · ' + fcfa(t.price * b.seats) : ''}</small></div></div>`; }).join('') : '<p class="hint">Aucune réservation pour le moment.</p><button id="gs" style="width:100%;margin-top:8px">Trouver un trajet</button>'}`);
    $$('[data-b]').forEach(e => e.onclick = () => go('bookingDetail', e.dataset.b));
    if (!bs.length) $('#gs').onclick = () => go('search');
  },
  async bookingDetail(id, quiet) {
    const b = (await DB.myBookings(S.me.id)).find(x => x.id === id); if (!b) return go('bookings');
    const t = await DB.trip(b.trip_id), p = (await profMap([t.driver_id]))[t.driver_id], s = bStat(b, t);
    const rated = (await DB.myRatings(S.me.id)).some(r => r.trip_id === t.id);
    lay.clearLayers();
    routeLine(t.route);
    L.marker([b.pickup_lat, b.pickup_lng], { icon: mk('#0f7a4f', 'M') }).addTo(lay).bindTooltip('Montée');
    L.marker([b.drop_lat, b.drop_lng], { icon: mk('#d93025', 'D') }).addTo(lay).bindTooltip('Descente');
    if (t.cur_lat && t.status === 'en_cours') L.marker([t.cur_lat, t.cur_lng], { icon: carIcon }).addTo(lay).bindTooltip('Position du pro');
    let box = '';
    if (b.status === 'acceptee' && t.status === 'publie') {
      const dc = t.delay_count || 0, left = MAXREP - dc, late = new Date(t.depart_at) <= Date.now();
      const rep = dc ? `<small>Départ reporté ${dc} fois sur ${MAXREP} (5 min à chaque fois) · prévu d'abord à ${hhmm(t.depart_initial)}${left ? ` · encore ${left} report${left > 1 ? 's' : ''} possible${left > 1 ? 's' : ''}` : ' · plus aucun report possible'}</small>` : `<small>Le chauffeur peut reporter le départ de 5 min, ${MAXREP} fois au maximum.</small>`;
      box = late ? `<div class="eta warn"><b>Départ imminent</b><span>L'heure prévue (${hhmm(t.depart_at)}) est arrivée : le chauffeur doit démarrer${left ? ' ou reporter de 5 min' : ''}.</span>${rep}</div>`
        : `<div class="eta"><b>${dc ? `Départ reporté à ${hhmm(t.depart_at)}` : 'Pas encore démarré'}</b><span>Le chauffeur n'a pas encore démarré le trajet. Départ prévu ${when(t.depart_at)}. Le temps d'attente s'affichera ici dès son départ.</span>${rep}</div>`;
    }
    else if (s === 'en_cours' && b.boarded_at) {
      if (t.cur_lat) { const e = await etaTo(t, [], [b.drop_lat, b.drop_lng]); box = `<div class="eta"><b>À bord · ~${e.min} min</b><span>avant votre point de descente (${km(e.m)}).</span></div>`; }
      else box = '<div class="eta"><b>À bord</b><span>Bon trajet !</span></div>';
    } else if (s === 'en_cours') {
      if (!t.cur_lat) box = "<div class=\"eta\"><b>Trajet démarré</b><span>La position du chauffeur arrive dans un instant…</span></div>";
      else {
        const others = (await DB.tripQueue(t.id).catch(() => [])).map(([lat, lng]) => ({ lat, lng }));
        const qq = queueOrder(t, [...others, { lat: b.pickup_lat, lng: b.pickup_lng, me: 1 }]), idx = qq.findIndex(x => x.me);
        if (idx < 0) box = '<div class="eta"><b>Le chauffeur est à votre point de montée</b><span>Il vous attend ou vient de passer : appelez-le si vous ne le voyez pas.</span></div>';
        else {
          const e = await etaTo(t, qq.slice(0, idx).map(x => [x.lat, x.lng]), [b.pickup_lat, b.pickup_lng]);
          box = `<div class="eta"><b>Arrivée dans ~${e.min} min</b><span>${idx === 0 ? 'Vous êtes le prochain passager récupéré.' : `Vous êtes le ${idx + 1}e passager récupéré : ${idx} arrêt${idx > 1 ? 's' : ''} avant vous.`}</span><small>Estimation avec la circulation habituelle de Dakar · chauffeur localisé ${fresh(t.cur_at)}</small></div>`;
        }
      }
    }
    if (b.status === 'acceptee' && !b.boarded_at && ['publie', 'en_cours'].includes(t.status)) box += '<p class="hint" style="margin:-4px 0 8px">Votre position est partagée avec le chauffeur jusqu\'à votre montée.</p>';
    const share = `Je voyage avec Yobalé : ${p?.name || 'pro'} (${p?.vehicle || ''} ${p?.plate || ''}), de ${b.pickup_label} à ${b.drop_label}, départ ${when(t.depart_at)}.`;
    sheet(`<h3>Ma réservation ${stTag(b.boarded_at && s === 'en_cours' ? 'a_bord' : s)}</h3><div class="sub">${esc(b.pickup_label)} → ${esc(b.drop_label)}</div>${box}
      <div class="item" style="cursor:default">${pic(p)}<div class="i"><b>${esc(p?.name || 'Pro')}${stars(p)}</b><small>${esc(p?.vehicle || '')} ${p?.plate ? '· ' + esc(p.plate) : ''}</small></div></div>
      <dl class="kv"><dt>Départ</dt><dd>${when(t.depart_at)}</dd><dt>Places</dt><dd>${b.seats}</dd><dt>À payer</dt><dd><b>${fcfa(t.price * b.seats)}</b> au conducteur</dd>${s === 'en_cours' ? `<dt>Suivi</dt><dd>${t.cur_lat ? 'Point bleu = chauffeur en direct' : 'Position pas encore partagée'}</dd>` : ''}</dl>
      ${s === 'en_attente' ? '<p class="hint">En attente de la confirmation du pro. Vous serez prévenu ici.</p>' : ''}
      ${['en_attente', 'acceptee', 'en_cours'].includes(s) ? contact(p) : ''}
      <div class="acts">
        ${['acceptee', 'en_cours'].includes(s) ? `<a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(share)}" target="_blank" rel="noopener">Partager mon trajet</a>` : ''}
        ${['en_attente', 'acceptee'].includes(s) && t.status === 'publie' ? '<button class="danger" id="cx">Annuler</button>' : ''}
        ${s === 'termine' && !rated ? '<button id="rate">Noter le pro</button>' : ''}
      </div>
      ${['acceptee', 'en_cours'].includes(s) ? sos : ''}
      <button class="ghost" id="bb" style="margin-top:8px">← Mes réservations</button>`);
    if (!quiet) fit([[b.pickup_lat, b.pickup_lng], [b.drop_lat, b.drop_lng], ...(t.cur_lat ? [[t.cur_lat, t.cur_lng]] : [])]);
    $('#bb').onclick = () => go('bookings');
    if ($('#cx')) $('#cx').onclick = async () => { if (await ask('Annuler cette réservation ?', 'Oui, annuler')) { await DB.cancelBooking(b.id); snap[b.id] = 'annulee'; toast('Réservation annulée.'); go('bookingDetail', b.id); } };
    if ($('#rate')) $('#rate').onclick = () => rateModal(t.driver_id, t.id, p?.name || 'le pro');
  },

  // ===== YOBALÉ RÉGION (passager) =====
  async region() {
    sheet('<h3>Yobalé Région</h3><p class="hint">Chargement des départs…</p>');
    const all = (await DB.regionTrips()).filter(t => t.driver_id !== S.me.id), drv = await profMap(all.map(t => t.driver_id)), f = S.rf || '';
    const counts = {}; all.forEach(t => counts[t.region] = (counts[t.region] || 0) + 1);
    const list = all.filter(t => !f || t.region === f);
    const day = d => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0); const n = Math.round((x - t0) / 864e5); return n === 0 ? "Aujourd'hui" : n === 1 ? 'Demain' : new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };
    let last = '';
    const rows = list.map(t => { const d = day(t.depart_at), h = d !== last ? `<h4>${d}</h4>` : '', p = drv[t.driver_id]; last = d; return h + `<div class="item" data-rt="${t.id}"><div class="pic rg">${hhmm(t.depart_at)}</div><div class="i"><b>${esc(t.from_label)} → ${esc(t.to_label)}</b><small><span class="badge">${esc(t.region)}</span> · <b class="inl">${t.seats_left} place${t.seats_left > 1 ? 's' : ''} restante${t.seats_left > 1 ? 's' : ''}</b> · ${fcfa(t.price)}</small><small>${esc(p?.name || 'Pro')}${p?.verif === 'valide' ? ' · ✓ Vérifié' : ''} · ${km(t.distance_m)} · ${mins(t.duration_s)}${t.delay_count ? ` · reporté ${t.delay_count}/${MAXREP}` : ''}</small></div></div>`; }).join('');
    lay.clearLayers(); list.forEach(t => routeLine(t.route, { weight: 3, opacity: .5 }));
    sheet(`<h3>Yobalé Région</h3><div class="sub">Tous les voyages programmés par les pros vers les régions du Sénégal.</div>
      <div class="chips"><button class="chip2 ${!f ? 'on' : ''}" data-rf="">Toutes (${all.length})</button>${Object.keys(counts).sort().map(r => `<button class="chip2 ${f === r ? 'on' : ''}" data-rf="${esc(r)}">${esc(r)} (${counts[r]})</button>`).join('')}</div>
      ${rows || '<p class="hint">Aucun départ programmé pour le moment. Revenez bientôt : les pros publient leurs voyages à l\'avance.</p>'}`);
    if (list.length) fit(list.flatMap(t => [[t.from_lat, t.from_lng], [t.to_lat, t.to_lng]]));
    $$('[data-rf]').forEach(b => b.onclick = () => { S.rf = b.dataset.rf; go('region'); });
    $$('[data-rt]').forEach(e => e.onclick = () => go('regionDetail', e.dataset.rt));
  },
  async regionDetail(id) {
    const t = await DB.trip(id); if (!t) return go('region');
    const p = (await profMap([t.driver_id]))[t.driver_id];
    lay.clearLayers(); routeLine(t.route);
    L.marker([t.from_lat, t.from_lng], { icon: mk('#0f7a4f', 'A') }).addTo(lay).bindTooltip('Départ'); L.marker([t.to_lat, t.to_lng], { icon: mk('#d93025', 'B') }).addTo(lay).bindTooltip('Arrivée');
    const mine = (await DB.myBookings(S.me.id)).find(b => b.trip_id === t.id && ['en_attente', 'acceptee'].includes(b.status));
    const max = Math.min(t.seats_left, 6);
    sheet(`<div class="item" style="cursor:default">${pic(p)}<div class="i"><b>${esc(p?.name || 'Pro')} <span class="badge">PRO</span>${vBadge(p)}${stars(p)}</b><small>${esc(p?.vehicle || 'Véhicule')} ${p?.plate ? '· ' + esc(p.plate) : ''}</small></div></div>
      <dl class="kv"><dt>Région</dt><dd>${esc(t.region)}</dd><dt>Départ</dt><dd><b>${when(t.depart_at)}</b>${t.delay_count ? ` (reporté ${t.delay_count}/${MAXREP})` : ''}</dd><dt>Lieu de départ</dt><dd>${esc(t.from_label)}</dd><dt>Destination</dt><dd>${esc(t.to_label)}</dd><dt>Itinéraire</dt><dd>${km(t.distance_m)} · environ ${mins(t.duration_s)}</dd><dt>Places restantes</dt><dd><b>${t.seats_left}</b> sur ${t.seats}</dd><dt>Prix</dt><dd><b>${fcfa(t.price)}</b> par place</dd>${t.note ? `<dt>Note</dt><dd>${esc(t.note)}</dd>` : ''}</dl>
      ${mine ? `<p>Vous avez déjà une réservation : ${stTag(mine.status)}</p><button class="sec" id="seeB" style="width:100%;margin-top:8px">Voir ma réservation</button>`
        : `<div class="row" style="align-items:end"><div class="fld" style="flex:0 0 100px"><label for="nb">Places</label><select id="nb">${Array.from({ length: max }, (_, k) => `<option>${k + 1}</option>`).join('')}</select></div><div class="fld"><button id="bk">Réserver ma place</button></div></div><p class="hint">Rendez-vous au lieu de départ. Le pro confirme votre demande ; paiement au conducteur.</p>`}
      ${contact(p, `Bonjour, je souhaite réserver pour le voyage ${t.from_label} → ${t.to_label} du ${when(t.depart_at)} (Yobalé Région).`)}
      <button class="ghost" id="bk2" style="margin-top:8px">← Tous les départs</button>`);
    fit([[t.from_lat, t.from_lng], [t.to_lat, t.to_lng]]);
    $('#bk2').onclick = () => go('region');
    if (mine) $('#seeB').onclick = () => go('bookingDetail', mine.id);
    else $('#bk').onclick = async () => {
      $('#bk').disabled = true;
      try { const b = await DB.book({ trip_id: t.id, passenger_id: S.me.id, seats: +$('#nb').value, pickup_lat: t.from_lat, pickup_lng: t.from_lng, pickup_label: t.from_label, drop_lat: t.to_lat, drop_lng: t.to_lng, drop_label: t.to_label }); snap[b.id] = b.status; toast('Demande envoyée ! Le pro va confirmer.'); go('bookingDetail', b.id); }
      catch (e) { toast('Réservation impossible : ' + e.message); $('#bk').disabled = false; }
    };
  },

  // ===== PRO =====
  regionTrip() {
    if (!docsOk(S.me)) return VIEWS.verify(true);
    const rg = S.region || 'Thiès';
    sheet(`<h3>Yobalé Région</h3><div class="sub">Programmez un voyage vers une région : date et heure, itinéraire et adresse d'arrivée. Les passagers voient tous les départs programmés.</div>
      <div class="fld"><label for="rg">Région de destination</label><select id="rg">${REGIONS.map(([n]) => `<option ${n === rg ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      ${fieldHTML('from', 'Lieu de départ', 'Ma position, une gare routière…')}${fieldHTML('to', `Adresse de destination (${esc(rg)})`, 'Quartier, gare routière, adresse…')}<div id="routeBox"></div>`);
    $('#rg').onchange = () => { S.region = $('#rg').value; S.to = null; LS.del('to'); S.routes = null; S.form = null; const r0 = regionOf(S.region); VIEWS.regionTrip(); map.setView([r0[1], r0[2]], 11); };
    bindFields(); drawPlaces();
    if (S.from && S.to) { if (S.routes) renderRouteForm(); else calcRoute(); }
    else if (!S.from && !S.gpsAsked) { S.gpsAsked = 1; useGps('from', true); }
  },
  newTrip() {
    if (!docsOk(S.me)) return VIEWS.verify(true);
    sheet(`<h3>Publier un trajet</h3><div class="sub">Choisissez votre départ et votre destination : l'itinéraire est calculé avec OpenStreetMap. Les passagers à moins de ${R} m de votre parcours pourront réserver.</div>${fieldHTML('from', 'Départ', 'Ma position ou un lieu')}${fieldHTML('to', 'Destination', 'Où allez-vous ?')}<div id="routeBox"></div>`);
    bindFields(); drawPlaces();
    if (S.from && S.to) { if (S.routes) renderRouteForm(); else calcRoute(); }
    else if (!S.from && !S.gpsAsked) { S.gpsAsked = 1; useGps('from', true); }
  },
  async myTrips() {
    const ts = await DB.myTrips(S.me.id), bs = await DB.bookingsForTrips(ts.map(t => t.id));
    sheet(`<h3>Mes trajets</h3><div class="sub">Gérez les demandes, démarrez et terminez vos trajets.</div>
      ${ts.length ? ts.map(t => { const pend = bs.filter(b => b.trip_id === t.id && b.status === 'en_attente').length; return `<div class="item" data-t="${t.id}"><div class="pic">${t.seats - t.seats_left}/${t.seats}</div><div class="i"><b>${t.kind === 'region' ? `<span class="badge">${esc(t.region)}</span> ` : ''}${esc(t.to_label)} ${stTag(t.status)} ${pend ? `<span class="badge">${pend} demande${pend > 1 ? 's' : ''}</span>` : ''}</b><small>De ${esc(t.from_label)}</small><small>${when(t.depart_at)} · ${fcfa(t.price)} / place</small></div></div>`; }).join('') : '<p class="hint">Vous n\'avez pas encore publié de trajet.</p>'}
      <button id="nt" style="width:100%;margin-top:6px">Publier un nouveau trajet</button>`);
    $$('[data-t]').forEach(e => e.onclick = () => go('tripManage', e.dataset.t));
    $('#nt').onclick = () => go('newTrip');
  },
  async tripManage(id, quiet) {
    const t = await DB.trip(id); if (!t) return go('myTrips');
    const bs = (await DB.bookingsForTrips([id])).filter(b => b.status !== 'annulee'), pm = await profMap(bs.map(b => b.passenger_id));
    const rated = new Set((await DB.myRatings(S.me.id)).filter(r => r.trip_id === id).map(r => r.to_id));
    const pend = bs.filter(b => b.status === 'en_attente'), acc = bs.filter(b => b.status === 'acceptee').sort((x, y) => along(t.route, x.pickup_lat, x.pickup_lng) - along(t.route, y.pickup_lat, y.pickup_lng));
    const etas = {};
    if (t.status === 'en_cours' && t.cur_lat) {
      const qq = queueOrder(t, acc.filter(b => !b.boarded_at).map(b => ({ lat: b.pickup_lat, lng: b.pickup_lng, id: b.id })));
      for (let i = 0; i < qq.length; i++) { const e = await etaTo(t, qq.slice(0, i).map(x => [x.lat, x.lng]), [qq[i].lat, qq[i].lng]); etas[qq[i].id] = { rank: i + 1, min: e.min }; }
    }
    lay.clearLayers(); routeLine(t.route);
    acc.filter(b => b.pax_lat && !b.boarded_at).forEach(b => L.marker([b.pax_lat, b.pax_lng], { icon: paxIcon }).addTo(lay).bindTooltip(`${pm[b.passenger_id]?.name || 'Passager'} · ${fresh(b.pax_at)}`));
    if (t.status === 'en_cours' && t.cur_lat) L.marker([t.cur_lat, t.cur_lng], { icon: carIcon }).addTo(lay).bindTooltip('Vous');
    L.marker([t.from_lat, t.from_lng], { icon: mk('#0f7a4f', 'A') }).addTo(lay); L.marker([t.to_lat, t.to_lng], { icon: mk('#d93025', 'B') }).addTo(lay);
    [...acc, ...pend].forEach((b, k) => L.marker([b.pickup_lat, b.pickup_lng], { icon: mk(b.status === 'acceptee' ? '#1e40af' : '#b07d00', k + 1) }).addTo(lay).bindTooltip((pm[b.passenger_id]?.name || 'Passager') + ' monte ici'));
    const pas = (b, k, act) => { const p = pm[b.passenger_id]; return `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="pic">${k + 1}</div><div class="i"><b>${esc(p?.name || 'Passager')}${stars(p)}</b><small>${b.seats} place(s) · monte : ${esc(b.pickup_label)}</small><small>descend : ${esc(b.drop_label)}</small>${b.status === 'acceptee' ? `<small class="live">${b.boarded_at ? 'À bord' : [etas[b.id] ? `${etas[b.id].rank === 1 ? 'Prochain arrêt' : etas[b.id].rank + 'e arrêt'} · ~${etas[b.id].min} min` : '', b.pax_lat ? 'position en direct ' + fresh(b.pax_at) : (['publie', 'en_cours'].includes(t.status) ? 'position pas encore partagée' : '')].filter(Boolean).join(' · ')}</small>` : ''}</div>${act}</div>`; };
    const msg = `Yobalé : je vais de ${t.from_label} à ${t.to_label}, départ ${when(t.depart_at)}, ${t.seats_left} place(s) à ${fcfa(t.price)}. Réservez ici : ${appUrl()}`;
    sheet(`<h3>${esc(t.to_label)} ${stTag(t.status)}</h3><div class="sub">De ${esc(t.from_label)} · ${when(t.depart_at)}</div>
      <dl class="kv"><dt>Itinéraire</dt><dd>${km(t.distance_m)} · ${mins(t.duration_s)}</dd><dt>Places</dt><dd>${t.seats_left} libre(s) sur ${t.seats}</dd><dt>Prix</dt><dd>${fcfa(t.price)} / place</dd>${t.status === 'publie' ? `<dt>Reports</dt><dd>${t.delay_count || 0}/${MAXREP}${t.delay_count ? ` · prévu d'abord à ${hhmm(t.depart_initial)}` : ''}</dd>` : ''}</dl>
      ${pend.length ? '<h4>Demandes en attente</h4>' + pend.map((b, k) => pas(b, acc.length + k, `<div class="acts" style="width:100%"><button class="danger" data-no="${b.id}">Refuser</button><button data-ok="${b.id}" ${b.seats > t.seats_left ? 'disabled' : ''}>Accepter</button></div>`)).join('') : ''}
      <h4>Passagers confirmés (${acc.reduce((s, b) => s + b.seats, 0)})</h4>
      ${acc.length ? acc.map((b, k) => pas(b, k, ['publie', 'en_cours'].includes(t.status) ? `<div style="width:100%">${contact(pm[b.passenger_id], 'Bonjour, c\'est votre conducteur Yobalé.')}${t.status === 'en_cours' && !b.boarded_at ? `<button class="sec" data-board="${b.id}" style="width:100%;margin-top:8px">Passager à bord</button>` : ''}</div>` : t.status === 'termine' && !rated.has(b.passenger_id) ? `<button data-rate="${b.passenger_id}" style="width:100%;margin-top:8px">Noter</button>` : '')).join('') : '<p class="hint">Aucun passager confirmé pour l\'instant.</p>'}
      <div class="acts">
        ${t.status === 'publie' ? `<a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Partager sur WhatsApp</a><button id="go">Démarrer le trajet</button>${(t.delay_count || 0) < MAXREP && new Date(t.depart_at) - Date.now() < 15 * 60e3 ? `<button class="sec" id="later">Reporter de 5 min (${t.delay_count || 0}/${MAXREP})</button>` : ''}<button class="danger" id="cx">Annuler le trajet</button>` : ''}
        ${t.status === 'en_cours' ? '<button id="end">Terminer le trajet</button>' : ''}
      </div>
      ${t.status === 'en_cours' ? `<p class="hint" style="margin-top:8px">${watchId != null ? 'Votre position est partagée avec vos passagers confirmés. Gardez l\'application ouverte.' : 'Autorisez la localisation pour que vos passagers vous suivent.'}</p>` + sos : ''}
      <button class="ghost" id="bb" style="margin-top:8px">← Mes trajets</button>`);
    if (!quiet) fit([[t.from_lat, t.from_lng], [t.to_lat, t.to_lng], ...acc.filter(b => b.pax_lat).map(b => [b.pax_lat, b.pax_lng])]);
    $('#bb').onclick = () => go('myTrips');
    $$('[data-ok],[data-no]').forEach(b => b.onclick = async () => { b.disabled = true; const ok = !!b.dataset.ok; const r = await DB.respond(b.dataset.ok || b.dataset.no, ok); toast(r === 'acceptee' ? 'Passager confirmé.' : 'Demande refusée.'); go('tripManage', id, true); });
    $$('[data-rate]').forEach(b => b.onclick = () => rateModal(b.dataset.rate, id, pm[b.dataset.rate]?.name || 'le passager'));
    $$('[data-board]').forEach(b => b.onclick = async () => { b.disabled = true; await DB.markBoarded(b.dataset.board).catch(e => toast(e.message)); toast('Passager à bord.'); go('tripManage', id, true); });
    if ($('#go')) $('#go').onclick = async () => { if (!await ask(pend.length ? `Démarrer maintenant ? ${pend.length} demande(s) non traitée(s) seront refusées.` : 'Démarrer le trajet maintenant ?', 'Démarrer')) return; await startTrip(id); go('tripManage', id, true); };
    if ($('#later')) $('#later').onclick = async () => { $('#later').disabled = true; await postpone(id); go('tripManage', id, true); };
    if ($('#end')) $('#end').onclick = async () => { if (!await ask('Terminer ce trajet ?', 'Terminer')) return; await DB.saveTrip({ id, status: 'termine' }); stopLive(); toast('Trajet terminé. Pensez à noter vos passagers.'); go('tripManage', id, true); };
    if ($('#cx')) $('#cx').onclick = async () => { if (!await ask('Annuler ce trajet ? Vos passagers verront qu\'il est annulé.', 'Oui, annuler')) return; await DB.saveTrip({ id, status: 'annule' }); toast('Trajet annulé.'); go('myTrips'); };
  },

  async verify(gate) {
    const me = S.me, st = me.verif || 'aucun', urls = {};
    await Promise.all(DOCS.map(async ([k]) => { urls[k] = await DB.docUrl(me.id, k).catch(() => null); }));
    const all = DOCS.every(([k]) => urls[k]);
    const intro = st === 'refuse' ? `<p class="err" style="margin-bottom:8px">Pièces refusées${me.verif_note ? ' : ' + esc(me.verif_note) : ''}. Refaites les photos concernées puis renvoyez.</p>`
      : st === 'soumis' ? '<p class="hint" style="margin-bottom:8px">Vos pièces sont en cours de vérification. Vous pouvez déjà publier vos trajets.</p>'
      : st === 'valide' ? '<p class="hint" style="margin-bottom:8px">Vos pièces sont vérifiées : les passagers voient le badge « Vérifié ».</p>'
      : '<p class="hint" style="margin-bottom:8px">Pour la sécurité des passagers, ces 3 photos sont <b>obligatoires avant votre premier trajet</b>. Elles restent privées : seule l\'équipe Yobalé peut les voir.</p>';
    sheet(`<h3>${gate ? 'Avant votre premier trajet' : 'Mes pièces'} <span class="st ${st === 'valide' ? 'acceptee' : st === 'refuse' ? 'refusee' : 'en_attente'}">${VERIF[st]}</span></h3>${intro}
      ${DOCS.map(([k, l, h]) => `<div class="doc">${urls[k] ? `<img src="${esc(urls[k])}" alt="${l}">` : '<div class="ph">?</div>'}<div class="i"><b>${l}</b><small>${h}</small></div><button class="${urls[k] ? 'sec' : ''}" data-cap="${k}">${urls[k] ? 'Refaire' : 'Scanner'}</button></div>`).join('')}
      ${st !== 'valide' ? `<button id="sendDocs" style="width:100%;margin-top:6px" ${all && st !== 'soumis' ? '' : 'disabled'}>${st === 'soumis' ? 'Envoyé, vérification en cours' : 'Envoyer pour vérification'}</button>` : ''}`);
    $$('[data-cap]').forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = '…';
      try { const img = await capture(b.dataset.cap); await DB.uploadDoc(b.dataset.cap, img); if (S.me.verif === 'valide' || S.me.verif === 'soumis') { S.me = await DB.submitDocs(); } toast('Photo enregistrée.'); }
      catch (e) { if (!/annul|cancel/i.test(e.message || '')) toast('Photo non enregistrée : ' + (e.message || 'réessayez')); }
      VIEWS.verify(gate);
    });
    if ($('#sendDocs')) $('#sendDocs').onclick = async () => { $('#sendDocs').disabled = true; try { S.me = await DB.submitDocs(); toast('Pièces envoyées. Vous pouvez publier votre premier trajet.'); go('newTrip'); } catch (e) { toast('Envoi impossible : ' + codeErr(e)); $('#sendDocs').disabled = false; } };
  },
  async codes() {
    const rs = await DB.codeRequests(), pend = rs.filter(r => r.status === 'en_attente').length;
    const msg = c => `Yobalé : votre code de sécurité est ${c}. Ne le donnez à personne.`;
    const ago = d => { const m = Math.round((Date.now() - new Date(d)) / 60e3); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`; };
    sheet(`<h3>Codes à envoyer (${pend})</h3><div class="sub">Chaque demande a déjà son code. Envoyez-le par WhatsApp ou SMS : la personne le tape dans l'application.</div>
      ${rs.length ? rs.map(r => `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="i"><b>+221 ${esc(telFmt(r.tel))} <span class="st ${r.status === 'envoye' ? 'acceptee' : 'en_attente'}">${r.status === 'envoye' ? 'Envoyé' : 'À envoyer'}</span></b><small>Demandé ${ago(r.created_at)}</small></div><div class="otp">${esc(r.code)}</div>
        <div class="acts" style="width:100%"><a class="btn wa" data-sent="${r.id}" target="_blank" rel="noopener" href="https://wa.me/221${esc(r.tel)}?text=${encodeURIComponent(msg(r.code))}">WhatsApp</a><a class="btn sec" data-sent="${r.id}" href="sms:+221${esc(r.tel)}?body=${encodeURIComponent(msg(r.code))}">SMS</a><button class="sec" data-new="${r.id}">Nouveau code</button></div></div>`).join('') : '<p class="hint">Aucune demande en attente. Les nouvelles demandes apparaissent ici automatiquement.</p>'}`);
    $$('[data-sent]').forEach(a => a.addEventListener('click', () => { DB.markSent(a.dataset.sent).then(() => setTimeout(() => go('codes', null, true), 1500)).catch(() => { }); }));
    $$('[data-new]').forEach(b => b.onclick = async () => { await DB.renewCode(b.dataset.new); toast('Nouveau code généré.'); go('codes', null, true); });
  },
  async admin() {
    const ps = await DB.pendingVerifs();
    sheet(`<h3>Pièces à vérifier (${ps.length})</h3><div class="sub">Comparez la photo, le permis et la carte grise avec le nom et l'immatriculation du pro.</div>
      ${ps.length ? ps.map(p => `<div class="item" style="cursor:default;flex-wrap:wrap">${pic(p)}<div class="i"><b>${esc(p.name)}</b><small>+221 ${esc(telFmt(p.tel))} · ${esc(p.vehicle || '')} · ${esc(p.plate || '')}</small></div><div class="thumbs" data-p="${p.id}">${DOCS.map(([k, l]) => `<button class="th" data-k="${k}" aria-label="${l}"><span>${l}</span></button>`).join('')}</div><div class="acts" style="width:100%"><button class="danger" data-no="${p.id}">Refuser</button><button data-ok="${p.id}">Valider</button></div></div>`).join('') : '<p class="hint">Aucune pièce en attente.</p>'}`);
    $$('.thumbs').forEach(async t => { for (const b of t.querySelectorAll('.th')) { const u = await DB.docUrl(t.dataset.p, b.dataset.k).catch(() => null); if (u) { const im = new Image(); im.src = u; im.alt = ''; b.prepend(im); b.onclick = () => modal(`<img src="${esc(u)}" alt="" style="width:100%;border-radius:12px"><button class="sec" id="cz" style="width:100%;margin-top:10px">Fermer</button>`) || ($('#cz').onclick = closeModal); } } });
    $$('[data-ok]').forEach(b => b.onclick = async () => { await DB.setVerif(b.dataset.ok, 'valide'); toast('Pro validé.'); go('admin', null, true); });
    $$('[data-no]').forEach(b => b.onclick = () => {
      modal(`<h3>Motif du refus</h3><input id="why" maxlength="150" placeholder="Ex : permis illisible" style="margin:12px 0"><div class="acts"><button class="sec" id="wx">Retour</button><button class="danger" id="wok">Refuser</button></div>`);
      $('#wx').onclick = closeModal; $('#wok').onclick = async () => { await DB.setVerif(b.dataset.no, 'refuse', $('#why').value.trim()); closeModal(); toast('Pro refusé.'); go('admin', null, true); };
    });
  },

  // ===== COMMUN =====
  async profile() {
    const me = S.me, r = (await profMap([me.id]))[me.id], pro = me.role === 'pro';
    sheet(`<h3>Mon profil</h3><div class="sub">${pro ? 'Compte Pro (conducteur)' : 'Compte passager'} · +221 ${esc(telFmt(me.tel))}${stars(r)}</div>
      <div class="fld"><label for="pn">Prénom et nom</label><input id="pn" maxlength="60" value="${esc(me.name || '')}"></div>
      ${pro ? `<div class="fld"><label for="pv">Véhicule</label><select id="pv">${CARS.map(c => `<option ${c === me.vehicle ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div class="row"><div class="fld"><label for="pp">Immatriculation</label><input id="pp" maxlength="15" value="${esc(me.plate || '')}"></div><div class="fld"><label for="ps">Places</label><input id="ps" type="number" min="1" max="20" value="${me.seats || 3}"></div></div>` : ''}
      <button id="sv" style="width:100%">Enregistrer</button>
      ${isAdmin(me) ? '<h4>Administrateur</h4><div class="item" id="admKey"><div class="pic">#</div><div class="i"><b>Clé de secours</b><small>Pour vous reconnecter seul (nouveau téléphone, réinstallation) : tapez-la à la place du code.</small></div></div>' : ''}
      ${pro ? `<h4>Sécurité</h4><div class="item" id="myDocs">${pic({ name: '✓' })}<div class="i"><b>Mes pièces <span class="st ${me.verif === 'valide' ? 'acceptee' : me.verif === 'refuse' ? 'refusee' : 'en_attente'}">${VERIF[me.verif || 'aucun']}</span></b><small>Permis, carte grise, photo d'identité</small></div></div>` : ''}
      <h4>Partager Yobalé</h4><div class="acts"><a class="btn wa" href="https://wa.me/?text=${encodeURIComponent('Essaie Yobalé, le covoiturage au Sénégal : ' + appUrl())}" target="_blank" rel="noopener">WhatsApp</a><a class="btn sec" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(appUrl())}" target="_blank" rel="noopener">Facebook</a>${installEvt ? '<button id="inst">Installer l\'application</button>' : ''}</div>
      ${sos}
      <h4>Données</h4><p class="hint">${DB.online ? 'En ligne : vos trajets sont partagés avec tous les utilisateurs.' : 'Mode démo : les données restent sur ce téléphone. Les conducteurs « exemple » sont fictifs.'}</p>
      <button class="ghost" id="lo" style="width:100%;margin-top:12px">Se déconnecter</button><p class="hint" style="text-align:center">Inutile en temps normal : vous restez connecté sur ce téléphone.</p>
      <p class="hint" style="text-align:center;margin-top:14px"><a href="https://yobale.k3dsn.com/confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a></p>
      <button class="ghost" id="delAcc" style="width:100%;color:var(--r);margin-top:4px">Supprimer mon compte</button>`);
    if ($('#myDocs')) $('#myDocs').onclick = () => go('verify');
    if ($('#admKey')) $('#admKey').onclick = async () => {
      if (!await ask('Créer une nouvelle clé de secours ? L\'ancienne ne fonctionnera plus.', 'Créer')) return;
      try { const k = await DB.adminRecovery(); modal(`<h3>Votre clé de secours</h3><p class="otp" style="margin:14px 0;font-size:34px;letter-spacing:6px">${esc(k.replace(/(\d{4})(\d{4})/, '$1 $2'))}</p><p class="hint" style="margin-bottom:12px">Notez-la sur papier et gardez-la secrète. Pour vous reconnecter : entrez votre numéro, touchez « Recevoir le code », puis tapez ces 8 chiffres. Elle ne sera plus affichée.</p><button id="kOk" style="width:100%">C'est noté</button>`); $('#kOk').onclick = closeModal; }
      catch (e) { toast('Impossible : ' + (e.message || 'réessayez')); }
    };
    $('#delAcc').onclick = async () => {
      if (!await ask('Supprimer définitivement votre compte ? Votre profil, vos trajets, vos réservations, vos notes et vos photos de pièces seront effacés. Cette action est irréversible.', 'Supprimer')) return;
      try { await DB.deleteAccount(); stopLive(); stopPaxLive(); clearInterval(pollT); S.me = null; snap = {}; $('#home').classList.remove('on'); $('#auth').classList.add('on'); step(1); toast('Votre compte a été supprimé.'); }
      catch (e) { toast('Suppression impossible : ' + (e.message || 'réessayez')); }
    };
    $('#sv').onclick = async () => {
      const name = $('#pn').value.trim(); if (!name) return toast('Indiquez votre nom.');
      const p = { tel: me.tel, role: me.role, name, vehicle: pro ? $('#pv').value : null, plate: pro ? $('#pp').value.trim().toUpperCase() : null, seats: pro ? Math.max(1, Math.min(20, +$('#ps').value || 3)) : null };
      try { S.me = await DB.saveProfile({ ...me, ...p }); toast('Profil enregistré.'); } catch (e) { toast('Erreur : ' + e.message); }
    };
    if ($('#inst')) $('#inst').onclick = async () => { installEvt.prompt(); installEvt = null; };
    $('#lo').onclick = async () => { if (!await ask('Se déconnecter ? Pour revenir, il faudra un nouveau code de sécurité' + (isAdmin(S.me) ? ' ou votre clé de secours' : '') + '.', 'Se déconnecter')) return; await DB.logout(); stopLive(); stopPaxLive(); clearInterval(pollT); S.me = null; snap = {}; $('#home').classList.remove('on'); $('#auth').classList.add('on'); step(1); };
  }
};

// ---------- calcul et publication de l'itinéraire (pro) ----------
async function calcRoute() {
  const box = $('#routeBox'); if (!box || !S.from || !S.to) return;
  box.innerHTML = '<p class="hint">Calcul de l\'itinéraire OpenStreetMap…</p>';
  try { S.routes = await getRoutes(S.from, S.to); S.ri = 0; }
  catch (e) { box.innerHTML = '<p class="err">Impossible de calculer l\'itinéraire. Vérifiez votre connexion.</p><button class="sec" id="rr">Réessayer</button>'; $('#rr').onclick = calcRoute; return; }
  renderRouteForm(true);
}
function defaultDepart(tomorrow) { const d = new Date(Date.now() + 30 * 60e3); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); if (tomorrow) { d.setTime(Date.now() + 864e5); d.setHours(7, 0, 0, 0); } return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; }
function readForm() { return { dep: $('#dep')?.value, seats: $('#seats')?.value, price: $('#price')?.value, note: $('#note')?.value }; }
function renderRouteForm(refit) {
  const box = $('#routeBox'); if (!box || !S.routes) return;
  lay.clearLayers();
  S.routes.forEach((r, i) => { if (i !== S.ri) routeLine(r.coords, { color: '#7d8a84', weight: 4, opacity: .55 }).on('click', () => { S.form = readForm(); S.ri = i; renderRouteForm(); }); });
  const r = S.routes[S.ri]; routeLine(r.coords, { weight: 6 });
  const f = S.form || {}, maxS = S.me.seats || 4;
  box.innerHTML = `<h4>Choisissez votre parcours</h4><div class="alts">${S.routes.map((x, i) => `<button class="alt ${i === S.ri ? 'on' : ''}" data-ri="${i}">${i ? 'Variante ' + i : 'Le plus rapide'}<br>${km(x.distance)} · ${mins(x.duration)}</button>`).join('')}</div>
    <div class="fld"><label for="dep">${S.view === 'regionTrip' ? 'Date et heure de départ' : 'Heure de départ'}</label><input type="datetime-local" id="dep" value="${esc(f.dep || (S.view === 'regionTrip' ? defaultDepart(true) : defaultDepart()))}"></div>
    <div class="row"><div class="fld"><label for="seats">Places offertes</label><select id="seats">${Array.from({ length: Math.max(maxS, 1) }, (_, k) => `<option ${String(k + 1) === String(f.seats || maxS) ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></div>
    <div class="fld"><label for="price">Prix par place (FCFA)</label><input id="price" type="number" inputmode="numeric" step="50" min="0" value="${esc(f.price ?? suggest(r.distance))}"></div></div>
    <div class="fld"><label for="note">Note pour les passagers (facultatif)</label><input id="note" maxlength="120" placeholder="Climatisé, bagages acceptés…" value="${esc(f.note || '')}"></div>
    <p class="hint">À l'heure du départ, l'application vous demandera de démarrer ou de reporter de 5 min (3 fois au maximum).</p>
    <p class="hint">Prix indicatif : ${fcfa(suggest(r.distance))} pour ${km(r.distance)}. Vous restez libre de le modifier.</p>
    <button id="pub" style="width:100%;margin-top:6px">${S.view === 'regionTrip' ? `Programmer le voyage vers ${esc(S.region || 'Thiès')}` : 'Publier le trajet'}</button>`;
  $$('[data-ri]').forEach(b => b.onclick = () => { S.form = readForm(); S.ri = +b.dataset.ri; renderRouteForm(); });
  $('#pub').onclick = publish;
  if (refit) fit(r.coords.filter((_, i) => i % 10 === 0).concat([r.coords[r.coords.length - 1]]));
}
async function publish() {
  const f = readForm(), r = S.routes[S.ri], dep = new Date(f.dep), price = Math.round(+f.price);
  if (isNaN(dep) || dep < Date.now() - 5 * 60e3) return toast('Choisissez une heure de départ à venir.');
  if (!(price >= 0)) return toast('Indiquez un prix valide.');
  $('#pub').disabled = true;
  try {
    await DB.saveTrip({ driver_id: S.me.id, from_label: S.from.label, to_label: S.to.label, from_lat: S.from.lat, from_lng: S.from.lng, to_lat: S.to.lat, to_lng: S.to.lng, route: r.coords, distance_m: Math.round(r.distance), duration_s: Math.round(r.duration), depart_at: dep.toISOString(), seats: +f.seats, seats_left: +f.seats, price, note: f.note?.trim() || null, status: 'publie', kind: S.view === 'regionTrip' ? 'region' : 'ville', region: S.view === 'regionTrip' ? (S.region || 'Thiès') : null });
    S.routes = null; S.form = null; toast(`Trajet publié ! Visible des passagers à moins de ${R} m de votre parcours.`); go('myTrips');
  } catch (e) { toast('Publication impossible : ' + e.message); $('#pub').disabled = false; }
}

// ---------- position en direct du pro ----------
async function startTrip(id) {
  for (const b of (await DB.bookingsForTrips([id])).filter(b => b.status === 'en_attente')) await DB.respond(b.id, false);
  await DB.saveTrip({ id, status: 'en_cours' }); startLive(id); toast('Bon trajet ! Votre position est partagée.');
}
async function postpone(id) {
  try { const n = await DB.postponeTrip(id); toast(`Départ reporté de 5 min (${n}/${MAXREP}). Vos passagers sont prévenus.`); return true; }
  catch (e) { toast(e.message || 'Report impossible'); return false; }
}
// À l'heure du départ : démarrer ou reporter de 5 min (3 fois au maximum)
function departModal(t) {
  const left = MAXREP - (t.delay_count || 0);
  modal(`<h3>C'est l'heure du départ</h3><p class="sub" style="margin:4px 0 10px">${esc(t.from_label)} → ${esc(t.to_label)} · prévu à ${hhmm(t.depart_at)}</p>
    <p class="hint" style="margin-bottom:10px">${left > 0 ? `Vous pouvez reporter de 5 minutes : encore ${left} report${left > 1 ? 's' : ''} possible${left > 1 ? 's' : ''} sur ${MAXREP}. Vos passagers voient chaque report.` : `Vous avez utilisé vos ${MAXREP} reports : démarrez maintenant ou annulez le trajet.`}</p>
    <div class="acts"><button id="dGo">Démarrer maintenant</button>${left > 0 ? '<button class="sec" id="dLater">Reporter de 5 min</button>' : '<button class="danger" id="dCx">Annuler le trajet</button>'}</div>`);
  $('#dGo').onclick = async () => { closeModal(); await startTrip(t.id); go('tripManage', t.id); };
  if ($('#dLater')) $('#dLater').onclick = async () => { if (await postpone(t.id)) { closeModal(); if (['tripManage', 'myTrips'].includes(S.view)) go(S.view, S.arg, true); } };
  if ($('#dCx')) $('#dCx').onclick = async () => { closeModal(); if (await ask('Annuler ce trajet ? Vos passagers verront qu\'il est annulé.', 'Oui, annuler')) { await DB.saveTrip({ id: t.id, status: 'annule' }); toast('Trajet annulé.'); go('myTrips'); } };
}
function startLive(tid) {
  stopLive();
  watchId = geo.watch(p => {
    if (Date.now() - lastSent < 15e3) return; lastSent = Date.now();
    DB.saveTrip({ id: tid, cur_lat: +p.coords.latitude.toFixed(5), cur_lng: +p.coords.longitude.toFixed(5), cur_at: new Date().toISOString() }).catch(() => { });
  }, () => toast('Localisation refusée : vos passagers ne pourront pas vous suivre.'), { enableHighAccuracy: true, maximumAge: 10e3 });
}
let paxWatch = null, paxBid = null, paxSent = 0;
function startPaxLive(bid) {
  if (paxBid === bid && paxWatch != null) return; stopPaxLive(); paxBid = bid;
  paxWatch = geo.watch(p => { if (Date.now() - paxSent < 20e3) return; paxSent = Date.now(); DB.sharePax(bid, +p.coords.latitude.toFixed(5), +p.coords.longitude.toFixed(5)).catch(() => { }); }, () => { }, { enableHighAccuracy: true, maximumAge: 15e3 });
}
function stopPaxLive() { geo.clear(paxWatch); paxWatch = null; paxBid = null; }
function stopLive() { geo.clear(watchId); watchId = null; }

// ---------- notifications (vérification toutes les 15 s) ----------
async function poll() {
  if (!S.me || document.hidden) return;
  try {
    if (S.me.role === 'pro' || isAdmin(S.me)) {
      const fresh = await DB.session();
      if (fresh && !fresh.__new && fresh.verif !== S.me.verif) { S.me = fresh; toast(fresh.verif === 'valide' ? 'Vos pièces sont validées : badge « Vérifié » activé !' : fresh.verif === 'refuse' ? 'Pièces refusées : ouvrez Profil > Mes pièces.' : 'Statut des pièces mis à jour.'); if (S.view === 'newTrip' || S.view === 'verify') go(S.view); }
    }
    if (isAdmin(S.me)) {
      const n = (await DB.codeRequests()).filter(r => r.status === 'en_attente').length;
      if (snap.codes != null && n > snap.codes) { toast('Nouvelle demande de code !'); try { navigator.vibrate?.(300); } catch (e) { } }
      snap.codes = n; badge('codes', n);
    }
    if (S.me.role === 'pro') {
      const ts = (await DB.myTrips(S.me.id)).filter(t => ['publie', 'en_cours'].includes(t.status));
      const pend = (await DB.bookingsForTrips(ts.map(t => t.id))).filter(b => b.status === 'en_attente').length;
      const due = ts.find(t => t.status === 'publie' && new Date(t.depart_at) <= Date.now() && snap['dp' + t.id] !== t.depart_at);
      if (due && !$('#modal.on')) { snap['dp' + due.id] = due.depart_at; try { navigator.vibrate?.([300, 150, 300]); } catch (e) { } departModal(due); }
      if (snap.pend != null && pend > snap.pend) toast('Nouvelle demande de réservation !');
      snap.pend = pend; badge('myTrips', pend);
    } else {
      const bs = await DB.myBookings(S.me.id); let n = 0;
      const act = bs.filter(b => b.status === 'acceptee' && !b.boarded_at);
      if (act.length) {
        const ts = await DB.tripsByIds(act.map(b => b.trip_id));
        for (const t of ts) { const d = 'd' + t.id; if (snap[d] && snap[d] !== t.depart_at && t.delay_count) toast(`Votre chauffeur a reporté le départ de 5 min (${t.delay_count}/${MAXREP}) : départ à ${hhmm(t.depart_at)}.`); snap[d] = t.depart_at; }
        for (const t of ts) { const k = 't' + t.id; if (snap[k] && snap[k] !== t.status && t.status === 'en_cours') toast('Votre chauffeur a démarré le trajet : suivez son arrivée.'); snap[k] = t.status; }
        const live = act.find(b => { const t = ts.find(x => x.id === b.trip_id); return t && (t.status === 'en_cours' || (t.status === 'publie' && new Date(t.depart_at) - Date.now() < 45 * 60e3)); });
        live ? startPaxLive(live.id) : stopPaxLive();
      } else stopPaxLive();
      for (const b of bs) { const o = snap[b.id]; if (o && o !== b.status) { n++; toast(b.status === 'acceptee' ? 'Votre réservation est confirmée !' : b.status === 'refusee' ? 'Votre demande a été refusée. Essayez un autre pro.' : 'Réservation mise à jour.'); } snap[b.id] = b.status; }
      badge('bookings', bs.filter(b => b.status === 'acceptee' && b.created_at > new Date(Date.now() - 864e5).toISOString()).length);
    }
    if (['myTrips', 'tripManage', 'bookings', 'bookingDetail', 'admin', 'codes'].includes(S.view) && !$('#modal.on') && !document.activeElement?.matches('input,select')) go(S.view, S.arg, true);
  } catch (e) { }
}

// ---------- démarrage ----------
async function start(me) {
  S.me = me;
  $('#auth').classList.remove('on'); $('#home').classList.add('on');
  $('#modeChip').textContent = DB.online ? '' : 'démo';
  const tabs = [...TABS[me.role]]; if (isAdmin(me)) tabs.splice(tabs.length - 1, 0, ...ADMIN_TABS);
  $('#nav').innerHTML = tabs.map(([v, i, l]) => `<button data-v="${v}"><i>${i}</i>${l}<span class="nb" hidden></span></button>`).join('');
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.v));
  if (!map) initMap(); setTimeout(() => map.invalidateSize(), 50);
  if (me.role === 'pro') { const cur = (await DB.myTrips(me.id)).find(t => t.status === 'en_cours'); if (cur) startLive(cur.id); }
  go(me.role === 'pro' ? 'newTrip' : 'search');
  LS.set('me', me);
  clearInterval(pollT); pollT = setInterval(poll, 15e3); poll();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

(async () => {
  await initDB();
  // iPhone dans Safari : expliquer comment installer Yobalé sur l'écran d'accueil
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS && !NATIVE && !navigator.standalone) {
    const d = document.createElement('div'); d.className = 'card ios-tip';
    d.innerHTML = '<b>Installer Yobalé sur votre iPhone</b><span>Dans Safari, touchez <b>Partager</b> (carré avec une flèche), puis <b>Sur l\'écran d\'accueil</b>. Yobalé s\'ouvrira ensuite comme une application.</span>';
    $('#auth').append(d);
  }
  $('#modeHint').textContent = DB.online ? '' : 'Mode démo : aucune vraie donnée partagée, des conducteurs fictifs servent d\'exemple.';
  try { const me = await DB.session(); if (me && me.__new) { authTel = me.tel; step(3); } else if (me) start(me); } catch (e) { }
})();
})();
