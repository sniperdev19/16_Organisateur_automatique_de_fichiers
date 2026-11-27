# 📂 Organisateur automatique de fichiers

> Projet 16 / 30 — **30 jours, 30 projets** — version 2.2.0

Application web qui range les fichiers d'un dossier local, directement depuis le navigateur. Vous voyez le plan avant tout déplacement, et chaque rangement peut être annulé.

## Fonctionnalités

- **Plan avant action** : les fichiers sont présentés par dossier de destination, et chacun peut être décoché
- **Annulation** : les fichiers reviennent à leur place, et les dossiers créés par l'application sont retirés s'ils sont vides
- **Historique conservé** : les 50 derniers rangements restent disponibles après rechargement
- **Règles personnelles** : selon le nom, l'extension ou la taille, avec `{année}` et `{mois}` dans le dossier cible
- **Catégories modifiables** : les extensions de chaque catégorie sont éditables
- **Doublons** (option) : les copies au contenu identique vont dans `Doublons/`, rien n'est supprimé
- **Sous-dossiers** : cochez ceux à ranger aussi (aucun par défaut, jusqu'à 5 niveaux)
- **Glisser-déposer** d'un dossier sur la page
- **Surveillance** : les nouveaux fichiers sont ajoutés au plan et signalés, sans être déplacés
- **Mois triables** : `{mois}` et le tri par date donnent `06-juin`
- **Thème clair ou sombre** selon le réglage du système
- **Aucun écrasement** : en cas de nom déjà pris, le fichier est renommé (`fichier (1).pdf`) ou laissé en place

## Utilisation

Navigateur requis : **Google Chrome ou Microsoft Edge**.

1. Ouvrir `index.html`, ou passer par un serveur local (WAMP)
2. Cliquer sur **Choisir un dossier**
3. Vérifier le plan et décocher ce qui doit rester
4. Cliquer sur **Ranger**

Après un rechargement, **Reprendre** redemande l'accès au dernier dossier.

## Limites

- Les dossiers de destination (catégories, `Autres`, `Doublons`, dossiers des règles) ne sont pas parcourus
- Un sous-dossier vidé par un rangement est conservé
- Les fichiers temporaires (`.crdownload`, `.part`, `.partial`, `.tmp`, `.download`, `.crswap`, `~$…`) sont toujours ignorés
- La surveillance vérifie le dossier toutes les 10 secondes, s'arrête à la fermeture de l'onglet et peut être ralentie par le navigateur en arrière-plan
- Les anciens dossiers de mois sans numéro (`juin`) ne sont pas réutilisés
- Si l'onglet est fermé brutalement pendant un rangement, les derniers déplacements (environ une demi-seconde) peuvent manquer à l'historique
- Les déplacements se font par copie puis suppression : la date de modification change, même après une annulation
- Un fichier modifié après son rangement n'est pas remis en place par l'annulation
- L'historique est lié à ce navigateur. L'effacer, ou effacer les données du site, retire la possibilité d'annuler
- Les extensions des catégories sont modifiables, mais on ne peut ni ajouter ni renommer une catégorie (utiliser une règle)

## Structure

```
index.html   — interface
styles.css   — apparence
core.js      — logique des fichiers (plan, déplacement, annulation, doublons, stockage)
app.js       — interactions
```

Tout se passe localement : aucun fichier n'est envoyé à un serveur. Les polices sont chargées depuis Google Fonts.
