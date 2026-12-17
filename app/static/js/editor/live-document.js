// One file that several people edit: connects CodeMirror to the text held by
// the server.
//
// Local edits appear in the editor right away and are then sent. While waiting
// for the server, an edit is in one of two places:
//   inFlight  sent, not confirmed yet
//   pending   not sent yet
// Edits from others are adjusted to both before they are applied to the editor
// (see operations.js).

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

// Typing with pauses shorter than this is undone in one go by Ctrl+Z.
const UNDO_GROUP_DELAY = 1250;
const UNDO_LIMIT = 500;

export class LiveDocument {
    /** onLocalChange is called whenever there is an edit to send. */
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

        // Someone may have typed before the document was connected.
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
    // Local edits
    // -----------------------------------------------------------------------

    /**
     * CodeMirror reports changes after all of them have been applied, but their
     * positions refer to the text before each change. That is why a copy of the
     * lines is kept here and updated one change at a time.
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

    /** Turns the waiting edits into one message to send. */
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
    // Edits from the server
    // -----------------------------------------------------------------------

    /**
     * A file that is not on screen reports its changes slightly late. Edits from
     * others have to wait until then.
     */
    get isSettled() {
        return this.doc.getEditor() !== null || this.doc.getValue() === this.lines.join("\n");
    }

    /** change must be exactly the version after the current one. */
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

    /** Replaces everything with the server's text, when the versions no longer match. */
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

    /** Turns a position on the server into a position in this editor. */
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

        // From back to front, so that positions not handled yet stay correct.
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

    /** The line being read does not move when someone types above it. */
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
    // Undo and redo
    //
    // CodeMirror's own history would also undo what others typed. The history
    // here only has this person's own edits.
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

        // Changes made together (such as replace all) are undone in one go.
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

/** Adjusts the undo history to edits from others. */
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
