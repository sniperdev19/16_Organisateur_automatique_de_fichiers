/* ============================================================
   ORGANISATEUR AUTOMATIQUE DE FICHIERS — app.js
   Utilise la File System Access API (Chrome/Edge requis)
   ============================================================ */

// ── CATÉGORIES & EXTENSIONS ──────────────────────────────────
const CATEGORIES = {
  Documents: {
    icon: "📄",
    color: "#3B82F6",
    bg: "#EFF6FF",
    extensions: [
      "pdf",
      "doc",
      "docx",
      "xls",
      "xlsx",
      "ppt",
      "pptx",
      "txt",
      "csv",
      "odt",
      "ods",
      "odp",
      "rtf",
      "md",
      "json",
      "xml",
      "yaml",
      "yml",
      "log",
    ],
  },
  Images: {
    icon: "🖼️",
    color: "#22C55E",
    bg: "#F0FDF4",
    extensions: [
      "jpg",
      "jpeg",
      "png",
      "gif",
      "bmp",
      "svg",
      "webp",
      "ico",
      "tiff",
      "tif",
      "raw",
      "heic",
      "avif",
    ],
  },
  Vidéos: {
    icon: "🎬",
    color: "#F97316",
    bg: "#FFF7ED",
    extensions: [
      "mp4",
      "mkv",
      "avi",
      "mov",
      "wmv",
      "flv",
      "webm",
      "m4v",
      "mpeg",
      "mpg",
      "3gp",
    ],
  },
  Musique: {
    icon: "🎵",
    color: "#A855F7",
    bg: "#FAF5FF",
    extensions: [
      "mp3",
      "wav",
      "flac",
      "aac",
      "ogg",
      "wma",
      "m4a",
      "opus",
      "aiff",
    ],
  },
  Archives: {
    icon: "🗜️",
    color: "#EF4444",
    bg: "#FEF2F2",
    extensions: ["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso"],
  },
  Exécutables: {
    icon: "⚙️",
    color: "#6B7280",
    bg: "#F3F4F6",
    extensions: [
      "exe",
      "msi",
      "dmg",
      "pkg",
      "deb",
      "rpm",
      "appimage",
      "bat",
      "sh",
      "cmd",
      "ps1",
    ],
  },
  Code: {
    icon: "💻",
    color: "#0EA5E9",
    bg: "#F0F9FF",
    extensions: [
      "js",
      "ts",
      "jsx",
      "tsx",
      "html",
      "css",
      "php",
      "py",
      "java",
      "c",
      "cpp",
      "cs",
      "go",
      "rb",
      "rs",
      "swift",
      "kt",
      "vue",
      "svelte",
    ],
  },
  Autres: {
    icon: "📦",
    color: "#6B7280",
    bg: "#F3F4F6",
    extensions: [],
  },
};

// ── ÉTAT APPLICATION ─────────────────────────────────────────
const state = {
  dirHandle: null,
  files: [],
  history: [],
  stats: {
    totalAnalysed: 0,
    totalFolders: 0,
    totalBytes: 0,
    totalSeconds: 0,
    todayAnalysed: 0,
    todayFolders: 0,
    todayBytes: 0,
  },
  isRunning: false,
};

// ── UTILITAIRES ──────────────────────────────────────────────
function getCategory(ext) {
  const e = (ext || "").toLowerCase();
  for (const [cat, data] of Object.entries(CATEGORIES)) {
    if (cat === "Autres") continue;
    if (data.extensions.includes(e)) return cat;
  }
  return "Autres";
}

function getIcon(cat) {
  return CATEGORIES[cat]?.icon || "📦";
}

function formatSize(bytes) {
  if (!bytes || bytes === 0) return "0 o";
  if (bytes < 1024) return bytes + " o";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " Ko";
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + " Mo";
  return (bytes / 1024 ** 3).toFixed(2) + " Go";
}

function formatTime(seconds) {
  const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function formatDate(date) {
  const now = new Date();
  const d = new Date(date);
  const diff = (now - d) / 1000;
  if (diff < 120) return "Il y a un instant";
  if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`;
  if (d.toDateString() === now.toDateString())
    return d.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  const yesterday = new Date(now - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function showToast(msg, duration = 3500) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), duration);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function checkFSAPI() {
  if (!window.showDirectoryPicker) {
    showToast(
      "⚠️ Votre navigateur ne supporte pas la File System Access API. Utilisez Chrome ou Edge.",
    );
    return false;
  }
  return true;
}

// ── NAVIGATION ────────────────────────────────────────────────
function initNavigation() {
  document.querySelectorAll(".nav-item, .link-more").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const page = link.dataset.page;
      if (page) navigateTo(page);
    });
  });
}

function navigateTo(page) {
  document
    .querySelectorAll(".nav-item")
    .forEach((n) => n.classList.remove("active"));
  const nav = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (nav) nav.classList.add("active");
  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.remove("active"));
  const section = document.getElementById(`page-${page}`);
  if (section) section.classList.add("active");
}

// ── STATS UI ─────────────────────────────────────────────────
function updateStatCards() {
  animateNumber("stat-fichiers", state.stats.totalAnalysed);
  animateNumber("stat-dossiers", state.stats.totalFolders);
  document.getElementById("stat-espace").textContent = formatSize(
    state.stats.totalBytes,
  );
  document.getElementById("stat-temps").textContent = formatTime(
    state.stats.totalSeconds,
  );
  document.getElementById("delta-fichiers").textContent =
    `+${state.stats.todayAnalysed} aujourd'hui`;
  document.getElementById("delta-dossiers").textContent =
    `+${state.stats.todayFolders} aujourd'hui`;
  document.getElementById("delta-espace").textContent =
    `+${formatSize(state.stats.todayBytes)} aujourd'hui`;
}

function animateNumber(id, target) {
  const el = document.getElementById(id);
  const start = parseInt(el.textContent.replace(/\D/g, "")) || 0;
  if (start === target) return;
  const step = Math.max(1, Math.ceil(Math.abs(target - start) / 20));
  let current = start;
  const iv = setInterval(() => {
    current =
      current < target
        ? Math.min(current + step, target)
        : Math.max(current - step, target);
    el.textContent = current.toLocaleString("fr-FR");
    if (current === target) clearInterval(iv);
  }, 30);
}

function updateCategoryCards() {
  const counts = {};
  const sizes = {};
  for (const cat of Object.keys(CATEGORIES)) {
    counts[cat] = 0;
    sizes[cat] = 0;
  }
  for (const f of state.files) {
    counts[f.category] = (counts[f.category] || 0) + 1;
    sizes[f.category] = (sizes[f.category] || 0) + (f.size || 0);
  }
  const map = {
    Documents: "docs",
    Images: "imgs",
    Vidéos: "vids",
    Musique: "mus",
    Autres: "oth",
  };
  for (const [cat, key] of Object.entries(map)) {
    const c = document.getElementById(`cat-${key}-count`);
    const s = document.getElementById(`cat-${key}-size`);
    if (c)
      c.textContent = `${(counts[cat] || 0).toLocaleString("fr-FR")} fichier${counts[cat] > 1 ? "s" : ""}`;
    if (s) s.textContent = formatSize(sizes[cat] || 0);
  }
}

// ── SCAN DU DOSSIER ───────────────────────────────────────────
async function scanDirectory(dirHandle) {
  const files = [];
  const ignoreHidden = document.getElementById("opt-hidden")?.checked ?? true;

  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind !== "file") continue;
    if (ignoreHidden && name.startsWith(".")) continue;

    const file = await handle.getFile();
    const parts = name.split(".");
    const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";

    files.push({
      name,
      handle,
      file,
      size: file.size,
      ext,
      category: getCategory(ext),
      lastModified: file.lastModified,
    });
  }
  return files;
}

// ── SÉLECTION & ANALYSE DU DOSSIER ───────────────────────────
async function pickAndAnalyse() {
  if (!checkFSAPI()) return;
  try {
    const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    state.dirHandle = dirHandle;

    showToast("🔍 Analyse en cours...");
    const files = await scanDirectory(dirHandle);

    if (!files.length) {
      showToast(
        "ℹ️ Le dossier sélectionné ne contient aucun fichier à la racine.",
      );
      return;
    }

    state.files = files;

    const totalSize = files.reduce((a, f) => a + (f.size || 0), 0);
    state.stats.todayAnalysed = files.length;
    state.stats.todayBytes = totalSize;
    state.stats.totalAnalysed += files.length;
    state.stats.totalBytes += totalSize;

    updateStatCards();
    updateCategoryCards();
    renderAnalyseResult(dirHandle.name, files);
    renderOrganisationExtMap();
    navigateTo("analyse");
    showToast(
      `📂 ${files.length} fichier(s) trouvé(s) dans "${dirHandle.name}"`,
    );
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error(err);
      showToast("❌ Impossible d'accéder au dossier : " + err.message);
    }
  }
}

// ── PAGE ANALYSE ──────────────────────────────────────────────
function renderAnalyseResult(folderName, files) {
  document.getElementById("analyse-result").classList.remove("hidden");
  document.getElementById("drop-zone").classList.add("hidden");
  document.getElementById("analyse-folder-name").textContent =
    `📂 ${folderName}`;

  const catCounts = {};
  const totalSize = files.reduce((a, f) => a + (f.size || 0), 0);
  for (const f of files)
    catCounts[f.category] = (catCounts[f.category] || 0) + 1;

  document.getElementById("analyse-stats").innerHTML = `
    <span class="analyse-badge">📁 ${files.length} fichier(s)</span>
    <span class="analyse-badge">💾 ${formatSize(totalSize)}</span>
    ${Object.entries(catCounts)
      .map(
        ([c, n]) =>
          `<span class="analyse-badge">${getIcon(c)} ${c} (${n})</span>`,
      )
      .join("")}
  `;

  // Construire l'arborescence catégorie → extension → fichiers
  const tree = {}; // { category: { ext: [file, ...] } }
  for (const f of files) {
    if (!tree[f.category]) tree[f.category] = {};
    const ext = f.ext || "sans_extension";
    if (!tree[f.category][ext]) tree[f.category][ext] = [];
    tree[f.category][ext].push(f);
  }

  const listEl = document.getElementById("file-list");
  let html = "";

  for (const [cat, extMap] of Object.entries(tree)) {
    const catData = CATEGORIES[cat] || CATEGORIES["Autres"];
    html += `<div class="tree-cat">
      <div class="tree-cat-header">
        <span>${catData.icon}</span>
        <strong style="color:${catData.color}">${cat}</strong>
        <span style="font-size:11px;color:#6B7280">${Object.values(extMap).flat().length} fichier(s)</span>
      </div>`;

    for (const [ext, extFiles] of Object.entries(extMap)) {
      html += `<div class="tree-ext">
        <div class="tree-ext-header">
          <span class="ext-badge">.${ext}</span>
          <span style="font-size:11px;color:#6B7280">${extFiles.length} fichier(s) → dossier <strong>${cat}/${ext}/</strong></span>
        </div>
        <div class="tree-ext-files">`;
      const visible = extFiles.slice(0, 5);
      for (const f of visible) {
        html += `<div class="file-item">
          <span class="file-item-icon">${catData.icon}</span>
          <span class="file-item-name">${f.name}</span>
          <span style="font-size:11px;color:#6B7280;flex-shrink:0">${formatSize(f.size)}</span>
        </div>`;
      }
      if (extFiles.length > 5) {
        html += `<div class="file-item" style="justify-content:center;color:#6B7280;font-size:11px">… et ${extFiles.length - 5} autre(s)</div>`;
      }
      html += `</div></div>`;
    }
    html += `</div>`;
  }

  listEl.innerHTML =
    html ||
    '<div style="color:#6B7280;text-align:center;padding:20px">Aucun fichier.</div>';
}

// ── PAGE ORGANISATION ─────────────────────────────────────────
function renderOrganisationExtMap() {
  const el = document.getElementById("ext-map");
  el.innerHTML = Object.entries(CATEGORIES)
    .filter(([c]) => c !== "Autres")
    .map(
      ([cat, data]) => `
    <div class="ext-row">
      <div class="ext-row-icon">${data.icon}</div>
      <div class="ext-row-info">
        <strong>${cat}</strong>
        <div class="ext-row-exts">${data.extensions.map((e) => `<span class="ext-badge">.${e}</span>`).join("")}</div>
      </div>
    </div>`,
    )
    .join("");
}

// ── ORGANISATION RÉELLE ───────────────────────────────────────
async function startOrganisation() {
  if (state.isRunning) return;

  if (!state.dirHandle || !state.files.length) {
    if (!checkFSAPI()) return;
    await pickAndAnalyse();
    if (!state.files.length) return;
  }

  // Re-scan pour handles à jour
  state.files = await scanDirectory(state.dirHandle);
  if (!state.files.length) {
    showToast("ℹ️ Plus aucun fichier à organiser dans ce dossier.");
    return;
  }

  const simulation =
    document.getElementById("opt-simulation")?.checked ?? false;
  const useDateSub = document.getElementById("opt-date-sub")?.checked ?? false;
  const renameRule = document.getElementById("rule-rename")?.checked ?? true;

  state.isRunning = true;
  navigateTo("dashboard");

  const files = [...state.files];
  const total = files.length;

  resetSteps();
  setStepActive(1);
  setProgress(0);
  setProgressLabel("Analyse des fichiers...");
  await sleep(500);

  setStepCompleted(1);
  updateLine(1, true);
  setStepActive(2);
  setProgressLabel("Classification en cours...");
  await sleep(500);

  setStepCompleted(2);
  updateLine(2, true);
  setStepActive(3);

  let processed = 0;
  let movedCount = 0;
  let totalMoved = 0;
  const moved = {};
  const errors = [];

  for (const f of files) {
    setProgressLabel("Déplacement des fichiers en cours...");
    document.getElementById("current-file").textContent = f.name;
    document.getElementById("files-remaining").textContent = (
      total -
      processed -
      1
    ).toLocaleString("fr-FR");

    if (!simulation) {
      try {
        // 1. Dossier catégorie → sous-dossier par extension
        const catDir = await state.dirHandle.getDirectoryHandle(f.category, {
          create: true,
        });
        const extFolder = f.ext ? f.ext.toLowerCase() : "sans_extension";
        let destDir = await catDir.getDirectoryHandle(extFolder, {
          create: true,
        });

        // 2. Sous-dossier par date (optionnel)
        if (useDateSub) {
          const d = new Date(f.lastModified);
          const year = String(d.getFullYear());
          const month = d.toLocaleString("fr-FR", { month: "long" });
          const yearDir = await destDir.getDirectoryHandle(year, {
            create: true,
          });
          destDir = await yearDir.getDirectoryHandle(month, { create: true });
        }

        // 3. Résoudre les conflits de nom
        const destName = renameRule
          ? await resolveConflict(destDir, f.name)
          : f.name;

        // 4. Copier le fichier
        const destHandle = await destDir.getFileHandle(destName, {
          create: true,
        });
        const writable = await destHandle.createWritable();
        await writable.write(await f.file.arrayBuffer());
        await writable.close();

        // 5. Supprimer l'original
        await state.dirHandle.removeEntry(f.name);

        totalMoved += f.size || 0;
        movedCount++;
        moved[f.category] = (moved[f.category] || 0) + 1;
      } catch (err) {
        console.warn(`Erreur sur ${f.name}:`, err);
        errors.push(f.name);
      }
    } else {
      // Mode simulation : juste compter
      moved[f.category] = (moved[f.category] || 0) + 1;
    }

    processed++;
    setProgress(Math.round((processed / total) * 100));
    await sleep(0); // yield UI
  }

  // ── Terminé ──
  setStepCompleted(3);
  updateLine(3, true);
  setStepCompleted(4);
  setProgress(100);
  setProgressLabel(
    simulation ? "Simulation terminée !" : "Organisation terminée !",
  );
  document.getElementById("current-file").textContent = "—";
  document.getElementById("files-remaining").textContent = "0";

  const uniqueCats = Object.keys(moved).length;
  state.stats.totalFolders += uniqueCats;
  state.stats.todayFolders = uniqueCats;
  state.stats.totalSeconds += Math.max(1, Math.round(total * 0.05));
  if (!simulation) {
    state.stats.totalBytes += totalMoved;
    state.stats.todayBytes = totalMoved;
  }
  updateStatCards();

  const action = {
    title: `Organisation de "${state.dirHandle.name}"`,
    count: simulation ? total : movedCount,
    date: new Date(),
    simulation,
    cats: moved,
    errors: errors.length,
  };
  state.history.unshift(action);
  addActionToSidebar(action);
  renderHistory();

  // Reset pour prochain run
  state.files = [];
  state.dirHandle = null;
  state.isRunning = false;
  document.getElementById("analyse-result").classList.add("hidden");
  document.getElementById("drop-zone").classList.remove("hidden");

  let msg = simulation
    ? `👁️ Simulation : ${total} fichier(s) réparti(s) en ${uniqueCats} catégorie(s).`
    : `✅ ${movedCount} fichier(s) déplacé(s) dans ${uniqueCats} dossier(s) !`;
  if (errors.length) msg += ` ⚠️ ${errors.length} erreur(s).`;
  showToast(msg, 5000);
  playDoneSound();
}

// ── RÉSOLUTION CONFLITS ───────────────────────────────────────
async function resolveConflict(dirHandle, fileName) {
  let name = fileName;
  const dotIdx = fileName.lastIndexOf(".");
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx) : "";
  let counter = 1;

  while (true) {
    try {
      await dirHandle.getFileHandle(name);
      name = `${base} (${counter})${ext}`;
      counter++;
    } catch {
      break;
    }
  }
  return name;
}

// ── STEPS UI ─────────────────────────────────────────────────
const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;

function resetSteps() {
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById(`step-${i}`);
    if (!el) continue;
    el.classList.remove("active", "completed");
    el.querySelector(".step-circle").innerHTML = `<span>${i}</span>`;
  }
  for (let i = 1; i <= 3; i++) updateLine(i, false);
}

function setStepActive(n) {
  const el = document.getElementById(`step-${n}`);
  if (el) el.classList.add("active");
}

function setStepCompleted(n) {
  const el = document.getElementById(`step-${n}`);
  if (!el) return;
  el.classList.remove("active");
  el.classList.add("completed");
  el.querySelector(".step-circle").innerHTML = CHECK_SVG;
}

function updateLine(n, done) {
  const el = document.getElementById(`line-${n}`);
  if (el) el.classList.toggle("done", done);
}

function setProgress(pct) {
  document.getElementById("progress-bar").style.width = pct + "%";
  document.getElementById("progress-pct").textContent = pct + "%";
}

function setProgressLabel(text) {
  document.getElementById("progress-label").textContent = text;
}

// ── ACTIONS SIDEBAR ───────────────────────────────────────────
function addActionToSidebar(action) {
  const list = document.getElementById("actions-list");
  const empty = list.querySelector(".action-empty");
  if (empty) empty.remove();
  while (list.children.length >= 3) list.lastChild.remove();

  const icons = {
    Documents: "📄",
    Images: "🖼️",
    Vidéos: "🎬",
    Musique: "🎵",
    Autres: "📦",
    Archives: "🗜️",
    Exécutables: "⚙️",
    Code: "💻",
  };
  const topCat = Object.entries(action.cats).sort((a, b) => b[1] - a[1])[0];
  const icon = topCat ? icons[topCat[0]] : "📂";

  const li = document.createElement("li");
  li.className = "action-item";
  li.innerHTML = `
    <span class="action-icon">${icon}</span>
    <div class="action-info">
      <span class="action-title">${action.title}${action.simulation ? " (simulation)" : ""}</span>
      <span class="action-sub">${action.count} fichier(s) ${action.simulation ? "analysé(s)" : "déplacé(s)"}${action.errors ? ` · ${action.errors} erreur(s)` : ""}</span>
    </div>
    <span class="action-time">${formatDate(action.date)}</span>`;
  list.prepend(li);
}

// ── HISTORIQUE ────────────────────────────────────────────────
function renderHistory() {
  const tbody = document.getElementById("history-table-body");
  if (!state.history.length) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="empty-row">Aucun historique disponible.</td></tr>';
    return;
  }
  tbody.innerHTML = state.history
    .map(
      (h) => `
    <tr>
      <td>${h.title}${h.errors ? ` <span style="color:#EF4444;font-size:11px">(${h.errors} erreur(s))</span>` : ""}</td>
      <td>${h.count.toLocaleString("fr-FR")} fichier(s)</td>
      <td>${new Date(h.date).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
      <td><span class="${h.simulation ? "badge-sim" : "badge-ok"}">${h.simulation ? "Simulation" : "Réel"}</span></td>
    </tr>`,
    )
    .join("");
}

document.getElementById("btn-clear-history")?.addEventListener("click", () => {
  if (!state.history.length) {
    showToast("Aucun historique à effacer.");
    return;
  }
  state.history = [];
  renderHistory();
  document.getElementById("actions-list").innerHTML =
    '<li class="action-empty">Aucune action pour l\'instant.</li>';
  showToast("🗑️ Historique effacé.");
});

// ── PARAMÈTRES: CATÉGORIES ────────────────────────────────────
function renderSettingsCategories() {
  const el = document.getElementById("settings-categories");
  el.innerHTML = Object.entries(CATEGORIES)
    .map(
      ([cat, data]) => `
    <div class="settings-cat-item">
      <span class="cat-icon">${data.icon}</span>
      <div style="flex:1">
        <div class="cat-name">${cat}</div>
        <div class="cat-ext">${data.extensions
          .slice(0, 8)
          .map((e) => `.${e}`)
          .join(", ")}${data.extensions.length > 8 ? ", ..." : ""}</div>
      </div>
    </div>`,
    )
    .join("");
}

// ── SON ────────────────────────────────────────────────────────
function playDoneSound() {
  if (!document.getElementById("opt-sound")?.checked) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  } catch (_) {}
}

// ── INIT ────────────────────────────────────────────────────────
function init() {
  initNavigation();
  renderSettingsCategories();
  renderOrganisationExtMap();
  renderHistory();
  updateStatCards();

  document
    .getElementById("btn-analyse")
    .addEventListener("click", pickAndAnalyse);
  document
    .getElementById("btn-select-folder")
    .addEventListener("click", pickAndAnalyse);

  const dz = document.getElementById("drop-zone");
  dz.addEventListener("click", (e) => {
    if (e.target.tagName !== "BUTTON") pickAndAnalyse();
  });
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.style.background = "#DBEAFE";
  });
  dz.addEventListener("dragleave", () => {
    dz.style.background = "";
  });
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.style.background = "";
    showToast(
      "⚠️ Glisser-déposer non supporté pour l'accès en écriture. Utilisez le bouton.",
    );
  });

  document.getElementById("btn-lancer").addEventListener("click", () => {
    if (!state.isRunning) startOrganisation();
  });

  document.getElementById("btn-org-start").addEventListener("click", () => {
    document.getElementById("btn-lancer").click();
  });

  document.getElementById("btn-gerer-regles")?.addEventListener("click", () => {
    navigateTo("parametres");
  });

  if (!window.showDirectoryPicker) {
    setTimeout(
      () =>
        showToast(
          "⚠️ Utilisez Chrome ou Edge pour l'organisation réelle des fichiers.",
          6000,
        ),
      1000,
    );
  }
}

document.addEventListener("DOMContentLoaded", init);
