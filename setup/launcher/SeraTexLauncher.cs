// SeraTex.exe: menjalankan server SeraTex lalu membuka browser, padanan START.bat.
// Dibuat ulang dengan setup\launcher\build.ps1.

using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;

[assembly: AssemblyTitle("SeraTex")]
[assembly: AssemblyProduct("SeraTex")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class SeraTexLauncher
{
    private static int Main(string[] args)
    {
        Console.Title = "SeraTex";

        string rootDir = AppDomain.CurrentDomain.BaseDirectory;
        string serverScript = Path.Combine(rootDir, "app", "server.py");
        string pythonExe = FindPython(rootDir);

        if (pythonExe == null)
        {
            Console.WriteLine("SeraTex is not set up yet.");
            Console.WriteLine("Run SETUP first.");
            WaitForEnter();
            return 1;
        }

        string arguments = "-B " + Quote(serverScript);

        foreach (string argument in args)
        {
            arguments += " " + Quote(argument);
        }

        ProcessStartInfo startInfo = new ProcessStartInfo(pythonExe, arguments);
        startInfo.UseShellExecute = false;
        startInfo.WorkingDirectory = rootDir;

        // Ctrl+C juga diterima server Python, yang lalu berhenti dengan rapi.
        // Peluncur tidak ikut berhenti agar masih bisa menahan jendela bila
        // server keluar karena galat.
        Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs eventArgs)
        {
            eventArgs.Cancel = true;
        };

        Process process = Process.Start(startInfo);
        process.WaitForExit();

        // Berhenti normal (tombol Matikan atau Ctrl+C): jendela langsung tertutup.
        // Berhenti karena galat: jendela ditahan agar pesannya sempat dibaca.
        if (process.ExitCode != 0)
        {
            WaitForEnter();
        }

        return process.ExitCode;
    }

    private static string FindPython(string rootDir)
    {
        string portable = Path.Combine(rootDir, "runtime", "python", "python.exe");

        if (File.Exists(portable))
        {
            return portable;
        }

        string chosenBySetup = ReadSavedPython(rootDir);

        if (chosenBySetup != null)
        {
            return chosenBySetup;
        }

        // Terakhir: Python yang ada di PATH. Alias Microsoft Store di
        // folder WindowsApps dilewati karena bisa jadi bukan Python.
        string pathVariable = Environment.GetEnvironmentVariable("PATH") ?? "";

        foreach (string folder in pathVariable.Split(Path.PathSeparator))
        {
            if (folder.Trim() == "" || folder.IndexOf("WindowsApps", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                continue;
            }

            try
            {
                string candidate = Path.Combine(folder.Trim(), "python.exe");

                if (File.Exists(candidate))
                {
                    return candidate;
                }
            }
            catch (ArgumentException)
            {
                // Isi PATH yang tidak valid dilewati.
            }
        }

        return null;
    }

    private static string ReadSavedPython(string rootDir)
    {
        // Ditulis setup bila memakai Python yang sudah ada di laptop. Bila
        // folder disalin ke laptop lain, lokasinya bisa tidak berlaku lagi.
        string savedPathFile = Path.Combine(rootDir, "runtime", "python-path.txt");

        if (!File.Exists(savedPathFile))
        {
            return null;
        }

        string savedPath = File.ReadAllText(savedPathFile, Encoding.UTF8).Trim();

        if (File.Exists(savedPath))
        {
            return savedPath;
        }

        return null;
    }

    private static string Quote(string value)
    {
        return "\"" + value + "\"";
    }

    private static void WaitForEnter()
    {
        Console.WriteLine();
        Console.Write("Press Enter to close this window.");
        Console.ReadLine();
    }
}
