// Membaca konteks teks LaTeX di sekitar kursor.

import { MATH_ENVIRONMENTS } from "./latex-data.js";

/**
 * Apakah posisi `offset` di dalam teks berada di mode matematika?
 *
 * Memeriksa $...$, $$...$$, \(...\), \[...\], dan lingkungan persamaan
 * seperti equation/align. Komentar (%) dan karakter yang di-escape (\$)
 * diabaikan. Ini perkiraan cepat, bukan pengurai LaTeX lengkap.
 */
export function isInMath(text, offset) {
    let inlineDollar = false;
    let displayDollar = false;
    let parenMath = false;
    let bracketMath = false;
    let environmentDepth = 0;
    let index = 0;

    while (index < offset) {
        const character = text[index];

        if (character === "%") {
            const lineEnd = text.indexOf("\n", index);
            index = lineEnd === -1 ? offset : lineEnd + 1;
            continue;
        }

        if (character === "\\") {
            const next = text[index + 1];

            if (next === "(") {
                parenMath = true;
            } else if (next === ")") {
                parenMath = false;
            } else if (next === "[") {
                bracketMath = true;
            } else if (next === "]") {
                bracketMath = false;
            } else if (text.startsWith("begin{", index + 1) || text.startsWith("end{", index + 1)) {
                const isBegin = next === "b";
                const nameStart = text.indexOf("{", index) + 1;
                const nameEnd = text.indexOf("}", nameStart);

                if (nameEnd !== -1 && nameEnd < offset) {
                    const name = text.slice(nameStart, nameEnd);

                    if (MATH_ENVIRONMENTS.has(name)) {
                        environmentDepth += isBegin ? 1 : -1;
                        environmentDepth = Math.max(0, environmentDepth);
                    }

                    index = nameEnd + 1;
                    continue;
                }
            }

            index += 2;
            continue;
        }

        if (character === "$") {
            if (text[index + 1] === "$") {
                displayDollar = !displayDollar;
                index += 2;
                continue;
            }

            inlineDollar = !inlineDollar;
        }

        index += 1;
    }

    return inlineDollar || displayDollar || parenMath || bracketMath || environmentDepth > 0;
}

export function isCursorInMath(cm) {
    const doc = cm.getDoc();
    const offset = doc.indexFromPos(doc.getCursor());
    return isInMath(doc.getValue(), offset);
}

/**
 * Bila kursor berada di dalam argumen {...} sebuah perintah, misal
 * "\cite{ein|", kembalikan nama perintah dan teks yang sedang diketik.
 */
export function argumentContext(textBeforeCursor) {
    const match = textBeforeCursor.match(/\\([a-zA-Z]+\*?)(?:\[[^\]]*\])*\{([^{}]*)$/);

    if (!match) {
        return null;
    }

    const typedFull = match[2];
    const lastComma = typedFull.lastIndexOf(",");
    const fragment = typedFull.slice(lastComma + 1).trimStart();

    return {
        command: match[1],
        fragment,
        fragmentStart: textBeforeCursor.length - fragment.length,
    };
}

/** Bila kursor tepat setelah "\nama", kembalikan nama yang sudah diketik. */
export function commandContext(textBeforeCursor) {
    const match = textBeforeCursor.match(/\\([a-zA-Z]*\*?)$/);

    if (!match) {
        return null;
    }

    return {
        typed: match[1],
        start: textBeforeCursor.length - match[0].length,
    };
}

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hasPackage(text, packageName) {
    const pattern = new RegExp(
        `\\\\usepackage\\s*(\\[[^\\]]*\\])?\\s*\\{[^}]*\\b${escapeRegExp(packageName)}\\b[^}]*\\}`,
    );
    return pattern.test(text);
}

/** Indeks baris (0-based) tempat \usepackage baru sebaiknya disisipkan. */
export function packageInsertLine(lines) {
    let lastPackageLine = -1;
    let documentClassLine = -1;
    let beginDocumentLine = -1;

    lines.forEach((line, index) => {
        const code = line.split("%")[0];

        if (/\\usepackage/.test(code)) {
            lastPackageLine = index;
        }

        if (/\\documentclass/.test(code) && documentClassLine === -1) {
            documentClassLine = index;
        }

        if (/\\begin\{document\}/.test(code) && beginDocumentLine === -1) {
            beginDocumentLine = index;
        }
    });

    if (lastPackageLine !== -1) {
        return lastPackageLine + 1;
    }

    if (documentClassLine !== -1) {
        return documentClassLine + 1;
    }

    if (beginDocumentLine !== -1) {
        return beginDocumentLine;
    }

    return -1;
}

/** Perkiraan jumlah kata isi dokumen, tanpa perintah dan rumus. */
export function countWords(text) {
    let body = text;
    const beginIndex = body.indexOf("\\begin{document}");

    if (beginIndex !== -1) {
        body = body.slice(beginIndex + "\\begin{document}".length);
    }

    body = body
        .replace(/(^|[^\\])%.*$/gm, "$1")
        .replace(/\$\$[\s\S]*?\$\$/g, " ")
        .replace(/\$[^$]*\$/g, " ")
        .replace(/\\\[[\s\S]*?\\\]/g, " ")
        .replace(/\\begin\{(equation|align|gather|multline)\*?\}[\s\S]*?\\end\{\1\*?\}/g, " ")
        .replace(/\\(begin|end|label|ref|eqref|cite\w*|includegraphics|input|include|usepackage)(\[[^\]]*\])?\{[^}]*\}/g, " ")
        .replace(/\\[a-zA-Z]+\*?/g, " ");

    const words = body.match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu);
    return words ? words.length : 0;
}
