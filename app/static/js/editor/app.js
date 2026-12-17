// The SeraTex editor page: brings together the editor, file tree, PDF, and log.

import { getJson, getText, projectUrl, sendJson, sendRaw, withQuery } from "../api.js";
import { icon, LOGO } from "../icons.js";
import {
    applyTheme,
    confirmAction,
    currentTheme,
    element,
    escapeHtml,
    openModal,
    promptText,
    toast,
    toggleTheme,
} from "../ui.js";
import { setupAutocomplete, showCompletions } from "./autocomplete.js";
import { Diagnostics } from "./diagnostics.js";
import { FileTree } from "./file-tree.js";
import { countWords, hasPackage, packageInsertLine } from "./latex-context.js";
import { REMOTE_ORIGIN } from "./live-document.js";
import { LiveSession } from "./live-session.js";
import { LogPanel } from "./log-panel.js";
import { OutlinePanel } from "./outline.js";
import { PdfViewer } from "./pdf-viewer.js";
import { renderPeople, showSharingDialog, showStartSharingDialog } from "./share-dialog.js";
import { clearSnippet, insertSnippet, nextSnippetField, watchSnippetCursor } from "./snippets.js";
import { buildToolbar } from "./toolbar.js";

const AUTOSAVE_DELAY = 700;
const AUTOCOMPILE_DELAY = 1600;
const STATUS_DELAY = 300;

const ENGINE_LABELS = {
    pdflatex: "pdfLaTeX",
    xelatex: "XeLaTeX",
    lualatex: "LuaLaTeX",
};

const LATEX_MODE_PATTERN = /\.(tex|sty|cls|bib|bbx|cbx|ltx|dtx|ins|def|cfg|clo|tikz)$/i;
const IMAGE_PREVIEW_PATTERN = /\.(png|jpe?g|gif|bmp|svg)$/i;
const INSERTABLE_IMAGE_PATTERN = /\.(png|jpe?g|pdf|eps|svg)$/i;

const app = {
    projectId: decodeURIComponent(window.location.pathname.split("/").pop()),
    settings: null,
    tree: [],
    references: { labels: [], citations: [], files: [] },
    docs: new Map(),
    currentPath: null,
    previousTextPath: null,
    engineAvailable: true,

    // The shared session, or null if the project is not being shared.
    live: null,
    isGuest: false,
    isRemoteCompiling: false,

    cm: null,
    toolbar: null,
    fileTree: null,
    outline: null,
    diagnostics: null,
    pdfViewer: null,
    logPanel: null,

    compiling: false,
    compileQueued: false,
    compileQueuedManual: false,
    compileTimer: null,
    tabLeavesEditor: false,
    lastResult: null,
    pdfVersion: 0,
    referencesTimer: null,
    statusTimer: null,
    pendingUploadFolder: "",

    rawUrl: (path) => withQuery(projectUrl(app.projectId, "/raw"), { path }),
    ensurePackage: (name) => ensurePackage(name),
    uploadFiles: (files, folder) => uploadFiles(files, folder),
};

const dom = {
    projectName: document.getElementById("project-name"),
    saveStatus: document.getElementById("save-status"),
    autoCompile: document.getElementById("auto-compile"),
    engineSelect: document.getElementById("engine-select"),
    compileButton: document.getElementById("compile-button"),
    binaryPreview: document.getElementById("binary-preview"),
    editorHost: document.getElementById("editor-host"),
    statusFile: document.getElementById("status-file"),
    statusWords: document.getElementById("status-words"),
    statusCursor: document.getElementById("status-cursor"),
    pageInput: document.getElementById("page-input"),
    pageTotal: document.getElementById("page-total"),
    zoomLabel: document.getElementById("zoom-label"),
    uploadInput: document.getElementById("upload-input"),
    people: document.getElementById("people"),
    shareButton: document.getElementById("share-button"),
    workspace: document.getElementById("workspace"),
};

// ===========================================================================
// Documents: loading, saving, and switching files
// ===========================================================================

function modeFor(path) {
    return LATEX_MODE_PATTERN.test(path) ? "stex" : "null";
}

function isTextPath(path) {
    const item = app.tree.find((entry) => entry.path === path);
    return item ? item.text : LATEX_MODE_PATTERN.test(path);
}

function anyDirty() {
    if (app.live) {
        return app.live.hasUnsent;
    }

    for (const entry of app.docs.values()) {
        if (!entry.doc.isClean(entry.savedGeneration)) {
            return true;
        }
    }

    return false;
}

function setSaveStatus(state, detail = "") {
    const node = dom.saveStatus;
    node.classList.remove("is-dirty", "is-error");

    if (state === "saving") {
        node.innerHTML = '<span class="spinner"></span><span>Saving...</span>';
    } else if (state === "dirty") {
        node.classList.add("is-dirty");
        node.textContent = "Unsaved";
    } else if (state === "error") {
        node.classList.add("is-error");
        node.textContent = "Could not save";
        node.title = detail;
    } else {
        node.innerHTML = `${icon("check")}<span>Saved</span>`;
        node.title = app.isGuest
            ? "All changes are saved on the host's computer"
            : "All changes are saved on this computer";
    }
}

function refreshSaveStatus() {
    if (app.live && !app.live.isConnected) {
        dom.saveStatus.classList.add("is-error");
        dom.saveStatus.textContent = "Reconnecting...";
        dom.saveStatus.title = "You can keep typing. Your changes are sent once the connection is back.";
        return;
    }

    setSaveStatus(anyDirty() ? "dirty" : "saved");
}

async function loadDoc(path) {
    if (app.docs.has(path)) {
        return app.docs.get(path);
    }

    const data = await getJson(withQuery(projectUrl(app.projectId, "/file"), { path }));
    const doc = CodeMirror.Doc(data.content, modeFor(path));

    const entry = {
        path,
        doc,
        savedGeneration: doc.changeGeneration(),
        saveTimer: null,
        savingPromise: null,
        liveDocument: null,
    };

    doc.on("change", (_, change) => onDocChange(entry, change));
    app.docs.set(path, entry);

    if (app.live) {
        entry.liveDocument = app.live.attach(doc, data);
    }

    return entry;
}

function onDocChange(entry, change) {
    if (entry.path === app.currentPath) {
        scheduleStatusUpdate();
    }

    // The server has already saved other people's edits, and their computers
    // ask for the compile.
    if (change.origin === REMOTE_ORIGIN) {
        return;
    }

    if (!app.live) {
        setSaveStatus("dirty");
        window.clearTimeout(entry.saveTimer);
        entry.saveTimer = window.setTimeout(() => saveDoc(entry.path).catch(() => {}), AUTOSAVE_DELAY);
    }

    if (app.settings && app.settings.auto_compile && app.engineAvailable) {
        window.clearTimeout(app.compileTimer);
        app.compileTimer = window.setTimeout(() => compile({ manual: false }), AUTOCOMPILE_DELAY);
    }
}

async function saveDoc(path) {
    const entry = app.docs.get(path);

    if (!entry) {
        return;
    }

    if (app.live) {
        await app.live.whenSynced();
        return;
    }

    window.clearTimeout(entry.saveTimer);
    entry.saveTimer = null;

    while (entry.savingPromise) {
        await entry.savingPromise.catch(() => {});
    }

    if (entry.doc.isClean(entry.savedGeneration)) {
        refreshSaveStatus();
        return;
    }

    const generation = entry.doc.changeGeneration();
    const content = entry.doc.getValue();
    const url = withQuery(projectUrl(app.projectId, "/file"), { path });

    setSaveStatus("saving");

    entry.savingPromise = sendRaw("PUT", url, content, "text/plain; charset=utf-8")
        .then(() => {
            entry.savedGeneration = generation;
        })
        .finally(() => {
            entry.savingPromise = null;
        });

    try {
        await entry.savingPromise;
        refreshSaveStatus();

        if (/\.(tex|bib)$/i.test(path)) {
            scheduleReferencesRefresh();
        }
    } catch (error) {
        setSaveStatus("error", error.message);

        // The project was shared from another tab.
        if (error.status === 409) {
            toast(error.message, "warning", 8000);
        }

        throw error;
    }
}

async function saveAll() {
    const paths = [...app.docs.keys()];
    await Promise.all(paths.map((path) => saveDoc(path)));
}

function hideBinaryPreview() {
    dom.binaryPreview.hidden = true;
    dom.binaryPreview.innerHTML = "";
}

function showBinaryPreview(path) {
    app.currentPath = path;
    app.fileTree.setActive(path);
    dom.statusFile.textContent = path;
    dom.statusWords.textContent = "";
    dom.statusCursor.textContent = "";

    const preview = dom.binaryPreview;
    preview.innerHTML = "";
    preview.hidden = false;

    const url = app.rawUrl(path);

    if (IMAGE_PREVIEW_PATTERN.test(path)) {
        preview.appendChild(element("img", { src: url, alt: path }));
    } else if (path.toLowerCase().endsWith(".pdf")) {
        preview.appendChild(element("iframe", { src: url, title: path }));
    } else {
        preview.appendChild(element("p", { className: "field-hint", text: "This is not a text file, so it cannot be edited here." }));
    }

    preview.appendChild(element("div", { className: "preview-name", text: path }));

    const actions = element("div", { className: "preview-actions" });

    if (INSERTABLE_IMAGE_PATTERN.test(path)) {
        actions.appendChild(element("button", {
            className: "btn btn-primary",
            html: `${icon("image")}<span>Insert into document</span>`,
            onClick: () => insertImageFromPreview(path),
        }));
    }

    actions.appendChild(element("a", {
        className: "btn btn-secondary",
        href: url,
        download: path.split("/").pop(),
        html: `${icon("download")}<span>Download</span>`,
    }));

    preview.appendChild(actions);
}

async function insertImageFromPreview(imagePath) {
    const targetPath = app.previousTextPath || app.settings.main;
    await openFile(targetPath);
    await ensurePackage("graphicx");

    const baseName = imagePath.split("/").pop().replace(/\.[^.]+$/, "");
    const label = baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    insertSnippet(app.cm, [
        "\\begin{figure}[htbp]",
        "\t\\centering",
        `\t\\includegraphics[width=0.8\\linewidth]{${imagePath}}`,
        "\t\\caption{${1:Figure caption}}",
        `\t\\label{fig:${label}}`,
        "\\end{figure}${0}",
    ].join("\n"));
    app.cm.focus();
}

async function openFile(path) {
    if (!isTextPath(path)) {
        showBinaryPreview(path);
        return;
    }

    let entry;

    try {
        entry = await loadDoc(path);
    } catch (error) {
        toast(error.message, "error");
        return;
    }

    hideBinaryPreview();

    if (app.cm.getDoc() !== entry.doc) {
        clearSnippet(app.cm);
        app.diagnostics.clearMarks();
        app.cm.swapDoc(entry.doc);
    }

    app.currentPath = path;
    app.previousTextPath = path;

    if (app.live) {
        app.live.setCurrent(entry.liveDocument);
    }

    app.diagnostics.showForFile(path);
    app.fileTree.setActive(path);
    localStorage.setItem(`seratex-open-${app.projectId}`, path);

    updateStatusNow();
    app.cm.refresh();
    app.cm.focus();
}

function jumpToLine(lineIndex, flash = true) {
    const cm = app.cm;
    const safeLine = Math.max(0, Math.min(lineIndex, cm.lineCount() - 1));

    cm.setCursor({ line: safeLine, ch: 0 });
    cm.scrollIntoView({ line: safeLine, ch: 0 }, cm.getScrollInfo().clientHeight / 3);
    cm.focus();

    if (flash) {
        const handle = cm.addLineClass(safeLine, "background", "cm-line-flash");
        window.setTimeout(() => cm.removeLineClass(handle, "background", "cm-line-flash"), 1500);
    }
}

async function jumpTo(path, line) {
    if (!path) {
        return;
    }

    await openFile(path);

    if (app.currentPath === path && isTextPath(path)) {
        jumpToLine(line - 1);
    }
}

// ===========================================================================
// Status bar and document outline
// ===========================================================================

function scheduleStatusUpdate() {
    window.clearTimeout(app.statusTimer);
    app.statusTimer = window.setTimeout(updateStatusNow, STATUS_DELAY);
}

function updateStatusNow() {
    if (!app.currentPath || !dom.binaryPreview.hidden) {
        return;
    }

    const text = app.cm.getValue();
    dom.statusFile.textContent = app.currentPath;

    if (app.currentPath.toLowerCase().endsWith(".tex")) {
        dom.statusWords.textContent = `~${countWords(text).toLocaleString("en-GB")} words`;
    } else {
        dom.statusWords.textContent = "";
    }

    app.outline.update(text);
    updateCursorStatus();
}

function updateCursorStatus() {
    const cursor = app.cm.getCursor();
    dom.statusCursor.textContent = `Line ${cursor.line + 1}, Column ${cursor.ch + 1}`;
    app.outline.highlight(cursor.line);
}

// ===========================================================================
// Compiling and the PDF
// ===========================================================================

function setCompileButton() {
    const button = dom.compileButton;
    const busy = app.compiling || app.isRemoteCompiling;
    button.classList.toggle("is-busy", busy);

    if (busy) {
        button.innerHTML = '<span class="spinner"></span><span>Compiling...</span>';
    } else {
        button.innerHTML = `${icon("play")}<span>Compile</span>`;
    }
}

/**
 * manual = true for Ctrl+S, Ctrl+Enter, and the Compile button. Automatic
 * compiles (manual = false) do not open the log panel, to avoid disturbing
 * someone who is still typing; the red badge on the Log button is enough.
 */
async function compile({ manual = true } = {}) {
    window.clearTimeout(app.compileTimer);

    if (!app.engineAvailable) {
        toast("No LaTeX engine is installed. Close SeraTex and open it again to install it.", "error", 6000);
        return;
    }

    if (app.compiling) {
        app.compileQueued = true;
        app.compileQueuedManual = app.compileQueuedManual || manual;
        return;
    }

    app.compiling = true;
    setCompileButton();

    try {
        await saveAll();
        const result = await sendJson("POST", projectUrl(app.projectId, "/compile"), { manual });
        await showCompileResult(result);

        if (result.status === "failed" && manual) {
            app.logPanel.show();
        }
    } catch (error) {
        toast(error.message, "error", 5000);
    } finally {
        app.compiling = false;
        setCompileButton();

        if (app.compileQueued) {
            const queuedManual = app.compileQueuedManual;
            app.compileQueued = false;
            app.compileQueuedManual = false;
            compile({ manual: queuedManual });
        }
    }
}

async function showCompileResult(result) {
    app.lastResult = result;
    app.logPanel.update(result);
    app.diagnostics.setEntries(result.entries);

    if (app.currentPath && isTextPath(app.currentPath)) {
        app.diagnostics.showForFile(app.currentPath);
    }

    const seconds = (result.duration_ms / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 });
    dom.compileButton.title = `Last compilation: ${seconds} s (Ctrl+S or Ctrl+Enter)`;

    if (result.pdf && result.pdf_version !== app.pdfVersion) {
        app.pdfVersion = result.pdf_version;
        await loadPdf();
    }
}

async function loadPdf() {
    const url = withQuery(projectUrl(app.projectId, "/pdf"), { v: app.pdfVersion });

    try {
        await app.pdfViewer.load(url);
    } catch (error) {
        toast(`The PDF could not be displayed: ${error.message}`, "error");
    }
}

async function syncToPdf() {
    if (!app.currentPath || !isTextPath(app.currentPath)) {
        return;
    }

    if (app.pdfViewer.pages.length === 0) {
        toast("Compile first to create the PDF.", "info");
        return;
    }

    const cursor = app.cm.getCursor();
    const url = withQuery(projectUrl(app.projectId, "/synctex/forward"), {
        file: app.currentPath,
        line: cursor.line + 1,
        column: cursor.ch,
    });

    try {
        await saveDoc(app.currentPath);
        const position = await getJson(url);
        app.logPanel.hide();
        app.pdfViewer.highlight(position);
    } catch (error) {
        toast(error.message, "warning");
    }
}

async function reverseSync(page, x, y) {
    const url = withQuery(projectUrl(app.projectId, "/synctex/reverse"), {
        page,
        x: x.toFixed(2),
        y: y.toFixed(2),
    });

    try {
        const target = await getJson(url);
        await jumpTo(target.file, target.line);
    } catch (error) {
        toast(error.message, "warning");
    }
}

// ===========================================================================
// File tree and references
// ===========================================================================

async function refreshTree() {
    const data = await getJson(projectUrl(app.projectId, "/tree"));
    app.tree = data.tree;
    app.fileTree.update(app.tree, app.settings.main);
    app.fileTree.setActive(app.currentPath);
}

function scheduleReferencesRefresh() {
    window.clearTimeout(app.referencesTimer);
    app.referencesTimer = window.setTimeout(refreshReferences, 1200);
}

async function refreshReferences() {
    try {
        app.references = await getJson(projectUrl(app.projectId, "/references"));
    } catch {
        // Autocomplete keeps working with the old data.
    }
}

function renameDocEntries(oldPath, newPath) {
    for (const [path, entry] of [...app.docs.entries()]) {
        const isSame = path === oldPath;
        const isInside = path.startsWith(oldPath + "/");

        if (!isSame && !isInside) {
            continue;
        }

        const updatedPath = newPath + path.slice(oldPath.length);
        app.docs.delete(path);
        entry.path = updatedPath;
        app.docs.set(updatedPath, entry);

        if (app.currentPath === path) {
            app.currentPath = updatedPath;
        }

        if (app.previousTextPath === path) {
            app.previousTextPath = updatedPath;
        }
    }
}

function forgetDocEntries(removedPath) {
    for (const path of [...app.docs.keys()]) {
        if (path === removedPath || path.startsWith(removedPath + "/")) {
            app.docs.delete(path);
        }
    }
}

async function uploadFiles(files, folder = "") {
    const fileList = [...files];
    const targets = fileList.map((file) => (folder ? `${folder}/${file.name}` : file.name));
    const existing = targets.filter((path) => app.tree.some((item) => item.path === path));

    if (existing.length > 0) {
        const confirmed = await confirmAction({
            title: "Overwrite files?",
            message: `These files already exist and will be overwritten: ${existing.join(", ")}`,
            confirmLabel: "Overwrite",
            danger: true,
        });

        if (!confirmed) {
            return [];
        }
    }

    const saved = [];

    for (let index = 0; index < fileList.length; index += 1) {
        const file = fileList[index];
        const url = withQuery(projectUrl(app.projectId, "/upload"), { path: targets[index] });

        try {
            const result = await sendRaw("POST", url, file, file.type || "application/octet-stream");
            saved.push(result.path);

            // While sharing, the new contents arrive as an ordinary edit.
            if (!app.live) {
                app.docs.delete(result.path);
            }
        } catch (error) {
            toast(`${file.name}: ${error.message}`, "error");
        }
    }

    if (saved.length > 0) {
        toast(`${saved.length} ${saved.length === 1 ? "file" : "files"} uploaded.`, "success");
        await refreshTree();
        refreshReferences();
    }

    return saved;
}

const fileActions = {
    open: (path) => openFile(path),

    newFile: async (folder = "") => {
        const prefix = folder ? `${folder}/` : "";
        const path = await promptText({
            title: "New file",
            label: "File name (may include a folder, for example chapters/introduction.tex)",
            value: `${prefix}untitled.tex`,
            confirmLabel: "Create",
        });

        if (!path) {
            return;
        }

        try {
            await sendJson("POST", projectUrl(app.projectId, "/new"), { path, kind: "file" });
            await refreshTree();
            await openFile(path.replace(/^\.?\//, ""));
        } catch (error) {
            toast(error.message, "error");
        }
    },

    newFolder: async (folder = "") => {
        const prefix = folder ? `${folder}/` : "";
        const path = await promptText({
            title: "New folder",
            label: "Folder name",
            value: `${prefix}images`,
            confirmLabel: "Create",
        });

        if (!path) {
            return;
        }

        try {
            await sendJson("POST", projectUrl(app.projectId, "/new"), { path, kind: "folder" });
            await refreshTree();
        } catch (error) {
            toast(error.message, "error");
        }
    },

    rename: async (path) => {
        const newPath = await promptText({
            title: "Rename or move",
            label: "New path (change the folder to move it)",
            value: path,
            confirmLabel: "Rename",
        });

        if (!newPath || newPath === path) {
            return;
        }

        try {
            await saveAll();
            const result = await sendJson("POST", projectUrl(app.projectId, "/rename"), { from: path, to: newPath });
            app.settings = result.settings;
            renameDocEntries(path, newPath);
            await refreshTree();
            refreshReferences();
            updateStatusNow();
            toast("Renamed. Check any \\input or \\includegraphics that still uses the old name.", "info", 5000);
        } catch (error) {
            toast(error.message, "error");
        }
    },

    remove: async (path) => {
        const confirmed = await confirmAction({
            title: "Delete?",
            message: `"${path}" will be moved to the project trash folder (.seratex/trash).`,
            confirmLabel: "Delete",
            danger: true,
        });

        if (!confirmed) {
            return;
        }

        try {
            await sendJson("POST", projectUrl(app.projectId, "/delete"), { path });
            const wasOpen = app.currentPath === path || (app.currentPath || "").startsWith(path + "/");
            forgetDocEntries(path);
            await refreshTree();
            refreshReferences();

            if (wasOpen) {
                await openFile(app.settings.main);
            }
        } catch (error) {
            toast(error.message, "error");
        }
    },

    setMain: async (path) => {
        await updateSettings({ main: path });
        toast(`${path} is now the main file.`, "success");
        compile();
    },

    download: (path) => {
        const link = element("a", { href: app.rawUrl(path), download: path.split("/").pop() });
        document.body.appendChild(link);
        link.click();
        link.remove();
    },

    upload: (folder = "", files = null) => {
        if (files) {
            uploadFiles(files, folder);
            return;
        }

        app.pendingUploadFolder = folder;
        dom.uploadInput.click();
    },
};

async function ensurePackage(packageName) {
    const mainPath = app.settings.main;
    let entry;

    try {
        entry = await loadDoc(mainPath);
    } catch {
        return false;
    }

    const text = entry.doc.getValue();

    if (hasPackage(text, packageName)) {
        return false;
    }

    const insertLine = packageInsertLine(text.split("\n"));

    if (insertLine < 0) {
        return false;
    }

    entry.doc.replaceRange(`\\usepackage{${packageName}}\n`, { line: insertLine, ch: 0 });
    toast(`\\usepackage{${packageName}} was added to ${mainPath}.`, "success");
    return true;
}

// ===========================================================================
// Editing together on a local network
// ===========================================================================

function currentLiveDocument() {
    const entry = app.docs.get(app.currentPath);
    return entry ? entry.liveDocument : null;
}

function undoLive() {
    currentLiveDocument()?.undo();
    app.cm.scrollIntoView(null);
}

function redoLive() {
    currentLiveDocument()?.redo();
    app.cm.scrollIntoView(null);
}

/** Connects the editor to the shared session, including files that are already open. */
async function startLive() {
    app.live = new LiveSession(app.projectId, {
        onStatus: () => setSaveStatusForLive(),
        onPeople: (people) => renderPeople(dom.people, people, app.live.clientId, goToPerson),
        onFiles: () => refreshAfterRemoteFileChange(),
        onSettings: (settings) => applyRemoteSettings(settings),
        onRenamed: (from, to) => {
            renameDocEntries(from, to);
            updateStatusNow();
        },
        onDeleted: (path) => closeDeletedFile(path),
        onCompile: (running, result) => onRemoteCompile(running, result),
        onReloaded: (path) => toast(`${path} was reloaded from the host.`, "warning", 5000),
        onEnded: () => onSharingEnded(),
        pathOf: (document) => {
            const entry = [...app.docs.values()].find((item) => item.liveDocument === document);
            return entry.path;
        },
    });

    // The built-in undo history would also undo what others typed.
    app.cm.undo = undoLive;
    app.cm.redo = redoLive;
    app.cm.undoSelection = undoLive;
    app.cm.redoSelection = redoLive;

    for (const entry of app.docs.values()) {
        window.clearTimeout(entry.saveTimer);
        const url = withQuery(projectUrl(app.projectId, "/file"), { path: entry.path });
        entry.liveDocument = app.live.attach(entry.doc, await getJson(url));
    }

    app.live.setCurrent(currentLiveDocument());
    app.live.connect();
    updateShareButton();
}

function setSaveStatusForLive() {
    if (app.live.isConnected && app.live.hasUnsent) {
        setSaveStatus("saving");
    } else {
        refreshSaveStatus();
    }
}

function updateShareButton() {
    const label = app.live ? "Shared" : "Share";
    dom.shareButton.innerHTML = `${icon("people")}<span>${label}</span>`;
    dom.shareButton.classList.toggle("is-open", app.live !== null);
    dom.shareButton.hidden = app.isGuest;

    // Lua scripts can change files on the host's computer.
    const luaOption = dom.engineSelect.querySelector('option[value="lualatex"]');
    luaOption.disabled = app.live !== null;
}

async function onShareButton() {
    try {
        if (app.live) {
            const shouldStop = await showSharingDialog(app.projectId);

            if (shouldStop) {
                await app.live.whenSynced();
                await sendJson("DELETE", projectUrl(app.projectId, "/share"));
                app.live?.end();
            }

            return;
        }

        await saveAll();
        const started = await showStartSharingDialog(app.projectId, app.settings);

        if (started) {
            await startLive();
            const project = await getJson(projectUrl(app.projectId));
            app.settings = project.settings;
            await onShareButton();
        }
    } catch (error) {
        toast(error.message, "error", 6000);
    }
}

async function goToPerson(person) {
    if (!person.cursor || person.client === app.live.clientId) {
        return;
    }

    const target = await getJson(withQuery(projectUrl(app.projectId, "/live/document"), {
        document: person.cursor.document,
    }));
    await openFile(target.path);

    const latest = app.live?.people.get(person.client);

    if (latest?.cursor) {
        const position = currentLiveDocument().toLocalPosition(latest.cursor.head);
        jumpToLine(position.line);
    }
}

async function refreshAfterRemoteFileChange() {
    try {
        await refreshTree();
        refreshReferences();
    } catch {
        // Tried again at the next change or when the window gets focus.
    }
}

function applyRemoteSettings(settings) {
    app.settings = settings;
    applySettingsToUi();
    app.fileTree.update(app.tree, settings.main);
    app.fileTree.setActive(app.currentPath);
}

async function closeDeletedFile(path) {
    const current = app.currentPath || "";
    const wasOpen = current === path || current.startsWith(path + "/");
    forgetDocEntries(path);

    if (wasOpen) {
        toast(`${path} was deleted by someone else.`, "info", 5000);
        await openFile(app.settings.main);
    }
}

async function onRemoteCompile(running, result) {
    app.isRemoteCompiling = running;
    setCompileButton();

    if (result) {
        await showCompileResult(result);
    }
}

function onSharingEnded() {
    app.live = null;
    app.isRemoteCompiling = false;
    setCompileButton();
    dom.people.hidden = true;
    window.clearTimeout(app.compileTimer);

    delete app.cm.undo;
    delete app.cm.redo;
    delete app.cm.undoSelection;
    delete app.cm.redoSelection;

    if (app.isGuest) {
        closeGuestEditor();
        return;
    }

    for (const entry of app.docs.values()) {
        const hadUnsent = entry.liveDocument.hasUnsent;
        entry.liveDocument = null;
        entry.doc.clearHistory();
        entry.savedGeneration = hadUnsent ? -1 : entry.doc.changeGeneration();
        saveDoc(entry.path).catch(() => {});
    }

    updateShareButton();
    refreshSaveStatus();
    toast("Sharing stopped. Only you can edit this project now.", "info");
}

function closeGuestEditor() {
    app.cm.setOption("readOnly", true);
    app.docs.clear();
    dom.compileButton.disabled = true;
    dom.saveStatus.textContent = "Sharing ended";

    openModal({
        title: "Sharing has ended",
        body: element("p", {
            className: "modal-message",
            text: "The host stopped sharing this project. The text stays here until you close this page, "
                + "so you can still copy it.",
        }),
        actions: [{ label: "OK", value: "ok", kind: "primary" }],
    });
}

// ===========================================================================
// Project settings
// ===========================================================================

function loadEditorPreferences() {
    const stored = JSON.parse(localStorage.getItem("seratex-editor") || "{}");

    return {
        fontSize: stored.fontSize || 14,
        lineWrapping: stored.lineWrapping !== false,
    };
}

function saveEditorPreferences(preferences) {
    localStorage.setItem("seratex-editor", JSON.stringify(preferences));
}

function applyEditorPreferences(preferences) {
    document.documentElement.style.setProperty("--editor-font-size", `${preferences.fontSize}px`);
    app.cm.setOption("lineWrapping", preferences.lineWrapping);
    app.cm.refresh();
}

function applySettingsToUi() {
    const settings = app.settings;
    dom.projectName.textContent = settings.name;
    document.title = `${settings.name} - SeraTex`;
    dom.engineSelect.value = settings.engine;
    dom.autoCompile.checked = Boolean(settings.auto_compile);
}

async function updateSettings(changes) {
    try {
        const result = await sendJson("POST", projectUrl(app.projectId, "/settings"), changes);
        app.settings = result.settings;
        applySettingsToUi();
        app.fileTree.update(app.tree, app.settings.main);
        app.fileTree.setActive(app.currentPath);
        return true;
    } catch (error) {
        toast(error.message, "error");
        applySettingsToUi();
        return false;
    }
}

async function showSettingsDialog() {
    const preferences = loadEditorPreferences();
    const texFiles = app.tree.filter((item) => item.type === "file" && item.path.toLowerCase().endsWith(".tex"));

    const nameInput = element("input", { className: "input", type: "text", value: app.settings.name });
    const mainSelect = element("select", { className: "select" });

    for (const file of texFiles) {
        mainSelect.appendChild(element("option", { value: file.path, text: file.path }));
    }

    mainSelect.value = app.settings.main;

    const engineSelect = element("select", { className: "select" });

    for (const [value, label] of Object.entries(ENGINE_LABELS)) {
        const disabled = app.live !== null && value === "lualatex";
        engineSelect.appendChild(element("option", { value, text: label, disabled }));
    }

    engineSelect.value = app.settings.engine;

    const autoCheckbox = element("input", { type: "checkbox", checked: app.settings.auto_compile });
    const shellCheckbox = element("input", { type: "checkbox", checked: app.settings.shell_escape });
    const wrapCheckbox = element("input", { type: "checkbox", checked: preferences.lineWrapping });
    const fontSelect = element("select", { className: "select" });

    for (const size of [12, 13, 14, 15, 16, 18, 20]) {
        fontSelect.appendChild(element("option", { value: size, text: `${size} px` }));
    }

    fontSelect.value = String(preferences.fontSize);

    const body = element("div", { className: "form-stack" }, [
        element("label", { className: "field-label", text: "Project name" }),
        nameInput,
        element("div", { className: "form-row", style: "margin-top: 6px" }, [
            element("div", { className: "form-stack" }, [
                element("label", { className: "field-label", text: "Main file" }),
                mainSelect,
            ]),
            element("div", { className: "form-stack" }, [
                element("label", { className: "field-label", text: "LaTeX engine" }),
                engineSelect,
            ]),
        ]),
        element("p", {
            className: "field-hint",
            text: "Use XeLaTeX or LuaLaTeX if the document uses fontspec or you want to type Unicode characters directly.",
        }),
        element("label", { className: "checkbox-row", style: "margin-top: 6px" }, [
            autoCheckbox,
            element("span", { text: "Compile automatically after you stop typing" }),
        ]),
        element("label", { className: "checkbox-row", hidden: app.live !== null }, [
            shellCheckbox,
            element("span", {}, [
                "Allow shell-escape ",
                element("span", {
                    className: "field-hint",
                    text: "(needed by the minted package; turn on only for documents you trust)",
                }),
            ]),
        ]),
        element("div", { className: "form-row", style: "margin-top: 8px" }, [
            element("div", { className: "form-stack" }, [
                element("label", { className: "field-label", text: "Editor font size" }),
                fontSelect,
            ]),
            element("label", { className: "checkbox-row", style: "align-self: end; padding-bottom: 8px" }, [
                wrapCheckbox,
                element("span", { text: "Wrap long lines" }),
            ]),
        ]),
    ]);

    const result = await openModal({
        title: "Project settings",
        body,
        width: 520,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: "Save", value: "save", kind: "primary" },
        ],
    });

    if (result !== "save") {
        return;
    }

    preferences.fontSize = Number(fontSelect.value);
    preferences.lineWrapping = wrapCheckbox.checked;
    saveEditorPreferences(preferences);
    applyEditorPreferences(preferences);

    const changes = {};
    const name = nameInput.value.trim();

    if (name && name !== app.settings.name) {
        changes.name = name;
    }

    if (mainSelect.value && mainSelect.value !== app.settings.main) {
        changes.main = mainSelect.value;
    }

    if (engineSelect.value !== app.settings.engine) {
        changes.engine = engineSelect.value;
    }

    if (autoCheckbox.checked !== app.settings.auto_compile) {
        changes.auto_compile = autoCheckbox.checked;
    }

    if (shellCheckbox.checked !== app.settings.shell_escape) {
        changes.shell_escape = shellCheckbox.checked;
    }

    if (Object.keys(changes).length === 0) {
        return;
    }

    const needsCompile = "main" in changes || "engine" in changes || "shell_escape" in changes;
    const saved = await updateSettings(changes);

    if (saved && needsCompile) {
        compile();
    }
}

function showHelpDialog() {
    const shortcuts = [
        ["Ctrl + S", "Save and compile"],
        ["Ctrl + Enter", "Compile"],
        ["Ctrl + Space", "Show command suggestions"],
        ["Tab / Shift + Tab", "Go to the next / previous snippet field"],
        ["Ctrl + B / I / U", "Bold / italic / underline"],
        ["Ctrl + /", "Toggle comment"],
        ["Ctrl + F", "Find"],
        ["Ctrl + H", "Find and replace"],
        ["Alt + G", "Go to line"],
        ["Esc then Tab", "Leave the editor and move to the next button"],
        ["Ctrl + Alt + Right", "Show cursor position in the PDF"],
        ["Double-click PDF", "Go to the matching source line"],
        ["Ctrl + Scroll PDF", "Zoom the PDF in / out"],
    ];

    const rows = shortcuts.map(([keys, description]) => {
        const keyHtml = keys.split(" ").map((part) => {
            if (part === "+" || part === "/" || part === "then") {
                return ` ${part} `;
            }

            return `<span class="kbd">${escapeHtml(part)}</span>`;
        }).join("");

        return `<tr><td>${keyHtml}</td><td>${escapeHtml(description)}</td></tr>`;
    }).join("");

    const body = element("div", {
        html: `
            <h3 class="help-section-title">Keyboard shortcuts</h3>
            <table class="shortcut-table">${rows}</table>
            <h3 class="help-section-title">Tips</h3>
            <ul class="help-list">
                <li>Type <code>\\</code> to see a list of commands with explanations.</li>
                <li>Type <code>\\begin{</code> to choose an environment; <code>\\end{...}</code> is added automatically.</li>
                <li>Inside <code>\\ref{</code> or <code>\\cite{</code>, labels and citation keys are suggested automatically.</li>
                <li>Drag images from Windows Explorer onto the Files panel to upload them.</li>
                <li>Click an error in the Log panel to go straight to its line.</li>
                <li>Select text in the PDF to copy it, or double-click it to go to the source.</li>
                <li>Click Share to edit together with people on the same WiFi or hotspot.</li>
                <li>Projects from Overleaf or Prism can be imported as a ZIP from the projects page.</li>
            </ul>`,
    });

    openModal({ title: "SeraTex help", body, width: 560 });
}

// ===========================================================================
// Layout, shortcuts, and page structure
// ===========================================================================

function setupResizers() {
    const stored = JSON.parse(localStorage.getItem("seratex-layout") || "{}");

    if (stored.sidebar) {
        dom.workspace.style.setProperty("--sidebar-width", `${stored.sidebar}px`);
    }

    if (stored.pdf) {
        dom.workspace.style.setProperty("--pdf-width", `${stored.pdf}px`);
    }

    for (const handle of document.querySelectorAll(".resizer")) {
        handle.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            handle.setPointerCapture(event.pointerId);
            handle.classList.add("is-dragging");
            document.body.classList.add("is-resizing");

            const kind = handle.dataset.resize;
            const bounds = dom.workspace.getBoundingClientRect();

            const onMove = (moveEvent) => {
                if (kind === "sidebar") {
                    const width = Math.min(480, Math.max(160, moveEvent.clientX - bounds.left));
                    dom.workspace.style.setProperty("--sidebar-width", `${width}px`);
                    stored.sidebar = width;
                } else {
                    const maximum = bounds.width - 460;
                    const width = Math.min(maximum, Math.max(260, bounds.right - moveEvent.clientX));
                    dom.workspace.style.setProperty("--pdf-width", `${width}px`);
                    stored.pdf = width;
                }
            };

            const onUp = () => {
                handle.removeEventListener("pointermove", onMove);
                handle.classList.remove("is-dragging");
                document.body.classList.remove("is-resizing");
                localStorage.setItem("seratex-layout", JSON.stringify(stored));
                app.cm.refresh();
            };

            handle.addEventListener("pointermove", onMove);
            handle.addEventListener("pointerup", onUp, { once: true });
        });
    }
}

/**
 * Moves the focus to the element before or after the editor in Tab order.
 * CodeMirror.Pass is not enough: CodeMirror's own keymap would still catch
 * Tab and insert a tab character.
 */
function focusOutsideEditor(cm, step) {
    const selector = [
        "a[href]",
        "button:not([disabled])",
        "input:not([type=hidden]):not([disabled])",
        "select:not([disabled])",
        "textarea:not([disabled])",
        "[tabindex='0']",
    ].join(",");

    const input = cm.getInputField();
    const focusable = [...document.querySelectorAll(selector)].filter((node) => {
        return node === input || node.offsetParent !== null;
    });

    const target = focusable[focusable.indexOf(input) + step];

    if (target) {
        target.focus();
    }
}

/** Enter after \begin{name} adds \end{name} automatically. */
function autoCloseEnvironment(cm) {
    if (cm.somethingSelected()) {
        return CodeMirror.Pass;
    }

    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line);
    const before = line.slice(0, cursor.ch);
    const after = line.slice(cursor.ch);
    const match = before.match(/\\begin\{([^}]+)\}(\[[^\]]*\]|\{[^}]*\})*\s*$/);

    if (!match || after.trim() !== "") {
        return CodeMirror.Pass;
    }

    const name = match[1];
    const indent = line.match(/^\s*/)[0];

    for (let index = cursor.line + 1; index < cm.lineCount(); index += 1) {
        const nextLine = cm.getLine(index);

        if (nextLine.trim() === "") {
            continue;
        }

        if (nextLine.trim() === `\\end{${name}}`) {
            return CodeMirror.Pass;
        }

        break;
    }

    const unit = " ".repeat(cm.getOption("indentUnit"));
    const isList = ["itemize", "enumerate", "description"].includes(name);
    const itemPrefix = isList ? "\\item " : "";

    cm.replaceRange(`\n${indent}${unit}${itemPrefix}\n${indent}\\end{${name}}`, cursor, cursor, "+input");
    cm.setCursor({ line: cursor.line + 1, ch: indent.length + unit.length + itemPrefix.length });
    return undefined;
}

function createEditor() {
    const preferences = loadEditorPreferences();

    app.cm = CodeMirror(dom.editorHost, {
        value: "",
        mode: "stex",
        theme: "seratex",
        lineNumbers: true,
        lineWrapping: preferences.lineWrapping,
        indentUnit: 4,
        tabSize: 4,
        indentWithTabs: false,
        matchBrackets: true,
        autoCloseBrackets: { pairs: "()[]{}$$", explode: "[]{}" },
        styleActiveLine: true,
        gutters: ["cm-diagnostics", "CodeMirror-linenumbers"],
        viewportMargin: 30,
        extraKeys: {
            "Ctrl-S": () => compile(),
            "Cmd-S": () => compile(),
            "Ctrl-Enter": () => compile(),
            "Cmd-Enter": () => compile(),
            "Ctrl-B": () => app.toolbar.bold(),
            "Ctrl-I": () => app.toolbar.italic(),
            "Ctrl-U": () => app.toolbar.underline(),
            "Ctrl-/": "toggleComment",
            // The same for macOS, where shortcuts use the Cmd key.
            "Cmd-B": () => app.toolbar.bold(),
            "Cmd-I": () => app.toolbar.italic(),
            "Cmd-U": () => app.toolbar.underline(),
            "Cmd-/": "toggleComment",
            "Cmd-Alt-Right": () => syncToPdf(),
            "Ctrl-Space": (cm) => showCompletions(cm, app),
            "Ctrl-H": "replace",
            "Alt-G": "jumpToLine",
            "Ctrl-Alt-Right": () => syncToPdf(),
            "Enter": (cm) => autoCloseEnvironment(cm),
            "Tab": (cm) => {
                // Esc, then Tab: the focus leaves the editor, so that people
                // who use a keyboard are not trapped in it.
                if (app.tabLeavesEditor) {
                    app.tabLeavesEditor = false;
                    focusOutsideEditor(cm, 1);
                    return;
                }

                if (nextSnippetField(cm, 1)) {
                    return;
                }

                if (cm.somethingSelected()) {
                    cm.indentSelection("add");
                } else {
                    cm.replaceSelection(" ".repeat(cm.getOption("indentUnit")), "end", "+input");
                }
            },
            "Shift-Tab": (cm) => {
                if (app.tabLeavesEditor) {
                    app.tabLeavesEditor = false;
                    focusOutsideEditor(cm, -1);
                    return;
                }

                if (nextSnippetField(cm, -1)) {
                    return;
                }

                cm.indentSelection("subtract");
            },
            "Esc": (cm) => {
                clearSnippet(cm);
                app.tabLeavesEditor = true;
                return CodeMirror.Pass;
            },
        },
    });

    // CodeMirror's hidden textarea needs a name for screen readers.
    app.cm.getInputField().setAttribute("aria-label", "LaTeX source");

    // Only a Tab right after Esc leaves the editor.
    app.cm.on("keydown", (cm, event) => {
        if (event.key !== "Escape" && event.key !== "Tab") {
            app.tabLeavesEditor = false;
        }
    });
    app.cm.on("blur", () => {
        app.tabLeavesEditor = false;
    });

    applyEditorPreferences(preferences);
    setupAutocomplete(app.cm, app);
    watchSnippetCursor(app.cm);

    app.cm.on("cursorActivity", () => {
        updateCursorStatus();
        app.live?.scheduleCursor();
    });
}

function setupChrome() {
    document.getElementById("brand-link").innerHTML = `${LOGO}<span>SeraTex</span>`;
    document.getElementById("download-pdf").innerHTML = icon("download");
    document.getElementById("download-pdf").href = projectUrl(app.projectId, "/pdf/download");
    document.getElementById("download-zip").innerHTML = icon("zip");
    document.getElementById("download-zip").href = projectUrl(app.projectId, "/export");
    document.getElementById("settings-button").innerHTML = icon("sliders");
    document.getElementById("help-button").innerHTML = icon("help");
    document.getElementById("new-file-button").innerHTML = icon("filePlus");
    document.getElementById("new-folder-button").innerHTML = icon("folderPlus");
    document.getElementById("upload-button").innerHTML = icon("upload");
    document.getElementById("sync-to-pdf").innerHTML = icon("arrowRight");
    document.getElementById("zoom-in").innerHTML = icon("zoomIn");
    document.getElementById("zoom-out").innerHTML = icon("zoomOut");
    document.getElementById("invert-pdf").innerHTML = icon("contrast");
    setCompileButton();
    setSaveStatus("saved");
    updateShareButton();
    dom.shareButton.addEventListener("click", onShareButton);

    const themeButton = document.getElementById("theme-button");
    const updateThemeIcon = () => {
        themeButton.innerHTML = currentTheme() === "dark" ? icon("sun") : icon("moon");
    };
    updateThemeIcon();

    themeButton.addEventListener("click", () => {
        toggleTheme();
        updateThemeIcon();
        app.cm.refresh();
    });

    dom.compileButton.addEventListener("click", () => compile());
    document.getElementById("settings-button").addEventListener("click", showSettingsDialog);
    document.getElementById("help-button").addEventListener("click", showHelpDialog);
    document.getElementById("new-file-button").addEventListener("click", () => fileActions.newFile(""));
    document.getElementById("new-folder-button").addEventListener("click", () => fileActions.newFolder(""));
    document.getElementById("upload-button").addEventListener("click", () => fileActions.upload(""));
    document.getElementById("sync-to-pdf").addEventListener("click", syncToPdf);
    document.getElementById("zoom-in").addEventListener("click", () => app.pdfViewer.zoomIn());
    document.getElementById("zoom-out").addEventListener("click", () => app.pdfViewer.zoomOut());
    dom.zoomLabel.addEventListener("click", () => app.pdfViewer.fitToWidth());

    document.getElementById("invert-pdf").addEventListener("click", (event) => {
        const inverted = app.pdfViewer.toggleInvert();
        event.currentTarget.classList.toggle("is-open", inverted);
    });

    dom.pageInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            app.pdfViewer.goToPage(Number(dom.pageInput.value));
            dom.pageInput.blur();
        }
    });

    dom.uploadInput.addEventListener("change", () => {
        if (dom.uploadInput.files.length > 0) {
            uploadFiles(dom.uploadInput.files, app.pendingUploadFolder);
        }

        dom.uploadInput.value = "";
    });

    dom.projectName.addEventListener("click", async () => {
        const name = await promptText({ title: "Rename project", label: "New name", value: app.settings.name });

        if (name && name !== app.settings.name) {
            await updateSettings({ name });
        }
    });

    dom.engineSelect.addEventListener("change", async () => {
        const saved = await updateSettings({ engine: dom.engineSelect.value });

        if (saved) {
            toast(`Engine changed to ${ENGINE_LABELS[app.settings.engine]}.`, "info");
            compile();
        }
    });

    dom.autoCompile.addEventListener("change", () => {
        updateSettings({ auto_compile: dom.autoCompile.checked });
    });

    // Ctrl+S outside the editor also saves and compiles.
    document.addEventListener("keydown", (event) => {
        const isModifier = event.ctrlKey || event.metaKey;

        if (isModifier && (event.key === "s" || event.key === "S")) {
            event.preventDefault();
            compile();
        }

        if (isModifier && event.key === "Enter") {
            event.preventDefault();
            compile();
        }
    });

    // The file list is refreshed on returning to the window, for example
    // after copying an image in Windows Explorer.
    window.addEventListener("focus", () => {
        refreshTree().catch(() => {});
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            saveAll().catch(() => {});
        }
    });

    window.addEventListener("beforeunload", (event) => {
        if (!anyDirty()) {
            return;
        }

        if (app.live) {
            event.preventDefault();
            event.returnValue = "";
            return;
        }

        // Send the last changes; keepalive lets the request continue even
        // when the page is closed.
        for (const entry of app.docs.values()) {
            if (entry.doc.isClean(entry.savedGeneration)) {
                continue;
            }

            fetch(withQuery(projectUrl(app.projectId, "/file"), { path: entry.path }), {
                method: "PUT",
                headers: { "X-SeraTex": "1", "Content-Type": "text/plain; charset=utf-8" },
                body: entry.doc.getValue(),
                keepalive: true,
            });
        }

        event.preventDefault();
        event.returnValue = "";
    });
}

function createPanels() {
    app.toolbar = buildToolbar(document.getElementById("format-toolbar"), app);
    app.diagnostics = new Diagnostics(app.cm);
    app.outline = new OutlinePanel(document.getElementById("outline"), (line) => jumpToLine(line, false));
    app.fileTree = new FileTree(document.getElementById("file-tree"), fileActions);

    app.pdfViewer = new PdfViewer({
        viewport: document.getElementById("pdf-viewport"),
        emptyState: document.getElementById("pdf-empty"),
        onReverseSync: (page, x, y) => reverseSync(page, x, y),
        onPageChange: (current, total) => {
            dom.pageInput.value = String(current);
            dom.pageTotal.textContent = `/ ${total}`;
        },
        onZoomChange: (percent, fitWidth) => {
            dom.zoomLabel.textContent = `${percent}%`;
            dom.zoomLabel.title = fitWidth ? "Fit to width (on)" : "Click to fit to width";
        },
    });

    document.getElementById("invert-pdf").classList.toggle("is-open", app.pdfViewer.inverted);

    app.logPanel = new LogPanel({
        root: document.getElementById("log-panel"),
        button: document.getElementById("log-button"),
        badgeError: document.getElementById("badge-error"),
        badgeWarning: document.getElementById("badge-warning"),
        onJump: (file, line) => jumpTo(file, line),
        loadRawLog: () => getText(projectUrl(app.projectId, "/log")),
    });
}

function showEngineMissing() {
    const empty = document.getElementById("pdf-empty");
    empty.innerHTML = `
        <p><strong>No LaTeX engine is installed.</strong></p>
        <p class="pdf-empty-hint">Close SeraTex and open it again to install it.</p>`;
    dom.compileButton.disabled = true;
}

async function init() {
    applyTheme();
    createEditor();
    createPanels();
    setupChrome();
    setupResizers();

    let project;

    try {
        project = await getJson(projectUrl(app.projectId));
    } catch (error) {
        // A guest who has not entered the code yet, or whose code no longer works.
        if (error.status === 401) {
            window.location.replace("/join");
            return;
        }

        toast(error.message, "error", 8000);
        dom.projectName.textContent = "Project not found";
        return;
    }

    app.isGuest = project.guest;
    app.settings = project.settings;
    app.tree = project.tree;
    app.pdfVersion = project.pdf_version;
    applySettingsToUi();
    app.fileTree.update(app.tree, app.settings.main);
    refreshReferences();

    try {
        const info = await getJson("/api/info");
        app.engineAvailable = info.engine.available;
    } catch {
        app.engineAvailable = false;
    }

    if (!app.engineAvailable) {
        showEngineMissing();
    }

    if (app.isGuest) {
        document.getElementById("brand-link").removeAttribute("href");
        document.getElementById("brand-link").removeAttribute("title");
    }

    if (project.live) {
        await startLive();
    }

    const lastOpened = localStorage.getItem(`seratex-open-${app.projectId}`);
    const lastOpenedExists = app.tree.some((item) => item.path === lastOpened && item.text);
    const mainExists = app.tree.some((item) => item.path === app.settings.main);
    const firstTex = app.tree.find((item) => item.path.toLowerCase().endsWith(".tex"));

    let initialPath = null;

    if (lastOpenedExists) {
        initialPath = lastOpened;
    } else if (mainExists) {
        initialPath = app.settings.main;
    } else if (firstTex) {
        initialPath = firstTex.path;
    }

    if (initialPath) {
        await openFile(initialPath);
    }

    if (project.pdf) {
        await loadPdf();
    }

    if (app.engineAvailable) {
        compile({ manual: false });
    }
}

init();
