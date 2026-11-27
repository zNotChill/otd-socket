using System.Text.Json.Serialization;
using OTDSocket.Protocol.ClientBound;
using OTDSocket.Protocol.ServerBound;

namespace OTDSocket;

[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase
)]
[JsonSerializable(typeof(ClientBoundMessage))]
[JsonSerializable(typeof(ServerBoundMessage))]
internal partial class WsJson : JsonSerializerContext;