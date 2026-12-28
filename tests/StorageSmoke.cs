// Compile with desktop/Storage.cs. Never use an existing profile as a fixture.
using System;
using System.IO;

internal static class StorageSmoke
{
    private static string home;
    private static void Must(bool ok, string label)
    {
        if (!ok) throw new Exception(label);
    }
    private static string Put(string path, string content = "keep")
    {
        var full = Path.Combine(home, path);
        Directory.CreateDirectory(Path.GetDirectoryName(full));
        File.WriteAllText(full, content);
        return full;
    }
    private static string Bundle(char letter, bool marker = true)
    {
        string id = new string(letter, 20);
        string dir = "Translate/" + id;
        if (marker) Put(dir + "/.ready", id);
        Put(dir + "/worker.py");
        Put(dir + "/python.exe");
        Put(dir + "/translate-en_zh-1_9/model/model.bin");
        return Path.Combine(home, dir);
    }
    private static string Temp(bool stale)
    {
        string path = Put("PdfWork/" + Guid.NewGuid().ToString("N") + ".pdf");
        if (stale) File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddDays(-2));
        return path;
    }
    private static dynamic Call(Storage s, string action, string ticket = null, bool ok = true)
    {
        dynamic result = s.Run(action, "test", ticket);
        Must(result.ok == ok, action + " status");
        return result;
    }
    public static void Main()
    {
        try { Verify(); }
        catch (Exception e) { Console.WriteLine(e.Message); Environment.ExitCode=1; }
    }
    private static void Verify()
    {
        home = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "StorageTest-" + Guid.NewGuid().ToString("N"));
        Must(!Directory.Exists(home), "fresh directory");
        Directory.CreateDirectory(home);
        var keep = new[] {
            Put("Profile/EBWebView/Default/Local Storage/leveldb/saved.ldb"),
            Put("Profile/EBWebView/Default/IndexedDB/abstracts.ldb"),
            Put("PdfReaderProfile/EBWebView/Default/IndexedDB/translations.ldb"),
            Put("PdfWork/local-paper.pdf"), Put("documents/article.pdf"), Temp(false)
        };
        File.SetLastWriteTimeUtc(keep[3], DateTime.UtcNow.AddDays(-7));
        var current = Bundle('A');
        var old = Bundle('B');
        var busy = Bundle('C');
        var noMarker = Bundle('D', false);
        var mixed = Bundle('E');
        var unknown = Bundle('F');
        var invalid = Bundle('1');
        Put(invalid + "/.ready", new string('2', 20));
        var stale = Temp(true);
        var s = new Storage(home, Path.GetFileName(current));
        Call(s, "storageClear", null, false);
        var first = Call(s, "storageStatus");
        Must(first.pdf == 4 && first.reading == 4 && first.temp == 4 && first.count == 4, "scan totals");
        var scan = Call(s, "storageStatus");
        Call(s, "storagePurge", first.ticket, false);
        Must(Directory.Exists(old), "expired ticket");
        var lateTemp = Temp(true);
        var cleared = Call(s, "storageClear", scan.ticket);
        Must(!File.Exists(stale) && cleared.freed == 4 && Directory.Exists(old), "temporary only");
        Must(File.Exists(lateTemp), "new temporary file protected");
        Call(s, "storagePurge", scan.ticket, false);
        var late = Bundle('3');
        var extra = Put(mixed + "/my-study.pdf");
        var extra2 = Put(unknown + "/unknown.bin");
        using (File.Open(Path.Combine(busy, "worker.py"), FileMode.Open, FileAccess.Read, FileShare.None))
        {
            var purged = Call(s, "storagePurge", cleared.ticket);
            Must(purged.freed == 32 && !Directory.Exists(old), "approved component only");
            Must(File.Exists(lateTemp) && File.Exists(extra) && File.Exists(extra2), "isolated purge");
            Call(s, "storagePurge", cleared.ticket, false);
        }
        foreach (string dir in new[]{current,busy,noMarker,mixed,unknown,invalid,late})
            Must(File.ReadAllText(Path.Combine(dir, "worker.py")) == "keep", "protected bundle " + dir);
        foreach (var path in keep) Must(File.ReadAllText(path) == "keep", "preserve " + path);
        var invalidActive = new Storage(home, "");
        Must(Call(invalidActive, "storageStatus").count == 0, "unknown active version");
        Console.WriteLine("PASS user data, translations, temporary files, tickets, bundles, locks and post-scan changes");
    }
}
