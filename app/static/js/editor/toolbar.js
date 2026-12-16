// Toolbar format bergaya pengolah kata: tombol untuk perintah LaTeX umum.

import { icon } from "../icons.js";
import { element, escapeHtml, openModal, toast } from "../ui.js";
import { ENVIRONMENTS, SYMBOL_GROUPS, environmentSnippet } from "./latex-data.js";
import { isCursorInMath } from "./latex-context.js";
import { insertSnippet } from "./snippets.js";
import { showCompletions } from "./autocomplete.js";

const HEADINGS = [
    { value: "chapter", label: "Chapter" },
    { value: "section", label: "Section" },
    { value: "subsection", label: "Subsection" },
    { value: "subsubsection", label: "Subsubsection" },
    { value: "paragraph", label: "Paragraph" },
];

const IMAGE_PATTERN = /\.(png|jpe?g|pdf|eps|svg)$/i;

// Simbol yang boleh dipakai di luar mode matematika.
const TEXT_SAFE_SYMBOLS = new Set(["\\AA", "\\ldots"]);

// ---------------------------------------------------------------------------
// Operasi teks
// ---------------------------------------------------------------------------

/**
 * Membungkus seleksi dengan before...after. Bila seleksi sudah terbungkus,
 * bungkusnya dilepas (perilaku seperti tombol Bold di Word).
 */
function toggleWrap(cm, before, after, placeholder) {
    const doc = cm.getDoc();

    if (!doc.somethingSelected()) {
        insertSnippet(cm, `${before}\${1:${placeholder}}${after}`);
        cm.focus();
        return;
    }

    const from = doc.getCursor("from");
    const to = doc.getCursor("to");
    const selected = doc.getRange(from, to);
    const startIndex = doc.indexFromPos(from);
    const endIndex = doc.indexFromPos(to);
    const value = doc.getValue();

    const wrappedOutside = value.slice(startIndex - before.length, startIndex) === before
        && value.slice(endIndex, endIndex + after.length) === after;

    if (wrappedOutside) {
        const outerFrom = doc.posFromIndex(startIndex - before.length);
        const outerTo = doc.posFromIndex(endIndex + after.length);
        doc.replaceRange(selected, outerFrom, outerTo);
        doc.setSelection(outerFrom, doc.posFromIndex(startIndex - before.length + selected.length));
        cm.focus();
        return;
    }

    const wrappedInside = selected.length >= before.length + after.length
        && selected.startsWith(before)
        && selected.endsWith(after);

    if (wrappedInside) {
        const inner = selected.slice(before.length, selected.length - after.length);
        doc.replaceRange(inner, from, to);
        doc.setSelection(from, doc.posFromIndex(startIndex + inner.length));
        cm.focus();
        return;
    }

    doc.replaceRange(before + selected + after, from, to);
    doc.setSelection(
        doc.posFromIndex(startIndex + before.length),
        doc.posFromIndex(startIndex + before.length + selected.length),
    );
    cm.focus();
}

function applyHeading(cm, command) {
    const doc = cm.getDoc();

    if (doc.somethingSelected()) {
        const selected = doc.getSelection().replace(/\s*\n\s*/g, " ");
        doc.replaceSelection(`\\${command}{${selected}}`);
        cm.focus();
        return;
    }

    const cursor = doc.getCursor();
    const line = doc.getLine(cursor.line);
    const indent = line.match(/^\s*/)[0];
    const trimmed = line.trim();
    const existingHeading = trimmed.match(/^\\(chapter|section|subsection|subsubsection|paragraph)(\*?)\{(.*)\}\s*$/);

    if (existingHeading) {
        // Ubah tingkat judul, misal \section menjadi \subsection.
        const replacement = `${indent}\\${command}${existingHeading[2]}{${existingHeading[3]}}`;
        doc.replaceRange(replacement, { line: cursor.line, ch: 0 }, { line: cursor.line, ch: line.length });
    } else if (trimmed && !trimmed.startsWith("\\")) {
        // Jadikan baris biasa sebagai judul.
        doc.replaceRange(`${indent}\\${command}{${trimmed}}`, { line: cursor.line, ch: 0 }, { line: cursor.line, ch: line.length });
    } else {
        insertSnippet(cm, `\\${command}{\${1:Title}}`);
    }

    cm.focus();
}

function insertList(cm, environmentName) {
    const doc = cm.getDoc();

    if (doc.somethingSelected()) {
        const lines = doc.getSelection().split("\n").filter((line) => line.trim() !== "");
        const items = lines.map((line) => `\t\\item ${line.trim()}`).join("\n");
        insertSnippet(cm, `\\begin{${environmentName}}\n${items}\n\\end{${environmentName}}\${0}`);
    } else {
        insertSnippet(cm, `\\begin{${environmentName}}\n\t\\item \${1}\n\\end{${environmentName}}`);
    }

    cm.focus();
}

function insertEquation(cm) {
    const doc = cm.getDoc();
    const selected = doc.somethingSelected() ? doc.getSelection().trim() : "";
    const body = selected || "${1}";

    insertSnippet(cm, `\\begin{equation}\n\t${body}\n\t\\label{eq:\${2:label}}\n\\end{equation}`);
    cm.focus();
}

function insertArgumentCommand(cm, app, command, emptyMessage, items) {
    insertSnippet(cm, `\\${command}{\${0}}`);
    cm.focus();

    if (items.length === 0) {
        toast(emptyMessage, "info", 4000);
        return;
    }

    window.setTimeout(() => showCompletions(cm, app), 0);
}

// ---------------------------------------------------------------------------
// Popover: palet simbol dan pemilih tabel
// ---------------------------------------------------------------------------

let activePopover = null;

function closePopover() {
    if (activePopover) {
        activePopover.node.remove();
        activePopover.button.classList.remove("is-open");
        document.removeEventListener("mousedown", activePopover.onOutside, true);
        document.removeEventListener("keydown", activePopover.onKey, true);
        activePopover = null;
    }
}

function openPopover(button, node) {
    const wasOpenForButton = activePopover && activePopover.button === button;
    closePopover();

    if (wasOpenForButton) {
        return false;
    }

    node.classList.add("popover");
    document.body.appendChild(node);
    button.classList.add("is-open");

    const buttonBox = button.getBoundingClientRect();
    const nodeBox = node.getBoundingClientRect();
    const left = Math.min(buttonBox.left, window.innerWidth - nodeBox.width - 8);
    node.style.left = `${Math.max(8, left)}px`;
    node.style.top = `${buttonBox.bottom + 6}px`;

    const onOutside = (event) => {
        if (!node.contains(event.target) && !button.contains(event.target)) {
            closePopover();
        }
    };

    const onKey = (event) => {
        if (event.key === "Escape") {
            closePopover();
        }
    };

    document.addEventListener("mousedown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    activePopover = { node, button, onOutside, onKey };
    return true;
}

function insertSymbol(cm, command) {
    const needsMath = !TEXT_SAFE_SYMBOLS.has(command) && !isCursorInMath(cm);
    let text = command;

    if (command.endsWith("{}")) {
        text = command.slice(0, -2) + "{${1}}";
    }

    if (needsMath) {
        text = `$${text}$`;
    }

    insertSnippet(cm, text);
    cm.focus();
}

function showSymbolPalette(button, cm) {
    const node = element("div", { className: "symbol-popover" });
    const search = element("input", {
        className: "input",
        type: "search",
        placeholder: "Search symbols (for example: alpha, arrow, integral)",
    });
    const tabs = element("div", { className: "symbol-tabs" });
    const grid = element("div", { className: "symbol-grid" });
    const footer = element("div", { className: "symbol-footer", text: "Click a symbol to insert it." });

    let activeGroup = 0;

    function renderGrid() {
        const query = search.value.trim().toLowerCase();
        grid.innerHTML = "";

        const symbols = query
            ? SYMBOL_GROUPS.flatMap((group) => group.symbols)
            : SYMBOL_GROUPS[activeGroup].symbols;

        for (const [glyph, command, description] of symbols) {
            const haystack = `${command} ${description}`.toLowerCase();

            if (query && !haystack.includes(query)) {
                continue;
            }

            const cell = element("button", {
                className: "symbol-cell",
                type: "button",
                text: glyph,
                title: `${command} - ${description}`,
            });

            cell.addEventListener("mouseenter", () => {
                footer.textContent = `${command}   ${description}`;
            });

            cell.addEventListener("click", () => {
                insertSymbol(cm, command);
                closePopover();
            });

            grid.appendChild(cell);
        }

        if (!grid.children.length) {
            grid.appendChild(element("div", { className: "outline-empty", text: "No matching symbols." }));
        }
    }

    SYMBOL_GROUPS.forEach((group, index) => {
        const tab = element("button", {
            className: `symbol-tab${index === activeGroup ? " is-active" : ""}`,
            type: "button",
            text: group.name,
        });

        tab.addEventListener("click", () => {
            activeGroup = index;
            search.value = "";
            tabs.querySelectorAll(".symbol-tab").forEach((other) => other.classList.remove("is-active"));
            tab.classList.add("is-active");
            renderGrid();
        });

        tabs.appendChild(tab);
    });

    search.addEventListener("input", renderGrid);
    node.append(search, tabs, grid, footer);
    renderGrid();

    if (openPopover(button, node)) {
        search.focus();
    }
}

function tableSnippet(rows, columns) {
    const specification = "|" + "c|".repeat(columns);
    const lines = [
        "\\begin{table}[htbp]",
        "\t\\centering",
        "\t\\caption{${1:Table caption}}",
        "\t\\label{tab:${2:label}}",
        `\t\\begin{tabular}{${specification}}`,
        "\t\t\\hline",
    ];

    for (let row = 0; row < rows; row += 1) {
        const cells = [];

        for (let column = 0; column < columns; column += 1) {
            if (row === 0 && column === 0) {
                cells.push("${3:text}");
            } else {
                cells.push(" ");
            }
        }

        lines.push(`\t\t${cells.join(" & ")} \\\\`);
        lines.push("\t\t\\hline");
    }

    lines.push("\t\\end{tabular}");
    lines.push("\\end{table}${0}");
    return lines.join("\n");
}

function showTablePicker(button, cm) {
    const maxRows = 8;
    const maxColumns = 8;
    const node = element("div");
    const grid = element("div", { className: "table-picker-grid" });
    const label = element("div", { className: "table-picker-label", text: "Choose a table size" });
    const cells = [];

    for (let row = 1; row <= maxRows; row += 1) {
        for (let column = 1; column <= maxColumns; column += 1) {
            const cell = element("div", { className: "table-picker-cell" });
            cell.dataset.row = row;
            cell.dataset.column = column;
            cells.push(cell);
            grid.appendChild(cell);
        }
    }

    grid.addEventListener("mouseover", (event) => {
        const target = event.target.closest(".table-picker-cell");

        if (!target) {
            return;
        }

        const rows = Number(target.dataset.row);
        const columns = Number(target.dataset.column);

        for (const cell of cells) {
            const active = Number(cell.dataset.row) <= rows && Number(cell.dataset.column) <= columns;
            cell.classList.toggle("is-active", active);
        }

        label.textContent = `${rows} × ${columns} (rows × columns)`;
    });

    grid.addEventListener("click", (event) => {
        const target = event.target.closest(".table-picker-cell");

        if (!target) {
            return;
        }

        closePopover();
        insertSnippet(cm, tableSnippet(Number(target.dataset.row), Number(target.dataset.column)));
        cm.focus();
    });

    node.append(grid, label);
    openPopover(button, node);
}

// ---------------------------------------------------------------------------
// Dialog gambar dan tautan
// ---------------------------------------------------------------------------

async function showFigureDialog(app) {
    const cm = app.cm;
    const images = app.tree.filter((item) => item.type === "file" && IMAGE_PATTERN.test(item.path));
    let selectedPath = images[0]?.path || "";

    const list = element("div", { className: "figure-image-list" });
    const captionInput = element("input", { className: "input", type: "text", value: "Figure caption" });
    const labelInput = element("input", { className: "input", type: "text", value: "" });
    const widthInput = element("input", { className: "input", type: "number", min: "10", max: "100", value: "80" });
    const uploadInput = element("input", { type: "file", accept: "image/*,.pdf,.eps", hidden: true });

    function renderImages() {
        list.innerHTML = "";

        if (app.tree.filter((item) => IMAGE_PATTERN.test(item.path)).length === 0) {
            list.appendChild(element("p", {
                className: "field-hint",
                text: "There are no images in this project yet. Upload one first.",
            }));
            return;
        }

        for (const item of app.tree.filter((entry) => entry.type === "file" && IMAGE_PATTERN.test(entry.path))) {
            const isRaster = /\.(png|jpe?g|svg)$/i.test(item.path);
            const option = element("button", {
                className: `figure-image-option${item.path === selectedPath ? " is-selected" : ""}`,
                type: "button",
                html: (isRaster ? `<img src="${app.rawUrl(item.path)}" alt="">` : `<div class="field-hint">PDF/EPS</div>`)
                    + `<span>${escapeHtml(item.path)}</span>`,
            });

            option.addEventListener("click", () => {
                selectedPath = item.path;
                renderImages();
            });

            list.appendChild(option);
        }
    }

    const uploadButton = element("button", {
        className: "btn btn-secondary btn-sm",
        type: "button",
        html: `${icon("upload")}<span>Upload image</span>`,
        onClick: () => uploadInput.click(),
    });

    uploadInput.addEventListener("change", async () => {
        if (uploadInput.files.length === 0) {
            return;
        }

        const saved = await app.uploadFiles(uploadInput.files, "images");

        if (saved.length > 0) {
            selectedPath = saved[0];
        }

        renderImages();
    });

    renderImages();

    const body = element("div", { className: "form-stack" }, [
        element("div", { style: "display:flex; justify-content:space-between; align-items:center" }, [
            element("label", { className: "field-label", text: "Choose an image" }),
            uploadButton,
        ]),
        list,
        uploadInput,
        element("label", { className: "field-label", text: "Caption" }),
        captionInput,
        element("div", { className: "form-row" }, [
            element("div", { className: "form-stack" }, [
                element("label", { className: "field-label", text: "Reference label" }),
                labelInput,
            ]),
            element("div", { className: "form-stack" }, [
                element("label", { className: "field-label", text: "Width (% of text width)" }),
                widthInput,
            ]),
        ]),
    ]);

    const result = await openModal({
        title: "Insert image",
        body,
        width: 560,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: "Insert", value: "insert", kind: "primary" },
        ],
    });

    if (result !== "insert") {
        return;
    }

    const imagePath = selectedPath || "image";
    const baseName = imagePath.split("/").pop().replace(/\.[^.]+$/, "");
    const label = labelInput.value.trim() || baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const width = Math.min(100, Math.max(10, Number(widthInput.value) || 80)) / 100;
    const caption = captionInput.value.trim() || "Figure caption";

    await app.ensurePackage("graphicx");
    insertSnippet(cm, [
        "\\begin{figure}[htbp]",
        "\t\\centering",
        `\t\\includegraphics[width=${width}\\linewidth]{${imagePath}}`,
        `\t\\caption{\${1:${caption}}}`,
        `\t\\label{fig:${label}}`,
        "\\end{figure}${0}",
    ].join("\n"));
    cm.focus();
}

async function showLinkDialog(app) {
    const cm = app.cm;
    const selectedText = cm.getDoc().getSelection();
    const urlInput = element("input", { className: "input", type: "url", value: "https://" });
    const textInput = element("input", { className: "input", type: "text", value: selectedText });

    const body = element("div", { className: "form-stack" }, [
        element("label", { className: "field-label", text: "Address (URL)" }),
        urlInput,
        element("label", { className: "field-label", text: "Text to display" }),
        textInput,
    ]);

    const result = await openModal({
        title: "Insert link",
        body,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: "Insert", value: "insert", kind: "primary" },
        ],
        onOpen: () => urlInput.select(),
    });

    if (result !== "insert") {
        return;
    }

    const url = urlInput.value.trim();
    const text = textInput.value.trim();

    await app.ensurePackage("hyperref");

    if (text) {
        cm.getDoc().replaceSelection(`\\href{${url}}{${text}}`);
    } else {
        cm.getDoc().replaceSelection(`\\url{${url}}`);
    }

    cm.focus();
}

// ---------------------------------------------------------------------------
// Pembuatan toolbar
// ---------------------------------------------------------------------------

function toolButton({ title, html, onClick, label }) {
    const button = element("button", {
        className: "tool-button",
        type: "button",
        title,
        "aria-label": label || title,
        html,
    });

    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => onClick(button));
    return button;
}

function separator() {
    return element("span", { className: "tool-separator", role: "separator" });
}

export function buildToolbar(container, app) {
    const cm = app.cm;

    const headingSelect = element("select", { className: "select heading-select", title: "Heading style" });
    headingSelect.appendChild(element("option", { value: "", text: "Heading style" }));

    for (const heading of HEADINGS) {
        headingSelect.appendChild(element("option", { value: heading.value, text: heading.label }));
    }

    headingSelect.addEventListener("change", () => {
        if (headingSelect.value) {
            applyHeading(cm, headingSelect.value);
        }

        headingSelect.value = "";
    });

    const boldCommand = () => (isCursorInMath(cm) ? "\\mathbf{" : "\\textbf{");
    const italicCommand = () => (isCursorInMath(cm) ? "\\mathit{" : "\\textit{");

    const items = [
        toolButton({ title: "Undo (Ctrl+Z)", html: icon("undo"), onClick: () => cm.undo() }),
        toolButton({ title: "Redo (Ctrl+Y)", html: icon("redo"), onClick: () => cm.redo() }),
        separator(),
        headingSelect,
        separator(),
        toolButton({
            title: "Bold (Ctrl+B)",
            html: '<span class="glyph glyph-bold">B</span>',
            onClick: () => toggleWrap(cm, boldCommand(), "}", "text"),
        }),
        toolButton({
            title: "Italic (Ctrl+I)",
            html: '<span class="glyph glyph-italic">I</span>',
            onClick: () => toggleWrap(cm, italicCommand(), "}", "text"),
        }),
        toolButton({
            title: "Underline (Ctrl+U)",
            html: '<span class="glyph glyph-underline">U</span>',
            onClick: () => toggleWrap(cm, "\\underline{", "}", "text"),
        }),
        toolButton({
            title: "Code font (\\texttt)",
            html: '<span class="glyph glyph-mono">tt</span>',
            onClick: () => toggleWrap(cm, "\\texttt{", "}", "code"),
        }),
        separator(),
        toolButton({ title: "Bulleted list", html: icon("listBullet"), onClick: () => insertList(cm, "itemize") }),
        toolButton({ title: "Numbered list", html: icon("listNumber"), onClick: () => insertList(cm, "enumerate") }),
        separator(),
        toolButton({
            title: "Inline formula $...$",
            html: icon("sqrt"),
            onClick: () => toggleWrap(cm, "$", "$", "x"),
        }),
        toolButton({ title: "Numbered equation", html: icon("sigma"), onClick: () => insertEquation(cm) }),
        toolButton({
            title: "Symbol palette",
            html: icon("omega"),
            onClick: (button) => showSymbolPalette(button, cm),
        }),
        separator(),
        toolButton({ title: "Insert image", html: icon("image"), onClick: () => showFigureDialog(app) }),
        toolButton({ title: "Insert table", html: icon("table"), onClick: (button) => showTablePicker(button, cm) }),
        toolButton({ title: "Insert link", html: icon("link"), onClick: () => showLinkDialog(app) }),
        separator(),
        toolButton({
            title: "Citation (\\cite)",
            html: icon("quote"),
            onClick: () => insertArgumentCommand(
                cm,
                app,
                "cite",
                "There are no .bib entries yet. Add a .bib file to the project.",
                app.references.citations,
            ),
        }),
        toolButton({
            title: "Cross-reference (\\ref)",
            html: icon("hash"),
            onClick: () => insertArgumentCommand(
                cm,
                app,
                "ref",
                "There is no \\label in the project yet. Add \\label{...} to a figure, table, or equation.",
                app.references.labels,
            ),
        }),
        toolButton({
            title: "Footnote",
            html: icon("footnote"),
            onClick: () => toggleWrap(cm, "\\footnote{", "}", "note"),
        }),
        separator(),
        toolButton({ title: "Toggle comment (Ctrl+/)", html: icon("percent"), onClick: () => cm.toggleComment() }),
        toolButton({ title: "Find and replace (Ctrl+F / Ctrl+H)", html: icon("search"), onClick: () => cm.execCommand("find") }),
    ];

    container.innerHTML = "";

    for (const item of items) {
        container.appendChild(item);
    }

    return {
        bold: () => toggleWrap(cm, boldCommand(), "}", "text"),
        italic: () => toggleWrap(cm, italicCommand(), "}", "text"),
        underline: () => toggleWrap(cm, "\\underline{", "}", "text"),
        environment: (name) => {
            const environment = ENVIRONMENTS.find((entry) => entry.name === name);

            if (environment) {
                insertSnippet(cm, environmentSnippet(environment));
            }
        },
    };
}
