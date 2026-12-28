using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

// All roots are native constants. Web content can ask for totals or confirm the
// last scan, never supply a path, glob or a bundle name. Profiles are read only.
internal sealed class Storage
{
    private readonly string home, current;
    private readonly object gate = new object();
    private HashSet<string> approved = new HashSet<string>();
    private string ticket;
    private DateTime expires;
    private static readonly Regex Version = new Regex(@"\A[A-F0-9]{20}\z");
    private static readonly Regex Temp = new Regex(@"\A[a-f0-9]{32}\.pdf\z");
    private static readonly Regex Component = new Regex(
        @"\A(?:\.ready|LICENSE\.txt|(?:worker|pdf_layout|term_engine|model_client)\.py|(?:supplement|terms)\.tsv|" +
        @"(?:libcrypto-3|libffi-8|libssl-3|python\d+|sqlite3|vcruntime140(?:_1)?)\.dll|[\w-]+\.pyd|" +
        @"python(?:w?\.exe|\d+\.(?:zip|_pth)|\.cat)|licenses/[^/]+\.(?:txt|md)|" +
        @"translate-en_zh-1_9/(?:metadata\.json|README\.md|sentencepiece\.model|model/(?:shared_vocabulary\.json|model\.bin|config\.json))|" +
        @"hy/(?:HyWorker\.exe|Hy-MT2-[\w.-]+\.gguf|licenses/[^/]+\.(?:md|txt))|hy-cache/[\w./-]+\.dll|" +
        @"lib/(?:ctranslate2|fitz|pymupdf|pypdfium2(?:_cfg|_cli|_raw)?|sentencepiece)(?:-[\d.]+\.dist-info)?/" +
        @"(?:[\w./+-]+\.(?:py|pyc|pyd|dll|md|typed|ijg|json)|(?:licenses/[\w./+-]+|entry_points|top_level)\.txt|" +
        @"(?:licenses/)?(?:METADATA|COPYING|LICENSE|WHEEL|RECORD|INSTALLER|REQUESTED)))\z",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    internal Storage(string path, string active) { home=Path.GetFullPath(path); current=active; }

    private static bool Plain(FileSystemInfo item)
    {
        item.Refresh();
        return item.Exists && (item.Attributes & FileAttributes.ReparsePoint)==0;
    }
    // Do not use SearchOption.AllDirectories, which would follow junctions.
    private static long Walk(DirectoryInfo dir, bool bundle, bool checkLocks, string prefix="")
    {
        if (!Plain(dir)) throw new IOException();
        long size=0;
        foreach (var item in dir.GetFileSystemInfos())
        {
            if (!Plain(item)) throw new IOException();
            var child=item as DirectoryInfo;
            if (child!=null)
            {
                size+=Walk(child,bundle,checkLocks,prefix+child.Name+"/");
                continue;
            }
            var file=(FileInfo)item;
            if (bundle && !Component.IsMatch(prefix+file.Name)) throw new IOException();
            if (checkLocks)
            {
                if (file.IsReadOnly) throw new IOException();
                using (file.Open(FileMode.Open, FileAccess.Read, FileShare.None)) {}
            }
            size+=file.Length;
        }
        return size;
    }
    private long Database(string name)
    {
        try
        {
            var d=new DirectoryInfo(home);
            foreach (var part in new[]{name,"EBWebView","Default","IndexedDB"})
            {
                d=new DirectoryInfo(Path.Combine(d.FullName,part));
                if(!Plain(d))return 0;
            }
            return Walk(d,false,false);
        }
        catch (IOException) { return -1; }
        catch (UnauthorizedAccessException) { return -1; }
    }
    private static long Inspect(DirectoryInfo dir, bool deleting)
    {
        if(!Plain(dir) || !Version.IsMatch(dir.Name))throw new IOException();
        var marker=new FileInfo(Path.Combine(dir.FullName,".ready"));
        if(!Plain(marker) || marker.Length>64 || File.ReadAllText(marker.FullName).Trim()!=dir.Name)
            throw new IOException();
        foreach(var part in new[]{"worker.py","python.exe","translate-en_zh-1_9/model/model.bin"})
            if(!File.Exists(Path.Combine(dir.FullName,part)))throw new IOException();
        return Walk(dir,true,deleting);
    }
    private static bool IsRunning(string dir)
    {
        foreach(string name in new[]{"python","pythonw","HyWorker"})
            foreach(var proc in Process.GetProcessesByName(name))
                using(proc)
                {
                    try { if(proc.MainModule.FileName.StartsWith(dir+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))return true; }
                    catch(System.ComponentModel.Win32Exception) {}
                    catch(InvalidOperationException) {}
                }
        return false;
    }
    private static void RemoveBundle(DirectoryInfo dir)
    {
        if (IsRunning(dir.FullName))throw new IOException();
        Inspect(dir,true);
        // Rename before deleting anything so an interrupted cleanup can never
        // leave a partially removed directory marked as ready for translation.
        string temp=Path.Combine(dir.Parent.FullName,"discard-"+Guid.NewGuid().ToString("N"));
        Directory.Move(dir.FullName,temp);
        var isolated=new DirectoryInfo(temp);
        try { Walk(isolated,true,true); }
        catch { Directory.Move(temp,dir.FullName); throw; }
        Directory.Delete(temp,true);
    }
    internal object Run(string type,object id,string token)
    {
        lock(gate)
        {
            try
            {
                bool purge=type=="storagePurge",clear=type=="storageClear";
                if(!Plain(new DirectoryInfo(home)))throw new IOException();
                if(!purge&&!clear&&type!="storageStatus")throw new IOException();
                if((purge||clear)&&(ticket==null || ticket!=token||expires<DateTime.UtcNow))throw new IOException();
                ticket=null;
                var next=new HashSet<string>();
                long temp=0, engines=0, other=0, freed=0;
                int skipped=0;
                var work=new DirectoryInfo(Path.Combine(home,"PdfWork"));
                if(Plain(work))foreach(var file in work.GetFiles())
                {
                    try
                    {
                        if (!Temp.IsMatch(file.Name)||!Plain(file)||file.LastWriteTimeUtc>DateTime.UtcNow.AddDays(-1))continue;
                        long size=file.Length;
                        if(clear&&approved.Contains(file.Name))
                        {
                            file.Delete(); freed+=size; continue;
                        }
                        next.Add(file.Name); temp+=size;
                    }
                    catch(IOException){skipped++;}
                    catch(UnauthorizedAccessException){skipped++;}
                }
                var root=new DirectoryInfo(Path.Combine(home,"Translate"));
                if(Plain(root))foreach(var dir in root.GetDirectories())
                {
                    if(!Plain(dir)||!Version.IsMatch(dir.Name))continue;
                    try
                    {
                        if(!Version.IsMatch(current)||String.Equals(dir.Name,current,StringComparison.OrdinalIgnoreCase))
                        { engines+=Walk(dir,false,false); continue; }
                        long size=Inspect(dir,false);
                        if(purge&&approved.Contains(dir.Name))
                        {
                            try { RemoveBundle(dir); freed+=size; continue; }
                            catch(IOException){skipped++;}
                            catch(UnauthorizedAccessException){skipped++;}
                        }
                        next.Add(dir.Name);other+=size;
                    }
                    catch(IOException){skipped++;}
                    catch(UnauthorizedAccessException){skipped++;}
                }
                approved=next;
                ticket=Guid.NewGuid().ToString("N");
                expires=DateTime.UtcNow.AddMinutes(10);
                return new {type,id,ok=true,ticket,temp,engines,other,freed,skipped,
                    count=next.Count(n=>Version.IsMatch(n)),pdf=Database("PdfReaderProfile"),reading=Database("Profile")};
            }
            catch(Exception)
            {
                return new {type,id,ok=false,error="无法完成操作，请关闭其他版本的小研书后重新统计。"};
            }
        }
    }
}
