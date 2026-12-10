/**
 * @file src/userManualHtml.ts
 * @description Générateur autonome 100 % hors-ligne du Mode d'emploi complet au format HTML
 * (1 seul fichier autonome avec CSS, barre de recherche instantanée, sommaire cliquable,
 * index alphabétique interactif, thème clair/sombre et feuille @media print A4).
 */

import { APP_NAME, APP_VERSION } from './domain/datesAndIdentity.ts';

export const USER_MANUAL_HTML_ROUTE = './docs/mode-d-emploi.html';
export const USER_MANUAL_HTML_FILENAME = 'mode-d-emploi.html';
export const USER_MANUAL_DOWNLOAD_FILENAME = `Mode_d_emploi_Mes_Agendas_Autonomes_v${APP_VERSION}.html`;

export interface ManualTocEntry {
  id: string;
  num: string;
  title: string;
  level: 1 | 2;
}

export interface ManualIndexEntry {
  keyword: string;
  sectionIds: string[];
  sectionLabels: string[];
}

export interface UserManualHtmlBuildResult {
  html: string;
  filename: string;
  downloadFilename: string;
  toc: ManualTocEntry[];
  index: ManualIndexEntry[];
}

interface SectionBlock {
  kind: 'paragraph' | 'bullets' | 'callout' | 'table' | 'subhead';
  title?: string;
  text?: string;
  items?: string[];
  calloutTone?: 'info' | 'tip' | 'warn';
  headers?: string[];
  rows?: string[][];
  keywords?: string[];
}

interface ManualSectionDef {
  id: string;
  num: string;
  title: string;
  level: 1 | 2;
  startOnNewPage?: boolean;
  keywords: string[];
  blocks: SectionBlock[];
}

const MANUAL_SECTIONS: ManualSectionDef[] = [
  // =========================================================================
  // CHAPITRE 2 — RÉSUMÉ SUCCINCT DE L'APPLICATION ET DE SES FONCTIONNALITÉS
  // =========================================================================
  {
    id: 'sec-2',
    num: '2',
    title: "Résumé succinct de l'application et de ses fonctionnalités",
    level: 1,
    startOnNewPage: true,
    keywords: [
      'Autonomie (Zéro dépendance)',
      'Présentation générale',
      'Éléments et sous-éléments',
      'Multi-agendas',
    ],
    blocks: [
      {
        kind: 'paragraph',
        text: `${APP_NAME} (version ${APP_VERSION}) est une application complète d'organisation personnelle et professionnelle conçue pour fonctionner en totale autonomie, aussi bien en ligne qu'hors-ligne, sans dépendre d'aucun service propriétaire imposé ni d'aucune base de données externe complexe. L'application repose sur la notion universelle d'« élément » et de « sous-élément », ce qui permet de piloter dans un même outil des projets complexes, des listes d'achats, des rendez-vous, des suivis clients, des inventaires ou des démarches administratives.`,
        keywords: ['Présentation générale', 'Éléments et sous-éléments', 'Autonomie (Zéro dépendance)'],
      },
      {
        kind: 'callout',
        calloutTone: 'info',
        title: 'Philosophie « Zéro dépendance externe & Liberté des données »',
        text: `L'application fonctionne en totale autonomie sous forme d'Application Web Progressive (PWA) installable hors-ligne grâce à son Service Worker intégré (sw.js), sans aucun CDN tiers. Vos données vous appartiennent à 100 % sous forme de fichiers JSON et d'archives ZIP standards, et toute sa documentation comme ses exports imprimables sont générés en HTML autonome 100 % hors-ligne.`,
        keywords: ['PWA installable hors-ligne', 'Autonomie (Zéro dépendance)', 'JSON (Fichiers de données)'],
      },
      {
        kind: 'subhead',
        title: 'Synthèse des fonctionnalités majeures',
      },
      {
        kind: 'bullets',
        items: [
          "Multi-agendas indépendants : créez autant d'agendas distincts que souhaité (ex. Travail, Privé, Achats, Chantier A), chacun disposant de ses propres éléments, acteurs, catégories, couleurs et paramètres.",
          "Arborescence récursive illimitée : organisez vos éléments en sous-éléments sur autant de niveaux que nécessaire, avec réorganisation et imbrication directe par glisser-déposer et protection automatique contre la clôture prématurée d'un parent ayant encore des sous-éléments actifs.",
          "5 vues complémentaires synchronisées : Carnet de Route (liste hiérarchique), Vue de la Journée, Calendrier Hebdomadaire, Calendrier Mensuel et Calendrier Annuel.",
          "Moteur hiérarchique de périodicité et jours ouvrés : configurez des éléments ponctuels ou récurrents par Jour, Semaine, Mois (1re à 5e/dernière semaine) ou Année (mois, semaines et jours), avec fréquence intra-période (occurrences multiples le même jour préfixées « (2) »), intervalle (« tous les X cycles »), résumé en français naturel, report automatique sur jour ouvré et dissociation d'occurrence.",
          "Recherche Regex, tri par prochaine occurrence et filtrage de précision : recherche instantanée par texte ou expressions régulières (Regex) incluant les occurrences préfixées « (2) » et le résumé de récurrence, filtre multicritères cumulatif (catégories, priorités, statuts, unités de périodicité Jour/Semaine/Mois/Année, éléments ponctuels ou récurrents, acteurs, doublons) et tri personnalisé incluant la « Prochaine occurrence active ».",
          "Annuaire d'acteurs et multimédia intégré : associez un Responsable, un Demandeur, un Exécutant, un Fournisseur et un Sous-traitant à chaque élément, et joignez photos ou courtes vidéos prises en direct.",
          "5 modes de stockage et synchronisation multi-appareils : Navigateur local universel (IndexedDB), Dossier local PC/Mac, Serveur Web PHP personnel (storage_bridge.php sans MySQL), Serveur WebDAV (Nextcloud, Synology, kDrive...) et Cloud distant direct (Google Drive ou Microsoft OneDrive).",
          "Sécurité cryptographique intégrée : coffre-fort d'identifiants chiffré en AES-GCM (256 bits) avec option de verrouillage au démarrage par Code PIN maître (dérivation PBKDF2 à 100 000 itérations).",
          "Sauvegardes ZIP, tableurs et impression A4 / HTML autonome : sauvegardes individuelles ou globales (.zip) avec purge automatique sur serveur, échanges CSV / Excel (.xlsx) / Google Sheets hybride, aperçu d'impression A4, export HTML 100 % autonome et impression PDF native via le navigateur.",
        ],
        keywords: [
          'Multi-agendas',
          'Arborescence hiérarchique',
          'Vues (5 vues de travail)',
          'Périodicités et récurrences',
          'Jours ouvrés',
          'Filtres multicritères',
          'Regex (Expression régulière)',
          'Tri personnalisé',
          'Acteurs et Annuaire',
          'Médias (Photos, Audio, Vidéo)',
          'Stockage (5 modes)',
          'AES-GCM (Chiffrement)',
          'Code PIN maître',
          'ZIP (Sauvegardes et restaurations)',
          'Excel (.xlsx)',
          'Google Sheets (Mode hybride)',
          'Export HTML autonome',
        ],
      },
    ],
  },

  // =========================================================================
  // CHAPITRE 3 — INSTALLATION, HÉBERGEMENT, FICHIERS & SYNCHRONISATION
  // =========================================================================
  {
    id: 'sec-3',
    num: '3',
    title: 'Installation, lieux de stockage, fichiers nécessaires et synchronisation',
    level: 1,
    startOnNewPage: true,
    keywords: ['Installation', 'Stockage (5 modes)', 'Synchronisation multi-appareils'],
    blocks: [
      {
        kind: 'paragraph',
        text: "Ce chapitre détaille comment installer l'application sur chaque type d'appareil, quel lieu de stockage ou d'hébergement choisir selon vos besoins, où récupérer chacun des fichiers requis et comment relier plusieurs appareils à une même source de données partagée.",
      },
    ],
  },
  {
    id: 'sec-3-1',
    num: '3.1',
    title: 'Installation sur les différents appareils (PC, Mac, Linux, Android, iPhone/iPad)',
    level: 2,
    keywords: [
      'Installation',
      'Windows / macOS / Linux',
      'Android (Installation)',
      'iPhone et iPad (iOS)',
      'PWA installable hors-ligne',
      'Hors-ligne (Fonctionnement)',
    ],
    blocks: [
      {
        kind: 'bullets',
        items: [
          "Sur ordinateur (Windows, macOS, Linux) — Application Web Progressive (PWA) hors-ligne : ouvrez l'adresse https://... de l'application dans votre navigateur (Chrome, Edge, Brave, Firefox, Safari), puis cliquez sur « Installer l'application » dans la barre d'adresse ou dans le Menu Principal (☰). Une fois installée, l'application démarre depuis votre bureau ou menu Démarrer et reste 100 % fonctionnelle hors réseau, y compris sa documentation HTML pré-mise en cache.",
          "Sur ordinateur — Hébergement personnel : déposez le contenu du dossier prêt à héberger (index.html, assets/, docs/, sw.js, manifest.webmanifest, storage_bridge.php) sur votre serveur web HTTPS ou votre NAS, puis ouvrez son adresse dans votre navigateur.",
          "Sur smartphone et tablette Android : ouvrez l'adresse web de votre application dans Chrome, Edge, Firefox ou Brave, appuyez sur la bannière d'installation ou ouvrez le menu du navigateur (⋮) puis choisissez « Installer l'application » / « Ajouter à l'écran d'accueil » pour obtenir une icône dédiée plein écran fonctionnelle en mode avion.",
          "Sur iPhone et iPad (iOS / iPadOS) : ouvrez l'adresse https://... de votre application dans Safari, appuyez sur l'icône « Partager » (carré avec flèche vers le haut) puis sélectionnez « Sur l'écran d'accueil ». Une icône Mes Agendas Autonomes apparaît alors sur votre écran d'accueil avec fonctionnement hors-ligne complet.",
        ],
        keywords: [
          'Windows / macOS / Linux',
          'Android (Installation)',
          'iPhone et iPad (iOS)',
          'PWA installable hors-ligne',
        ],
      },
    ],
  },
  {
    id: 'sec-3-2',
    num: '3.2',
    title: "Les 5 lieux de stockage et d'hébergement prévus",
    level: 2,
    keywords: [
      'Stockage (5 modes)',
      'IndexedDB (Local Universel)',
      'Dossier local PC/Mac (FSA)',
      'PHP (storage_bridge.php)',
      'WebDAV (Nextcloud, Synology, kDrive)',
      'Google Drive',
      'OneDrive (Microsoft)',
    ],
    blocks: [
      {
        kind: 'paragraph',
        text: "L'accès au choix du mode de stockage s'effectue à tout moment en cliquant sur l'icône Nuage de la Ligne 1 de l'en-tête ou via Menu Principal (☰) > « Stockage, Hébergement & Sécurité ».",
      },
      {
        kind: 'table',
        headers: ['Mode de stockage', 'Appareils compatibles', 'Principe & Cas d’usage idéal', 'Synchronisation multi-appareils'],
        rows: [
          [
            '1. Local Universel (IndexedDB)',
            'Tous (PC, Mac, Linux, Android, iOS, hors-ligne)',
            'Mode actif par défaut sans aucun réglage. Stocke les données dans la base locale persistante du navigateur.',
            'Manuelle par export/import .zip ou .json entre appareils.',
          ],
          [
            '2. Dossier PC/Mac (API FSA)',
            'Chrome, Edge, Brave, Opera sur PC/Mac/Linux (et répertoires virtuels Android SAF)',
            'Écrit directement index_agendas.json et agenda_[id].json dans un dossier réel de votre disque dur ou clé USB.',
            'Automatique si le dossier choisi est synchronisé par Nextcloud, Dropbox, OneDrive ou Google Drive PC.',
          ],
          [
            '3. Serveur PHP (storage_bridge.php)',
            'Tous appareils connectés (PC, Android, iOS)',
            'Hébergement web PHP 7.4+/8.x standard (OVH, o2switch, Infomaniak, Hostinger, NAS Synology/QNAP) sans base SQL.',
            'Automatique et temps réel entre tous vos appareils via jeton secret Bearer.',
          ],
          [
            '4. Serveur WebDAV',
            'Tous appareils connectés (lorsque CORS autorisé)',
            'Connexion directe à un cloud privé Nextcloud, ownCloud, Synology WebDAV, kDrive Infomaniak ou Box.',
            'Automatique via HTTP Basic (mot de passe d’application) ou jeton Bearer.',
          ],
          [
            '5. Cloud Distant (Google Drive / OneDrive)',
            'Tous appareils connectés (navigateur HTTPS ou localhost)',
            'Stocke les fichiers JSON et /backups/*.zip dans le dossier /MesAgendasAutonomes/ via API REST officielle.',
            'Automatique via votre propre Client ID OAuth2 Google Cloud ou Microsoft Azure.',
          ],
        ],
        keywords: [
          'IndexedDB (Local Universel)',
          'Dossier local PC/Mac (FSA)',
          'PHP (storage_bridge.php)',
          'WebDAV (Nextcloud, Synology, kDrive)',
          'Google Drive',
          'OneDrive (Microsoft)',
        ],
      },
    ],
  },
  {
    id: 'sec-3-3',
    num: '3.3',
    title: 'Liste complète des fichiers nécessaires et où les trouver',
    level: 2,
    keywords: [
      'Fichiers nécessaires',
      'PWA installable hors-ligne',
      'PHP (storage_bridge.php)',
      'index_agendas.json',
      'JSON (Fichiers de données)',
      'Backups (/backups/)',
    ],
    blocks: [
      {
        kind: 'paragraph',
        text: "Aucun outil externe ni téléchargement tiers n'est requis : l'application embarque son propre cache hors-ligne PWA (documentation HTML comprise) et génère elle-même tous les fichiers nécessaires à son hébergement et à ses sauvegardes.",
      },
      {
        kind: 'table',
        headers: ['Nom du fichier / dossier', 'Rôle exact', 'Obligatoire ?', 'Où le trouver / Comment l’obtenir ?'],
        rows: [
          [
            'index.html, assets/, docs/, sw.js & manifest.webmanifest',
            'Application Web Progressive (PWA) complète avec cache Service Worker hors-ligne et documentation HTML synchronisée.',
            'Oui (dépôt web / PWA installée)',
            'Dossier dist_pret_a_heberger/ prêt à déposer sur tout hébergement HTTPS ou installable directement depuis le navigateur.',
          ],
          [
            'storage_bridge.php',
            'Passerelle serveur légère lisant/écrivant les JSON et les archives /backups/*.zip avec protection Bearer.',
            'Uniquement en Mode 3 (Serveur PHP)',
            'Icône Nuage (en-tête) > onglet « Serveur PHP » > bouton « Télécharger storage_bridge.php » (ou Copier le code).',
          ],
          [
            'index_agendas.json',
            'Registre maître répertoriant tous vos agendas, leur révision et l’identifiant de l’agenda actif.',
            'Généré automatiquement',
            'Créé automatiquement à la racine du stockage choisi ; exportable via l’onglet « Local Universel ».',
          ],
          [
            'agenda_[id].json (ex: agenda_travail.json)',
            'Données complètes d’un agenda : éléments, sous-éléments, acteurs, tables de référence et paramètres.',
            'Généré automatiquement',
            'Créé et mis à jour automatiquement à chaque modification dans le stockage actif.',
          ],
          [
            'Dossier /backups/ et fichiers backup_*.zip',
            'Archives ZIP horodatées (individuelles ou globales) avec rotation automatique selon le quota défini.',
            'Généré automatiquement',
            'Créé automatiquement sur le stockage actif lors d’un archivage serveur ; consultable dans « Importer un agenda (.zip) ».',
          ],
          [
            'docs/mode-d-emploi.html',
            'Présent guide utilisateur complet autonome avec recherche instantanée, sommaire et index interactif (téléchargé et mis à jour en même temps que la PWA).',
            'Inclus et pré-caché automatiquement',
            'Menu Principal (☰) > Documentation > « Mode d’emploi complet (.html) » (ouvert dans un nouvel onglet, même hors-ligne).',
          ],
        ],
        keywords: [
          'Fichiers nécessaires',
          'PWA installable hors-ligne',
          'PHP (storage_bridge.php)',
          'index_agendas.json',
          'JSON (Fichiers de données)',
          'Backups (/backups/)',
        ],
      },
    ],
  },
  {
    id: 'sec-3-4',
    num: '3.4',
    title: 'Connecter sa source de données et synchroniser plusieurs appareils',
    level: 2,
    keywords: [
      'Synchronisation multi-appareils',
      'PHP (storage_bridge.php)',
      'Code PIN maître',
      'AES-GCM (Chiffrement)',
      'Conflit de synchronisation',
      'Hors-ligne (Fonctionnement)',
    ],
    blocks: [
      {
        kind: 'subhead',
        title: 'Étape A — Préparer la source de données partagée (une seule fois)',
      },
      {
        kind: 'bullets',
        items: [
          "Cas recommandé tous appareils (Serveur PHP) : téléchargez storage_bridge.php depuis l'onglet « Serveur PHP », ouvrez-le avec un éditeur de texte (Bloc-notes, TextEdit, VS Code) et remplacez la constante ACCESS_TOKEN par une phrase secrète longue et personnelle. Transférez storage_bridge.php (ainsi que le contenu de dist_pret_a_heberger/ si vous souhaitez aussi y héberger la PWA) dans un dossier de votre hébergement web HTTPS (ex. https://mon-site.fr/agendas/). Le script créera tout seul le sous-dossier data/ et data/backups/ protégés par .htaccess.",
          "Cas Cloud privé WebDAV (Nextcloud, ownCloud, Synology, kDrive) : créez un dossier dédié /MesAgendasAutonomes/ dans votre cloud et générez un « Mot de passe d'application » dans les paramètres de sécurité de votre compte.",
          "Cas Google Drive ou Microsoft OneDrive : dans l'onglet « Cloud Distant », saisissez votre Client ID OAuth2 (Google Cloud Console avec API Google Drive activée, ou portail Microsoft Entra/Azure), cliquez sur « Obtenir jeton OAuth2 » et autorisez l'accès. Le dossier /MesAgendasAutonomes/ sera créé automatiquement.",
          "Cas PC uniquement via dossier synchronisé (API FSA) : sur chaque PC équipé de Chrome/Edge, liez simplement le même dossier local synchronisé par votre client bureau (Dropbox, Nextcloud Desktop, OneDrive, Synology Drive).",
        ],
        keywords: ['PHP (storage_bridge.php)', 'WebDAV (Nextcloud, Synology, kDrive)', 'Google Drive', 'OneDrive (Microsoft)', 'Dossier local PC/Mac (FSA)'],
      },
      {
        kind: 'subhead',
        title: 'Étape B — Connecter le 1er appareil puis les appareils suivants',
      },
      {
        kind: 'bullets',
        items: [
          "1. Sur le premier appareil (qui contient déjà vos agendas ou sur lequel vous démarrez), cliquez sur l'icône Nuage tout en haut à gauche (« Stockage, Hébergement & Sécurité »).",
          "2. Sélectionnez l'onglet de votre source (Serveur PHP, Serveur WebDAV ou Cloud Distant) et renseignez l'URL et le jeton/mot de passe.",
          "3. Choisissez le niveau de sécurité de mémorisation des identifiants dans l'encadré « 2. Sécurité & Mémorisation des identifiants » : « Ne pas mémoriser » (session seule), « Mémoriser avec ouverture rapide » (chiffrement AES-GCM lié à l'appareil) ou « Chiffrement haute sécurité (Code PIN maître) » (PBKDF2 + déverrouillage par PIN à chaque ouverture).",
          "4. Cliquez sur « Tester la connexion » : un bandeau vert confirme l'accès en lecture/écriture. Cliquez ensuite sur « Enregistrer & Activer » : si le serveur distant est vierge, l'application y envoie automatiquement tous vos agendas locaux.",
          "5. Sur chaque appareil supplémentaire (smartphone, tablette, second ordinateur), ouvrez Mes Agendas Autonomes, cliquez sur l'icône Nuage, saisissez exactement la même URL et les mêmes identifiants, testez la connexion puis cliquez sur « Enregistrer & Activer » : tous vos agendas distants sont immédiatement téléchargés et affichés.",
        ],
        keywords: ['Synchronisation multi-appareils', 'AES-GCM (Chiffrement)', 'Code PIN maître', 'Tester la connexion'],
      },
      {
        kind: 'subhead',
        title: 'Étape C — Indicateurs de synchronisation, mode hors-ligne et gestion des conflits',
      },
      {
        kind: 'bullets',
        items: [
          "Pastille d'état dans l'en-tête (à droite de l'icône Nuage) : Verte = connecté et à jour ; Orange = synchronisation ou écriture en cours ; Rouge = non synchronisé, modification en file d'attente hors-ligne ou conflit nécessitant votre attention. Un clic sur cette pastille force une synchronisation immédiate.",
          "Déverrouillage par Code PIN maître : au lancement, la fenêtre « Coffre-fort chiffré verrouillé » demande votre Code PIN. En cas d'oubli, le bouton « Code PIN oublié / Réinitialiser » efface uniquement les identifiants chiffrés sans supprimer vos agendas locaux.",
          "Arbitrage des conflits multi-appareils : si deux appareils modifient le même agenda hors-ligne avant de se reconnecter, la fenêtre « Conflit de synchronisation multi-appareils » affiche les numéros de révision et vous laisse choisir entre « Charger la version du serveur » ou « Écraser avec ma version locale ».",
        ],
        keywords: [
          'Pastille de synchronisation',
          'Hors-ligne (Fonctionnement)',
          'Code PIN maître',
          'Réinitialisation (Coffre-fort / Disposition)',
          'Conflit de synchronisation',
        ],
      },
    ],
  },

  // =========================================================================
  // CHAPITRE 4 — MODE D'EMPLOI COMPLET DE L'INTERFACE UTILISATEUR
  // =========================================================================
  {
    id: 'sec-4',
    num: '4',
    title: "Mode d'emploi complet de l'interface utilisateur",
    level: 1,
    startOnNewPage: true,
    keywords: ['Interface utilisateur', 'En-tête personnalisable (5 lignes)'],
    blocks: [
      {
        kind: 'paragraph',
        text: "L'interface de Mes Agendas Autonomes est conçue pour rester compacte sur smartphone tout en offrant une puissance maximale sur grand écran. Elle s'articule autour d'un en-tête figé personnalisable, d'une zone centrale accueillant 5 vues interchangeables et de fenêtres modales spécialisées.",
      },
    ],
  },
  {
    id: 'sec-4-1',
    num: '4.1',
    title: "L'en-tête supérieur modulable sur 5 lignes et sa personnalisation",
    level: 2,
    keywords: [
      'En-tête personnalisable (5 lignes)',
      'Glisser-déposer (Menus et Éléments)',
      'Multi-agendas',
      'Sauvegarder l’agenda',
    ],
    blocks: [
      {
        kind: 'bullets',
        items: [
          "Ligne 1 (toujours visible) : regroupe à gauche le Logo de l'application, l'icône Nuage (« Stockage, Hébergement & Sécurité »), la pastille d'état de synchronisation, le nom de l'agenda actif (cliquer pour basculer vers un autre agenda ou gérer ses agendas), le bouton crayon ✏️ (renommer l'agenda actif), le compteur global d'éléments actifs entre parenthèses et le bouton disquette « Sauvegarder l'agenda » (sauvegarde directe en un seul clic). À l'extrême droite (verrouillé), le bouton de visibilité des lignes permet d'afficher ou de replier individuellement les lignes 2 à 5.",
          "Ligne 3 (outils rapides d'affichage, de filtre, de recherche et de tri) : propose à gauche 3 cases à cocher rapides (« Afficher les éléments terminés », « Afficher les occurrences périodiques », « Tout sélectionner / Tout désélectionner sur les éléments visibles ») ainsi que les boutons d'arborescence, de typographie et de tailles (« Basculer l'imbrication par glisser-déposer », « Développer l'arborescence », « Tout développer / Tout replier », « Hauteur des cadres », « Police et taille des vues », « Tailles d'affichage par groupes »). À droite figurent l'entonnoir « Filtres & Recherche » (regroupant la recherche Regex et les filtres multicritères) et les flèches « Tri personnalisé ».",
          "Ligne 4 (navigation et création rapide) : affiche à gauche le bouton « Menu Principal (☰) », au centre la liste déroulante des 5 vues, et à droite le bouton « Créer un nouvel élément » ainsi que le bouton rouge « Dicter un élément vocal ».",
          "Lignes 2 et 5 (zones libres de personnalisation) : repliées par défaut, elles peuvent être dépliées depuis le bouton de visibilité (en haut à droite) pour y déposer vos outils favoris.",
          "Réorganisation libre, copier-coller tactile et réinitialisation par groupe : maintenez un appui long à un doigt (ou faites glisser à la souris) sur un bouton de menu, un critère ou un élément pour les réarranger ; sur smartphone, un appui court simultané à deux doigts sur un élément déverrouille temporairement la sélection libre de son texte jusqu'au prochain toucher ailleurs. Trois boutons indépendants (avec confirmation) permettent de réinitialiser séparément les boutons du menu, les critères des paramètres ou l'ordre manuel des éléments.",
        ],
        keywords: [
          'En-tête personnalisable (5 lignes)',
          'Glisser-déposer (Menus et Éléments)',
          'Réinitialisation (Coffre-fort / Disposition)',
          'Sauvegarder l’agenda',
        ],
      },
    ],
  },
  {
    id: 'sec-4-2',
    num: '4.2',
    title: 'Les 5 vues de travail (Carnet de Route et 4 Calendriers)',
    level: 2,
    keywords: [
      'Vues (5 vues de travail)',
      'Carnet de Route',
      'Vue de la Journée',
      'Calendrier Hebdomadaire',
      'Calendrier Mensuel',
      'Calendrier Annuel',
      'Zoom (Hebdomadaire et Mensuel)',
    ],
    blocks: [
      {
        kind: 'bullets',
        items: [
          "1. Carnet de Route : vue hiérarchique principale affichant vos éléments parents et leurs sous-éléments indentés avec compteurs de progression. Utilisez les chevrons pour déplier/replier une branche, le mode « Dépliage succinct » pour voir d'un coup d'oeil les feuilles actives, et le glisser-déposer pour réordonner ou imbriquer un élément sous un autre.",
          "2. Vue de la Journée : affiche de manière détaillée tous les éléments prévus à une date précise avec boutons « Jour précédant », « Aujourd'hui » et « Jour suivant », indicateur de charge journalière et accès direct aux descriptions et notes.",
          "3. Calendrier Hebdomadaire : présente les 7 jours de la semaine en colonnes juxtaposées (débutant le Lundi ou le Dimanche selon vos paramètres), avec barre de zoom interactif (- / 100% / +) et déplacement d'un élément d'un jour à l'autre par glisser-déposer.",
          "4. Calendrier Mensuel : grille mensuelle complète dotée d'un zoom interactif, mettant en évidence les jours non travaillés et colorant chaque élément selon le critère défini (Priorité, Statut ou Catégorie). Cliquer sur une case permet d'inspecter ou d'ajouter un élément à cette date.",
          "5. Calendrier Annuel : vue synthétique des 12 mois de l'année permettant de repérer immédiatement la répartition annuelle des échéances et de naviguer d'une année à l'autre.",
        ],
        keywords: [
          'Carnet de Route',
          'Vue de la Journée',
          'Calendrier Hebdomadaire',
          'Calendrier Mensuel',
          'Calendrier Annuel',
          'Zoom (Hebdomadaire et Mensuel)',
        ],
      },
    ],
  },
  {
    id: 'sec-4-3',
    num: '4.3',
    title: 'Création, édition, sous-éléments, récurrences, dictée vocale et médias',
    level: 2,
    keywords: [
      'Éléments et sous-éléments',
      'Arborescence hiérarchique',
      'Périodicités et récurrences',
      'Dictée vocale',
      'Nouveau (Statut)',
      'Médias (Photos, Audio, Vidéo)',
      'Acteurs et Annuaire',
      'Sous-traitant (Acteur)',
    ],
    blocks: [
      {
        kind: 'bullets',
        items: [
          "Fiche Élément complète : cliquez sur « Nouvel Élément » (ou sur un élément existant) pour renseigner le Titre, la Date prévue, le Statut (Activé, Nouveau, En attente, Bloqué, Reporté, Terminé, Supprimé), la Priorité, une ou plusieurs Catégories, le configurateur dynamique de Périodicité (Aucune, Jour, Semaine, Mois, Année avec Fréquence, Intervalle, sous-sélections mois/semaines/jours et résumé temps réel), les Durées prévue/réelle, l'Élément parent, les 5 rôles d'acteurs et jusqu'à 3 pièces jointes multimédias.",
          "Créer et gérer des sous-éléments : vous pouvez soit choisir un « Élément parent » dans la fiche de l'élément, soit utiliser le bouton d'ajout de sous-élément sur une ligne existante, soit activer le bouton d'imbrication Glisser-Déposer dans la Ligne 3 puis faire glisser un élément au centre d'un autre élément (un badge flottant indique en direct s'il sera placé avant, après ou comme sous-élément).",
          "Règle d'intégrité parent / sous-élément : un élément parent ne peut pas être marqué comme « Terminé » ni envoyé à la corbeille tant qu'il possède au moins un sous-élément encore actif. Lors du déplacement de la date d'un parent, l'application peut décaler proportionnellement les dates de ses sous-éléments.",
          "Périodicité hiérarchique, occurrences intra-journalières et dissociation : choisissez l'unité (Aucune, Jour, Semaine, Mois de la 1re à la 5e/dernière semaine, ou Année par mois/semaines/jours), la Fréquence (répéter N fois par période ; au-delà d'une fois par jour, les occurrences suivantes s'affichent sous la forme « (2) Titre » sans modifier le titre brut) et l'Intervalle (« tous les X cycles »). Déplacer ou modifier une occurrence précise la dissocie proprement en exception ponctuelle sans altérer le reste de la série.",
          "Dictée vocale rapide : cliquez sur le microphone rouge de la Ligne 4 et dictez votre texte ; l'élément est créé instantanément à la date du jour avec le statut jaune « Nouveau » afin que vous puissiez le classer ultérieurement. Si le navigateur ne dispose pas de reconnaissance vocale, une fenêtre de saisie rapide prend automatiquement le relais.",
        ],
        keywords: [
          'Éléments et sous-éléments',
          'Arborescence hiérarchique',
          'Glisser-déposer (Menus et Éléments)',
          'Périodicités et récurrences',
          'Dictée vocale',
          'Nouveau (Statut)',
          'Médias (Photos, Audio, Vidéo)',
        ],
      },
    ],
  },
  {
    id: 'sec-4-4',
    num: '4.4',
    title: "Sélection multiple, actions groupées, transfert inter-agendas et Corbeille",
    level: 2,
    keywords: [
      'Sélection multiple',
      'Modification en masse',
      'Transfert inter-agendas',
      'Duplication d’éléments',
      'Corbeille (Afficher, restaurer, vider)',
    ],
    blocks: [
      {
        kind: 'bullets',
        items: [
          "Sélectionner plusieurs éléments : cochez la case de sélection à droite de chaque élément souhaité, ou cochez la case globale ☑️ de la Ligne 3 pour sélectionner d'un seul geste tous les éléments actuellement visibles à l'écran (en respectant vos filtres actifs).",
          "Barre d'actions groupées : dès qu'au moins un élément est sélectionné, une barre contextuelle apparaît en haut de la vue avec 7 commandes : « Modifier en masse » (changer statut, priorité, catégories, périodicité, responsable ou date d'un lot entier), « Dupliquer / Copier / Déplacer » (dupliquer dans l'agenda courant avec toute la descendance, ou copier/déplacer vers un ou plusieurs autres agendas), « Terminer », « Rendre actifs », « Déplacer date » (date fixe ou décalage de +/- N jours), « Supprimer » et « Annuler ».",
          "Fonctionnement complet de la Corbeille : par défaut, toute suppression place l'élément dans la Corbeille (statut « Supprimé ») sans perte immédiate. Pour consulter la Corbeille, cliquez sur l'entonnoir « Filtres & Recherche » (Ligne 3 ou Menu Principal > « Filtres & Recherche ») puis sélectionnez « Statut : Supprimé / Corbeille » (dans le filtre rapide ou l'accordéon Statuts). Depuis cette vue, vous pouvez restaurer n'importe quel élément en changeant son statut (ou via « Rendre actifs »). Pour purger définitivement la Corbeille, ouvrez Menu Principal (☰) > bouton « Vider la corbeille ». Une purge automatique après N jours (7 jours par défaut) est également réglable dans les Paramètres.",
        ],
        keywords: [
          'Sélection multiple',
          'Modification en masse',
          'Transfert inter-agendas',
          'Duplication d’éléments',
          'Corbeille (Afficher, restaurer, vider)',
        ],
      },
    ],
  },
  {
    id: 'sec-4-5',
    num: '4.5',
    title: "Messages d'erreur persistants, Paramètres, Tableurs et Impression / Export HTML",
    level: 2,
    keywords: [
      'Erreurs (Messages persistants et copie)',
      'Paramètres',
      'Tables de référence',
      'Coloration des éléments',
      'Excel (.xlsx)',
      'Google Sheets (Mode hybride)',
      'Impression A4 et groupée',
      'Export HTML autonome',
    ],
    blocks: [
      {
        kind: 'callout',
        calloutTone: 'warn',
        title: "Messages d'erreur persistants et copiables dans le presse-papiers",
        text: "Tous les messages d'erreur, de blocage ou d'anomalie restent affichés à l'écran sans limite de temps jusqu'à ce que vous cliquiez vous-même sur leur bouton de fermeture « ✕ ». Vous pouvez sélectionner librement leur texte à la souris ou cliquer sur le bouton intégré « Copier » pour copier l'intégralité du message dans votre presse-papiers en vue d'un diagnostic ou d'une demande de correction.",
        keywords: ['Erreurs (Messages persistants et copie)', 'Copier un message d’erreur'],
      },
      {
        kind: 'bullets',
        items: [
          "Paramètres & Tables de référence (Menu Principal > Paramètres & Sauvegarde auto) : la modale regroupe l'intégralité des 35 paramètres en 6 sections thématiques (01. Identité, langue, fuseau horaire, rétention corbeille et notifications actives/muettes ; 02. Thème visuel Sombre/Clair/Léger, mode d'interface étendu/succinct, critère de coloration des éléments, hauteur des cadres, police et taille des vues, tailles par groupes des boutons/cases/pliage, mois mémorisé et zooms mensuel/hebdomadaire ; 03. 1er jour de la semaine, capacité journalière maximale et jours ouvrés/non travaillés ; 04. Unité, fréquence, intervalle par défaut des nouveaux éléments et horizon de projection des récurrences ; 05. Visibilité des 5 lignes d'en-tête, raccourcis favoris du menu, tri personnalisé, réinitialisations ciblées et éditeur des 3 tables de référence Priorités, Statuts et Catégories ; 06. Délai de sauvegarde automatique, quota /backups/ et import/export global .zip). Toute fermeture par « Annuler », « × » ou « Échap » restaure strictement l'état initial sans écriture prématurée, tandis que « Enregistrer les paramètres » applique immédiatement tous les réglages.",
          "Import / Export Excel (.xlsx), CSV et Google Sheets hybride : exportez votre agenda en un clic vers un fichier Excel .xlsx multi-feuilles ou vers Google Sheets. À l'importation, un assistant de correspondance associe automatiquement les colonnes (avec sauvegarde possible de votre mappage JSON) et vous laisse choisir entre « Fusionner / Ajouter » ou « Remplacer ». Hors connexion réseau, la fenêtre Google Sheets bascule automatiquement en mode tableur local hors-ligne (.xlsx / .csv UTF-8 BOM).",
          "Aperçu d'impression A4, Export HTML autonome et PDF navigateur : cliquez sur l'icône imprimante 🖨️ de n'importe quelle vue (ou d'une fiche Élément / Personne, ou sur « Impression groupée par période » dans le Menu Principal) pour ouvrir l'aperçu A4, lancer l'impression navigateur (avec option « Enregistrer au format PDF » du système), ouvrir le document dans un nouvel onglet ou télécharger un fichier HTML 100 % autonome.",
        ],
        keywords: [
          'Paramètres',
          'Tables de référence',
          'Coloration des éléments',
          'Purge automatique des sauvegardes',
          'Excel (.xlsx)',
          'CSV (Import et Export)',
          'Google Sheets (Mode hybride)',
          'Impression A4 et groupée',
          'Export HTML autonome',
        ],
      },
    ],
  },

  // =========================================================================
  // CHAPITRE 5 — LISTE COMPLÈTE DES FONCTIONNALITÉS & POSITION DANS LES MENUS
  // =========================================================================
  {
    id: 'sec-5',
    num: '5',
    title: 'Liste complète des fonctionnalités et leur position dans les menus',
    level: 1,
    startOnNewPage: true,
    keywords: ['Menu Principal (☰)', 'Fonctionnalités (Récapitulatif complet)'],
    blocks: [
      {
        kind: 'paragraph',
        text: "Les tableaux ci-dessous répertorient de manière exhaustive toutes les fonctionnalités disponibles pour l'utilisateur ainsi que leur emplacement exact par défaut dans l'interface.",
      },
      {
        kind: 'subhead',
        title: "5.1 Commandes de la barre d'en-tête supérieure (Lignes 1, 3 et 4)",
      },
      {
        kind: 'table',
        headers: ['Fonctionnalité', 'Position exacte dans l’en-tête', 'Action réalisée'],
        rows: [
          [
            'Stockage, Hébergement & Sécurité',
            'En-tête > Ligne 1 (gauche) > Icône Nuage',
            'Configure les 5 modes de stockage, le pont PHP, le coffre-fort AES-GCM / Code PIN et teste la connexion.',
          ],
          [
            'État & Synchronisation immédiate',
            'En-tête > Ligne 1 (gauche) > Pastille colorée',
            'Affiche l’état (vert/orange/rouge) et lance une synchronisation immédiate au clic.',
          ],
          [
            'Changer ou gérer les agendas',
            'En-tête > Ligne 1 (gauche) > Nom de l’agenda actif',
            'Ouvre le gestionnaire multi-agendas (créer, activer, renommer, supprimer un agenda).',
          ],
          [
            'Renommer l’agenda actif',
            'En-tête > Ligne 1 (gauche) > Icône Crayon',
            'Modifie immédiatement le nom de l’agenda en cours.',
          ],
          [
            'Sauvegarder l’agenda',
            'En-tête > Ligne 1 (gauche) > Icône Disquette',
            'Enregistre immédiatement en un seul clic l’agenda actif (synchronisation directe vers le dossier/serveur connecté ou téléchargement direct de l’archive .zip si aucun stockage externe n’est connecté).',
          ],
          [
            'Plier / Déplier les lignes du menu',
            'En-tête > Ligne 1 (extrême droite, verrouillé)',
            'Affiche ou masque individuellement les lignes secondaires 2, 3, 4 et 5 de l’en-tête.',
          ],
          [
            'Afficher les éléments terminés',
            'En-tête > Ligne 3 (gauche) > Case Oeil',
            'Affiche ou masque les éléments dont le statut est « Terminé ».',
          ],
          [
            'Afficher les occurrences périodiques',
            'En-tête > Ligne 3 (gauche) > Case Boucle',
            'Affiche ou masque les occurrences futures générées par les éléments périodiques.',
          ],
          [
            'Tout sélectionner / Tout désélectionner',
            'En-tête > Ligne 3 (gauche) > Case Cochée',
            'Sélectionne uniquement les éléments actuellement visibles (filtrés) ou annule la sélection.',
          ],
          [
            'Dépliage succinct global',
            'En-tête > Ligne 3 (gauche) > Bouton Arbre succinct',
            'Bascule l’affichage minimaliste dépliant toute la hiérarchie jusqu’aux feuilles actives.',
          ],
          [
            'Imbrication Glisser-Déposer (On/Off)',
            'En-tête > Ligne 3 (gauche) > Bouton Arborescence',
            'Autorise ou verrouille la création de sous-éléments par glisser-déposer (réordonnancement seul si barré).',
          ],
          [
            'Tout développer (+) / Tout replier (-)',
            'En-tête > Ligne 3 (gauche) > Boutons + et -',
            'Déplie ou replie simultanément tous les niveaux de sous-éléments du Carnet de Route.',
          ],
          [
            'Filtres & Recherche unifiés',
            'En-tête > Ligne 3 (droite) > Icône Entonnoir',
            'Ouvre la modale unifiée « Filtres & Recherche » (recherche Regex contextuelle, périodes, acteurs, Catégories, Priorités, Statuts dont Corbeille, Unités de périodicité et Doublons) avec compteur en direct et réinitialisation globale.',
          ],
          [
            'Ordre de tri personnalisé',
            'En-tête > Ligne 3 (droite) > Icône Flèches haut/bas',
            'Définit les critères de tri successifs (1er niveau, 2e niveau, etc.) croissant ou décroissant (incluant Prochaine occurrence active).',
          ],
          [
            'Ouvrir le Menu Principal',
            'En-tête > Ligne 4 (gauche) > Bouton ☰',
            'Ouvre le panneau général regroupant toutes les fonctions de l’application.',
          ],
          [
            'Sélecteur de vue (5 vues)',
            'En-tête > Ligne 4 (centre) > Liste déroulante',
            'Bascule entre Carnet de Route, Vue de la Journée, Hebdomadaire, Mensuel et Annuel.',
          ],
          [
            'Créer un nouvel élément',
            'En-tête > Ligne 4 (droite) > Bouton Page +',
            'Ouvre la fiche vierge de création d’un nouvel élément.',
          ],
          [
            'Dicter un élément vocal',
            'En-tête > Ligne 4 (droite) > Bouton Micro rouge',
            'Lance la dictée vocale (ou saisie rapide) créant un élément au statut « Nouveau ».',
          ],
        ],
        keywords: [
          'En-tête personnalisable (5 lignes)',
          'Filtres multicritères',
          'Regex (Expression régulière)',
          'Tri personnalisé',
          'Dictée vocale',
        ],
      },
      {
        kind: 'subhead',
        title: '5.2 Commandes du Menu Principal (bouton ☰ de la Ligne 4)',
      },
      {
        kind: 'table',
        headers: ['Section du Menu Principal', 'Bouton / Commande', 'Description de la fonctionnalité'],
        rows: [
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Nouvel Élément',
            'Ouvre le formulaire complet de création d’un élément ou sous-élément.',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Tri personnalisé',
            'Configure l’ordre de tri multi-critères des éléments (dont Prochaine occurrence active).',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Filtres & Recherche',
            'Ouvre la modale unifiée regroupant la recherche Regex (texte simple ou expression régulière) et tous les filtres multicritères (Catégories, Priorités, Statuts, Unités de périodicité, Personnes, périodes et doublons).',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Imbrication Glisser-Déposer',
            'Active ou désactive l’imbrication hiérarchique lors du glisser-déposer.',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Imprimer / Export HTML (.html)',
            'Ouvre l’aperçu A4 ou télécharge directement le document HTML 100 % autonome de la vue active (imprimable en PDF via le navigateur).',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Impression groupée (Période)...',
            'Imprime ou exporte en HTML autonome tous les éléments compris entre deux dates choisies.',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Exporter / Importer Excel (.xlsx)',
            'Exporte l’agenda en classeur .xlsx ou importe un fichier Excel avec mappage des colonnes.',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Exporter / Importer Google Sheets',
            'Synchronise avec un classeur Google Sheets en ligne ou un tableur .xlsx/.csv hors-ligne.',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Gérer mes agendas (Multi-agendas)',
            'Crée un nouvel agenda, bascule d’agenda, renomme ou supprime un agenda secondaire.',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Exporter / Importer l’agenda (.zip)',
            'Sauvegarde ou restaure un agenda individuel (sur l’appareil ou dans /backups/ sur le serveur).',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Exportation / Importation globale (.zip)',
            'Archive ou restaure plusieurs ou tous les agendas en une seule archive .zip (Écraser ou Copie).',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Synchronisation dossier local',
            'Lie un dossier local de fichiers CSV/ZIP (navigateurs compatibles File System Access).',
          ],
          [
            '2. Import / Export, ZIP & Synchro',
            'Stockage, Hébergement & Sécurité',
            'Configure les 5 modes de stockage, télécharge storage_bridge.php et gère le Code PIN maître.',
          ],
          [
            '3. Configuration & Outils',
            'Thèmes de couleurs',
            'Bascule instantanément entre les thèmes Sombre (par défaut), Clair et Léger.',
          ],
          [
            '3. Configuration & Outils',
            'Tailles d’affichage par groupes',
            'Ajuste séparément les boutons de menu, badges/actions des éléments, cases à cocher et boutons de pliage.',
          ],
          [
            '3. Configuration & Outils',
            'Annuaire des Personnes',
            'Ajoute, modifie, illustre (photo), réassigne, imprime ou supprime des acteurs.',
          ],
          [
            '3. Configuration & Outils',
            'Paramètres & Sauvegarde auto',
            'Centralise les 35 paramètres en 6 sections thématiques (identité, affichage/tailles/zooms, jours ouvrés, récurrences par défaut, en-tête/favoris/tables de référence et sauvegarde auto) avec validation transactionnelle.',
          ],
          [
            '3. Configuration & Outils',
            'Révision & Mise à jour de l’App',
            'Vérifie l’intégrité de la révision courante et recherche les mises à jour de la PWA (incluant le cache HTML documentaire).',
          ],
          [
            '3. Configuration & Outils',
            'Vider la corbeille (icône Corbeille rouge)',
            'Purge définitivement après confirmation tous les éléments présents dans la corbeille.',
          ],
          [
            '4. Documentation',
            'Mode d’emploi complet (.html)',
            'Ouvre dans un nouvel onglet le présent mode d’emploi HTML 100 % autonome (pré-chargé et mis à jour avec la PWA).',
          ],
          [
            'Pied du Menu Principal',
            'Réinitialiser (Boutons / Ordre / Favoris)',
            'Rétablit séparément la disposition du menu, l’ordre manuel des éléments ou les commandes favorites par défaut.',
          ],
        ],
        keywords: [
          'Menu Principal (☰)',
          'Regex (Expression régulière)',
          'Impression A4 et groupée',
          'Export HTML autonome',
          'Excel (.xlsx)',
          'Google Sheets (Mode hybride)',
          'ZIP (Sauvegardes et restaurations)',
          'Thèmes (Sombre, Clair et Léger)',
          'Acteurs et Annuaire',
          'Paramètres',
          'PWA installable hors-ligne',
          'Corbeille (Afficher, restaurer, vider)',
          'Prochaine occurrence active',
        ],
      },
      {
        kind: 'subhead',
        title: "5.3 Barre contextuelle d'actions groupées et actions sur chaque élément",
      },
      {
        kind: 'table',
        headers: ['Zone d’accès', 'Commande', 'Effet sur la sélection ou sur l’élément'],
        rows: [
          [
            'Barre d’actions groupées (1+ coché)',
            'Modifier en masse',
            'Applique en une fois un nouveau statut, priorité, catégorie, périodicité, acteur ou date.',
          ],
          [
            'Barre d’actions groupées (1+ coché)',
            'Dupliquer / Copier / Déplacer',
            'Duplique sur place avec les sous-éléments ou copie/déplace vers d’autres agendas.',
          ],
          [
            'Barre d’actions groupées (1+ coché)',
            'Terminer / Rendre actifs',
            'Clôture les éléments sélectionnés (si aucun sous-élément actif) ou les réactive.',
          ],
          [
            'Barre d’actions groupées (1+ coché)',
            'Déplacer date',
            'Fixe une nouvelle date ou décale les dates de +/- N jours (avec option sur les sous-éléments).',
          ],
          [
            'Barre d’actions groupées (1+ coché)',
            'Supprimer / Annuler',
            'Envoie vers la corbeille (ou supprime définitivement) la sélection, ou désélectionne tout.',
          ],
          [
            'Carte / Ligne d’un élément',
            'Case de clôture (gauche) & Case sélection (droite)',
            'À gauche : termine/réactive l’élément (et génère l’occurrence suivante si périodique). À droite : sélectionne pour une action groupée.',
          ],
          [
            'Fiche Élément / Fiche Personne',
            'Bouton Imprimer',
            'Ouvre l’aperçu A4 individuel de la fiche avec export HTML autonome et impression navigateur.',
          ],
          [
            'Bandeau / Notification d’erreur',
            'Boutons « Copier » et « ✕ »',
            'Copie le texte intégral de l’erreur dans le presse-papiers et ne ferme le message qu’au clic sur ✕.',
          ],
        ],
        keywords: [
          'Sélection multiple',
          'Modification en masse',
          'Duplication d’éléments',
          'Transfert inter-agendas',
          'Dates et décalage des sous-éléments',
          'Erreurs (Messages persistants et copie)',
        ],
      },
    ],
  },
];

const BASE_INDEX_KEYWORDS: Array<{ keyword: string; fallbackSectionId: string }> = [
  { keyword: 'Acteurs et Annuaire', fallbackSectionId: 'sec-4-3' },
  { keyword: 'AES-GCM (Chiffrement)', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Agenda (Créer, renommer, supprimer)', fallbackSectionId: 'sec-5' },
  { keyword: 'Android (Installation)', fallbackSectionId: 'sec-3-1' },
  { keyword: 'Arborescence hiérarchique', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Autonomie (Zéro dépendance)', fallbackSectionId: 'sec-2' },
  { keyword: 'Backups (/backups/)', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Calendrier Annuel', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Calendrier Hebdomadaire', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Calendrier Mensuel', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Caméra (Photo et vidéo directe)', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Carnet de Route', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Catégories', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Code PIN maître', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Coloration des éléments', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Conflit de synchronisation', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Copier un message d’erreur', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Corbeille (Afficher, restaurer, vider)', fallbackSectionId: 'sec-4-4' },
  { keyword: 'CSV (Import et Export)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Dates et décalage des sous-éléments', fallbackSectionId: 'sec-5' },
  { keyword: 'Dictée vocale', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Dossier local PC/Mac (FSA)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Doublons (Détection par filtre)', fallbackSectionId: 'sec-5' },
  { keyword: 'Duplication d’éléments', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Éléments et sous-éléments', fallbackSectionId: 'sec-4-3' },
  { keyword: 'En-tête personnalisable (5 lignes)', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Erreurs (Messages persistants et copie)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Excel (.xlsx)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Export HTML autonome', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Fichiers nécessaires', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Filtres multicritères', fallbackSectionId: 'sec-5' },
  { keyword: 'Fonctionnalités (Récapitulatif complet)', fallbackSectionId: 'sec-5' },
  { keyword: 'Glisser-déposer (Menus et Éléments)', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Google Drive', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Google Sheets (Mode hybride)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Hors-ligne (Fonctionnement)', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Impression A4 et groupée', fallbackSectionId: 'sec-4-5' },
  { keyword: 'index_agendas.json', fallbackSectionId: 'sec-3-3' },
  { keyword: 'IndexedDB (Local Universel)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Installation', fallbackSectionId: 'sec-3-1' },
  { keyword: 'Interface utilisateur', fallbackSectionId: 'sec-4' },
  { keyword: 'iPhone et iPad (iOS)', fallbackSectionId: 'sec-3-1' },
  { keyword: 'Jours ouvrés', fallbackSectionId: 'sec-2' },
  { keyword: 'JSON (Fichiers de données)', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Médias (Photos, Audio, Vidéo)', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Menu Principal (☰)', fallbackSectionId: 'sec-5' },
  { keyword: 'Modification en masse', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Multi-agendas', fallbackSectionId: 'sec-2' },
  { keyword: 'Nouveau (Statut)', fallbackSectionId: 'sec-4-3' },
  { keyword: 'OneDrive (Microsoft)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Paramètres', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Pastille de synchronisation', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Périodicités et récurrences', fallbackSectionId: 'sec-4-3' },
  { keyword: 'PHP (storage_bridge.php)', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Présentation générale', fallbackSectionId: 'sec-2' },
  { keyword: 'Priorités', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Prochaine occurrence active', fallbackSectionId: 'sec-2' },
  { keyword: 'Purge automatique des sauvegardes', fallbackSectionId: 'sec-4-5' },
  { keyword: 'PWA installable hors-ligne', fallbackSectionId: 'sec-3-1' },
  { keyword: 'Regex (Expression régulière)', fallbackSectionId: 'sec-5' },
  { keyword: 'Réinitialisation (Coffre-fort / Disposition)', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Sauvegarder l’agenda', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Sélection multiple', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Sous-traitant (Acteur)', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Statuts', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Stockage (5 modes)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Synchronisation multi-appareils', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Tables de référence', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Tailles d’affichage par groupes', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Tester la connexion', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Thèmes (Sombre, Clair et Léger)', fallbackSectionId: 'sec-5' },
  { keyword: 'Transfert inter-agendas', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Tri personnalisé', fallbackSectionId: 'sec-5' },
  { keyword: 'Vue de la Journée', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Vues (5 vues de travail)', fallbackSectionId: 'sec-4-2' },
  { keyword: 'WebDAV (Nextcloud, Synology, kDrive)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Windows / macOS / Linux', fallbackSectionId: 'sec-3-1' },
  { keyword: 'ZIP (Sauvegardes et restaurations)', fallbackSectionId: 'sec-5' },
  { keyword: 'Zoom (Hebdomadaire et Mensuel)', fallbackSectionId: 'sec-4-2' },
];

function escapeHtmlText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSectionLabelMap(): Map<string, string> {
  const map = new Map<string, string>();
  map.set('sec-1', '1. Table des matières');
  for (const sec of MANUAL_SECTIONS) {
    map.set(sec.id, `§ ${sec.num}`);
  }
  map.set('sec-6', '6. Index alphabétique');
  return map;
}

function collectKeywordIndex(): ManualIndexEntry[] {
  const sectionLabelMap = buildSectionLabelMap();
  const keywordSections = new Map<string, Set<string>>();

  const registerKw = (kw: string, sectionId: string) => {
    const clean = kw.trim();
    if (!clean) return;
    let set = keywordSections.get(clean);
    if (!set) {
      set = new Set<string>();
      keywordSections.set(clean, set);
    }
    set.add(sectionId);
  };

  for (const sec of MANUAL_SECTIONS) {
    for (const kw of sec.keywords) {
      registerKw(kw, sec.id);
    }
    for (const block of sec.blocks) {
      if (block.keywords) {
        for (const kw of block.keywords) {
          registerKw(kw, sec.id);
        }
      }
    }
  }

  for (const item of BASE_INDEX_KEYWORDS) {
    const existing = keywordSections.get(item.keyword);
    if (!existing || existing.size === 0) {
      registerKw(item.keyword, item.fallbackSectionId);
    }
  }

  return Array.from(keywordSections.entries())
    .map(([keyword, secSet]) => {
      const sectionIds = Array.from(secSet);
      const sectionLabels = sectionIds.map((id) => sectionLabelMap.get(id) || id);
      return { keyword, sectionIds, sectionLabels };
    })
    .sort((a, b) => a.keyword.localeCompare(b.keyword, 'fr', { sensitivity: 'base' }));
}

function renderManualBlockHtml(block: SectionBlock): string {
  if (block.kind === 'subhead') {
    return `<h3 class="doc-subhead">${escapeHtmlText(block.title || '')}</h3>`;
  }
  if (block.kind === 'paragraph') {
    return `<p class="doc-paragraph">${escapeHtmlText(block.text || '')}</p>`;
  }
  if (block.kind === 'bullets') {
    const itemsHtml = (block.items || [])
      .map((item) => {
        const colonIdx = item.indexOf(' : ');
        if (colonIdx > 0 && colonIdx < 80) {
          const head = item.slice(0, colonIdx);
          const rest = item.slice(colonIdx + 3);
          return `<li><strong>${escapeHtmlText(head)}</strong> : ${escapeHtmlText(rest)}</li>`;
        }
        return `<li>${escapeHtmlText(item)}</li>`;
      })
      .join('');
    return `<ul class="doc-bullets">${itemsHtml}</ul>`;
  }
  if (block.kind === 'callout') {
    const tone = block.calloutTone || 'info';
    return `
      <aside class="doc-callout doc-callout-${tone}">
        <div class="doc-callout-title">${escapeHtmlText(block.title || '')}</div>
        <div class="doc-callout-body">${escapeHtmlText(block.text || '')}</div>
      </aside>
    `;
  }
  if (block.kind === 'table') {
    const headers = block.headers || [];
    const rows = block.rows || [];
    return `
      <div class="doc-table-wrap">
        <table class="doc-table">
          <thead>
            <tr>${headers.map((h) => `<th>${escapeHtmlText(h)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) =>
                  `<tr>${r
                    .map((cell, idx) =>
                      idx === 0
                        ? `<td><strong>${escapeHtmlText(cell)}</strong></td>`
                        : `<td>${escapeHtmlText(cell)}</td>`
                    )
                    .join('')}</tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }
  return '';
}

export function buildUserManualHtml(): UserManualHtmlBuildResult {
  const toc: ManualTocEntry[] = [
    { id: 'sec-1', num: '1', title: 'Table des matières', level: 1 },
    ...MANUAL_SECTIONS.map((s) => ({
      id: s.id,
      num: s.num,
      title: s.title,
      level: s.level,
    })),
    { id: 'sec-6', num: '6', title: 'Index alphabétique par mots-clés', level: 1 },
  ];

  const indexEntries = collectKeywordIndex();

  const tocItemsHtml = toc
    .map(
      (entry) => `
      <li class="toc-item toc-level-${entry.level}">
        <a href="#${escapeHtmlText(entry.id)}" class="toc-link">
          <span class="toc-num">${escapeHtmlText(entry.num)}</span>
          <span class="toc-title">${escapeHtmlText(entry.title)}</span>
        </a>
      </li>`
    )
    .join('');

  const sectionsHtml = MANUAL_SECTIONS.map((sec) => {
    const cls = sec.level === 1 ? 'doc-chapter' : 'doc-section';
    const breakCls = sec.startOnNewPage ? ' print-break-before' : '';
    const headingTag =
      sec.level === 1
        ? `<h2 class="chapter-heading"><span class="chapter-badge">Chapitre ${escapeHtmlText(sec.num)}</span> ${escapeHtmlText(sec.title)}</h2>`
        : `<h3 class="section-heading"><span class="section-num">${escapeHtmlText(sec.num)}</span> ${escapeHtmlText(sec.title)}</h3>`;
    const blocksHtml = sec.blocks.map(renderManualBlockHtml).join('\n');
    return `
      <section id="${escapeHtmlText(sec.id)}" class="${cls}${breakCls}" data-searchable="1">
        ${headingTag}
        ${blocksHtml}
      </section>
    `;
  }).join('\n');

  let currentLetter = '';
  const indexGroups: string[] = [];
  let currentGroupRows: string[] = [];

  const flushIndexGroup = () => {
    if (!currentLetter || currentGroupRows.length === 0) return;
    indexGroups.push(`
      <div class="index-letter-block" data-index-letter="${escapeHtmlText(currentLetter)}">
        <div class="index-letter-header">${escapeHtmlText(currentLetter)}</div>
        <ul class="index-list">
          ${currentGroupRows.join('')}
        </ul>
      </div>
    `);
    currentGroupRows = [];
  };

  for (const entry of indexEntries) {
    const firstChar = entry.keyword
      .trim()
      .charAt(0)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    if (firstChar && firstChar !== currentLetter) {
      flushIndexGroup();
      currentLetter = firstChar;
    }
    const linksHtml = entry.sectionIds
      .map((sid, idx) => {
        const lbl = entry.sectionLabels[idx] || sid;
        return `<a href="#${escapeHtmlText(sid)}" class="index-ref-link">${escapeHtmlText(lbl)}</a>`;
      })
      .join(' ');
    currentGroupRows.push(
      `<li class="index-entry" data-index-kw="${escapeHtmlText(entry.keyword.toLowerCase())}">
        <span class="index-kw">${escapeHtmlText(entry.keyword)}</span>
        <span class="index-refs">${linksHtml}</span>
      </li>`
    );
  }
  flushIndexGroup();

  const lt = String.fromCharCode(60);
  const openScriptTag = [60, 115, 99, 114, 105, 112, 116, 62].map((c) => String.fromCharCode(c)).join('');
  const closeScriptTag = [60, 47, 115, 99, 114, 105, 112, 116, 62].map((c) => String.fromCharCode(c)).join('');

  const inlineJs = `
    (function () {
      var searchInput = document.getElementById('doc-search-input');
      var searchCount = document.getElementById('doc-search-count');
      var clearBtn = document.getElementById('doc-search-clear');
      var themeBtn = document.getElementById('doc-theme-toggle');
      var printBtn = document.getElementById('doc-print-btn');
      var downloadBtn = document.getElementById('doc-download-btn');

      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          var isDark = document.documentElement.getAttribute('data-doc-theme') === 'dark';
          document.documentElement.setAttribute('data-doc-theme', isDark ? 'light' : 'dark');
          themeBtn.textContent = isDark ? '🌙 Mode sombre' : '☀️ Mode clair';
        });
      }

      if (printBtn) {
        printBtn.addEventListener('click', function () {
          window.print();
        });
      }

      if (downloadBtn) {
        downloadBtn.addEventListener('click', function () {
          var htmlStr = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;
          var blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = ${JSON.stringify(USER_MANUAL_DOWNLOAD_FILENAME)};
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
        });
      }

      function applySearch() {
        if (!searchInput) return;
        var q = (searchInput.value || '').trim().toLowerCase();
        var sections = document.querySelectorAll('[data-searchable="1"]');
        var indexEntries = document.querySelectorAll('.index-entry');
        var letterBlocks = document.querySelectorAll('.index-letter-block');
        var visibleCount = 0;

        for (var i = 0; i < sections.length; i++) {
          var sec = sections[i];
          if (!q) {
            sec.style.display = '';
            visibleCount++;
          } else {
            var txt = (sec.textContent || '').toLowerCase();
            var match = txt.indexOf(q) !== -1;
            sec.style.display = match ? '' : 'none';
            if (match) visibleCount++;
          }
        }

        for (var j = 0; j < indexEntries.length; j++) {
          var row = indexEntries[j];
          var kw = (row.getAttribute('data-index-kw') || '');
          row.style.display = !q || kw.indexOf(q) !== -1 ? '' : 'none';
        }

        for (var k = 0; k < letterBlocks.length; k++) {
          var block = letterBlocks[k];
          var entries = block.querySelectorAll('.index-entry');
          var anyVisible = false;
          for (var e = 0; e < entries.length; e++) {
            if (entries[e].style.display !== 'none') {
              anyVisible = true;
              break;
            }
          }
          block.style.display = anyVisible ? '' : 'none';
        }

        if (searchCount) {
          searchCount.textContent = q ? (visibleCount + ' section(s)') : '';
        }
        if (clearBtn) {
          clearBtn.style.display = q ? 'inline-flex' : 'none';
        }
      }

      if (searchInput) {
        searchInput.addEventListener('input', applySearch);
      }
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          if (searchInput) {
            searchInput.value = '';
            applySearch();
            searchInput.focus();
          }
        });
      }
    })();
  `;

  const html = `${lt}!DOCTYPE html>
${lt}html lang="fr" data-doc-theme="light">
${lt}head>
  ${lt}meta charset="UTF-8" />
  ${lt}meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${lt}title>Mode d'emploi — ${escapeHtmlText(APP_NAME)} v${escapeHtmlText(APP_VERSION)}${lt}/title>
  ${lt}style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-alt: #f1f5f9;
      --text: #0f172a;
      --text-muted: #475569;
      --border: #cbd5e1;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --accent-text: #1d4ed8;
      --warn-bg: #fffbeb;
      --warn-border: #d97706;
      --warn-text: #92400e;
    }
    html[data-doc-theme="dark"] {
      --bg: #0f172a;
      --surface: #1e293b;
      --surface-alt: #273449;
      --text: #f1f5f9;
      --text-muted: #cbd5e1;
      --border: #334155;
      --accent: #60a5fa;
      --accent-soft: #172554;
      --accent-text: #93c5fd;
      --warn-bg: #451a03;
      --warn-border: #f59e0b;
      --warn-text: #fde68a;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
      font-size: 15px;
    }
    .doc-toolbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 10px 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
    }
    .doc-toolbar-brand {
      font-weight: 800;
      font-size: 15px;
      color: var(--accent-text);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .doc-toolbar-search {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 260px;
      max-width: 440px;
    }
    .doc-toolbar-search input {
      width: 100%;
      padding: 7px 12px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 14px;
    }
    .doc-search-count {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .doc-toolbar-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .doc-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .doc-btn-primary {
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
    }
    .doc-layout {
      max-width: 1180px;
      margin: 0 auto;
      padding: 24px 18px 56px;
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    .doc-sidebar {
      position: sticky;
      top: 72px;
      max-height: calc(100vh - 90px);
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
    }
    .doc-sidebar-title {
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
      margin: 0 0 10px;
      font-weight: 700;
    }
    .doc-main {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 32px;
      min-width: 0;
    }
    .doc-hero {
      border-bottom: 3px solid var(--accent);
      padding-bottom: 20px;
      margin-bottom: 28px;
    }
    .doc-hero-badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 10px;
    }
    .doc-hero h1 {
      margin: 0 0 6px;
      font-size: 28px;
      line-height: 1.2;
    }
    .doc-hero-sub {
      margin: 0;
      color: var(--text-muted);
      font-size: 15px;
    }
    .toc-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .toc-item { margin-bottom: 4px; }
    .toc-level-1 { margin-top: 8px; font-weight: 700; }
    .toc-level-2 { padding-left: 14px; font-size: 13.5px; }
    .toc-link {
      display: flex;
      gap: 8px;
      text-decoration: none;
      color: var(--text);
      padding: 3px 6px;
      border-radius: 5px;
    }
    .toc-link:hover {
      background: var(--accent-soft);
      color: var(--accent-text);
    }
    .toc-num {
      color: var(--accent-text);
      font-weight: 700;
      min-width: 26px;
    }
    .doc-chapter {
      margin-top: 36px;
      padding-top: 20px;
      border-top: 2px solid var(--border);
    }
    .chapter-heading {
      margin: 0 0 14px;
      font-size: 21px;
      line-height: 1.3;
      color: var(--text);
    }
    .chapter-badge {
      display: inline-block;
      background: var(--accent);
      color: #ffffff;
      font-size: 12px;
      padding: 2px 9px;
      border-radius: 5px;
      vertical-align: middle;
      margin-right: 8px;
    }
    .doc-section { margin-top: 26px; }
    .section-heading {
      margin: 0 0 10px;
      font-size: 17px;
      color: var(--accent-text);
      border-bottom: 1px solid var(--border);
      padding-bottom: 4px;
    }
    .section-num {
      font-weight: 800;
      margin-right: 6px;
    }
    .doc-subhead {
      margin: 18px 0 8px;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }
    .doc-paragraph { margin: 0 0 12px; }
    .doc-bullets {
      margin: 8px 0 14px;
      padding-left: 22px;
    }
    .doc-bullets li { margin-bottom: 8px; }
    .doc-callout {
      border-left: 4px solid var(--accent);
      background: var(--accent-soft);
      padding: 12px 16px;
      border-radius: 6px;
      margin: 14px 0;
    }
    .doc-callout-warn {
      border-left-color: var(--warn-border);
      background: var(--warn-bg);
      color: var(--warn-text);
    }
    .doc-callout-title {
      font-weight: 700;
      margin-bottom: 4px;
    }
    .doc-table-wrap {
      overflow-x: auto;
      margin: 12px 0 18px;
    }
    .doc-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
    }
    .doc-table th,
    .doc-table td {
      border: 1px solid var(--border);
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    .doc-table th {
      background: var(--surface-alt);
      font-weight: 700;
    }
    .index-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 16px;
      margin-top: 14px;
    }
    .index-letter-block {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      background: var(--bg);
      break-inside: avoid;
    }
    .index-letter-header {
      font-weight: 800;
      color: var(--accent-text);
      border-bottom: 1px solid var(--border);
      padding-bottom: 4px;
      margin-bottom: 8px;
    }
    .index-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .index-entry {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-size: 13px;
      padding: 3px 0;
      border-bottom: 1px dashed var(--border);
    }
    .index-entry:last-child { border-bottom: none; }
    .index-refs {
      white-space: nowrap;
      flex-shrink: 0;
    }
    .index-ref-link {
      color: var(--accent-text);
      font-weight: 700;
      text-decoration: none;
      margin-left: 4px;
    }
    .index-ref-link:hover { text-decoration: underline; }
    .doc-footer {
      margin-top: 36px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media (max-width: 900px) {
      .doc-layout {
        grid-template-columns: 1fr;
      }
      .doc-sidebar {
        position: static;
        max-height: none;
      }
      .doc-main {
        padding: 20px 16px;
      }
    }
    @page {
      size: A4 portrait;
      margin: 14mm;
    }
    @media print {
      body {
        background: #ffffff;
        color: #0f172a;
        font-size: 10.5pt;
      }
      .no-print,
      .doc-sidebar {
        display: none !important;
      }
      .doc-layout {
        display: block;
        max-width: none;
        padding: 0;
      }
      .doc-main {
        border: none;
        padding: 0;
      }
      .print-break-before {
        break-before: page;
        page-break-before: always;
      }
      .doc-callout,
      .doc-table tr,
      .index-letter-block {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      a { color: #0f172a; text-decoration: none; }
    }
  ${lt}/style>
${lt}/head>
${lt}body>
  <header class="doc-toolbar no-print">
    <div class="doc-toolbar-brand">📘 ${escapeHtmlText(APP_NAME)} — Documentation v${escapeHtmlText(APP_VERSION)}</div>
    <div class="doc-toolbar-search">
      <input type="search" id="doc-search-input" placeholder="Rechercher dans le mode d'emploi…" aria-label="Rechercher dans le mode d'emploi" />
      <button type="button" class="doc-btn" id="doc-search-clear" style="display:none;" title="Effacer la recherche">✕</button>
      <span class="doc-search-count" id="doc-search-count"></span>
    </div>
    <div class="doc-toolbar-actions">
      <button type="button" class="doc-btn" id="doc-theme-toggle">🌙 Mode sombre</button>
      <button type="button" class="doc-btn" id="doc-download-btn">⬇️ Enregistrer (.html)</button>
      <button type="button" class="doc-btn doc-btn-primary" id="doc-print-btn">🖨️ Imprimer / PDF</button>
    </div>
  </header>

  <div class="doc-layout">
    <aside class="doc-sidebar no-print" aria-label="Sommaire du manuel">
      <h2 class="doc-sidebar-title">Sommaire</h2>
      <ul class="toc-list">${tocItemsHtml}</ul>
    </aside>

    <main class="doc-main">
      <section class="doc-hero">
        <span class="doc-hero-badge">Documentation HTML 100 % autonome hors-ligne — Version ${escapeHtmlText(APP_VERSION)}</span>
        <h1>${escapeHtmlText(APP_NAME)}</h1>
        <p class="doc-hero-sub">Mode d'emploi complet — Installation multi-appareils, stockage autonome, interface utilisateur, fonctionnalités détaillées et index alphabétique.</p>
      </section>

      <section id="sec-1" class="doc-section">
        <h2 class="chapter-heading"><span class="chapter-badge">Chapitre 1</span> Table des matières</h2>
        <ul class="toc-list">${tocItemsHtml}</ul>
      </section>

      ${sectionsHtml}

      <section id="sec-6" class="doc-chapter print-break-before">
        <h2 class="chapter-heading"><span class="chapter-badge">Chapitre 6</span> Index alphabétique par mots-clés</h2>
        <p class="doc-paragraph">Cliquez sur un repère (§) pour accéder directement à la section correspondante.</p>
        <div class="index-grid">
          ${indexGroups.join('\n')}
        </div>
      </section>

      <footer class="doc-footer">
        <span>${escapeHtmlText(APP_NAME)} — Version ${escapeHtmlText(APP_VERSION)}</span>
        <span>Document HTML 100 % autonome hors-ligne (zéro dépendance externe)</span>
      </footer>
    </main>
  </div>

  ${openScriptTag}
    ${inlineJs}
  ${closeScriptTag}
${lt}/body>
${lt}/html>`;

  return {
    html,
    filename: USER_MANUAL_HTML_FILENAME,
    downloadFilename: USER_MANUAL_DOWNLOAD_FILENAME,
    toc,
    index: indexEntries,
  };
}

export function generateUserManualHtmlString(): string {
  return buildUserManualHtml().html;
}

if (typeof window !== 'undefined') {
  (window as unknown as { UserManualHtml?: unknown }).UserManualHtml = {
    USER_MANUAL_HTML_ROUTE,
    USER_MANUAL_HTML_FILENAME,
    USER_MANUAL_DOWNLOAD_FILENAME,
    buildUserManualHtml,
    generateUserManualHtmlString,
  };
}
