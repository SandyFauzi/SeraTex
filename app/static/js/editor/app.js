// Halaman editor SeraTex: menyatukan editor, pohon berkas, PDF, dan log.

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
import { LogPanel } from "./log-panel.js";
import { OutlinePanel } from "./outline.js";
import { PdfViewer } from "./pdf-viewer.js";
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
    workspace: document.getElementById("workspace"),
};

// ===========================================================================
// Dokumen: memuat, menyimpan, dan berpindah berkas
// ===========================================================================

function modeFor(path) {
    return LATEX_MODE_PATTERN.test(path) ? "stex" : "null";
}

function isTextPath(path) {
    const item = app.tree.find((entry) => entry.path === path);
    return item ? item.text : LATEX_MODE_PATTERN.test(path);
}

function anyDirty() {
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
        node.title = "All changes are saved on this computer";
    }
}

function refreshSaveStatus() {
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
    };

    doc.on("change", () => onDocChange(entry));
    app.docs.set(path, entry);
    return entry;
}

function onDocChange(entry) {
    setSaveStatus("dirty");

    window.clearTimeout(entry.saveTimer);
    entry.saveTimer = window.setTimeout(() => saveDoc(entry.path).catch(() => {}), AUTOSAVE_DELAY);

    if (app.settings && app.settings.auto_compile && app.engineAvailable) {
        window.clearTimeout(app.compileTimer);
        app.compileTimer = window.setTimeout(() => compile({ manual: false }), AUTOCOMPILE_DELAY);
    }

    if (entry.path === app.currentPath) {
        scheduleStatusUpdate();
    }
}

async function saveDoc(path) {
    const entry = app.docs.get(path);

    if (!entry) {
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
// Status bar dan struktur dokumen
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
// Kompilasi dan PDF
// ===========================================================================

function setCompileButton(busy) {
    const button = dom.compileButton;
    button.classList.toggle("is-busy", busy);

    if (busy) {
        button.innerHTML = '<span class="spinner"></span><span>Compiling...</span>';
    } else {
        button.innerHTML = `${icon("play")}<span>Compile</span>`;
    }
}

/**
 * manual = true untuk Ctrl+S, Ctrl+Enter, dan tombol Kompilasi. Kompilasi
 * otomatis (manual = false) tidak membuka panel log sendiri agar tidak
 * mengganggu saat praktikan masih mengetik; cukup lencana merah di tombol Log.
 */
async function compile({ manual = true } = {}) {
    window.clearTimeout(app.compileTimer);

    if (!app.engineAvailable) {
        toast("No LaTeX engine is installed. Close SeraTex, then run SETUP.", "error", 6000);
        return;
    }

    if (app.compiling) {
        app.compileQueued = true;
        app.compileQueuedManual = app.compileQueuedManual || manual;
        return;
    }

    app.compiling = true;
    setCompileButton(true);

    try {
        await saveAll();
        const result = await sendJson("POST", projectUrl(app.projectId, "/compile"));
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

        if (result.status === "failed" && manual) {
            app.logPanel.show();
        }
    } catch (error) {
        toast(error.message, "error", 5000);
    } finally {
        app.compiling = false;
        setCompileButton(false);

        if (app.compileQueued) {
            const queuedManual = app.compileQueuedManual;
            app.compileQueued = false;
            app.compileQueuedManual = false;
            compile({ manual: queuedManual });
        }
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
// Pohon berkas dan rujukan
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
        // Pelengkapan otomatis tetap berjalan dengan data lama.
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
            app.docs.delete(result.path);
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
            message: `"${path}" will be moved to the project trash folder (.seratex/sampah).`,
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
// Pengaturan proyek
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
        engineSelect.appendChild(element("option", { value, text: label }));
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
        element("label", { className: "checkbox-row" }, [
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
                <li>Projects from Overleaf or Prism can be imported as a ZIP from the projects page.</li>
            </ul>`,
    });

    openModal({ title: "SeraTex help", body, width: 560 });
}

// ===========================================================================
// Tata letak, pintasan, dan kerangka halaman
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
 * Memindahkan fokus ke elemen sebelum/sesudah editor dalam urutan Tab.
 * CodeMirror.Pass tidak cukup: keymap bawaan CodeMirror tetap menangkap
 * Tab dan menyisipkan karakter tab.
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

/** Enter setelah \begin{nama} otomatis menambahkan \end{nama}. */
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
            // Padanan untuk macOS, tempat pintasan memakai tombol Cmd.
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
                // Esc lalu Tab: fokus keluar dari editor (agar pengguna
                // papan ketik tidak terkunci di dalam editor).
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

    // Textarea tersembunyi milik CodeMirror butuh nama untuk pembaca layar.
    app.cm.getInputField().setAttribute("aria-label", "LaTeX source");

    // Hanya Tab yang langsung menyusul Esc yang keluar dari editor.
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

    app.cm.on("cursorActivity", () => updateCursorStatus());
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
    setCompileButton(false);
    setSaveStatus("saved");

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

    // Ctrl+S di luar editor juga menyimpan dan mengompilasi.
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

    // Daftar berkas disegarkan saat kembali ke jendela, misal setelah
    // menyalin gambar lewat Windows Explorer.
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

        // Kirim simpanan terakhir; keepalive membuat request tetap jalan
        // walau halaman ditutup.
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
        <p class="pdf-empty-hint">Close the SeraTex window, run SETUP, then open SeraTex again.</p>`;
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
        toast(error.message, "error", 8000);
        dom.projectName.textContent = "Project not found";
        return;
    }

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
