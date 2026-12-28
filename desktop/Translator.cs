using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// One private UTF-8 JSON-lines pipe per instance. The model is loaded lazily.
internal sealed class Translator : IDisposable
{
    private readonly SemaphoreSlim gate = new SemaphoreSlim(1, 1);
    private readonly object sync = new object();
    private static readonly object InstallGate = new object();
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    private Process worker;
    private StreamWriter input;
    private bool closed;
    internal static bool Available {
        get { return Assembly.GetExecutingAssembly().GetManifestResourceInfo("translator.zip") != null; }
    }

    internal static string RuntimeDirectory(CancellationToken token)
    {
        lock (InstallGate)
        {
            token.ThrowIfCancellationRequested();
            return Install(token);
        }
    }

    private static string Install(CancellationToken token)
    {
        if (!Available) throw new InvalidOperationException("此版本未包含离线翻译组件。");
        string version = Utf8.GetString(Program.Resource("translator.version")).Trim();
        string parent = Path.Combine(Program.Home, "Translate");
        string target = Path.Combine(parent, version);
        if (File.Exists(Path.Combine(target, ".ready")) && File.Exists(Path.Combine(target, "python.exe")) &&
            File.Exists(Path.Combine(target, "worker.py"))) return target;
        Directory.CreateDirectory(parent);
        string staging = Path.Combine(parent, "install-" + Guid.NewGuid().ToString("N").Substring(0,12));
        Directory.CreateDirectory(staging);
        try
        {
            using (var src = Assembly.GetExecutingAssembly().GetManifestResourceStream("translator.zip"))
            using (var zip = new ZipArchive(src, ZipArchiveMode.Read, false, Encoding.UTF8))
            {
                // Read directly from the mapped assembly. Never materialize the model as a managed byte array.
                byte[] buffer = new byte[65536];
                foreach (var entry in zip.Entries)
                {
                    token.ThrowIfCancellationRequested();
                    if (entry.Name.Length == 0) continue;
                    var file = Path.GetFullPath(Path.Combine(staging, entry.FullName));
                    if (!file.StartsWith(staging + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("翻译组件路径无效。");
                    Directory.CreateDirectory(Path.GetDirectoryName(file));
                    using (var fileStream = new FileStream(file, FileMode.CreateNew, FileAccess.Write))
                    using (var source = entry.Open())
                    {
                        int n;
                        while ((n = source.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            token.ThrowIfCancellationRequested();
                            fileStream.Write(buffer, 0, n);
                        }
                        if (fileStream.Length != entry.Length) throw new InvalidDataException("翻译组件不完整。");
                    }
                }
            }
            File.WriteAllText(Path.Combine(staging, ".ready"), version);
            try { Directory.Move(staging, target); }
            catch (IOException) { if (!File.Exists(Path.Combine(target, ".ready"))) throw; }
            return target;
        }
        finally
        {
            // Only our own incomplete, uniquely named installation is disposable.
            if (Directory.Exists(staging) && String.Equals(Path.GetDirectoryName(Path.GetFullPath(staging)), parent, StringComparison.OrdinalIgnoreCase))
            {
                try { Directory.Delete(staging, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
        }
    }

    // The official Windows CPU wheel includes Intel OpenMP. Install only
    // that file locally, never run pip or load code before checking both hashes.
    private const string Wheel = "ctranslate2-4.9.0-cp311-cp311-win_amd64.whl";
    private const string WheelUrl = "https://files.pythonhosted.org/packages/c8/c3/99c3155ac369fde882f53333558ff89aabcee910140318c2338bd1256d5b/" + Wheel;
    private const string WheelHash = "A81306EE947FF9E8FDFFD016C9131801C56472A89C50161A00DC802BD55D47B9";
    private const string OmpHash = "982233366B0AFCDA1E0F55A0B134097E35B779613F54DDB69E685E6CD06B755F";

    private static bool Matches(byte[] data, string expected)
    {
        using (var hash = System.Security.Cryptography.SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(data)).Replace("-", "") == expected;
    }

    private static byte[] ReadOpenMP(string path)
    {
        var file = new FileInfo(path);
        if (!file.Exists || file.Length != 1614192) return null;
        var data = File.ReadAllBytes(path);
        return Matches(data, OmpHash) ? data : null;
    }

    private static void StoreOpenMP(string path, byte[] data)
    {
        string stage = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllBytes(stage, data);
            try
            {
                if (File.Exists(path)) File.Replace(stage, path, null);
                else File.Move(stage, path);
            }
            catch (IOException) { if (ReadOpenMP(path) == null) throw; }
        }
        finally { if (File.Exists(stage)) File.Delete(stage); }
    }

    private static void EnsureOpenMP(string root, CancellationToken token)
    {
        string dest = Path.Combine(root, "lib", "ctranslate2", "libiomp5md.dll");
        if (ReadOpenMP(dest) != null) return;
        string cache = Path.Combine(Directory.GetParent(root).FullName, "omp-" + OmpHash + ".bin");
        var data = ReadOpenMP(cache);
        if (data == null)
        {
            var local = new FileInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Wheel));
            byte[] wheel;
            if (local.Exists && local.Length == 20406902) wheel = File.ReadAllBytes(local.FullName);
            else
            {
                try
                {
                    using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
                           { Timeout = TimeSpan.FromSeconds(90), MaxResponseContentBufferSize = 24000000 })
                    using (var response = client.GetAsync(WheelUrl, token).GetAwaiter().GetResult())
                    {
                        response.EnsureSuccessStatusCode();
                        wheel = response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
                    }
                }
                catch (Exception)
                {
                    token.ThrowIfCancellationRequested();
                    throw new IOException("未能从 PyPI 下载首次翻译组件，请联网重试或按说明将官方 wheel 放在程序旁。");
                }
            }
            if (!Matches(wheel, WheelHash)) throw new InvalidDataException("翻译组件包校验失败，请检查官方 wheel。");
            using (var zip = new ZipArchive(new MemoryStream(wheel), ZipArchiveMode.Read))
            {
                var entry = zip.GetEntry("ctranslate2/libiomp5md.dll");
                if (entry == null || entry.Length != 1614192) throw new InvalidDataException("缺少 OpenMP 运行库。");
                using (var source = entry.Open())
                using (var output = new MemoryStream()) { source.CopyTo(output); data = output.ToArray(); }
            }
            if (!Matches(data, OmpHash)) throw new InvalidDataException("翻译运行库校验失败。");
            token.ThrowIfCancellationRequested();
            StoreOpenMP(cache, data);
        }
        StoreOpenMP(dest, data);
    }

    private Process EnsureStarted(CancellationToken token)
    {
        lock (sync)
        {
            if (closed) throw new ObjectDisposedException("Translator");
            if (worker != null && !worker.HasExited) return worker;
            Stop();
        }
        string root = RuntimeDirectory(token);
        EnsureOpenMP(root, token);
        lock (sync)
        {
            token.ThrowIfCancellationRequested();
            if (closed) throw new ObjectDisposedException("Translator");
            var options = new ProcessStartInfo(Path.Combine(root, "python.exe"), "-I -u worker.py")
            {
                WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden, RedirectStandardOutput = true, StandardOutputEncoding = Utf8,
                RedirectStandardError = true, StandardErrorEncoding = Utf8, RedirectStandardInput = true
            };
            options.EnvironmentVariables["DOTNET_BUNDLE_EXTRACT_BASE_DIR"]=Path.Combine(root,"hy-cache");
            worker = Process.Start(options);
            worker.ErrorDataReceived += (s, e) => { if (e.Data != null) Debug.WriteLine(e.Data); };
            worker.BeginErrorReadLine();
            input = new StreamWriter(worker.StandardInput.BaseStream, Utf8) { AutoFlush = true, NewLine = "\n" };
            return worker;
        }
    }

    internal static string[] Texts(object value)
    {
        var seq = value as IEnumerable;
        if (seq == null || value is string) throw new InvalidDataException("翻译文本格式不正确。");
        string[] items = seq.Cast<object>().Select(t => t as string).ToArray();
        if (items.Length > 256 || items.Any(t => t == null) || items.Sum(t => (long)t.Length) > 256000)
            throw new InvalidDataException("翻译内容过长或格式不正确，请分批重试。");
        return items;
    }

    internal sealed class Result { public string[] Texts; public string Backend; }
    internal async Task<string[]> Translate(object id, string[] texts, CancellationToken token)
    {
        return (await Batch(id,texts,token,"title").ConfigureAwait(false)).Texts;
    }
    internal async Task<Result> Batch(object id, string[] texts, CancellationToken token, string purpose)
    {
        if (texts.Length == 0) return new Result {Texts=texts,Backend="opus"};
        await gate.WaitAsync(token).ConfigureAwait(false);
        try
        {
            Process p = await Task.Run(() => EnsureStarted(token), token).ConfigureAwait(false);
            var json = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024, RecursionLimit = 8 };
            string request = json.Serialize(new { id = id, texts = texts, purpose=purpose });
            await input.WriteLineAsync(request).ConfigureAwait(false);
            var read = p.StandardOutput.ReadLineAsync();
            // A closed PDF may drop its reply, but an already running batch must finish
            // so that the shared process remains synchronized for the other windows.
            if (await Task.WhenAny(read, Task.Delay(150000)).ConfigureAwait(false) != read)
                throw new TimeoutException("本地翻译超时，请减少文字后重试。");
            string line = await read.ConfigureAwait(false);
            if (String.IsNullOrEmpty(line)) throw new InvalidOperationException("本地翻译进程提前退出，请重试。");
            var response = json.Deserialize<Dictionary<string, object>>(line);
            object ticket, ok, value;
            if (response == null || !response.TryGetValue("id", out ticket) || !Object.Equals(ticket, id))
                throw new InvalidDataException("未收到匹配的翻译结果。");
            if (!response.TryGetValue("ok", out ok) || !Object.Equals(ok, true) || !response.TryGetValue("texts", out value))
            {
                object error;
                string message = response.TryGetValue("error", out error) ? error as string : null;
                throw new InvalidOperationException(String.IsNullOrWhiteSpace(message) ? "翻译未完成，请重试。" : message);
            }
            var result = Texts(value);
            if (result.Length != texts.Length) throw new InvalidDataException("翻译结果数量不匹配。");
            object engine;
            return new Result { Texts=result, Backend=response.TryGetValue("backend",out engine)?engine as string:"opus" };
        }
        catch { lock (sync) Stop(); throw; }
        finally { gate.Release(); }
    }

    private void Stop()
    {
        var p = worker;
        if (p == null) return;
        worker = null;
        try { if (input != null) input.Dispose(); } catch (IOException) { }
        try { if (!p.HasExited && !p.WaitForExit(250)) p.Kill(); } catch (InvalidOperationException) { } catch (System.ComponentModel.Win32Exception) { }
        input = null;
        p.Dispose();
    }

    public void Dispose() { lock (sync) { closed = true; Stop(); } }
}
