import { loadGroups, saveGroups, saveOpenState, cleanSavedLog } from "../shared/storage.js";
import { createLogEntry } from "../shared/change-log.js";
import { enableGroupSort } from "./group-sort.js";

const container = document.getElementById("groupContainer");
const toggleAllBtn = document.getElementById("toggleAllBtn");
const toast = document.getElementById("toast");
const fileStatusBtn = document.getElementById("fileStatus");

// Kept in memory; read from the file/storage only once, when the popup opens
let groups = [];
const groupByElement = new WeakMap(); // .group element -> group data
let toastTimer;

init();

async function init() {
    const loaded = await loadGroups();
    groups = loaded.groups;
    renderGroups();
    showFileStatus(loaded.status);

    // Commit the initial layout before enabling animations, so none run when the popup opens
    container.offsetHeight;
    container.classList.add("animated");

    container.addEventListener("click", onContainerClick);
    enableGroupSort(container, sortGroups);
    toggleAllBtn.addEventListener("click", toggleAll);
    document.getElementById("addGroupBtn").addEventListener("click", addGroup);
    fileStatusBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());
    document.getElementById("logBtn").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("src/log/log.html") }));

    // Once the UI is ready: write queued log entries and remove expired ones
    cleanSavedLog().catch(err => console.error("Change log:", err));
}

// ===== STORAGE =====

// Save immediately, without debouncing: the popup can be closed at any time
async function save(action, groupName, before, after) {
    const status = await saveGroups(groups, createLogEntry(action, groupName, before, after));
    showFileStatus(status);
    if (status.state === "unsaved") showToast("⚠️ Could not save");
}

function showFileStatus({ state, folderName, message }) {
    fileStatusBtn.textContent = {
        none: "📁 Choose a folder for data.json",
        ok: `💾 ${folderName}/data.json`,
        permission: "⚠️ Allow access to data.json again",
        error: "⚠️ Could not use data.json",
        unsaved: "⚠️ Not saved. Closing this loses the change"
    }[state];
    fileStatusBtn.title = message ?? "Data folder settings";
    fileStatusBtn.classList.toggle("warning", state !== "none" && state !== "ok");
}

// ===== RENDER =====

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function renderGroups() {
    const fragment = document.createDocumentFragment();
    groups.forEach(g => fragment.appendChild(createGroupElement(g)));
    container.replaceChildren(fragment);
    updateToggleAllBtn();
}

function createGroupElement(group) {
    const groupEl = createElement("div", "group");
    const header = createElement("div", "group-header");
    header.draggable = true;
    const actions = createElement("div", "actions");

    actions.append(
        createElement("button", "small-btn rename-group", "✏️"),
        createElement("button", "small-btn delete-group", "🗑️"),
        createElement("button", "small-btn toggle")
    );
    header.append(createElement("span", "", group.name), actions);
    groupEl.append(header, createElement("div", "notes"));

    groupByElement.set(groupEl, group);
    setOpen(groupEl, Boolean(group.isOpen));
    return groupEl;
}

function createNoteElement(note) {
    const item = createElement("div", "note-item");
    const actions = createElement("div", "actions");

    actions.append(
        createElement("button", "small-btn edit-note", "✏️"),
        createElement("button", "small-btn delete-note", "❌")
    );
    item.append(createElement("span", "", note), actions);
    return item;
}

function renderNotes(notesEl, notes) {
    const fragment = document.createDocumentFragment();
    notes.forEach(note => fragment.appendChild(createNoteElement(note)));

    const inputRow = createElement("div", "input-row");
    const input = document.createElement("input");
    input.placeholder = "Add note...";
    inputRow.append(input, createElement("button", "add-btn", "+"));
    fragment.appendChild(inputRow);

    notesEl.appendChild(fragment);
}

// ===== OPEN / CLOSE =====

function setOpen(groupEl, isOpen) {
    const group = groupByElement.get(groupEl);
    const notesEl = groupEl.querySelector(".notes");

    // Notes of a closed group are only built the first time it is opened
    if (isOpen && !notesEl.hasChildNodes()) renderNotes(notesEl, group.notes);

    group.isOpen = isOpen;
    groupEl.classList.toggle("open", isOpen);
    groupEl.querySelector(".toggle").textContent = isOpen ? "▼" : "▲";
}

// Close all if at least one group is open, otherwise open all
function toggleAll() {
    const isOpen = !groups.some(g => g.isOpen);

    for (const groupEl of container.children) {
        if (groupByElement.get(groupEl).isOpen !== isOpen) setOpen(groupEl, isOpen);
    }
    updateToggleAllBtn();
    saveOpenState(groups);
}

function updateToggleAllBtn() {
    toggleAllBtn.hidden = groups.length === 0;
    toggleAllBtn.textContent = groups.some(g => g.isOpen) ? "Collapse all" : "Expand all";
}

// ===== EVENTS =====

// A single listener for all groups and notes
function onContainerClick(e) {
    const groupEl = e.target.closest(".group");
    if (!groupEl || e.target.closest(".edit-box")) return;

    const group = groupByElement.get(groupEl);
    const noteEl = e.target.closest(".note-item");

    if (e.target.closest(".delete-group")) deleteGroup(groupEl, group);
    else if (e.target.closest(".rename-group")) renameGroup(groupEl, group);
    else if (e.target.closest(".edit-note")) editNote(noteEl, group);
    else if (e.target.closest(".delete-note")) deleteNote(noteEl, group);
    else if (e.target.closest(".add-btn")) addNote(groupEl, group);
    else if (noteEl) copyNote(group.notes[getIndex(noteEl)]);
    else if (e.target.closest(".group-header")) {
        setOpen(groupEl, !group.isOpen);
        updateToggleAllBtn();
        saveOpenState(groups);
    }
}

// Position of an element in its parent, which matches its position in the data array
function getIndex(element) {
    return Array.prototype.indexOf.call(element.parentNode.children, element);
}

function addGroup() {
    const name = prompt("Group name:");
    if (!name) return;

    const group = { name, notes: [], isOpen: true };
    groups.push(group);
    container.appendChild(createGroupElement(group));
    updateToggleAllBtn();
    save("add-group", name, null, { name, notes: [] });
}

function deleteGroup(groupEl, group) {
    if (!confirm(`Delete group "${group.name}"?`)) return;

    groups.splice(getIndex(groupEl), 1);
    groupEl.remove();
    updateToggleAllBtn();
    save("delete-group", group.name, { name: group.name, notes: group.notes }, null);
    showToast("Group deleted");
}

// Update the data to match the displayed group order
function sortGroups() {
    const before = toOrderText(groups);
    groups = Array.from(container.children, groupEl => groupByElement.get(groupEl));
    save("sort-groups", null, before, toOrderText(groups));
}

function toOrderText(list) {
    return list.map((g, i) => `${i + 1}. ${g.name}`).join("\n");
}

function renameGroup(groupEl, group) {
    editText(groupEl.querySelector(".group-header span"), "input", name => {
        const oldName = group.name;
        group.name = name;
        save("rename-group", oldName, oldName, name);
        showToast("Group renamed");
    });
}

function addNote(groupEl, group) {
    const input = groupEl.querySelector(".input-row input");
    const note = input.value.trim();
    if (!note) return;

    group.notes.push(note);
    input.parentNode.before(createNoteElement(note));
    input.value = "";
    save("add-note", group.name, null, note);
}

function editNote(noteEl, group) {
    // A textarea keeps multi-line notes intact (data.json may contain them)
    editText(noteEl.querySelector("span"), "textarea", note => {
        const index = getIndex(noteEl);
        const oldNote = group.notes[index];
        group.notes[index] = note;
        save("update-note", group.name, oldNote, note);
        showToast("Note updated");
    });
}

// Edit the label's text in place. Enter or clicking elsewhere saves, Esc cancels.
// onSave is only called if the text actually changed and is not empty
function editText(label, tag, onSave) {
    const row = label.parentNode;
    const editor = createElement(tag, "edit-box");
    editor.value = label.textContent;
    const original = editor.value;
    const isDraggable = row.draggable;
    let isDone = false;

    const finish = shouldSave => {
        if (isDone) return; // removing the editor from the page also fires blur
        isDone = true;

        const value = editor.value.trim();
        const isChanged = editor.value !== original && value !== original;
        editor.replaceWith(label);
        row.classList.remove("editing");
        row.draggable = isDraggable;

        if (shouldSave && value && isChanged) {
            label.textContent = value;
            onSave(value);
        }
    };

    editor.addEventListener("blur", () => finish(true));
    editor.addEventListener("keydown", e => {
        if (e.isComposing) return; // an input method (IME) is still composing
        if (e.key === "Enter" && !e.shiftKey) finish(true);
        else if (e.key === "Escape") finish(false);
        else return;
        e.preventDefault(); // by default, Esc would also close the popup
    });

    row.classList.add("editing");
    row.draggable = false; // allow selecting text in the editor
    label.replaceWith(editor);
    editor.focus();
    editor.select();
}

function deleteNote(noteEl, group) {
    const [note] = group.notes.splice(getIndex(noteEl), 1);
    noteEl.remove();
    save("delete-note", group.name, note, null);
    showToast("Note deleted");
}

async function copyNote(note) {
    try {
        await navigator.clipboard.writeText(note);
        showToast("Copied!");
    } catch (err) {
        console.error("Copy failed:", err);
        showToast("Copy failed");
    }
}

function showToast(msg) {
    clearTimeout(toastTimer);
    toast.textContent = msg;
    toast.style.display = "block";
    toastTimer = setTimeout(() => {
        toast.style.display = "none";
    }, 3000);
}
