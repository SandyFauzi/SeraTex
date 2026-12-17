# SeraTex

A local LaTeX editor for Windows, by **SandyFauzi**. Write on the left, see the PDF on the right, the way Overleaf works, but on your own computer: no account, no upload, no internet after setup. It opens in your browser like Jupyter Notebook.

[Download for Windows](https://github.com/SandyFauzi/SeraTex/releases/latest/download/SeraTex-Setup.exe) · [Guide](GUIDE.md) · [Report an issue](https://github.com/SandyFauzi/SeraTex/issues)

![SeraTex editor with source and PDF side by side](docs/overview.png)

## Install

**Windows 10 or 11, 64-bit.**

1. Download [**SeraTex-Setup.exe**](https://github.com/SandyFauzi/SeraTex/releases/latest/download/SeraTex-Setup.exe).
2. Open it and click **Install**. Python and LaTeX are set up for you.
3. SeraTex opens in your browser when it is done.

From then on, open **SeraTex** from your desktop, or `SeraTex.bat` in its folder.

The installer is unsigned, so Windows may show a SmartScreen prompt: choose **More info → Run anyway**. If your antivirus blocks it, download **Source code (zip)** from [Releases](https://github.com/SandyFauzi/SeraTex/releases/latest) instead, extract it, and open `SeraTex.bat`.

### What gets installed

Setup skips what you already have and installs only what is missing:

| Found on your computer | What setup does |
| --- | --- |
| Python 3.8 or newer | Uses it |
| A complete MiKTeX or TeX Live | Uses it |
| MiKTeX or TeX Live with missing packages | Adds those packages, then uses it |
| Missing, too old, or still failing a test document | Installs a portable copy |

With both present, setup takes about a minute. Without LaTeX, it downloads about 1.3 GB and needs 4 GB of free space. If one download server fails, setup tries the next. If it is interrupted, open SeraTex again and setup retries.

Everything goes in the SeraTex folder, with one exception: the TeX Live installer cannot handle paths with spaces, so for those (and for long or OneDrive paths) TeX Live goes in `C:\ProgramData\SeraTex`. Setup does not change the registry or the system PATH and does not need administrator rights.

**To update**, click **Shut down**, then open the new `SeraTex-Setup.exe`. Your projects stay. **To uninstall**, delete the SeraTex folder, the desktop shortcut, and `C:\ProgramData\SeraTex` if it exists.

### A folder for computers without internet

Install SeraTex in a short path without spaces, such as `D:\SeraTex`. Then run this in that folder:

```bat
SeraTex.bat --setup -Portable
```

This installs the portable Python and TeX Live even if you already have your own. The whole folder (about 3.5 GB) then runs from a copy on another Windows computer, with no setup. Remove your own documents from `projects\` before sharing it.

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

- The macOS version (`mac/SeraTex.command`) is experimental and has not been tested on a Mac.
- MiKTeX downloads missing packages the first time a document needs them, so the first compile may need internet.
- Text copied from the PDF follows its visual layout, so displayed equations come out as loose symbols. Copy those from the source.
- Sharing works within one local network, not over the internet.

## Run from source

Open `SeraTex.bat`. It runs setup the first time, then starts SeraTex. The app uses only the Python standard library, so there is nothing to install with pip. To start the server yourself:

```powershell
python app\server.py
# Options: --port 9000  --no-browser
```

To build `SeraTex-Setup.exe` into `.release\` with the C# compiler that ships with Windows:

```powershell
powershell -ExecutionPolicy Bypass -File installer\build.ps1
```

| Path | Contents |
| --- | --- |
| `SeraTex.bat` | Opens SeraTex |
| `app/server.py`, `app/seratex/` | Local server, projects, compiling, log parsing, SyncTeX, sharing |
| `app/static/` | Browser interface |
| `app/templates/` | Document templates |
| `app/setup.ps1` | Prepares Python and LaTeX |
| `installer/` | Source of `SeraTex-Setup.exe` |
| `mac/` | Experimental macOS scripts |

## License and credits

Copyright © 2026 **SandyFauzi**. SeraTex is **GPL-3.0-only**; see [LICENSE](LICENSE), [NOTICE](NOTICE), and [third-party notices](THIRD_PARTY_NOTICES.md). It includes [CodeMirror 5](https://codemirror.net/5/) and [PDF.js](https://mozilla.github.io/pdf.js/). Python and TeX Live are downloaded by setup and are not part of this repository.

SeraTex is not affiliated with Overleaf, Prism, or the TeX Users Group.
