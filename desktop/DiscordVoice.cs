using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

// Must match VOICE_STATE in src/party/voice/model.ts.
internal static class DiscordState
{
    internal const string Disconnected = "disconnected";
    internal const string Connecting = "connecting";
    internal const string Authorizing = "authorizing";
    internal const string Connected = "connected";
    internal const string Closed = "closed";
    internal const string Refused = "refused";
    internal const string Failed = "failed";
}

internal struct VoiceStatus
{
    internal string State;
    internal bool Others;
    internal bool Self;
    // Everyone in the call except bots, ready to serialize.
    internal List<Dictionary<string, object>> People;
}

// Asks the Discord desktop app who is talking in the current call. It receives no audio.
internal sealed class DiscordVoice : IDisposable
{
    private const string Subscribe = "SUBSCRIBE";
    private const string Unsubscribe = "UNSUBSCRIBE";
    private const string GetSettings = "GET_VOICE_SETTINGS";
    private const string GetChannel = "GET_SELECTED_VOICE_CHANNEL";
    private const string SettingsUpdate = "VOICE_SETTINGS_UPDATE";
    private const string ChannelSelect = "VOICE_CHANNEL_SELECT";
    private const string PersonJoined = "VOICE_STATE_CREATE";
    private const string PersonChanged = "VOICE_STATE_UPDATE";
    private const string PersonLeft = "VOICE_STATE_DELETE";
    private const string SpeakingStart = "SPEAKING_START";
    private const string SpeakingStop = "SPEAKING_STOP";
    private static readonly string[] ChannelEvents = { PersonJoined, PersonChanged, PersonLeft, SpeakingStart, SpeakingStop };
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(10);

    private readonly object gate = new object();
    private readonly HashSet<string> speaking = new HashSet<string>();
    // In the order they joined.
    private readonly List<Person> people = new List<Person>();
    private string state;
    private bool hasAccess;
    private bool running;
    private bool disposed;
    private DateTime retryAt = DateTime.MinValue;
    private string selfId = "";
    private string channelId = "";
    private bool muted;
    private bool deafened;

    private sealed class Person
    {
        internal string Id;
        internal string Name;
        internal string Avatar;
        internal bool Bot;
    }

    internal DiscordVoice()
    {
        hasAccess = DiscordLogin.HasSavedAccess();
        state = hasAccess ? DiscordState.Connecting : DiscordState.Disconnected;
    }

    // Also reconnects with saved access, so nothing connects until the interface asks.
    internal VoiceStatus Read()
    {
        lock (gate)
        {
            if (hasAccess && DateTime.UtcNow >= retryAt) Begin(false);
            var status = new VoiceStatus { State = state, People = new List<Dictionary<string, object>>() };
            if (state != DiscordState.Connected) return status;
            foreach (var person in people)
            {
                // Music bots talk all the time, so they never count.
                if (person.Bot) continue;
                status.People.Add(new Dictionary<string, object>
                {
                    { DesktopSettings.PersonIdKey, person.Id },
                    { DesktopSettings.PersonNameKey, person.Name },
                    { DesktopSettings.PersonAvatarKey, person.Avatar },
                    { DesktopSettings.PersonSpeakingKey, speaking.Contains(person.Id) && (person.Id != selfId || !muted) }
                });
            }
            if (deafened) return status;
            foreach (var id in speaking)
            {
                if (id == selfId) status.Self = !muted;
                else if (!people.Exists(person => person.Id == id && person.Bot)) status.Others = true;
            }
            return status;
        }
    }

    // Asks the person for access in Discord if there is none yet.
    internal void Connect()
    {
        lock (gate)
        {
            if (running || disposed) return;
            state = DiscordState.Connecting;
            Begin(true);
        }
    }

    private void Begin(bool mayAsk)
    {
        if (running || disposed) return;
        running = true;
        new Thread(() => Run(mayAsk)) { IsBackground = true, Name = "Discord voice" }.Start();
    }

    private void Run(bool mayAsk)
    {
        var result = DiscordState.Failed;
        try
        {
            result = Follow(mayAsk);
        }
        catch (DiscordRefusedException failure) { result = End(DiscordState.Refused, failure); }
        catch (TimeoutException failure) { result = End(DiscordState.Closed, failure); }
        catch (EndOfStreamException failure) { result = End(DiscordState.Closed, failure); }
        catch (IOException failure) { result = End(DiscordState.Failed, failure); }
        catch (UnauthorizedAccessException failure) { result = End(DiscordState.Failed, failure); }
        catch (HttpRequestException failure) { result = End(DiscordState.Failed, failure); }
        catch (TaskCanceledException failure) { result = End(DiscordState.Failed, failure); }
        catch (CryptographicException failure) { result = End(DiscordState.Failed, failure); }
        catch (ArgumentException failure) { result = End(DiscordState.Failed, failure); }
        catch (InvalidOperationException failure) { result = End(DiscordState.Failed, failure); }
        finally
        {
            lock (gate)
            {
                running = false;
                hasAccess = DiscordLogin.HasSavedAccess();
                retryAt = DateTime.UtcNow + RetryDelay;
                state = result;
                LeaveChannel();
            }
        }
    }

    private string End(string next, Exception failure)
    {
        lock (gate)
        {
            // Retries repeat the same failure, so only log a change.
            if (state != next) PlaybackLog.Write("Discord voice " + next + ": " + failure.GetType().Name + " " + failure.Message);
        }
        return next;
    }

    // Runs until the connection ends. Returns early only when access is needed and may not be asked for.
    private string Follow(bool mayAsk)
    {
        using (var pipe = DiscordPipe.Open(DesktopSettings.DiscordClientId))
        using (var login = new DiscordLogin())
        {
            var token = login.Renew();
            if (token == null)
            {
                if (!mayAsk) return DiscordState.Disconnected;
                SetState(DiscordState.Authorizing);
                token = login.Authorize(pipe);
            }
            var account = pipe.Ask("AUTHENTICATE", new Dictionary<string, object> { { "access_token", token } });
            lock (gate) selfId = DiscordPipe.Text(DiscordPipe.Child(account, "user"), "id");

            var none = new Dictionary<string, object>();
            pipe.Send(Subscribe, SettingsUpdate, none);
            pipe.Send(Subscribe, ChannelSelect, none);
            pipe.Send(GetSettings, null, none);
            pipe.Send(GetChannel, null, none);
            SetState(DiscordState.Connected);
            PlaybackLog.Write("Discord voice connected");
            while (!IsDisposed()) Handle(pipe, pipe.Read());
            return DiscordState.Disconnected;
        }
    }

    private void Handle(DiscordPipe pipe, Dictionary<string, object> message)
    {
        var command = DiscordPipe.Text(message, DiscordPipe.CommandKey);
        if (DiscordPipe.IsError(message))
        {
            PlaybackLog.Write("Discord rejected " + command + ": " + DiscordPipe.Describe(message));
            return;
        }
        // Answers to subscriptions carry no news.
        if (command == Subscribe || command == Unsubscribe) return;
        var data = DiscordPipe.Child(message, DiscordPipe.DataKey);
        if (command == GetChannel)
        {
            ChangeChannel(pipe, data);
            return;
        }
        var update = command == GetSettings ? SettingsUpdate : DiscordPipe.Text(message, DiscordPipe.EventKey);
        if (update == ChannelSelect)
        {
            // Ask for the whole channel, because this event does not say who is in it.
            pipe.Send(GetChannel, null, new Dictionary<string, object>());
            return;
        }
        lock (gate) Apply(update, data);
    }

    private void Apply(string update, Dictionary<string, object> data)
    {
        switch (update)
        {
            case SettingsUpdate:
                muted = DiscordPipe.Flag(data, "mute");
                deafened = DiscordPipe.Flag(data, "deaf");
                break;
            case SpeakingStart:
                speaking.Add(DiscordPipe.Text(data, "user_id"));
                break;
            case SpeakingStop:
                speaking.Remove(DiscordPipe.Text(data, "user_id"));
                break;
            case PersonJoined:
            case PersonChanged:
                Note(data);
                break;
            case PersonLeft:
                var left = DiscordPipe.Text(DiscordPipe.Child(data, "user"), "id");
                // Someone who leaves mid-sentence never sends a stop.
                speaking.Remove(left);
                people.RemoveAll(person => person.Id == left);
                break;
        }
    }

    private void ChangeChannel(DiscordPipe pipe, Dictionary<string, object> channel)
    {
        var next = DiscordPipe.Text(channel, "id");
        string previous;
        lock (gate)
        {
            previous = channelId;
            if (next != previous) LeaveChannel();
            channelId = next;
            people.Clear();
            foreach (var person in DiscordPipe.Items(channel, "voice_states")) Note(person as Dictionary<string, object>);
        }
        if (next == previous) return;
        if (previous.Length > 0) SendForChannel(pipe, Unsubscribe, previous);
        if (next.Length == 0) return;
        SendForChannel(pipe, Subscribe, next);
        // Ask again, because someone may have joined or left before the subscription started.
        pipe.Send(GetChannel, null, new Dictionary<string, object>());
    }

    private static void SendForChannel(DiscordPipe pipe, string command, string channel)
    {
        foreach (var name in ChannelEvents) pipe.Send(command, name, new Dictionary<string, object> { { "channel_id", channel } });
    }

    // Adds or updates someone in the current channel.
    private void Note(Dictionary<string, object> voice)
    {
        var user = DiscordPipe.Child(voice, "user");
        var id = DiscordPipe.Text(user, "id");
        if (id.Length == 0) return;
        var person = people.Find(entry => entry.Id == id);
        if (person == null)
        {
            person = new Person { Id = id };
            people.Add(person);
        }
        person.Name = FirstText(DiscordPipe.Text(voice, "nick"), DiscordPipe.Text(user, "global_name"), DiscordPipe.Text(user, "username"));
        person.Avatar = DiscordPipe.Text(user, "avatar");
        person.Bot = DiscordPipe.Flag(user, "bot");
    }

    private static string FirstText(params string[] choices)
    {
        return Array.Find(choices, choice => choice.Length > 0) ?? "";
    }

    private void LeaveChannel()
    {
        channelId = "";
        speaking.Clear();
        people.Clear();
    }

    private void SetState(string next)
    {
        lock (gate) state = next;
    }

    private bool IsDisposed()
    {
        lock (gate) return disposed;
    }

    public void Dispose()
    {
        lock (gate) disposed = true;
    }
}
