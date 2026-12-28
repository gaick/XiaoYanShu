using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Input is validated before either local PDF.js or the bridge-free native viewer is started.
internal sealed partial class PdfWindow : Form
{
    private readonly WebView2 viewer = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false };
    private readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>();
    private readonly string location = "https://original.xiaoyanshu.invalid/" + Guid.NewGuid().ToString("N") + ".pdf";
    private readonly MemoryStream pdf;
    private readonly string documentName;
    private readonly int startPage;
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    private const long MaxPdf = 128L * 1024 * 1024;

    // A catalogue label can accompany an open request, never a local path.
    // The reader's identity is always computed from the actual PDF below.
    private sealed class PaperInfo
    {
        internal string Title = "", Doi = "", ExpectedHash = "";
        internal int Page = 1;
        internal PaperInfo(object value)
        {
            if (value == null) return;
            var fields = value as Dictionary<string,object>;
            if (fields == null) throw new InvalidDataException("论文信息无效。");
            object v;
            if (fields.TryGetValue("title",out v) && v is string)
            {
                string title=Regex.Replace(((string)v).Trim(),@"\s+"," ");
                if (!Regex.IsMatch(title,@"\A(?:[a-zA-Z]:[\\/]|[/\\]|file:)",RegexOptions.IgnoreCase))
                {
                    Title=title.Length>1200 ? title.Substring(0,Char.IsHighSurrogate(title[1199]) ? 1199 : 1200) : title;
                }
            }
            if (fields.TryGetValue("doi",out v) && v is string &&
                Regex.IsMatch((string)v,@"\A10\.[0-9]{4,9}/[^\s\x00-\x1f\x7f\\]{1,500}\z"))
                Doi=(string)v;
            if (fields.TryGetValue("startPage",out v) && v is int && (int)v>=1 && (int)v<=1000000)
                Page=(int)v;
            if (fields.TryGetValue("expectedHash",out v))
            {
                if (!(v is string) || ((string)v!="" && !Regex.IsMatch((string)v,@"\A[a-f0-9]{64}\z")))
                    throw new InvalidDataException("该 PDF 与对话中的文件不一致，请选择当时使用的原文件。");
                ExpectedHash=(string)v;
            }
        }
    }

    private PdfWindow(MemoryStream content, string name, int page = 1)
    {
        pdf = content;
        documentName = name;
        startPage = page;
        Text = "小研书 " + Program.ReleaseVersion + " · " + name;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(480,420);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        double scale;
        using (var graphics=CreateGraphics()) scale=graphics.DpiX/96.0;
        Size = new Size(Math.Min((int)(1450*scale),area.Width-36), Math.Min((int)(980*scale),area.Height-36));
        Controls.Add(viewer);
        FormClosed += (s,e) => { lifetime.Cancel(); ready.TrySetResult(false); pdf.Dispose(); };
#if SELFTEST || PROBE
        ShowInTaskbar = false;
        Opacity = 0;
#endif
    }

    // Separate from Open(): a web message can request a picker or a public URL,
    // but it cannot supply a local path or choose a command-line argument.
    internal static async Task OpenStartup(ReaderWindow owner, CancellationToken token)
    {
        string[] args = Environment.GetCommandLineArgs();
        if (args.Length < 2) return;
        int page = 1;
        if (args.Length > 3 || (args.Length == 3 &&
            (!Int32.TryParse(args[2], System.Globalization.NumberStyles.None,
                System.Globalization.CultureInfo.InvariantCulture, out page) || page < 1)))
            throw new InvalidDataException("一次只能打开一份本机 PDF，可在路径后加一个从 1 开始的页码。");

        string path = args[1].Replace('/', '\\');
        const string localOnly = "请使用本机磁盘上已下载的 PDF 文件，不支持网络路径或文件链接。";
        if (String.IsNullOrWhiteSpace(path) || path.StartsWith("\\", StringComparison.Ordinal) ||
            !String.Equals(Path.GetExtension(path), ".pdf", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException(localOnly);
        if (!Path.IsPathRooted(path)) path = Path.Combine(Environment.CurrentDirectory, path);
        if (path.Length < 4 || path[1] != ':' || path[2] != '\\' || path.IndexOf(':', 2) >= 0 ||
            !((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z')))
            throw new InvalidDataException(localOnly);
        DriveType kind = new DriveInfo(path.Substring(0, 3)).DriveType;
        if (kind != DriveType.Fixed && kind != DriveType.Removable && kind != DriveType.CDRom && kind != DriveType.Ram)
            throw new InvalidDataException(localOnly);
        path = Path.GetFullPath(path);
        // Check each component before descending through a possible network link.
        string current = Path.GetPathRoot(path);
        foreach (string part in path.Substring(current.Length).Split('\\'))
        {
            current = Path.Combine(current, part);
            if ((File.GetAttributes(current) & (FileAttributes.ReparsePoint | FileAttributes.Offline)) != 0)
                throw new InvalidDataException(localOnly);
        }
        await OpenFile(owner, path, page, token);
    }

    private static async Task<bool> OpenFile(ReaderWindow owner, string path, int page, CancellationToken token, PaperInfo paper = null)
    {
        if (!String.Equals(Path.GetExtension(path), ".pdf", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("请选择 PDF 文档。");
        MemoryStream data;
        using (var input = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,65536,true))
            data = await VerifyPdf(input,input.Length,token);
        return await ShowDocument(owner, data, Path.GetFileName(path), page, token, paper);
    }

    internal static async Task<bool> Open(ReaderWindow owner, string url, CancellationToken token, object info = null)
    {
        await Task.Yield();  // Native dialog must be shown outside the WebView2 event.
        token.ThrowIfCancellationRequested();
        var paper = new PaperInfo(info);
        string name = "paper.pdf";
        MemoryStream data;
        if (String.IsNullOrWhiteSpace(url))
        {
            string path;
#if SELFTEST || PROBE
            path = Path.GetFullPath("test.pdf");
            if (!File.Exists(path)) return false;
#else
            using (var dialog = new OpenFileDialog { Title = "选择本地论文 PDF", Filter = "PDF 文档 (*.pdf)|*.pdf", CheckFileExists = true, RestoreDirectory = true, Multiselect = false })
            {
                if (dialog.ShowDialog(owner) != DialogResult.OK) return false;
                path = dialog.FileName;
            }
#endif
            return await OpenFile(owner, path, paper.Page, token, paper);
        }
        else
        {
            Uri link;
            if (Uri.TryCreate(url,UriKind.Absolute,out link))
            {
                var leaf = link.Segments.LastOrDefault();
                if (!String.IsNullOrWhiteSpace(leaf) && leaf.Length < 150 && !leaf.EndsWith("/"))
                {
                    var title = Uri.UnescapeDataString(leaf);
                    if (!title.Any(c=>Char.IsControl(c) || Path.GetInvalidFileNameChars().Contains(c)))
                        name = title.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase) ? title : title+".pdf";
                }
            }
            using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(token))
            {
                timeout.CancelAfter(TimeSpan.FromSeconds(42));
                try { data = await Download(url,timeout.Token); }
                catch (HttpRequestException) { throw new InvalidDataException("连接论文来源失败。"); }
                catch (IOException) { throw new InvalidDataException("下载 PDF 时连接中断。"); }
            }
        }
        return await ShowDocument(owner, data, name, paper.Page, token, paper);
    }

    private static async Task<bool> ShowDocument(ReaderWindow owner, MemoryStream data, string name, int page, CancellationToken token, PaperInfo paper)
    {
        token.ThrowIfCancellationRequested();
        string hash = await Task.Run(() => {
            using (var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(data.GetBuffer(),0,(int)data.Length)).Replace("-","").ToLowerInvariant();
        },token);
        token.ThrowIfCancellationRequested();
        if (paper != null && paper.ExpectedHash != "" && hash != paper.ExpectedHash)
        {
            data.Dispose();
            throw new InvalidDataException("该 PDF 与对话中的文件不一致，请选择当时使用的原文件。");
        }
        var form = new PdfWindow(data,name,page);
        try
        {
            form.Show(owner);
#if PDF_LAYOUT
            bool opened = owner.PdfLayoutEnabled ? await form.DisplayReader(owner,token,hash,paper) : await form.Display(token);
#else
            bool opened = await form.Display(token);
#endif
            if (!opened && !form.IsDisposed) form.Close();
            return opened;
        }
        catch { if (!form.IsDisposed) form.Close(); throw; }
    }

    private static bool PublicAddress(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip)) return false;
        var b = ip.GetAddressBytes();
        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
            return (b[0] & 0xe0) == 0x20 && !ip.IsIPv6LinkLocal && !ip.IsIPv6SiteLocal;
        if (ip.AddressFamily != AddressFamily.InterNetwork) return false;
        return b[0] > 0 && b[0] < 224 && b[0] != 10 && b[0] != 127 &&
            !(b[0] == 169 && b[1] == 254) && !(b[0] == 192 && b[1] == 168) &&
            !(b[0] == 172 && b[1] >= 16 && b[1] <= 31) && !(b[0] == 100 && b[1] >= 64 && b[1] <= 127) &&
            !(b[0] == 198 && (b[1] == 18 || b[1] == 19));
    }

    private static async Task<MemoryStream> Download(string url, CancellationToken token)
    {
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri)) throw new InvalidDataException("PDF 地址无效。");
        using (var net = new HttpClient(new HttpClientHandler
        {
            UseProxy = true, UseCookies = false, AllowAutoRedirect = false, UseDefaultCredentials = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        }))
        {
            net.DefaultRequestHeaders.UserAgent.ParseAdd("XiaoYanShu/" + Program.ReleaseVersion + " (Personal research reader)");
            net.DefaultRequestHeaders.Accept.ParseAdd("application/pdf, application/octet-stream;q=0.8");
            for (int step=0; step<7; step++)
            {
                if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo != "" || uri.IsLoopback ||
                    uri.HostNameType != UriHostNameType.Dns || !uri.Host.Contains(".") || uri.Host.EndsWith(".local",StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("仅支持公开的 HTTPS 论文地址。");
                var addresses = await Dns.GetHostAddressesAsync(uri.IdnHost).ConfigureAwait(false);
                if (addresses.Length == 0 || !addresses.All(PublicAddress))
                    throw new InvalidDataException("仅支持公开的 HTTPS 论文地址。");
                using (var response = await net.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,token).ConfigureAwait(false))
                {
                    var status = (int)response.StatusCode;
                    var to = response.Headers.Location;
                    if (status >= 300 && status < 400 && to != null) { uri = new Uri(uri, to); continue; }
                    if (status==401 || status==403 || status==407)
                        throw new InvalidDataException("来源网站限制了直接访问。");
                    if (status==429)
                        throw new InvalidDataException("来源网站请求过多，请稍后重试。");
                    if ((status==408 || status==500 || status==502 || status==503 || status==504) && response.Headers.RetryAfter==null)
                        throw new InvalidDataException("来源网站暂时无响应。");
                    if (!response.IsSuccessStatusCode)
                        throw new InvalidDataException("当前链接未提供可直接读取的公开 PDF，请在浏览器中查看。");
                    var content = response.Content;
                    using (var stream = await content.ReadAsStreamAsync().ConfigureAwait(false))
                    using (token.Register(() => stream.Dispose()))
                        return await VerifyPdf(stream,content.Headers.ContentLength,token,true).ConfigureAwait(false);
                }
            }
        }
        throw new InvalidDataException("链接跳转过多，请在浏览器中查看。");
    }

    // Even HTTP 200 and a PDF content type can hide a challenge/landing page.
    // Never display, persist, or execute its HTML in the local reader.
    private static InvalidDataException NonPdf(MemoryStream data, bool online)
    {
        if (online)
        {
            string prefix = Encoding.ASCII.GetString(data.GetBuffer(),0,(int)Math.Min(8192,data.Length)).ToLowerInvariant();
            if (prefix.Contains("bot verification") || prefix.Contains("recaptcha") || prefix.Contains("cf-chl-") ||
                prefix.Contains("verify you are human") || prefix.Contains("verifying you are human"))
                return new InvalidDataException("来源网站要求浏览器验证。");
            if (prefix.Contains("<html") || prefix.Contains("<!doctype html"))
                return new InvalidDataException("来源网站返回了网页。");
        }
        return new InvalidDataException("不是可直接打开的 PDF，请检查文件或在浏览器中查看。");
    }

    private static async Task<MemoryStream> VerifyPdf(Stream source, long? size, CancellationToken token, bool online=false)
    {
        if (size > MaxPdf) throw new InvalidDataException("PDF 超过 128 MB，请使用外部阅读器。");
        MemoryStream data = new MemoryStream((int)Math.Min(size ?? 65536,16*1024*1024));
        byte[] buffer = new byte[65536];
        int length;
        while ((length = await source.ReadAsync(buffer,0,buffer.Length,token).ConfigureAwait(false)) > 0)
        {
            if (data.Length + length > MaxPdf) throw new InvalidDataException("PDF 超过 128 MB，请使用外部阅读器。");
            data.Write(buffer,0,length);
            if (data.Length >= (online ? 8192 : 5) && Encoding.ASCII.GetString(data.GetBuffer(),0,5) != "%PDF-")
                throw NonPdf(data,online);
        }
        int len=(int)data.Length, tail=Math.Min(len,65536);
        if (len<5 || Encoding.ASCII.GetString(data.GetBuffer(),0,5) != "%PDF-") throw NonPdf(data,online);
        if (len < 50 || !Encoding.ASCII.GetString(data.GetBuffer(),len-tail,tail).Contains("%%EOF"))
            throw new InvalidDataException("PDF 不完整，请检查文件或在浏览器中查看。");
        data.Position = 0;
        return data;
    }

    private async Task<bool> Display(CancellationToken token)
    {
        var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,"PdfProfile"));
        if (IsDisposed) return false;
        var options = env.CreateCoreWebView2ControllerOptions();
        options.IsInPrivateModeEnabled = true;
        await viewer.EnsureCoreWebView2Async(env,options);
        if (IsDisposed) return false;
        var web = viewer.CoreWebView2;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsWebMessageEnabled = false;
        web.Settings.IsScriptEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.HiddenPdfToolbarItems = CoreWebView2PdfToolbarItems.None;
        web.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
        web.NewWindowRequested += (s,e) => e.Handled = true;
        web.NavigationStarting += (s,e) => e.Cancel = e.Uri.Split('#')[0] != location;
        web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
        web.WebResourceRequested += (s,e) =>
        {
            if (e.Request.Uri.Split('#')[0] == location)
            {
                var stream = new MemoryStream(pdf.GetBuffer(),0,(int)pdf.Length,false);
                e.Response = env.CreateWebResourceResponse(stream,200,"OK",
                    "Content-Type: application/pdf\r\nContent-Length: " + pdf.Length + "\r\nContent-Disposition: inline; filename=\"paper.pdf\"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            }
            else if (e.Request.Uri.StartsWith("https:",StringComparison.OrdinalIgnoreCase) || e.Request.Uri.StartsWith("http:",StringComparison.OrdinalIgnoreCase) || e.Request.Uri.StartsWith("file:",StringComparison.OrdinalIgnoreCase))
                e.Response = env.CreateWebResourceResponse(null,403,"Forbidden","Cache-Control: no-store");
        };
        web.NavigationCompleted += (s,e) => {
            if (e.IsSuccess) ready.TrySetResult(true);
            else ready.TrySetException(new InvalidDataException("阅读器无法载入此 PDF，请在浏览器中查看。"));
        };
        web.Navigate(startPage > 1 ? location + "#page=" + startPage : location);
        viewer.Focus();
        if (await Task.WhenAny(ready.Task,Task.Delay(18000,token)) != ready.Task) throw new TimeoutException();
        bool ok = await ready.Task;
#if SELFTEST || PROBE
        if (ok)
        {
            await Task.Delay(2200);
            using (var file=File.Create("pdf-probe.png")) await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
            Close();
        }
#endif
        return ok;
    }
}
