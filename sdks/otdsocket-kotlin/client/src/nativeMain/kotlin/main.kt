import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import kotlinx.coroutines.runBlocking
import me.znotchill.otdsocket.client.OtdSocketClient

fun main() = runBlocking {
    val client = OtdSocketClient(HttpClient(CIO))
    client.connect()
    
    client.server.penReport = { event ->
        println(event)
    }
}