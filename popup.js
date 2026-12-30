document.addEventListener("DOMContentLoaded", async () => {
    initData();
    loadUI();

    document.getElementById("addGroupBtn").addEventListener("click", addGroup);
});

async function initData() {
    chrome.storage.local.get(["noteGroups"], async (result) => {
        if (!result.noteGroups) {
            const res = await fetch("data.json");
            const defaultData = await res.json();

            // Default: tất cả group đều mở
            const groups = defaultData.groups.map(g => ({
                ...g,
                isOpen: true
            }));

            chrome.storage.local.set({ noteGroups: groups });
        }
    });
}

function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.style.display = "block";

    setTimeout(() => {
        toast.style.display = "none";
    }, 3000);
}

function loadUI() {
    chrome.storage.local.get(["noteGroups"], (result) => {
        const groups = result.noteGroups || [];
        const container = document.getElementById("groupContainer");
        container.innerHTML = "";

        groups.forEach((g, groupIndex) => {
            const groupDiv = document.createElement("div");
            groupDiv.className = "group";

            // HEADER
            const header = document.createElement("div");
            header.className = "group-header";
            header.innerHTML = `
                <span>${g.name}</span>
                <div>
                    <button class="small-btn delete-group">🗑️</button>
                    <button class="small-btn toggle">${g.isOpen ? "▼" : "▲"}</button>
                </div>
            `;

            const notesDiv = document.createElement("div");
            notesDiv.className = "notes";

            // 🟦 DEFAULT BASED ON SAVED STATE
            notesDiv.style.display = g.isOpen ? "block" : "none";

            // TOGGLE STATE
            // header.querySelector(".toggle").onclick = () => {
            //     g.isOpen = !g.isOpen;  // update state
            //     save(groups);          // save new state
            // };
            header.onclick = (e) => {
                // tránh conflict khi nhấn nút X
                if (e.target.classList.contains("delete-group")) return;

                g.isOpen = !g.isOpen;
                save(groups);
            };

            // DELETE GROUP
            header.querySelector(".delete-group").onclick = () => {
                if (confirm(`Delete group "${g.name}"?`)) {
                    groups.splice(groupIndex, 1);
                    save(groups);
                    showToast("Group deleted");
                }
            };

            // NOTES LIST
            g.notes.forEach((note, noteIndex) => {
                const item = document.createElement("div");
                item.className = "note-item";

                item.innerHTML = `
                    <span>${note}</span>
                    <div>
                        <button class="small-btn delete-note">❌</button>
                    </div>
                `;

                // Copy
                item.onclick = () => {
                    navigator.clipboard.writeText(note);
                    showToast("Copied!");
                };

                // DELETE NOTE
                item.querySelector(".delete-note").onclick = () => {
                    g.notes.splice(noteIndex, 1);
                    save(groups);
                    showToast("Note deleted");
                };

                notesDiv.appendChild(item);
            });

            // ADD NOTE INPUT
            const inputWrapper = document.createElement("div");
            inputWrapper.className = "input-row";

            const input = document.createElement("input");
            input.placeholder = "Add note...";

            const addBtn = document.createElement("button");
            addBtn.className = "add-btn";
            addBtn.textContent = "+";

            addBtn.onclick = () => {
                if (input.value.trim() !== "") {
                    g.notes.push(input.value.trim());
                    input.value = "";
                    save(groups);
                }
            };

            inputWrapper.appendChild(input);
            inputWrapper.appendChild(addBtn);
            notesDiv.appendChild(inputWrapper);

            groupDiv.appendChild(header);
            groupDiv.appendChild(notesDiv);
            container.appendChild(groupDiv);
        });
    });
}

function addGroup() {
    const name = prompt("Group name:");
    if (!name) return;

    chrome.storage.local.get(["noteGroups"], (result) => {
        const groups = result.noteGroups || [];

        groups.push({
            name,
            notes: [],
            isOpen: true // luôn mở khi tạo mới
        });

        save(groups);
    });
}

// SAVE + RELOAD UI
function save(groups) {
    chrome.storage.local.set({ noteGroups: groups }, () => {
        loadUI();  // giữ nguyên trạng thái mở/đóng nhờ isOpen
    });
}
