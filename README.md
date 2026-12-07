# Mes Agendas Autonomes — Version 1.8.0.6

Application multi-agendas 100 % autonome (**PWA installable hors-ligne**, zéro dépendance externe/CDN) :
- **Modes de stockage JSON** (`index_agendas.json` + `agenda_[id].json`) : Navigateur local (IndexedDB), Dossier local PC/Mac/Android SAF (`showDirectoryPicker`), Serveur PHP autonome (`storage_bridge.php`), Serveur WebDAV et Cloud distant (Google Drive / Microsoft OneDrive dans `/Mes-agendas_autonomes/` avec détection rétrocompatible).
- **Coffre-fort d'identifiants chiffrés** via Web Crypto API (`PBKDF2` + `AES-GCM`).
- **Sauvegardes et restaurations `.zip` natives** avec purge automatique côté serveur (`/backups/`) et arbitrage des conflits (`Écraser` / `Importer comme copie`).
- **Export Excel (`.xlsx`), CSV UTF-8 BOM, Google Sheets** et export **PDF A4 vectoriel paginé**.

## Développement & Vérification

1. Installer les dépendances :
   `npm install`
2. Lancer le serveur de développement (port 3000) :
   `npm run dev`
3. Exécuter les tests unitaires :
   `npm test`
4. Vérifier le typage TypeScript :
   `npm run lint`
5. Générer le build PWA autonome prêt à héberger (`dist/` et `dist_pret_a_heberger/` avec `sw.js` et `storage_bridge.php`) :
   `npm run build`

