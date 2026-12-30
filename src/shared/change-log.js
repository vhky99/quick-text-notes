// Change log, saved in data.log.csv next to data.json.
//
// Each entry first goes to chrome.storage.local (one "log:<id>" key per entry, saved
// together with the data). flushLog() then appends it to the file without reading the
// file again. Without a data folder, entries stay in chrome.storage.local.
// "logCleaned" is the last time expired entries were removed.

import { getFile, writeText, appendText } from "./file.js";

export const LOG_FILE_NAME = "data.log.csv";
export const LOG_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;
const KEY_PREFIX = "log:";
const COLUMNS = ["time", "action", "group", "before", "after", "id"];
const HEADER = COLUMNS.join(",") + "\r\n";
const BOM = "\uFEFF"; // lets Excel detect UTF-8

let lastTime = 0;

// ===== ENTRY =====

// before/after: a note's text, a group or a list of groups; null if there is none
export function createLogEntry(action, group, before, after) {
    // Always increasing, so changes made within the same millisecond stay in order
    lastTime = Math.max(Date.now(), lastTime + 1);
    return {
        time: new Date(lastTime).toISOString(),
        action,
        group: group ?? "",
        before: toText(before),
        after: toText(after),
        id: crypto.randomUUID()
    };
}

function toText(value) {
    if (value === null) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(toText).join("\n\n");
    return [value.name, ...value.notes.map(note => `  • ${note}`)].join("\n");
}

// The data to pass to chrome.storage.local.set() to save an entry
export function toStorageItem(entry) {
    return { [KEY_PREFIX + entry.id]: entry };
}

// ===== READ / WRITE =====

// Append queued entries to the file
export function flushLog(dir) {
    return withLock(() => appendQueued(dir));
}

// Return the whole log (oldest first) and remove expired entries
export function readLog(dir) {
    return withLock(() => readAndClean(dir));
}

// Append queued entries and remove expired ones. The whole file has to be read to find
// expired entries, so that part runs at most once a day
export function cleanLog(dir) {
    return withLock(async () => {
        const { logCleaned = 0 } = await chrome.storage.local.get("logCleaned");
        if (Math.abs(Date.now() - logCleaned) < DAY) return appendQueued(dir);

        await readAndClean(dir);
        await chrome.storage.local.set({ logCleaned: Date.now() });
    });
}

async function readAndClean(dir) {
    if (!dir) {
        const queued = await getQueued();
        await removeQueued(queued.filter(isExpired));
        return queued.filter(entry => !isExpired(entry));
    }

    await appendQueued(dir);
    const file = await getFile(dir, LOG_FILE_NAME);
    if (!file) return [];

    const saved = parseLog(await file.text());
    // Drop duplicate ids: the popup may have closed after writing the file but before clearing the queue
    const byId = new Map(saved.map(entry => [entry.id, entry]));
    const entries = [...byId.values()].filter(entry => !isExpired(entry)).sort(byTime);

    if (entries.length !== saved.length) {
        await writeText(dir, LOG_FILE_NAME, BOM + HEADER + entries.map(toRow).join(""));
    }
    return entries;
}

export function clearLog(dir) {
    return withLock(async () => {
        if (dir && await getFile(dir, LOG_FILE_NAME)) await writeText(dir, LOG_FILE_NAME, BOM + HEADER);
        await removeQueued(await getQueued());
    });
}

async function appendQueued(dir) {
    if (!dir) return;
    const queued = await getQueued();
    if (queued.length === 0) return;

    const rows = queued.map(toRow).join("");
    const file = await getFile(dir, LOG_FILE_NAME);
    if (file) {
        // Read only the beginning, to make sure this is a log file
        checkHeader(await file.slice(0, BOM.length * 3 + HEADER.length).text());
        await appendText(dir, LOG_FILE_NAME, rows);
    } else {
        await writeText(dir, LOG_FILE_NAME, BOM + HEADER + rows);
    }
    await removeQueued(queued);
}

// The popup and the log page can be open together, so the lock is shared between pages
function withLock(action) {
    return navigator.locks.request("change-log", action);
}

function isExpired(entry) {
    return Date.now() - Date.parse(entry.time) > LOG_DAYS * DAY;
}

function byTime(a, b) {
    return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
}

// ===== QUEUE =====

async function getQueued() {
    const storage = chrome.storage.local;
    // getKeys() avoids loading all notes just to find the log entries (Chrome 130+)
    const keys = storage.getKeys ? await storage.getKeys() : Object.keys(await storage.get(null));
    const logKeys = keys.filter(key => key.startsWith(KEY_PREFIX));
    if (logKeys.length === 0) return [];
    return Object.values(await storage.get(logKeys)).sort(byTime);
}

function removeQueued(entries) {
    return chrome.storage.local.remove(entries.map(entry => KEY_PREFIX + entry.id));
}

// ===== CSV (RFC 4180) =====

// Excel runs a cell starting with one of these characters as a formula. Such text is saved
// with an extra ' in front, which is removed again when reading. Text that already has ' in
// front of them gets one more, so reading always returns the original text
const FORMULA = /^'*[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;
const ESCAPED_FORMULA = /^'+[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;

function toRow(entry) {
    return COLUMNS.map(column => toCell(entry[column])).join(",") + "\r\n";
}

function toCell(value) {
    const text = FORMULA.test(value) ? "'" + value : value;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function fromCell(text) {
    return ESCAPED_FORMULA.test(text) ? text.slice(1) : text;
}

function checkHeader(text) {
    if (!text.replace(BOM, "").startsWith(HEADER)) {
        throw new Error(`${LOG_FILE_NAME} is not a valid log file`);
    }
}

function parseLog(text) {
    checkHeader(text);
    const rows = parseCsv(text).slice(1);
    if (rows.some(row => row.length !== COLUMNS.length)) {
        throw new Error(`${LOG_FILE_NAME} has a damaged row`);
    }
    return rows.map(row => Object.fromEntries(COLUMNS.map((column, i) => [column, fromCell(row[i])])));
}

function parseCsv(text) {
    // Each match is one cell (quoted or not) and the separator after it
    const cellPattern = /(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n]*))(,|\r?\n|$)/y;
    const rows = [];
    let row = [];

    while (cellPattern.lastIndex < text.length) {
        const match = cellPattern.exec(text);
        if (!match) throw new Error(`${LOG_FILE_NAME} has a damaged row`);

        row.push(match[1]?.replaceAll('""', '"') ?? match[2]);
        if (match[3] !== ",") {
            rows.push(row);
            row = [];
        }
    }
    return rows;
}
