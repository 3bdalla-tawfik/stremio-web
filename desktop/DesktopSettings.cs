using System;
using System.Collections.Generic;

internal static class DesktopSettings
{
    internal const string AppName = "Stremio Party";
    internal const string AppDirectory = "app";
    internal const string IndexFile = "index.html";
    internal const string ShellFileName = "stremio-shell-ng.exe";
    internal const string DownloadsUrl = "https://www.stremio.com/downloads";
    internal const string InstanceMutex = @"Local\StremioParty.Desktop";
    internal const string ShellUrlOption = "--webui-url=";
    // Give older web service workers a path outside their cached entry page.
    internal const string DesktopEntry = "party-desktop";
    internal static readonly Uri AppUri = new Uri("http://127.0.0.1:18858/");
    internal static readonly Uri StreamingEngineUri = new Uri("http://127.0.0.1:11470/");
    internal const string StreamingServerParameter = "streamingServerUrl";
    internal const string StreamingSettingsPath = "/settings";
    internal const string StreamingBaseUrlKey = "baseUrl";
    // Must match VOICE in src/party/voice/model.ts.
    internal const string VoicePath = "/stremio-party/voice";
    internal const string VoiceStateKey = "state";
    internal const string VoiceOthersKey = "others";
    internal const string VoiceSelfKey = "self";
    internal const string VoicePeopleKey = "people";
    internal const string PersonIdKey = "id";
    internal const string PersonNameKey = "name";
    internal const string PersonAvatarKey = "avatar";
    internal const string PersonSpeakingKey = "speaking";
    // Must match JOIN_LINK in src/party/discord/model.ts.
    internal const string JoinPath = "/stremio-party/join";
    internal const string JoinCodeKey = "code";
    // Must match hosting/join.js.
    internal const string LinkScheme = "stremio-party";
    internal const int PartyCodeLength = 8;
    internal const string PartyCodePattern = "[2-9A-HJ-NP-Z]{8}";
    // Public identifiers of the Discord app. The redirect must also be registered there.
    internal const string DiscordClientId = "1585783839714967787";
    internal const string DiscordRedirect = "http://127.0.0.1";

    internal static readonly Dictionary<string, string> ContentTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { ".html", "text/html; charset=utf-8" },
        { ".js", "text/javascript; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" },
        { ".json", "application/json" },
        { ".map", "application/json" },
        { ".wasm", "application/wasm" },
        { ".svg", "image/svg+xml" },
        { ".png", "image/png" },
        { ".jpg", "image/jpeg" },
        { ".jpeg", "image/jpeg" },
        { ".webp", "image/webp" },
        { ".ico", "image/x-icon" },
        { ".ttf", "font/ttf" },
        { ".woff2", "font/woff2" }
    };
}
