// SETUP.exe: menjalankan setup\setup.ps1, padanan SETUP.bat.
// Dibuat ulang dengan setup\launcher\build.ps1.

using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

[assembly: AssemblyTitle("SeraTex Setup")]
[assembly: AssemblyProduct("SeraTex")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class SetupLauncher
{
    private static int Main(string[] args)
    {
        Console.Title = "SeraTex Setup";

        string rootDir = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(rootDir, "setup", "setup.ps1");

        if (!File.Exists(script))
        {
            Console.WriteLine("Some SeraTex files are missing.");
            Console.WriteLine("Extract the whole ZIP first, then run SETUP from the extracted folder.");
            WaitForEnter();
            return 1;
        }

        string arguments = "-NoProfile -ExecutionPolicy Bypass -File " + Quote(script);

        foreach (string argument in args)
        {
            arguments += " " + Quote(argument);
        }

        ProcessStartInfo startInfo = new ProcessStartInfo("powershell.exe", arguments);
        startInfo.UseShellExecute = false;
        startInfo.WorkingDirectory = rootDir;

        // setup.ps1 menahan jendelanya sendiri bila gagal, dan membuka
        // SeraTex lalu selesai bila berhasil.
        Process process = Process.Start(startInfo);
        process.WaitForExit();
        return process.ExitCode;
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
