// Local Hy-MT2 translation process for 小研书. The sole public channel is UTF-8 JSONL.
// Inference follows the Sdcb.HyMT2Sharp Apache-2.0 API example. See licenses/.
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Globalization;
using Sdcb.HyMT2Sharp.Backends;
using Sdcb.HyMT2Sharp.Model;

internal sealed class Worker : IDisposable
{
    readonly string path;
    readonly int threads;
    HunyuanDenseModel? model;
    bool gpu;
    string backend="none";
    static readonly Regex DecimalValue = new(@"(?<![\d.])\d+\.\d+(?!\d)", RegexOptions.CultureInvariant);
    static readonly Regex Whitespace = new(@"\s+");
    static readonly Regex Boundary = new(@"(?<=[!?。！？])\s+|(?<!\bet al\.)(?<!\bDr\.)(?<!\bEq\.)(?<!\bFig\.)(?<!\bi\.e\.)(?<!\be\.g\.)(?<!\b[A-Z]\.)(?<=\.)\s+(?=[A-Z0-9(])");
    static readonly Regex English = new(@"[a-zA-Z]{2}");
    static readonly Regex Chinese = new(@"[\u3400-\u9fff]");
    static readonly Regex Prefix = new(@"^(?:翻译结果|翻译后的结果|译文|翻译|中文译文|中文翻译|简体中文翻译|Translation)\s*[:：]\s*");
    static string Plain(string t) => Whitespace.Replace(t.Replace("<|", "＜|").Replace("|>", "|＞")," ").Trim();
    internal Worker(string modelPath,string mode,int cpu)
    {
        path=Path.GetFullPath(modelPath);
        threads=Math.Clamp(cpu,1,16);
        gpu=mode!="cpu";
    }

    public void Dispose()
    {
        var old=model;
        model=null;
        try{old?.Dispose();}catch{ }
        backend="none";
    }

    void Start()
    {
        if(model!=null)return;
        if(!File.Exists(path))throw new FileNotFoundException("缺少本地精译模型。");
        var engine=BackendFactory.Create(gpu?"auto":"cpu");
        try {
            model=new HunyuanDenseModel(path,threads:threads,backend:engine);
            backend=engine is null?"cpu":"vulkan";
            gpu=engine is not null;
        }catch{
            try{engine?.Dispose();}catch{ }
            throw;
        }
    }

    static string Prompt(string text,List<(string en,string zh)> terms)
    {
        var prompt=new StringBuilder();
        foreach(var (en,zh) in terms)
        {
            if(!text.Contains(en,StringComparison.OrdinalIgnoreCase))continue;
            if(prompt.Length==0)prompt.Append("参考下面的翻译：\n");
            prompt.Append(en).Append(" 翻译成 ").Append(zh).Append('\n');
            if(prompt.Length>=650)break;
        }
        if(prompt.Length>0)prompt.Append('\n');
        return prompt.Append("将以下文本翻译为中文，注意只需要输出翻译后的结果，不要额外解释：\n\n").Append(text).ToString();
    }

    string Generate(string text,List<(string en,string zh)> terms)
    {
        var m=model!;
        string user=Prompt(text,terms);
        var input=m.Tokenizer.Encode(ChatTemplate.RenderHunyuanDense([new ChatMessage("user",user)]));
        if(input.Length>1190)return "";
        var logits=m.Forward(m.AlignPrompt(input).Suffix);
        var answer=new List<int>();
        int budget=Math.Clamp(text.Length+48,96,640);
        while(answer.Count<budget){
            int next=Sampler.ArgMax(logits);
            if(m.Tokenizer.IsStop(next)){
                var result=Prefix.Replace(m.Tokenizer.DecodeVisible(answer).Trim(),"");
                if(result.Length==0||result.Contains('\uFFFD')||result.Contains("<|"))return "";
                return result;
            }
            answer.Add(next);
            logits=m.Forward([next]);
        }
        // No EOS means the output was truncated or looping. Split, never accept a prefix.
        return "";
    }

    static string Join(string a,string b) =>
        a+(a.Length>0&&b.Length>0&&Char.IsAsciiLetterOrDigit(a[^1])&&Char.IsAsciiLetterOrDigit(b[0])?" ":"")+b;
    string Split(string text,List<(string en,string zh)> terms,int depth)
    {
        if(text.Length<26 || depth>=10)throw new InvalidDataException("精译片段不完整，请使用快速翻译。");
        int mid=text.Length/2,lo=mid/2,hi=mid+lo;
        int pos=0;
        foreach(var set in new[]{".?!。！？",",;:，；："," "}){
            for(int d=0;d<=hi-mid;d++){
                int p=mid+d,q=mid-d;
                if(p+1<text.Length&&set.IndexOf(text[p])>=0&&(set==" "||text[p+1]==' ')){pos=p+1;break;}
                if(q>=lo&&set.IndexOf(text[q])>=0&&(set==" "||text[q+1]==' ')){pos=q+1;break;}
            }
            if(pos>0)break;
        }
        if(pos<=0)throw new InvalidDataException("原文含过长的连续字符。");
        return Join(Translate(text[..pos].Trim(),terms,depth+1),Translate(text[pos..].Trim(),terms,depth+1));
    }

    string Translate(string text,List<(string en,string zh)> terms,int depth=0)
    {
        if(!English.IsMatch(text))return text;
        if(text.Length>525){
            string[] s=Boundary.Split(text);
            if(s.Length==1)return Split(text,terms,depth);
            var group=new StringBuilder();
            var result=new StringBuilder();
            foreach(string unit in s){
                if(group.Length>0&&group.Length+unit.Length+1>510){
                    result.Append(Translate(group.ToString(),terms,depth+1)); group.Clear();
                }
                if(group.Length>0)group.Append(' ');
                group.Append(unit);
            }
            if(group.Length>0)result.Append(Translate(group.ToString(),terms,depth+1));
            return result.ToString();
        }
        foreach(var (en,zh) in terms)
            if(text.Equals(en,StringComparison.OrdinalIgnoreCase))return zh;
        string t;
        try{Start();t=Generate(text,terms);}
        catch(Exception) when(gpu&&File.Exists(path)){
            Dispose();gpu=false;
            GC.Collect();
            Start();t=Generate(text,terms);
        }
        if(t.Length==0||(!Chinese.IsMatch(t)&&English.Matches(text).Count>5))
            return Split(text,terms,depth);
        if(DecimalValue.IsMatch(text)){
            static string Decimals(string s) => string.Join(" ", DecimalValue.Matches(s).Select(m=>m.Value).Order());
            if(Decimals(text)!=Decimals(t)){
                if(depth<2&&text.Length>85)return Split(text,terms,depth);
                throw new InvalidDataException("精译中的小数与原文不一致，请核对。");
            }
        }
        return t;
    }

    static List<(string,string)> Hints(JsonElement root,int i)
    {
        List<(string,string)> list=[];
        if(!root.TryGetProperty("hints",out var sets)||sets.ValueKind!=JsonValueKind.Array||i>=sets.GetArrayLength())return list;
        var set=sets[i];
        if(set.ValueKind!=JsonValueKind.Array)return list;
        foreach(var h in set.EnumerateArray()){
            if(h.ValueKind!=JsonValueKind.Array||h.GetArrayLength()!=2)continue;
            string en=Plain(h[0].GetString()??""),zh=Plain(h[1].GetString()??"");
            if(en.Length is >0 and <=128 && zh.Length is >0 and <=128)list.Add((en,zh));
            if(list.Count>=40)break;
        }
        return list;
    }

    void Handle(string line,Stream output)
    {
        JsonElement id=default;
        List<string> result=[];
        string? error=null;
        try{
            using var doc=JsonDocument.Parse(line);
            var req=doc.RootElement;
            if(req.TryGetProperty("id",out var key))id=key.Clone();
            var source=req.GetProperty("texts");
            if(source.ValueKind!=JsonValueKind.Array||source.GetArrayLength()>256||line.Length>1_048_576)
                throw new InvalidDataException("请分批发送正文。");
            int i=0;
            foreach(var e in source.EnumerateArray()){
                var original=Plain(e.GetString()??"");
                result.Add(Translate(original,Hints(req,i++)));
            }
        }
        catch(Exception ex){
            result.Clear();
            error=ex is InvalidDataException or FileNotFoundException?ex.Message:"精译失败，请改用快速翻译。";
            Console.Error.WriteLine(ex.GetType().Name);
        }
        using var buffer=new MemoryStream();
        using(var w=new Utf8JsonWriter(buffer)){
            w.WriteStartObject();
            w.WritePropertyName("id");
            if(id.ValueKind!=JsonValueKind.Undefined)id.WriteTo(w);else w.WriteNullValue();
            w.WriteBoolean("ok",error==null);
            w.WriteString("backend",backend);
            w.WriteString("error",error??"");
            w.WriteStartArray("texts");
            foreach(var item in result)w.WriteStringValue(item);
            w.WriteEndArray();w.WriteEndObject();
        }
        buffer.WriteTo(output);
        output.WriteByte(10);output.Flush();
    }

    static int Main(string[] args)
    {
        Console.InputEncoding=new UTF8Encoding(false);
        Console.OutputEncoding=new UTF8Encoding(false);
        using var output=Console.OpenStandardOutput();
        Console.SetOut(TextWriter.Null);
        string Option(string flag,string d){
            int i=Array.IndexOf(args,flag);
            return i>=0&&i+1<args.Length?args[i+1]:d;
        }
        string mode=Option("--backend","auto").ToLowerInvariant();
        if(mode is not ("cpu" or "vulkan" or "auto"))return 2;
        string path=Option("--model",Path.Combine(AppContext.BaseDirectory,"Hy-MT2-1.8B-1.25Bit.gguf"));
        int n=int.TryParse(Option("--threads","3"),out int t)?t:3;
        using var worker=new Worker(path,mode,n);
        string? line;
        while((line=Console.ReadLine())!=null)worker.Handle(line,output);
        return 0;
    }
}
