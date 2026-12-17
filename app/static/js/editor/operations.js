// Combines the edits of several people to the same text.
//
// One edit is a list of steps from the start to the end of the text:
//   positive number = keep, negative number = delete, string = insert.
//
// The counterpart on the server is app/seratex/operations.py, which has the
// full explanation. Both must follow exactly the same rules.

/** Adds a step, joined with the previous one if it is of the same kind. */
function append(operation, step) {
    if (step === 0 || step === "") {
        return;
    }

    const last = operation[operation.length - 1];
    const bothText = typeof last === "string" && typeof step === "string";
    const bothNumber = typeof last === "number" && typeof step === "number";

    if (bothText || (bothNumber && (last > 0) === (step > 0))) {
        operation[operation.length - 1] = last + step;
        return;
    }

    operation.push(step);
}

/** Replaces removedLength characters at start with inserted. */
export function replacement(start, removedLength, inserted, textLength) {
    const operation = [];
    append(operation, start);
    append(operation, inserted);
    append(operation, -removedLength);
    append(operation, textLength - start - removedLength);
    return operation;
}

/** One edit that changes oldText into newText. */
export function difference(oldText, newText) {
    const shortest = Math.min(oldText.length, newText.length);
    let start = 0;

    while (start < shortest && oldText[start] === newText[start]) {
        start += 1;
    }

    let end = 0;

    while (end < shortest - start && oldText.at(-1 - end) === newText.at(-1 - end)) {
        end += 1;
    }

    const inserted = newText.slice(start, newText.length - end);
    return replacement(start, oldText.length - end - start, inserted, oldText.length);
}

export function isEmpty(operation) {
    return operation.every((step) => typeof step === "number" && step > 0);
}

/** Reads steps and can take part of a step. */
class Steps {
    constructor(operation) {
        this.operation = operation;
        this.index = 0;
        this.current = operation[0];
    }

    advance() {
        this.index += 1;
        this.current = this.operation[this.index];
    }

    /** Uses up length units of the current step. */
    consume(length) {
        if (typeof this.current === "string") {
            this.current = this.current.slice(length);

            if (this.current === "") {
                this.advance();
            }

            return;
        }

        const rest = Math.abs(this.current) - length;

        if (rest === 0) {
            this.advance();
        } else {
            this.current = this.current > 0 ? rest : -rest;
        }
    }
}

/**
 * Adjusts two edits to the same text. Applying first and then second' gives
 * the same result as second and then first'. At the same position, the text
 * inserted by first comes first.
 */
export function transform(first, second) {
    const firstResult = [];
    const secondResult = [];
    const left = new Steps(first);
    const right = new Steps(second);

    while (left.current !== undefined || right.current !== undefined) {
        if (typeof left.current === "string") {
            append(firstResult, left.current);
            append(secondResult, left.current.length);
            left.advance();
            continue;
        }

        if (typeof right.current === "string") {
            append(firstResult, right.current.length);
            append(secondResult, right.current);
            right.advance();
            continue;
        }

        if (left.current === undefined || right.current === undefined) {
            throw new Error("The edits are for texts of different lengths.");
        }

        const length = Math.min(Math.abs(left.current), Math.abs(right.current));

        if (left.current > 0 && right.current > 0) {
            append(firstResult, length);
            append(secondResult, length);
        } else if (left.current < 0 && right.current > 0) {
            append(firstResult, -length);
        } else if (left.current > 0 && right.current < 0) {
            append(secondResult, -length);
        }

        left.consume(length);
        right.consume(length);
    }

    return [firstResult, secondResult];
}

/** Combines two edits that follow each other into one. */
export function compose(first, second) {
    const result = [];
    const left = new Steps(first);
    const right = new Steps(second);

    while (left.current !== undefined || right.current !== undefined) {
        if (typeof left.current === "number" && left.current < 0) {
            append(result, left.current);
            left.advance();
            continue;
        }

        if (typeof right.current === "string") {
            append(result, right.current);
            right.advance();
            continue;
        }

        if (left.current === undefined || right.current === undefined) {
            throw new Error("The second edit does not follow the first one.");
        }

        const isInserted = typeof left.current === "string";
        const leftLength = isInserted ? left.current.length : left.current;
        const length = Math.min(leftLength, Math.abs(right.current));

        if (right.current > 0) {
            append(result, isInserted ? left.current.slice(0, length) : length);
        } else if (!isInserted) {
            append(result, -length);
        }

        left.consume(length);
        right.consume(length);
    }

    return result;
}

/** The cursor position after another edit is applied. */
export function transformPosition(position, operation) {
    let read = 0;
    let result = position;

    for (const step of operation) {
        if (read > position) {
            break;
        }

        if (typeof step === "string") {
            result += step.length;
        } else if (step > 0) {
            read += step;
        } else {
            result -= Math.min(-step, position - read);
            read += -step;
        }
    }

    return result;
}

/** The list of replacements {from, to, text}, in positions of the text before the edit. */
export function replacements(operation) {
    const edits = [];
    let position = 0;
    let edit = null;

    for (const step of operation) {
        if (typeof step === "number" && step > 0) {
            position += step;
            edit = null;
            continue;
        }

        if (!edit) {
            edit = { from: position, to: position, text: "" };
            edits.push(edit);
        }

        if (typeof step === "string") {
            edit.text += step;
        } else {
            position += -step;
            edit.to = position;
        }
    }

    return edits;
}
