// Projects page: creating, importing, opening, and managing projects.

import { getJson, sendJson, sendRaw, projectUrl, withQuery } from "./api.js";
import { icon, LOGO } from "./icons.js";
import {
    applyTheme,
    confirmAction,
    currentTheme,
    element,
    escapeHtml,
    formatRelativeTime,
    openModal,
    promptText,
    toast,
    toggleTheme,
} from "./ui.js";

const ENGINE_LABELS = {
    pdflatex: "pdfLaTeX",
    xelatex: "XeLaTeX",
    lualatex: "LuaLaTeX",
};

const state = {
    projects: [],
    templates: [],
    filter: "",
};

const listNode = document.getElementById("project-list");
const countNode = document.getElementById("project-count");
const searchInput = document.getElementById("search-input");
const importInput = document.getElementById("import-input");

// ---------------------------------------------------------------------------
// Page layout
// ---------------------------------------------------------------------------

function setupChrome() {
    document.getElementById("brand").innerHTML = `${LOGO}<span>SeraTex</span><small>local LaTeX editor</small>`;
    document.getElementById("search-icon").outerHTML = icon("search");
    document.getElementById("new-button").innerHTML = `${icon("plus")}<span>New project</span>`;
    document.getElementById("import-button").innerHTML = `${icon("upload")}<span>Import ZIP</span>`;
    document.getElementById("join-button").innerHTML = `${icon("people")}<span>Join</span>`;
    document.getElementById("shutdown-button").innerHTML = `${icon("power")}<span>Shut down</span>`;
    updateThemeButton();

    document.getElementById("theme-button").addEventListener("click", () => {
        toggleTheme();
        updateThemeButton();
    });

    document.getElementById("new-button").addEventListener("click", showNewProjectDialog);
    document.getElementById("import-button").addEventListener("click", () => importInput.click());
    document.getElementById("join-button").addEventListener("click", showJoinDialog);
    document.getElementById("shutdown-button").addEventListener("click", shutdownServer);

    importInput.addEventListener("change", () => {
        if (importInput.files.length > 0) {
            importZip(importInput.files[0]);
        }

        importInput.value = "";
    });

    searchInput.addEventListener("input", () => {
        state.filter = searchInput.value.trim().toLowerCase();
        renderProjects();
    });

    setupDropZone();
}

function updateThemeButton() {
    const button = document.getElementById("theme-button");
    button.innerHTML = currentTheme() === "dark" ? icon("sun") : icon("moon");
}

async function loadEngineInfo() {
    const chip = document.getElementById("engine-chip");

    try {
        const info = await getJson("/api/info");
        document.getElementById("projects-dir").textContent = info.projects_dir;

        if (info.engine.available) {
            chip.classList.add("is-ready");
            chip.textContent = info.engine.source;
            chip.title = info.engine.version;
        } else {
            chip.classList.add("is-missing");
            chip.textContent = "No LaTeX engine";
            chip.title = "Close SeraTex and open it again to install LaTeX";
        }
    } catch (error) {
        chip.classList.add("is-missing");
        chip.textContent = "Server is not responding";
    }
}

// ---------------------------------------------------------------------------
// Project list
// ---------------------------------------------------------------------------

async function loadProjects() {
    const data = await getJson("/api/projects");
    state.projects = data.projects;
    renderProjects();
}

function renderProjects() {
    const visible = state.projects.filter((project) => {
        return project.name.toLowerCase().includes(state.filter);
    });

    countNode.textContent = state.projects.length > 0 ? `${visible.length} of ${state.projects.length} ${state.projects.length === 1 ? "project" : "projects"}` : "";
    listNode.innerHTML = "";

    if (state.projects.length === 0) {
        listNode.appendChild(renderEmptyState());
        return;
    }

    if (visible.length === 0) {
        listNode.appendChild(element("div", { className: "empty-state" }, [
            element("p", { text: `No projects match "${searchInput.value}".` }),
        ]));
        return;
    }

    for (const project of visible) {
        listNode.appendChild(renderProjectRow(project));
    }
}

function renderEmptyState() {
    const box = element("div", { className: "empty-state" });
    box.innerHTML = `
        ${LOGO}
        <h2>No projects yet</h2>
        <p>Create a project from a template, or import a ZIP exported from Overleaf or Prism.
        You can also drag a ZIP file onto this page.</p>`;

    const button = element("button", {
        className: "btn btn-primary",
        html: `${icon("plus")}<span>Create your first project</span>`,
        onClick: showNewProjectDialog,
    });
    box.appendChild(button);
    return box;
}

function renderProjectRow(project) {
    const row = element("div", { className: "project-row" });

    // The project name is a real link: it can be opened in a new tab, and
    // CSS makes the whole row clickable.
    row.innerHTML = `
        <div class="project-title">
            <a class="project-name project-link" href="${projectPageUrl(project.id)}">${escapeHtml(project.name)}</a>
            <div class="project-main">${escapeHtml(project.main)}${project.shared ? " - shared" : ""}</div>
        </div>
        <div class="project-meta">${ENGINE_LABELS[project.engine] || escapeHtml(project.engine)}</div>
        <div class="project-meta">${formatRelativeTime(project.modified)}</div>`;

    const actions = element("div", { className: "project-actions" });
    const actionList = [
        { iconName: "pencil", title: "Rename", handler: () => renameProject(project) },
        { iconName: "copy", title: "Duplicate", handler: () => duplicateProject(project) },
        { iconName: "download", title: "Download ZIP", handler: () => downloadZip(project) },
        { iconName: "trash", title: "Delete", handler: () => deleteProject(project) },
    ];

    for (const action of actionList) {
        actions.appendChild(element("button", {
            className: "btn btn-ghost btn-icon",
            title: action.title,
            "aria-label": action.title,
            html: icon(action.iconName),
            onClick: (event) => {
                event.stopPropagation();
                action.handler();
            },
        }));
    }

    row.appendChild(actions);
    return row;
}

function projectPageUrl(projectId) {
    return `/project/${encodeURIComponent(projectId)}`;
}

function openProject(projectId) {
    window.location.href = projectPageUrl(projectId);
}

// ---------------------------------------------------------------------------
// Project actions
// ---------------------------------------------------------------------------

async function showNewProjectDialog() {
    if (state.templates.length === 0) {
        const data = await getJson("/api/templates");
        state.templates = data.templates;
    }

    let selectedTemplate = state.templates[0]?.id;

    const nameInput = element("input", {
        className: "input",
        type: "text",
        placeholder: "For example: Lab Report M1",
        spellcheck: "false",
    });

    const grid = element("div", { className: "template-grid" });

    for (const template of state.templates) {
        const card = element("button", {
            className: `template-card${template.id === selectedTemplate ? " is-selected" : ""}`,
            type: "button",
            html: `<strong>${escapeHtml(template.name)}</strong><span>${escapeHtml(template.description || "")}</span>`,
        });

        card.addEventListener("click", () => {
            selectedTemplate = template.id;
            grid.querySelectorAll(".template-card").forEach((node) => node.classList.remove("is-selected"));
            card.classList.add("is-selected");
        });

        grid.appendChild(card);
    }

    const body = element("div", { className: "form-stack" }, [
        element("label", { className: "field-label", text: "Project name" }),
        nameInput,
        element("label", { className: "field-label", text: "Template", style: "margin-top: 8px" }),
        grid,
    ]);

    const result = await openModal({
        title: "New project",
        body,
        width: 520,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: "Create project", value: "create", kind: "primary" },
        ],
        onOpen: ({ close }) => {
            nameInput.focus();
            nameInput.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    close("create");
                }
            });
        },
    });

    if (result !== "create") {
        return;
    }

    const name = nameInput.value.trim() || "Untitled project";

    try {
        const created = await sendJson("POST", "/api/projects", { name, template: selectedTemplate });
        openProject(created.id);
    } catch (error) {
        toast(error.message, "error");
    }
}

/** Looks for projects that other computers on this network are sharing. */
function showJoinDialog() {
    const results = element("div", { className: "nearby-list", "aria-live": "polite" });

    const search = async () => {
        searchButton.disabled = true;
        results.replaceChildren(element("p", { className: "field-hint" }, [
            element("span", { className: "spinner" }),
            " Looking for shared projects on this network...",
        ]));

        try {
            const { nearby } = await getJson("/api/nearby");
            results.replaceChildren(...nearby.map(renderNearbyProject));

            if (nearby.length === 0) {
                results.appendChild(element("p", {
                    className: "modal-message",
                    text: "No shared projects found.",
                }));
            }
        } catch (error) {
            results.replaceChildren(element("p", { className: "modal-message", text: error.message }));
        }

        searchButton.disabled = false;
    };

    const searchButton = element("button", {
        className: "btn btn-secondary btn-sm",
        type: "button",
        html: `${icon("refresh")}<span>Search again</span>`,
        onClick: search,
    });

    const body = element("div", { className: "form-stack" }, [
        results,
        element("p", {
            className: "field-hint",
            text: "Not in the list? Make sure both computers use the same WiFi or hotspot, or open the link "
                + "you received in your browser.",
        }),
        element("div", {}, [searchButton]),
    ]);

    openModal({ title: "Join a shared project", body, width: 480 });
    search();
}

function renderNearbyProject(shared) {
    return element("a", {
        className: "template-card nearby-project",
        href: shared.link,
        target: "_blank",
        rel: "noopener",
    }, [
        element("strong", { text: shared.project }),
        element("span", { text: `Shared by ${shared.host} (${shared.address})` }),
    ]);
}

async function importZip(file) {
    if (!file.name.toLowerCase().endsWith(".zip")) {
        toast("Choose a file with the .zip extension.", "warning");
        return;
    }

    const name = file.name.replace(/\.zip$/i, "");
    toast(`Importing ${file.name}...`, "info", 2000);

    try {
        const url = withQuery("/api/projects/import", { name });
        const created = await sendRaw("POST", url, file, "application/zip");
        openProject(created.id);
    } catch (error) {
        toast(error.message, "error");
    }
}

async function renameProject(project) {
    const name = await promptText({
        title: "Rename project",
        label: "New name",
        value: project.name,
    });

    if (!name || name === project.name) {
        return;
    }

    try {
        await sendJson("POST", projectUrl(project.id, "/settings"), { name });
        await loadProjects();
        toast("Project renamed.", "success");
    } catch (error) {
        toast(error.message, "error");
    }
}

async function duplicateProject(project) {
    try {
        await sendJson("POST", projectUrl(project.id, "/duplicate"));
        await loadProjects();
        toast("Project duplicated.", "success");
    } catch (error) {
        toast(error.message, "error");
    }
}

function downloadZip(project) {
    window.location.href = projectUrl(project.id, "/export");
}

async function deleteProject(project) {
    const confirmed = await confirmAction({
        title: "Delete project?",
        message: `"${project.name}" will be moved to the projects\\.trash folder. `
            + "You can still restore it by moving the folder back.",
        confirmLabel: "Delete",
        danger: true,
    });

    if (!confirmed) {
        return;
    }

    try {
        await sendJson("DELETE", projectUrl(project.id));
        await loadProjects();
        toast("Project moved to trash.", "success");
    } catch (error) {
        toast(error.message, "error");
    }
}

async function shutdownServer() {
    const confirmed = await confirmAction({
        title: "Shut down SeraTex?",
        message: "The local server will stop and this page will no longer work. "
            + "Open SeraTex again when you need it.",
        confirmLabel: "Shut down",
        danger: true,
    });

    if (!confirmed) {
        return;
    }

    try {
        await sendJson("POST", "/api/shutdown");
    } catch {
        // The server may have stopped before it could answer.
    }

    document.body.innerHTML = `
        <div class="empty-state" style="margin-top: 18vh">
            ${LOGO}
            <h2>SeraTex has been shut down</h2>
            <p>You can close this tab. Open SeraTex again to start.</p>
        </div>`;
}

// ---------------------------------------------------------------------------
// Dropping a ZIP onto the page
// ---------------------------------------------------------------------------

function setupDropZone() {
    let hint = null;
    let depth = 0;

    window.addEventListener("dragenter", (event) => {
        if (!event.dataTransfer.types.includes("Files")) {
            return;
        }

        depth += 1;

        if (!hint) {
            hint = element("div", { className: "drop-hint", text: "Drop the ZIP file to import a project" });
            document.body.appendChild(hint);
        }
    });

    window.addEventListener("dragleave", () => {
        depth -= 1;

        if (depth <= 0 && hint) {
            hint.remove();
            hint = null;
            depth = 0;
        }
    });

    window.addEventListener("dragover", (event) => event.preventDefault());

    window.addEventListener("drop", (event) => {
        event.preventDefault();
        depth = 0;

        if (hint) {
            hint.remove();
            hint = null;
        }

        const file = event.dataTransfer.files[0];

        if (file) {
            importZip(file);
        }
    });
}

// ---------------------------------------------------------------------------

applyTheme();
setupChrome();
loadEngineInfo();
loadProjects().catch((error) => toast(error.message, "error"));
