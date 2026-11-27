using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Text.Json;
using OpenTabletDriver.Plugin;
using OTDSocket.Protocol.ClientBound;

namespace OTDSocket;

public class WsHost
{
    private static readonly ConcurrentDictionary<Guid, Client> Clients = new();
    private static readonly object Gate = new();
    private static int _refs;
    private static HttpListener? _listener;
    private static CancellationTokenSource? _cts;

    public static void Acquire(int port)
    {
        lock (Gate)
        {
            if (_refs++ != 0) return;
            try { Start(port); }
            catch (Exception e)
            {
                _refs = 0;
                Log.Write("WebSocket Stream", $"Failed to start on port {port}: {e.Message}", LogLevel.Error);
            }
        }
    }

    public static void Release()
    {
        lock (Gate)
        {
            if (_refs > 0 && --_refs == 0) Stop();
        }
    }

    public static void Broadcast<T>(T dto) where T : ClientBoundMessage
    {
        // Log.Debug("OTDSocket", $"Broadcast: {typeof(T).Name}, clients: {Clients.Count}");

        if (Clients.IsEmpty) return;

        var bytes = JsonSerializer.SerializeToUtf8Bytes<ClientBoundMessage>(
            dto,
            WsJson.Default.ClientBoundMessage
        );

        foreach (var client in Clients.Values)
            client.Enqueue(bytes, Stopwatch.GetTimestamp());
    }
    
    private static void Start(int port)
    {
        Log.Write("WebSocket Stream", $"Starting on port {port}", LogLevel.Info);
        Stop();
        _cts = new CancellationTokenSource();
        _listener = new HttpListener();
        _listener.Prefixes.Add($"http://localhost:{port}/");
        _listener.Start();
        var listener = _listener;
        var ct = _cts.Token;
        _ = Task.Run(() => AcceptLoop(listener, ct));
    }

    private static void Stop()
    {
        _cts?.Cancel();
        try { _listener?.Close(); } catch { }
        _listener = null;
        Clients.Clear();
    }
    
    private static async Task AcceptLoop(HttpListener listener, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && listener.IsListening)
        {
            HttpListenerContext ctx;
            try { ctx = await listener.GetContextAsync(); }
            catch { break; } // listener closed

            if (!ctx.Request.IsWebSocketRequest)
            {
                ctx.Response.StatusCode = 400;
                ctx.Response.Close();
                continue;
            }

            _ = Task.Run(async () =>
            {
                var id = Guid.NewGuid();
                try
                {
                    var wsCtx = await ctx.AcceptWebSocketAsync(subProtocol: null);
                    Log.Write("OTDSocket", "WebSocket accepted");

                    var client = new Client(wsCtx.WebSocket);
                    Log.Write("OTDSocket", "Client created");

                    Clients[id] = client;
                    Log.Write("OTDSocket", $"Client registered: {Clients.Count}");

                    await client.RunAsync(ct);
                    Log.Write("OTDSocket", "Client disconnected");
                }
                catch(Exception e)
                {
                    Log.Write("OTDSocket", $"Client connection failed: {e}", LogLevel.Error);
                }
                finally { Clients.TryRemove(id, out _); }
            }, ct);
        }
    }
}