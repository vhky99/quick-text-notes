// Drag and drop to reorder groups. Only .group-header is draggable, so notes are not.

// onSort() is called after a drop, if the order actually changed
export function enableGroupSort(container, onSort) {
    let dragged = null;      // the .group being dragged
    let originalNext = null; // its next sibling at the start, used to restore the order
    let isDropped = false;

    container.addEventListener("dragstart", e => {
        if (!(e.target instanceof Element) || !e.target.matches(".group-header")) return;

        dragged = e.target.closest(".group");
        originalNext = dragged.nextElementSibling;
        isDropped = false;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-note-group", "");

        // Moving an element replays the group's opening animation, so turn it off while dragging
        container.classList.remove("animated");
        // Fade the group only after the browser has captured the drag image
        requestAnimationFrame(() => dragged?.classList.add("dragging"));
    });

    // Listen on document so dragging still works when the pointer leaves the list.
    // dragenter must be accepted too: it is the last event if the list has just moved
    // under the pointer, and a drop right then would otherwise be cancelled
    document.addEventListener("dragenter", onDragOver);
    document.addEventListener("dragover", onDragOver);

    function onDragOver(e) {
        if (!dragged) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";

        const next = findNext(e.clientY);
        if (next !== dragged.nextElementSibling) container.insertBefore(dragged, next);
    }

    document.addEventListener("drop", e => {
        if (!dragged) return;
        e.preventDefault();
        isDropped = true;
    });

    container.addEventListener("dragend", () => {
        if (!dragged) return;
        const isMoved = dragged.nextElementSibling !== originalNext;

        if (isMoved && !isDropped) container.insertBefore(dragged, originalNext);
        dragged.classList.remove("dragging");
        dragged = null;

        container.offsetHeight; // commit the layout before turning animations back on
        container.classList.add("animated");
        if (isMoved && isDropped) onSort();
    });

    // The first group whose middle is below the pointer, or null at the end of the list
    function findNext(y) {
        for (const groupEl of container.children) {
            if (groupEl === dragged) continue;
            const { top, height } = groupEl.getBoundingClientRect();
            if (y < top + height / 2) return groupEl;
        }
        return null;
    }
}
