# Résumé du Suivi Global du Projet — « Cami le Carmalin » (Pipeline en 10 Phases & État d'Avancement)

> **RÉFÉRENTIEL OFFICIEL :** Ce document synthétise la feuille de route consolidée du projet « Cami le Carmalin » ordonnée selon le Pipeline officiel en 10 phases, retraçant précisément ce qui a déjà été accompli (**FAIT**) et ce qui reste à exécuter.

---

## Table des matières

- **1. Phase 1 — Assainissement préalable du socle (« Socle sain »)** — *Portée : avancement des Jalons `S.1` à `S.3`*
- **2. Phase 2 — Cadrage stratégique et périmètre (`🔒 VERROUILLÉE`)** — *Portée : acquis de cadrage (« Cami le Carmalin », 56 Carnets, PWA hors-ligne)*
- **3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)** — *Portée : regroupements faits et approfondissement unitaire à terminer*
- **4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)** — *Portée : socle validé et schéma SQL / interfaces restants*
- **5. Phase 5 — Feuille de route globale des Jalons (Annexe 3)** — *Portée : enchaînement `E.1`–`E.6`, Lot Précurseur et acquis `E.2`*
- **6. Phase 6 — Découpage en lots du jalon actif** — *Portée : règle de séquencement DAG des lots*
- **7. Phase 7 — Préparation des ressources** — *Portée : prérequis techniques (Android, OPFS, clés, environnements)*
- **8. Phase 8 — Préparation du contexte & Rédaction des Prompts** — *Portée : prompts générés (`États personnalisés`, `Annuaire Email & .ics`)*
- **9. Phase 9 — Implémentation chirurgicale** — *Portée : avancement du code livré (`Prompts 1 à 6/11` États) et prochains lots*
- **10. Phase 10 — Validation, Verrouillage & Boucles de progression** — *Portée : chaîne de tests, recette humaine et publication GitHub*

---

## 1. Phase 1 — Assainissement préalable du socle existant (« Socle sain »)
- **1.1. Jalon S.1 :** Audit et correction des cas limites de calculs dans le domaine pur *(À venir)*.
- **1.2. Jalon S.2 :** Audit et renforcement du moteur de stockage et du coffre-fort chiffré *(À venir)*.
- **1.3. Jalon S.3 :** Élagage du code mort et retrait des boutons/onglets factices *(Partiellement fait en v1.8.0.6, à finaliser)*.

## 2. Phase 2 — Cadrage stratégique et périmètre de l'évolution (`🔒 VERROUILLÉE`)
- **2.1. FAIT :** Cadrage de l'identité cible « Cami le Carmalin », du vocable « Carnet », des 56 archétypes (`28 + 28`) et des 9 arbitrages structurants.
- **2.2. FAIT :** Abandon du monolithe HTML et adoption de la PWA 100 % hors-ligne + documentation HTML autonome (`v1.8.0.8`).

## 3. Phase 3 — Spécifications fonctionnelles détaillées (Annexe 1)
- **3.1. FAIT :** Formalisation des 56 archétypes de Carnets et des 7 regroupements documentés.
- **3.2. Approfondissement unitaire :** Rédaction des fiches individuelles et cas limites fonctionnels *(À finaliser avant verrouillage Phase 3)*.

## 4. Phase 4 — Spécifications techniques & Contrats d'architecture (Annexe 2)
- **4.1. FAIT :** Formalisation de l'architecture « App Mère + Satellites », de la base `SQLite-Wasm + OPFS`, du protocole `DeltaSync` et de l'encapsulation `.apk` Android.
- **4.2. Schéma & Contrats :** Rédaction complète du schéma relationnel SQL et des interfaces TypeScript de transition *(À finaliser)*.

## 5. Phase 5 — Feuille de route globale des Jalons d'Évolution (Annexe 3)
- **5.1. FAIT :** Validation de l'enchaînement séquentiel des jalons E.1 à E.6 et du Lot Précurseur Urgent.
- **5.2. FAIT :** Intégration du Jalon E.2 (Thème officiel « Léger », recueil `REGLES_UI.md`, exports HTML autonomes en `v1.8.0.8`).

## 6. Phase 6 — Découpage en lots du jalon actif
- **6.1. Séquencement :** Découpage séquentiel des jalons et lots en modules autonomes respectant le DAG (< 350 lignes par étape).

## 7. Phase 7 — Préparation des ressources
- **7.1. Prérequis :** Identification et configuration des prérequis externes (SDK Android, OPFS Worker, clés et environnements de test).

## 8. Phase 8 — Préparation du contexte & Rédaction des Prompts
- **8.1. FAIT :** Rédaction des 11 prompts d'exécution du module « États personnalisés » dans `/Module-Etats-personalisés-Nouveaux_Prompts.md`.
- **8.2. FAIT :** Rédaction des 7 prompts d'exécution du Lot Précurseur (*Annuaire Email & Passerelle `.ics`*) dans `/Nouveaux_Prompts.md`.

## 9. Phase 9 — Implémentation chirurgicale
- **9.1. FAIT :** Implémentation des **Prompts 1 à 6 / 11** du module « États personnalisés » (1–3/11 : socle modulaire, 7 statuts verrouillés, migration, récurrences, entrée menu ; **4–6/11 exécutés le 11/12/2026** : filtres/recherche/tri Domaine, stockage/ZIP/fusion 3-voies et couche UI Core `appStateStore.ts`).
- **9.2. Restant module États :** Implémentation des **Prompts 7 à 11 / 11** restants du module « États personnalisés ».
- **9.3. Lot Précurseur :** Implémentation des **Prompts 1 à 7** du Lot Précurseur (*Annuaire Email & Passerelle `.ics`*).
- **9.4. Jalons E :** Implémentation séquentielle des Jalons E.1 à E.6.

## 10. Phase 10 — Validation, Verrouillage & Boucles de progression
- **10.1. Vérification :** Exécution systématique de la chaîne de vérification (`npm run lint`, tests unitaires ciblés, `npm test`, build PWA et vérification des plafonds modulaires `architectureGuard.test.ts`).
- **10.2. Recette & Publication :** Recette fonctionnelle humaine, mise à jour documentaire, commit et push sur GitHub.
