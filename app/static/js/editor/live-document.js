// Satu berkas yang disunting bersama: menghubungkan CodeMirror dengan teks
// milik server.
//
// Suntingan lokal langsung tampil di editor, lalu dikirim. Selama menunggu
// jawaban server, suntingan berada di salah satu dari dua tempat:
//   inFlight  sudah dikirim, belum dikonfirmasi
//   pending   belum dikirim
// Suntingan orang lain yang datang disesuaikan dengan keduanya sebelum
// diterapkan ke editor (lihat operations.js).

import {
    compose,
    difference,
    isEmpty,
    replacement,
    replacements,
    transform,
    transformPosition,
} from "./operations.js";

export const REMOTE_ORIGIN = "seratex-remote";

// Ketikan yang berjarak kurang dari ini dibatalkan sekaligus oleh Ctrl+Z.
const UNDO_GROUP_DELAY = 1250;
const UNDO_LIMIT = 500;

export class LiveDocument {
    /** onLocalChange dipanggil setiap kali ada suntingan yang perlu dikirim. */
    constructor({ id, version, content, doc, onLocalChange }) {
        this.id = id;
        this.version = version;
        this.doc = doc;
        this.onLocalChange = onLocalChange;

        this.request = null;
        this.inFlight = null;
        this.pending = null;

        this.undoStack = [];
        this.redoStack = [];
        this.lastStack = null;
        this.lastOrigin = null;
        this.lastChangeTime = 0;
        this.isSameTask = false;

        this.readEditor();
        const editorText = doc.getValue();

        // Pengguna bisa sempat mengetik sebelum dokumen tersambung.
        if (editorText !== content) {
            this.pending = difference(content, editorText);
        }

        this.handleChange = (_, change) => this.onEditorChange(change);
        doc.on("change", this.handleChange);
    }

    detach() {
        this.doc.off("change", this.handleChange);
    }

    get hasUnsent() {
        return this.inFlight !== null || this.pending !== null;
    }

    // -----------------------------------------------------------------------
    // Suntingan lokal
    // -----------------------------------------------------------------------

    /**
     * CodeMirror mengabarkan perubahan setelah semuanya selesai diterapkan,
     * padahal posisinya merujuk ke teks sebelum perubahan itu. Karena itu
     * salinan baris disimpan di sini dan ikut diperbarui satu per satu.
     */
    readEditor() {
        const text = this.doc.getValue();
        this.lines = text.split("\n");
        this.length = text.length;
    }

    indexOf(position) {
        let index = position.ch;

        for (let line = 0; line < position.line; line += 1) {
            index += this.lines[line].length + 1;
        }

        return index;
    }

    onEditorChange(change) {
        if (change.origin === REMOTE_ORIGIN) {
            return;
        }

        const start = this.indexOf(change.from);
        const removed = change.removed.join("\n");
        const inserted = change.text.join("\n");
        const newLength = this.length - removed.length + inserted.length;

        const operation = replacement(start, removed.length, inserted, this.length);
        const inverse = replacement(start, inserted.length, removed, newLength);

        this.replaceLines(change);
        this.length = newLength;
        this.rememberUndo(inverse, change.origin || "");
        this.pending = this.pending ? compose(this.pending, operation) : operation;
        this.onLocalChange(this);
    }

    replaceLines({ from, to, text }) {
        const added = [...text];
        added[0] = this.lines[from.line].slice(0, from.ch) + added[0];
        added[added.length - 1] += this.lines[to.line].slice(to.ch);

        this.lines = this.lines
            .slice(0, from.line)
            .concat(added, this.lines.slice(to.line + 1));
    }

    /** Memindahkan suntingan yang menunggu menjadi satu kiriman. */
    takeRequest(sequence) {
        this.inFlight = this.pending;
        this.pending = null;
        this.request = {
            document: this.id,
            version: this.version,
            sequence,
            operation: this.inFlight,
            cursor: this.readCursor(),
        };
        return this.request;
    }

    readCursor() {
        return {
            anchor: this.doc.indexFromPos(this.doc.getCursor("anchor")),
            head: this.doc.indexFromPos(this.doc.getCursor("head")),
        };
    }

    // -----------------------------------------------------------------------
    // Suntingan dari server
    // -----------------------------------------------------------------------

    /**
     * Berkas yang tidak sedang tampil mengabarkan perubahannya sedikit
     * terlambat. Selama itu suntingan orang lain harus menunggu.
     */
    get isSettled() {
        return this.doc.getEditor() !== null || this.doc.getValue() === this.lines.join("\n");
    }

    /** change harus versi tepat setelah versi sekarang. */
    receive(change, ownClientId) {
        this.version = change.version;

        if (change.client === ownClientId) {
            this.request = null;
            this.inFlight = null;
            return;
        }

        let operation = change.operation;

        if (this.inFlight) {
            [operation, this.inFlight] = transform(operation, this.inFlight);
        }

        if (this.pending) {
            [operation, this.pending] = transform(operation, this.pending);
        }

        this.undoStack = adjustStack(this.undoStack, operation);
        this.redoStack = adjustStack(this.redoStack, operation);
        this.keepScrollPosition(() => this.applyToEditor(operation, REMOTE_ORIGIN));
        this.readEditor();
    }

    /** Mengganti seluruh isi dengan teks server, bila versinya tidak lagi cocok. */
    reset({ document: id, version, content }) {
        this.id = id;
        this.version = version;
        this.request = null;
        this.inFlight = null;
        this.pending = null;
        this.undoStack = [];
        this.redoStack = [];
        this.applyToEditor(difference(this.doc.getValue(), content), REMOTE_ORIGIN);
        this.readEditor();
    }

    /** Posisi menurut server menjadi posisi di editor ini. */
    toLocalPosition(index) {
        let local = index;

        if (this.inFlight) {
            local = transformPosition(local, this.inFlight);
        }

        if (this.pending) {
            local = transformPosition(local, this.pending);
        }

        return this.doc.posFromIndex(local);
    }

    applyToEditor(operation, origin) {
        const doc = this.doc;
        const editor = doc.getEditor();

        // Dari belakang ke depan, agar posisi yang belum diproses tetap benar.
        const edits = replacements(operation).reverse();

        const applyAll = () => {
            for (const edit of edits) {
                const from = doc.posFromIndex(edit.from);
                const to = doc.posFromIndex(edit.to);
                doc.replaceRange(edit.text, from, to, origin);
            }
        };

        if (editor) {
            editor.operation(applyAll);
        } else {
            applyAll();
        }

        return edits;
    }

    /** Baris yang sedang dibaca tidak bergeser saat orang lain mengetik di atasnya. */
    keepScrollPosition(applyChange) {
        const editor = this.doc.getEditor();

        if (!editor) {
            applyChange();
            return;
        }

        const scrollTop = editor.getScrollInfo().top;
        const topLine = editor.lineAtHeight(scrollTop, "local");
        const handle = editor.getLineHandle(topLine);
        const offset = scrollTop - editor.heightAtLine(topLine, "local");

        applyChange();
        const newLine = editor.getLineNumber(handle);

        if (newLine !== null && newLine !== topLine) {
            editor.scrollTo(null, editor.heightAtLine(newLine, "local") + offset);
        }
    }

    // -----------------------------------------------------------------------
    // Undo dan redo
    //
    // Riwayat bawaan CodeMirror ikut membatalkan ketikan orang lain. Riwayat
    // di sini hanya berisi suntingan sendiri.
    // -----------------------------------------------------------------------

    rememberUndo(inverse, origin) {
        const stack = origin === "undo" ? this.redoStack : this.undoStack;
        const isReplay = origin === "undo" || origin === "redo";
        const now = Date.now();

        const isSameTyping = origin.startsWith("+")
            && origin === this.lastOrigin
            && now - this.lastChangeTime < UNDO_GROUP_DELAY;
        const continuesLast = stack.length > 0
            && stack === this.lastStack
            && (this.isSameTask || isSameTyping);

        if (continuesLast) {
            stack[stack.length - 1] = compose(inverse, stack[stack.length - 1]);
        } else {
            stack.push(inverse);
        }

        if (stack.length > UNDO_LIMIT) {
            stack.shift();
        }

        if (!isReplay) {
            this.redoStack = [];
        }

        this.lastStack = stack;
        this.lastOrigin = origin;
        this.lastChangeTime = now;

        // Perubahan serentak (misal ganti semua) dibatalkan sekaligus.
        this.isSameTask = true;
        queueMicrotask(() => {
            this.isSameTask = false;
        });
    }

    undo() {
        this.replay(this.undoStack.pop(), "undo");
    }

    redo() {
        this.replay(this.redoStack.pop(), "redo");
    }

    replay(operation, origin) {
        if (!operation) {
            return;
        }

        this.lastStack = null;
        const edits = this.applyToEditor(operation, origin);
        const first = edits[edits.length - 1];

        if (first) {
            this.doc.setCursor(this.doc.posFromIndex(first.from + first.text.length));
        }
    }
}

/** Menyesuaikan riwayat undo dengan suntingan orang lain. */
function adjustStack(stack, remoteOperation) {
    const adjusted = [];
    let operation = remoteOperation;

    for (let index = stack.length - 1; index >= 0; index -= 1) {
        const [nextOperation, item] = transform(operation, stack[index]);
        operation = nextOperation;

        if (!isEmpty(item)) {
            adjusted.push(item);
        }
    }

    return adjusted.reverse();
}
