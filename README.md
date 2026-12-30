# 📘 Notes Manager

A Chrome extension for storing frequently used keywords and text snippets in groups. Click a note to copy it to your clipboard.

## Features

- Create, rename, reorder and delete groups
- Add, edit and delete notes within each group
- Copy a note with a single click
- Collapse or expand one group or all groups at once, with the state remembered the next time you open the popup
- Read from and save to a `data.json` file in a folder you choose
- Keep a log of changes, with the content before and after each one, for 7 days
- Data stays on your computer and is never sent anywhere

## Installation

1. Clone or download this repository.
2. (Optional) Create a `data.json` file if you want to start with some notes already in place. See [Initial data](#initial-data-optional).
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.

## Usage

| Action | How |
| --- | --- |
| Create a group | Click **+ Add Group** and enter a name |
| Add a note | Type in the group's **Add note...** field and click **+** |
| Copy a note | Click the note |
| Edit a note | Click ✏️ on the note (Shift+Enter adds a line) |
| Rename a group | Click ✏️ on the group header |
| Reorder groups | Drag a group by its header (⠿). Notes inside a group cannot be reordered |
| Save or cancel an edit | Press Enter or click elsewhere to save, Esc to cancel |
| Collapse or expand a group | Click the group header |
| Collapse or expand all groups | Click **Collapse all** / **Expand all** at the top |
| Delete a note | Click ❌ (deletes immediately, without confirmation) |
| Delete a group | Click 🗑️ and confirm |
| View the change log | Click **🕘 Log** at the top |
| Choose or change the data folder | Click the 📁 / 💾 line under the title |

## Data file

By default, notes are only stored in the browser. To keep them in a file:

1. Open the popup and click **📁 Choose a folder for data.json**.
2. Click **Choose folder**, pick a folder and allow Chrome to edit files in it.

From then on:

- **`data.json` is created** in that folder if it does not exist, using your current notes.
- **If the folder already has a `data.json`** with different notes, you choose whether to use the file or keep your current notes.
- **Opening the popup** loads changes made to the file outside the extension.
- **Adding, editing or deleting** a group or note, or reordering groups, saves the file right away.
- **If the file was changed elsewhere** just before the extension saves, that version is kept as `data.backup-<timestamp>.json` in the same folder.

Chrome may ask for permission again after a restart. When the popup shows **⚠️ Allow access to data.json again**, click it, then click **Allow access again** and choose **Allow on every visit** if it is offered. Until then, changes are kept in the browser and written to the file once access is restored.

Chrome does not allow some system folders to be selected. Use a regular subfolder instead, such as `Documents/notes`.

## Change log

Click **🕘 Log** in the popup to see what was added, edited, reordered, deleted or replaced, with the content before and after each change. Use it to recover something you deleted or changed by mistake: find the entry and copy the text from its **Before** column.

- The log is saved as `data.log.csv` next to `data.json`, and can be opened in Excel or any text editor. Without a data folder, it is kept in the browser.
- View the file rather than saving it from Excel, which may change the format so that the extension can no longer read it.
- Entries older than 7 days are deleted automatically when you open the log, and once a day when you open the popup.
- In the file, text starting with `=`, `+`, `-` or `@` has an extra `'` in front, so that Excel does not run it as a formula. The log page shows the original text.
- **Clear log** deletes all entries immediately. Your notes are not affected.
- Only changes made in the extension are logged, not edits made directly to `data.json`.

The log contains the full text of deleted and edited notes. Clear it if you removed something sensitive.

## Initial data (optional)

When there is no saved data yet, the extension loads its groups from a `data.json` file in the same folder as `manifest.json`:

```json
{
  "groups": [
    {
      "name": "Git",
      "notes": ["git status", "git pull --rebase"]
    },
    {
      "name": "Email",
      "notes": ["Thank you for your reply."]
    }
  ]
}
```

- `data.json` is listed in `.gitignore`, so it is not included in the repository. Without it, the extension still works and starts with an empty list.
- This bundled file is only read once. Later changes to it have no effect, unless you also choose the extension folder as your [data folder](#data-file).

## Storage

A copy of your notes is always kept in `chrome.storage.local`. If you have not chosen a data folder, it is the only copy and **is lost when you uninstall the extension**. A `data.json` in your own folder is not removed. The data is not encrypted, so avoid storing passwords or tokens.

## Project structure

```text
manifest.json         Extension configuration (Manifest V3)
LICENSE               MIT License
data.json             Initial groups and notes (optional, not in the repository)
icons/                Extension icon
src/
  popup/              Popup: groups and notes
  settings/           Data folder page
  log/                Change log page
  shared/
    storage.js        Reading and writing notes (data.json and browser storage)
    change-log.js     Reading and writing the change log (data.log.csv)
    file.js           File helpers
    base.css          Styles shared by all pages
```

Each page has its own folder with an HTML, JS and CSS file. `manifest.json` must stay in the root folder.

The project is plain JavaScript with no build step. After editing the code, click the extension's reload button in `chrome://extensions` if your changes do not show up.

### `data.json` format

The file must be valid JSON, with a single top-level object:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `groups` | array of objects | Yes | List of groups, shown in the order they appear |
| `groups[].name` | string | Yes | Group name shown in the header |
| `groups[].notes` | array of strings | Yes | Notes in the group. Use `[]` for an empty group |

See [Initial data](#initial-data-optional) for a complete example and when the file is loaded.

## Packaging

Build the zip for the Chrome Web Store from committed files only:

```text
git archive --format=zip -o ../notes-manager.zip HEAD manifest.json LICENSE icons src
```

Do not zip the project folder by hand. It may contain your own `data.json`, `data.log.csv` and backup files, which would then be public.

## License

Released under the [MIT License](LICENSE). You may use, change and redistribute the code, as long as every copy keeps the copyright and license notice. Include the `LICENSE` file in any package you distribute.
