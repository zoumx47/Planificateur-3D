# Atelier Plan 7.16

Éditeur de plans 2D et 3D, avec catalogue de produits et estimation du budget.
Au premier lancement, l’éditeur ouvre un projet vierge. Les projets sont enregistrés dans le navigateur.

## Lancer l’atelier

Prérequis Python 3 et Node.js 22 ou plus récent.

```sh
npm run build
npm run dev
```

Ouvre l’adresse affichée dans le terminal. La compilation produit aussi
`dist/client/index.html`, que tu peux ouvrir directement pour travailler hors ligne.
L’actualisation des prix utilise le serveur local et exige une connexion Internet
et un lien marchand pris en charge.

## Catalogue et plan

Dans Catalogue, utilise **Ajouter un produit** pour importer une image de texture
ou un modèle 3D GLB, glTF ou Wavefront OBJ avec ses matériaux et images. Une forme 3D intégrée est aussi disponible.
Renseigne la description, les dimensions ou la taille du motif et les informations
de prix disponibles. Le bouton corbeille d’une fiche la retire des listes de choix.
Les éléments déjà posés et leurs fiches restent disponibles dans le projet.

La corbeille à côté de **Projet** vide tous les étages du projet actif après
trois confirmations. L’action peut être annulée dans l’éditeur.

## Vérification

```sh
npm run build
npm test
```
