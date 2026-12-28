// Compile only via tests/model-vault.ps1. All profiles and requests are fixtures.
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

#if UPGRADED
[assembly: System.Reflection.AssemblyVersion("2.0.0.0")]
#else
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
#endif

internal static class Translator
{
    internal static string RuntimeDirectory(CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        return Path.Combine(Program.Root, "runtime");
    }
}

internal static class Program
{
    internal static readonly string Root = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory).Parent.FullName;
    internal static readonly string Home = Path.Combine(Root, "profile");
    private static readonly string FileName = Path.Combine(Home, "Credentials", "model.v1.dpapi");
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private const string First = "XYS_FAKE_FIRST_LOCAL_ONLY";
    private const string Next = "XYS_FAKE_NEXT_LOCAL_ONLY";
    private const string Host = "https://models.example/v1";
    private const string Name = "academic-read";
    private static ModelConnection connection;

    private static void Check(bool valid, string description)
    {
        if (!valid) throw new InvalidOperationException(description);
    }

    private static bool Flag(Map data, string field)
    {
        object value;
        return data.TryGetValue(field, out value) && true.Equals(value);
    }

    private static Map Request(string action, Map data = null, bool ok = true)
    {
        var msg = data ?? new Map();
        msg["type"] = action;
        msg["id"] = Guid.NewGuid().ToString("N");
        string line = connection.Dispatch(msg, CancellationToken.None).GetAwaiter().GetResult();
        Check(!line.Contains(First) && !line.Contains(Next) && !line.Contains("\"apiKey\""),
              "Credential returned over the WebView bridge");
        var answer = Json.Deserialize<Map>(line);
        Check(Equals(msg["id"], answer["id"]) && Equals(action, answer["type"]), "Mismatched reply");
        Check(Flag(answer, "ok") == ok, action + " unexpected outcome");
        return answer;
    }

    private static Map Target()
    {
        return new Map { {"provider", "custom"}, {"baseUrl", Host}, {"model", Name} };
    }

    private static void Save(string key, bool remember, string address = Host)
    {
        var data = Target();
        data["baseUrl"] = address;
        data["remember"] = remember;
        if (key != null) data["apiKey"] = key;
        var result = Request("modelSave", data);
        Check(Flag(result, "configured") && Flag(result, "remembered") == remember, "Incorrect save status");
    }

    private static void Verify(string expected, bool remember)
    {
        var info = Request("modelStatus");
        Check(Flag(info, "configured") == (expected != null), "Unexpected session state");
        Check(Flag(info, "remembered") == remember, "Incorrect persistence status");
        Check(File.Exists(FileName) == remember, "Incorrect credential file lifetime");
        if (expected != null)
        {
            foreach (var field in Target())
                Check(Equals(info[field.Key], field.Value), "Wrong target " + field.Key);
            var chat = Target();
            chat["system"] = "fixture";
            chat["prompt"] = "verify with the offline transport";
            Check(Equals(Request("modelChat", chat)["reply"], expected), "Incorrect key used for the mock request");
        }
        if (remember)
        {
            byte[] bytes = File.ReadAllBytes(FileName);
            Check(bytes.Length > 0, "Empty credential file");
            foreach (var encoding in new[] { Encoding.UTF8, Encoding.Unicode })
            {
                string decoded = encoding.GetString(bytes);
                Check(!decoded.Contains(First) && !decoded.Contains(Next), "Credential stored as plaintext");
            }
        }
    }

    private static void VerifyTargetBinding()
    {
        foreach (var change in new Map { {"baseUrl", Host + "/other"}, {"provider", "deepseek"}, {"model", "other"} })
        {
            var data = Target();
            data[change.Key] = change.Value;
            data["remember"] = false;
            Request("modelSave", data, false);
        }
        var bad = Target();
        bad["apiKey"] = "invalid key with spaces";
        bad["remember"] = true;
        Request("modelSave", bad, false);
        Verify("first", true);
    }

    private static void VerifySharedProfile()
    {
        Save(First, true);
        // Windows denies replacement while this reader disallows deletion.
        using (File.Open(FileName, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            var change = Target();
            change["remember"] = true;
            change["apiKey"] = Next;
            Request("modelSave", change, false);
        }
        Verify("first", true);
        var original = connection;
        using (var other = new ModelConnection())
        {
            try
            {
                connection = other;
                Verify("first", true);
                Save(Next, true);
                connection = original;
                Verify("next", true);
                connection = other;
                Request("modelClear");
            }
            finally { connection = original; }
        }
        Verify(null, false);
    }

    private static void Run(string step)
    {
        switch (step)
        {
            case "session":
                Verify(null, false);
                Save(First, false);
                Verify("first", false);
                break;
            case "persist":
                Verify(null, false);
                Save(First, true, "https://MODELS.example:443/v1/chat/completions/");
                Verify("first", true);
                VerifyTargetBinding();
                break;
            case "upgrade":
                Verify("first", true);
                Save(null, false);
                Verify("first", false);
                break;
            case "opt-in":
                Verify(null, false);
                Save(First, false);
                Save("", true);
                Verify("first", true);
                break;
            case "replace":
                Verify("first", true);
                Save(Next, true);
                Verify("next", true);
                break;
            case "remove":
                Verify("next", true);
                Request("modelClear");
                Verify(null, false);
                break;
            case "seed":
                Verify(null, false);
                Save(First, true);
                Verify("first", true);
                break;
            case "damaged":
                var info = Request("modelStatus");
                object warning;
                Check(!Flag(info, "configured") && info.TryGetValue("vaultWarning", out warning) &&
                      !String.IsNullOrEmpty(warning as string), "Missing warning for an unreadable credential");
                Request("modelClear");
                Verify(null, false);
                break;
            case "fresh":
                Verify(null, false);
                VerifySharedProfile();
                break;
            default: throw new InvalidOperationException("Unexpected step");
        }
    }

    public static int Main(string[] args)
    {
        try
        {
            Guid id;
            string name = Path.GetFileName(Root);
            Check(name.StartsWith("XysVault-") && Guid.TryParseExact(name.Substring(9), "N", out id),
                  "Run tests/model-vault.ps1 with a fresh sandbox");
            if (args[0] == "damaged") File.WriteAllText(FileName, "invalid test fixture");
            using (connection = new ModelConnection()) Run(args[0]);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}
