// Penyisipan cuplikan dengan tempat isian yang bisa dilompati dengan Tab.
//
// Format: ${1:teks awal}, ${2}, ... dan ${0} untuk posisi akhir kursor.
// Karakter \t diganti satu tingkat indentasi editor.

function parseSnippet(template, indentUnit, baseIndent) {
    let output = "";
    const fields = [];
    let index = 0;

    while (index < template.length) {
        const character = template[index];

        if (character === "$" && template[index + 1] === "{") {
            const close = findClosingBrace(template, index + 2);
            const inner = template.slice(index + 2, close);
            const colon = inner.indexOf(":");
            const number = parseInt(colon === -1 ? inner : inner.slice(0, colon), 10);
            const placeholder = colon === -1 ? "" : inner.slice(colon + 1);

            // Isian bisa memuat isian lain, misal ${1:\frac{${2:a}}{b}};
            // demi kesederhanaan, isian bersarang diperlakukan sebagai teks.
            const plainPlaceholder = placeholder.replace(/\$\{\d+:?([^}]*)\}/g, "$1");
            const start = output.length;
            output += plainPlaceholder;
            fields.push({ number: Number.isNaN(number) ? 0 : number, start, end: output.length });
            index = close + 1;
            continue;
        }

        if (character === "\t") {
            output += indentUnit;
            index += 1;
            continue;
        }

        if (character === "\n") {
            output += "\n" + baseIndent;
            index += 1;
            continue;
        }

        output += character;
        index += 1;
    }

    return { text: output, fields };
}

function findClosingBrace(text, start) {
    let depth = 1;

    for (let index = start; index < text.length; index += 1) {
        if (text[index] === "{") {
            depth += 1;
        } else if (text[index] === "}") {
            depth -= 1;

            if (depth === 0) {
                return index;
            }
        }
    }

    return text.length - 1;
}

export function clearSnippet(cm) {
    const session = cm.state.seratexSnippet;

    if (!session) {
        return;
    }

    for (const marker of session.markers) {
        marker.clear();
    }

    cm.state.seratexSnippet = null;
}

function selectField(cm, session, position) {
    const marker = session.markers[position];
    const range = marker ? marker.find() : null;

    if (!range) {
        clearSnippet(cm);
        return false;
    }

    session.current = position;
    cm.setSelection(range.from, range.to);

    // Isian terakhir (atau ${0}) mengakhiri sesi cuplikan.
    if (position === session.markers.length - 1 && session.endsWithZero) {
        clearSnippet(cm);
    }

    return true;
}

/**
 * Menyisipkan cuplikan di antara posisi from dan to (bawaan: seleksi aktif).
 */
export function insertSnippet(cm, template, from = null, to = null) {
    clearSnippet(cm);

    const doc = cm.getDoc();
    const start = from || doc.getCursor("from");
    const end = to || (from ? from : doc.getCursor("to"));
    const lineText = doc.getLine(start.line);
    const baseIndent = lineText.match(/^\s*/)[0];
    const indentUnit = " ".repeat(cm.getOption("indentUnit"));

    const { text, fields } = parseSnippet(template, indentUnit, baseIndent);

    doc.replaceRange(text, start, end, "+snippet");

    const baseIndex = doc.indexFromPos(start);

    if (fields.length === 0) {
        doc.setCursor(doc.posFromIndex(baseIndex + text.length));
        return;
    }

    // Urutkan: 1, 2, 3, ... lalu 0 di akhir. Nomor yang sama hanya dipakai sekali.
    const seen = new Set();
    const ordered = fields
        .filter((field) => {
            if (seen.has(field.number)) {
                return false;
            }

            seen.add(field.number);
            return true;
        })
        .sort((left, right) => {
            const leftKey = left.number === 0 ? Infinity : left.number;
            const rightKey = right.number === 0 ? Infinity : right.number;
            return leftKey - rightKey;
        });

    const markers = ordered.map((field) => {
        const markerFrom = doc.posFromIndex(baseIndex + field.start);
        const markerTo = doc.posFromIndex(baseIndex + field.end);

        return doc.markText(markerFrom, markerTo, {
            className: "cm-snippet-field",
            inclusiveLeft: true,
            inclusiveRight: true,
            clearWhenEmpty: false,
        });
    });

    const session = {
        markers,
        current: 0,
        endsWithZero: ordered[ordered.length - 1].number === 0,
    };

    if (ordered.length === 1 && session.endsWithZero) {
        const range = markers[0].find();
        markers[0].clear();
        doc.setCursor(range.to);
        return;
    }

    cm.state.seratexSnippet = session;
    selectField(cm, session, 0);
}

/** Lompat ke isian berikutnya. Mengembalikan false bila tidak ada sesi cuplikan. */
export function nextSnippetField(cm, direction = 1) {
    const session = cm.state.seratexSnippet;

    if (!session) {
        return false;
    }

    const target = session.current + direction;

    if (target < 0) {
        return true;
    }

    if (target >= session.markers.length) {
        const lastRange = session.markers[session.markers.length - 1].find();
        clearSnippet(cm);

        if (lastRange) {
            cm.setCursor(lastRange.to);
        }

        return true;
    }

    selectField(cm, session, target);
    return true;
}

/** Akhiri sesi cuplikan bila kursor keluar dari semua isian. */
export function watchSnippetCursor(cm) {
    cm.on("cursorActivity", () => {
        const session = cm.state.seratexSnippet;

        if (!session) {
            return;
        }

        const cursor = cm.getCursor();
        const insideAny = session.markers.some((marker) => {
            const range = marker.find();

            if (!range) {
                return false;
            }

            const afterStart = CodeMirror.cmpPos(cursor, range.from) >= 0;
            const beforeEnd = CodeMirror.cmpPos(cursor, range.to) <= 0;
            return afterStart && beforeEnd;
        });

        if (!insideAny) {
            clearSnippet(cm);
        }
    });
}
