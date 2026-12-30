// Read and write files in a folder (FileSystemDirectoryHandle)

// Returns null if the file does not exist; an empty file counts as missing
export async function getFile(dir, name) {
    try {
        const file = await (await dir.getFileHandle(name)).getFile();
        return file.size > 0 ? file : null;
    } catch (err) {
        if (err.name === "NotFoundError") return null;
        throw err;
    }
}

// Overwrites the whole file (creating it if needed) and returns its new lastModified
export async function writeText(dir, name, text) {
    const handle = await dir.getFileHandle(name, { create: true });
    // The real file is only replaced on close(), so it is never left half-written
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return (await handle.getFile()).lastModified;
}

// Appends to the end of an existing file
export async function appendText(dir, name, text) {
    const handle = await dir.getFileHandle(name);
    const { size } = await handle.getFile();
    const writable = await handle.createWritable({ keepExistingData: true });
    await writable.write({ type: "write", position: size, data: text });
    await writable.close();
}
