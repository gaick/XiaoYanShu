using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

// A single record for both editions. Never write the key, even temporarily,
// before protecting the entire destination + key with the Windows user profile.
internal static class ModelVault
{
    private static readonly string Folder = Path.Combine(Program.Home, "Credentials");
    private static readonly string FileName = Path.Combine(Folder, "model.v1.dpapi");
    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("XiaoYanShu.ModelConnection.v1");
    private const int Limit = 128 * 1024;

    internal static byte[] Seal(string provider, string baseUrl, string model, string apiKey)
    {
        var config = new { provider, baseUrl, model, apiKey };
        byte[] plain = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(config));
        try { return ProtectedData.Protect(plain, Purpose, DataProtectionScope.CurrentUser); }
        finally { Array.Clear(plain, 0, plain.Length); }
    }

    internal static Dictionary<string,object> Unseal(byte[] data)
    {
        byte[] plain = ProtectedData.Unprotect(data, Purpose, DataProtectionScope.CurrentUser);
        try
        {
            var json = new JavaScriptSerializer { MaxJsonLength = Limit, RecursionLimit = 3 };
            var config = json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(plain));
            if (config == null || config.Count != 4 || !(config["baseUrl"] is string) ||
                !(config["model"] is string) || String.IsNullOrEmpty(config["apiKey"] as string) ||
                (config["provider"] != null && !(config["provider"] is string)))
                throw new InvalidDataException();
            return config;
        }
        finally { Array.Clear(plain, 0, plain.Length); }
    }

    internal static byte[] Read()
    {
        try
        {
            using (var stream = new FileStream(FileName, FileMode.Open, FileAccess.Read,
                FileShare.Read | FileShare.Delete))
            {
                if (stream.Length < 1 || stream.Length > Limit) throw new InvalidDataException();
                using (var reader = new BinaryReader(stream))
                    return reader.ReadBytes((int)stream.Length);
            }
        }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
    }

    internal static void Store(byte[] data)
    {
        if (data == null || data.Length > Limit) throw new InvalidDataException();
        Directory.CreateDirectory(Folder);
        var tmp = Path.Combine(Folder, Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var file = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                file.Write(data, 0, data.Length);
                file.Flush(true);
            }
            if (File.Exists(FileName)) File.Replace(tmp, FileName, null);
            else File.Move(tmp, FileName);
        }
        finally { try { File.Delete(tmp); } catch { } }
    }

    internal static void Remove()
    {
        try { File.Delete(FileName); }
        catch (DirectoryNotFoundException) { }
    }
}
