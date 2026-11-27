# Plan : refonte UX/UI premium du frontend

Statut : **réalisé** le 27/11/2026 (direction « Poste de veille » choisie).

Les plans précédents (API, LLM, VM, Terraform, base SQLite, frontend React, statistiques, quota Gemini, séparation backend/frontend) sont réalisés et figurent dans l'historique git.

**Skills utilisés** (plugins officiels Anthropic) :
- `frontend-design` : direction artistique ;
- `design-critique` : critique de l'interface actuelle ;
- `accessibility-review` : audit WCAG 2.1 AA à la fin ;
- `ux-copy` : textes de l'interface ;
- `dataviz` (déjà présent) : graphiques.

---

## 1. Critique de l'interface actuelle (design-critique)

### Impression générale

L'interface est propre et fonctionnelle, mais **générique**. Elle reprend le « kit de cartes SaaS » que `frontend-design` liste parmi les rendus par défaut des IA à éviter : des cartes arrondies identiques, la même ombre partout, et des libellés joints par des points médians (« gemini · rapide »). Surtout, elle ne répond pas à la première question d'un analyste SOC : **« qu'est-ce que je dois traiter maintenant ? »**

### Utilisabilité

| Constat | Gravité | Recommandation |
|---|---|---|
| L'écran d'accueil est un chat vide : rien ne montre les tickets graves ni l'avancement | 🔴 Critique | Un écran d'accueil « Tri » centré sur ce qui demande une action |
| L'analyse en lot répète les mêmes réglages sur 3 cartes, avec 6 compteurs à zéro avant tout lancement | 🟡 Modéré | Une seule barre de lancement (modèle, mode, nombre), puis le suivi |
| Le chat a un état vide d'une ligne, sans exemple, et le choix du modèle est isolé en haut à gauche | 🟡 Modéré | Des exemples d'alertes cliquables ; le choix du modèle intégré à la zone de saisie |
| L'historique ne permet pas de filtrer par sévérité, et le détail n'affiche que la réponse, sans le ticket | 🟡 Modéré | Des filtres par sévérité ; un panneau latéral avec le contenu du ticket et la réponse |
| Le jargon interne apparaît : « mode rapide/complet », « NON RECONNUE », « Statut : pas lancée » | 🟢 Mineur | Des libellés orientés utilisateur (voir § 4) |

### Hiérarchie visuelle

- Ce qui attire l'œil en premier, c'est le bouton bleu du modèle sélectionné, et non l'information utile.
- Les écrans ont tous le même poids : titre, paragraphe, cartes. Rien n'est mis en avant.
- Beaucoup de textes font 11 à 13 px en gris, ce qui rend la lecture fatigante sur de longues sessions.

### Cohérence

| Élément | Problème | Recommandation |
|---|---|---|
| Couleurs de sévérité | badges du tableau (`--high`…) et barres des statistiques (`--fill-HIGH`…) utilisent deux palettes différentes | Une seule échelle de sévérité, déclinée en fond et en texte |
| Boutons | trois styles (bleu plein, rouge, contour) sans logique d'importance | Un bouton principal par écran, les autres discrets |
| Typographie | uniquement la police système, sans échelle définie | Deux familles choisies et une échelle typographique |

### Accessibilité (contrastes mesurés)

| Élément | Ratio | Exigé | Résultat |
|---|---|---|---|
| Sombre : texte blanc sur bouton bleu `#6b8cff` | 3,08 | 4,5 | ❌ |
| Clair : texte secondaire `#6b7385` sur fond `#f6f7f9` | 4,44 | 4,5 | ❌ |
| Clair : badge MEDIUM `#d98a1f` sur blanc | 2,76 | 4,5 | ❌ |
| Clair : badge LOW `#2f9a5e` sur blanc | 3,56 | 4,5 | ❌ |
| Sombre : texte secondaire sur fond | 5,93 | 4,5 | ✅ |

- **Cibles tactiles :** plusieurs boutons et onglets font moins de 44 px de haut.
- **Lecture :** il y a beaucoup de textes de 11 à 12 px.

### Ce qui fonctionne bien

- Le thème clair et sombre est suivi automatiquement.
- Les graphiques des statistiques ont une légende et une vue tableau.
- Le focus clavier fonctionne sur les éléments des graphiques.
- Garder les écrans montés évite de perdre la conversation.

### Priorités

1. **Un écran d'accueil « Tri »** qui montre ce qui demande une action : c'est le cœur du métier SOC.
2. **Une identité visuelle propre** (palette, typographie, échelle), à la place du kit générique.
3. **Corriger les contrastes et la taille des cibles** : c'est le minimum pour une interface utilisée toute la journée.

---

## 2. Direction artistique proposée : « Poste de veille de nuit »

**Sujet :** la console de tri d'un SOC de PME (500 postes, 2 analystes). Les sessions sont longues, souvent en horaires décalés et en salle peu éclairée. **La tâche principale : décider vite quoi traiter en premier.**

**Le vocabulaire du métier** a inspiré les choix. Un poste de veille, c'est un écran calme et sombre, sur lequel ne s'allume que ce qui doit attirer l'attention, comme un voyant ambre sur un pupitre. L'interface reprend ce principe : **un fond bleu nuit apaisé, et une seule couleur d'accent, l'ambre**, réservée à l'action et à l'attention. Les couleurs de sévérité restent réservées à la sévérité. Ce n'est ni le cliché « hacker » noir et vert acide, ni le kit SaaS.

### Couleurs (validées : tous les textes ≥ 4,5:1)

| Rôle | Sombre (par défaut) | Clair |
|---|---|---|
| Fond « nuit » | `#0E1620` | `#EEF2F4` |
| Surface « ardoise » | `#16212D` | `#FFFFFF` |
| Texte « givre » | `#E6ECEF` (13,7:1) | `#13202B` (14,7:1) |
| Texte secondaire « lichen » | `#9FB0BC` (7,3:1) | `#4E6170` (6,4:1) |
| Accent « ambre signal » : action principale, focus, voyant | `#E8A33D` (texte nuit dessus : 8,4:1) | `#A35F00` (texte blanc dessus : 5,0:1) |

**Sévérités** : la palette de statut déjà validée pour les graphiques, déclinée en version texte lisible :

| Sévérité | Remplissage | Texte, thème sombre | Texte, thème clair |
|---|---|---|---|
| HIGH | `#D03B3B` | `#FF8A8A` (7,2:1) | `#B42318` (6,6:1) |
| MEDIUM | `#FAB219` | `#F7C04A` (9,8:1) | `#8A5A00` (5,9:1) |
| LOW | `#0CA30C` | `#5FD07A` (8,4:1) | `#1F7A35` (5,4:1) |

Pas de dégradés décoratifs. Les surfaces se distinguent par une légère différence de teinte et des filets fins, pas par des ombres identiques partout.

### Typographie (hébergée localement avec `@fontsource`, sans appel à Google Fonts)

- **Schibsted Grotesk** (variable) pour les titres et les chiffres clés : une grotesque de presse, nette et affirmée, qui porte la personnalité.
- **IBM Plex Sans** (variable) pour le texte et les tableaux : conçue pour des interfaces techniques, très lisible en petite taille, avec des chiffres tabulaires pour les identifiants et les durées.
- **Échelle :** 13 / 15 / 17 / 21 / 28 / 40 px. Corps de texte à 15 px minimum, lignes de 80 caractères maximum, aucun libellé en capitales.

### Mise en page

**Le principe :** une colonne de navigation fixe à gauche, et à droite un espace de travail qui donne toujours la priorité à ce qui demande une action.

```
┌────────────┬──────────────────────────────────────────────────────────┐
│ Assistant  │  Tri                                                     │
│ SOC        │  12 tickets graves à traiter        ●●●○○ 64 / 500 triés │
│            │  ────────────────────────────────────────────────────── │
│ ▸ Tri      │  ┌ Lancer un tri ───────────────────────────────────┐   │
│   Assistant│  │ Modèle [Gemini, cloud ▾]  Détail [Sévérité seule ▾] │ │
│   Historique│ │ Tickets [ 50 ]  ☑ Passer ceux déjà triés  [Lancer]│   │
│   Tableau  │  └───────────────────────────────────────────────────┘   │
│   de bord  │  ▓▓▓▓▓▓▓▓░░░░  32 / 50 · reste ~2 min       [Arrêter]   │
│            │                                                          │
│ ○ Gemini   │  À traiter en priorité                                   │
│ ○ phi4     │  ┌──────────────────────────────────────────────────┐   │
│ ○ qwen     │  │ HIGH  TKT-0042  Brute force RDP  SRV-FILE01  14:36│   │
│ (état des  │  │ HIGH  TKT-0017  C2 beaconing     PC-RH-04    14:31│   │
│  modèles)  │  │ …                                                 │   │
└────────────┴──────────────────────────────────────────────────────────┘
```

- **Tri (nouvel écran d'accueil) :** en tête, le nombre de tickets graves à traiter et l'avancement global. En dessous, une seule barre « Lancer un tri », puis le suivi en direct, puis la liste **« À traiter en priorité »** (les HIGH les plus récents). Un clic sur un ticket ouvre son détail.
- **Assistant (le chat) :** une conversation centrée, sur 760 px de large. L'état vide propose 3 exemples d'alertes cliquables. Le modèle se choisit dans la barre de saisie, avec une mention « cloud » ou « local ».
- **Historique :** des puces de filtre par sévérité, des filtres par modèle et par profondeur d'analyse. Une ligne ouvre un **panneau latéral** avec le contenu complet du ticket (événement, hôte, source, champs) et la réponse du modèle. Une analyse « sévérité seule » l'indique clairement, sans laisser croire à un texte coupé.
- **Tableau de bord :** les statistiques actuelles, restylées avec la nouvelle identité. Les blocs et la logique ne changent pas.
- **Colonne de gauche :** la navigation, plus un voyant par modèle (disponible / indisponible) alimenté par l'API.
- **Sur téléphone :** la colonne devient une barre d'onglets en bas de l'écran.

### Principes

1. **Le calme, sauf l'essentiel :** l'ambre et les couleurs de sévérité sont les seuls éléments vifs de l'écran.
2. **Une seule animation orchestrée :** quand un tri se termine, les nouveaux tickets graves apparaissent dans « À traiter en priorité ». Les autres animations sont limitées aux réponses à une action (ouverture du panneau, envoi d'un message). Le réglage « réduire les animations » du système est respecté.
3. **Chaque élément de structure porte une information :** pas de sur-titres, pas de numérotation décorative, pas de flèches ajoutées aux boutons.
4. **Plafond de qualité :** affichage adapté au téléphone, focus clavier visible (anneau ambre), cibles d'au moins 44 px, contrastes ≥ 4,5:1, mise en page qui tient à 200 % de zoom.

### Revue contre les rendus « par défaut » (frontend-design)

| Rendu par défaut à éviter | Dans ce plan |
|---|---|
| Kit de cartes SaaS (mêmes cartes, même rayon, même ombre) | Évité : surfaces différenciées par la teinte et des filets, un seul conteneur encadré par écran (la barre de lancement) |
| Fond quasi noir + accent vert acide | Évité : bleu nuit teinté, accent ambre |
| Points médians pour joindre des informations (« A · B ») | Supprimés : colonnes, libellés séparés |
| Sur-titres en capitales, police monospace pour les petites données | Évités : chiffres tabulaires en IBM Plex Sans |
| Gros chiffre + petit libellé en héros | Le héros est une **phrase d'action** (« 12 tickets graves à traiter »), pas un indicateur décoratif |

---

## 3. Changements côté API (petits, nécessaires au nouvel écran Tri)

- `GET /api/triage/analyses` : nouveau filtre **`severity`**, pour les puces de l'historique et la liste « À traiter en priorité ».
- **`GET /api/tickets/{id}`** : contenu d'un ticket, pour le panneau de détail.
- **`GET /api/providers/status`** : disponibilité de chaque modèle (Ollama joignable, clé Gemini présente), pour les voyants. Le contrôle est léger et ne lance aucun appel facturé.

## 4. Textes (ux-copy)

| Aujourd'hui | Demain |
|---|---|
| Analyse des tickets / Résultats / Statistiques | **Tri** / **Historique** / **Tableau de bord** |
| Mode « rapide » / « complet » | « **Sévérité seule** » / « **Analyse détaillée** » |
| « ignorer les déjà analysés » | « **Passer les tickets déjà triés** » |
| Analyser / Relancer | « **Lancer le tri** » (le toast de fin dit « Tri terminé ») |
| NON RECONNUE | « **Réponse illisible** », avec une infobulle d'explication |
| Erreur brute de l'API | Ce qui s'est passé, pourquoi, que faire (ex. « Gemini a atteint son quota. Réessayez dans une minute ou choisissez un modèle local. ») |
| « Aucune analyse ne correspond. » | « Aucun ticket trié avec ces filtres. Lancez un tri depuis l'écran Tri. » |

## 5. Réalisation

1. **Base :**
   - polices `@fontsource` ;
   - jetons de design (couleurs, typographie, espacements, rayons) en variables CSS, pour le clair et le sombre ;
   - échelle de sévérité unique ;
   - composants de base (bouton, champ, puce, badge, panneau latéral), avec les états focus, survol, désactivé et chargement.
2. **Structure :** colonne de navigation, barre du bas sur téléphone, routage par onglets conservé (écrans montés).
3. **Écrans, dans l'ordre :** Tri (nouveau), Assistant, Historique (avec le panneau latéral), Tableau de bord.
4. **API :** les trois petits ajouts du § 3, avec leurs tests.
5. **Vérification :**
   - captures de chaque écran en clair, en sombre et sur téléphone, avec une autocritique à chaque étape ;
   - **audit `accessibility-review`** (WCAG 2.1 AA) : contrastes, clavier, lecteur d'écran, zoom à 200 % ;
   - corrections ;
   - `npm run build` et `npm run lint` sans avertissement.
6. Déploiement par `terraform apply` (seul le frontend sera reconstruit, plus l'API pour le § 3), vérification en prod, puis mise à jour de la documentation. Pas de commit automatique.

## Choix à valider

- **La direction « Poste de veille de nuit »** (bleu nuit, accent ambre, Schibsted Grotesk + IBM Plex Sans). Une alternative possible : **« Registre clair »**, une interface claire par défaut, plus éditoriale et dense, pensée pour le travail de jour et l'impression de rapports.
- **Le nouvel écran d'accueil « Tri »**, qui remplace le chat comme premier écran.
