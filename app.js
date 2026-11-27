/* ============================================================
   app.js — interface (la logique des fichiers est dans core.js)
   ============================================================ */
const store = Core.createStore("organisateur-fichiers");
const MAX_HISTORY = 50;
const WATCH_DELAY = 10000;

const state = {
  settings: Core.defaultSettings(),
  history: [], // journaux de rangement, du plus récent au plus ancien
  dir: null,
  lastDir: null,
  files: [],
  duplicates: null,
  unchecked: new Set(), // chemins des fichiers à laisser en place
  folders: [], // sous-dossiers de premier niveau
  included: new Set(), // ceux que l'utilisateur a choisi de ranger aussi
  watcher: null,
  watchTimer: null,
  busy: false,
  lastRun: null,
};

const $ = (id) => document.getElementById(id);

function escapeHTML(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} Mo`;
  return `${(bytes / 1024 ** 3).toFixed(2)} Go`;
}

const plural = (n, word) => `${n.toLocaleString("fr-FR")} ${word}${n > 1 ? "s" : ""}`;

const filed = (n) =>
  `${n.toLocaleString("fr-FR")} ${n > 1 ? "fichiers rangés" : "fichier rangé"}`;

let toastTimer;
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 5000);
}

// Une seule opération sur les fichiers à la fois
async function exclusive(task) {
  if (state.busy) return toast("Une opération est déjà en cours.");
  state.busy = true;
  document.body.setAttribute("aria-busy", "true");
  document.querySelectorAll("input, textarea, .btn").forEach((el) => (el.disabled = true));
  try {
    await task();
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error(err);
      toast(`L'opération a échoué : ${err.message}`);
    }
  } finally {
    state.busy = false;
    document.body.removeAttribute("aria-busy");
    document.querySelectorAll("input, textarea, .btn").forEach((el) => (el.disabled = false));
    $("progress").hidden = true;
    renderPlan();
    renderHistory();
  }
}

function showProgress(label, done, total) {
  $("progress").hidden = false;
  $("progress-label").textContent = label;
  $("progress-bar").value = total ? done / total : 0;
}

// À appeler en réponse à un clic : le navigateur l'exige pour redemander l'accès
async function ensureAccess(handle) {
  const options = { mode: "readwrite" };
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission(options)) === "granted") return true;
  if ((await handle.requestPermission(options)) === "granted") return true;
  toast(`Accès refusé au dossier « ${handle.name} ».`);
  return false;
}

function showPage(page) {
  document.querySelectorAll(".page").forEach((p) => (p.hidden = p.id !== `page-${page}`));
  document.querySelectorAll(".tab").forEach((t) => {
    if (t.dataset.page === page) t.setAttribute("aria-current", "page");
    else t.removeAttribute("aria-current");
  });
}

// ── ANALYSE ET PLAN ──────────────────────────────────────────
async function analyse() {
  showProgress("Lecture du dossier…", 0, 1);
  await readFolder();
  await detectDuplicates();
}

async function readFolder() {
  state.folders = await Core.listFolders(state.dir, state.settings);
  // un dossier devenu « déjà rangé » (nouvelle règle) n'est plus parcouru
  for (const name of state.included)
    if (!state.folders.some((f) => f.name === name && !f.sorted)) state.included.delete(name);
  state.files = await Core.scan(state.dir, state.settings.ignoreHidden, state.included);
}

async function detectDuplicates() {
  state.duplicates = new Map();
  if (!state.settings.duplicates) return;
  state.duplicates = await Core.findDuplicates(state.files, (done, total, name) =>
    showProgress(`Comparaison de ${name}`, done, total),
  );
}

function openFolder(getHandle) {
  return exclusive(async () => {
    const handle = await getHandle();
    if (!handle) return;
    stopWatching();
    state.dir = state.lastDir = handle;
    state.unchecked.clear();
    state.included.clear();
    $("result").hidden = true;
    await store.set("lastDir", handle);
    await analyse();
  });
}

const pickFolder = () =>
  openFolder(() => window.showDirectoryPicker({ mode: "readwrite" }));

const resumeFolder = () =>
  openFolder(async () => ((await ensureAccess(state.lastDir)) ? state.lastDir : null));

function planItems() {
  const items = state.files.map((f) => {
    const original = state.duplicates?.get(f.path);
    return {
      path: f.path,
      dirParts: f.dirParts,
      name: f.name,
      size: f.size,
      lastModified: f.lastModified,
      original,
      parts: original ? [Core.DUPLICATES_DIR] : Core.destinationOf(f, state.settings),
    };
  });
  // ce qui est déjà à destination n'a pas à bouger
  return items.filter((i) => i.parts.join("/") !== i.dirParts.join("/"));
}

function renderPlan() {
  const active = !!state.dir;
  $("welcome").hidden = active;
  $("plan").hidden = !active;
  $("btn-resume").hidden = !state.lastDir;
  if (state.lastDir) $("btn-resume").textContent = `Reprendre « ${state.lastDir.name} »`;
  if (!active) return;

  const items = planItems();
  const groups = new Map();
  for (const item of items) {
    const path = item.parts.join("/");
    if (!groups.has(path)) groups.set(path, []);
    groups.get(path).push(item);
  }

  $("plan-title").textContent = state.dir.name;
  $("plan-summary").textContent = items.length
    ? `${plural(items.length, "fichier")} à ranger. Décochez ce qui doit rester en place.`
    : "Aucun fichier à ranger ici. Vous pouvez inclure des sous-dossiers.";
  renderSubfolders();

  const open = new Set(
    [...document.querySelectorAll("#plan-folders details[open]")].map((d) => d.dataset.path),
  );
  $("plan-folders").innerHTML = [...groups]
    .sort(([a], [b]) => a.localeCompare(b, "fr"))
    .map(([path, files]) => {
      const checked = files.filter((f) => !state.unchecked.has(f.path)).length;
      const size = files.reduce((n, f) => n + f.size, 0);
      return `<div class="folder" data-cat="${escapeHTML(path.split("/")[0])}">
        <label class="folder-tab">
          <input type="checkbox" data-folder="${escapeHTML(path)}" ${checked ? "checked" : ""}
            data-mixed="${checked > 0 && checked < files.length}" />
          ${escapeHTML(path)}/
        </label>
        <div class="folder-body">
          <details data-path="${escapeHTML(path)}" ${files.length <= 6 || open.has(path) ? "open" : ""}>
            <summary>${plural(files.length, "fichier")}, ${formatSize(size)}</summary>
            <ul class="files">${files
              .map(
                (f) => `<li><label>
                  <input type="checkbox" data-file="${escapeHTML(f.path)}" ${state.unchecked.has(f.path) ? "" : "checked"} />
                  <span class="file-name">${escapeHTML(f.path)}${f.original ? `<small>Copie identique de ${escapeHTML(f.original)}</small>` : ""}</span>
                  <span class="file-size">${formatSize(f.size)}</span>
                </label></li>`,
              )
              .join("")}</ul>
          </details>
        </div>
      </div>`;
    })
    .join("");
  document
    .querySelectorAll('[data-mixed="true"]')
    .forEach((box) => (box.indeterminate = true));

  const selected = items.filter((i) => !state.unchecked.has(i.path)).length;
  $("plan-count").textContent = `${plural(selected, "fichier")} sur ${items.length} à déplacer`;
  $("btn-run").disabled = !selected || state.busy;
}

function renderSubfolders() {
  const open = state.folders.filter((f) => !f.sorted);
  const sorted = state.folders.filter((f) => f.sorted);
  $("subfolders").hidden = !state.folders.length;
  $("subfolders-list").innerHTML = open
    .map(
      (f) => `<label><input type="checkbox" data-include="${escapeHTML(f.name)}" ${state.included.has(f.name) ? "checked" : ""} />
        ${escapeHTML(f.name)}</label>`,
    )
    .join("");
  $("subfolders-help").textContent = [
    open.length && "Cochez ceux dont les fichiers doivent aussi être rangés.",
    sorted.length && `Déjà rangés, non parcourus : ${sorted.map((f) => f.name).join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

async function onIncludeChange(event) {
  const name = event.target.dataset.include;
  if (event.target.checked) state.included.add(name);
  else state.included.delete(name);
  await exclusive(async () => {
    await analyse();
    // les fichiers déjà présents dans ce dossier ne sont pas des nouveautés
    if (state.watcher) state.watcher = restartWatch();
  });
  [...document.querySelectorAll("[data-include]")]
    .find((el) => el.dataset.include === name)
    ?.focus();
}

// ── SURVEILLANCE ─────────────────────────────────────────────
// Signale les nouveaux fichiers. Ne déplace jamais rien.
function renderWatch(message = "") {
  $("btn-watch").textContent = state.watcher ? "Arrêter la surveillance" : "Surveiller ce dossier";
  $("btn-watch").setAttribute("aria-pressed", String(!!state.watcher));
  $("watch-status").textContent =
    message || (state.watcher ? "Surveillance active tant que cet onglet reste ouvert." : "");
}

function stopWatching(message) {
  clearTimeout(state.watchTimer);
  state.watcher = null;
  document.title = "Organisateur automatique de fichiers";
  renderWatch(message);
}

function restartWatch() {
  clearTimeout(state.watchTimer);
  const watcher = Core.createWatcher(state.files);
  scheduleWatch(watcher);
  return watcher;
}

function toggleWatching() {
  if (state.watcher) return stopWatching();
  state.watcher = restartWatch();
  renderWatch();
}

function scheduleWatch(watcher) {
  state.watchTimer = setTimeout(() => watchTick(watcher), WATCH_DELAY);
}

// Lecture discrète : pas de verrou ni de redessin tant que rien n'est nouveau
async function watchTick(watcher) {
  try {
    if (!state.busy) {
      const files = await Core.scan(state.dir, state.settings.ignoreHidden, state.included);
      if (state.watcher !== watcher) return;
      const ready = state.busy ? [] : Core.watchStep(watcher, files);
      if (ready.length) {
        // les fichiers encore en cours d'écriture restent hors du plan
        state.files = files.filter((f) => watcher.known.has(f.path));
        if (state.settings.duplicates)
          state.duplicates = await Core.findDuplicates(state.files);
        renderPlan();
        const found = ready.length > 1 ? `${ready.length} nouveaux fichiers` : "1 nouveau fichier";
        renderWatch(`${found} dans le plan. Rien n'est déplacé sans votre accord.`);
        document.title = `(${found}) Organisateur`;
        toast(`${found} à ranger.`);
      }
    }
  } catch (err) {
    console.error(err);
    if (state.watcher === watcher)
      return stopWatching("Surveillance arrêtée : le dossier n'est plus accessible.");
  }
  if (state.watcher === watcher) scheduleWatch(watcher);
}

// ── GLISSER-DÉPOSER ──────────────────────────────────────────
const carriesFiles = (e) => e.dataTransfer?.types.includes("Files");

function onDrop(event) {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  const item = [...event.dataTransfer.items].find((i) => i.kind === "file");
  if (!item?.getAsFileSystemHandle)
    return toast("Ce navigateur ne permet pas de déposer un dossier. Utilisez le bouton.");
  // à demander avant tout « await » : les éléments déposés ne survivent pas à l'événement
  const dropped = item.getAsFileSystemHandle();
  showPage("ranger");
  openFolder(async () => {
    const handle = await dropped;
    if (handle?.kind === "directory") return handle;
    toast("Déposez un dossier, pas un fichier.");
    return null;
  });
}

function onPlanChange(event) {
  const box = event.target;
  const set = (path, on) =>
    on ? state.unchecked.delete(path) : state.unchecked.add(path);
  const { file, folder } = box.dataset;
  if (file !== undefined) set(file, box.checked);
  else if (folder !== undefined)
    planItems()
      .filter((i) => i.parts.join("/") === folder)
      .forEach((i) => set(i.path, box.checked));
  renderPlan();
  // le rendu recrée les cases : on rend le focus à la même
  const key = file !== undefined ? "file" : "folder";
  [...document.querySelectorAll(`[data-${key}]`)]
    .find((el) => el.dataset[key] === box.dataset[key])
    ?.focus();
}

// ── RANGER ET ANNULER ────────────────────────────────────────
const saveHistory = () => store.set("history", state.history);

function run() {
  // Le plan est figé au clic : c'est exactement ce que l'utilisateur a validé
  const plan = planItems().filter((i) => !state.unchecked.has(i.path));
  return exclusive(async () => {
    if (!plan.length || !(await ensureAccess(state.dir))) return;
    const journal = {
      id: Date.now(),
      dir: state.dir,
      folder: state.dir.name,
      moves: [],
      createdDirs: [],
      skipped: [],
      errors: [],
    };
    state.history = [journal, ...state.history].slice(0, MAX_HISTORY);
    await saveHistory();

    // Réécrire l'historique à chaque fichier serait lent : au plus deux fois par seconde
    let savedAt = 0;
    await Core.organise(state.dir, plan, state.settings.rename, journal, async (done, total, name, entry) => {
      showProgress(`Déplacement de ${name}`, done, total);
      if (entry && Date.now() - savedAt > 500) {
        savedAt = Date.now();
        await saveHistory();
      }
    });
    await saveHistory();

    state.lastRun = journal;
    showResult(filed(journal.moves.length), [
      ...journal.skipped.map((s) => `${s.name} : laissé en place, ${s.why}`),
      ...journal.errors.map((e) => `${e.name} : échec, ${e.why}`),
    ]);
    playDoneSound();
    state.unchecked.clear();
    await analyse();
    if (state.watcher) {
      document.title = "Organisateur automatique de fichiers";
      renderWatch();
    }
  });
}

function showResult(title, details) {
  $("result").hidden = false;
  $("result-title").textContent = title;
  $("result-details").innerHTML = details.map((d) => `<li>${escapeHTML(d)}</li>`).join("");
  $("btn-undo-last").hidden = !state.lastRun?.moves.some((m) => !m.undone);
}

function undo(journal) {
  return exclusive(async () => {
    if (!(await ensureAccess(journal.dir))) return;
    stopWatching();
    const problems = await Core.undo(journal.dir, journal, (done, total, name) =>
      showProgress(`Retour de ${name}`, done, total),
    );
    await saveHistory();
    const back = journal.moves.filter((m) => m.undone).length;
    state.lastRun = journal;
    if (!(await state.dir?.isSameEntry?.(journal.dir))) state.included.clear();
    state.dir = state.lastDir = journal.dir;
    showPage("ranger");
    showResult(
      problems.length
        ? `Annulation partielle : ${plural(back, "fichier")} remis en place`
        : `Rangement annulé : ${plural(back, "fichier")} remis en place`,
      problems.map((p) => `${p.name} : ${p.why}`),
    );
    // Tout ce qui vient d'être remis reste décoché, pour éviter un nouveau rangement par mégarde
    state.unchecked = new Set(
      journal.moves.map((m) => [...(m.fromParts ?? []), m.from].join("/")),
    );
    await analyse();
  });
}

// ── HISTORIQUE ───────────────────────────────────────────────
function renderHistory() {
  const entries = state.history.filter(
    (j) => j.moves.length || j.errors.length || j.skipped.length,
  );
  const moves = entries.flatMap((j) => j.moves.filter((m) => !m.undone));
  $("history-summary").textContent = !entries.length
    ? "Aucun rangement pour l'instant. Vos rangements apparaîtront ici, avec un bouton pour les annuler."
    : `${filed(moves.length)}, ${formatSize(moves.reduce((n, m) => n + m.size, 0))} au total.` +
      (store.persistent ? "" : " Ce navigateur ne permet pas de conserver l'historique après fermeture.");
  $("history").innerHTML = entries
    .map((j) => {
      const left = j.moves.filter((m) => !m.undone).length;
      const status = !j.moves.length
        ? "aucun fichier déplacé"
        : !left
          ? "annulé"
          : filed(left);
      const extra = [
        j.skipped.length && `${j.skipped.length} laissé(s) en place`,
        j.errors.length && plural(j.errors.length, "échec"),
      ].filter(Boolean);
      return `<li>
        <div><b>${escapeHTML(j.folder)}</b>
          <small>${new Date(j.id).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}, ${[status, ...extra].join(", ")}</small>
        </div>
        ${left ? `<button type="button" class="btn" data-undo="${j.id}" ${state.busy ? "disabled" : ""}>Annuler</button>` : ""}
      </li>`;
    })
    .join("");
  $("btn-clear").hidden = !entries.length;
}

// Deux clics : effacer l'historique retire aussi la possibilité d'annuler
let clearArmed;
async function clearHistory() {
  const button = $("btn-clear");
  const disarm = () => {
    clearTimeout(clearArmed);
    clearArmed = null;
    button.textContent = "Effacer l'historique";
  };
  if (!clearArmed) {
    button.textContent = "Confirmer : les annulations seront perdues";
    clearArmed = setTimeout(disarm, 5000);
    return;
  }
  disarm();
  state.history = [];
  state.lastRun = null;
  $("result").hidden = true;
  await saveHistory();
  renderHistory();
  toast("Historique effacé.");
}

// ── RÈGLES ───────────────────────────────────────────────────
function renderSettings() {
  const { settings } = state;
  document
    .querySelectorAll("[data-setting]")
    .forEach((box) => (box.checked = settings[box.dataset.setting]));

  $("rules").innerHTML = settings.rules
    .map((r, i) => {
      const when = [
        r.contains && `le nom contient « ${r.contains} »`,
        r.ext && `extension ${r.ext}`,
        r.minMo && `au moins ${r.minMo} Mo`,
      ].filter(Boolean);
      return `<li>Si ${escapeHTML(when.join(" et "))}, ranger dans <b>${escapeHTML(r.folder)}</b>
        <button type="button" class="btn" data-remove="${i}">Supprimer</button></li>`;
    })
    .join("");

  $("categories").innerHTML = Object.entries(settings.categories)
    .map(
      ([name, list]) => `<label>${escapeHTML(name)}
        <textarea data-category="${escapeHTML(name)}">${escapeHTML(list)}</textarea></label>`,
    )
    .join("");
}

async function settingsChanged(rescan) {
  await store.set("settings", state.settings);
  if (!state.dir) return;
  await exclusive(async () => {
    if (rescan) await analyse();
  });
}

function addRule(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const rule = {
    contains: data.contains.trim(),
    ext: Core.parseExtensions(data.ext).join(", "),
    minMo: Number(data.minMo) > 0 ? Number(data.minMo) : "",
    folder: data.folder.trim(),
  };
  const error = !(rule.contains || rule.ext || rule.minMo)
    ? "Indiquez au moins un critère : nom, extension ou taille."
    : !Core.folderParts(rule.folder, Date.now())
      ? 'Indiquez un dossier valide, sans < > : " | ? * ni « .. ».'
      : "";
  $("rule-error").textContent = error;
  if (error) return;
  state.settings.rules.push(rule);
  event.target.reset();
  renderSettings();
  settingsChanged(false);
}

function playDoneSound() {
  if (!state.settings.sound) return;
  try {
    const ctx = new AudioContext();
    [523.25, 659.25, 783.99].forEach((frequency, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = frequency;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  } catch {
    /* pas de son disponible */
  }
}

// ── INIT ─────────────────────────────────────────────────────
async function init() {
  const saved = await store.get("settings");
  state.settings = { ...Core.defaultSettings(), ...saved };
  state.history = (await store.get("history")) || [];
  state.lastDir = (await store.get("lastDir")) || null;

  document
    .querySelectorAll(".tab")
    .forEach((tab) => tab.addEventListener("click", () => showPage(tab.dataset.page)));
  $("btn-pick").addEventListener("click", pickFolder);
  $("btn-other").addEventListener("click", pickFolder);
  $("btn-resume").addEventListener("click", resumeFolder);
  $("btn-run").addEventListener("click", run);
  $("btn-undo-last").addEventListener("click", () => undo(state.lastRun));
  $("btn-clear").addEventListener("click", clearHistory);
  $("btn-watch").addEventListener("click", toggleWatching);
  $("subfolders-list").addEventListener("change", onIncludeChange);
  window.addEventListener("dragover", (e) => {
    if (carriesFiles(e)) e.preventDefault();
  });
  window.addEventListener("drop", onDrop);
  $("plan-folders").addEventListener("change", onPlanChange);
  $("history").addEventListener("click", (e) => {
    const journal = state.history.find((j) => String(j.id) === e.target.dataset.undo);
    if (journal) undo(journal);
  });

  document.querySelectorAll("[data-setting]").forEach((box) =>
    box.addEventListener("change", () => {
      const key = box.dataset.setting;
      state.settings[key] = box.checked;
      settingsChanged(key === "duplicates" || key === "ignoreHidden");
    }),
  );
  $("rule-form").addEventListener("submit", addRule);
  $("rules").addEventListener("click", (e) => {
    if (e.target.dataset.remove === undefined) return;
    state.settings.rules.splice(Number(e.target.dataset.remove), 1);
    renderSettings();
    settingsChanged(false);
  });
  $("categories").addEventListener("change", (e) => {
    state.settings.categories[e.target.dataset.category] = e.target.value;
    settingsChanged(false);
  });
  $("btn-reset-categories").addEventListener("click", () => {
    state.settings.categories = { ...Core.DEFAULT_CATEGORIES };
    renderSettings();
    settingsChanged(false);
  });

  if (!window.showDirectoryPicker) {
    $("unsupported").hidden = false;
    $("btn-pick").disabled = true;
  }

  renderSettings();
  renderWatch();
  renderPlan();
  renderHistory();
}

document.addEventListener("DOMContentLoaded", init);
