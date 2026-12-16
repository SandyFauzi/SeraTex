// Dialog untuk membagikan proyek lewat jaringan lokal.

import { getJson, projectUrl, sendJson } from "../api.js";
import { icon } from "../icons.js";
import { element, openModal, toast } from "../ui.js";

const NAME_KEY = "seratex-name";

function paragraph(text, className = "modal-message") {
    return element("p", { className, text });
}

/** Mengembalikan true bila proyek mulai dibagikan. */
export async function showStartSharingDialog(projectId, settings) {
    const nameInput = element("input", {
        className: "input",
        type: "text",
        maxlength: "40",
        value: localStorage.getItem(NAME_KEY) || "",
        placeholder: "Host",
    });

    const body = element("div", { className: "form-stack" }, [
        paragraph("People on the same WiFi, hotspot, cable, or Bluetooth network can edit this project "
            + "with you. They only need a browser."),
        element("label", { className: "field-label", text: "Your name", style: "margin-top: 8px" }),
        nameInput,
        element("p", { className: "share-warning" }, [
            element("span", { html: icon("alert") }),
            element("span", {
                text: "Share only with people you trust. LaTeX runs on this computer, "
                    + "so a document can read files stored here.",
            }),
        ]),
        settings.shell_escape
            ? paragraph("Shell-escape will be turned off. You can turn it on again after you stop sharing.", "field-hint")
            : null,
    ]);

    const result = await openModal({
        title: "Share this project",
        body,
        width: 480,
        actions: [
            { label: "Cancel", value: "cancel", kind: "ghost" },
            { label: "Start sharing", value: "start", kind: "primary" },
        ],
        onOpen: ({ close }) => {
            nameInput.focus();
            nameInput.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    close("start");
                }
            });
        },
    });

    if (result !== "start") {
        return false;
    }

    const name = nameInput.value.trim();
    localStorage.setItem(NAME_KEY, name);
    await sendJson("POST", projectUrl(projectId, "/share"), { name });
    return true;
}

function copyButton(text, label) {
    return element("button", {
        className: "btn btn-secondary btn-sm",
        type: "button",
        html: `${icon("copy")}<span>${label}</span>`,
        onClick: async () => {
            await navigator.clipboard.writeText(text);
            toast("Copied.", "success", 1500);
        },
    });
}

function linkRow(link) {
    return element("div", { className: "share-link" }, [
        element("code", { text: link }),
        copyButton(link, "Copy"),
    ]);
}

/** Mengembalikan true bila pengguna memilih berhenti berbagi. */
export async function showSharingDialog(projectId) {
    const share = await getJson(projectUrl(projectId, "/share"));
    const [mainLink, ...otherLinks] = share.links;

    const others = element("details", { className: "share-others" }, [
        element("summary", { text: "The link does not open?" }),
        element("ul", { className: "help-list" }, [
            element("li", { text: "Both computers must be on the same network. Some campus and public WiFi "
                + "blocks connections between computers; use a phone hotspot there." }),
            element("li", { text: "When Windows Firewall asks about Python, tick the network you are using and allow it." }),
        ]),
        otherLinks.length > 0
            ? paragraph("This computer has more than one network. If you share through a hotspot or Bluetooth, "
                + "try these addresses:", "field-hint")
            : null,
        ...otherLinks.map(linkRow),
    ]);

    const body = element("div", { className: "form-stack" }, [
        element("label", { className: "field-label", text: "Send this link" }),
        linkRow(mainLink),
        element("label", {
            className: "field-label",
            text: "Or ask them to choose Join in their SeraTex and enter this code",
            style: "margin-top: 12px",
        }),
        element("div", { className: "share-code", text: share.code }),
        others,
    ]);

    const result = await openModal({
        title: "This project is shared",
        body,
        width: 520,
        actions: [
            { label: "Stop sharing", value: "stop", kind: "secondary" },
            { label: "Done", value: "done", kind: "primary" },
        ],
    });

    return result === "stop";
}

/** Deretan lingkaran berinisial di bilah atas. */
export function renderPeople(container, people, ownClientId, onSelect) {
    container.replaceChildren();
    container.hidden = people.length === 0;

    for (const person of people) {
        const isSelf = person.client === ownClientId;
        const role = person.host ? " (host)" : "";
        const title = isSelf ? `${person.name}${role} - you` : `${person.name}${role} - go to their cursor`;

        container.appendChild(element("button", {
            className: "person",
            type: "button",
            style: `--person: var(--person-${person.color})`,
            title,
            "aria-label": title,
            text: [...person.name][0].toUpperCase(),
            onClick: () => onSelect(person),
        }));
    }
}
