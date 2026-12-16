// Halaman masuk tamu: menukar nama dan kode akses dengan izin membuka proyek.

import { sendJson } from "./api.js";
import { LOGO } from "./icons.js";

const NAME_KEY = "seratex-name";

const form = document.getElementById("join-form");
const nameInput = document.getElementById("name-input");
const codeInput = document.getElementById("code-input");
const errorText = document.getElementById("join-error");
const joinButton = document.getElementById("join-button");

async function join(event) {
    event.preventDefault();
    errorText.hidden = true;
    joinButton.disabled = true;
    localStorage.setItem(NAME_KEY, nameInput.value.trim());

    try {
        const { project } = await sendJson("POST", "/api/join", {
            name: nameInput.value,
            code: codeInput.value,
        });
        window.location.href = `/project/${encodeURIComponent(project)}`;
    } catch (error) {
        errorText.textContent = error.message;
        errorText.hidden = false;
        joinButton.disabled = false;
        codeInput.select();
    }
}

document.getElementById("brand").innerHTML = `${LOGO}<span>SeraTex</span>`;
nameInput.value = localStorage.getItem(NAME_KEY) || "";

// Tautan dari pembagi berbentuk /join/KODE.
codeInput.value = window.location.pathname.split("/")[2] || "";

if (codeInput.value) {
    nameInput.focus();
} else {
    codeInput.focus();
}

form.addEventListener("submit", join);
