// LaTeX autocomplete: commands, environments, labels, citations, files, and packages.

import {
    COMMANDS,
    DOCUMENT_CLASSES,
    ENVIRONMENTS,
    PACKAGES,
    environmentSnippet,
} from "./latex-data.js";
import { argumentContext, commandContext, isCursorInMath } from "./latex-context.js";
import { insertSnippet } from "./snippets.js";

const REFERENCE_COMMANDS = new Set([
    "ref", "eqref", "autoref", "cref", "Cref", "pageref", "nameref", "vref",
]);

const CITATION_COMMANDS = new Set([
    "cite", "citep", "citet", "parencite", "textcite", "autocite", "footcite",
    "nocite", "citeauthor", "citeyear", "Cite", "Parencite", "Textcite",
]);

// Commands whose first field is an argument that can be completed.
const ARGUMENT_FIRST_COMMANDS = new Set([
    ...REFERENCE_COMMANDS,
    ...CITATION_COMMANDS,
    "usepackage", "input", "include", "addbibresource",
]);

const IMAGE_PATTERN = /\.(png|jpe?g|pdf|eps|svg)$/i;
const MAX_ITEMS = 60;

function escapeHtml(text) {
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

function renderItem(element, name, description, tag) {
    element.innerHTML = `<span class="hint-name">${escapeHtml(name)}</span>`
        + `<span class="hint-desc">${escapeHtml(description || "")}</span>`
        + (tag ? `<span class="hint-tag">${escapeHtml(tag)}</span>` : "");
}

/** Order: names that start with the typed text first, then those that contain it. */
function rankByPrefix(items, typed, getName) {
    const lowered = typed.toLowerCase();
    const exactPrefix = [];
    const loosePrefix = [];
    const contains = [];

    for (const item of items) {
        const name = getName(item);
        const nameLower = name.toLowerCase();

        if (name.startsWith(typed)) {
            exactPrefix.push(item);
        } else if (nameLower.startsWith(lowered)) {
            loosePrefix.push(item);
        } else if (lowered.length > 1 && nameLower.includes(lowered)) {
            contains.push(item);
        }
    }

    return [...exactPrefix, ...loosePrefix, ...contains].slice(0, MAX_ITEMS);
}

/** If closebrackets already added "}", it is replaced too, to avoid a second one. */
function argumentEnd(cm, cursor) {
    const after = cm.getLine(cursor.line).slice(cursor.ch);
    const closeIndex = after.indexOf("}");
    const nextOpen = after.indexOf("{");

    if (closeIndex !== -1 && (nextOpen === -1 || closeIndex < nextOpen)) {
        const insideArgument = after.slice(0, closeIndex);

        if (!insideArgument.includes(",") && !/\s/.test(insideArgument)) {
            return { line: cursor.line, ch: cursor.ch + closeIndex + 1 };
        }
    }

    return cursor;
}

// ---------------------------------------------------------------------------
// Sources of suggestions
// ---------------------------------------------------------------------------

function commandHints(cm, cursor, context) {
    const inMath = isCursorInMath(cm);
    let candidates = COMMANDS;

    // In math mode, math commands come first; outside it, the other way around.
    candidates = [...candidates].sort((left, right) => {
        if (left.math === right.math) {
            return 0;
        }

        return left.math === inMath ? -1 : 1;
    });

    const ranked = rankByPrefix(candidates, context.typed, (command) => command.name);
    const from = { line: cursor.line, ch: context.start };

    // Typing "\beg" also suggests \begin{...} for every environment.
    const environmentItems = [];

    if ("begin".startsWith(context.typed) && context.typed.length >= 2) {
        for (const environment of ENVIRONMENTS.slice(0, 14)) {
            environmentItems.push({
                text: environment.name,
                render: (element) => renderItem(
                    element,
                    `\\begin{${environment.name}}`,
                    environment.description,
                    environment.packageName,
                ),
                hint: (editor) => insertSnippet(editor, environmentSnippet(environment), from, editor.getCursor()),
            });
        }
    }

    const commandItems = ranked.map((command) => ({
        text: command.name,
        render: (element) => renderItem(
            element,
            command.glyph ? `\\${command.name}  ${command.glyph}` : `\\${command.name}`,
            command.description,
            command.packageName,
        ),
        hint: (editor) => {
            insertSnippet(editor, command.snippet, from, editor.getCursor());

            // For \ref, \cite, \usepackage, and so on, clear the field and
            // show the list of labels, citations, or packages right away.
            if (ARGUMENT_FIRST_COMMANDS.has(command.name)) {
                editor.replaceSelection("");
                window.setTimeout(() => showCompletions(editor, editor.state.seratexApp), 0);
            }
        },
    }));

    return {
        list: [...commandItems, ...environmentItems],
        from,
        to: cursor,
    };
}

function environmentHints(cm, cursor, context, isEnd) {
    const ranked = rankByPrefix(ENVIRONMENTS, context.fragment, (environment) => environment.name);
    const lineText = cm.getLine(cursor.line);
    const fragmentFrom = { line: cursor.line, ch: context.fragmentStart };
    const commandStart = lineText.lastIndexOf("\\begin", cursor.ch);
    const to = argumentEnd(cm, cursor);

    const list = ranked.map((environment) => ({
        text: environment.name,
        render: (element) => renderItem(element, environment.name, environment.description, environment.packageName),
        hint: (editor) => {
            if (isEnd || commandStart === -1) {
                editor.replaceRange(`${environment.name}}`, fragmentFrom, to);
                return;
            }

            // A complete \begin{name} with its contents and \end{name}.
            const from = { line: cursor.line, ch: commandStart };
            insertSnippet(editor, environmentSnippet(environment), from, to);
        },
    }));

    return { list, from: fragmentFrom, to };
}

function simpleArgumentHints(cm, cursor, context, items) {
    const ranked = rankByPrefix(items, context.fragment, (item) => item.name);
    const from = { line: cursor.line, ch: context.fragmentStart };
    const to = argumentEnd(cm, cursor);

    const list = ranked.map((item) => ({
        text: item.name,
        render: (element) => renderItem(element, item.name, item.description, item.tag),
        hint: (editor) => {
            const closing = editor.getRange(cursor, to).endsWith("}") ? "}" : "";
            editor.replaceRange(item.name + closing, from, to);
        },
    }));

    return { list, from, to };
}

function referenceItems(app) {
    return app.references.labels.map((label) => ({
        name: label.key,
        description: `${label.file}:${label.line}`,
        tag: "",
    }));
}

function citationItems(app) {
    return app.references.citations.map((citation) => ({
        name: citation.key,
        description: citation.title || citation.type,
        tag: citation.type,
    }));
}

function fileItems(app, predicate, stripExtension) {
    return app.references.files
        .filter(predicate)
        .map((path) => ({
            name: stripExtension ? path.replace(/\.[^./]+$/, "") : path,
            description: "",
            tag: "",
        }));
}

function latexHint(cm, app) {
    const cursor = cm.getCursor();
    const textBefore = cm.getLine(cursor.line).slice(0, cursor.ch);
    const token = cm.getTokenAt(cursor);

    if (token.type === "comment") {
        return null;
    }

    const argument = argumentContext(textBefore);

    if (argument) {
        const command = argument.command.replace(/\*$/, "");

        if (command === "begin") {
            return environmentHints(cm, cursor, argument, false);
        }

        if (command === "end") {
            return environmentHints(cm, cursor, argument, true);
        }

        if (REFERENCE_COMMANDS.has(command)) {
            return simpleArgumentHints(cm, cursor, argument, referenceItems(app));
        }

        if (CITATION_COMMANDS.has(command)) {
            return simpleArgumentHints(cm, cursor, argument, citationItems(app));
        }

        if (command === "includegraphics") {
            return simpleArgumentHints(cm, cursor, argument, fileItems(app, (path) => IMAGE_PATTERN.test(path), false));
        }

        if (command === "input" || command === "include" || command === "subfile") {
            return simpleArgumentHints(cm, cursor, argument, fileItems(app, (path) => path.endsWith(".tex"), true));
        }

        if (command === "addbibresource") {
            return simpleArgumentHints(cm, cursor, argument, fileItems(app, (path) => path.endsWith(".bib"), false));
        }

        if (command === "bibliography") {
            return simpleArgumentHints(cm, cursor, argument, fileItems(app, (path) => path.endsWith(".bib"), true));
        }

        if (command === "usepackage" || command === "RequirePackage") {
            return simpleArgumentHints(cm, cursor, argument, PACKAGES);
        }

        if (command === "documentclass") {
            return simpleArgumentHints(cm, cursor, argument, DOCUMENT_CLASSES);
        }

        return null;
    }

    const command = commandContext(textBefore);

    if (command) {
        return commandHints(cm, cursor, command);
    }

    return null;
}

// ---------------------------------------------------------------------------
// Connecting to the editor
// ---------------------------------------------------------------------------

export function showCompletions(cm, app) {
    cm.showHint({
        hint: (editor) => latexHint(editor, app),
        completeSingle: false,
        closeCharacters: /[\s()\[\];]/,
        alignWithWord: false,
    });
}

export function setupAutocomplete(cm, app) {
    cm.state.seratexApp = app;

    // The closebrackets addon inserts "{}" itself, so inputRead is not
    // called. The change event catches that case.
    cm.on("change", (editor, change) => {
        if (change.text.length !== 1 || change.text[0] !== "{}") {
            return;
        }

        window.setTimeout(() => {
            const cursor = editor.getCursor();
            const textBefore = editor.getLine(cursor.line).slice(0, cursor.ch);

            if (!editor.state.completionActive && argumentContext(textBefore)) {
                showCompletions(editor, app);
            }
        }, 0);
    });

    cm.on("inputRead", (editor, change) => {
        if (change.origin !== "+input" || editor.state.completionActive) {
            return;
        }

        const typed = change.text.join("");
        const cursor = editor.getCursor();
        const textBefore = editor.getLine(cursor.line).slice(0, cursor.ch);

        const typedBackslash = typed === "\\";
        const typingCommand = /^[a-zA-Z]$/.test(typed) && /\\[a-zA-Z]+$/.test(textBefore);
        const openedArgument = typed === "{" && argumentContext(textBefore) !== null;
        const typedComma = typed === "," && argumentContext(textBefore) !== null;

        if (typedBackslash || typingCommand || openedArgument || typedComma) {
            showCompletions(editor, app);
        }
    });
}
