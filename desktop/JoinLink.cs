using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Security;
using System.Text.RegularExpressions;
using Microsoft.Win32;

// Opens a party from a stremio-party:// link, such as the Watch together button on Discord.
internal static class JoinLink
{
    private const string ClassPath = @"Software\Classes\" + DesktopSettings.LinkScheme;
    private const int RestoreWindow = 9;
    private static readonly TimeSpan HandOverTimeout = TimeSpan.FromSeconds(5);
    // Any web page can open such a link, so nothing but a party code is accepted.
    private static readonly Regex Link = new Regex("^" + DesktopSettings.LinkScheme + "://join/(" + DesktopSettings.PartyCodePattern + ")/?$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex Code = new Regex("^" + DesktopSettings.PartyCodePattern + "$", RegexOptions.CultureInvariant);

    internal static bool IsCode(string value) { return value != null && Code.IsMatch(value); }

    // The party code in the launch arguments, or null.
    internal static string FindCode(string[] arguments)
    {
        return arguments.Select(argument => Link.Match(argument)).Where(match => match.Success)
            .Select(match => match.Groups[1].Value.ToUpperInvariant()).FirstOrDefault();
    }

    // Points the link at this copy of the app, for this Windows user only. The app works without it.
    internal static void Register(string launcherPath)
    {
        try
        {
            using (var link = Registry.CurrentUser.CreateSubKey(ClassPath))
            using (var command = link.CreateSubKey(@"shell\open\command"))
            {
                link.SetValue("", "URL:" + DesktopSettings.AppName);
                link.SetValue("URL Protocol", "");
                command.SetValue("", "\"" + launcherPath + "\" \"%1\"");
            }
        }
        catch (UnauthorizedAccessException failure) { LogRegistration(failure); }
        catch (SecurityException failure) { LogRegistration(failure); }
        catch (IOException failure) { LogRegistration(failure); }
    }

    private static void LogRegistration(Exception failure)
    {
        Trace.TraceError("Stremio Party could not register its links: {0}", failure.GetType().Name);
    }

    // Gives the code to the copy that is already open and shows its window.
    internal static void HandOver(string code)
    {
        using (var client = new HttpClient { Timeout = HandOverTimeout })
        using (var content = new StringContent(code))
        using (var response = client.PostAsync(new Uri(DesktopSettings.AppUri, DesktopSettings.JoinPath), content).GetAwaiter().GetResult())
            response.EnsureSuccessStatusCode();

        foreach (var player in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(DesktopSettings.ShellFileName)))
        {
            using (player)
            {
                var window = player.MainWindowHandle;
                if (window == IntPtr.Zero) continue;
                if (IsIconic(window)) ShowWindow(window, RestoreWindow);
                SetForegroundWindow(window);
            }
        }
    }

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);
}
