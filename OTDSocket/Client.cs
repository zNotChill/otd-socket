using System.Diagnostics;
using System.Net.WebSockets;
using System.Text.Json;
using System.Threading.Channels;
using OpenTabletDriver.Plugin;
using OTDSocket.Protocol.ClientBound;
using OTDSocket.Protocol.Common;
using OTDSocket.Protocol.ServerBound;
using GetDevices = OTDSocket.Protocol.ServerBound.GetDevices;

namespace OTDSocket;

sealed class Client
{
    private readonly WebSocket _socket;
    private readonly Channel<byte[]> _queue = Channel.CreateBounded<byte[]>(
        new BoundedChannelOptions(256)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true
        });

    private readonly object _rateLock = new();
    private int _tickRate;
    private long _lastSent;

    
    public Client(WebSocket socket)
    {
        _socket = socket;

        ServerBound.SetTickRate += SetTickRate;

        ServerBound.GetDevices += GetDevices;
    }
    
    public ServerBoundEvents ServerBound { get; } = new();
    public ClientBoundEvents ClientBound { get; } = new();

    public void Send(ClientBoundMessage report)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes<ClientBoundMessage>(
            report,
            WsJson.Default.ClientBoundMessage
        );

        Enqueue(bytes, Stopwatch.GetTimestamp());
    }
    
    public void Enqueue(byte[] data, long timestamp)
    {
        lock (_rateLock)
        {
            if (_tickRate > 0)
            {
                var interval = Stopwatch.Frequency / (double)_tickRate;

                if (timestamp - _lastSent < interval)
                    return;
            }

            _lastSent = timestamp;
            _queue.Writer.TryWrite(data);
        }
    }

    private void SetTickRate(SetTickRate command)
    {
        if (command.TickRate is < 0 or > 1000)
            return;

        lock (_rateLock)
        {
            _tickRate = command.TickRate;
            _lastSent = 0;
        }
    }
    private void GetDevices(GetDevices command)
    {
        Log.Write("OTDSocket", "GetDevices");

        Send(new DeviceList(
            [
                new Device("Demo Tablet"),
                new Device("IT WORKS!!")
            ]
        ));
    }

    private void HandleMessage(ServerBoundMessage message)
    {
        ServerBound.Dispatch(message);
    }

    public async Task RunAsync(CancellationToken ct)
    {
        Log.Write("OTDSocket", $"RunAsync started. Socket state: {_socket.State}");
        var sendTask = SendLoop(ct);
        var buffer = new byte[1024];

        try
        {
            while (_socket.State == WebSocketState.Open)
            {
                using var stream = new MemoryStream();
                WebSocketReceiveResult result;

                do
                {
                    result = await _socket.ReceiveAsync(
                        new ArraySegment<byte>(buffer), ct);

                    if (result.MessageType == WebSocketMessageType.Close)
                        return;

                    stream.Write(buffer, 0, result.Count);

                    if (stream.Length > 4096)
                        throw new InvalidOperationException("Message too large");

                } while (!result.EndOfMessage);

                if (result.MessageType != WebSocketMessageType.Text)
                    continue;

                try
                {
                    var message = JsonSerializer.Deserialize(
                        stream.ToArray(),
                        WsJson.Default.ServerBoundMessage
                    );

                    if (message is not null)
                        HandleMessage(message);
                }
                catch (JsonException)
                {
                }
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
        finally
        {
            _queue.Writer.TryComplete();
            await sendTask;
            _socket.Dispose();
        }
    }

    private async Task SendLoop(CancellationToken ct)
    {
        try
        {
            await foreach (var msg in _queue.Reader.ReadAllAsync(ct))
                await _socket.SendAsync(msg, WebSocketMessageType.Text, true, ct);
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
    }
}