// Penggabungan suntingan beberapa orang pada teks yang sama.
//
// Satu suntingan adalah daftar langkah dari awal sampai akhir teks:
//   bilangan positif = lewati, bilangan negatif = hapus, teks = sisipkan.
//
// Pasangannya di server adalah app/seratex/operations.py, dan penjelasan
// lengkapnya ada di sana. Aturan keduanya harus sama persis.

/** Menambah langkah, digabung dengan langkah sebelumnya bila sejenis. */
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

/** Mengganti removedLength karakter di start dengan inserted. */
export function replacement(start, removedLength, inserted, textLength) {
    const operation = [];
    append(operation, start);
    append(operation, inserted);
    append(operation, -removedLength);
    append(operation, textLength - start - removedLength);
    return operation;
}

/** Satu suntingan yang mengubah oldText menjadi newText. */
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

/** Pembaca langkah yang bisa mengambil sebagian langkah. */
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

    /** Memakai sepanjang length dari langkah sekarang. */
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
 * Menyesuaikan dua suntingan atas teks yang sama. Menerapkan first lalu
 * second' sama hasilnya dengan second lalu first'. Pada posisi yang sama,
 * sisipan first berada di depan.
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

/** Menggabungkan dua suntingan yang berurutan menjadi satu. */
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

/** Posisi kursor setelah suntingan lain diterapkan. */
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

/** Daftar penggantian {from, to, text} dalam koordinat teks sebelum disunting. */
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
