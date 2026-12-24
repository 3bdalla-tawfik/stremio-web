using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

// Gets Discord access without a client secret (PKCE) and remembers it, encrypted for this Windows user.
internal sealed class DiscordLogin : IDisposable
{
    private const string TokenAddress = "https://discord.com/api/oauth2/token";
    private const string RefreshTokenKey = "refresh_token";
    private const string AccessTokenKey = "access_token";
    private const int VerifierBytes = 48;
    private static readonly string[] Scopes = { "rpc", "rpc.voice.read" };
    private static readonly string TokenFile = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), DesktopSettings.AppName, "discord.bin");

    private readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };

    static DiscordLogin()
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    }

    internal static bool HasSavedAccess()
    {
        return File.Exists(TokenFile);
    }

    internal static void Forget()
    {
        File.Delete(TokenFile);
    }

    // Returns null when there is no saved access, or Discord no longer accepts it.
    internal string Renew()
    {
        if (!HasSavedAccess()) return null;
        string refreshToken;
        try
        {
            refreshToken = Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(TokenFile), null, DataProtectionScope.CurrentUser));
        }
        catch (CryptographicException failure)
        {
            PlaybackLog.Write("Could not read the saved Discord access: " + failure.GetType().Name);
            Forget();
            return null;
        }
        try
        {
            return Exchange(new Dictionary<string, string> { { "grant_type", RefreshTokenKey }, { RefreshTokenKey, refreshToken } });
        }
        catch (DiscordRefusedException failure)
        {
            PlaybackLog.Write("Discord ended the saved access: " + failure.Message);
            Forget();
            return null;
        }
    }

    // Opens Discord's own authorization window and waits for the person to answer it.
    internal string Authorize(DiscordPipe pipe)
    {
        var verifier = Encode(RandomBytes(VerifierBytes));
        string challenge;
        using (var sha = SHA256.Create()) challenge = Encode(sha.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        var answer = pipe.Ask("AUTHORIZE", new Dictionary<string, object>
        {
            { "client_id", DesktopSettings.DiscordClientId }, { "scopes", Scopes },
            { "code_challenge", challenge }, { "code_challenge_method", "S256" }
        });
        return Exchange(new Dictionary<string, string>
        {
            { "grant_type", "authorization_code" }, { "code", DiscordPipe.Text(answer, "code") },
            { "redirect_uri", DesktopSettings.DiscordRedirect }, { "code_verifier", verifier }
        });
    }

    private string Exchange(Dictionary<string, string> form)
    {
        form["client_id"] = DesktopSettings.DiscordClientId;
        using (var content = new FormUrlEncodedContent(form))
        using (var response = http.PostAsync(TokenAddress, content).GetAwaiter().GetResult())
        {
            // Only a rejected request ends the access. An outage or rate limit is worth another try.
            if (response.StatusCode == HttpStatusCode.BadRequest || response.StatusCode == HttpStatusCode.Unauthorized)
            {
                throw new DiscordRefusedException("token request returned HTTP " + (int)response.StatusCode);
            }
            response.EnsureSuccessStatusCode();
            var tokens = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(response.Content.ReadAsStringAsync().GetAwaiter().GetResult());
            Save(DiscordPipe.Text(tokens, RefreshTokenKey));
            return DiscordPipe.Text(tokens, AccessTokenKey);
        }
    }

    private static void Save(string refreshToken)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(TokenFile));
        File.WriteAllBytes(TokenFile, ProtectedData.Protect(Encoding.UTF8.GetBytes(refreshToken), null, DataProtectionScope.CurrentUser));
    }

    private static byte[] RandomBytes(int length)
    {
        var bytes = new byte[length];
        using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
        return bytes;
    }

    private static string Encode(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    public void Dispose()
    {
        http.Dispose();
    }
}
