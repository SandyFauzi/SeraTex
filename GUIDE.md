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
- Internet is only needed to install SeraTex. If an assistant gave you the SeraTex folder on a USB
  drive, you do not need internet at all.

## 2. Installing SeraTex

### Option A: a folder from your assistant

1. Copy the **whole** SeraTex folder from the USB drive to, for example, `D:\SeraTex`.
2. Done. Continue with section 3.

### Option B: install it yourself

1. Download
   [`SeraTex-Setup.exe`](https://github.com/SandyFauzi/SeraTex/releases/latest/download/SeraTex-Setup.exe).
2. Open it and click **Install**.
3. Wait. If your computer has no LaTeX yet, about 1.3 GB is downloaded, so the time depends on your
   internet speed; on an ordinary connection it can take tens of minutes. If you already have Python
   and LaTeX, it takes about a minute.
4. SeraTex opens in your browser by itself.

If it is interrupted, for example because the internet connection was lost, open SeraTex again. Setup
then retries whatever did not finish.

### Where SeraTex goes

The installer suggests a `SeraTex` folder in your user folder. Click **Change...** to put it somewhere
else, for example on another drive. Any folder works as long as Windows lets you write there.

The TeX Live installer only works in a short path without spaces. Setup takes care of this:

| SeraTex folder | Where TeX Live goes, if it has to be installed |
| --- | --- |
| A simple path, such as `D:\SeraTex` | Inside the SeraTex folder |
| A path with spaces or special characters, a long path, or OneDrive | `C:\ProgramData\SeraTex` |

Only a folder in a simple path can be copied to another computer and used there without internet
(see section 10).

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

### What setup writes

Setup writes inside the SeraTex folder, with three exceptions: the shortcut on your desktop, TeX Live
in `C:\ProgramData\SeraTex` if the path of the SeraTex folder does not suit it, and missing packages
that are added to the LaTeX you already have. The Windows registry and PATH are not changed, and
administrator rights are not needed.

To remove SeraTex, delete its folder, the desktop shortcut, and `C:\ProgramData\SeraTex` if it exists.

### Updating to a new version

1. Click **Shut down** on the projects page.
2. Download the new `SeraTex-Setup.exe`, open it, and click **Update**. If it shows another folder than
   the one you use, click **Change...** first.

Your projects stay as they are. The installer removes launchers of older versions, such as `SETUP.exe`
and `START.bat`. Up to version 1.1.0 the projects folder was called `proyek`; SeraTex renames it to
`projects` the first time you open the new version.

## 3. Opening and closing SeraTex

**To open it:** double-click **SeraTex** on your desktop, or `SeraTex.bat` in the SeraTex folder. A
black window appears, then your browser opens at `http://127.0.0.1:8765/`.

> Keep that black window open while you use SeraTex. It is the engine; the browser only shows the
> result.

If the browser does not open by itself, open one and type the address shown in the black window.

**To close it:** click **Shut down** at the top right of the projects page, or press `Ctrl + C` in the
black window. The window closes by itself. Your work is already saved.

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
| Your antivirus blocks `SeraTex-Setup.exe` | Download **Source code (zip)** from the [Releases page](https://github.com/SandyFauzi/SeraTex/releases/latest), extract it, and open `SeraTex.bat`. The `.exe` is not digitally signed, so some antivirus programs are suspicious of it. |
| "Windows protected your PC" (SmartScreen) | This appears for new programs from the internet. Click **More info → Run anyway**. |
| "Some SeraTex files are missing" | `SeraTex.bat` was opened from inside a ZIP, or moved out of its folder. Extract the whole ZIP first, or install SeraTex again. |
| "Windows does not allow writing to this folder" | Click **Change...** in the installer and choose another folder, such as `Documents`. |
| "This folder already has other files in it" | Choose an empty folder, or a new one, so that SeraTex does not mix with your own files. |
| "SeraTex is open" during an update | Click **Shut down** on the projects page, then click **Update** again. |
| "A portable folder needs a short path without spaces" | Only with `-Portable`. Move the folder to a simple path such as `D:\SeraTex`, then try again. |
| Setup fails while downloading TeX Live | Setup has already tried several servers. Check your internet connection, then open SeraTex again. You can also choose a server yourself (see the example below the table). |
| "No LaTeX engine is installed" | Close SeraTex and open it again. Setup then installs what is missing. |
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
SeraTex.bat --setup -Mirror https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet
```

The technical log of setup is in `runtime\setup.log`.

## 9. macOS (experimental)

The Mac version **has never been tested on a real Mac**. Use it to try things out, and please report
the error message if it fails.

**Requirements:** macOS 10.14 or newer (Intel or Apple Silicon), about 4 GB of free space, and
internet during setup. Put the SeraTex folder in a simple path without spaces, such as `~/SeraTex`,
and **not** in iCloud Drive.

**Installing and opening:**

1. Download **Source code (zip)** from the
   [Releases page](https://github.com/SandyFauzi/SeraTex/releases/latest) and extract it.
2. Open the `mac` folder and double-click `SeraTex.command`. Terminal opens and, the first time, setup
   runs.
3. When it is done, SeraTex opens in the same Terminal window. Use `SeraTex.command` from then on too.

As on Windows, setup uses the Python and LaTeX (such as MacTeX) you already have if they pass its
test. Missing parts are downloaded, because the Windows versions of TeX Live and Python do not run on
a Mac. They go in `runtime/python-mac` and `runtime/texlive-mac`, so one folder can hold both the
Windows and the Mac version (about 7 GB with both installed). To always install the portable copies,
run `./SeraTex.command --setup --portable` in Terminal, in the `mac` folder.

**If a `.command` file does not open:**

| Message | What to do |
| --- | --- |
| "cannot be opened because it is from an unidentified developer" or "Apple cannot check it" | Right-click the file → **Open** → **Open**. Or open **System Settings → Privacy & Security** and click **Open Anyway**. |
| "could not be executed because you do not have appropriate access privileges" | The file is no longer marked as a program, usually because the folder was moved in a ZIP made on Windows. Open Terminal in the `mac` folder and run `chmod +x SeraTex.command`. |

The technical log of the Mac setup is in `runtime/setup-mac.log`.

## 10. Notes for lab assistants

### Preparing a folder to hand out

1. Install SeraTex in a simple path such as `D:\SeraTex`, then close it.
2. Open a Command Prompt in that folder and run `SeraTex.bat --setup -Portable`. `-Portable` matters if
   you already have Python or LaTeX: without it, the folder contains neither and does not work on the
   students' computers.
3. Empty the `projects` folder if it has projects of your own.
4. Copy the whole SeraTex folder (about 3.5 GB) to a USB drive.

Students only copy the folder and open `SeraTex.bat`; they do not need internet. One thing does not come
along: the biber cache, because its name depends on the Windows user name. So the first compile with a
bibliography on a student's computer takes longer, but only once.

To install SeraTex on many computers without clicking, run
`SeraTex-Setup.exe --folder D:\SeraTex` on each of them.

### What is in the folder

| Folder or file | Contents |
| --- | --- |
| `SeraTex.bat` | Opens SeraTex. Runs setup first if that has not finished yet |
| `projects\` | Your projects |
| `app\` | SeraTex itself (a Python server without extra libraries, and an HTML/JS interface), this guide, and the licenses |
| `runtime\python\`, `runtime\texlive\` | Portable Python 3.12 and TeX Live 2026, if setup installed them |
| `runtime\python-path.txt` | Which Python on this computer setup chose, if the portable one is not installed |
| `runtime\setup-done.txt` | Shows that setup has finished. Delete it to run setup again the next time you open SeraTex |
| `runtime\tmp\` | SeraTex's own temporary folder, used instead of the system TEMP |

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
- `SeraTex-Setup.exe` is not digitally signed. Signing needs a paid certificate; without one, some
  antivirus programs are suspicious of small new `.exe` files.

### Known limits

- The Windows version has been tested; the macOS version has not.
- Equations copied from the PDF preview lose their layout. Copy them from the LaTeX source.
- Writing together only works within one local network, not over the internet.
