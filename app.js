"use strict";

const DB = new Dexie("LiftLog");
DB.version(1).stores({
  exercises: "++id,&name",
  sessions: "++id,&date",
  sets: "++id,sessionId,exerciseId,timestamp"
});

const $ = id => document.getElementById(id);
const ui = {
  status: $("status"), sessionHeading: $("sessionHeading"), sessionDate: $("sessionDate"), sessionButton: $("sessionButton"),
  loggingSection: $("loggingSection"), exerciseSelect: $("exerciseSelect"), addExerciseButton: $("addExerciseButton"),
  lastSet: $("lastSet"), setCount: $("setCount"), setRows: $("setRows"), setRowTemplate: $("setRowTemplate"),
  todayPanel: $("todayPanel"), todaySets: $("todaySets"), exerciseList: $("exerciseList"), chartPanel: $("chartPanel"), chartExercise: $("chartExercise"),
  chartEmpty: $("chartEmpty"), chartCanvas: $("weightChart"), exportReminder: $("exportReminder"), importFile: $("importFile")
};
let activeSession = null;
let chart = null;
let exercisesCache = [];
let setDrafts = [];
let draftsExerciseId = null;

function localDateKey(date = new Date()) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function showStatus(message, isError = false) {
  ui.status.textContent = message;
  ui.status.style.color = isError ? "#ff9c9c" : "var(--accent)";
  if (message) setTimeout(() => { if (ui.status.textContent === message) ui.status.textContent = ""; }, 5000);
}
function safeText(value) { return String(value ?? ""); }
function formatDate(value) {
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.valueOf()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(d);
}
function setSessionUI(session) {
  activeSession = session;
  ui.sessionHeading.textContent = session ? "Workout in progress" : "Ready when you are";
  ui.sessionDate.textContent = session ? formatDate(session.date) : new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date());
  ui.sessionButton.textContent = session ? "Resume workout" : "Start workout";
  ui.loggingSection.hidden = !session;
}
async function loadTodaySession() {
  setSessionUI(await DB.sessions.where("date").equals(localDateKey()).first() || null);
  await renderTodaySets();
}
async function loadExercises() {
  exercisesCache = await DB.exercises.orderBy("name").toArray();
  const selected = Number(ui.exerciseSelect.value) || null;
  ui.exerciseSelect.replaceChildren(new Option("Choose an exercise", ""));
  ui.chartExercise.replaceChildren();
  for (const exercise of exercisesCache) {
    ui.exerciseSelect.add(new Option(exercise.name, String(exercise.id)));
    ui.chartExercise.add(new Option(exercise.name, String(exercise.id)));
  }
  if (selected && exercisesCache.some(e => e.id === selected)) ui.exerciseSelect.value = String(selected);
  ui.chartPanel.hidden = exercisesCache.length === 0;
  if (!exercisesCache.length) {
    ui.exerciseList.innerHTML = '<p class="muted">No exercises yet. Add one when you start a workout.</p>';
    return;
  }
  ui.exerciseList.replaceChildren(...exercisesCache.map(exercise => {
    const row = document.createElement("div"); row.className = "exercise-item";
    const name = document.createElement("strong"); name.textContent = exercise.name;
    const actions = document.createElement("div"); actions.className = "exercise-actions";
    const chartButton = document.createElement("button"); chartButton.className = "secondary"; chartButton.type = "button"; chartButton.textContent = "Chart";
    chartButton.addEventListener("click", () => { ui.chartExercise.value = String(exercise.id); renderChart(); ui.chartPanel.scrollIntoView({ behavior: "smooth", block: "center" }); });
    const renameButton = document.createElement("button"); renameButton.className = "secondary"; renameButton.type = "button"; renameButton.textContent = "Rename";
    renameButton.addEventListener("click", () => renameExercise(exercise));
    const deleteButton = document.createElement("button"); deleteButton.className = "danger"; deleteButton.type = "button"; deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => deleteExercise(exercise));
    actions.append(chartButton, renameButton, deleteButton); row.append(name, actions); return row;
  }));
  if (!ui.chartExercise.value || !exercisesCache.some(e => String(e.id) === ui.chartExercise.value)) ui.chartExercise.value = String(exercisesCache[0].id);
  await renderChart();
}
async function showLastSet() {
  const exerciseId = Number(ui.exerciseSelect.value);
  if (!exerciseId) { ui.setRows.replaceChildren(); draftsExerciseId = null; setDrafts = []; renderSetRows(); ui.lastSet.textContent = "Choose an exercise to see your last workout."; return; }
  if (!activeSession) { ui.lastSet.textContent = "Start today’s workout to add sets."; return; }
  ui.setRows.replaceChildren();
  const savedToday = await DB.sets.where("sessionId").equals(activeSession.id).toArray();
  setDrafts = savedToday.filter(set => set.exerciseId === exerciseId).sort((a, b) => (a.setNumber || a.timestamp) - (b.setNumber || b.timestamp)).map((set, index) => ({ ...set, setNumber: set.setNumber || index + 1 }));
  draftsExerciseId = exerciseId;
  const count = Math.max(3, setDrafts.length);
  ui.setCount.value = String(count);
  const sets = await DB.sets.where("exerciseId").equals(exerciseId).toArray();
  const last = sets.filter(set => set.sessionId !== activeSession.id).sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];
  if (!last) { ui.lastSet.textContent = setDrafts.length ? "Today’s saved sets are loaded below." : "No previous sets yet. Enter weight, reps and RPE for each set below."; renderSetRows(); return; }
  const session = await DB.sessions.get(last.sessionId);
  ui.lastSet.textContent = `Last time${session ? ` · ${formatDate(session.date)}` : ""}: ${last.weight} kg × ${last.reps} reps`;
  renderSetRows(last);
}
function captureSetDrafts() {
  ui.setRows.querySelectorAll(".set-editor").forEach((row, index) => {
    const draft = setDrafts[index] || {};
    for (const key of ["weight", "reps", "rpe", "extra"]) draft[key] = row.querySelector(`[data-field="${key}"]`).value;
    setDrafts[index] = draft;
  });
}
function renderSetRows(prefill = null) {
  captureSetDrafts();
  const savedCount = setDrafts.filter(draft => draft.id).length;
  const count = Math.max(savedCount, 1, Math.min(30, Number(ui.setCount.value) || 3));
  ui.setCount.value = String(count);
  while (setDrafts.length < count) setDrafts.push({});
  ui.setRows.replaceChildren();
  for (let index = 0; index < count; index++) {
    const draft = setDrafts[index] || {};
    const fragment = ui.setRowTemplate.content.cloneNode(true);
    const row = fragment.querySelector(".set-editor");
    row.dataset.index = String(index);
    row.querySelector("legend").textContent = `Set ${index + 1}${draft.id ? " · saved" : ""}`;
    for (const key of ["weight", "reps", "rpe", "extra"]) row.querySelector(`[data-field="${key}"]`).value = draft[key] ?? (prefill && index === 0 ? (key === "weight" || key === "reps" ? prefill[key] : "") : "");
    const save = row.querySelector('[data-action="save"]');
    save.textContent = draft.id ? "Update set" : "Save set";
    save.addEventListener("click", () => saveSet(index));
    if (draft.id) {
      const del = document.createElement("button"); del.type = "button"; del.className = "text-button delete-set"; del.textContent = "Delete this set";
      del.addEventListener("click", () => deleteSet(index)); row.append(del);
    }
    ui.setRows.append(fragment);
  }
}
async function renderTodaySets() {
  const sets = activeSession ? await DB.sets.where("sessionId").equals(activeSession.id).sortBy("timestamp") : [];
  ui.todaySets.replaceChildren();
  ui.todayPanel.hidden = sets.length === 0;
  const counts = new Map();
  const numberedSets = sets.map(set => {
    const number = (counts.get(set.exerciseId) || 0) + 1;
    counts.set(set.exerciseId, number);
    return { ...set, setNumber: set.setNumber || number };
  });
  for (const set of numberedSets.reverse()) {
    const exercise = await DB.exercises.get(set.exerciseId);
    const row = document.createElement("div"); row.className = "set-item";
    const heading = document.createElement("span"); heading.textContent = `Set ${set.setNumber} · `;
    const title = document.createElement("strong"); title.textContent = exercise?.name || "Exercise";
    const copy = document.createElement("div"); copy.className = "set-copy";
    const main = document.createElement("div"); main.append(heading, title);
    const value = document.createElement("span"); value.textContent = `${set.weight} kg × ${set.reps} reps`;
    const meta = document.createElement("div"); meta.className = "set-meta"; meta.append(value);
    if (set.rpe != null && set.rpe !== "") { const rpe = document.createElement("span"); rpe.textContent = `RPE ${set.rpe}`; meta.append(rpe); }
    copy.append(main, meta);
    if (set.extra) { const note = document.createElement("span"); note.className = "set-note"; note.textContent = set.extra; copy.append(note); }
    const edit = document.createElement("button"); edit.type = "button"; edit.className = "secondary"; edit.textContent = "Edit";
    edit.addEventListener("click", async () => { ui.exerciseSelect.value = String(set.exerciseId); await showLastSet(); const index = setDrafts.findIndex(item => item.id === set.id); if (index >= 0) { ui.setRows.querySelectorAll(".set-editor")[index]?.scrollIntoView({ behavior: "smooth", block: "center" }); ui.setRows.querySelectorAll(".set-editor")[index]?.querySelector('[data-field="reps"]')?.focus(); } });
    row.append(copy, edit); ui.todaySets.append(row);
  }
}
async function saveSet(index) {
  if (!activeSession) return showStatus("Start today’s workout first.", true);
  if (Number(ui.exerciseSelect.value) !== draftsExerciseId) return showStatus("Choose an exercise first.", true);
  const row = ui.setRows.querySelectorAll(".set-editor")[index];
  const weight = Number(row.querySelector('[data-field="weight"]').value);
  const reps = Number(row.querySelector('[data-field="reps"]').value);
  const rpeText = row.querySelector('[data-field="rpe"]').value.trim();
  const rpe = rpeText ? Number(rpeText) : null;
  if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(reps) || reps < 1) return showStatus(`Enter a valid weight and reps for set ${index + 1}.`, true);
  if (rpeText && (!Number.isFinite(rpe) || rpe < 1 || rpe > 10)) return showStatus("RPE must be between 1 and 10.", true);
  const draft = { ...(setDrafts[index] || {}), sessionId: activeSession.id, exerciseId: draftsExerciseId, setNumber: index + 1, weight, reps, rpe, extra: row.querySelector('[data-field="extra"]').value.trim(), timestamp: setDrafts[index]?.timestamp || Date.now() };
  try {
    const wasSaved = Boolean(draft.id);
    if (draft.id) await DB.sets.update(draft.id, draft); else draft.id = await DB.sets.add(draft);
    setDrafts[index] = draft;
    await renderTodaySets(); await renderChart(); renderSetRows();
    showStatus(`Set ${index + 1} ${wasSaved ? "updated" : "saved"}.`);
  } catch (error) { showStatus(`Could not save set: ${error.message}`, true); }
}
async function deleteSet(index) {
  const draft = setDrafts[index];
  if (!draft?.id || !confirm(`Delete set ${index + 1}?`)) return;
  try {
    await DB.sets.delete(draft.id);
    setDrafts.splice(index, 1);
    ui.setCount.value = String(Math.max(1, Number(ui.setCount.value) - 1));
    await Promise.all(setDrafts.map((item, rowIndex) => item.id ? DB.sets.update(item.id, { setNumber: rowIndex + 1 }) : Promise.resolve()));
    setDrafts.forEach((item, rowIndex) => { item.setNumber = rowIndex + 1; });
    await renderTodaySets(); await renderChart(); renderSetRows();
    showStatus("Set deleted.");
  } catch (error) { showStatus(`Could not delete set: ${error.message}`, true); }
}
async function renderChart() {
  const exerciseId = Number(ui.chartExercise.value);
  if (!exerciseId || !window.Chart) { ui.chartEmpty.hidden = false; return; }
  const exerciseSets = await DB.sets.where("exerciseId").equals(exerciseId).sortBy("timestamp");
  if (!exerciseSets.length) {
    if (chart) { chart.destroy(); chart = null; }
    ui.chartCanvas.hidden = true; ui.chartEmpty.hidden = false; return;
  }
  ui.chartCanvas.hidden = false; ui.chartEmpty.hidden = true;
  const points = await Promise.all(exerciseSets.map(async set => {
    const session = await DB.sessions.get(set.sessionId);
    return { label: session?.date || localDateKey(), timestamp: set.timestamp || 0, weight: Number(set.weight) };
  }));
  points.sort((a, b) => a.timestamp - b.timestamp);
  const ctx = ui.chartCanvas.getContext("2d");
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: { labels: points.map(point => formatDate(point.label)), datasets: [{ label: "Weight (kg)", data: points.map(point => point.weight), borderColor: "#b4f36b", backgroundColor: "#b4f36b22", pointBackgroundColor: "#b4f36b", pointRadius: 4, borderWidth: 2, tension: 0.25, fill: true }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: "#d6deea" } } }, scales: {
      x: { ticks: { color: "#a1adbd", maxRotation: 0, autoSkip: true }, grid: { color: "#303b4b" } },
      y: { beginAtZero: false, ticks: { color: "#a1adbd" }, grid: { color: "#303b4b" }, title: { display: true, text: "kg", color: "#a1adbd" } }
    } }
  });
}
function updateReminder() {
  const last = Number(localStorage.getItem("lift-log-last-export") || 0);
  ui.exportReminder.hidden = Boolean(last && Date.now() - last < 7 * 24 * 60 * 60 * 1000);
}
async function exportData() {
  const payload = { app: "Lift Log", version: 1, exportedAt: new Date().toISOString(), exercises: await DB.exercises.toArray(), sessions: await DB.sessions.toArray(), sets: await DB.sets.toArray() };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
  anchor.href = url; anchor.download = `lift-log-${localDateKey()}.json`; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  localStorage.setItem("lift-log-last-export", String(Date.now())); updateReminder(); showStatus("Backup exported.");
}
function validateBackup(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.exercises) || !Array.isArray(value.sessions) || !Array.isArray(value.sets)) throw new Error("This file is not a Lift Log backup.");
  if (value.exercises.length + value.sessions.length + value.sets.length > 100000) throw new Error("Backup has too many records to import.");
  for (const e of value.exercises) if (typeof e.name !== "string" || !e.name.trim()) throw new Error("Backup contains an invalid exercise.");
  for (const s of value.sessions) if (typeof s.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) throw new Error("Backup contains an invalid session date.");
  for (const s of value.sets) {
    if (!Number.isFinite(Number(s.weight)) || !Number.isInteger(Number(s.reps)) || Number(s.reps) < 1) throw new Error("Backup contains an invalid set.");
    if (s.rpe != null && s.rpe !== "" && (!Number.isFinite(Number(s.rpe)) || Number(s.rpe) < 1 || Number(s.rpe) > 10)) throw new Error("Backup contains an invalid RPE value.");
    if (s.extra != null && typeof s.extra !== "string") throw new Error("Backup contains an invalid set note.");
  }
  return value;
}
async function mergeBackup(raw) {
  const backup = validateBackup(raw);
  await DB.transaction("rw", DB.exercises, DB.sessions, DB.sets, async () => {
    const exerciseMap = new Map();
    for (const item of backup.exercises) {
      const name = item.name.trim();
      let existing = item.id != null ? await DB.exercises.get(item.id) : null;
      existing ||= await DB.exercises.where("name").equals(name).first();
      if (existing) exerciseMap.set(String(item.id), existing.id);
      else {
        const data = { name };
        if (Number.isInteger(item.id) && item.id > 0) data.id = item.id;
        const id = await DB.exercises.add(data); exerciseMap.set(String(item.id), id);
      }
    }
    const sessionMap = new Map();
    for (const item of backup.sessions) {
      let existing = item.id != null ? await DB.sessions.get(item.id) : null;
      existing ||= await DB.sessions.where("date").equals(item.date).first();
      if (existing) sessionMap.set(String(item.id), existing.id);
      else {
        const data = { date: item.date };
        if (Number.isInteger(item.id) && item.id > 0) data.id = item.id;
        const id = await DB.sessions.add(data); sessionMap.set(String(item.id), id);
      }
    }
    for (const item of backup.sets) {
      if (item.id != null && await DB.sets.get(item.id)) continue;
      const exerciseId = exerciseMap.get(String(item.exerciseId));
      const sessionId = sessionMap.get(String(item.sessionId));
      if (!exerciseId || !sessionId) continue;
      const data = { sessionId, exerciseId, weight: Number(item.weight), reps: Number(item.reps), timestamp: Number(item.timestamp) || Date.now() };
      if (item.rpe != null && item.rpe !== "") data.rpe = Number(item.rpe);
      if (typeof item.extra === "string" && item.extra.trim()) data.extra = item.extra.trim();
      if (Number.isInteger(item.setNumber) && item.setNumber > 0) data.setNumber = item.setNumber;
      if (Number.isInteger(item.id) && item.id > 0) data.id = item.id;
      try { await DB.sets.add(data); } catch (error) { if (!(error instanceof Dexie.ConstraintError)) throw error; }
    }
  });
}

ui.sessionButton.addEventListener("click", async () => {
  try {
    let session = await DB.sessions.where("date").equals(localDateKey()).first();
    if (!session) { const id = await DB.sessions.add({ date: localDateKey() }); session = await DB.sessions.get(id); }
    setSessionUI(session); await renderTodaySets(); await loadExercises();
    if (exercisesCache.length) { ui.exerciseSelect.focus(); await showLastSet(); }
    else addExercise();
  } catch (error) { showStatus(`Could not start workout: ${error.message}`, true); }
});
function addExercise() {
  const name = prompt("Exercise name (for example, Squat):");
  if (name === null) return;
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) { showStatus("Enter an exercise name.", true); return; }
  DB.exercises.where("name").equalsIgnoreCase(clean).first().then(async existing => {
    const id = existing?.id ?? await DB.exercises.add({ name: clean });
    await loadExercises(); ui.exerciseSelect.value = String(id); await showLastSet(); ui.setRows.querySelector('[data-field="weight"]')?.focus();
  }).catch(error => showStatus(error.message, true));
}
async function renameExercise(exercise) {
  const proposed = prompt("Rename exercise:", exercise.name);
  if (proposed === null) return;
  const name = proposed.trim().replace(/\s+/g, " ");
  if (!name) return showStatus("Exercise name cannot be empty.", true);
  try {
    const duplicate = await DB.exercises.where("name").equalsIgnoreCase(name).first();
    if (duplicate && duplicate.id !== exercise.id) return showStatus("An exercise with that name already exists.", true);
    await DB.exercises.update(exercise.id, { name });
    await loadExercises(); await renderTodaySets();
    showStatus("Exercise renamed.");
  } catch (error) { showStatus(`Could not rename exercise: ${error.message}`, true); }
}
async function deleteExercise(exercise) {
  try {
    const setCount = await DB.sets.where("exerciseId").equals(exercise.id).count();
    const detail = setCount ? ` This also permanently deletes its ${setCount} logged set${setCount === 1 ? "" : "s"} and chart history.` : "";
    if (!confirm(`Delete “${exercise.name}”?${detail}`)) return;
    await DB.transaction("rw", DB.exercises, DB.sets, async () => {
      await DB.sets.where("exerciseId").equals(exercise.id).delete();
      await DB.exercises.delete(exercise.id);
    });
    if (Number(ui.exerciseSelect.value) === exercise.id) ui.exerciseSelect.value = "";
    await loadExercises(); await renderTodaySets(); await showLastSet();
    showStatus("Exercise deleted.");
  } catch (error) { showStatus(`Could not delete exercise: ${error.message}`, true); }
}
ui.addExerciseButton.addEventListener("click", addExercise);
ui.exerciseSelect.addEventListener("change", showLastSet);
ui.setCount.addEventListener("change", () => renderSetRows());
ui.chartExercise.addEventListener("change", renderChart);
$("exportButton").addEventListener("click", exportData);
$("backupExport").addEventListener("click", exportData);
$("reminderExport").addEventListener("click", exportData);
$("importButton").addEventListener("click", () => ui.importFile.click());
ui.importFile.addEventListener("change", async () => {
  const file = ui.importFile.files[0]; if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("Backup file is larger than 10 MB.");
    await mergeBackup(JSON.parse(await file.text()));
    await loadTodaySession(); await loadExercises(); await renderTodaySets(); await showLastSet();
    showStatus("Backup merged successfully.");
  } catch (error) { showStatus(`Import failed: ${error.message}`, true); }
  finally { ui.importFile.value = ""; }
});

async function init() {
  ui.sessionDate.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date());
  updateReminder();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").catch(error => console.warn("Service worker registration failed", error));
  }
  try {
    await DB.open(); await loadTodaySession(); await loadExercises();
    if (!window.Chart) showStatus("Charts need one online load before they work offline.");
  } catch (error) {
    showStatus("Storage could not open. Use a current browser with site storage enabled.", true);
    console.error(error);
  }
}
init();

