// Lapisan teks di atas gambar halaman PDF, agar teksnya bisa dipilih dan disalin.
//
// Halaman PDF digambar ke kanvas, jadi browser tidak mengenal teks di
// dalamnya. pdf.js menaruh teks transparan tepat di atas gambar tersebut;
// yang dipilih pengguna adalah teks transparan ini.
//
// Di antara baris dan di tepi halaman tidak ada teks. Bila dibiarkan, pilihan
// meloncat ke akhir halaman saat tetikus melewati bagian kosong itu. Karena
// itu bagian kosong dibuat tidak bisa dipilih (lihat editor.css), dan selama
// tetikus berada di sana ujung pilihan ditaruh di teks yang terdekat.

import * as pdfjsLib from "/static/vendor/pdfjs/pdf.min.mjs";

// Selisih tinggi (piksel) antarpotongan teks yang masih dianggap satu baris.
const SAME_LINE_TOLERANCE = 3;

export class PdfTextSelection {
    constructor(viewport) {
        this.viewport = viewport;
        this.pointerDown = false;
        this.waitingForPointer = [];

        // Titik awal pilihan selama tetikus diseret.
        this.anchor = null;

        viewport.addEventListener("copy", (event) => this.onCopy(event));
        viewport.addEventListener("pointerdown", () => {
            this.pointerDown = true;
        });
        viewport.addEventListener("mousedown", (event) => this.onMouseDown(event));

        // Browser mengira teks yang baru terpilih sedang diseret ke tempat
        // lain, lalu menghentikan pilihan.
        viewport.addEventListener("dragstart", (event) => event.preventDefault());
        window.addEventListener("mousemove", (event) => this.onMouseMove(event));

        for (const eventName of ["pointerup", "pointercancel", "blur"]) {
            window.addEventListener(eventName, () => this.onPointerReleased());
        }
    }

    /** Membuat lapisan teks untuk satu halaman. Ukurannya mengikuti --scale-factor. */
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

        // Ligatur seperti "ﬁ" disalin sebagai huruf biasa ("fi"), sama
        // dengan tulisan di sumber LaTeX-nya.
        const readable = pdfjsLib.normalizeUnicode(text).replaceAll("\x00", "");
        event.clipboardData.setData("text/plain", readable);
        event.preventDefault();
    }

    // -----------------------------------------------------------------------
    // Menyeret untuk memilih
    // -----------------------------------------------------------------------

    /** Selesai setelah tombol tetikus dilepas, agar pilihan tidak terputus. */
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

        // Klik ganda (memilih kata) dan Shift + klik tetap diurus browser.
        const isPlainPress = event.button === 0 && event.detail === 1 && !event.shiftKey;

        if (!layer || !isPlainPress) {
            return;
        }

        // Tanpa ini, menekan teks yang sudah terpilih tidak memulai pilihan baru.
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
    // Mencari teks di sekitar tetikus
    // -----------------------------------------------------------------------

    /** Posisi huruf di bawah tetikus, atau ujung teks terdekat bila kosong. */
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

    /** Awal atau akhir potongan teks yang terdekat; null bila halaman tanpa teks. */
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

    /** Baris terdekat dicari dulu, lalu potongan teks terdekat di baris itu. */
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
