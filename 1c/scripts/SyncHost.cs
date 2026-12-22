using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

// A Windows application, not a console program. Task Scheduler waits for the
// worker and receives its exit code even when Docker or the 1C import fails.
public static class SyncHost
{
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length != 3) return 3;
            string work = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            string shell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
            string options = string.Format(
                "-NoLogo -NoProfile -NonInteractive -File \"{0}\\sync-local.ps1\" -Work \"{0}\" -Base \"{1}\" -Platform \"{2}\" -Docker \"{3}\"",
                work, args[0], args[1], args[2]);
            using (Process worker = Process.Start(new ProcessStartInfo(shell, options)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = work
            }))
            {
                worker.WaitForExit();
                return worker.ExitCode;
            }
        }
        catch (Exception) { return 3; }
    }

    // The GUI client can show its own windows after startup despite SW_HIDE.
    // Give only this short-lived import a separate desktop. Never switch to it.
    public static int Import(string platform, string arguments)
    {
        string name = "BiblioUchet-" + Guid.NewGuid().ToString("N");
        const uint DesktopCreateWindow = 0x0002;
        IntPtr desktop = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, DesktopCreateWindow, IntPtr.Zero);
        if (desktop == IntPtr.Zero) return -1;
        try
        {
            var startup = new StartupInfo { size = Marshal.SizeOf(typeof(StartupInfo)), desktop = name };
            var command = new StringBuilder("\"" + platform + "\" " + arguments);
            ProcessInfo client;
            if (!CreateProcess(platform, command, IntPtr.Zero, IntPtr.Zero, false,
                               0, IntPtr.Zero, null, ref startup, out client)) return -1;
            CloseHandle(client.thread);
            try
            {
                if (WaitForSingleObject(client.process, 120000) != 0)
                {
                    TerminateProcess(client.process, 1);
                    WaitForSingleObject(client.process, 5000);
                    return -1;
                }
                int code;
                return GetExitCodeProcess(client.process, out code) ? code : -1;
            }
            finally { CloseHandle(client.process); }
        }
        finally { CloseDesktop(desktop); }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        public int size;
        public string reserved, desktop, title;
        public int x, y, width, height, columns, rows, fill, flags;
        public short show, reservedSize;
        public IntPtr reservedData, stdin, stdout, stderr;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo
    {
        public IntPtr process, thread;
        public int processId, threadId;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode,
        uint flags, uint access, IntPtr security);
    [DllImport("user32.dll")]
    private static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern bool CreateProcess(string application, StringBuilder command,
        IntPtr processAttributes, IntPtr threadAttributes, bool inherit, uint flags,
        IntPtr environment, string directory, ref StartupInfo startup, out ProcessInfo client);
    [DllImport("kernel32.dll")]
    private static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
    [DllImport("kernel32.dll")]
    private static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")]
    private static extern bool GetExitCodeProcess(IntPtr process, out int code);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
}
