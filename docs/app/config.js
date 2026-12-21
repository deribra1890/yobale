// Configuration de Yobalé
// Laissez SUPABASE_URL et SUPABASE_ANON_KEY vides pour le MODE DÉMO :
// les données restent alors sur le téléphone (utile pour tester seul).
// Remplissez-les (voir LISEZMOI.md, étape 2) pour que pros et passagers
// partagent les mêmes trajets en ligne.
window.YOBALE_CONFIG = {
  SUPABASE_URL: 'https://xknyamqrglavyrdmnrqu.supabase.co',        // ex : 'https://abcdefgh.supabase.co'
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhrbnlhbXFyZ2xhdnlyZG1ucnF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2NzUwMjAsImV4cCI6MjExMzI1MTAyMH0.k93s0WcCdl5Ni8QYE41yl5TjZ_qyvQKwz1l8wJY6mmo',   // clé "anon public" (Settings > API)
  SHARE_URL: 'https://yobale.k3dsn.com',           // lien partagé (page Facebook, Play Store…), ex : 'https://facebook.com/yobale'
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/liberty', // style de carte (aussi : .../styles/bright ou .../styles/positron)
  OTP_CHANNEL: 'manuel',   // 'manuel' : l'admin envoie le code (onglet Codes) ; 'sms' ou 'whatsapp' quand un fournisseur de SMS est branché
  REQUIRE_VALIDATION: false, // true = le pro attend la validation de ses pièces avant de publier
  ADMIN_TELS: ['770000000'], // mode démo seulement : numéro qui voit l'onglet « Vérifications »
  RADIUS: 100,             // rayon de prise en charge, en mètres
  OSRM: 'https://router.project-osrm.org',          // calcul d'itinéraire (OpenStreetMap)
  NOMINATIM: 'https://nominatim.openstreetmap.org'  // recherche d'adresses (OpenStreetMap)
};
