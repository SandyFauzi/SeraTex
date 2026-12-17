// SeraTex-Setup.exe: the single file people download to install SeraTex.
//
// It contains all SeraTex files (payload.zip). Clicking Install unpacks them,
// adds a desktop shortcut, and opens SeraTex.bat, which prepares Python and
// LaTeX and then opens SeraTex in the browser. Installing over an existing
// SeraTex folder updates it; projects\ and runtime\ stay as they are.
//
// Built with installer\build.ps1. Options, for installing many computers:
//     --folder PATH    install there without showing the window
//     --no-start       do not add a shortcut or open SeraTex afterwards

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Web.Script.Serialization;
using System.Windows.Forms;


internal static class Program
{
    [STAThread]
    private static int Main(string[] arguments)
    {
        string folder = null;
        bool start = true;

        for (int index = 0; index < arguments.Length; index++)
        {
            if (arguments[index] == "--folder" && index + 1 < arguments.Length)
            {
                index++;
                folder = arguments[index];
            }
            else if (arguments[index] == "--no-start")
            {
                start = false;
            }
        }

        if (folder != null)
        {
            return InstallWithoutWindow(folder, start);
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupWindow());
        return 0;
    }

    private static int InstallWithoutWindow(string folder, bool start)
    {
        try
        {
            SeraTexFolder target = new SeraTexFolder(folder);
            target.Install();

            if (start)
            {
                target.AddDesktopShortcut();
                target.Open();
            }

            return 0;
        }
        catch (SetupException error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}


// A problem that is explained to the user in plain words.
internal sealed class SetupException : Exception
{
    public SetupException(string message) : base(message)
    {
    }
}


internal sealed class SeraTexFolder
{
    private const string LauncherName = "SeraTex.bat";

    // The ports SeraTex can use: DEFAULT_PORT and PORT_ATTEMPTS in config.py.
    private const int FirstPort = 8765;
    private const int LastPort = 8784;

    // SeraTex files from version 1.2.0 and older that are not used anymore.
    private static readonly string[] OldFiles =
    {
        "SeraTex.exe",
        "SETUP.exe",
        "SETUP.bat",
        "START.bat",
        "MULAI.bat",
        "SeraTex.command",
        "SETUP.command",
        "release.ps1",
        ".gitattributes",
        ".gitignore",
        "README.md",
        "GUIDE.md",
        "PANDUAN.md",
        "LICENSE",
        "NOTICE",
        "THIRD_PARTY_NOTICES.md",
        @"docs\errors.png",
        @"docs\overview.png",
        @"docs\sharing.png",
        @"setup\setup.ps1",
        @"setup\setup-mac.sh"
    };

    private static readonly string[] OldFolders =
    {
        @"setup\launcher",
        @"setup\peluncur",
        @"app\templates\artikel",
        @"app\templates\kosong"
    };

    private static readonly string[] OldFoldersIfEmpty =
    {
        "docs",
        "setup"
    };

    public SeraTexFolder(string path)
    {
        try
        {
            FullPath = Path.GetFullPath(path);
        }
        catch (Exception)
        {
            throw new SetupException("This is not a valid folder: " + path);
        }
    }

    public string FullPath { get; private set; }

    public bool IsInstalled
    {
        get { return Directory.Exists(InFolder(@"app\seratex")); }
    }

    // The folder to suggest: an existing SeraTex, or else one in the user's
    // own folder, where Windows always allows writing.
    public static SeraTexFolder Suggest()
    {
        string programDir = AppDomain.CurrentDomain.BaseDirectory;
        string userDir = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

        List<string> candidates = new List<string>();
        candidates.Add(programDir);
        candidates.Add(Path.Combine(programDir, "SeraTex"));
        candidates.Add(DesktopShortcut.ReadTargetFolder());

        foreach (string candidate in candidates)
        {
            if (string.IsNullOrEmpty(candidate))
            {
                continue;
            }

            SeraTexFolder folder = new SeraTexFolder(candidate);

            if (folder.IsInstalled && !folder.IsSourceCode())
            {
                return folder;
            }
        }

        return new SeraTexFolder(Path.Combine(userDir, "SeraTex"));
    }

    // Choosing D:\Programs means D:\Programs\SeraTex, so that SeraTex always
    // has a folder of its own.
    public static SeraTexFolder FromChoice(string chosenPath)
    {
        SeraTexFolder chosen = new SeraTexFolder(chosenPath);
        string name = Path.GetFileName(chosen.FullPath.TrimEnd('\\'));

        if (chosen.IsInstalled || string.Equals(name, "SeraTex", StringComparison.OrdinalIgnoreCase))
        {
            return chosen;
        }

        return new SeraTexFolder(Path.Combine(chosen.FullPath, "SeraTex"));
    }

    public void Install()
    {
        CheckFolder();

        try
        {
            Unpack();
            RemoveOldFiles();
        }
        catch (UnauthorizedAccessException error)
        {
            throw new SetupException(
                "Windows does not allow writing to this folder. Choose another folder.\n\n" + error.Message);
        }
        catch (IOException error)
        {
            throw new SetupException(
                "Some files could not be written. Close SeraTex if it is open, then try again.\n\n" + error.Message);
        }
    }

    public void AddDesktopShortcut()
    {
        DesktopShortcut.Create(InFolder(LauncherName), InFolder(@"app\seratex.ico"));
    }

    public void Open()
    {
        ProcessStartInfo startInfo = new ProcessStartInfo(InFolder(LauncherName), "--setup");
        startInfo.WorkingDirectory = FullPath;
        startInfo.UseShellExecute = true;
        Process.Start(startInfo);
    }

    private string InFolder(string relativePath)
    {
        return Path.Combine(FullPath, relativePath);
    }

    private bool IsSourceCode()
    {
        return Directory.Exists(InFolder(".git")) || File.Exists(InFolder(".git"));
    }

    private void CheckFolder()
    {
        if (IsSourceCode())
        {
            throw new SetupException(
                "This folder is a Git copy of the SeraTex source code. Choose another folder, or update it with Git.");
        }

        if (!IsInstalled && Directory.Exists(FullPath) && Directory.GetFileSystemEntries(FullPath).Length > 0)
        {
            throw new SetupException("This folder already has other files in it. Choose another folder.");
        }

        if (IsInstalled && IsRunning())
        {
            throw new SetupException(
                "SeraTex is open. Click Shut down on its projects page, then try again.");
        }
    }

    // Asks every SeraTex that is open on this computer where its projects are.
    private bool IsRunning()
    {
        foreach (IPEndPoint listener in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
        {
            if (listener.Port < FirstPort || listener.Port > LastPort)
            {
                continue;
            }

            string projectsDir = ReadProjectsDir(listener.Port);

            if (projectsDir != null && IsInside(projectsDir))
            {
                return true;
            }
        }

        return false;
    }

    private static string ReadProjectsDir(int port)
    {
        try
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/info");
            request.Proxy = null;
            request.Timeout = 3000;

            using (WebResponse response = request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream()))
            {
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                Dictionary<string, object> info =
                    serializer.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());

                object projectsDir;
                info.TryGetValue("projects_dir", out projectsDir);
                return projectsDir as string;
            }
        }
        catch (Exception)
        {
            // Another program uses this port.
            return null;
        }
    }

    private bool IsInside(string path)
    {
        string folder = FullPath.TrimEnd('\\') + "\\";
        return path.StartsWith(folder, StringComparison.OrdinalIgnoreCase);
    }

    private void Unpack()
    {
        Assembly assembly = Assembly.GetExecutingAssembly();

        using (Stream payload = assembly.GetManifestResourceStream("payload.zip"))
        using (ZipArchive archive = new ZipArchive(payload, ZipArchiveMode.Read))
        {
            foreach (ZipArchiveEntry entry in archive.Entries)
            {
                string destination = InFolder(entry.FullName.Replace('/', '\\'));
                Directory.CreateDirectory(Path.GetDirectoryName(destination));

                using (Stream source = entry.Open())
                using (FileStream target = new FileStream(destination, FileMode.Create))
                {
                    source.CopyTo(target);
                }
            }
        }
    }

    private void RemoveOldFiles()
    {
        foreach (string name in OldFiles)
        {
            if (File.Exists(InFolder(name)))
            {
                File.Delete(InFolder(name));
            }
        }

        foreach (string name in OldFolders)
        {
            if (Directory.Exists(InFolder(name)))
            {
                Directory.Delete(InFolder(name), true);
            }
        }

        // These may hold files the user added, so they only go if empty.
        foreach (string name in OldFoldersIfEmpty)
        {
            string folder = InFolder(name);

            if (Directory.Exists(folder) && Directory.GetFileSystemEntries(folder).Length == 0)
            {
                Directory.Delete(folder);
            }
        }
    }
}


internal static class DesktopShortcut
{
    private static string ShortcutPath
    {
        get
        {
            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            return Path.Combine(desktop, "SeraTex.lnk");
        }
    }

    // SeraTex works without the shortcut, so a failure here is not a problem.
    public static void Create(string target, string icon)
    {
        try
        {
            dynamic shortcut = OpenShortcut();
            shortcut.TargetPath = target;
            shortcut.WorkingDirectory = Path.GetDirectoryName(target);
            shortcut.IconLocation = icon;
            shortcut.Description = "SeraTex - local LaTeX editor";
            shortcut.Save();
        }
        catch (Exception)
        {
        }
    }

    public static string ReadTargetFolder()
    {
        if (!File.Exists(ShortcutPath))
        {
            return null;
        }

        try
        {
            string target = OpenShortcut().TargetPath;
            return Path.GetDirectoryName(target);
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static dynamic OpenShortcut()
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return shell.CreateShortcut(ShortcutPath);
    }
}


internal sealed class SetupWindow : Form
{
    private readonly Label heading = new Label();
    private readonly Label explanation = new Label();
    private readonly TextBox folderBox = new TextBox();
    private readonly Button changeButton = new Button();
    private readonly Button installButton = new Button();

    private SeraTexFolder target;

    public SetupWindow()
    {
        Assembly assembly = Assembly.GetExecutingAssembly();
        Icon icon = new Icon(assembly.GetManifestResourceStream("seratex.ico"), 48, 48);

        Text = "SeraTex Setup";
        Icon = icon;
        Font = SystemFonts.MessageBoxFont;
        BackColor = SystemColors.Window;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Font;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(20);

        PictureBox logo = new PictureBox();
        logo.Image = icon.ToBitmap();
        logo.SizeMode = PictureBoxSizeMode.AutoSize;
        logo.Margin = new Padding(0, 0, 16, 0);

        heading.AutoSize = true;
        heading.Font = new Font(Font.FontFamily, Font.Size * 1.6f);
        heading.Margin = new Padding(0, 0, 0, 6);

        explanation.AutoSize = true;
        explanation.MaximumSize = new Size(430, 0);
        explanation.Margin = new Padding(0, 0, 0, 16);

        folderBox.ReadOnly = true;
        folderBox.TabStop = false;
        folderBox.Width = 330;
        folderBox.Anchor = AnchorStyles.Left | AnchorStyles.Right;
        folderBox.AccessibleName = "SeraTex folder";
        folderBox.Margin = new Padding(0, 0, 8, 0);

        changeButton.Text = "Change...";
        changeButton.AutoSize = true;
        changeButton.Margin = new Padding(0);
        changeButton.Click += OnChangeClick;

        installButton.AutoSize = true;
        installButton.Padding = new Padding(16, 4, 16, 4);
        installButton.Anchor = AnchorStyles.Right;
        installButton.Margin = new Padding(0, 22, 0, 0);
        installButton.TabIndex = 0;
        installButton.Click += OnInstallClick;

        TableLayoutPanel folderRow = new TableLayoutPanel();
        folderRow.AutoSize = true;
        folderRow.ColumnCount = 2;
        folderRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        folderRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        folderRow.Dock = DockStyle.Fill;
        folderRow.Margin = new Padding(0);
        folderRow.Controls.Add(folderBox, 0, 0);
        folderRow.Controls.Add(changeButton, 1, 0);

        TableLayoutPanel layout = new TableLayoutPanel();
        layout.AutoSize = true;
        layout.ColumnCount = 2;
        layout.Location = new Point(Padding.Left, Padding.Top);
        layout.Controls.Add(logo, 0, 0);
        layout.Controls.Add(heading, 1, 0);
        layout.Controls.Add(explanation, 1, 1);
        layout.Controls.Add(folderRow, 1, 2);
        layout.Controls.Add(installButton, 1, 3);
        layout.SetRowSpan(logo, 4);

        Controls.Add(layout);
        AcceptButton = installButton;
        ShowTarget(SeraTexFolder.Suggest());
    }

    private void ShowTarget(SeraTexFolder folder)
    {
        target = folder;
        folderBox.Text = folder.FullPath;

        Version version = Assembly.GetExecutingAssembly().GetName().Version;
        string name = "SeraTex " + version.ToString(3);

        if (folder.IsInstalled)
        {
            heading.Text = "Update to " + name;
            explanation.Text = "Your projects stay as they are.";
            installButton.Text = "Update";
        }
        else
        {
            heading.Text = "Install " + name;
            explanation.Text =
                "Everything needed to write LaTeX is set up for you. If this computer has no LaTeX yet, "
                + "about 1.3 GB is downloaded, so stay online until SeraTex opens.";
            installButton.Text = "Install";
        }
    }

    private void OnChangeClick(object sender, EventArgs eventArgs)
    {
        using (FolderBrowserDialog dialog = new FolderBrowserDialog())
        {
            dialog.Description = "Where should the SeraTex folder go?";

            if (dialog.ShowDialog(this) == DialogResult.OK)
            {
                ShowTarget(SeraTexFolder.FromChoice(dialog.SelectedPath));
            }
        }
    }

    private void OnInstallClick(object sender, EventArgs eventArgs)
    {
        UseWaitCursor = true;
        installButton.Enabled = false;

        try
        {
            target.Install();
            target.AddDesktopShortcut();
            target.Open();
            Close();
        }
        catch (SetupException error)
        {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            UseWaitCursor = false;
            installButton.Enabled = true;
        }
    }
}
