using System.Diagnostics;
using OpenTabletDriver.Plugin;
using OpenTabletDriver.Plugin.Attributes;
using OpenTabletDriver.Plugin.Output;
using OpenTabletDriver.Plugin.Tablet;
using OTDSocket.Protocol.ClientBound;

namespace OTDSocket;

[PluginName("WebSocket Stream")]
public sealed class WsFilter : IPositionedPipelineElement<IDeviceReport>, IDisposable
{
    [Property("Port"), DefaultPropertyValue(5050)]
    public int Port { get; set; } = 5050;

    [TabletReference]
    public TabletReference TabletReference
    {
        set
        {
            if (_acquired) return;
            
            Log.Debug("OTDSocket", "Starting plugin!");
            WsHost.Acquire(Port);
            Log.Debug("OTDSocket", "Websocket server is up!");
            _acquired = true;
        }
    }

    public PipelinePosition Position => PipelinePosition.PostTransform;
    public event Action<IDeviceReport>? Emit;

    private bool _inRange = true;
    private bool _acquired;

    public void Consume(IDeviceReport report)
    {
        if (report is IProximityReport prox)
            _inRange = prox.NearProximity;

        if (report is ITabletReport t)
            WsHost.Broadcast(new PenReport(
                t.Position.X,
                t.Position.Y,
                t.Pressure,
                _inRange,
                Stopwatch.GetTimestamp()
            ));

        Emit?.Invoke(report);
    }

    public void Dispose()
    {
        if (!_acquired) return;

        _acquired = false;
        WsHost.Release();
    }
}