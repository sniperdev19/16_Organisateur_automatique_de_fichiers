# 📂 Organisateur automatique de fichiers

> Projet 16 / 30 — **30 jours, 30 projets**

Application web qui analyse un dossier de votre système et organise automatiquement les fichiers en sous-dossiers par catégorie et par extension, directement depuis le navigateur.

## ✨ Fonctionnalités

- **Analyse réelle** — Scanne les fichiers d'un dossier local via la File System Access API
- **Organisation automatique** — Crée des sous-dossiers par catégorie puis par extension :
  ```
  Dossier/
  ├── Documents/
  │   ├── pdf/
  │   ├── docx/
  │   └── xml/
  ├── Images/
  │   ├── jpg/
  │   └── png/
  ├── Vidéos/
  │   └── mp4/
  ├── Musique/
  ├── Archives/
  ├── Exécutables/
  ├── Code/
  └── Autres/
  ```
- **Arborescence prévisuelle** — Affiche la destination exacte de chaque fichier avant l'organisation
- **Gestion des conflits** — Renommage automatique si un fichier du même nom existe déjà (`fichier (1).pdf`)
- **Sous-dossiers par date** — Option pour créer `catégorie/extension/2024/janvier/`
- **Mode simulation** — Prévisualise l'organisation sans déplacer aucun fichier
- **Historique complet** — Toutes les opérations sont enregistrées
- **Règles personnalisables** — Activer/désactiver le tri par type, par date, le renommage, la gestion des doublons

---

## 📁 Structure du projet

```
16_Organisateur_automatique_de_fichiers/
├── index.html   — Interface complète (6 pages)
├── styles.css   — Design moderne (sidebar, cards, toggles)
├── app.js       — Logique d'organisation (File System Access API)
└── README.md
```

---

## 🚀 Installation & Utilisation

### Prérequis

> **Navigateur requis : Google Chrome ou Microsoft Edge**
> Firefox ne supporte pas la File System Access API avec accès en écriture.

### Lancement

1. Ouvrir `index.html` dans Chrome ou Edge*(ou via un serveur local, ex: WAMP à `http://localhost/PROJETS/...`)*
2. Cliquer sur **Analyser un dossier** pour choisir un dossier sur votre machine
3. Vérifier la liste des fichiers détectés et leur destination dans la page **Analyse**
4. Cliquer sur **Lancer l'organisation** — le navigateur demande la confirmation d'accès en écriture

### Options

| Option                       | Description                                    |
| ---------------------------- | ---------------------------------------------- |
| Trier par type de fichier    | Active la création de dossiers par catégorie |
| Déplacer par date           | Ajoute des sous-dossiers `année/mois`       |
| Renommer intelligemment      | Évite les conflits de nom automatiquement     |
| Gérer les doublons          | Détecte et gère les fichiers en double       |
| Ignorer les fichiers cachés | Ignore les fichiers commençant par `.`      |
| Mode simulation              | Analyse sans déplacer aucun fichier           |

---

## 🗂️ Catégories & extensions reconnues

| Catégorie        | Extensions                                                           |
| ----------------- | -------------------------------------------------------------------- |
| 📄 Documents      | pdf, doc, docx, xls, xlsx, ppt, pptx, txt, csv, json, xml, md, log… |
| 🖼️ Images       | jpg, jpeg, png, gif, bmp, svg, webp, ico, tiff, raw, heic…          |
| 🎬 Vidéos        | mp4, mkv, avi, mov, wmv, flv, webm, m4v…                            |
| 🎵 Musique        | mp3, wav, flac, aac, ogg, wma, m4a, opus…                           |
| 🗜️ Archives     | zip, rar, 7z, tar, gz, bz2, xz, iso                                  |
| ⚙️ Exécutables | exe, msi, dmg, bat, sh, cmd, ps1…                                   |
| 💻 Code           | js, ts, html, css, php, py, java, c, cpp, go, rb…                   |
| 📦 Autres         | Tout ce qui ne correspond à aucune catégorie                       |

---

## 🔒 Sécurité & confidentialité

- Aucune donnée n'est envoyée sur un serveur — tout se passe **localement dans le navigateur**
- Le navigateur demande une confirmation explicite avant tout accès en écriture au système de fichiers
- Les fichiers sont copiés puis l'original est supprimé (pas de perte si la copie échoue)

---

## 🛠️ Technologies utilisées

- **HTML5 / CSS3 / JavaScript** — Vanilla, aucune dépendance
- **File System Access API** — Accès natif au système de fichiers local
- **Web Audio API** — Son de notification à la fin de l'organisation
- **Google Fonts** — Police Inter

---

## 📅 Projet

**30 jours, 30 projets** — Un projet web complet par jour pendant 30 jours.
Projet n°16 — Mai 2026
