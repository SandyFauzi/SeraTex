// Markers for errors and warnings from the compile, in the editor gutter.

const GUTTER = "cm-diagnostics";

const LEVEL_PRIORITY = {
    error: 3,
    warning: 2,
    typesetting: 1,
};

export class Diagnostics {
    constructor(cm) {
        this.cm = cm;
        this.entries = [];
        this.lineHandles = [];
    }

    setEntries(entries) {
        this.entries = entries || [];
    }

    clearMarks() {
        this.cm.clearGutter(GUTTER);

        for (const { handle, className } of this.lineHandles) {
            this.cm.removeLineClass(handle, "background", className);
        }

        this.lineHandles = [];
    }

    /** Shows the markers for the file that is open in the editor. */
    showForFile(path) {
        this.clearMarks();

        const byLine = new Map();

        for (const entry of this.entries) {
            if (entry.file !== path || !entry.line) {
                continue;
            }

            const lineIndex = entry.line - 1;

            if (lineIndex < 0 || lineIndex >= this.cm.lineCount()) {
                continue;
            }

            if (!byLine.has(lineIndex)) {
                byLine.set(lineIndex, []);
            }

            byLine.get(lineIndex).push(entry);
        }

        for (const [lineIndex, lineEntries] of byLine) {
            lineEntries.sort((left, right) => LEVEL_PRIORITY[right.level] - LEVEL_PRIORITY[left.level]);
            const topLevel = lineEntries[0].level;

            const marker = document.createElement("div");
            marker.className = `diag-marker level-${topLevel}`;
            marker.title = lineEntries.map((entry) => entry.message).join("\n");
            this.cm.setGutterMarker(lineIndex, GUTTER, marker);

            if (topLevel === "error" || topLevel === "warning") {
                const className = topLevel === "error" ? "cm-line-error" : "cm-line-warning";
                const handle = this.cm.addLineClass(lineIndex, "background", className);
                this.lineHandles.push({ handle, className });
            }
        }
    }
}
