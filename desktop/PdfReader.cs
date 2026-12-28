using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal sealed partial class PdfWindow
{
    private const string Root = "https://pdf.xiaoyanshu.invalid/";
    private const string ReaderPage = Root + "index.html";
    private const string ReaderHeaders =
        "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n" +
        "Content-Security-Policy: default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
        "child-src 'none'; object-src 'none'; frame-src 'none'; script-src 'self' 'wasm-unsafe-eval'; " +
        "worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; " +
        "connect-src 'self' blob: data:";
    private const int LayoutJsonLimit = 32 * 1024 * 1024;
    private Task<Dictionary<string,object>> layout;
    private ReaderWindow parent;
    private byte[] metadata;
    private int activeTranslations;

    private static bool IsReader(string url)
    {
        return url != null && url.Split('#','?')[0] == ReaderPage;
    }

    private async Task<bool> DisplayReader(ReaderWindow owner, CancellationToken appToken, string hash, PaperInfo paper)
    {
        parent = owner;
        FormClosed += (s,e) => parent.PdfPriority(this,false);
        var bytes = pdf.GetBuffer();
        int length = (int)pdf.Length;
        var token = lifetime.Token;
        layout = Task.Run(() => ParseLayout(bytes,length,token),token);
        var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,"PdfReaderProfile"));
        if (IsDisposed || appToken.IsCancellationRequested) return false;
        await viewer.EnsureCoreWebView2Async(env);
        if (IsDisposed || appToken.IsCancellationRequested) return false;
        metadata = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new {
            name = documentName, hash = hash, size = length, startPage = startPage,
            title = paper == null ? "" : paper.Title, doi = paper == null ? "" : paper.Doi
        }));
        var web = viewer.CoreWebView2;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsWebMessageEnabled = true;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
        web.NewWindowRequested += (s,e) => e.Handled = true;
        web.DownloadStarting += (s,e) => e.Cancel = true;
        web.NavigationStarting += (s,e) => e.Cancel = !IsReader(e.Uri);
        web.FrameNavigationStarting += (s,e) => e.Cancel = true;
        web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
        web.WebResourceRequested += (s,e) =>
        {
            string raw=e.Request.Uri;
            if (raw.StartsWith("data:",StringComparison.Ordinal) || raw.StartsWith("blob:" + Root,StringComparison.Ordinal)) return;
            Uri uri;
            if (raw.StartsWith(Root,StringComparison.Ordinal) && Uri.TryCreate(raw,UriKind.Absolute,out uri) &&
                (e.Request.Method == "GET" || e.Request.Method == "HEAD"))
            {
                string key = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
                if (key == "document.pdf")
                {
                    // The document is only a byte source. It can never be navigated to in this WebView.
                    var stream = new MemoryStream(bytes,0,length,false);
                    e.Response = env.CreateWebResourceResponse(stream,200,"OK",
                        "Content-Type: application/pdf\r\nContent-Length: " + length +
                        "\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nContent-Security-Policy: sandbox; default-src 'none'");
                    return;
                }
                byte[] body;
                if (key == "document.json") body = metadata;
                else parent.PdfAssets.TryGetValue(key,out body);
                if (body != null)
                {
                    e.Response = env.CreateWebResourceResponse(new MemoryStream(body,false),200,"OK",
                        "Content-Type: " + ReaderWindow.Mime(key) + "\r\nContent-Length: " + body.Length + ReaderHeaders);
                    return;
                }
            }
            e.Response = env.CreateWebResourceResponse(null,404,"Not Found","Cache-Control: no-store");
        };
        web.WebMessageReceived += ReaderMessage;
        web.NavigationCompleted += (s,e) => {
            if (e.IsSuccess) ready.TrySetResult(true);
            else ready.TrySetException(new InvalidDataException("双语阅读器未能加载，请重新打开 PDF。"));
        };
#if SELFTEST
        await web.AddScriptToExecuteOnDocumentCreatedAsync(
            "window.addEventListener('error',e=>chrome.webview.postMessage({type:'readerTestLog',error:e.message||e.target.src||e.target.href}),true);" +
            "window.addEventListener('unhandledrejection',e=>chrome.webview.postMessage({type:'readerTestLog',error:String(e.reason)}));" +
            "window.addEventListener('securitypolicyviolation',e=>chrome.webview.postMessage({type:'readerTestLog',blocked:e.blockedURI,policy:e.violatedDirective}));");
#endif
        web.Navigate(ReaderPage);
        viewer.Focus();
        if (await Task.WhenAny(ready.Task,Task.Delay(18000,appToken)) != ready.Task) throw new TimeoutException();
        return await ready.Task;
    }

    private async Task ShowOriginal()
    {
        await Task.Yield();
        if (IsDisposed || lifetime.IsCancellationRequested) return;
        var copy = new MemoryStream(pdf.GetBuffer(),0,(int)pdf.Length,false,true);
        var original = new PdfWindow(copy,documentName,startPage);
        try
        {
            original.Show(this);
            if (!await original.Display(lifetime.Token) && !original.IsDisposed) original.Close();
        }
        catch { if (!original.IsDisposed) original.Close(); throw; }
    }

    private void Reply(string message)
    {
        if (IsDisposed || lifetime.IsCancellationRequested || viewer.IsDisposed) return;
        var web = viewer.CoreWebView2;
        if (web != null && IsReader(web.Source)) web.PostWebMessageAsJson(message);
    }

    private async void ReaderMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (IsDisposed || lifetime.IsCancellationRequested || !IsReader(e.Source) || !IsReader(viewer.CoreWebView2.Source)) return;
        string kind = null;
        object id = null;
        var json = new JavaScriptSerializer { MaxJsonLength = LayoutJsonLimit, RecursionLimit=24 };
        try
        {
            string raw = e.WebMessageAsJson;
            if (String.IsNullOrEmpty(raw) || raw.Length > 1024 * 1024) return;
            var request = json.Deserialize<Dictionary<string,object>>(raw);
            object type;
            if (request == null || !request.TryGetValue("type",out type)) return;
            kind = type as string;
            request.TryGetValue("id",out id);
#if SELFTEST
            if (kind == "readerTest" || kind == "readerTestLog")
            {
                File.AppendAllText("reader-result.txt",raw + Environment.NewLine,new UTF8Encoding(false));
                if (kind == "readerTest") parent.ForwardProbe(raw);
                return;
            }
            if (kind == "snapshot")
            {
                await Task.Yield();
                using (var stream = File.Create("reader-probe.png"))
                    await viewer.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                Reply(json.Serialize(new { type=kind, id=id, ok=true, error="" }));
                return;
            }
#endif
            if (kind == "original")
            {
                await ShowOriginal();
                Reply(json.Serialize(new { type=kind, id=id, ok=true, error="" }));
                return;
            }
            if (!(id is string || id is int || id is long)) return;
            if (kind == "chatArchive")
            {
                object entry = null;
                if (Encoding.UTF8.GetByteCount(raw) <= ChatBridge.MaxBytes) request.TryGetValue("entry",out entry);
                Reply(await parent.ArchiveChat(id as string,entry,lifetime.Token));
                return;
            }
            if (ModelConnection.Accepts(kind))
            {
                Reply(await parent.Models.Dispatch(request,lifetime.Token));
                return;
            }
            if (kind == "layout")
            {
                var result = await layout;
                var response = new Dictionary<string,object>(result);
                response["type"] = "layout";
                response["id"] = id;
                Reply(await Task.Run(() => json.Serialize(response)));
            }
            else if (kind == "translate")
            {
                object input;
                request.TryGetValue("texts",out input);
                if (++activeTranslations == 1) parent.PdfPriority(this,true);
                try
                {
                    var translated = await parent.SharedTranslator.Batch(id,Translator.Texts(input),lifetime.Token,"pdf");
                    Reply(json.Serialize(new { type=kind, id=id, ok=true, texts=translated.Texts, backend=translated.Backend, error="" }));
                }
                finally { if (--activeTranslations == 0) parent.PdfPriority(this,false); }
            }
        }
        catch (Exception ex)
        {
            if (IsDisposed || lifetime.IsCancellationRequested) return;
            string error = ex.GetBaseException().Message;
            if (kind == "original") error = "原文预览失败，请在外部阅读器中打开。";
            if (kind == "layout" && !(ex is InvalidDataException || ex is TimeoutException || ex is InvalidOperationException))
                error = "本地版面提取未能完成，请重试。";
            try { Reply(json.Serialize(new { type=kind, id=id, ok=false, error=error, texts=new string[0], pages=new object[0] })); }
            catch (Exception sendError) { Debug.WriteLine(sendError); }
        }
    }

    private static void DeleteTemporary(string file)
    {
        try { File.Delete(file); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static Dictionary<string,object> ParseLayout(byte[] bytes,int length,CancellationToken token)
    {
        string root = Translator.RuntimeDirectory(token);
        if (!File.Exists(Path.Combine(root,"pdf_layout.py"))) throw new InvalidOperationException("当前离线组件不含 PDF 版面分析工具。");
        string folder = Path.Combine(Program.Home,"PdfWork");
        Directory.CreateDirectory(folder);
        string path = Path.Combine(folder,Guid.NewGuid().ToString("N") + ".pdf");
        try
        {
            using (var stream = new FileStream(path,FileMode.CreateNew, FileAccess.Write,FileShare.None))
                stream.Write(bytes,0,length);
            token.ThrowIfCancellationRequested();
            var options = new ProcessStartInfo(Path.Combine(root,"python.exe"),"-I -u pdf_layout.py \""+path+"\"")
            {
                WorkingDirectory=root, CreateNoWindow=true, UseShellExecute=false, WindowStyle=ProcessWindowStyle.Hidden,
                RedirectStandardOutput=true, StandardOutputEncoding=new UTF8Encoding(false),
                RedirectStandardError=true, StandardErrorEncoding=new UTF8Encoding(false)
            };
            using (var process=Process.Start(options))
            using (var timeout=CancellationTokenSource.CreateLinkedTokenSource(token))
            using (timeout.Token.Register(() => {
                try { if (!process.HasExited) { process.Kill(); process.WaitForExit(1000); } }
                catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
                DeleteTemporary(path);
            }))
            {
                timeout.CancelAfter(120000);
                process.ErrorDataReceived += (s,e) => { if (e.Data != null) Debug.WriteLine(e.Data); };
                process.BeginErrorReadLine();
                string raw = process.StandardOutput.ReadToEnd();
                process.WaitForExit();
                token.ThrowIfCancellationRequested();
                if (timeout.IsCancellationRequested) throw new TimeoutException("本地版面分析超时，请尝试较短的文档。");
                if (String.IsNullOrWhiteSpace(raw) || raw.Length > LayoutJsonLimit)
                    throw new InvalidDataException("无法获取此 PDF 的版面信息。");
                var json = new JavaScriptSerializer { MaxJsonLength=LayoutJsonLimit, RecursionLimit=24 };
                var result = json.Deserialize<Dictionary<string,object>>(raw);
                if (result == null || !result.ContainsKey("ok")) throw new InvalidDataException("版面信息格式不正确。");
                return result;
            }
        }
        finally { DeleteTemporary(path); }
    }
}
