// The text layer on top of the PDF page image, for selecting and copying text.
//
// A PDF page is drawn on a canvas, so the browser does not know about the text
// in it. pdf.js puts transparent text exactly on top of that image, and this
// transparent text is what people select.
//
// There is no text between the lines and at the page edges. Left alone, the
// selection would jump to the end of the page whenever the mouse crosses such a
// blank area. So blank areas cannot be selected (see editor.css), and while the
// mouse is there, the end of the selection is placed at the nearest text.

import * as pdfjsLib from "/static/vendor/pdfjs/pdf.min.mjs";

// Pieces of text that differ less than this in height (pixels) count as one line.
const SAME_LINE_TOLERANCE = 3;

export class PdfTextSelection {
    constructor(viewport) {
        this.viewport = viewport;
        this.pointerDown = false;
        this.waitingForPointer = [];

        // Where the selection starts while the mouse is dragging.
        this.anchor = null;

        viewport.addEventListener("copy", (event) => this.onCopy(event));
        viewport.addEventListener("pointerdown", () => {
            this.pointerDown = true;
        });
        viewport.addEventListener("mousedown", (event) => this.onMouseDown(event));

        // The browser takes freshly selected text for something being dragged
        // elsewhere, and then ends the selection.
        viewport.addEventListener("dragstart", (event) => event.preventDefault());
        window.addEventListener("mousemove", (event) => this.onMouseMove(event));

        for (const eventName of ["pointerup", "pointercancel", "blur"]) {
            window.addEventListener(eventName, () => this.onPointerReleased());
        }
    }

    /** Creates the text layer of one page. Its size follows --scale-factor. */
    async addTo(wrapper, page) {
        const layer = document.createElement("div");
        layer.className = "pdf-text-layer";

        const textLayer = new pdfjsLib.TextLayer({
            textContentSource: page.streamTextContent({
                includeMarkedContent: true,
                disableNormalization: true,
            }),
            container: layer,
            viewport: page.getViewport({ scale: 1 }),
        });
        await textLayer.render();

        wrapper.appendChild(layer);
    }

    onCopy(event) {
        const text = document.getSelection().toString();

        if (!text) {
            return;
        }

        // Ligatures such as "ﬁ" are copied as ordinary letters ("fi"), the
        // same as in the LaTeX source.
        const readable = pdfjsLib.normalizeUnicode(text).replaceAll("\x00", "");
        event.clipboardData.setData("text/plain", readable);
        event.preventDefault();
    }

    // -----------------------------------------------------------------------
    // Dragging to select
    // -----------------------------------------------------------------------

    /** Resolves after the mouse button is released, so a selection is not interrupted. */
    whenPointerReleased() {
        if (!this.pointerDown) {
            return Promise.resolve();
        }

        return new Promise((resolve) => this.waitingForPointer.push(resolve));
    }

    onPointerReleased() {
        this.pointerDown = false;
        this.anchor = null;
        document.documentElement.classList.remove("is-dragging-pdf-text");

        for (const resolve of this.waitingForPointer.splice(0)) {
            resolve();
        }
    }

    onMouseDown(event) {
        const layer = event.target.closest(".pdf-text-layer");

        // The browser still handles double-click (select a word) and Shift + click.
        const isPlainPress = event.button === 0 && event.detail === 1 && !event.shiftKey;

        if (!layer || !isPlainPress) {
            return;
        }

        // Otherwise, pressing on selected text would not start a new selection.
        document.getSelection().removeAllRanges();

        document.documentElement.classList.add("is-dragging-pdf-text");
        this.anchor = this.findPoint(event);
    }

    onMouseMove(event) {
        if (this.anchor === null) {
            return;
        }

        const point = this.findPoint(event);

        if (point !== null) {
            const { node, offset } = this.anchor;
            document.getSelection().setBaseAndExtent(node, offset, point.node, point.offset);
        }
    }

    // -----------------------------------------------------------------------
    // Finding text near the mouse
    // -----------------------------------------------------------------------

    /** The character under the mouse, or the nearest end of a text in a blank area. */
    findPoint({ target, clientX, clientY }) {
        const hoveredLayer = target.closest?.(".pdf-text-layer") ?? null;
        const isOnText = hoveredLayer !== null && target !== hoveredLayer;
        const point = isOnText ? this.findPointInText(clientX, clientY) : null;

        if (point !== null) {
            return point;
        }

        const layer = hoveredLayer ?? this.findNearestLayer(clientY);
        return layer === null ? null : this.findNearestPoint(layer, clientX, clientY);
    }

    findPointInText(x, y) {
        let node = null;
        let offset = 0;

        if (document.caretPositionFromPoint) {
            const caret = document.caretPositionFromPoint(x, y);
            node = caret?.offsetNode ?? null;
            offset = caret?.offset ?? 0;
        } else {
            const range = document.caretRangeFromPoint(x, y);
            node = range?.startContainer ?? null;
            offset = range?.startOffset ?? 0;
        }

        if (node === null || node.nodeType !== Node.TEXT_NODE) {
            return null;
        }

        return { node, offset };
    }

    /** The start or end of the nearest piece of text; null if the page has no text. */
    findNearestPoint(layer, x, y) {
        const nearest = this.findNearestText(layer, x, y);

        if (nearest === null) {
            return null;
        }

        const { element, box } = nearest;
        let isAfter = x > (box.left + box.right) / 2;

        if (y > box.bottom) {
            isAfter = true;
        } else if (y < box.top) {
            isAfter = false;
        }

        const node = element.firstChild;
        return { node, offset: isAfter ? node.length : 0 };
    }

    /** Finds the nearest line first, then the nearest piece of text on that line. */
    findNearestText(layer, x, y) {
        const candidates = [];
        let shortestRise = Infinity;

        for (const element of layer.querySelectorAll("span:not(.markedContent)")) {
            if (element.textContent.trim() === "") {
                continue;
            }

            const box = element.getBoundingClientRect();
            const rise = Math.max(box.top - y, y - box.bottom, 0);
            const run = Math.max(box.left - x, x - box.right, 0);
            candidates.push({ element, box, rise, run });
            shortestRise = Math.min(shortestRise, rise);
        }

        let nearest = null;

        for (const candidate of candidates) {
            const isOnLine = candidate.rise <= shortestRise + SAME_LINE_TOLERANCE;

            if (isOnLine && (nearest === null || candidate.run < nearest.run)) {
                nearest = candidate;
            }
        }

        return nearest;
    }

    findNearestLayer(y) {
        let nearest = null;
        let shortestRise = Infinity;

        for (const layer of this.viewport.querySelectorAll(".pdf-text-layer")) {
            const box = layer.getBoundingClientRect();
            const rise = Math.max(box.top - y, y - box.bottom, 0);

            if (rise < shortestRise) {
                nearest = layer;
                shortestRise = rise;
            }
        }

        return nearest;
    }
}
