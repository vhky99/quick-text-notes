// Reads and writes the data; shared by the popup, settings and log pages.
//
// - data.json in the folder chosen by the user is the main copy.
// - chrome.storage.local keeps a second copy so the popup still works when there is
//   no folder, no permission or the file is broken. Keys:
//     noteGroups    list of groups (including isOpen, which is not written to the file)
//     pendingFile   true when there are changes not yet written to the file
//     fileModified  the file's lastModified at the last sync

import { getFile, writeText } from "./file.js";
import { flushLog, readLog, cleanLog, clearLog, toStorageItem } from "./change-log.js";

const FILE_NAME = "data.json";
const ACCESS = { mode: "readwrite" };

let folder = null;       // FileSystemDirectoryHandle
let hasAccess = false;   // permission to use folder is granted
let canUseFile = false;  // permission is granted and the file is readable
let fileModified;
let status = { state: "none" };

// ===== LOAD =====

// status.state: "none" | "ok" | "permission" | "error"
export async function loadGroups() {
    const [stored, savedFolder] = await Promise.all([
        chrome.storage.local.get(["noteGroups", "pendingFile", "fileModified"]),
        getSavedFolder()
    ]);
    let groups = stored.noteGroups ?? await loadBundledGroups();

    folder = savedFolder;
    fileModified = stored.fileModified;
    canUseFile = false;
    hasAccess = folder !== null && await folder.queryPermission(ACCESS) === "granted";

    if (!folder) {
        status = { state: "none" };
    } else if (!hasAccess) {
        status = { state: "permission", folderName: folder.name };
    } else {
        try {
            groups = await syncWithFile(groups, stored.pendingFile);
            canUseFile = true;
            status = { state: "ok", folderName: folder.name };
        } catch (err) {
            setError(err);
        }
    }
    return { groups, status };
}

async function syncWithFile(groups, hasPendingChanges) {
    const file = await getFile(folder, FILE_NAME);

    if (!file || hasPendingChanges) {
        await writeDataFile(groups);
        return groups;
    }
    // No need to read the content if the file has not changed since last time
    if (file.lastModified === fileModified) return groups;

    const fileGroups = parseGroups(await file.text(), groups);
    fileModified = file.lastModified;
    await chrome.storage.local.set({ noteGroups: fileGroups, fileModified });
    return fileGroups;
}

// Optional default data bundled with the extension, only used when nothing is saved yet
async function loadBundledGroups() {
    try {
        const res = await fetch(chrome.runtime.getURL(FILE_NAME));
        const groups = parseGroups(await res.text());
        await chrome.storage.local.set({ noteGroups: groups });
        return groups;
    } catch (err) {
        console.warn("No usable bundled data.json, starting with an empty list:", err);
        return [];
    }
}

// ===== SAVE =====

let latestGroups;
let isDirty = false;
let writing = null;
let lastSaveId = 0;
let copyError = null; // set while the copy in chrome.storage.local is outdated

// Saves a group/note change with the log entry describing it; returns the file status
// afterwards, or state "unsaved" if the change could not be saved anywhere
export async function saveGroups(groups, logEntry) {
    const saveId = ++lastSaveId;
    latestGroups = groups;
    isDirty = true;

    // Mark as pending before writing: if the popup closes midway, the next open finishes the write
    try {
        await chrome.storage.local.set({
            noteGroups: groups,
            pendingFile: folder !== null,
            ...toStorageItem(logEntry)
        });
        // Saves can overlap: only the newest one tells whether the copy is up to date
        if (saveId === lastSaveId) copyError = null;
    } catch (err) {
        console.error("Browser storage:", err);
        if (saveId === lastSaveId) {
            copyError = err;
            isDirty = true; // the file is now the only place left, so write it again
        }
    }

    if (canUseFile) {
        writing ??= flush().finally(() => { writing = null; });
        await writing;
    }
    return copyError && status.state !== "ok" ? { state: "unsaved", message: copyError.message } : status;
}

// Collapsing a group is only UI state, so the file is not written
export function saveOpenState(groups) {
    return chrome.storage.local.set({ noteGroups: groups });
}

// Writes one at a time; changes that arrive during a write are combined into the next one
async function flush() {
    try {
        while (isDirty) {
            isDirty = false;
            await writeDataFile(latestGroups, () => !isDirty);
            // A log error does not affect the data; the entries stay queued
            await flushLog(folder).catch(err => console.error("Change log:", err));
        }
        status = { state: "ok", folderName: folder.name };
    } catch (err) {
        setError(err);
    }
    return status;
}

function setError(err) {
    console.error("data.json:", err);
    status = { state: "error", folderName: folder.name, message: err.message };
}

// ===== LOG =====

// Writes queued entries, removes expired ones and returns the log
export function loadLog() {
    return readLog(hasAccess ? folder : null);
}

// Writes queued entries; removes expired ones at most once a day
export function cleanSavedLog() {
    return cleanLog(hasAccess ? folder : null);
}

export function clearSavedLog() {
    return clearLog(hasAccess ? folder : null);
}

// ===== FOLDER =====

// Returns the groups in the folder's data.json, or null if there is no file
export async function readFolder(dir) {
    const file = await getFile(dir, FILE_NAME);
    return file && parseGroups(await file.text());
}

// Uses dir as the data folder. If groupsToWrite is given, writes it to data.json (creating
// it if needed); otherwise leaves the file for the next loadGroups() to read
export async function connectFolder(dir, groupsToWrite, logEntry) {
    folder = dir;
    fileModified = null;

    if (groupsToWrite) await writeDataFile(groupsToWrite);
    else await chrome.storage.local.set({ pendingFile: false, fileModified });

    await saveFolder(dir);
    if (logEntry) await chrome.storage.local.set(toStorageItem(logEntry));
}

// Must be called from a user click
export async function requestAccess() {
    const dir = folder ?? await getSavedFolder();
    return await dir.requestPermission(ACCESS) === "granted";
}

// ===== FILE =====

export function isSameData(a, b) {
    return toText(a) === toText(b);
}

// Drops the UI state and keeps only the data
export function toPlainGroups(groups) {
    return groups.map(({ isOpen, ...group }) => group);
}

function toText(groups) {
    return JSON.stringify({ groups: toPlainGroups(groups) }, null, 2) + "\n";
}

// isOpen is not in the file: keep it from the current group with the same name, open by default
function parseGroups(text, currentGroups = []) {
    const groups = JSON.parse(text)?.groups;
    const isValid = Array.isArray(groups) && groups.every(g =>
        typeof g?.name === "string" &&
        Array.isArray(g.notes) && g.notes.every(note => typeof note === "string"));
    if (!isValid) throw new Error('Expected { "groups": [{ "name": "...", "notes": ["..."] }] }');

    const openByName = new Map(currentGroups.map(g => [g.name, g.isOpen]));
    return groups.map(g => ({ ...g, isOpen: openByName.get(g.name) ?? true }));
}

async function writeDataFile(groups, isLatest = () => true) {
    const text = toText(groups);
    const current = await getFile(folder, FILE_NAME);

    if (current && current.lastModified !== fileModified) {
        // The file was changed elsewhere: keep that version before overwriting it
        const currentText = await current.text();
        if (currentText !== text) {
            await writeText(folder, `data.backup-${Date.now()}.json`, currentText);
        }
    }
    fileModified = await writeText(folder, FILE_NAME, text);
    if (!isLatest()) return;

    // If the browser copy is outdated, forget the sync state so the next open reads the file
    if (copyError) await chrome.storage.local.remove(["pendingFile", "fileModified"]);
    else await chrome.storage.local.set({ pendingFile: false, fileModified });
}

// ===== INDEXEDDB =====
// Folder handles cannot be stored in chrome.storage

function withStore(mode, action) {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open("notes-manager", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("handles");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction("handles", mode);
            const request = action(tx.objectStore("handles"));
            tx.oncomplete = () => { db.close(); resolve(request.result); };
            tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        };
    });
}

async function getSavedFolder() {
    return await withStore("readonly", store => store.get("folder")) ?? null;
}

function saveFolder(dir) {
    return withStore("readwrite", store => store.put(dir, "folder"));
}
