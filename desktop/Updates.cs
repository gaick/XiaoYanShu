using System;
using System.Collections;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// The renderer can request actions but cannot choose a path, version, URL or digest.
internal sealed class Updates : IDisposable
{
    internal const string Latest = "https://api.github.com/repos/gaick/XiaoYanShu/releases/latest";
#if HYBRID
    internal const string Package = "XiaoYanShu-Windows-x64-Full.exe";
#else
    internal const string Package = "XiaoYanShu-Windows-x64-Lite.exe";
#endif
    private readonly HttpClient http;
    private CancellationTokenSource stop;
    private string state="idle", message="", file;
    private long received;
    private bool disposed;
    internal sealed class Release { public string version, url, sha; public long size; }
    private Release release;
    public Updates()
    {
        http=new HttpClient(new HttpClientHandler {AllowAutoRedirect=false, UseCookies=false});
        http.Timeout=TimeSpan.FromSeconds(30);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("XiaoYanShu/"+Program.ReleaseVersion);
    }
    public static bool Accepts(string type)
    {
        return type=="updateCheck" || type=="updateStatus" || type=="updateDownload" ||
               type=="updateInstall" || type=="updateCancel";
    }
    internal static Release Parse(string json, string current)
    {
        var root=(IDictionary)new JavaScriptSerializer {MaxJsonLength=1048576}.DeserializeObject(json);
        string tag=root["tag_name"] as string;
        if (!Regex.IsMatch(tag??"", @"\Av\d{1,6}\.\d{1,6}\.\d{1,6}\z") ||
            !false.Equals(root["draft"]) || !false.Equals(root["prerelease"]))
            throw new InvalidDataException("未获取到有效的稳定版信息。");
        string version=tag.Substring(1);
        if(new Version(version)<=new Version(current))return new Release {version=version};
        string url="https://github.com/gaick/XiaoYanShu/releases/download/"+tag+"/"+Package;
        foreach (IDictionary a in (IEnumerable)root["assets"])
        {
            string digest=a["digest"] as string;
            long size=Convert.ToInt64(a["size"]);
            if (a["name"] as string==Package && a["browser_download_url"] as string==url &&
                a["state"] as string=="uploaded" && size>0 && size<=1073741824 &&
                Regex.IsMatch(digest??"", @"\Asha256:[0-9a-f]{64}\z"))
                return new Release {version=version, url=url, sha=digest.Substring(7), size=size};
        }
        throw new InvalidDataException("新版本暂缺当前版本的安装包或 SHA-256 校验值。");
    }
    internal static bool Allowed(Uri u)
    {
        return u.IsAbsoluteUri && u.Scheme=="https" && u.IsDefaultPort && u.UserInfo=="" &&
          (u.Host=="release-assets.githubusercontent.com" || u.Host=="objects.githubusercontent.com");
    }
    private async Task<HttpResponseMessage> Open(string url, CancellationToken token)
    {
        var response=await http.GetAsync(url,HttpCompletionOption.ResponseHeadersRead,token).ConfigureAwait(false);
        if(url!=Latest && (int)response.StatusCode>=300 && (int)response.StatusCode<400)
        {
            var next=response.Headers.Location;
            response.Dispose();
            if(next==null||!Allowed(next))throw new InvalidDataException("下载地址异常，更新已停止。");
            response=await http.GetAsync(next,HttpCompletionOption.ResponseHeadersRead,token).ConfigureAwait(false);
        }
        if((int)response.StatusCode!=200)
        {
            int code=(int)response.StatusCode;
            response.Dispose();
            throw new InvalidDataException("GitHub 暂时不可用（HTTP "+code+"），请稍后重试。");
        }
        return response;
    }
    private async Task<Release> Check(CancellationToken token)
    {
        using(var response=await Open(Latest,token).ConfigureAwait(false))
        using(var stream=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
        using(token.Register(stream.Dispose))
        using(var body=new MemoryStream())
        {
            byte[] bytes=new byte[16384];
            int n;
            while((n=await stream.ReadAsync(bytes,0,bytes.Length,token).ConfigureAwait(false))>0)
            {
                if(body.Length+n>1048576)throw new InvalidDataException("版本信息过大。");
                body.Write(bytes,0,n);
            }
            return Parse(Encoding.UTF8.GetString(body.ToArray()),Program.ReleaseVersion);
        }
    }
    internal static void Verify(string path,Release target)
    {
        using(var input=File.OpenRead(path))
        using(var sha=SHA256.Create())
        {
            if(input.Length!=target.size ||
               BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant()!=target.sha)
                throw new InvalidDataException("文件校验失败，已停止安装。");
        }
        if(AssemblyName.GetAssemblyName(path).Version.ToString(3)!=target.version)
            throw new InvalidDataException("安装包版本不匹配。");
    }
    private async Task Fetch(Release target,string path,CancellationToken token)
    {
        using(var response=await Open(target.url,token).ConfigureAwait(false))
        using(var input=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
        using(token.Register(input.Dispose))
        using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None,131072,true))
        {
            var bytes=new byte[131072];
            int n;
            while((n=await input.ReadAsync(bytes,0,bytes.Length,token).ConfigureAwait(false))>0)
            {
                if(output.Length+n>target.size)throw new InvalidDataException("安装包大小不符。");
                await output.WriteAsync(bytes,0,n,token).ConfigureAwait(false);
                Interlocked.Add(ref received,n);
            }
        }
        Verify(path,target);
    }
    private void Cleanup()
    {
        if(file!=null){try{File.Delete(file);}catch{} file=null;}
    }
    // Same directory and volume. Keep the previous binary for manual rollback.
    internal static void Replace(string exe,string staged,Action<string> launch)
    {
        string backup=exe+"."+Program.ReleaseVersion+"."+Guid.NewGuid().ToString("N").Substring(0,8)+".bak";
        File.Move(exe,backup);
        try
        {
            File.Move(staged,exe);
            try{launch(exe);}catch{File.Move(exe,staged);throw;}
        }
        catch{if(!File.Exists(exe))File.Move(backup,exe);throw;}
    }
    private async void Run(string action,Form owner)
    {
        message="";
        var cts=stop=new CancellationTokenSource();
        cts.CancelAfter(TimeSpan.FromSeconds(action=="updateCheck"?25:1800));
        var token=cts.Token;
        try
        {
            if(action=="updateCheck")
            {
                state="checking";release=null; received=0;
                release=await Check(token);
                state=release.url==null?"current":"available";
            }
            else if(action=="updateDownload")
            {
                state="downloading";received=0;
                string part=file=Path.Combine(Path.GetDirectoryName(Application.ExecutablePath),
                    ".xys-"+Guid.NewGuid().ToString("N")+".part");
                await Task.Run(()=>Fetch(release,part,token));
                token.ThrowIfCancellationRequested();
                state="ready";
            }
            else
            {
                state="installing";
                string staged=file;
                await Task.Run(()=>Verify(staged,release));
                token.ThrowIfCancellationRequested();
                Replace(Application.ExecutablePath,staged,path=>{
                    var p=Process.Start(new ProcessStartInfo(path){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(path)});
                    if(p==null)throw new IOException();
                    p.Dispose();
                });
                file=null;state="installed";
                owner.BeginInvoke((Action)owner.Close);
            }
        }
        catch(Exception ex)
        {
            Cleanup();
            bool cancelled=state=="cancelling";
            state=cancelled?"available":"error";
            message=cancelled?"":ex is InvalidDataException ? ex.Message :
                token.IsCancellationRequested?"请求超时，请稍后重试。" :
                ex is UnauthorizedAccessException || action=="updateInstall" ?
                "无法替换程序，请关闭其他实例，并将 EXE 放在可写目录后重试。" :
                "更新失败，请检查 GitHub 连接和磁盘空间后重试。";
        }
        finally{if(disposed)Cleanup();cts.Dispose();stop=null;}
    }
    public object Handle(string type, object id,Form owner)
    {
        if(!disposed && stop==null)
        {
            if(type=="updateCheck"&&state!="ready"&&state!="installed" ||
               type=="updateDownload"&&state=="available" ||
               type=="updateInstall"&&state=="ready") Run(type,owner);
        }
        else if(type=="updateCancel" && state=="downloading" && stop!=null)
        {
            state="cancelling";stop.Cancel();
        }
        return new {id,type,ok=true,state,message,version=release==null?"":release.version,
          size=release==null?0:release.size, received=Interlocked.Read(ref received)};
    }
    public void Dispose()
    {
        disposed=true;
        if(stop!=null)stop.Cancel();
        http.Dispose();
        Cleanup();
    }
}
