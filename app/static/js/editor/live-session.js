// Sambungan ke proyek bersama: mengirim suntingan, menerima kabar dari
// server, dan menampilkan kursor peserta lain. Sisi servernya ada di
// app/seratex/live.py.

import { getJson, projectUrl, sendJson, setClientId, withQuery } from "../api.js";
import { element } from "../ui.js";
import { LiveDocument } from "./live-document.js";

const SEND_DELAY = 80;
const CURSOR_DELAY = 120;
const RETRY_DELAY = 1000;
const SYNC_TIMEOUT = 8000;

function randomId() {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class LiveSession {
    /**
     * callbacks: { onStatus, onPeople, onFiles, onSettings, onRenamed,
     *              onDeleted, onCompile, onReloaded, onEnded }
     */
    constructor(projectId, callbacks) {
        this.projectId = projectId;
        this.callbacks = callbacks;
        this.clientId = randomId();
        this.documents = new Map();
        this.people = new Map();
        this.peopleVersion = -1;
        this.markers = new Map();
        this.sequence = 0;
        this.isConnected = false;
        this.hasConnectedBefore = false;
        this.isClosed = false;
        this.current = null;
        this.source = null;
        this.reconnectTimer = null;
        this.cursorTimer = null;
        this.lastCursor = "";

        setClientId(this.clientId);
        this.handlePageHide = () => this.leave();
        window.addEventListener("pagehide", this.handlePageHide);
    }

    url(suffix) {
        return projectUrl(this.projectId, `/live${suffix}`);
    }

    // -----------------------------------------------------------------------
    // Sambungan
    // -----------------------------------------------------------------------

    connect() {
        // Satu tab hanya boleh punya satu sambungan: server memutus yang lama
        // begitu yang baru datang.
        window.clearTimeout(this.reconnectTimer);
        this.source?.close();

        const source = new EventSource(withQuery(this.url("/events"), { client: this.clientId }));
        this.source = source;

        source.addEventListener("open", () => this.onOpen());
        source.addEventListener("message", (event) => this.onMessage(JSON.parse(event.data)));
        source.addEventListener("error", () => {
            if (source !== this.source) {
                return;
            }

            this.isConnected = false;
            this.callbacks.onStatus();

            // Browser menyambung lagi sendiri, kecuali bila server menolak.
            if (source.readyState === EventSource.CLOSED) {
                this.checkIfEnded();
            }
        });
    }

    onOpen() {
        this.isConnected = true;
        this.callbacks.onStatus();

        // Kabar selama terputus tidak diterima, jadi semuanya diperiksa ulang.
        for (const document of this.documents.values()) {
            this.catchUp(document);

            if (document.request) {
                this.post(document);
            }
        }

        if (this.hasConnectedBefore) {
            this.callbacks.onFiles();
        }

        this.hasConnectedBefore = true;
        this.lastCursor = "";
        this.scheduleCursor();
    }

    async checkIfEnded() {
        if (this.isClosed) {
            return;
        }

        try {
            const project = await getJson(projectUrl(this.projectId));

            if (!project.live) {
                this.end();
                return;
            }
        } catch (error) {
            if (error.status) {
                this.end();
                return;
            }
        }

        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
            if (!this.isClosed) {
                this.connect();
            }
        }, RETRY_DELAY);
    }

    end() {
        if (this.isClosed) {
            return;
        }

        this.close();
        this.callbacks.onEnded();
    }

    close() {
        this.isClosed = true;
        this.isConnected = false;
        this.source?.close();
        window.clearTimeout(this.reconnectTimer);
        window.clearTimeout(this.cursorTimer);
        window.removeEventListener("pagehide", this.handlePageHide);

        for (const clientId of [...this.markers.keys()]) {
            this.clearMarkers(clientId);
        }

        for (const document of this.documents.values()) {
            document.detach();
        }

        setClientId(null);
    }

    leave() {
        fetch(this.url("/leave"), {
            method: "POST",
            headers: { "X-SeraTex": "1", "X-SeraTex-Client": this.clientId },
            keepalive: true,
        }).catch(() => {});
    }

    onMessage(event) {
        if (event.type === "edit") {
            this.onEdit(event);
        } else if (event.type === "cursor") {
            this.onCursor(event);
        } else if (event.type === "people") {
            this.onPeople(event.people);
        } else if (event.type === "files") {
            this.callbacks.onFiles();
        } else if (event.type === "settings") {
            this.callbacks.onSettings(event.settings);
        } else if (event.type === "renamed") {
            this.callbacks.onRenamed(event.from, event.to);
        } else if (event.type === "deleted") {
            this.callbacks.onDeleted(event.path);
        } else if (event.type === "compile") {
            this.callbacks.onCompile(event.running, event.result);
        } else if (event.type === "ended") {
            this.end();
        }
    }

    // -----------------------------------------------------------------------
    // Dokumen
    // -----------------------------------------------------------------------

    /** data: jawaban GET /file, berisi document, version, dan content. */
    attach(doc, data) {
        const document = new LiveDocument({
            id: data.document,
            version: data.version,
            content: data.content,
            doc,
            onLocalChange: (changed) => this.scheduleSend(changed),
        });

        this.documents.set(document.id, document);

        // Suntingan yang masuk di antara pembacaan berkas dan baris ini.
        this.catchUp(document);

        if (document.pending) {
            this.scheduleSend(document);
        }

        this.onPeople(data.people);
        return document;
    }

    forget(document) {
        document.detach();
        this.documents.delete(document.id);
    }

    get hasUnsent() {
        return [...this.documents.values()].some((document) => document.hasUnsent);
    }

    scheduleSend(document) {
        this.callbacks.onStatus();

        if (document.sendTimer) {
            return;
        }

        document.sendTimer = window.setTimeout(() => {
            document.sendTimer = null;
            this.send(document);
        }, SEND_DELAY);
    }

    send(document) {
        if (this.isClosed || !this.isConnected || document.inFlight || !document.pending) {
            return;
        }

        this.sequence += 1;
        const request = document.takeRequest(this.sequence);
        this.lastCursor = JSON.stringify([document.id, request.cursor]);
        this.post(document);
    }

    /** Konfirmasi datang lewat kabar "edit" milik sendiri, bukan dari jawaban ini. */
    async post(document) {
        const request = document.request;

        try {
            await sendJson("POST", this.url("/edit"), request);
        } catch (error) {
            if (this.isClosed || document.request !== request) {
                return;
            }

            if (error.status === 404) {
                this.forget(document);
                this.callbacks.onStatus();
            } else if (error.status === 422) {
                this.reload(document);
            } else {
                window.setTimeout(() => {
                    if (!this.isClosed && this.isConnected && document.request === request) {
                        this.post(document);
                    }
                }, RETRY_DELAY);
            }
        }
    }

    onEdit(change) {
        const document = this.documents.get(change.document);

        if (!document || change.version <= document.version) {
            return;
        }

        if (change.version > document.version + 1 || !document.isSettled) {
            this.catchUp(document);
            return;
        }

        document.receive(change, this.clientId);

        if (change.client === this.clientId) {
            this.send(document);
            this.scheduleCursor();
        } else if (change.client && change.cursor) {
            const cursor = { document: document.id, ...change.cursor };
            this.onCursor({ client: change.client, cursor });
        }

        this.callbacks.onStatus();
    }

    /** Mengambil suntingan yang terlewat, lalu menerapkannya berurutan. */
    async catchUp(document) {
        if (document.isCatchingUp) {
            document.needsCatchUp = true;
            return;
        }

        document.isCatchingUp = true;
        document.needsCatchUp = false;

        try {
            const url = withQuery(this.url("/changes"), {
                document: document.id,
                version: document.version,
            });
            const { changes } = await getJson(url);
            document.isCatchingUp = false;

            if (!document.isSettled) {
                window.setTimeout(() => this.catchUp(document), 20);
                return;
            }

            for (const change of changes) {
                this.onEdit(change);
            }
        } catch (error) {
            document.isCatchingUp = false;

            if (error.status === 422) {
                this.reload(document);
            }

            return;
        }

        if (document.needsCatchUp) {
            this.catchUp(document);
        }
    }

    /** Jalan terakhir bila versi di browser dan server tidak lagi cocok. */
    async reload(document) {
        const path = this.callbacks.pathOf(document);
        const data = await getJson(withQuery(projectUrl(this.projectId, "/file"), { path }));
        this.documents.delete(document.id);
        document.reset(data);
        this.documents.set(document.id, document);
        this.callbacks.onReloaded(path);
        this.callbacks.onStatus();
    }

    /** Menunggu sampai semua suntingan diterima server. */
    async whenSynced() {
        const deadline = Date.now() + SYNC_TIMEOUT;

        while (this.hasUnsent && !this.isClosed) {
            if (Date.now() > deadline) {
                throw new Error("Your latest changes have not reached the host yet. Check the network connection.");
            }

            await new Promise((resolve) => window.setTimeout(resolve, 25));
        }
    }

    // -----------------------------------------------------------------------
    // Kursor dan peserta
    // -----------------------------------------------------------------------

    setCurrent(document) {
        this.current = document;
        this.scheduleCursor();
    }

    scheduleCursor() {
        if (this.cursorTimer || this.isClosed) {
            return;
        }

        this.cursorTimer = window.setTimeout(() => {
            this.cursorTimer = null;
            this.sendCursor();
        }, CURSOR_DELAY);
    }

    sendCursor() {
        const document = this.current;

        // Suntingan yang belum dikonfirmasi membawa posisi kursornya sendiri.
        if (!document || !this.isConnected || document.hasUnsent) {
            return;
        }

        const cursor = document.readCursor();
        const description = JSON.stringify([document.id, cursor]);

        if (description === this.lastCursor) {
            return;
        }

        this.lastCursor = description;
        sendJson("POST", this.url("/cursor"), {
            document: document.id,
            version: document.version,
            cursor,
        }).catch(() => {
            // Posisi berikutnya akan menggantikan yang gagal terkirim.
        });
    }

    onPeople({ version, list }) {
        // Daftar yang dibaca bersama berkas bisa tiba setelah kabar yang
        // lebih baru.
        if (version < this.peopleVersion) {
            return;
        }

        for (const clientId of [...this.markers.keys()]) {
            this.clearMarkers(clientId);
        }

        this.peopleVersion = version;
        this.people = new Map(list.map((person) => [person.client, person]));
        this.showAllCursors();
        this.callbacks.onPeople(list);
    }

    onCursor({ client, cursor }) {
        const person = this.people.get(client);

        if (person) {
            person.cursor = cursor;
            this.showCursor(person);
        }
    }

    showAllCursors() {
        for (const person of this.people.values()) {
            this.showCursor(person);
        }
    }

    showCursor(person) {
        this.clearMarkers(person.client);
        const document = person.cursor ? this.documents.get(person.cursor.document) : null;

        if (person.client === this.clientId || !document) {
            return;
        }

        const anchor = document.toLocalPosition(person.cursor.anchor);
        const head = document.toLocalPosition(person.cursor.head);
        const color = `--person: var(--person-${person.color})`;

        const caret = element("span", {
            className: head.line === 0 ? "live-caret is-first-line" : "live-caret",
            style: color,
        }, [
            element("span", { className: "live-caret-name", text: person.name }),
        ]);

        const markers = [document.doc.setBookmark(head, { widget: caret, insertLeft: true })];
        const isForward = CodeMirror.cmpPos(anchor, head) <= 0;
        const from = isForward ? anchor : head;
        const to = isForward ? head : anchor;

        if (CodeMirror.cmpPos(from, to) !== 0) {
            markers.push(document.doc.markText(from, to, {
                className: "live-selection",
                css: color,
            }));
        }

        this.markers.set(person.client, markers);
    }

    clearMarkers(clientId) {
        for (const marker of this.markers.get(clientId) || []) {
            marker.clear();
        }

        this.markers.delete(clientId);
    }
}
