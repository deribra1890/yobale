# Yobalé : application Android et iPhone

Ce dossier contient une vraie application mobile, construite avec Capacitor (gratuit) :
- `www/` : le code de l'application (cartes, trajets, réservations…)
- `android/` : le projet Android
- `ios/` : le projet iPhone
- `.github/workflows/android.yml` : fabrique l'application Android automatiquement sur GitHub
- `www/supabase.sql` : la base de données en ligne
- `www/config.js` : vos réglages (clés Supabase, lien de partage)

## Combien ça coûte
| | Coût |
|---|---|
| Fabriquer l'APK Android (GitHub) | gratuit |
| Partager l'APK (WhatsApp, Facebook, lien) | gratuit |
| Base de données Supabase | gratuit au début |
| Publier sur Google Play | 25 $, une seule fois |
| Publier sur l'App Store (iPhone) | 99 $ par an, et un Mac (ou un service de compilation en ligne) |

Sur iPhone, il n'existe pas de moyen gratuit d'installer une application hors App Store pour le public.

## Étape 1 : la base de données partagée (Supabase, gratuit)
Sans cette étape, l'application reste en **mode démo** : chaque téléphone garde ses données, le code s'affiche à l'écran et des conducteurs fictifs servent d'exemple. En démo, le numéro 77 000 00 00 a l'onglet admin « Vérifications ».
1. Créez un compte sur supabase.com, puis « New project ».
2. Ouvrez Authentication > Sign In / Providers et activez **Anonymous sign-ins**.
3. Ouvrez SQL Editor, collez le contenu de `www/supabase.sql`, puis cliquez sur Run.
4. Ouvrez Project Settings > API, puis copiez **Project URL** et la clé **anon public** dans `www/config.js`.
5. Dans `SHARE_URL`, mettez le lien de votre page Facebook (il est utilisé dans les messages de partage).

## Étape 1 bis : codes de sécurité par SMS ou WhatsApp
L'inscription se fait une seule fois : numéro, code reçu, puis profil. Ensuite, l'utilisateur entre directement dans l'application, sans identifiant.
L'envoi de codes est toujours payant (environ 0,05 $ par code avec Twilio Verify, plus le prix du SMS ou du message WhatsApp).
1. Créez un compte sur twilio.com, puis un service **Verify**. Notez Account SID, Auth Token et Verify Service SID.
2. Dans Supabase, ouvrez Authentication > Sign In / Providers > **Phone**. Activez-le, choisissez **Twilio Verify** et collez les 3 valeurs.
3. Dans `www/config.js`, laissez `OTP_CHANNEL: 'sms'` ou mettez `'whatsapp'` (souvent moins cher au Sénégal, si vos utilisateurs ont WhatsApp).
4. Pour tester sans payer : dans le même écran Phone, ajoutez des « Test phone numbers » avec un code fixe.

## Étape 1 ter : vérification des pros
- Avant son premier trajet, le pro doit photographier son **permis**, sa **carte grise** et une **photo d'identité**. Sans ces 3 photos, il ne peut pas publier de trajet (contrôlé aussi par le serveur).
- Les photos sont stockées dans un dossier privé : seuls le pro et les admins peuvent les voir.
- Pour devenir admin, exécutez une fois dans SQL Editor : `update public.profiles set is_admin = true where tel = '77XXXXXXX';` (votre numéro). L'onglet **Vérifications** apparaît alors dans votre application : vous validez ou refusez chaque pro, qui reçoit le badge « Vérifié ».
- Par défaut, un pro peut rouler dès l'envoi de ses pièces. Pour exiger votre validation avant tout trajet : `REQUIRE_VALIDATION: true` dans `config.js`, et dans `supabase.sql` remplacez `('soumis','valide')` par `('valide')`.
- Ces documents sont des données personnelles : renseignez-vous auprès de la CDP (Commission de protection des données personnelles du Sénégal) sur la déclaration à faire.

## Étape 2 : fabriquer l'application Android (gratuit, depuis le téléphone)
1. Créez un compte sur github.com, puis un dépôt `yobale` (« Public » pour avoir les minutes de compilation gratuites).
2. Envoyez **tout le contenu** du dossier, y compris le dossier caché `.github`. Depuis un téléphone, le plus simple est l'application GitHub ou github.dev. Depuis un ordinateur : glisser-déposer dans « Add file > Upload files ».
   Si le dossier `.github` n'est pas envoyé : faites « Add file > Create new file », nommez le fichier `.github/workflows/android.yml` et collez-y son contenu. GitHub n'accepte que 100 fichiers par envoi : envoyez `android/`, `ios/` et le reste en plusieurs fois si besoin.
3. Ouvrez l'onglet **Actions**. La fabrication démarre seule et dure environ 5 à 10 minutes.
4. Quand la coche est verte, ouvrez l'exécution, puis **Artifacts > Yobale-android**. Vous obtenez `app-debug.apk`.
5. Envoyez ce fichier sur un téléphone Android et ouvrez-le pour l'installer (autorisez « sources inconnues » quand le téléphone le demande).

Cet APK sert à tester et à faire essayer l'application à vos premiers pros et passagers. Chaque nouvelle fabrication peut demander de désinstaller l'ancienne version.

## Étape 3 : Google Play (25 $)
1. Créez un compte sur play.google.com/console.
2. Il faut une **clé de signature** (fichier `.jks`) que vous garderez toute la vie de l'application. Créez-la avec Android Studio (Build > Generate Signed Bundle) ou avec la commande `keytool`.
3. Dans GitHub, ouvrez Settings > Secrets and variables > Actions, puis ajoutez `KEYSTORE_BASE64` (le fichier `.jks` encodé en base64), `KEYSTORE_PASSWORD`, `KEY_ALIAS` et `KEY_PASSWORD`.
4. La prochaine fabrication produit aussi `app-release.aab`, à envoyer dans la Play Console.
5. Avant chaque mise à jour, augmentez `versionCode` dans `android/app/build.gradle`.

## Étape 4 : iPhone (99 $ par an)
1. Inscrivez-vous à l'Apple Developer Program (developer.apple.com).
2. Sur un Mac avec Xcode : `npm install`, puis `npx cap sync ios`, puis `npx cap open ios`. Choisissez votre équipe dans Signing, puis Product > Archive pour envoyer l'application sur App Store Connect.
3. Sans Mac, un service de compilation en ligne (par exemple Codemagic) peut le faire avec votre compte Apple.

## Facebook / Meta Business
Une application mobile ne s'héberge pas sur Facebook, mais votre Page sert à la faire connaître :
- Créez la Page « Yobalé », puis ajoutez un bouton d'action vers le lien de téléchargement (Play Store, App Store, ou l'APK au début).
- Dans Meta Business Suite, programmez vos publications et reliez WhatsApp Business.

## Modifier l'application plus tard
Modifiez les fichiers dans `www/`, puis envoyez-les sur GitHub : l'APK se refabrique tout seul.
