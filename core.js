/* ============================================================
   core.js — logique des fichiers, sans interface
   ============================================================ */
(function (root) {
  "use strict";

  const DEFAULT_CATEGORIES = {
    Documents: "pdf doc docx xls xlsx ppt pptx txt csv odt ods odp rtf md json xml yaml yml log",
    Images: "jpg jpeg png gif bmp svg webp ico tiff tif raw heic avif",
    Vidéos: "mp4 mkv avi mov wmv flv webm m4v mpeg mpg 3gp",
    Musique: "mp3 wav flac aac ogg wma m4a opus aiff",
    Archives: "zip rar 7z tar gz bz2 xz iso",
    Exécutables: "exe msi dmg pkg deb rpm appimage bat sh cmd ps1",
    Code: "js ts jsx tsx html css php py java c cpp cs go rb rs swift kt vue svelte",
  };
  const OTHER = "Autres";
  const DUPLICATES_DIR = "Doublons";
  const CHUNK = 4 * 1024 * 1024;
  const MAX_DEPTH = 5;
  const TEMPORARY = /^~\$|\.(crdownload|part|partial|tmp|download|crswap)$/i;

  function defaultSettings() {
    return {
      byType: true,
      byDate: false,
      rename: true,
      duplicates: false,
      ignoreHidden: true,
      sound: true,
      categories: { ...DEFAULT_CATEGORIES },
      rules: [], // { contains, ext, minMo, folder }
    };
  }

  const parseExtensions = (text) =>
    String(text || "")
      .toLowerCase()
      .split(/[\s,;]+/)
      .map((e) => e.replace(/^\./, ""))
      .filter(Boolean);

  function extensionOf(name) {
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  }

  function categoryOf(ext, categories) {
    for (const [name, list] of Object.entries(categories)) {
      if (parseExtensions(list).includes(ext)) return name;
    }
    return OTHER;
  }

  // "Factures/{année}" → ["Factures", "2026"], ou null si le chemin est invalide
  function folderParts(path, lastModified) {
    const d = new Date(lastModified);
    const parts = String(path || "")
      .replace(/\{année\}/gi, String(d.getFullYear()))
      .replace(
        /\{mois\}/gi, // numéroté pour que les mois se trient dans l'ordre
        `${String(d.getMonth() + 1).padStart(2, "0")}-${d.toLocaleString("fr-FR", { month: "long" })}`,
      )
      .split(/[\\/]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const invalid = (p) =>
      p === "." || p === ".." || p.endsWith(".") || /[<>:"|?*\u0000-\u001f]/.test(p);
    return parts.length && !parts.some(invalid) ? parts : null;
  }

  // Une règle sans aucun critère ne s'applique à rien
  function ruleMatches(rule, file) {
    const contains = (rule.contains || "").trim().toLowerCase();
    const exts = parseExtensions(rule.ext);
    const min = Number(rule.minMo) || 0;
    if (!contains && !exts.length && !min) return false;
    return (
      (!contains || file.name.toLowerCase().includes(contains)) &&
      (!exts.length || exts.includes(extensionOf(file.name))) &&
      (!min || file.size >= min * 1024 * 1024)
    );
  }

  function destinationOf(file, settings) {
    for (const rule of settings.rules) {
      if (!ruleMatches(rule, file)) continue;
      const parts = folderParts(rule.folder, file.lastModified);
      if (parts) return parts;
    }
    const ext = extensionOf(file.name);
    const parts = settings.byType ? [categoryOf(ext, settings.categories)] : [];
    parts.push(ext || "sans_extension");
    if (settings.byDate)
      parts.push(...folderParts("{année}/{mois}", file.lastModified));
    return parts;
  }

  // Dossiers qui reçoivent déjà des fichiers rangés : on ne les parcourt pas
  function isSortedFolder(name, settings) {
    const lower = name.toLowerCase();
    const fixed = [...Object.keys(settings.categories), OTHER, DUPLICATES_DIR];
    if (fixed.some((n) => n.toLowerCase() === lower)) return true;
    if (!settings.byType) {
      const exts = Object.values(settings.categories).flatMap(parseExtensions);
      if (lower === "sans_extension" || exts.includes(lower)) return true;
    }
    return settings.rules.some((rule) => {
      const first = String(rule.folder).split(/[\\/]+/).map((p) => p.trim()).find(Boolean);
      if (!first) return false;
      const pattern = first
        .replace(/[.*+?^$()|[\]\\]/g, "\\$&")
        .replace(/\{année\}/gi, "\\d{4}")
        .replace(/\{mois\}/gi, "\\d{2}-\\p{L}+");
      try {
        return new RegExp(`^${pattern}$`, "iu").test(name);
      } catch {
        return first.toLowerCase() === lower;
      }
    });
  }

  async function listFolders(dir, settings) {
    const folders = [];
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== "directory" || name === "node_modules") continue;
      if (settings.ignoreHidden && name.startsWith(".")) continue;
      folders.push({ name, sorted: isSortedFolder(name, settings) });
    }
    return folders.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  // Fichiers de la racine, plus ceux des sous-dossiers de premier niveau inclus
  async function scan(base, ignoreHidden, include = new Set()) {
    const files = [];
    async function walk(dir, dirParts) {
      for await (const [name, handle] of dir.entries()) {
        if (ignoreHidden && name.startsWith(".")) continue;
        // un téléchargement ou un document en cours d'écriture ne se déplace pas
        if (handle.kind === "file" && TEMPORARY.test(name)) continue;
        if (handle.kind === "file") {
          const file = await handle.getFile();
          const path = [...dirParts, name].join("/");
          const { size, lastModified } = file;
          files.push({ path, dirParts, name, size, lastModified, file });
        } else if (
          name !== "node_modules" &&
          dirParts.length < MAX_DEPTH &&
          (dirParts.length || include.has(name))
        ) {
          await walk(handle, [...dirParts, name]);
        }
      }
    }
    await walk(base, []);
    return files.sort((a, b) => a.path.localeCompare(b.path, "fr"));
  }

  // Surveillance : un nouveau fichier n'est signalé qu'une fois stable
  // (même taille et même date sur deux observations successives).
  function createWatcher(files) {
    return { known: new Set(files.map((f) => f.path)), pending: new Map() };
  }

  function watchStep(watcher, files) {
    const present = new Set(files.map((f) => f.path));
    for (const path of watcher.known) if (!present.has(path)) watcher.known.delete(path);
    const pending = new Map();
    const ready = [];
    for (const f of files) {
      if (watcher.known.has(f.path) || !f.size) continue;
      const signature = `${f.size}:${f.lastModified}`;
      if (watcher.pending.get(f.path) === signature) {
        ready.push(f);
        watcher.known.add(f.path);
      } else pending.set(f.path, signature);
    }
    watcher.pending = pending;
    return ready;
  }

  // Empreinte par blocs : la mémoire utilisée ne dépend pas de la taille du fichier
  async function fingerprint(blob) {
    const digests = [];
    for (let at = 0; at < blob.size; at += CHUNK) {
      const bytes = await blob.slice(at, at + CHUNK).arrayBuffer();
      digests.push(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
    }
    const all = new Uint8Array(digests.length * 32);
    digests.forEach((d, i) => all.set(d, i * 32));
    const final = new Uint8Array(await crypto.subtle.digest("SHA-256", all));
    return Array.from(final, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Map chemin de la copie → chemin du fichier conservé (le plus ancien, puis le plus court)
  async function findDuplicates(files, onProgress) {
    const bySize = new Map();
    for (const f of files) {
      if (!f.size) continue;
      if (!bySize.has(f.size)) bySize.set(f.size, []);
      bySize.get(f.size).push(f);
    }
    const candidates = [...bySize.values()].filter((g) => g.length > 1);
    const total = candidates.reduce((n, g) => n + g.length, 0);
    const copies = new Map();
    let done = 0;
    for (const group of candidates) {
      const seen = new Map();
      group.sort(
        (a, b) => a.lastModified - b.lastModified || a.path.length - b.path.length,
      );
      for (const f of group) {
        onProgress?.(++done, total, f.name);
        let print;
        try {
          print = await fingerprint(f.file);
        } catch {
          continue; // illisible : on ne le déclare pas en double
        }
        if (seen.has(print)) copies.set(f.path, seen.get(print));
        else seen.set(print, f.path);
      }
    }
    return copies;
  }

  async function entryExists(dir, name) {
    try {
      await dir.getFileHandle(name);
      return true;
    } catch (err) {
      if (err.name === "NotFoundError") return false;
      if (err.name === "TypeMismatchError") return true; // un dossier porte ce nom
      throw err; // dans le doute, ne rien écrire
    }
  }

  async function freeName(dir, name) {
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let candidate = name;
    for (let i = 1; await entryExists(dir, candidate); i++)
      candidate = `${base} (${i})${ext}`;
    return candidate;
  }

  // Copie, vérifie, puis supprime l'original. N'écrase jamais.
  // Retourne null si le nom est pris et que le renommage est refusé.
  async function moveFile(fromDir, fromName, toDir, toName, rename) {
    const source = await (await fromDir.getFileHandle(fromName)).getFile();
    let name = toName;
    if (await entryExists(toDir, name)) {
      if (!rename) return null;
      name = await freeName(toDir, toName);
    }
    const target = await toDir.getFileHandle(name, { create: true });
    let copy;
    try {
      const writable = await target.createWritable();
      await source.stream().pipeTo(writable);
      copy = await target.getFile();
      if (copy.size !== source.size) throw new Error("Copie incomplète");
    } catch (err) {
      await toDir.removeEntry(name).catch(() => {});
      throw err;
    }
    try {
      await fromDir.removeEntry(fromName);
    } catch (err) {
      // L'original est toujours là : on retire la copie. S'il a disparu, on la garde.
      if (await entryExists(fromDir, fromName))
        await toDir.removeEntry(name).catch(() => {});
      throw err;
    }
    return { name, size: copy.size, lastModified: copy.lastModified };
  }

  // Sans créer : lève NotFoundError si un dossier a disparu
  async function findDir(base, parts) {
    let dir = base;
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return dir;
  }

  async function openDir(base, parts, created) {
    let dir = base;
    for (let i = 0; i < parts.length; i++) {
      try {
        dir = await dir.getDirectoryHandle(parts[i]);
      } catch (err) {
        if (err.name !== "NotFoundError") throw err;
        dir = await dir.getDirectoryHandle(parts[i], { create: true });
        created?.push(parts.slice(0, i + 1));
      }
    }
    return dir;
  }

  // plan : [{ path, dirParts, name, size, lastModified, parts }] validé par l'utilisateur.
  // Le journal est rempli au fil de l'eau, pour rester annulable en cas d'arrêt.
  async function organise(base, plan, rename, journal, onStep) {
    let done = 0;
    for (const item of plan) {
      onStep?.(done++, plan.length, item.path);
      try {
        const source = await findDir(base, item.dirParts);
        const now = await (await source.getFileHandle(item.name)).getFile();
        if (now.size !== item.size || now.lastModified !== item.lastModified) {
          journal.skipped.push({ name: item.path, why: "modifié depuis l'aperçu" });
          continue;
        }
        const dir = await openDir(base, item.parts, journal.createdDirs);
        const moved = await moveFile(source, item.name, dir, item.name, rename);
        if (!moved) {
          journal.skipped.push({ name: item.path, why: "nom déjà pris" });
          continue;
        }
        journal.moves.push({ from: item.name, fromParts: item.dirParts, parts: item.parts, ...moved });
      } catch (err) {
        journal.errors.push({ name: item.path, why: err.message });
      }
      await onStep?.(done, plan.length, item.path, journal);
    }
    return journal;
  }

  // Remet chaque fichier à sa place. Un fichier modifié ou un nom repris reste où il est.
  async function undo(base, journal, onStep) {
    const problems = [];
    const pending = journal.moves.filter((m) => !m.undone);
    let done = 0;
    for (const move of [...pending].reverse()) {
      onStep?.(done++, pending.length, move.name);
      try {
        const dir = await findDir(base, move.parts);
        const now = await (await dir.getFileHandle(move.name)).getFile();
        if (now.size !== move.size || now.lastModified !== move.lastModified) {
          problems.push({ name: move.name, why: "modifié depuis le rangement" });
          continue;
        }
        // les journaux de la version 2.0 n'ont pas fromParts : racine
        const origin = await findDir(base, move.fromParts ?? []);
        if (!(await moveFile(dir, move.name, origin, move.from, false))) {
          problems.push({ name: move.from, why: "un fichier porte déjà ce nom" });
          continue;
        }
        move.undone = true;
      } catch (err) {
        problems.push({
          name: move.name,
          why: err.name === "NotFoundError" ? "introuvable" : err.message,
        });
      }
    }
    // Dossiers créés par l'application, du plus profond au moins profond.
    // removeEntry (non récursif) refuse un dossier qui n'est pas vide.
    for (const parts of [...journal.createdDirs].sort((a, b) => b.length - a.length)) {
      try {
        let dir = base;
        for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
        await dir.removeEntry(parts[parts.length - 1]);
      } catch {
        /* non vide ou déjà supprimé */
      }
    }
    return problems;
  }

  // Stockage IndexedDB, avec repli en mémoire s'il est indisponible
  function createStore(dbName) {
    const memory = new Map();
    let dbPromise;
    const open = () =>
      (dbPromise ??= new Promise((resolve, reject) => {
        const req = root.indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => req.result.createObjectStore("kv");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }));
    const run = async (mode, action) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", mode);
        const req = action(tx.objectStore("kv"));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    };
    const store = {
      persistent: !!root.indexedDB,
      async get(key) {
        try {
          if (store.persistent) return await run("readonly", (s) => s.get(key));
        } catch {
          store.persistent = false;
        }
        return memory.get(key);
      },
      async set(key, value) {
        memory.set(key, value);
        try {
          if (store.persistent) await run("readwrite", (s) => s.put(value, key));
        } catch {
          store.persistent = false;
        }
      },
    };
    return store;
  }

  root.Core = {
    DEFAULT_CATEGORIES,
    OTHER,
    DUPLICATES_DIR,
    defaultSettings,
    parseExtensions,
    extensionOf,
    categoryOf,
    folderParts,
    destinationOf,
    scan,
    findDuplicates,
    isSortedFolder,
    listFolders,
    createWatcher,
    watchStep,
    moveFile,
    organise,
    undo,
    createStore,
  };
})(globalThis);
