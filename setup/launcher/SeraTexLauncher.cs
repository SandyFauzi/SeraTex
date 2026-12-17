// SeraTex.exe: starts the SeraTex server and opens the browser, like START.bat.
// Built with setup\launcher\build.ps1.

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

        // The Python server receives Ctrl+C too and then stops cleanly. The
        // launcher keeps running, so it can still hold the window open if the
        // server ends with an error.
        Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs eventArgs)
        {
            eventArgs.Cancel = true;
        };

        Process process = Process.Start(startInfo);
        process.WaitForExit();

        // After a normal stop (the Shut down button or Ctrl+C), the window closes
        // right away. After an error it stays open, so the message can be read.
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

        // Last: the Python in PATH. The Microsoft Store aliases in the
        // WindowsApps folder are skipped, because they may not be Python.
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
                // Invalid entries in PATH are skipped.
            }
        }

        return null;
    }

    private static string ReadSavedPython(string rootDir)
    {
        // Written by setup when it uses the Python already on this computer. The
        // path may no longer be right after the folder is copied elsewhere.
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
