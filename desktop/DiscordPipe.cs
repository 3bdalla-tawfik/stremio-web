using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Web.Script.Serialization;

internal sealed class DiscordRefusedException : Exception
{
    internal DiscordRefusedException(string message) : base(message) { }
}

// Exchanges JSON messages with the Discord desktop app over its local pipe. Use it from one thread only.
internal sealed class DiscordPipe : IDisposable
{
    internal const string DataKey = "data";
    internal const string EventKey = "evt";
    internal const string CommandKey = "cmd";
    private const string NonceKey = "nonce";
    private const string ErrorEvent = "ERROR";
    private const string PipeName = "discord-ipc-";
    private const int PipeCount = 10;
    private const int ConnectMs = 200;
    private const int HeaderBytes = 8;
    private const int MaxMessageBytes = 1024 * 1024;
    private const int Version = 1;

    private enum Opcode { Handshake = 0, Frame = 1, Close = 2, Ping = 3, Pong = 4 }

    private readonly JavaScriptSerializer serializer = new JavaScriptSerializer();
    private readonly NamedPipeClientStream stream;

    private DiscordPipe(NamedPipeClientStream stream)
    {
        this.stream = stream;
    }

    internal static DiscordPipe Open(string clientId)
    {
        for (var index = 0; index < PipeCount; index++)
        {
            var stream = new NamedPipeClientStream(".", PipeName + index, PipeDirection.InOut);
            try
            {
                stream.Connect(ConnectMs);
            }
            catch (TimeoutException)
            {
                // Discord uses the first free number, so look at the next one.
                stream.Dispose();
                continue;
            }
            catch
            {
                stream.Dispose();
                throw;
            }
            var pipe = new DiscordPipe(stream);
            try
            {
                pipe.Write(Opcode.Handshake, pipe.serializer.Serialize(new Dictionary<string, object> { { "v", Version }, { "client_id", clientId } }));
                pipe.Read();
                return pipe;
            }
            catch
            {
                pipe.Dispose();
                throw;
            }
        }
        throw new TimeoutException("Discord is not running.");
    }

    internal string Send(string command, string subscription, Dictionary<string, object> arguments)
    {
        var nonce = Guid.NewGuid().ToString();
        var message = new Dictionary<string, object> { { CommandKey, command }, { "args", arguments }, { NonceKey, nonce } };
        if (subscription != null) message[EventKey] = subscription;
        Write(Opcode.Frame, serializer.Serialize(message));
        return nonce;
    }

    // Waits for the answer and drops anything else, so only use it before subscribing to events.
    internal Dictionary<string, object> Ask(string command, Dictionary<string, object> arguments)
    {
        var nonce = Send(command, null, arguments);
        while (true)
        {
            var message = Read();
            if (Text(message, NonceKey) != nonce) continue;
            if (IsError(message)) throw new DiscordRefusedException(command + ": " + Describe(message));
            return Child(message, DataKey) ?? new Dictionary<string, object>();
        }
    }

    internal Dictionary<string, object> Read()
    {
        while (true)
        {
            var header = Fill(HeaderBytes);
            var opcode = (Opcode)BitConverter.ToInt32(header, 0);
            var length = BitConverter.ToInt32(header, 4);
            if (length < 0 || length > MaxMessageBytes) throw new InvalidDataException("Discord sent a message of " + length + " bytes.");
            var body = Encoding.UTF8.GetString(Fill(length));
            if (opcode == Opcode.Ping)
            {
                Write(Opcode.Pong, body);
                continue;
            }
            var message = serializer.Deserialize<Dictionary<string, object>>(body) ?? new Dictionary<string, object>();
            if (opcode == Opcode.Close) throw new DiscordRefusedException("Discord closed the connection: " + Text(message, "code") + " " + Text(message, "message"));
            return message;
        }
    }

    internal static bool IsError(Dictionary<string, object> message)
    {
        return Text(message, EventKey) == ErrorEvent;
    }

    internal static string Describe(Dictionary<string, object> message)
    {
        var data = Child(message, DataKey);
        return Text(data, "code") + " " + Text(data, "message");
    }

    internal static string Text(Dictionary<string, object> values, string key)
    {
        object value;
        return values != null && values.TryGetValue(key, out value) && value != null ? value.ToString() : "";
    }

    internal static bool Flag(Dictionary<string, object> values, string key)
    {
        object value;
        return values != null && values.TryGetValue(key, out value) && value is bool && (bool)value;
    }

    internal static Dictionary<string, object> Child(Dictionary<string, object> values, string key)
    {
        object value;
        return values != null && values.TryGetValue(key, out value) ? value as Dictionary<string, object> : null;
    }

    internal static IEnumerable Items(Dictionary<string, object> values, string key)
    {
        object value;
        return (values != null && values.TryGetValue(key, out value) ? value as ArrayList : null) ?? new ArrayList();
    }

    private void Write(Opcode opcode, string json)
    {
        var body = Encoding.UTF8.GetBytes(json);
        var frame = new byte[HeaderBytes + body.Length];
        BitConverter.GetBytes((int)opcode).CopyTo(frame, 0);
        BitConverter.GetBytes(body.Length).CopyTo(frame, 4);
        body.CopyTo(frame, HeaderBytes);
        stream.Write(frame, 0, frame.Length);
        stream.Flush();
    }

    private byte[] Fill(int length)
    {
        var buffer = new byte[length];
        var offset = 0;
        while (offset < length)
        {
            var read = stream.Read(buffer, offset, length - offset);
            if (read == 0) throw new EndOfStreamException("Discord closed the pipe.");
            offset += read;
        }
        return buffer;
    }

    public void Dispose()
    {
        stream.Dispose();
    }
}
