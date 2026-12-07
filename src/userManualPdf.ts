import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME, APP_VERSION } from './logic.ts';
import { sanitizePdfText } from './pdfExport.ts';

export const USER_MANUAL_PDF_FILENAME = `Mode_d_emploi_Mes_Agendas_Autonomes_v${APP_VERSION}.pdf`;

export interface ManualTocEntry {
  id: string;
  num: string;
  title: string;
  level: 1 | 2;
  page: number;
}

export interface ManualIndexEntry {
  keyword: string;
  pages: number[];
}

export interface UserManualBuildResult {
  doc: jsPDF;
  filename: string;
  pageCount: number;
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
  colWidths?: number[];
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
        text: `L'application fonctionne en totale autonomie sous forme d'Application Web Progressive (PWA) installable hors-ligne grâce à son Service Worker intégré (sw.js), sans aucun CDN tiers. Vos données vous appartiennent à 100 % sous forme de fichiers JSON et d'archives ZIP standards.`,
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
          "Sauvegardes ZIP, tableurs et impression A4/PDF : sauvegardes individuelles ou globales (.zip) avec purge automatique sur serveur, échanges CSV / Excel (.xlsx) / Google Sheets hybride, aperçu d'impression A4 et export PDF vectoriel paginé.",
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
          'PDF (Export vectoriel)',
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
          "Sur ordinateur (Windows, macOS, Linux) — Application Web Progressive (PWA) hors-ligne : ouvrez l'adresse https://... de l'application dans votre navigateur (Chrome, Edge, Brave, Firefox, Safari), puis cliquez sur « Installer l'application » dans la barre d'adresse ou dans le Menu Principal (bouton ☰). Une fois installée, l'application démarre depuis votre bureau ou menu Démarrer et reste 100 % fonctionnelle hors réseau.",
          "Sur ordinateur — Hébergement personnel : déposez le contenu du dossier prêt à héberger (index.html, assets/, sw.js, manifest.webmanifest, storage_bridge.php) sur votre serveur web HTTPS ou votre NAS, puis ouvrez son adresse dans votre navigateur.",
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
        colWidths: [34, 34, 68, 44],
        rows: [
          [
            '1. Local Universel (IndexedDB)',
            'Tous (PC, Mac, Linux, Android, iOS, hors-ligne)',
            'Mode actif par défaut sans aucun réglage. Stocke les données dans la base locale persistante du navigateur.',
            'Manuelle par export/import .zip ou .json entre appareils.',
          ],
          [
            '2. Dossier PC/Mac (API FSA)',
            'Chrome, Edge, Brave, Opera sur PC/Mac/Linux',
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
        text: "Aucun outil externe ni téléchargement tiers n'est requis : l'application embarque son propre cache hors-ligne PWA et génère elle-même tous les fichiers nécessaires à son hébergement et à ses sauvegardes.",
      },
      {
        kind: 'table',
        headers: ['Nom du fichier / dossier', 'Rôle exact', 'Obligatoire ?', 'Où le trouver / Comment l’obtenir ?'],
        colWidths: [45, 55, 25, 55],
        rows: [
          [
            'index.html, assets/, sw.js & manifest.webmanifest',
            'Application Web Progressive (PWA) complète avec cache Service Worker hors-ligne.',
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
            `Mode_d_emploi_Mes_Agendas_Autonomes_v${APP_VERSION}.pdf`,
            'Présent guide utilisateur complet avec table des matières et index.',
            'Optionnel (consultation hors-ligne)',
            'Menu Principal (☰) > Documentation PDF > « Mode d’emploi complet (.pdf) » ou écran d’accueil.',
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
          "Pastille d'état dans l'en-tête (à droite de l'icône Nuage) : Verte = connecté et à jour ; Bleue = synchronisation en cours ; Orange = modification enregistrée en file d'attente hors-ligne (sera envoyée automatiquement dès le retour de la connexion) ; Rouge = erreur ou conflit nécessitant votre attention. Un clic sur cette pastille force une synchronisation immédiate.",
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
          "Fiche Élément complète : cliquez sur « Nouvel Élément » (ou sur un élément existant) pour renseigner le Titre, la Date prévue, le Statut (Nouveau, Actif, En cours, En attente, Terminé, Supprimé), la Priorité, une ou plusieurs Catégories, le configurateur dynamique de Périodicité (Aucune, Jour, Semaine, Mois, Année avec Fréquence, Intervalle, sous-sélections mois/semaines/jours et résumé temps réel), les Durées prévue/réelle, l'Élément parent, les 5 rôles d'acteurs et jusqu'à 3 pièces jointes multimédias.",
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
    title: "Messages d'erreur persistants, Paramètres, Tableurs et Impression/PDF",
    level: 2,
    keywords: [
      'Erreurs (Messages persistants et copie)',
      'Paramètres',
      'Tables de référence',
      'Coloration des éléments',
      'Excel (.xlsx)',
      'Google Sheets (Mode hybride)',
      'Impression A4 et groupée',
      'PDF (Export vectoriel)',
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
          "Paramètres & Tables de référence (Menu Principal > Paramètres & Sauvegarde auto) : la modale regroupe l'intégralité des 34 paramètres en 6 sections thématiques (01. Identité, langue, fuseau horaire, rétention corbeille et notifications actives/muettes ; 02. Thème visuel, mode d'interface étendu/succinct, critère de coloration des éléments, hauteur des cadres, police et taille des vues, tailles par groupes des boutons/cases/pliage, mois mémorisé et zooms mensuel/hebdomadaire ; 03. 1er jour de la semaine, capacité journalière maximale et jours ouvrés/non travaillés ; 04. Unité, fréquence, intervalle par défaut des nouveaux éléments et horizon de projection des récurrences ; 05. Visibilité des 5 lignes d'en-tête, raccourcis favoris du menu, tri personnalisé, réinitialisations ciblées et éditeur des 3 tables de référence Priorités, Statuts et Catégories ; 06. Délai de sauvegarde automatique, quota /backups/ et import/export global .zip). Toute fermeture par « Annuler », « × » ou « Échap » restaure strictement l'état initial sans écriture prématurée, tandis que « Enregistrer les paramètres » applique immédiatement tous les réglages.",
          "Import / Export Excel (.xlsx), CSV et Google Sheets hybride : exportez votre agenda en un clic vers un fichier Excel .xlsx multi-feuilles ou vers Google Sheets. À l'importation, un assistant de correspondance associe automatiquement les colonnes (avec sauvegarde possible de votre mappage JSON) et vous laisse choisir entre « Fusionner / Ajouter » ou « Remplacer ». Hors connexion réseau, la fenêtre Google Sheets bascule automatiquement en mode tableur local hors-ligne (.xlsx / .csv UTF-8 BOM).",
          "Aperçu d'impression A4 et Export PDF vectoriel : cliquez sur l'icône imprimante 🖨️ de n'importe quelle vue (ou d'une fiche Élément / Personne, ou sur « Impression groupée par période » dans le Menu Principal) pour ouvrir l'aperçu A4, lancer l'impression navigateur, ouvrir dans un nouvel onglet ou générer un fichier PDF vectoriel multi-pages parfaitement paginé.",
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
          'PDF (Export vectoriel)',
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
        colWidths: [48, 52, 80],
        rows: [
          [
            'Stockage, Hébergement & Sécurité',
            'En-tête > Ligne 1 (gauche) > Icône Nuage',
            'Configure les 5 modes de stockage, le pont PHP, le coffre-fort AES-GCM / Code PIN et teste la connexion.',
          ],
          [
            'État & Synchronisation immédiate',
            'En-tête > Ligne 1 (gauche) > Pastille colorée',
            'Affiche l’état (vert/bleu/orange/rouge) et lance une synchronisation immédiate au clic.',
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
            'Définit les critères de tri successifs (1er niveau, 2e niveau, etc.) croissant ou décroissant.',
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
        colWidths: [48, 52, 80],
        rows: [
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Nouvel Élément',
            'Ouvre le formulaire complet de création d’un élément ou sous-élément.',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Tri personnalisé',
            'Configure l’ordre de tri multi-critères des éléments.',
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
            'Imprimer / Export PDF vectoriel',
            'Ouvre l’aperçu A4 ou télécharge directement le PDF vectoriel paginé de la vue active.',
          ],
          [
            '1. Éléments, Tris, Filtres & Impression',
            'Impression groupée (Période)...',
            'Imprime ou exporte en PDF tous les éléments compris entre deux dates choisies.',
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
            'Bascule instantanément entre le thème Sombre (par défaut) et le thème Clair.',
          ],
          [
            '3. Configuration & Outils',
            'Annuaire des Personnes',
            'Ajoute, modifie, illustre (photo), réassigne, imprime ou supprime des acteurs.',
          ],
          [
            '3. Configuration & Outils',
            'Paramètres & Sauvegarde auto',
            'Centralise les 34 paramètres en 6 sections thématiques (identité, affichage/tailles/zooms, jours ouvrés, récurrences par défaut, en-tête/favoris/tables de référence et sauvegarde auto) avec validation transactionnelle.',
          ],
          [
            '3. Configuration & Outils',
            'Révision & Mise à jour de l’App',
            'Vérifie l’intégrité de la révision courante et recherche les mises à jour de la PWA.',
          ],
          [
            '3. Configuration & Outils',
            'Vider la corbeille (icône Corbeille rouge)',
            'Purge définitivement après confirmation tous les éléments présents dans la corbeille.',
          ],
          [
            '4. Documentation PDF',
            'Mode d’emploi complet (.pdf)',
            'Génère et télécharge immédiatement le présent mode d’emploi utilisateur au format PDF.',
          ],
          [
            'Pied du Menu Principal',
            'Réinitialiser la disposition',
            'Rétablit l’ordre et la position par défaut de tous les boutons des menus et de l’en-tête.',
          ],
        ],
        keywords: [
          'Menu Principal (☰)',
          'Regex (Expression régulière)',
          'Impression A4 et groupée',
          'PDF (Export vectoriel)',
          'Excel (.xlsx)',
          'Google Sheets (Mode hybride)',
          'ZIP (Sauvegardes et restaurations)',
          'Thèmes (Sombre et Clair)',
          'Acteurs et Annuaire',
          'Paramètres',
          'PWA installable hors-ligne',
          'Corbeille (Afficher, restaurer, vider)',
        ],
      },
      {
        kind: 'subhead',
        title: "5.3 Barre contextuelle d'actions groupées et actions sur chaque élément",
      },
      {
        kind: 'table',
        headers: ['Zone d’accès', 'Commande', 'Effet sur la sélection ou sur l’élément'],
        colWidths: [48, 52, 80],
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
            'Ouvre l’aperçu A4 individuel de la fiche avec export PDF dédié.',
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

// Liste enrichie de mots-clés pertinents orientés utilisateur (fusionnée avec les pages collectées)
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
  { keyword: 'Fichiers nécessaires', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Filtres multicritères', fallbackSectionId: 'sec-5' },
  { keyword: 'Fonctionnalités (Récapitulatif complet)', fallbackSectionId: 'sec-5' },
  { keyword: 'Glisser-déposer (Menus et Éléments)', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Google Drive', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Google Sheets (Mode hybride)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Hors-ligne (Fonctionnement)', fallbackSectionId: 'sec-3-4' },
  { keyword: 'PWA installable hors-ligne', fallbackSectionId: 'sec-3-1' },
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
  { keyword: 'PDF (Export vectoriel)', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Périodicités et récurrences', fallbackSectionId: 'sec-4-3' },
  { keyword: 'PHP (storage_bridge.php)', fallbackSectionId: 'sec-3-3' },
  { keyword: 'Présentation générale', fallbackSectionId: 'sec-2' },
  { keyword: 'Priorités', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Purge automatique des sauvegardes', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Regex (Expression régulière)', fallbackSectionId: 'sec-5' },
  { keyword: 'Tailles d’affichage par groupes', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Réinitialisation (Coffre-fort / Disposition)', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Sauvegarder l’agenda', fallbackSectionId: 'sec-4-1' },
  { keyword: 'Sélection multiple', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Statuts', fallbackSectionId: 'sec-4-3' },
  { keyword: 'Stockage (5 modes)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Synchronisation multi-appareils', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Tables de référence', fallbackSectionId: 'sec-4-5' },
  { keyword: 'Tester la connexion', fallbackSectionId: 'sec-3-4' },
  { keyword: 'Thèmes (Sombre et Clair)', fallbackSectionId: 'sec-5' },
  { keyword: 'Transfert inter-agendas', fallbackSectionId: 'sec-4-4' },
  { keyword: 'Tri personnalisé', fallbackSectionId: 'sec-5' },
  { keyword: 'Vue de la Journée', fallbackSectionId: 'sec-4-2' },
  { keyword: 'Vues (5 vues de travail)', fallbackSectionId: 'sec-4-2' },
  { keyword: 'WebDAV (Nextcloud, Synology, kDrive)', fallbackSectionId: 'sec-3-2' },
  { keyword: 'Windows / macOS / Linux', fallbackSectionId: 'sec-3-1' },
  { keyword: 'ZIP (Sauvegardes et restaurations)', fallbackSectionId: 'sec-5' },
  { keyword: 'Zoom (Hebdomadaire et Mensuel)', fallbackSectionId: 'sec-4-2' },
];

const MARGIN_X = 15;
const CONTENT_WIDTH = 180; // 210 - 2*15
const TOP_Y = 22;
const BOTTOM_LIMIT_Y = 277;

function cleanManualText(str: string): string {
  return sanitizePdfText(
    str
      .replace(/☰/g, '[Menu]')
      .replace(/✏️/g, '[Editer]')
      .replace(/🖨️/g, '[Imprimer]')
      .replace(/🗑️/g, '[Corbeille]')
      .replace(/🔁/g, '[Periodicite]')
      .replace(/☑️/g, '[Selection]')
      .replace(/✕/g, 'X')
      .replace(/⋮/g, '...')
      .replace(/’/g, "'")
  );
}

function drawRunningHeader(doc: jsPDF, sectionLabel: string, drawnPages: Set<number>): void {
  const pageNum = doc.getCurrentPageInfo().pageNumber;
  if (pageNum === 1 || drawnPages.has(pageNum)) return;
  drawnPages.add(pageNum);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(37, 99, 235);
  doc.text(cleanManualText(`${APP_NAME} v${APP_VERSION} — Mode d'emploi utilisateur`), MARGIN_X, 12);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(cleanManualText(sectionLabel), 210 - MARGIN_X, 12, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(MARGIN_X, 14.5, 210 - MARGIN_X, 14.5);
}

function drawAllPageFooters(doc: jsPDF): void {
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, 283, 210 - MARGIN_X, 283);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      cleanManualText(`${APP_NAME} — Version ${APP_VERSION} (Guide complet de l'utilisateur)`),
      MARGIN_X,
      288
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(`Page ${p} / ${total}`, 210 - MARGIN_X, 288, { align: 'right' });
  }
}

function getLastTableFinalY(doc: jsPDF, fallbackY: number): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return typeof anyDoc.lastAutoTable?.finalY === 'number' ? anyDoc.lastAutoTable.finalY : fallbackY;
}

function executeManualRenderPass(knownToc: ManualTocEntry[] | null): UserManualBuildResult {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const sectionPages = new Map<string, number>();
  const keywordPages = new Map<string, Set<number>>();
  const drawnHeaderPages = new Set<number>();

  const recordKeywordsOnPage = (kws: string[] | undefined, pageNum: number): void => {
    if (!kws || pageNum < 2) return;
    for (const kw of kws) {
      let set = keywordPages.get(kw);
      if (!set) {
        set = new Set<number>();
        keywordPages.set(kw, set);
      }
      set.add(pageNum);
    }
  };

  let currentRunningSection = '1. Table des matières';

  const ensureSpace = (neededMm: number): number => {
    const pageNum = doc.getCurrentPageInfo().pageNumber;
    if (currentY + neededMm > BOTTOM_LIMIT_Y) {
      doc.addPage();
      drawRunningHeader(doc, currentRunningSection, drawnHeaderPages);
      currentY = TOP_Y;
      return doc.getCurrentPageInfo().pageNumber;
    }
    return pageNum;
  };

  // -------------------------------------------------------------------------
  // BANDEAU DE COUVERTURE + CHAPITRE 1 : TABLE DES MATIÈRES
  // -------------------------------------------------------------------------
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(MARGIN_X, 14, CONTENT_WIDTH, 38, 3, 3, 'F');

  doc.setFillColor(37, 99, 235);
  doc.roundedRect(MARGIN_X + 5, 19, 52, 6.5, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(cleanManualText(`DOCUMENTATION OFFICIELLE v${APP_VERSION}`), MARGIN_X + 8, 23.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(248, 250, 252);
  doc.text(cleanManualText(APP_NAME), MARGIN_X + 5, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    cleanManualText(
      "Mode d'emploi complet de l'utilisateur : installation multi-appareils, stockage, interface, menus et index"
    ),
    MARGIN_X + 5,
    41.5
  );
  doc.setFontSize(8.5);
  doc.setTextColor(56, 189, 248);
  doc.text(
    cleanManualText(
      'Application PWA hors-ligne (Zéro dépendance externe) — Compatible Windows, macOS, Linux, Android, iPhone/iPad'
    ),
    MARGIN_X + 5,
    47.5
  );

  let currentY = 61;
  const tocPageStart = doc.getCurrentPageInfo().pageNumber;
  sectionPages.set('sec-1', tocPageStart);

  // Titre Chapitre 1 — Table des matières
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.5);
  doc.roundedRect(MARGIN_X, currentY, CONTENT_WIDTH, 9.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 58, 138);
  doc.text(cleanManualText('1. Table des matières'), MARGIN_X + 4, currentY + 6.4);
  currentY += 14;

  // Construction de la liste des entrées de TDM (avec pages connues en passe 2, ou placeholders en passe 1)
  const tocSeed: ManualTocEntry[] =
    knownToc ??
    [
      { id: 'sec-1', num: '1', title: 'Table des matières', level: 1 as const, page: 1 },
      ...MANUAL_SECTIONS.map((s) => ({
        id: s.id,
        num: s.num,
        title: s.title,
        level: s.level,
        page: 1,
      })),
      {
        id: 'sec-6',
        num: '6',
        title: 'Index alphabétique par mots-clés',
        level: 1 as const,
        page: 1,
      },
    ];

  for (const entry of tocSeed) {
    ensureSpace(7);
    const isL1 = entry.level === 1;
    const indentX = isL1 ? MARGIN_X + 2 : MARGIN_X + 9;
    const rowY = currentY;

    doc.setFont('helvetica', isL1 ? 'bold' : 'normal');
    doc.setFontSize(isL1 ? 10 : 9.2);
    doc.setTextColor(isL1 ? 15 : 51, isL1 ? 23 : 65, isL1 ? 42 : 85);

    const label = cleanManualText(`${entry.num}. ${entry.title}`);
    doc.text(label, indentX, rowY);

    const pageStr = String(entry.page);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(pageStr, 210 - MARGIN_X - 2, rowY, { align: 'right' });

    // Points de conduite entre le titre et le numéro de page
    const labelWidth = doc.getTextWidth(label);
    const pageWidth = doc.getTextWidth(pageStr);
    const dotsStartX = indentX + labelWidth + 2.5;
    const dotsEndX = 210 - MARGIN_X - 2 - pageWidth - 2.5;
    if (dotsEndX > dotsStartX + 4) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineDashPattern([0.6, 1.4], 0);
      doc.setLineWidth(0.25);
      doc.line(dotsStartX, rowY - 0.8, dotsEndX, rowY - 0.8);
      doc.setLineDashPattern([], 0);
    }

    if (knownToc && entry.page >= 1) {
      doc.link(indentX, rowY - 4, CONTENT_WIDTH - (indentX - MARGIN_X), 5.5, {
        pageNumber: entry.page,
      });
    }

    currentY += isL1 ? 6.6 : 5.6;
  }

  // -------------------------------------------------------------------------
  // CHAPITRES 2 À 5
  // -------------------------------------------------------------------------
  for (const sec of MANUAL_SECTIONS) {
    currentRunningSection = `${sec.num}. ${sec.title}`;
    if (sec.startOnNewPage) {
      doc.addPage();
      drawRunningHeader(doc, currentRunningSection, drawnHeaderPages);
      currentY = TOP_Y;
    } else {
      ensureSpace(22);
      currentY += 3;
    }

    const secPage = doc.getCurrentPageInfo().pageNumber;
    sectionPages.set(sec.id, secPage);
    recordKeywordsOnPage(sec.keywords, secPage);

    if (sec.level === 1) {
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(37, 99, 235);
      doc.setLineWidth(0.5);
      doc.roundedRect(MARGIN_X, currentY, CONTENT_WIDTH, 10, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(30, 58, 138);
      doc.text(cleanManualText(`${sec.num}. ${sec.title}`), MARGIN_X + 4, currentY + 6.7);
      currentY += 14.5;
    } else {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.roundedRect(MARGIN_X, currentY, CONTENT_WIDTH, 8, 1, 1, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(cleanManualText(`${sec.num} ${sec.title}`), MARGIN_X + 3.5, currentY + 5.5);
      currentY += 11.5;
    }

    for (const block of sec.blocks) {
      if (block.kind === 'subhead' && block.title) {
        const p = ensureSpace(10);
        recordKeywordsOnPage(block.keywords, p);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        doc.setTextColor(37, 99, 235);
        doc.text(cleanManualText(block.title), MARGIN_X, currentY + 3.5);
        currentY += 6.5;
      } else if (block.kind === 'paragraph' && block.text) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.2);
        doc.setTextColor(30, 41, 59);
        const lines: string[] = doc.splitTextToSize(cleanManualText(block.text), CONTENT_WIDTH);
        for (const line of lines) {
          const p = ensureSpace(5);
          recordKeywordsOnPage(block.keywords, p);
          doc.text(line, MARGIN_X, currentY + 3.5);
          currentY += 4.6;
        }
        currentY += 2.2;
      } else if (block.kind === 'bullets' && block.items) {
        doc.setFontSize(9);
        for (const rawItem of block.items) {
          const cleaned = cleanManualText(rawItem);
          const colonIdx = cleaned.indexOf(' : ');
          const lines: string[] = doc.splitTextToSize(cleaned, CONTENT_WIDTH - 5.5);
          const neededFirst = Math.min(lines.length * 4.4 + 2, 14);
          const pStart = ensureSpace(neededFirst);
          recordKeywordsOnPage(block.keywords, pStart);

          // Puce bleue
          doc.setFillColor(37, 99, 235);
          doc.circle(MARGIN_X + 1.8, currentY + 2.3, 0.9, 'F');

          lines.forEach((ln, idx) => {
            const pLine = ensureSpace(4.8);
            recordKeywordsOnPage(block.keywords, pLine);
            if (idx === 0 && colonIdx > 0 && colonIdx < 68) {
              const boldPrefix = cleaned.slice(0, colonIdx + 2);
              if (ln.startsWith(boldPrefix)) {
                const restPart = ln.slice(boldPrefix.length).trimStart();
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(15, 23, 42);
                doc.text(boldPrefix, MARGIN_X + 5, currentY + 3.4);
                const w = doc.getTextWidth(boldPrefix) + 1.5;
                doc.setFont('helvetica', 'normal');
                doc.setTextColor(30, 41, 59);
                if (restPart) {
                  doc.text(restPart, MARGIN_X + 5 + w, currentY + 3.4);
                }
              } else {
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(15, 23, 42);
                doc.text(ln, MARGIN_X + 5, currentY + 3.4);
              }
            } else {
              doc.setFont('helvetica', 'normal');
              doc.setTextColor(30, 41, 59);
              doc.text(ln, MARGIN_X + 5, currentY + 3.4);
            }
            currentY += 4.4;
          });
          currentY += 1.5;
        }
        currentY += 1;
      } else if (block.kind === 'callout' && block.text) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.9);
        const bodyLines: string[] = doc.splitTextToSize(cleanManualText(block.text), CONTENT_WIDTH - 8);
        const boxHeight = (block.title ? 6.5 : 0) + bodyLines.length * 4.3 + 5;
        const p = ensureSpace(boxHeight + 3);
        recordKeywordsOnPage(block.keywords, p);

        const isWarn = block.calloutTone === 'warn';
        doc.setFillColor(isWarn ? 254 : 240, isWarn ? 242 : 249, isWarn ? 242 : 255);
        doc.setDrawColor(isWarn ? 220 : 2, isWarn ? 38 : 132, isWarn ? 38 : 199);
        doc.setLineWidth(0.4);
        doc.roundedRect(MARGIN_X, currentY, CONTENT_WIDTH, boxHeight, 1.5, 1.5, 'FD');

        let innerY = currentY + 5;
        if (block.title) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.2);
          doc.setTextColor(isWarn ? 153 : 3, isWarn ? 27 : 105, isWarn ? 27 : 161);
          doc.text(cleanManualText(block.title), MARGIN_X + 4, innerY);
          innerY += 5.2;
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(30, 41, 59);
        for (const ln of bodyLines) {
          doc.text(ln, MARGIN_X + 4, innerY);
          innerY += 4.3;
        }
        currentY += boxHeight + 3.5;
      } else if (block.kind === 'table' && block.headers && block.rows) {
        const pBefore = ensureSpace(24);
        recordKeywordsOnPage(block.keywords, pBefore);

        const colStyles: Record<number, { cellWidth?: number; fontStyle?: 'bold' | 'normal' }> = {
          0: { fontStyle: 'bold' },
        };
        if (block.colWidths) {
          block.colWidths.forEach((w, idx) => {
            colStyles[idx] = { ...(colStyles[idx] || {}), cellWidth: w };
          });
        }

        const sectionLabelSnapshot = currentRunningSection;
        autoTable(doc, {
          startY: currentY,
          head: [block.headers.map(cleanManualText)],
          body: block.rows.map((r) => r.map(cleanManualText)),
          theme: 'grid',
          margin: {
            top: TOP_Y,
            bottom: 21,
            left: MARGIN_X,
            right: MARGIN_X,
          },
          headStyles: {
            fillColor: [30, 41, 59],
            textColor: [248, 250, 252],
            fontStyle: 'bold',
            fontSize: 8.5,
            cellPadding: 2.3,
          },
          styles: {
            font: 'helvetica',
            fontSize: 8.1,
            cellPadding: 2.1,
            textColor: [30, 41, 59],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
            overflow: 'linebreak',
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          columnStyles: colStyles,
          rowPageBreak: 'avoid',
          didDrawPage: () => {
            const actualPage = doc.getCurrentPageInfo().pageNumber;
            drawRunningHeader(doc, sectionLabelSnapshot, drawnHeaderPages);
            recordKeywordsOnPage(block.keywords, actualPage);
          },
        });
        currentY = getLastTableFinalY(doc, currentY + 20) + 5;
      }
    }
  }

  // -------------------------------------------------------------------------
  // CHAPITRE 6 — INDEX ALPHABÉTIQUE PAR MOTS-CLÉS (2 COLONNES)
  // -------------------------------------------------------------------------
  currentRunningSection = '6. Index alphabétique par mots-clés';
  doc.addPage();
  drawRunningHeader(doc, currentRunningSection, drawnHeaderPages);
  currentY = TOP_Y;

  const indexStartPage = doc.getCurrentPageInfo().pageNumber;
  sectionPages.set('sec-6', indexStartPage);

  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.5);
  doc.roundedRect(MARGIN_X, currentY, CONTENT_WIDTH, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(30, 58, 138);
  doc.text(cleanManualText('6. Index alphabétique par mots-clés'), MARGIN_X + 4, currentY + 6.7);
  currentY += 13.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    cleanManualText(
      'Retrouvez rapidement chaque notion, mode de stockage, menu ou outil grâce aux numéros de pages correspondants :'
    ),
    MARGIN_X,
    currentY + 2.5
  );
  currentY += 7.5;

  // Fusionner et trier alphabétiquement tous les mots-clés (ordre lexicographique français)
  const mergedKeywordsMap = new Map<string, Set<number>>();
  for (const item of BASE_INDEX_KEYWORDS) {
    const existing = keywordPages.get(item.keyword);
    const set = new Set<number>(existing ? Array.from(existing) : []);
    if (set.size === 0) {
      const fallbackPage = sectionPages.get(item.fallbackSectionId) || 2;
      set.add(fallbackPage);
    }
    mergedKeywordsMap.set(item.keyword, set);
  }
  for (const [kw, pagesSet] of keywordPages.entries()) {
    if (!mergedKeywordsMap.has(kw) && pagesSet.size > 0) {
      mergedKeywordsMap.set(kw, new Set(pagesSet));
    }
  }

  const sortedIndexEntries: ManualIndexEntry[] = Array.from(mergedKeywordsMap.entries())
    .map(([keyword, set]) => ({
      keyword,
      pages: Array.from(set).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.keyword.localeCompare(b.keyword, 'fr', { sensitivity: 'base' }));

  // Rendu sur 2 colonnes équilibrées page par page avec lettres initiales
  const colGap = 8;
  const colWidth = (CONTENT_WIDTH - colGap) / 2;
  let colIdx: 0 | 1 = 0;
  let colTopY = currentY;
  let colCurrentY = colTopY;
  let currentLetter = '';

  const advanceIndexSlot = (neededH: number): void => {
    if (colCurrentY + neededH > BOTTOM_LIMIT_Y) {
      if (colIdx === 0) {
        colIdx = 1;
        colCurrentY = colTopY;
      } else {
        doc.addPage();
        drawRunningHeader(doc, currentRunningSection, drawnHeaderPages);
        colIdx = 0;
        colTopY = TOP_Y;
        colCurrentY = colTopY;
      }
    }
  };

  for (const entry of sortedIndexEntries) {
    const firstChar = entry.keyword
      .trim()
      .charAt(0)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    if (firstChar && firstChar !== currentLetter) {
      currentLetter = firstChar;
      advanceIndexSlot(11);
      const xLetter = MARGIN_X + colIdx * (colWidth + colGap);
      if (colCurrentY > colTopY) {
        colCurrentY += 1.5;
      }
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(xLetter, colCurrentY, colWidth, 5.2, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(37, 99, 235);
      doc.text(currentLetter, xLetter + 2.5, colCurrentY + 3.8);
      colCurrentY += 6.8;
    }

    advanceIndexSlot(5.2);
    const xCol = MARGIN_X + colIdx * (colWidth + colGap);
    const pagesLabel = `p. ${entry.pages.join(', ')}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    const pagesW = doc.getTextWidth(pagesLabel);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(30, 41, 59);
    const maxKwWidth = colWidth - pagesW - 4;
    let kwText = cleanManualText(entry.keyword);
    while (kwText.length > 6 && doc.getTextWidth(kwText) > maxKwWidth) {
      kwText = kwText.slice(0, -2).trimEnd() + '.';
    }
    doc.text(kwText, xCol + 1.5, colCurrentY + 3.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(37, 99, 235);
    doc.text(pagesLabel, xCol + colWidth - 1, colCurrentY + 3.3, { align: 'right' });

    if (entry.pages.length > 0) {
      doc.link(xCol, colCurrentY - 0.5, colWidth, 4.8, { pageNumber: entry.pages[0] });
    }

    colCurrentY += 4.6;
  }

  drawAllPageFooters(doc);

  const computedToc: ManualTocEntry[] = [
    {
      id: 'sec-1',
      num: '1',
      title: 'Table des matières',
      level: 1,
      page: sectionPages.get('sec-1') || 1,
    },
    ...MANUAL_SECTIONS.map((s) => ({
      id: s.id,
      num: s.num,
      title: s.title,
      level: s.level,
      page: sectionPages.get(s.id) || 2,
    })),
    {
      id: 'sec-6',
      num: '6',
      title: 'Index alphabétique par mots-clés',
      level: 1,
      page: sectionPages.get('sec-6') || doc.getNumberOfPages(),
    },
  ];

  return {
    doc,
    filename: USER_MANUAL_PDF_FILENAME,
    pageCount: doc.getNumberOfPages(),
    toc: computedToc,
    index: sortedIndexEntries,
  };
}

/**
 * Génère le document PDF complet du Mode d'emploi en 2 passes afin de garantir
 * des numéros de pages 100 % exacts dans la Table des matières (Chapitre 1)
 * comme dans l'Index alphabétique par mots-clés (Chapitre 6).
 */
export function buildUserManualPdf(): UserManualBuildResult {
  const pass1 = executeManualRenderPass(null);
  return executeManualRenderPass(pass1.toc);
}

export function generateUserManualPdfBytes(): Uint8Array {
  const { doc } = buildUserManualPdf();
  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}

export function downloadUserManualPdf(): { filename: string; pageCount: number } {
  const { doc, filename, pageCount } = buildUserManualPdf();
  doc.save(filename);
  return { filename, pageCount };
}

if (typeof window !== 'undefined') {
  (window as unknown as { UserManualPdf?: unknown }).UserManualPdf = {
    USER_MANUAL_PDF_FILENAME,
    buildUserManualPdf,
    generateUserManualPdfBytes,
    downloadUserManualPdf,
  };
}
