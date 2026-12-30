import { loadGroups, readFolder, connectFolder, requestAccess, isSameData, toPlainGroups } from "../shared/storage.js";
import { createLogEntry } from "../shared/change-log.js";

const statusEl = document.getElementById("status");
const chooseBtn = document.getElementById("chooseBtn");
const reconnectBtn = document.getElementById("reconnectBtn");
const conflictEl = document.getElementById("conflict");

document.getElementById("useFileBtn").addEventListener("click", () => resolveConflict("file"));
document.getElementById("keepNotesBtn").addEventListener("click", () => resolveConflict("current"));
chooseBtn.addEventListener("click", () => run(chooseFolder));
reconnectBtn.addEventListener("click", () => run(reconnect));

let conflict = null; // { dir, file, current } while the user has to choose which notes to use

run(refresh);

async function run(action) {
    try {
        await action();
    } catch (err) {
        if (err.name === "AbortError") return; // the user closed the dialog
        console.error(err);
        statusEl.textContent = `⚠️ ${err.message}`;
    }
}

async function refresh() {
    const { status } = await loadGroups();
    const file = `${status.folderName}/data.json`;

    statusEl.textContent = {
        none: "No folder selected. Notes are only stored in this browser.",
        ok: `✅ Using ${file}`,
        permission: `⚠️ Chrome needs your permission to use ${file} again. Choose "Allow on every visit" if you are offered it.`,
        error: `⚠️ Could not use ${file}: ${status.message}. For now, notes are kept in this browser.`
    }[status.state];

    reconnectBtn.hidden = status.state !== "permission";
    chooseBtn.textContent = status.state === "none" ? "Choose folder" : "Choose another folder";
}

async function reconnect() {
    await requestAccess();
    await refresh();
}

async function chooseFolder() {
    const dir = await showDirectoryPicker({ id: "notes-data", mode: "readwrite" });
    setConflict(null);

    let file;
    try {
        file = await readFolder(dir);
    } catch (err) {
        throw new Error(`Could not read data.json in "${dir.name}", nothing was changed: ${err.message}`);
    }
    const { groups: current } = await loadGroups();

    // Both sides have different notes: let the user decide
    if (file && current.length > 0 && !isSameData(file, current)) {
        setConflict({ dir, file, current });
        return;
    }
    await connectFolder(dir, file ? null : current);
    await refresh();
}

function setConflict(value) {
    conflict = value;
    conflictEl.hidden = !value;
    if (value) {
        document.getElementById("conflictText").textContent =
            `"${value.dir.name}" already has a data.json with ${value.file.length} group(s). ` +
            `You currently have ${value.current.length} group(s). Which notes do you want to use?`;
    }
}

function resolveConflict(source) {
    const { dir, file, current } = conflict;
    const [before, after] = source === "file" ? [current, file] : [file, current];
    const logEntry = createLogEntry("replace-all", null, toPlainGroups(before), toPlainGroups(after));
    setConflict(null);

    return run(async () => {
        await connectFolder(dir, source === "file" ? null : current, logEntry);
        await refresh();
    });
}
