// Configuration de Yobalé
// Laissez SUPABASE_URL et SUPABASE_ANON_KEY vides pour le MODE DÉMO :
// les données restent alors sur le téléphone (utile pour tester seul).
// Remplissez-les (voir LISEZMOI.md, étape 2) pour que pros et passagers
// partagent les mêmes trajets en ligne.
window.YOBALE_CONFIG = {
  SUPABASE_URL: '',        // ex : 'https://abcdefgh.supabase.co'
  SUPABASE_ANON_KEY: '',   // clé "anon public" (Settings > API)
  SHARE_URL: '',           // lien partagé (page Facebook, Play Store…), ex : 'https://facebook.com/yobale'
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty', // style de carte (aussi : .../styles/bright ou .../styles/positron)
  RADIUS: 100,             // rayon de prise en charge, en mètres
  OSRM: 'https://router.project-osrm.org',          // calcul d'itinéraire (OpenStreetMap)
  NOMINATIM: 'https://nominatim.openstreetmap.org'  // recherche d'adresses (OpenStreetMap)
};
