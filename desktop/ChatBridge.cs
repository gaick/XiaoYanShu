using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// The reader cannot access the library's IndexedDB. Only an archive entry goes
// to the library, and only a matching, typed receipt goes back to the caller.
// Both WebViews raise their message events on the same WinForms UI thread.
internal sealed class ChatBridge
{
    internal const int MaxBytes = 512 * 1024;
    private readonly Dictionary<string, TaskCompletionSource<string>> pending =
        new Dictionary<string, TaskCompletionSource<string>>(StringComparer.Ordinal);

    private static string Reply(string id, bool ok, bool disabled)
    {
        return new JavaScriptSerializer().Serialize(new { type="chatArchive", id, ok, disabled });
    }

    internal async Task<string> Archive(string id, object entry, Action<string> post,
        CancellationToken closing, CancellationToken reader)
    {
        if (String.IsNullOrWhiteSpace(id) || id.Length>160 ||
            id.StartsWith("model-",StringComparison.Ordinal) ||
            id.StartsWith("storage-",StringComparison.Ordinal) ||
            id.StartsWith("update-",StringComparison.Ordinal))
            return Reply(null,false,false);
        if (!(entry is Dictionary<string,object>) || pending.Count>=64 || pending.ContainsKey(id) ||
            closing.IsCancellationRequested || reader.IsCancellationRequested) return Reply(id,false,false);

        var ack = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending.Add(id,ack);
        try
        {
            var json = new JavaScriptSerializer { MaxJsonLength=MaxBytes*6, RecursionLimit=24 };
            using (var timeout=CancellationTokenSource.CreateLinkedTokenSource(closing,reader))
            using (timeout.Token.Register(() => ack.TrySetCanceled()))
            {
                timeout.CancelAfter(10000);
                post(json.Serialize(new { type="chatIncoming", id, entry }));
                return await ack.Task;
            }
        }
        catch (Exception) { return Reply(id,false,false); }
        finally { pending.Remove(id); }
    }

    internal void Receipt(string id, Dictionary<string,object> request)
    {
        TaskCompletionSource<string> ack;
        if (id==null || !pending.TryGetValue(id,out ack)) return;
        object ok, disabled;
        request.TryGetValue("ok",out ok);
        request.TryGetValue("disabled",out disabled);
        ack.TrySetResult(Reply(id,true.Equals(ok),true.Equals(disabled)));
    }
}
