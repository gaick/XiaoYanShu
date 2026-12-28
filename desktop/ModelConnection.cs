using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Main and PDF windows share the same native connection on the UI thread.
internal sealed class ModelConnection : IDisposable
{
    private Process worker;
    private StreamWriter input;
    private string baseUrl = "https://api.deepseek.com";
    private string model = "deepseek-flash";
    private string provider;
    private bool configured, busy;
    private int generation;

    internal static bool Accepts(string kind)
    {
        return kind == "modelStatus" || kind == "modelSave" || kind == "modelClear" ||
               kind == "modelTest" || kind == "modelChat";
    }

    private void Start(string root)
    {
        var utf8 = new UTF8Encoding(false);
        var options = new ProcessStartInfo(Path.Combine(root, "python.exe"), "-I -B -u model_client.py")
        {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden, RedirectStandardInput = true,
            RedirectStandardOutput = true, StandardOutputEncoding = utf8,
            RedirectStandardError = true, StandardErrorEncoding = utf8
        };
        worker = Process.Start(options);
        worker.ErrorDataReceived += delegate { };
        worker.BeginErrorReadLine();
        input = new StreamWriter(worker.StandardInput.BaseStream, utf8) { NewLine = "\n", AutoFlush = true };
    }

    private void Stop()
    {
        ++generation;
        busy = false;
        if (encrypted == null) configured = false;
        if (worker != null)
        {
            try { if (!worker.HasExited) worker.Kill(); } catch { }
            try { if (input != null) input.Dispose(); } catch { }
            try { worker.Dispose(); } catch { }
            worker = null;
            input = null;
        }
    }

    public void Dispose() { Reset(); }

    private static async Task<string> Exchange(StreamWriter pipe, StreamReader output, string line)
    {
        await pipe.WriteLineAsync(line).ConfigureAwait(false);
        return await output.ReadLineAsync().ConfigureAwait(false);
    }

    private bool remembered;
    private byte[] encrypted;
    private string warning;

    private void Reset()
    {
        Stop();
        configured = remembered = false;
        encrypted = null;
        warning = provider = null;
        baseUrl = "https://api.deepseek.com";
        model = "deepseek-flash";
    }

    private void SetConfig(Dictionary<string,object> data, byte[] blob, bool keep)
    {
        baseUrl = (string)data["baseUrl"];
        model = (string)data["model"];
        provider = data.ContainsKey("provider") ? (string)data["provider"] : null;
        configured = true;
        encrypted = blob;
        remembered = keep;
        warning = null;
    }

    // A status request never starts Python or contacts the provider. Also
    // notice a key removed or replaced in another running edition.
    private void RefreshStored()
    {
        if (busy || (configured && !remembered)) return;
        try
        {
            var data = ModelVault.Read();
            if (data == null)
            {
                if (remembered || warning != null) Reset();
                return;
            }
            if (remembered && encrypted.SequenceEqual(data)) return;
            Reset();
            SetConfig(ModelVault.Unseal(data), data, true);
        }
        catch
        {
            Reset();
            warning = "无法读取本机密钥，请确认 Windows 账户，或移除后重新填写。";
        }
    }

    private string Status(JavaScriptSerializer json, object id, string type)
    {
        // Explicit public fields only, never serialize the worker request or vault.
        return json.Serialize(new { id, type, ok=true, configured, baseUrl, model, provider,
            remembered, hasSaved=remembered || warning != null, vaultWarning=warning });
    }

    private bool Matches(Dictionary<string,object> request)
    {
        object p, url, name;
        request.TryGetValue("provider", out p);
        return configured && Object.Equals(provider,p) &&
               request.TryGetValue("baseUrl",out url) && Object.Equals(baseUrl,url) &&
               request.TryGetValue("model",out name) && Object.Equals(model,name);
    }

    private static async Task<Dictionary<string,object>> Call(StreamWriter pipe, StreamReader output,
        JavaScriptSerializer json, Dictionary<string,object> request, int timeout)
    {
        Task<string> response = Exchange(pipe,output,json.Serialize(request));
        if (await Task.WhenAny(response,Task.Delay(timeout)) != response) throw new TimeoutException();
        string line = await response;
        if (line == null) throw new EndOfStreamException();
        return json.Deserialize<Dictionary<string,object>>(line);
    }

    internal async Task<string> Dispatch(Dictionary<string,object> request, CancellationToken lifetime)
    {
        object id = request["id"];
        string type = request["type"] as string;
        var json = new JavaScriptSerializer { MaxJsonLength = 2 * 1024 * 1024, RecursionLimit = 12 };
        Func<string,string> error = message => json.Serialize(new { id, type, ok=false, error=message });
        if (type == "modelClear")
        {
            Reset();
            try { ModelVault.Remove(); }
            catch { return error("未能移除本机保存的密钥，请检查文件权限并重试。"); }
            return Status(json,id,type);
        }
        if (worker != null && worker.HasExited) Stop();
        RefreshStored();
        if (type == "modelStatus") return Status(json,id,type);
        if (busy) return error("上一个模型请求尚未结束，请稍后再试。");
        bool saving = type == "modelSave";
        if (!saving && !configured) return error(warning ?? "请先配置模型连接。");

        object option, raw;
        if (request.TryGetValue("remember",out option) && !(option is bool))
            return error("密钥保存选项无效，请重新选择。");
        bool keep = true.Equals(option);
        const string failed = "无法加密保存密钥，请检查 Windows 账户和文件权限，或取消勾选后仅本次使用。";
        const string notRemoved = "未能移除已保存的密钥，请检查本机文件权限后重试。";
        request.TryGetValue("apiKey",out raw);
        if (saving && (raw == null || String.Equals(raw,"")))
        {
            // A checkbox operation cannot move a credential to a different endpoint.
            if (option == null || !Matches(request)) return error("连接已改变，请重新填写 API Key。");
            try
            {
                if (keep) ModelVault.Store(encrypted);
                else ModelVault.Remove();
            }
            catch { return error(keep ? failed : notRemoved); }
            remembered = keep;
            return Status(json,id,type);
        }

        int current = generation;
        busy = true;
        try
        {
            if (worker == null)
            {
                string root = await Task.Run(() => Translator.RuntimeDirectory(lifetime), lifetime);
                if (generation != current || lifetime.IsCancellationRequested)
                    throw new OperationCanceledException();
                Start(root);
                if (configured && encrypted != null)
                {
                    var previous = ModelVault.Unseal(encrypted);
                    previous["type"] = "modelSave";
                    var restored = await Call(input,worker.StandardOutput,json,previous,37000);
                    if (generation != current || lifetime.IsCancellationRequested)
                        throw new OperationCanceledException();
                    if (!true.Equals(restored["ok"]) || !Matches(restored))
                    {
                        Reset();
                        return error("已保存的模型连接与当前版本不匹配，请重新配置。");
                    }
                }
            }
            var result = await Call(input,worker.StandardOutput,json,request,type=="modelChat"?122000:37000);
            if (generation != current || lifetime.IsCancellationRequested) throw new OperationCanceledException();
            if (saving && true.Equals(result["ok"]))
            {
                // Only commit a destination normalized and validated by the model client.
                byte[] blob = null;
                try
                {
                    try
                    {
                        blob = ModelVault.Seal(result.ContainsKey("provider") ? (string)result["provider"] : null,
                            (string)result["baseUrl"],(string)result["model"],(string)raw);
                    }
                    catch { if (keep) throw; } // a temporary connection can live in the worker alone
                    if (keep) ModelVault.Store(blob);
                    else ModelVault.Remove();
                }
                catch
                {
                    // The worker accepted new credentials. Discard it so a failed
                    // commit cannot send a request under the wrong account.
                    Stop();
                    return error(keep ? failed : notRemoved);
                }
                SetConfig(result,blob,keep);
                return Status(json,id,type);
            }
            result["id"] = id;
            result["type"] = type;
            return json.Serialize(result);
        }
        catch (Exception ex)
        {
            bool cancelled = current != generation || lifetime.IsCancellationRequested;
            if (current == generation) Stop();
            return error(cancelled ? "模型请求已取消。" : ex is TimeoutException ?
                "模型请求超时，请稍后重试。" : "模型组件不可用，请重试或检查安装包。");
        }
        finally
        {
            if (current == generation) busy = false;
        }
    }
}
