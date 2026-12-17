// The project's file tree in the sidebar.

import { icon } from "../icons.js";
import { element, escapeHtml, showMenu } from "../ui.js";

const IMAGE_PATTERN = /\.(png|jpe?g|gif|bmp|svg|pdf|eps)$/i;

function fileType(path) {
    const lowered = path.toLowerCase();

    if (lowered.endsWith(".tex") || lowered.endsWith(".sty") || lowered.endsWith(".cls")) {
        return "tex";
    }

    if (lowered.endsWith(".bib")) {
        return "bib";
    }

    if (IMAGE_PATTERN.test(lowered)) {
        return "image";
    }

    return "other";
}

/** Turns the flat list from the server into a nested structure. */
function buildNodes(items) {
    const root = { name: "", path: "", type: "folder", children: [] };
    const folders = new Map([["", root]]);

    for (const item of items) {
        const parts = item.path.split("/");
        const name = parts.pop();
        const parentPath = parts.join("/");

        if (!folders.has(parentPath)) {
            continue;
        }

        const node = { ...item, name, children: [] };
        folders.get(parentPath).children.push(node);

        if (item.type === "folder") {
            folders.set(item.path, node);
        }
    }

    function sortChildren(node) {
        node.children.sort((left, right) => {
            if (left.type !== right.type) {
                return left.type === "folder" ? -1 : 1;
            }

            return left.name.localeCompare(right.name, "en", { sensitivity: "base" });
        });

        node.children.forEach(sortChildren);
    }

    sortChildren(root);
    return root;
}

export class FileTree {
    /**
     * actions: { open, rename, remove, setMain, newFile, newFolder, upload, download }
     */
    constructor(container, actions) {
        this.container = container;
        this.actions = actions;
        this.items = [];
        this.mainFile = "";
        this.activePath = "";
        this.collapsed = new Set();
        this.setupDropTarget();
    }

    update(items, mainFile) {
        this.items = items;
        this.mainFile = mainFile;
        this.render();
    }

    setActive(path) {
        this.activePath = path;

        for (const row of this.container.querySelectorAll(".tree-row")) {
            const isActive = row.dataset.path === path;
            row.classList.toggle("is-active", isActive);
            row.setAttribute("aria-selected", isActive ? "true" : "false");
        }
    }

    focusRow(path) {
        for (const row of this.container.querySelectorAll(".tree-row")) {
            if (row.dataset.path === path) {
                row.focus();
                return;
            }
        }
    }

    render() {
        const root = buildNodes(this.items);
        this.container.innerHTML = "";

        if (root.children.length === 0) {
            this.container.appendChild(element("div", { className: "outline-empty", text: "This project is empty." }));
            return;
        }

        this.renderChildren(root, 0);
    }

    renderChildren(node, depth) {
        for (const child of node.children) {
            this.container.appendChild(this.renderRow(child, depth));

            if (child.type === "folder" && !this.collapsed.has(child.path)) {
                this.renderChildren(child, depth + 1);
            }
        }
    }

    renderRow(node, depth) {
        const isFolder = node.type === "folder";
        const isCollapsed = this.collapsed.has(node.path);
        const type = isFolder ? "folder" : fileType(node.path);
        const isMain = node.path === this.mainFile;

        let iconName = "file";

        if (isFolder) {
            iconName = isCollapsed ? "folder" : "folderOpen";
        } else if (type === "image") {
            iconName = "image";
        }

        const isActive = node.path === this.activePath;

        const row = element("div", {
            className: `tree-row${isActive ? " is-active" : ""}${isCollapsed ? " is-collapsed" : ""}`,
            role: "treeitem",
            tabindex: "0",
            "aria-selected": isActive ? "true" : "false",
            "aria-expanded": isFolder ? String(!isCollapsed) : null,
            title: node.path,
            style: `padding-left: ${6 + depth * 14}px`,
        });
        row.dataset.path = node.path;
        row.dataset.type = node.type;

        row.innerHTML = `
            <span class="tree-chevron">${isFolder ? icon("chevronDown") : ""}</span>
            <span class="tree-icon type-${type}">${icon(iconName)}</span>
            <span class="tree-name">${escapeHtml(node.name)}</span>
            ${isMain ? '<span class="tree-main-badge" title="Main file that gets compiled">main</span>' : ""}`;

        const moreButton = element("button", {
            className: "btn btn-ghost btn-icon btn-sm tree-more",
            title: `Actions for ${node.name}`,
            html: icon("more"),
        });

        moreButton.addEventListener("click", (event) => {
            event.stopPropagation();
            const box = moreButton.getBoundingClientRect();
            this.showContextMenu(node, box.left, box.bottom + 4);
        });

        row.appendChild(moreButton);

        const activate = () => {
            if (isFolder) {
                if (this.collapsed.has(node.path)) {
                    this.collapsed.delete(node.path);
                } else {
                    this.collapsed.add(node.path);
                }

                this.render();
                return;
            }

            this.actions.open(node.path);
        };

        row.addEventListener("click", activate);

        // Keyboard: Enter/Space opens, the up and down arrows move between rows.
        // The Menu key or Shift+F10 triggers "contextmenu" by default.
        row.addEventListener("keydown", (event) => {
            if (event.target !== row) {
                return;
            }

            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                activate();

                if (isFolder) {
                    this.focusRow(node.path);
                }
                return;
            }

            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const rows = [...this.container.querySelectorAll(".tree-row")];
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next = rows[rows.indexOf(row) + step];

                if (next) {
                    next.focus();
                }
            }
        });

        row.addEventListener("contextmenu", (event) => {
            event.preventDefault();

            // The Menu key and Shift+F10 can give coordinates of 0; show
            // the menu below the row then.
            if (event.clientX === 0 && event.clientY === 0) {
                const box = row.getBoundingClientRect();
                this.showContextMenu(node, box.left + 24, box.bottom + 4);
                return;
            }

            this.showContextMenu(node, event.clientX, event.clientY);
        });

        if (isFolder) {
            this.setupFolderDrop(row, node.path);
        }

        return row;
    }

    showContextMenu(node, x, y) {
        if (node.type === "folder") {
            showMenu(x, y, [
                { label: "New file here", icon: "filePlus", action: () => this.actions.newFile(node.path) },
                { label: "New folder here", icon: "folderPlus", action: () => this.actions.newFolder(node.path) },
                { label: "Upload to this folder", icon: "upload", action: () => this.actions.upload(node.path) },
                "separator",
                { label: "Rename / move", icon: "pencil", action: () => this.actions.rename(node.path) },
                { label: "Delete", icon: "trash", danger: true, action: () => this.actions.remove(node.path) },
            ]);
            return;
        }

        const isTex = node.path.toLowerCase().endsWith(".tex");
        const isMain = node.path === this.mainFile;

        showMenu(x, y, [
            { label: "Open", icon: "file", action: () => this.actions.open(node.path) },
            {
                label: isMain ? "Already the main file" : "Set as main file",
                icon: "star",
                disabled: !isTex || isMain,
                action: () => this.actions.setMain(node.path),
            },
            { label: "Download", icon: "download", action: () => this.actions.download(node.path) },
            "separator",
            { label: "Rename / move", icon: "pencil", action: () => this.actions.rename(node.path) },
            {
                label: "Delete",
                icon: "trash",
                danger: true,
                disabled: isMain,
                action: () => this.actions.remove(node.path),
            },
        ]);
    }

    // Drag files from Windows Explorer onto the tree to upload them.
    setupDropTarget() {
        const container = this.container;

        container.addEventListener("dragover", (event) => {
            if (!event.dataTransfer.types.includes("Files")) {
                return;
            }

            event.preventDefault();
            container.classList.add("is-drop-target");
        });

        container.addEventListener("dragleave", (event) => {
            if (!container.contains(event.relatedTarget)) {
                container.classList.remove("is-drop-target");
            }
        });

        container.addEventListener("drop", (event) => {
            event.preventDefault();
            container.classList.remove("is-drop-target");

            if (event.dataTransfer.files.length > 0) {
                this.actions.upload("", event.dataTransfer.files);
            }
        });
    }

    setupFolderDrop(row, folderPath) {
        row.addEventListener("dragover", (event) => {
            if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                row.classList.add("is-drop-target");
            }
        });

        row.addEventListener("dragleave", () => row.classList.remove("is-drop-target"));

        row.addEventListener("drop", (event) => {
            event.preventDefault();
            event.stopPropagation();
            row.classList.remove("is-drop-target");
            this.container.classList.remove("is-drop-target");

            if (event.dataTransfer.files.length > 0) {
                this.actions.upload(folderPath, event.dataTransfer.files);
            }
        });
    }
}
