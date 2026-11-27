# Plan : page de statistiques

Statut : **réalisé** le 27/11/2026. Chiffres de `GET /triage/stats` vérifiés contre un recalcul indépendant (SQLite + tickets.json) en dev et en prod, pour les trois filtres de mode ; écran vérifié en thème sombre et clair, au survol, au focus clavier et sur téléphone ; déployé. Constat en route : le quota gratuit de Gemini (15 requêtes par minute) a refusé 73 tickets sur 94 lors du remplissage de la base de dev. Corrigé ensuite : régulation du débit (`GEMINI_RPM`, 15 par défaut) et nouvelles tentatives sur 429 dans `gemini()` ; 0 erreur sur 34 tickets en dev et 20 en prod.

Les plans précédents (API, LLM, analyse en lot, VM, Terraform, base SQLite, frontend React) sont réalisés et figurent dans l'historique git.

## Objectif

Un quatrième écran, **Statistiques**, dans le frontend React. Il résume ce que contient la base des analyses : avancement, sévérités, comparaison des modèles, et cohérence avec la nature des tickets.

Les statistiques portent sur la base de l'environnement consulté : le dev (ton PC) ou la prod (la VM).

## Contenu proposé

Toutes les statistiques utilisent **la dernière analyse de chaque ticket**, par modèle et par mode, et peuvent être filtrées par mode (rapide, complet ou les deux).

| Bloc | Ce qu'il montre | Pourquoi |
|---|---|---|
| **Chiffres clés** | Tickets analysés sur 500 (au moins un modèle), nombre total d'analyses, part HIGH, durée moyenne d'une analyse | Vue d'ensemble en un coup d'œil |
| **Avancement par modèle** | Pour chaque modèle et mode : tickets analysés sur 500, barre de progression | Savoir ce qu'il reste à analyser |
| **Répartition des sévérités par modèle** | Barre empilée HIGH / MEDIUM / LOW / INCERTITUDE / NON RECONNUE par modèle | Voir si un modèle alarme trop (phi4 classe presque tout en HIGH) |
| **Sévérité par catégorie de ticket** | Pour chaque catégorie (Brute force RDP, Phishing cliqué, Faux positif…) : répartition des sévérités | Vérifier que le classement a du sens (un C2 beaconing devrait être HIGH) |
| **Faux positifs connus** | Parmi les 100 tickets marqués « autorisé par la DSI » (`whitelisted_by_dsi`), combien sont classés HIGH par chaque modèle | Mesurer les fausses alertes : un vrai indicateur de qualité pour un SOC |
| **Accord entre modèles** | Sur les tickets analysés par plusieurs modèles (même mode) : pourcentage où ils donnent la même sévérité, avec un tableau croisé (ex. gemini HIGH / phi4 MEDIUM) | Comparer les modèles sur les mêmes tickets |
| **Vitesse** | Durée moyenne par ticket, par modèle et par mode | Choisir le bon modèle selon le volume |

## Réalisation

### 1. API : `GET /triage/stats?mode=…`

- Les calculs sont faits côté serveur, dans `api/stats.py`. Ils croisent la base et `data/tickets.json` pour retrouver la catégorie et le marqueur « autorisé par la DSI ».
- L'endpoint renvoie un seul objet JSON avec tous les blocs ci-dessus.
- Le frontend n'a pas à recalculer quoi que ce soit, et les chiffres restent identiques quel que soit l'écran.

### 2. Frontend : onglet « Statistiques »

- Un nouvel écran `components/Stats.tsx` avec des **graphiques simples en SVG et CSS, sans nouvelle bibliothèque** : barres de progression, barres empilées, tableau croisé coloré. Couleurs des sévérités identiques au reste de l'application, en thème clair comme en sombre, avec les valeurs affichées et une légende.
- Un filtre de mode et un bouton « Actualiser ».
- L'écran se recharge à chaque fois qu'on l'affiche.

### 3. Vérifications

- Les chiffres de l'API sont comparés à un calcul indépendant fait directement sur la base, en dev.
- Affichage vérifié en dev, en thème sombre, et sur une largeur de téléphone.
- Déploiement par `terraform apply`, puis vérification en prod, qui a 30 analyses phi4 et 4 analyses gemini.

### 4. Finaliser

- Mettre à jour `CLAUDE.md` et le README du frontend.
- Pas de commit automatique : il sera proposé à la fin.

## Point d'attention

Les statistiques ne valent que par le nombre de tickets analysés. Aujourd'hui, la prod n'a que 34 analyses et le dev 11. Pour des chiffres parlants, notamment l'accord entre modèles et les faux positifs, il faudra analyser davantage de tickets avec plusieurs modèles. En mode rapide, Gemini analyse 500 tickets en quelques minutes.
