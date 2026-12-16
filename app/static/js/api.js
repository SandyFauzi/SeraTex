// Pembungkus fetch untuk berbicara dengan server SeraTex.
// Header X-SeraTex wajib ada pada request yang mengubah data.

const WRITE_HEADERS = { "X-SeraTex": "1" };

/** Penanda tab ini selama menyunting bersama, atau null bila tidak sedang bersama. */
export function setClientId(clientId) {
    if (clientId) {
        WRITE_HEADERS["X-SeraTex-Client"] = clientId;
    } else {
        delete WRITE_HEADERS["X-SeraTex-Client"];
    }
}

export class ApiError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

async function ensureOk(response) {
    if (response.ok) {
        return response;
    }

    let message = `Error ${response.status}`;

    try {
        const data = await response.json();

        if (data.error) {
            message = data.error;
        }
    } catch {
        // Respons bukan JSON; pakai pesan bawaan.
    }

    throw new ApiError(message, response.status);
}

export function projectUrl(projectId, suffix = "") {
    return `/api/projects/${encodeURIComponent(projectId)}${suffix}`;
}

export function withQuery(url, parameters) {
    const query = new URLSearchParams(parameters);
    return `${url}?${query.toString()}`;
}

export async function getJson(url) {
    const response = await fetch(url, { cache: "no-store" });
    await ensureOk(response);
    return response.json();
}

export async function getText(url) {
    const response = await fetch(url, { cache: "no-store" });
    await ensureOk(response);
    return response.text();
}

export async function sendJson(method, url, body = {}) {
    const response = await fetch(url, {
        method,
        headers: {
            ...WRITE_HEADERS,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });

    await ensureOk(response);
    return response.json();
}

export async function sendRaw(method, url, body, contentType = "application/octet-stream") {
    const response = await fetch(url, {
        method,
        headers: {
            ...WRITE_HEADERS,
            "Content-Type": contentType,
        },
        body,
    });

    await ensureOk(response);
    return response.json();
}
