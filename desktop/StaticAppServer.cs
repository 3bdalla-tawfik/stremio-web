using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class StaticAppServer : IDisposable
{
    private const string GetMethod = "GET";
    private const string HeadMethod = "HEAD";
    private const string PostMethod = "POST";
    private const string DeleteMethod = "DELETE";
    private readonly HttpListener listener = new HttpListener();
    private readonly string directory;
    private readonly StreamingEngineProxy engineProxy;
    private readonly DiscordVoice discordVoice = new DiscordVoice();
    // The party from the last opened link, until the interface takes it.
    private string linkedParty;

    public StaticAppServer(string appDirectory, Uri address, string partyCode)
    {
        linkedParty = partyCode;
        directory = Path.GetFullPath(appDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        engineProxy = new StreamingEngineProxy(address);
        listener.Prefixes.Add(address.AbsoluteUri);
    }

    public void Start()
    {
        try
        {
            listener.Start();
        }
        catch (HttpListenerException failure)
        {
            throw new IOException("Could not start the local Stremio Party interface. Check whether port " + DesktopSettings.AppUri.Port + " is in use.", failure);
        }
        Task.Run((Func<Task>)Listen);
    }

    private async Task Listen()
    {
        while (listener.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await listener.GetContextAsync().ConfigureAwait(false);
            }
            catch (HttpListenerException failure)
            {
                if (listener.IsListening) Trace.TraceError("Stremio Party could not accept a local request: {0}", failure.ErrorCode);
                return;
            }
            catch (ObjectDisposedException)
            {
                return;
            }
            // Each request owns its response until the asynchronous file copy completes.
            Serve(context);
        }
    }

    private async void Serve(HttpListenerContext context)
    {
        using (var response = context.Response)
        {
            try
            {
                var request = context.Request;
                if (!IPAddress.IsLoopback(request.RemoteEndPoint.Address))
                {
                    response.StatusCode = (int)HttpStatusCode.Forbidden;
                    return;
                }
                if (request.Url.AbsolutePath == DesktopSettings.VoicePath)
                {
                    await WriteVoiceStatus(request, response).ConfigureAwait(false);
                    return;
                }
                if (request.Url.AbsolutePath == DesktopSettings.JoinPath)
                {
                    await PassLinkedParty(request, response).ConfigureAwait(false);
                    return;
                }
                var filePath = FindAsset(request.Url.AbsolutePath);
                if (filePath == null)
                {
                    await engineProxy.Forward(context).ConfigureAwait(false);
                    return;
                }

                if (request.HttpMethod != GetMethod && request.HttpMethod != HeadMethod)
                {
                    response.StatusCode = (int)HttpStatusCode.MethodNotAllowed;
                    return;
                }

                string mimeType;
                response.ContentType = DesktopSettings.ContentTypes.TryGetValue(Path.GetExtension(filePath), out mimeType) ? mimeType : "application/octet-stream";
                response.Headers["Cache-Control"] = "no-cache";
                response.Headers["X-Content-Type-Options"] = "nosniff";
                using (var file = File.OpenRead(filePath))
                {
                    response.ContentLength64 = file.Length;
                    if (request.HttpMethod == GetMethod) await file.CopyToAsync(response.OutputStream).ConfigureAwait(false);
                }
            }
            catch (IOException failure) { Abort(response, failure); }
            catch (HttpListenerException failure) { Abort(response, failure); }
            catch (UnauthorizedAccessException failure) { Abort(response, failure); }
            catch (ArgumentException failure) { Abort(response, failure); }
        }
    }

    // GET reports who is talking. POST connects Discord first.
    private async Task WriteVoiceStatus(HttpListenerRequest request, HttpListenerResponse response)
    {
        if (request.HttpMethod != GetMethod && request.HttpMethod != PostMethod)
        {
            response.StatusCode = (int)HttpStatusCode.MethodNotAllowed;
            return;
        }
        if (!engineProxy.IsFromApp(request))
        {
            response.StatusCode = (int)HttpStatusCode.Forbidden;
            return;
        }
        if (request.HttpMethod == PostMethod) discordVoice.Connect();
        var status = discordVoice.Read();
        await WriteJson(response, new Dictionary<string, object>
        {
            { DesktopSettings.VoiceStateKey, status.State },
            { DesktopSettings.VoiceOthersKey, status.Others },
            { DesktopSettings.VoiceSelfKey, status.Self },
            { DesktopSettings.VoicePeopleKey, status.People }
        }).ConfigureAwait(false);
    }

    // A second launch POSTs the party from a link. The interface takes it with DELETE, so it is opened once.
    private async Task PassLinkedParty(HttpListenerRequest request, HttpListenerResponse response)
    {
        if (!engineProxy.IsFromApp(request))
        {
            response.StatusCode = (int)HttpStatusCode.Forbidden;
            return;
        }
        if (request.HttpMethod == DeleteMethod)
        {
            await WriteJson(response, new Dictionary<string, object>
            {
                { DesktopSettings.JoinCodeKey, Interlocked.Exchange(ref linkedParty, null) }
            }).ConfigureAwait(false);
            return;
        }
        if (request.HttpMethod != PostMethod)
        {
            response.StatusCode = (int)HttpStatusCode.MethodNotAllowed;
            return;
        }
        if (request.ContentLength64 != DesktopSettings.PartyCodeLength)
        {
            response.StatusCode = (int)HttpStatusCode.BadRequest;
            return;
        }
        string code;
        using (var body = new StreamReader(request.InputStream, Encoding.ASCII)) code = await body.ReadToEndAsync().ConfigureAwait(false);
        if (!JoinLink.IsCode(code))
        {
            response.StatusCode = (int)HttpStatusCode.BadRequest;
            return;
        }
        Interlocked.Exchange(ref linkedParty, code);
        response.StatusCode = (int)HttpStatusCode.NoContent;
    }

    private static async Task WriteJson(HttpListenerResponse response, Dictionary<string, object> values)
    {
        var json = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(values));
        response.ContentType = DesktopSettings.ContentTypes[".json"];
        response.Headers["Cache-Control"] = "no-store";
        response.ContentLength64 = json.Length;
        await response.OutputStream.WriteAsync(json, 0, json.Length).ConfigureAwait(false);
    }

    private string FindAsset(string path)
    {
        var relative = Uri.UnescapeDataString(path).TrimStart('/');
        if (relative.Length == 0 || relative == DesktopSettings.DesktopEntry) relative = DesktopSettings.IndexFile;
        if (relative.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || relative.IndexOfAny(new[] { '\\', ':' }) >= 0) return null;

        var filePath = Path.GetFullPath(Path.Combine(directory, relative.Replace('/', Path.DirectorySeparatorChar)));
        return filePath.StartsWith(directory, StringComparison.OrdinalIgnoreCase) && File.Exists(filePath) ? filePath : null;
    }

    private static void Abort(HttpListenerResponse response, Exception failure)
    {
        Trace.TraceError("Stremio Party could not serve a local asset: {0}", failure.GetType().Name);
        response.Abort();
    }

    public void Dispose()
    {
        listener.Close();
        engineProxy.Dispose();
        discordVoice.Dispose();
    }
}
