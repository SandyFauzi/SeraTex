# SeraTex Guide

SeraTex is a LaTeX editor that runs entirely on your own computer. It opens in your browser, like
Jupyter Notebook, but needs no internet, account, or outside server. All your projects are in the
`projects` folder inside the SeraTex folder.

Contents:

1. Requirements
2. Installing SeraTex
3. Opening and closing SeraTex
4. Writing a document
5. Writing together on a local network
6. Moving from Overleaf or Prism
7. Saving and backing up projects
8. If something goes wrong
9. macOS (experimental)
10. Notes for lab assistants

---

## 1. Requirements

- Windows 10 or 11, 64-bit. For a Mac, see section 9.
- About 4 GB of free space. If your computer already has a complete LaTeX, a few MB is enough.
- Any modern browser: Chrome, Edge, or Firefox.
- Internet is only needed if you run `SETUP` yourself. If an assistant gave you the SeraTex folder
  on a USB drive, you do not need internet at all.

## 2. Installing SeraTex

### Where to put the folder

The SeraTex folder can be on any drive and in any folder, including `Downloads` or `Documents`, as
long as Windows lets you write there. Avoid `C:\Program Files`.

The TeX Live installer only works in a short path without spaces. Setup takes care of this:

| SeraTex folder | Where TeX Live goes, if it has to be installed |
| --- | --- |
| A simple path, such as `D:\SeraTex` | Inside the SeraTex folder |
| A path with spaces or special characters, a long path, or OneDrive | `C:\ProgramData\SeraTex` |

Only a folder in a simple path can be copied to another computer and used there without internet
(see section 10).

### Option A: a folder from your assistant (easiest)

1. Copy the **whole** SeraTex folder from the USB drive to, for example, `D:\SeraTex`.
2. Done. Continue with section 3.

### Option B: install it yourself from the internet

1. Download the latest `windows-x64.zip` file from the
   [Releases page](https://github.com/SandyFauzi/SeraTex/releases/latest), then **extract all of
   it**. Do not run `SETUP` from inside the ZIP.
2. Double-click **`SETUP`** (the one with the prism icon).
3. Wait. If your computer has no LaTeX yet, setup downloads about 1.3 GB, so the time depends on your
   internet speed; on an ordinary connection it can take tens of minutes. If you already have Python
   and LaTeX, setup finishes in seconds.
4. When it is done, SeraTex opens by itself and the setup window closes. There is no button to press.

Setup asks no questions. Its window only stops if a step fails, and then shows the message until you
press Enter.

### If you already have Python or LaTeX

Setup checks your computer first, **skips what is already there**, and installs only what is missing:

| Found on your computer | What setup does |
| --- | --- |
| Python 3.8 or newer | Uses it |
| A complete MiKTeX or TeX Live | Uses it |
| MiKTeX or TeX Live with missing packages | Adds those packages, then uses it |
| Missing, too old, or still failing a test document | Installs a portable copy |

LaTeX counts as complete if it has `latexmk`, `biber`, `synctex`, XeLaTeX, LuaLaTeX, and the packages
SeraTex uses, and can compile a test document. If it cannot be completed (for example MiKTeX without
Perl), the setup window shows why.

To install the portable copies anyway, for example to prepare a folder to hand out, run this from a
Command Prompt in the SeraTex folder:

```
SETUP.bat -Portable
```

### What setup writes

Setup writes inside the SeraTex folder. There are only two exceptions: TeX Live goes in
`C:\ProgramData\SeraTex` if the path of the SeraTex folder does not suit it, and missing packages are
added to the LaTeX you already have. The Windows registry and PATH are not changed, and administrator
rights are not needed.

To remove SeraTex, delete its folder, and `C:\ProgramData\SeraTex` if it exists.

You can run setup again at any time. It skips what is already installed and tests LaTeX again.

### Updating to a new version

1. Click **Shut down** on the projects page.
2. Extract the new ZIP and copy its contents over your SeraTex folder, replacing the old files.
3. Open `SeraTex`. You do not need to run setup again.

Up to version 1.1.0, some names were in Indonesian. SeraTex renames your old projects folder the
first time you open the new version:

| Old name | New name |
| --- | --- |
| `proyek\` | `projects\` |
| `proyek\.sampah` | `projects\.trash` |
| `.seratex\sampah` in a project | `.seratex\trash` |
| `MULAI.bat` | `START.bat` |
| `PANDUAN.md` | `GUIDE.md` |

You can delete the leftover `MULAI.bat`, `PANDUAN.md`, `setup\peluncur`, `app\templates\artikel`, and
`app\templates\kosong` after updating. They are not used anymore.

## 3. Opening and closing SeraTex

**To open it:** double-click **`SeraTex`** (with the prism icon). A black window appears, then your
browser opens at `http://127.0.0.1:8765/`.

> Keep that black window open while you use SeraTex. It is the engine; the browser only shows the
> result.

If the browser does not open by itself, open one and type the address shown in the black window.

**To close it:** click **Shut down** at the top right of the projects page, or press `Ctrl + C` in the
black window. The window closes by itself. Your work is already saved.

**`.exe` and `.bat`:** the SeraTex folder has two versions of each launcher, and both do the same:
`SETUP.exe` and `SETUP.bat`, and `SeraTex.exe` and `START.bat`. Use the `.exe` version. If your
antivirus blocks it, use the `.bat` version. Windows usually hides file extensions; the `.exe` version
is the one with the prism icon. Downloading the source code from GitHub gives you only the `.bat`
versions.

## 4. Writing a document

### Creating a project

On the projects page, click **New project**, give it a name, and choose a template:

- **Blank document**: a minimal article.
- **Scientific article**: a full example with equations, a table, a TikZ figure, cross-references, and
  a bibliography. It is a good starting point for a lab report.

### Writing in another language

The templates are in English. For another language, change the option in `\usepackage[english]{babel}`;
the date and headings such as "Abstract" then change too. For Indonesian, use
`\usepackage[indonesian]{babel}`. In **Scientific article**, also add these lines after
`\usepackage{hyperref}`, because the bibliography package (biblatex) does not know Indonesian yet:

```latex
\DeclareQuoteAlias{english}{indonesian}
\DeclareLanguageMapping{indonesian}{english}
\DefineBibliographyStrings{indonesian}{
    and       = {dan},
    andothers = {dkk\adddot},
    edition   = {ed\adddot},
    in        = {dalam},
}
```

### The editor

- **Left**: the files in the project and the document outline (click a heading to jump to it).
- **Middle**: the LaTeX source, with a formatting toolbar above it.
- **Right**: the PDF.

Changes are saved less than a second after you stop typing. "Saved" appears next to the project name.

### Compiling

- **Automatic**: with the *Auto* switch in the top bar on, the PDF updates about two seconds after you
  stop typing.
- **Manual**: press `Ctrl + S` or `Ctrl + Enter`, or click **Compile**.

If there is an error, a red number appears on the **Log** button and a red dot next to the line that
caused it. Open the Log panel to read an explanation and a suggested fix. Click an error to go to its
line.

The first compile of a project with a bibliography (biblatex/biber) can take longer, especially on a
computer that runs SeraTex for the first time. After that it is much faster.

### Help while you write

- Type `\` to see a list of commands with short explanations. Press `Ctrl + Space` at any time to show
  suggestions.
- Type `\begin{` and choose an environment (equation, align, itemize, figure, ...). The matching
  `\end{...}` is added for you.
- After choosing a suggestion, press `Tab` to go to the next field, for example from the equation to
  its label.
- Inside `\ref{`, `\eqref{`, or `\cite{`, the labels and citation keys in your project are suggested.
- The toolbar has bold, italics, lists, equations, a symbol palette (Greek letters, operators,
  arrows), a table size picker, images, links, citations, and footnotes. Packages they need, such as
  `graphicx`, are added to the preamble for you.

### Going between the source and the PDF

- **From the PDF to the source**: double-click anywhere in the PDF, and the editor jumps to the line
  that produced it.
- **From the source to the PDF**: put the cursor on a line and press `Ctrl + Alt + Right arrow`, or
  click the arrow in the PDF toolbar. The matching place in the PDF is highlighted.

### Copying text from the PDF

Drag over the text in the PDF to select it, then press `Ctrl + C`. The copied text matches what you
see, including joined letters such as "fi" and symbols. Displayed equations are copied as a row of
symbols without their layout, so copy equations from the source.

### Keyboard shortcuts

On a Mac, use `Cmd` instead of `Ctrl`, except for `Ctrl + Space`.

| Keys | What they do |
| --- | --- |
| `Ctrl + S` | Save and compile |
| `Ctrl + Enter` | Compile |
| `Ctrl + Space` | Show suggestions |
| `Tab` / `Shift + Tab` | Go to the next / previous field of a snippet |
| `Ctrl + B` / `I` / `U` | Bold / italics / underline |
| `Ctrl + /` | Turn lines into comments, or back |
| `Ctrl + F` / `Ctrl + H` | Find / find and replace |
| `Alt + G` | Go to a line number |
| `Esc`, then `Tab` | Leave the source editor for the next button (without a mouse) |
| `Ctrl + Alt + Right arrow` | Show the cursor position in the PDF |
| Double-click in the PDF | Go to the source line |
| `Ctrl + scroll` in the PDF | Zoom the PDF |

### Images and other files

Upload images with the upload button in the **Files** panel, or drag files from Windows Explorer into
it. Right-click a file to rename, download, or delete it, or to make it the main file.

### LaTeX engines

Choose the engine in the top bar:

- **pdfLaTeX** (default): the fastest and most common.
- **XeLaTeX** or **LuaLaTeX**: needed if your document uses the `fontspec` package, Windows fonts such
  as Times New Roman, or Unicode letters typed directly.

## 5. Writing together on a local network

Several people can edit one project at the same time if their computers are on the same network: WiFi,
a phone hotspot, a network cable, or Bluetooth tethering. Internet is not needed. Guests only need a
browser, not SeraTex.

**If it is your project:**

1. Open the project, click **Share** in the top bar, enter your name, and click **Start sharing**.
2. If Windows Firewall asks about Python, tick the kind of network you are using and click **Allow
   access**. Windows often files WiFi and hotspots under public networks.
3. Send the link that appears.
4. When you are finished, click **Shared**, then **Stop sharing**.

**If you are a guest:** open the link, enter your name, and click **Join**. If you have SeraTex too,
click **Join** on the projects page. Shared projects nearby appear by themselves, and you only enter
the six-character code from the owner.

Good to know:

- You see the other people's cursors and names in the editor. Click a name circle in the top bar to go
  to where that person is writing.
- `Ctrl + Z` undoes only your own typing.
- The files are on the owner's computer, which also does the compiling, so the owner must keep SeraTex
  open while sharing. Everyone sees the same PDF.
- If a guest loses the connection for a moment, their typing is sent when the connection is back. Do
  not close the tab before the status says "Saved" again.
- LuaLaTeX, shell-escape, and `latexmkrc` files are not used while a project is shared. Shell-escape
  and `latexmkrc` stay off afterwards until you turn **Allow shell-escape** on again in Project
  settings.

> **Share only with people you trust.** LaTeX can read files on the computer it runs on, so a guest
> could write a document that includes one of yours. The link is plain HTTP, so use a network you
> trust too.

## 6. Moving from Overleaf or Prism

1. **Overleaf**: open the project, click **Menu** at the top left, and choose **Download → Source**.
   **Prism**: use its export feature to get a ZIP file.
2. On the SeraTex projects page, click **Import ZIP**, or drag the ZIP file onto the page.
3. SeraTex works out which file is the main one. If it is wrong, change it in
   **Project settings → Main file**.

If the project used XeLaTeX or LuaLaTeX, choose that engine in the top bar. The `minted` package needs
**Allow shell-escape** in Project settings. Turn it on only for documents you trust.

## 7. Saving and backing up projects

- All projects are in the `projects` folder inside the SeraTex folder. To back them up, copy that
  folder, or use **Download ZIP** on a project.
- Deleted files are not gone right away. A file deleted from a project moves to `.seratex\trash` in
  that project's folder, and a deleted project moves to `projects\.trash`. Windows Explorer can hide
  folders that start with a dot; turn on **View → Hidden items** to see them.
- To move to another computer, copy the whole SeraTex folder. Your projects come with it.

## 8. If something goes wrong

| What you see | What to do |
| --- | --- |
| Your antivirus blocks or deletes `SETUP.exe` or `SeraTex.exe` | Use `SETUP.bat` and `START.bat`, which do the same. The `.exe` files are not digitally signed, so some antivirus programs are suspicious of them. |
| "Windows protected your PC" (SmartScreen) | This appears for folders downloaded from the internet. Click **More info → Run anyway**, or use the `.bat` version. Folders copied from a USB drive usually do not show it. |
| "Some SeraTex files are missing" | `SETUP` or `START` was opened from inside the ZIP. Extract the whole ZIP first, then open it from the extracted folder. |
| "Windows does not allow writing to this folder" | Move the SeraTex folder somewhere else, such as `Documents`, then run `SETUP` again. |
| "A portable folder needs a short path without spaces" | Only with `-Portable`. Move the folder to a simple path such as `D:\SeraTex`, then try again. |
| Setup fails while downloading TeX Live | Setup has already tried several servers. Check your internet connection, then run `SETUP` again. You can also choose a server yourself (see the example below the table). |
| "No LaTeX engine is installed" | Close SeraTex, run `SETUP`, then open `SeraTex` again. |
| "SeraTex is not set up yet" | The Python it used has been removed, or the folder was copied from a computer that uses its own Python. Run `SETUP` once. |
| "Some projects could not be moved from the old 'proyek' folder" | After an update, another program is using your old projects folder. Your projects are safe and still open normally. Close programs that use the folder, then start SeraTex again. |
| The browser does not open | Read the message in the black window. If port 8765 is in use, SeraTex uses the next one; the address is in that window. If there is an error, the window stays open until you press Enter. |
| The first compile is very slow | This is normal for a project with a bibliography on a new computer. Wait until it finishes; the next one is fast. |
| Your antivirus blocks `perl.exe`, `biber.exe`, or `latexmk.exe` | Allow programs in the `runtime` folder inside the SeraTex folder. They are part of TeX Live. |
| The PDF does not change after compiling | Open the Log panel. After a fatal error, such as a deleted `\end{document}`, no PDF can be made. |
| A guest cannot open the sharing link | Make sure both computers are on the same network. Campus and café WiFi often blocks connections between computers; use a phone hotspot. If the owner's computer is on several networks, try another address under **Shared → The link does not open?**. |
| You refused the Windows Firewall request | Open **Windows Security → Firewall & network protection → Allow an app through firewall**, then tick Python for the network you are using. |
| A project does not appear under **Join** | Some networks block the search. Ask for the link and open it in a browser. |
| Compiling stops after 4 minutes | The document is probably stuck, for example in a TikZ loop that never ends. Check your latest changes. |

To choose a download server yourself, run this from a Command Prompt in the SeraTex folder:

```
SETUP.exe -Mirror https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet
```

The technical log of setup is in `runtime\setup.log`.

## 9. macOS (experimental)

The Mac version **has never been tested on a real Mac**. Use it to try things out, and please report
the error message if it fails.

**Requirements:** macOS 10.14 or newer (Intel or Apple Silicon), about 4 GB of free space, and
internet during setup. Put the SeraTex folder in a simple path without spaces, such as `~/SeraTex`,
and **not** in iCloud Drive.

**Installing and opening:**

1. Double-click `SETUP.command`. Terminal opens and setup runs.
2. When it is done, SeraTex opens in the same Terminal window.
3. From then on, double-click `SeraTex.command` to open SeraTex.

As on Windows, setup uses the Python and LaTeX (such as MacTeX) you already have if they pass its
test. Missing parts are downloaded, because the Windows versions of TeX Live and Python do not run on
a Mac. They go in `runtime/python-mac` and `runtime/texlive-mac`, so one folder can hold both the
Windows and the Mac version (about 7 GB with both installed). To always install the portable copies,
run `./SETUP.command --portable` in Terminal.

**If a `.command` file does not open:**

| Message | What to do |
| --- | --- |
| "cannot be opened because it is from an unidentified developer" or "Apple cannot check it" | Right-click the file → **Open** → **Open**. Or open **System Settings → Privacy & Security** and click **Open Anyway**. |
| "could not be executed because you do not have appropriate access privileges" | The file is no longer marked as a program, usually because the folder was moved in a ZIP made on Windows. Open Terminal in the SeraTex folder and run `chmod +x SETUP.command SeraTex.command`. |

The technical log of the Mac setup is in `runtime/setup-mac.log`.

## 10. Notes for lab assistants

### Preparing a folder to hand out

1. Put the folder in a simple path such as `D:\SeraTex`, then run `SETUP.bat -Portable` once on your
   own computer and let it finish. `-Portable` matters if you already have Python or LaTeX: without it,
   the folder contains neither and does not work on the students' computers.
2. Empty the `projects` folder if it has projects of your own.
3. Copy the whole SeraTex folder (about 3.5 GB) to a USB drive.

Students only copy the folder and open `SeraTex`; they do not need internet. One thing does not come
along: the biber cache, because its name depends on the Windows user name. So the first compile with a
bibliography on a student's computer takes longer, but only once.

### What is in the folder

| Folder or file | Contents |
| --- | --- |
| `SETUP.exe`, `SETUP.bat` | Run `setup\setup.ps1`, which uses the Python and LaTeX already there or installs portable copies |
| `SeraTex.exe`, `START.bat` | Start the local server and open the browser |
| `SETUP.command`, `SeraTex.command`, `setup/setup-mac.sh` | The same for macOS (experimental) |
| `setup\launcher\` | Source code of both `.exe` files, the icon, and `build.ps1` to build them again |
| `app\` | SeraTex itself (a Python server without extra libraries, and an HTML/JS interface) |
| `runtime\python\`, `runtime\texlive\` | Portable Python 3.12 and TeX Live 2026 for Windows |
| `runtime/python-mac/`, `runtime/texlive-mac/` | The same for macOS, if the Mac setup has been run |
| `runtime\python-path.txt` | Which Python on this computer setup chose, if the portable one is not installed |
| `runtime\tmp\` | SeraTex's own temporary folder, used instead of the system TEMP |
| `projects\` | Your projects |

Both `.exe` files are built with the C# compiler that ships with Windows; nothing has to be installed.
If you change the launcher code or the logo, build them again with:

```
powershell -ExecutionPolicy Bypass -File setup\launcher\build.ps1
```

### Security

- The server only listens on `127.0.0.1`, so other computers on the network cannot reach it. While a
  project is shared, a second server for guests is open (port 8790 or the next free one). It closes as
  soon as sharing stops.
- Guests must enter the code, and can only open the shared project. After five wrong codes, nobody can
  join for 30 seconds.
- While a project is shared, shell-escape, `latexmkrc` files, and LuaLaTeX are off, because a document
  could use each of them to run programs. `.exe`, `.com`, `.bat`, `.cmd`, and `.dll` files are always
  refused in projects.
- LaTeX can still read other files on the owner's computer. SeraTex cannot prevent this, so sharing is
  only for people you trust.
- Requests that change data must carry a special header, and the host name is checked, so other
  websites open in the same browser cannot make SeraTex delete or change files.
- Shell-escape is off by default and can only be turned on for one project at a time.
- TeX Live is downloaded from CTAN mirrors. On Windows, the Unpad mirror is used over HTTP, because
  its HTTPS does not work properly there. The TeX Live installer still checks the SHA-512 checksum of
  every package, but the GPG signature of the package database is not verified. To download everything
  over HTTPS, run setup with `-Mirror` and an HTTPS address, as in the example in section 8. The Mac
  setup only uses HTTPS mirrors.
- The `.exe` files are not digitally signed. Signing needs a paid certificate; without one, some
  antivirus programs are suspicious of small new `.exe` files.

### Known limits

- The Windows version has been tested; the macOS version has not.
- Equations copied from the PDF preview lose their layout. Copy them from the LaTeX source.
- Writing together only works within one local network, not over the internet.
