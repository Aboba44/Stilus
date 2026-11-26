// Установщик Atlas Forge без внешних сборщиков.
//
// Зачем свой: NSIS на машине владельца не собирается (см. AGENTS.md §14),
// а человеку нужен двойной клик, ярлык и пункт в «Установка и удаление программ».
//
// Что делает:
//   * копирует папку app\ (лежит рядом с этим exe) в %LOCALAPPDATA%\Programs\Atlas Forge
//     — путь без кириллицы, иначе Electron падает;
//   * создаёт ярлыки на рабочем столе и в меню «Пуск»;
//   * пишет запись в HKCU\...\Uninstall, чтобы программа была в списке установленных;
//   * ставит рядом Uninstall.exe и умеет удалять всё за собой;
//   * при повторном запуске обновляет поверх: данные пользователя
//     (%APPDATA%\Atlas Forge: ассеты, настройки) не трогает.
//
// Ключи: /S — без окон, /uninstall (или /U) — удалить.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Program
{
    private const string AppName = "Atlas Forge";
    private const string ExeName = "Atlas Forge.exe";
    private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\AtlasForge";
    private const string ProgId = "AtlasForge.Map";

    /** Журнал установки: без него молчаливый провал нечем объяснить. */
    private static readonly string LogPath =
        Path.Combine(Path.GetTempPath(), "atlas-forge-setup.log");

    private static void Log(string message)
    {
        try
        {
            File.AppendAllText(LogPath,
                DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + message + Environment.NewLine,
                Encoding.UTF8);
        }
        catch { }
    }

    private static string TargetDir
    {
        get
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs", AppName);
        }
    }

    private static string SourceDir
    {
        get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app"); }
    }

    private static string Version
    {
        get { return BuildInfo.Version; }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool silent = false;
        bool uninstall = false;
        foreach (string arg in args)
        {
            string a = arg.Trim().ToLowerInvariant();
            if (a == "/s" || a == "-s" || a == "/silent") silent = true;
            if (a == "/uninstall" || a == "/u" || a == "--uninstall") uninstall = true;
        }

        try
        {
            Log("старт, args=" + string.Join(" ", args) + ", silent=" + silent + ", uninstall=" + uninstall);
            int code = uninstall ? Uninstall(silent) : Install(silent);
            Log("выход " + code);
            return code;
        }
        catch (Exception ex)
        {
            Log("исключение: " + ex);
            if (!silent) MessageBox.Show("Ошибка: " + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    // ------------------------------------------------------------------ установка

    private static int Install(bool silent)
    {
        string sourceExe = Path.Combine(SourceDir, ExeName);
        Log("app=" + SourceDir + ", exe есть: " + File.Exists(sourceExe) + ", цель=" + TargetDir);
        if (!File.Exists(sourceExe))
        {
            if (!silent)
                MessageBox.Show(
                    "Рядом с установщиком нет папки app с программой.\n" +
                    "Распакуйте архив целиком и запустите установку из получившейся папки.",
                    AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 2;
        }

        bool updating = File.Exists(Path.Combine(TargetDir, ExeName));
        if (!silent)
        {
            string question = updating
                ? "Atlas Forge уже установлен.\n\nОбновить до версии " + Version + "? Карты и настройки останутся на месте."
                : "Установить Atlas Forge " + Version + "?\n\nПапка: " + TargetDir;
            if (MessageBox.Show(question, AppName, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK)
                return 0;
        }

        if (IsRunning())
        {
            if (!silent)
                MessageBox.Show("Atlas Forge сейчас запущен. Закройте программу и повторите установку.",
                    AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 3;
        }

        // Копируем во временную папку рядом и подменяем целиком: так не остаются
        // файлы от прошлой версии и установка не ломается на середине.
        Log("копирую во временную папку");
        string staging = TargetDir + ".new";
        if (Directory.Exists(staging)) Directory.Delete(staging, true);
        CopyDirectory(SourceDir, staging);
        Log("скопировано, подменяю папку");

        if (Directory.Exists(TargetDir)) Directory.Delete(TargetDir, true);
        Directory.CreateDirectory(Path.GetDirectoryName(TargetDir));
        Directory.Move(staging, TargetDir);
        Log("папка на месте: " + TargetDir);

        string appExe = Path.Combine(TargetDir, ExeName);
        File.Copy(Application.ExecutablePath, Path.Combine(TargetDir, "Uninstall.exe"), true);
        Log("кладу Uninstall.exe");
        CreateShortcuts(appExe);
        Log("ярлыки созданы");
        WriteUninstallEntry(appExe);
        Log("запись в реестре сделана");
        WriteAssociation(appExe);

        if (silent) return 0;

        if (MessageBox.Show("Atlas Forge " + Version + " установлен.\n\nЗапустить сейчас?",
                AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
        {
            Process.Start(new ProcessStartInfo(appExe) { WorkingDirectory = TargetDir });
        }
        return 0;
    }

    // ------------------------------------------------------------------ удаление

    private static int Uninstall(bool silent)
    {
        if (!silent &&
            MessageBox.Show("Удалить Atlas Forge?\n\nКарты и настройки в " +
                            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), AppName) +
                            " останутся на месте.", AppName, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK)
            return 0;

        if (IsRunning())
        {
            if (!silent)
                MessageBox.Show("Atlas Forge сейчас запущен. Закройте программу и повторите.",
                    AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 3;
        }

        RemoveShortcuts();
        Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
        RemoveAssociation();

        // Себя из папки удалить нельзя, поэтому просим cmd подождать и снести папку.
        // Второй заход — на случай, если файл ещё держал закрывающийся процесс.
        string cmd = "/c ping -n 4 127.0.0.1 >nul & rmdir /s /q \"" + TargetDir + "\" & " +
                     "ping -n 3 127.0.0.1 >nul & if exist \"" + TargetDir + "\" rmdir /s /q \"" + TargetDir + "\"";
        Log("удаляю папку: " + TargetDir);
        Process.Start(new ProcessStartInfo("cmd.exe", cmd)
        {
            CreateNoWindow = true,
            UseShellExecute = false
        });

        if (!silent)
            MessageBox.Show("Atlas Forge удалён.", AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }

    // ------------------------------------------------------------------ мелочи

    private static bool IsRunning()
    {
        string name = Path.GetFileNameWithoutExtension(ExeName);
        return Process.GetProcessesByName(name).Length > 0;
    }

    private static void CopyDirectory(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (string dir in Directory.GetDirectories(from, "*", SearchOption.AllDirectories))
            Directory.CreateDirectory(Path.Combine(to, dir.Substring(from.Length).TrimStart('\\')));
        foreach (string file in Directory.GetFiles(from, "*", SearchOption.AllDirectories))
            File.Copy(file, Path.Combine(to, file.Substring(from.Length).TrimStart('\\')), true);
    }

    private static string ShortcutPath(bool desktop)
    {
        string dir = desktop
            ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), AppName);
        Directory.CreateDirectory(dir);
        return Path.Combine(dir, AppName + ".lnk");
    }

    private static void CreateShortcuts(string appExe)
    {
        object shell = null;
        try
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            shell = Activator.CreateInstance(t);
            object shortcut = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell,
                new object[] { ShortcutPath(true) });
            Type st = shortcut.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { appExe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut,
                new object[] { Path.GetDirectoryName(appExe) });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { appExe + ",0" });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { "Редактор карт" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);

            object menuShortcut = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell,
                new object[] { ShortcutPath(false) });
            Type mt = menuShortcut.GetType();
            mt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, menuShortcut, new object[] { appExe });
            mt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, menuShortcut,
                new object[] { Path.GetDirectoryName(appExe) });
            mt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, menuShortcut, new object[] { appExe + ",0" });
            mt.InvokeMember("Save", BindingFlags.InvokeMethod, null, menuShortcut, null);
        }
        finally
        {
            if (shell != null && System.Runtime.InteropServices.Marshal.IsComObject(shell))
                System.Runtime.InteropServices.Marshal.ReleaseComObject(shell);
        }
    }

    private static void RemoveShortcuts()
    {
        foreach (bool desktop in new[] { true, false })
        {
            try
            {
                string p = ShortcutPath(desktop);
                if (File.Exists(p)) File.Delete(p);
            }
            catch { }
        }
        try
        {
            string menuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), AppName);
            if (Directory.Exists(menuDir) && Directory.GetFileSystemEntries(menuDir).Length == 0)
                Directory.Delete(menuDir);
        }
        catch { }
    }

    private static void WriteUninstallEntry(string appExe)
    {
        long size = 0;
        try
        {
            foreach (string f in Directory.GetFiles(TargetDir, "*", SearchOption.AllDirectories))
                size += new FileInfo(f).Length;
        }
        catch { }

        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallKey))
        {
            if (key == null) return;
            key.SetValue("DisplayName", AppName);
            key.SetValue("DisplayVersion", Version);
            key.SetValue("DisplayIcon", appExe + ",0");
            key.SetValue("InstallLocation", TargetDir);
            key.SetValue("Publisher", "Atlas Forge");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            key.SetValue("EstimatedSize", (int)(size / 1024), RegistryValueKind.DWord);
            key.SetValue("UninstallString", "\"" + Path.Combine(TargetDir, "Uninstall.exe") + "\" /uninstall");
        }
    }

    // ------------------------------------------------- ассоциация файлов .wmap

    /// <summary>Двойной клик по карте открывает её в Atlas Forge.</summary>
    private static void WriteAssociation(string appExe)
    {
        using (RegistryKey ext = Registry.CurrentUser.CreateSubKey(@"Software\Classes\.wmap"))
        {
            if (ext != null)
            {
                ext.SetValue("", ProgId);
                ext.SetValue("Content Type", "application/x-atlas-forge-map");
            }
        }
        using (RegistryKey prog = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + ProgId))
        {
            if (prog == null) return;
            prog.SetValue("", "Карта Atlas Forge");
            using (RegistryKey icon = prog.CreateSubKey("DefaultIcon"))
                if (icon != null) icon.SetValue("", appExe + ",0");
            using (RegistryKey cmd = prog.CreateSubKey(@"shell\open\command"))
                if (cmd != null) cmd.SetValue("", "\"" + appExe + "\" \"%1\"");
        }
        NotifyShell();
        Log("ассоциация .wmap записана");
    }

    private static void RemoveAssociation()
    {
        // чужую ассоциацию не трогаем: снимаем только свою
        using (RegistryKey ext = Registry.CurrentUser.OpenSubKey(@"Software\Classes\.wmap"))
        {
            if (ext != null && string.Equals(ext.GetValue("") as string, ProgId, StringComparison.OrdinalIgnoreCase))
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\.wmap", false);
        }
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\" + ProgId, false);
        NotifyShell();
    }

    private const int SHCNE_ASSOCCHANGED = 0x08000000;
    private const uint SHCNF_IDLIST = 0x0000;

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

    /// <summary>Просим проводник перечитать ассоциации, иначе значки обновятся не сразу.</summary>
    private static void NotifyShell()
    {
        try { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero); }
        catch { }
    }
}
