import { loadGroups, loadLog, clearSavedLog } from "../shared/storage.js";
import { LOG_DAYS, LOG_FILE_NAME } from "../shared/change-log.js";

const ACTIONS = {
    "add-note": "➕ Note added",
    "update-note": "✏️ Note updated",
    "delete-note": "❌ Note deleted",
    "add-group": "➕ Group added",
    "rename-group": "✏️ Group renamed",
    "delete-group": "🗑️ Group deleted",
    "sort-groups": "↕️ Groups reordered",
    "replace-all": "🔄 All notes replaced"
};

const statusEl = document.getElementById("status");
const entriesEl = document.getElementById("entries");
const clearBtn = document.getElementById("clearBtn");
let shownIds = ""; // ids of the entries on the page

document.getElementById("info").textContent =
    `Changes made in the extension, newest first. Entries older than ${LOG_DAYS} days are deleted automatically.`;
clearBtn.addEventListener("click", clear);
window.addEventListener("focus", refresh); // update when returning from the popup

refresh();

async function refresh() {
    try {
        const { status } = await loadGroups();
        const entries = await loadLog();
        const isLocked = status.state === "permission";

        // Entries never change once logged, so the same ids mean the page is up to date
        const ids = entries.map(entry => entry.id).join();
        if (ids !== shownIds) {
            entriesEl.replaceChildren(...entries.reverse().map(createEntryElement));
            shownIds = ids;
        }
        clearBtn.hidden = entries.length === 0 || isLocked;
        statusEl.textContent = isLocked
            ? `⚠️ Chrome needs your permission to read ${status.folderName}/${LOG_FILE_NAME}. Click the ⚠️ line in the popup to allow it. Only recent entries are shown.`
            : entries.length === 0 ? "No changes logged." : "";
    } catch (err) {
        console.error(err);
        entriesEl.replaceChildren();
        shownIds = "";
        statusEl.textContent = `⚠️ Could not read the log: ${err.message}. Clearing the log starts a new one.`;
        clearBtn.hidden = false;
    }
}

async function clear() {
    if (!confirm("Delete all log entries? This cannot be undone.")) return;
    try {
        await clearSavedLog();
    } catch (err) {
        console.error(err);
        statusEl.textContent = `⚠️ Could not clear the log: ${err.message}`;
        return;
    }
    await refresh();
}

function createElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function createEntryElement(entry) {
    const element = createElement("div", "group log-entry");
    const header = createElement("div", "log-header");
    const title = ACTIONS[entry.action] ?? entry.action;
    header.append(
        createElement("b", "", entry.group ? `${title} · ${entry.group}` : title),
        createElement("time", "", new Date(entry.time).toLocaleString())
    );

    const values = createElement("div", "log-values");
    values.append(createValueElement("Before", entry.before), createValueElement("After", entry.after));
    element.append(header, values);
    return element;
}

function createValueElement(label, value) {
    const element = createElement("div", "log-value");
    element.append(createElement("span", "", label), createElement("pre", "", value || "(none)"));
    return element;
}
