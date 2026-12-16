// Komponen tampilan bersama: tema, notifikasi, dialog, dan menu.

import { icon } from "./icons.js";

const THEME_KEY = "seratex-theme";

// ---------------------------------------------------------------------------
// Tema gelap/terang
// ---------------------------------------------------------------------------

/** Tanpa pilihan tersimpan, tema mengikuti pengaturan terang/gelap sistem. */
export function currentTheme() {
    const stored = localStorage.getItem(THEME_KEY);

    if (stored) {
        return stored;
    }

    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme(theme = currentTheme()) {
    document.documentElement.dataset.theme = theme;
}

export function toggleTheme() {
    const nextTheme = currentTheme() === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, nextTheme);
    applyTheme(nextTheme);
    return nextTheme;
}

// ---------------------------------------------------------------------------
// Pembuat elemen sederhana
// ---------------------------------------------------------------------------

export function escapeHtml(text) {
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

export function element(tag, attributes = {}, children = []) {
    const node = document.createElement(tag);

    for (const [name, value] of Object.entries(attributes)) {
        if (value === null || value === undefined || value === false) {
            continue;
        }

        if (name === "className") {
            node.className = value;
        } else if (name === "html") {
            node.innerHTML = value;
        } else if (name === "text") {
            node.textContent = value;
        } else if (name.startsWith("on") && typeof value === "function") {
            node.addEventListener(name.slice(2).toLowerCase(), value);
        } else if (value === true) {
            node.setAttribute(name, "");
        } else {
            node.setAttribute(name, value);
        }
    }

    for (const child of [].concat(children)) {
        if (child === null || child === undefined) {
            continue;
        }

        if (typeof child === "string") {
            node.appendChild(document.createTextNode(child));
        } else {
            node.appendChild(child);
        }
    }

    return node;
}

export function formatRelativeTime(unixSeconds) {
    const seconds = Math.max(0, Math.floor(Date.now() / 1000 - unixSeconds));

    if (seconds < 60) {
        return "just now";
    }

    const minutes = Math.floor(seconds / 60);

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
        return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
    }

    const days = Math.floor(hours / 24);

    if (days < 30) {
        return days === 1 ? "1 day ago" : `${days} days ago`;
    }

    return new Date(unixSeconds * 1000).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

// ---------------------------------------------------------------------------
// Notifikasi singkat (toast)
// ---------------------------------------------------------------------------

function toastContainer() {
    let container = document.querySelector(".toast-stack");

    if (!container) {
        container = element("div", { className: "toast-stack", role: "status", "aria-live": "polite" });
        document.body.appendChild(container);
    }

    return container;
}

export function toast(message, kind = "info", duration = 3200) {
    const iconName = {
        info: "check",
        success: "check",
        warning: "alert",
        error: "error",
    }[kind] || "check";

    const node = element("div", {
        className: `toast toast-${kind}`,
        html: `${icon(iconName)}<span>${escapeHtml(message)}</span>`,
    });

    toastContainer().appendChild(node);

    window.setTimeout(() => {
        node.classList.add("toast-leave");
        window.setTimeout(() => node.remove(), 250);
    }, duration);
}

// ---------------------------------------------------------------------------
// Dialog (modal)
// ---------------------------------------------------------------------------

/**
 * Membuka dialog. Mengembalikan Promise yang selesai dengan nilai tombol
 * yang ditekan, atau null bila dialog ditutup.
 *
 * actions: [{ label, value, kind: "primary" | "danger" | "ghost" }]
 */
export function openModal({ title, body, actions = [], width = 440, onOpen = null }) {
    return new Promise((resolve) => {
        const previousFocus = document.activeElement;
        const backdrop = element("div", { className: "modal-backdrop" });
        const dialog = element("div", {
            className: "modal",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": title,
            style: `width: min(${width}px, calc(100vw - 32px))`,
        });

        const header = element("div", { className: "modal-header" }, [
            element("h2", { text: title }),
            element("button", {
                className: "btn btn-ghost btn-icon",
                title: "Close (Esc)",
                html: icon("close"),
                onClick: () => close(null),
            }),
        ]);

        const content = element("div", { className: "modal-body" });

        if (typeof body === "string") {
            content.innerHTML = body;
        } else if (body) {
            content.appendChild(body);
        }

        const footer = element("div", { className: "modal-footer" });

        for (const action of actions) {
            const button = element("button", {
                className: `btn btn-${action.kind || "ghost"}`,
                text: action.label,
                type: "button",
                onClick: () => close(action.value),
            });
            button.dataset.value = action.value;
            footer.appendChild(button);
        }

        dialog.append(header, content);

        if (actions.length > 0) {
            dialog.appendChild(footer);
        }

        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);

        function onKeyDown(event) {
            if (event.key === "Escape") {
                event.preventDefault();
                close(null);
            }
        }

        function close(value) {
            document.removeEventListener("keydown", onKeyDown, true);
            backdrop.classList.add("modal-leave");
            window.setTimeout(() => backdrop.remove(), 150);

            if (previousFocus && previousFocus.focus) {
                previousFocus.focus();
            }

            resolve(value);
        }

        backdrop.addEventListener("mousedown", (event) => {
            if (event.target === backdrop) {
                close(null);
            }
        });

        document.addEventListener("keydown", onKeyDown, true);

        if (onOpen) {
            onOpen({ dialog, content, close });
        } else {
            const firstButton = footer.querySelector(".btn-primary, .btn-danger");

            if (firstButton) {
                firstButton.focus();
            }
        }
    });
}

export async function promptText({
    title,
    label = "",
    value = "",
    placeholder = "",
    confirmLabel = "Save",
    hint = "",
}) {
    const input = element("input", {
        className: "input",
        type: "text",
        value,
        placeholder,
        spellcheck: "false",
    });

    const body = element("div", { className: "form-stack" }, [
        label ? element("label", { className: "field-label", text: label }) : null,
        input,
        hint ? element("p", { className: "field-hint", text: hint }) : null,
    ]);

    let submitted = null;

    const result = await openModal({
        title,
        body,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: confirmLabel, value: "ok", kind: "primary" },
        ],
        onOpen: ({ close }) => {
            input.focus();

            // Pilih nama berkas tanpa ekstensinya, seperti di Windows Explorer.
            const dotIndex = value.lastIndexOf(".");
            const slashIndex = value.lastIndexOf("/");

            if (dotIndex > slashIndex + 1) {
                input.setSelectionRange(slashIndex + 1, dotIndex);
            } else {
                input.select();
            }

            input.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    submitted = input.value;
                    close("ok");
                }
            });
        },
    });

    if (result !== "ok") {
        return null;
    }

    const text = (submitted ?? input.value).trim();
    return text || null;
}

export async function confirmAction({ title, message, confirmLabel = "Yes", danger = false }) {
    const result = await openModal({
        title,
        body: element("p", { className: "modal-message", text: message }),
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: confirmLabel, value: "ok", kind: danger ? "danger" : "primary" },
        ],
    });

    return result === "ok";
}

// ---------------------------------------------------------------------------
// Menu konteks
// ---------------------------------------------------------------------------

let activeMenu = null;
let menuOpener = null;

/** restoreFocus: kembalikan fokus ke elemen yang membuka menu. */
export function closeMenu(restoreFocus = false) {
    if (!activeMenu) {
        return;
    }

    activeMenu.remove();
    activeMenu = null;

    if (restoreFocus && menuOpener && menuOpener.isConnected) {
        menuOpener.focus();
    }

    menuOpener = null;
}

function moveMenuFocus(menu, step) {
    const items = [...menu.querySelectorAll(".menu-item:not([disabled])")];

    if (items.length === 0) {
        return;
    }

    const current = items.indexOf(document.activeElement);
    const next = (current + step + items.length) % items.length;
    items[next].focus();
}

/**
 * Menampilkan menu di posisi tertentu.
 * items: [{ label, icon, action, danger, disabled } | "separator"]
 */
export function showMenu(x, y, items) {
    closeMenu();
    menuOpener = document.activeElement;

    const menu = element("div", { className: "menu", role: "menu" });

    for (const item of items) {
        if (item === "separator") {
            menu.appendChild(element("div", { className: "menu-separator" }));
            continue;
        }

        const button = element("button", {
            className: `menu-item${item.danger ? " menu-item-danger" : ""}`,
            role: "menuitem",
            disabled: item.disabled,
            html: `${item.icon ? icon(item.icon) : '<span class="icon"></span>'}<span>${escapeHtml(item.label)}</span>`,
            onClick: () => {
                closeMenu(true);
                item.action();
            },
        });
        menu.appendChild(button);
    }

    // Panah atas/bawah berpindah antarbutir; Tab menutup menu.
    menu.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            moveMenuFocus(menu, event.key === "ArrowDown" ? 1 : -1);
        } else if (event.key === "Tab") {
            event.preventDefault();
            closeMenu(true);
        }
    });

    document.body.appendChild(menu);
    activeMenu = menu;

    // Jaga agar menu tidak keluar dari layar.
    const bounds = menu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - bounds.width - 8);
    const top = Math.min(y, window.innerHeight - bounds.height - 8);
    menu.style.left = `${Math.max(8, left)}px`;
    menu.style.top = `${Math.max(8, top)}px`;

    // Fokus pindah ke menu agar bisa dipakai dengan papan ketik.
    moveMenuFocus(menu, 1);
}

document.addEventListener("mousedown", (event) => {
    if (activeMenu && !activeMenu.contains(event.target)) {
        closeMenu();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeMenu) {
        closeMenu(true);
    }
});

window.addEventListener("blur", () => closeMenu());
