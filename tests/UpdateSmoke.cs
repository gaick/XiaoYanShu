// Compile with desktop/Updates.cs. All migration tests operate only on disposable copies.
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;
using System.Reflection;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Threading;
[assembly:AssemblyVersion("0.12.0.0")]
internal class Program
{
    internal const string ReleaseVersion="0.10.0";
    static void Must(bool v) { if(!v)throw new Exception("unexpected updater result"); }
    public static void Main(string[] args)
    {
        string home=Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string exe=Path.Combine(home,"copy.exe");
        string staged=Path.Combine(home,"new.part");
        if(args.Length>0&&args[0]=="--live"){
            ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
            using(var s=new Updates()){
                s.Handle("updateCheck","1",null);
                for(int i=0;i<150;i++){
                    Thread.Sleep(200);
                    string json=new JavaScriptSerializer().Serialize(s.Handle("updateStatus","2",null));
                    if(json.Contains("\"checking\""))continue;
                    Console.WriteLine(json);
                    Must(json.Contains("\"current\"")||json.Contains("\"available\""));
                    return;
                }
                throw new TimeoutException();
            }
        }
        File.Copy(Assembly.GetExecutingAssembly().Location,staged);
        byte[] b=File.ReadAllBytes(staged);
        string sha;
        using(var h=SHA256.Create())sha=BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant();
        string json1=new JavaScriptSerializer().Serialize(new {tag_name="v0.12.0",draft=false,prerelease=false,assets=new[]{
          new{name=Updates.Package,size=b.Length,digest="sha256:"+sha,state="uploaded",browser_download_url="https://github.com/gaick/XiaoYanShu/releases/download/v0.12.0/"+Updates.Package}}});
        var target=Updates.Parse(json1,ReleaseVersion);
        Must(target.version=="0.12.0");
        Must(Updates.Parse(json1,"0.12.0").url==null);
        Must(!Updates.Allowed(new Uri("https://evil.invalid/test")) && !Updates.Allowed(new Uri("http://objects.githubusercontent.com/")));
        Must(Updates.Allowed(new Uri("https://release-assets.githubusercontent.com/example?x=y")));
        foreach(string broken in new[]{json1.Replace("https://github.com/","https://evil.invalid/"),json1.Replace("sha256:",""),json1.Replace("v0.12.0","v0.12.0-beta")}){
            try{Updates.Parse(broken,ReleaseVersion);Must(false);}catch(InvalidDataException){}
        }
        Updates.Verify(staged,target);
        File.WriteAllText(exe,"old");
        try{Updates.Replace(exe,staged,x=>{throw new IOException();});Must(false);}catch(IOException){}
        Must(File.ReadAllText(exe)=="old");
        Updates.Replace(exe,staged,x=>Updates.Verify(x,target));
        Must(File.ReadAllText(Directory.GetFiles(home,"copy.exe.*.bak")[0])=="old");
        File.AppendAllText(exe,"bad");
        try{Updates.Verify(exe,target);Must(false);}catch(InvalidDataException){}
        if(args.Length>0&&args[0]=="--running"&&Path.GetFileName(Assembly.GetExecutingAssembly().Location)=="UpdateSmoke.exe"){
            string running=Assembly.GetExecutingAssembly().Location;
            File.Copy(running,staged);
            Updates.Replace(running,staged,x=>Updates.Verify(x,target));
            Console.WriteLine("PASS replacing currently running test executable");
        }
        Console.WriteLine("PASS release selection, downgrade prevention, redirect scope, SHA-256, atomic swap and rollback");
    }
}
