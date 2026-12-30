# 📘 Notes Manager

A Chrome extension for storing frequently used keywords and text snippets in groups. Click a note to copy it to your clipboard.

## Features

- Create and delete groups
- Add and delete notes within each group
- Copy a note with a single click
- Collapse or expand groups, with the state remembered the next time you open the popup
- Data stays in your browser and is never sent anywhere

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
| Collapse or expand a group | Click the group header |
| Delete a note | Click ❌ (deletes immediately, without confirmation) |
| Delete a group | Click 🗑️ and confirm |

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
- The popup may be empty the first time you open it. Close and reopen it to see the loaded data.
- Once data has been saved in the browser, changes to `data.json` have no effect.

## Storage

Notes are kept in `chrome.storage.local`. They do not sync between devices and **are lost when you uninstall the extension**. The data is not encrypted, so avoid storing passwords or tokens.

## Project structure

```text
manifest.json   Extension configuration (Manifest V3)
popup.html      Popup markup
popup.js        Group, note and storage logic
style.css       Styles
icon.png        Icon
```

The project is plain JavaScript with no build step. After editing the code, click the extension's reload button in `chrome://extensions` if your changes do not show up.
