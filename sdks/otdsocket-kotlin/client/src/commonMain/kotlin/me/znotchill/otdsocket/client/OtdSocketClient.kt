package me.znotchill.otdsocket.client

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.websocket.Frame
import io.ktor.websocket.WebSocketSession
import io.ktor.websocket.close
import io.ktor.websocket.readText
import kotlinx.serialization.json.Json
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import me.znotchill.otdsocket.protocol.ClientBoundEvents
import me.znotchill.otdsocket.protocol.clientbound.ClientBoundMessage
import me.znotchill.otdsocket.protocol.serverbound.ServerBoundMessage
import me.znotchill.otdsocket.protocol.serverbound.SetTickRate

class OtdSocketClient(
    private val httpClient: HttpClient,
    private val json: Json = Json {
        classDiscriminator = "type"
        ignoreUnknownKeys = true
    }
) {
    val server = ClientBoundEvents()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private var session: WebSocketSession? = null
    private var receiveJob: Job? = null

    val connected: Boolean
        get() = session?.isActive == true

    suspend fun connect(url: String = "ws://localhost:5050") {
        close()

        val session = httpClient.webSocketSession(
            urlString = url,
        )
        this.session = session

        receiveJob = scope.launch {
            try {
                for (frame in session.incoming) {
                    if (frame !is Frame.Text) continue

                    val message = json.decodeFromString<ClientBoundMessage>(
                        frame.readText()
                    )

                    server.dispatch(message)
                }
            } finally {
                if (this@OtdSocketClient.session === session) {
                    this@OtdSocketClient.session = null
                }
            }
        }
    }

    suspend fun send(message: ServerBoundMessage) {
        val session = session ?: error("Not connected")

        session.send(
            Frame.Text(json.encodeToString(message))
        )
    }

    suspend fun setTickRate(tickRate: Int) {
        send(SetTickRate(tickRate))
    }

    suspend fun close() {
        receiveJob?.cancel()
        receiveJob = null

        session?.close()
        session = null
    }

    fun dispose() {
        scope.cancel()
    }
}