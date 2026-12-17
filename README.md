# SeraTex

A local LaTeX editor for Windows, by **SandyFauzi**. Write on the left, see the PDF on the right, the way Overleaf works, but on your own computer: no account, no upload, no internet after setup. It opens in your browser like Jupyter Notebook.

[Download for Windows](https://github.com/SandyFauzi/SeraTex/releases/latest) · [Guide](GUIDE.md) · [Report an issue](https://github.com/SandyFauzi/SeraTex/issues)

![SeraTex editor with source and PDF side by side](docs/overview.png)

## Install

**Windows 10 or 11, 64-bit.**

1. Open [Releases](https://github.com/SandyFauzi/SeraTex/releases/latest) and download the latest `windows-x64.zip` file.
2. Extract all of it to any folder.
3. Double-click **`SETUP.exe`** and wait. SeraTex opens in your browser when it is done.
4. From then on, double-click **`SeraTex.exe`** to start.

If your antivirus blocks the `.exe` files, use `SETUP.bat` and `START.bat` instead. They do the same.

Setup asks no questions. It skips what you already have and installs only what is missing:

| Found on your computer | What setup does |
| --- | --- |
| Python 3.8 or newer | Uses it |
| A complete MiKTeX or TeX Live | Uses it |
| MiKTeX or TeX Live with missing packages | Adds those packages, then uses it |
| Missing, too old, or still failing a test document | Installs a portable copy |

With both present, setup takes seconds. Without LaTeX, it downloads about 1.3 GB and needs 4 GB of free space. If one download server fails, setup tries the next.

Portable copies go in `runtime\` inside the SeraTex folder. The TeX Live installer cannot handle paths with spaces, so for those (and for long or OneDrive paths) TeX Live goes in `C:\ProgramData\SeraTex` instead. Setup does not change the registry or the system PATH and does not need administrator rights. To uninstall, delete the SeraTex folder, and `C:\ProgramData\SeraTex` if it exists.

To update, click **Shut down**, then copy the contents of the new ZIP over your SeraTex folder. Your projects stay, and you do not need to run setup again.

The programs are unsigned, so Windows may show a SmartScreen prompt: choose **More info → Run anyway**.

### A folder for computers without internet

```bat
SETUP.bat -Portable
```

Put the folder in a short path without spaces, such as `D:\SeraTex`, first. This installs the portable Python and TeX Live even if you already have your own. The whole folder (about 3.5 GB) then runs from a copy on another Windows computer, with no setup. Remove your own documents from `projects\` before sharing it.

## Use

- Create a project from a template, or import a ZIP exported from Overleaf or Prism.
- The PDF updates about two seconds after you stop typing. **Ctrl+S** compiles right away.
- Type `\` for command suggestions. Inside `\ref{` and `\cite{`, your own labels and citation keys are suggested.
- Double-click the PDF to jump to its source line. **Ctrl+Alt+Right** goes the other way.
- Select text in the PDF preview and copy it with **Ctrl+C**.
- Switch between pdfLaTeX, XeLaTeX, and LuaLaTeX in the top bar.
- Click **Shut down** on the projects page when you are finished.

Errors are listed with their file, line, and a suggested fix. Click one to go to that line.

![Error list with suggested fixes](docs/errors.png)

## Edit together

Several people can edit one project at the same time over a local network: the same WiFi, a phone hotspot, a cable, or Bluetooth tethering. It works without internet, and guests need only a browser.

1. Open the project, click **Share**, and send the link to the others.
2. They open it, enter a name, and start typing. If they have SeraTex too, they can click **Join** on their projects page to find your project, then enter the code you give them.
3. Click **Share** again and choose **Stop sharing** when you are finished.

![Two people editing the same document](docs/sharing.png)

Everyone sees the others' cursors and the same PDF, and **Ctrl+Z** undoes only your own typing. The files stay on your computer, which also does the compiling, so keep SeraTex open while you share.

Windows Firewall asks about Python the first time. Allow it for the network you are using; Windows may file WiFi under public networks. Some campus and café networks block connections between computers; use a phone hotspot there.

**Share only with people you trust.** LaTeX can read files on the computer it runs on, so a guest could write a document that includes one of yours. The link is plain HTTP, so use a network you trust too. Guests cannot open your other projects. Shell-escape, `latexmkrc` files, and LuaLaTeX are off in shared projects, because each could let a document run programs on your computer. Shell-escape and `latexmkrc` stay off afterwards until you turn shell-escape back on.

## Your files

Each project is a normal folder in `projects\`. Back it up by copying the folder, or use **Download ZIP**. Deleted projects move to `projects\.trash`, and deleted files to `.seratex\trash` inside their project, so they can be restored by hand.

SeraTex has no telemetry, cloud account, or automatic updates. Other computers on your network cannot reach SeraTex unless you share a project, and then only that project, with the code. Requests that change files need a header that other websites cannot send. Shell-escape is off unless you turn it on for a project.

## Limits

- The macOS scripts (`SETUP.command`, `SeraTex.command`) are experimental and have not been tested on a Mac.
- MiKTeX downloads missing packages the first time a document needs them, so the first compile may need internet.
- Text copied from the PDF follows its visual layout, so displayed equations come out as loose symbols. Copy those from the source.
- Sharing works within one local network, not over the internet.

## Run from source

The app uses only the Python standard library, so there is nothing to install with pip:

```powershell
python app\server.py
# Options: --port 9000  --no-browser
```

`SETUP.exe` and `SeraTex.exe` are optional launchers that do the same as the `.bat` files. They are included in the release ZIP but not stored in this repository. Build them with the C# compiler that ships with Windows:

```powershell
powershell -ExecutionPolicy Bypass -File setup\launcher\build.ps1
```

To build the launchers and pack a ZIP into `.release\`:

```powershell
powershell -ExecutionPolicy Bypass -File release.ps1
```

| Path | Contents |
| --- | --- |
| `app/server.py`, `app/seratex/` | Local server, projects, compiling, log parsing, SyncTeX, sharing |
| `app/static/` | Browser interface |
| `app/templates/` | Document templates |
| `setup/` | Setup scripts and launcher source |

## License and credits

Copyright © 2026 **SandyFauzi**. SeraTex is **GPL-3.0-only**; see [LICENSE](LICENSE), [NOTICE](NOTICE), and [third-party notices](THIRD_PARTY_NOTICES.md). It includes [CodeMirror 5](https://codemirror.net/5/) and [PDF.js](https://mozilla.github.io/pdf.js/). Python and TeX Live are downloaded by setup and are not part of this repository.

SeraTex is not affiliated with Overleaf, Prism, or the TeX Users Group.
