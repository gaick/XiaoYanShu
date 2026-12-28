using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:AssemblyTitle("小研书 · 论文阅读器")]
[assembly:AssemblyDescription("小研书 · 论文阅读器")]
[assembly:AssemblyProduct("小研书")]
[assembly:AssemblyVersion("0.11.1.0")]
[assembly:AssemblyFileVersion("0.11.1.0")]
[assembly:AssemblyInformationalVersion(Program.ReleaseVersion)]

internal static class Program
{
    internal const string ReleaseVersion = "0.11.1";
#if HYBRID
    internal const string Edition = "全量版";
#else
    internal const string Edition = "轻量版";
#endif
    internal static readonly string Home =
#if SELFTEST || PROBE
        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "test-data");
#else
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "XiaoYanShu");
#endif
    private static readonly Dictionary<string, Assembly> Dependencies = new Dictionary<string, Assembly>();

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs a)
            {
                string name = new AssemblyName(a.Name).Name;
                if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
                lock (Dependencies)
                {
                    Assembly lib;
                    if (!Dependencies.TryGetValue(name, out lib))
                        Dependencies[name] = lib = Assembly.Load(Resource(name + ".dll"));
                    return lib;
                }
            };
            string dir = Path.Combine(Home, "Runtime", "1.0.4022.49");
            Directory.CreateDirectory(dir);
            foreach (string name in new[] { "WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt" })
            {
                string path = Path.Combine(dir, name);
                var data = Resource(name);
                if (!File.Exists(path) || !File.ReadAllBytes(path).SequenceEqual(data))
                {
                    try { File.WriteAllBytes(path, data); }
                    catch (IOException) { if (!File.ReadAllBytes(path).SequenceEqual(data)) throw; }
                }
            }
            Start(dir);
        }
        catch (Exception ex) { Fail(ex); }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void Start(string dir)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(dir);
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        ServicePointManager.DefaultConnectionLimit = 8;
        using (var main = new ReaderWindow()) Application.Run(main);
    }

    internal static byte[] Resource(string name)
    {
        using (var src = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var buf = new MemoryStream())
        {
            src.CopyTo(buf);
            return buf.ToArray();
        }
    }

    internal static void Fail(Exception ex)
    {
        Environment.ExitCode = 1;
#if SELFTEST || PROBE
        File.AppendAllText("test-result.txt", ex + Environment.NewLine, Encoding.UTF8);
#else
        MessageBox.Show("小研书无法启动。请检查磁盘空间及 Microsoft Edge WebView2 运行时是否已安装。\r\n\r\n" +
            ex.GetBaseException().Message, "小研书", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
    }
}

internal sealed class ReaderWindow : Form
{
    private const string Origin = "https://app.xiaoyanshu.invalid/";
    private const int Limit = 20 * 1024 * 1024;
    private readonly WebView2 view = new WebView2();
    private readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>(StringComparer.Ordinal);
    internal readonly Dictionary<string, byte[]> PdfAssets = new Dictionary<string, byte[]>(StringComparer.Ordinal);
    internal bool PdfLayoutEnabled
    {
        get
        {
#if PDF_LAYOUT
            return Translator.Available && PdfAssets.ContainsKey("index.html");
#else
            return false;
#endif
        }
    }
    private readonly HttpClient client;
    private readonly Translator translator = new Translator();
    private readonly Updates updates = new Updates();
    internal readonly ModelConnection Models = new ModelConnection();
    private readonly ChatBridge archive = new ChatBridge();
    internal Translator SharedTranslator { get { return translator; } }
    private readonly HashSet<PdfWindow> busyReaders = new HashSet<PdfWindow>();
    private int priorityGeneration;
    private bool priorityPublished;
    private readonly CancellationTokenSource closing = new CancellationTokenSource();

    private readonly Storage storage=new Storage(Program.Home, Translator.Available ?
        Encoding.UTF8.GetString(Program.Resource("translator.version")).Trim() : "");
    public ReaderWindow()
    {
        Text = "小研书 · " + Program.Edition + " " + Program.ReleaseVersion;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.None;
        Rectangle screen = Screen.FromPoint(Cursor.Position).WorkingArea;
        double scale;
        using (var g = CreateGraphics()) scale = g.DpiX / 96.0;
        MinimumSize = new Size(Math.Min((int)(520 * scale), screen.Width), Math.Min((int)(500 * scale), screen.Height));
        Size = new Size(Math.Min((int)(1280 * scale), screen.Width - 30), Math.Min((int)(860 * scale), screen.Height - 30));
        BackColor = Color.FromArgb(249, 250, 249);
        view.DefaultBackgroundColor = BackColor;
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
#if SELFTEST || PROBE
        ShowInTaskbar = false;
        Opacity = 0;
#endif
        client = new HttpClient(new HttpClientHandler
        {
            UseCookies = false,
            AllowAutoRedirect = false,
            UseProxy = true,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        });
        client.Timeout = TimeSpan.FromSeconds(25);
        client.MaxResponseContentBufferSize = Limit;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("XiaoYanShu/" + Program.ReleaseVersion + " (Personal research reader)");
        client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        FormClosing += delegate { closing.Cancel(); updates.Dispose(); Models.Dispose(); translator.Dispose(); client.Dispose(); };
        Shown += Initialize;
    }

    private async void Initialize(object sender, EventArgs ev)
    {
        try
        {
            using (var z = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("site.zip"), ZipArchiveMode.Read, false, Encoding.UTF8))
            {
                foreach (var f in z.Entries)
                    using (var input = f.Open())
                    using (var output = new MemoryStream())
                    {
                        input.CopyTo(output);
                        if (f.FullName.StartsWith("pdf/", StringComparison.Ordinal)) PdfAssets[f.FullName.Substring(4)] = output.ToArray();
                        else files[f.FullName] = output.ToArray();
                    }
            }
            // Only share the trusted typesetting code. The origins and their data stay separate.
            byte[] typography;
            if (files.TryGetValue("typography.js",out typography))
                files["typography.js"] = Encoding.UTF8.GetBytes("window.XYS_WINDOWS=true;\n" + Encoding.UTF8.GetString(typography));
#if HYBRID
            if (files.TryGetValue("typography.js",out typography))
                files["typography.js"] = Encoding.UTF8.GetBytes("window.XYS_FULL=true;\n" + Encoding.UTF8.GetString(typography));
#endif
            if (files.TryGetValue("typography.js", out typography)) PdfAssets["typography.js"] = typography;
            if (files.TryGetValue("glossary.js", out typography)) PdfAssets["glossary.js"] = typography;
            if (files.TryGetValue("archive.js", out typography)) PdfAssets["archive.js"] = typography;
            if (files.TryGetValue("model.js", out typography)) PdfAssets["model.js"] = typography;
            if (files.TryGetValue("model.css", out typography)) PdfAssets["model.css"] = typography;
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "Profile"));
            if (closing.IsCancellationRequested) return;
            await view.EnsureCoreWebView2Async(env);
            if (closing.IsCancellationRequested) return;
            var w = view.CoreWebView2;
            w.Settings.AreHostObjectsAllowed = false;
            w.Settings.IsStatusBarEnabled = false;
            w.Settings.IsWebMessageEnabled = true;
            w.Settings.IsPasswordAutosaveEnabled = false;
            w.Settings.IsGeneralAutofillEnabled = false;
            w.Settings.AreDevToolsEnabled = false;
            view.AllowExternalDrop = false;
            w.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
            w.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
            w.WebResourceRequested += (s, e) =>
            {
                var uri = e.Request.Uri;
                if (uri.StartsWith("data:", StringComparison.Ordinal) || uri.StartsWith("blob:" + Origin, StringComparison.Ordinal)) return;
                byte[] bytes;
                Uri address;
                string path = "";
                if (uri.StartsWith(Origin, StringComparison.Ordinal) && Uri.TryCreate(uri, UriKind.Absolute, out address))
                {
                    path = Uri.UnescapeDataString(address.AbsolutePath).TrimStart('/');
                    if (path.Length == 0) path = "index.html";
                }
                if (!files.TryGetValue(path, out bytes))
                {
                    e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
                    return;
                }
                string headers = "Content-Type: " + Mime(path) + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" +
                    "Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
                    "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; frame-ancestors 'none'; " +
                    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'\r\nReferrer-Policy: no-referrer";
                e.Response = env.CreateWebResourceResponse(new MemoryStream(bytes, false), 200, "OK", headers);
            };
            w.NavigationStarting += (s,e) =>
            {
                if (IsTrustedPage(e.Uri)) return;
                e.Cancel = true;
                if (e.IsUserInitiated) External(e.Uri);
            };
            w.NewWindowRequested += (s,e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated) External(e.Uri);
            };
            w.DownloadStarting += (s,e) =>
            {
                string url = e.DownloadOperation.Uri;
                if (!url.StartsWith("blob:" + Origin, StringComparison.Ordinal)) { e.Cancel = true; return; }
#if SELFTEST
                e.Handled = true;
                e.ResultFilePath = Path.Combine(Program.Home, "self-test.ris");
#endif
            };
            w.WebMessageReceived += Receive;
#if PROBE
            await w.AddScriptToExecuteOnDocumentCreatedAsync(
                "window.__nativeProbe=[]; window.addEventListener('error', e => __nativeProbe.push(e.message || e.target.src || e.target.href),true);" +
                "window.addEventListener('securitypolicyviolation',e=>__nativeProbe.push(e.violatedDirective + ' ' + e.blockedURI));" +
                "window.addEventListener('unhandledrejection',e=>__nativeProbe.push(String(e.reason)));");
            w.NavigationCompleted += async (s,e) =>
            {
                try
                {
                    if (!e.IsSuccess) throw new Exception(e.WebErrorStatus.ToString());
                    await Task.Delay(1800);
                    string output = await w.ExecuteScriptAsync(
                        "JSON.stringify({full:!!window.XYS_FULL,width:innerWidth,height:innerHeight,errors:__nativeProbe,images:[...document.images].filter(i=>i.naturalWidth>0).length,text:document.body.innerText.slice(0,400)})");
                    using (var file = File.Create("probe.png"))
                        await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                    File.WriteAllText("test-result.txt", new JavaScriptSerializer().Deserialize<string>(output), Encoding.UTF8);
                    if (Translator.Available)
                    {
                        var sample = await translator.Batch("probe", new[] { "The drawdown at the observation well was less than 0.25 m after 72 hours of pumping." }, closing.Token, "abstract");
                        File.AppendAllText("test-result.txt", Environment.NewLine + "Translator: " + sample.Backend + " " + sample.Texts[0], Encoding.UTF8);
                    }
                }
                catch (Exception ex) { Program.Fail(ex); }
                BeginInvoke((Action)Close);
            };
#endif
            w.Navigate(Origin);
            view.Focus();
#if !SELFTEST && !PROBE
            // A bad startup document must not close the main window.
            try { await PdfWindow.OpenStartup(this, closing.Token); }
            catch (Exception ex)
            {
                if (!closing.IsCancellationRequested && !IsDisposed)
                {
                    Debug.WriteLine(ex);
                    MessageBox.Show(this, ex is InvalidDataException ? ex.Message :
                        "未能打开本机 PDF，请确认文件已下载到本机、存在且可读。",
                        "小研书 · 打开 PDF", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
#endif
        }
        catch (Exception ex) { if (!closing.IsCancellationRequested) { Program.Fail(ex); Close(); } }
    }

    private static bool IsTrustedPage(string url)
    {
        string page = url.Split('#','?')[0];
        return page == Origin || page == Origin + "index.html";
    }

    internal Task<string> ArchiveChat(string id, object entry, CancellationToken reader)
    {
        return archive.Archive(id,entry,message => {
            if (IsDisposed || view.IsDisposed || view.CoreWebView2 == null ||
                !IsTrustedPage(view.CoreWebView2.Source)) throw new InvalidOperationException();
            view.CoreWebView2.PostWebMessageAsJson(message);
        },closing.Token,reader);
    }

    // Short reading batches should run before background title translation.
    internal async void PdfPriority(PdfWindow reader, bool busy)
    {
        if (busy) busyReaders.Add(reader); else busyReaders.Remove(reader);
        int generation = ++priorityGeneration;
        bool active = busyReaders.Count > 0;
        if (!active) await Task.Delay(1000);
        if (generation != priorityGeneration || active == priorityPublished ||
            closing.IsCancellationRequested || IsDisposed || view.IsDisposed) return;
        try
        {
            priorityPublished = active;
            await view.CoreWebView2.ExecuteScriptAsync(
                "window.dispatchEvent(new CustomEvent('pdf-priority',{detail:{busy:" + (active ? "true" : "false") + "}}));");
        }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

#if SELFTEST
    internal void ForwardProbe(string raw)
    {
        if (!closing.IsCancellationRequested && !IsDisposed) view.CoreWebView2.PostWebMessageAsJson(raw);
    }
#endif

    internal static string Mime(string path)
    {
        switch (Path.GetExtension(path).ToLowerInvariant())
        {
            case ".html": return "text/html; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".js": case ".mjs": return "text/javascript; charset=utf-8";
            case ".json": return "application/json; charset=utf-8";
            case ".wasm": return "application/wasm";
            case ".ftl": return "text/plain; charset=utf-8";
            case ".bcmap": case ".pfb": return "application/octet-stream";
            case ".svg": return "image/svg+xml";
            case ".webp": return "image/webp";
            case ".avif": return "image/avif";
            case ".jpg": case ".jpeg": return "image/jpeg";
            case ".gif": return "image/gif";
            case ".png": return "image/png";
            case ".ico": return "image/x-icon";
            case ".woff": return "font/woff";
            case ".woff2": return "font/woff2";
            case ".ttf": return "font/ttf";
            case ".otf": return "font/otf";
            case ".md": case ".txt": return "text/plain; charset=utf-8";
            default: return "application/octet-stream";
        }
    }

    private static void External(string url)
    {
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.UserInfo != "" ||
            (uri.Scheme != "https" && uri.Scheme != "http") || uri.Host.Length == 0) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch { MessageBox.Show("无法打开默认浏览器，请复制链接后在浏览器中打开。", "小研书"); }
    }

    private static bool Allowed(string url, out Uri uri)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.Scheme != "https" ||
            !uri.IsDefaultPort || uri.UserInfo != "" || uri.Fragment != "") return false;
        if (uri.Host == "www.ebi.ac.uk")
            return uri.AbsolutePath == "/europepmc/webservices/rest/search" && uri.Query.Length < 1024 &&
                System.Text.RegularExpressions.Regex.IsMatch(Uri.UnescapeDataString(uri.Query.Replace("+", " ")),
                    @"\A\?query=DOI:""10\.\d{4,9}/[a-z0-9._()/-]{1,220}"" AND OPEN_ACCESS:Y AND HAS_PDF:Y&format=json&resultType=core&pageSize=1\z");
        return uri.AbsolutePath == "/works" &&
               (uri.Host == "api.openalex.org" || uri.Host == "api.crossref.org");
    }

    private async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (closing.IsCancellationRequested || !IsTrustedPage(e.Source)) return;
        try
        {
            var json = new JavaScriptSerializer { MaxJsonLength = Limit * 6, RecursionLimit = 10 };
            string raw = e.WebMessageAsJson;
            if (raw.Length > 1024 * 1024) return;
            var req = json.Deserialize<Dictionary<string, object>>(raw);
            object type, id, value;
            if (req == null || !req.TryGetValue("type", out type)) return;
#if SELFTEST
            if ((string)type == "test")
            {
                File.AppendAllText("test-result.txt", raw + Environment.NewLine, Encoding.UTF8);
                Environment.ExitCode = req["ok"].Equals(true) ? 0 : 2;
                BeginInvoke((Action)Close);
                return;
            }
#endif
            if (type as string == "capabilities")
            {
                req.TryGetValue("id", out id);
                view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {
                    type = "capabilities", id = id, ok = true, version = Program.ReleaseVersion,
                    translation = Translator.Available, pdfLayout = PdfLayoutEnabled, nativePdf = true
                }));
                return;
            }
            if (!req.TryGetValue("id", out id)) return;
            if (type as string == "chatReceipt")
            {
                if (IsTrustedPage(view.CoreWebView2.Source)) archive.Receipt(id as string,req);
                return;
            }
            if (type as string == "storageStatus" || type as string == "storageClear" || type as string == "storagePurge")
            {
                if (!(id is string) || !IsTrustedPage(view.CoreWebView2.Source)) return;
                req.TryGetValue("ticket", out value);
                var report = await Task.Run(() => storage.Run((string)type,id,value as string));
                if (!closing.IsCancellationRequested && IsTrustedPage(view.CoreWebView2.Source))
                    view.CoreWebView2.PostWebMessageAsJson(json.Serialize(report));
                return;
            }
            if (Updates.Accepts(type as string))
            {
                if (!(id is string) || !IsTrustedPage(view.CoreWebView2.Source)) return;
                var updateResult = updates.Handle(type as string,id,this);
                view.CoreWebView2.PostWebMessageAsJson(json.Serialize(updateResult));
                return;
            }
            if (ModelConnection.Accepts(type as string))
            {
                if (!(id is string || id is int || id is long) || !IsTrustedPage(view.CoreWebView2.Source)) return;
                string result = await Models.Dispatch(req, closing.Token);
                if (!closing.IsCancellationRequested && IsTrustedPage(view.CoreWebView2.Source))
                    view.CoreWebView2.PostWebMessageAsJson(result);
                return;
            }
            if (type as string == "translate")
            {
                string[] texts = null;
                string backend = "";
                string error = "";
                try
                {
                    req.TryGetValue("texts", out value);
                    object purpose;
                    bool detail = req.TryGetValue("purpose",out purpose) && purpose as string == "abstract";
                    var translated = await translator.Batch(id,Translator.Texts(value),closing.Token,detail ? "abstract" : "title");
                    texts = translated.Texts;
                    backend = translated.Backend;
                }
                catch (Exception ex) { error = ex.GetBaseException().Message; }
                if (!closing.IsCancellationRequested) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(
                    new { type = "translate", id = id, ok = texts != null, texts = texts ?? new string[0], backend = backend, error = error }));
                return;
            }
            if (type as string == "pdf")
            {
                string error = "";
                bool opened = false;
                try
                {
                    req.TryGetValue("url", out value);
                    object paper;
                    req.TryGetValue("paper", out paper);
                    opened = await PdfWindow.Open(this, value as string, closing.Token, paper);
                }
                catch (InvalidDataException ex) { error = ex.Message; }
                catch (OperationCanceledException) { error = "读取 PDF 超时，请稍后重试或在浏览器中查看。"; }
                catch (Exception ex) { Debug.WriteLine(ex); error = "未能读取 PDF，请检查文件或在浏览器中查看原文。"; }
                if (!closing.IsCancellationRequested) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(
                    new { type = "pdf", id = id, ok = error == "", cancelled = error == "" && !opened, error = error }));
                return;
            }
            if (type as string != "fetch" || !req.TryGetValue("url", out value)) return;
            Uri uri;
            int status = 403;
            string body = "";
            if (Allowed(value as string, out uri))
            {
                try
                {
                    using (var response = await client.GetAsync(uri, closing.Token))
                    {
                        status = (int)response.StatusCode;
                        body = await response.Content.ReadAsStringAsync();
                    }
                }
                catch (OperationCanceledException) { status = 408; }
                catch (Exception) { status = 0; }
            }
            if (closing.IsCancellationRequested) return;
            string reply = await Task.Run(() => json.Serialize(new { type = "fetch", id = id, ok = status >= 200 && status < 300, body = body, status = status }));
            if (!closing.IsCancellationRequested) view.CoreWebView2.PostWebMessageAsJson(reply);
        }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }
}
