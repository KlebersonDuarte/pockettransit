package io.github.klebersonduarte.pockettransit.city

import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class HttpCityServerTest {
    private val socket = ServerSocket(0, 1, InetAddress.getLoopbackAddress())
    private val server = HttpCityServer("http://127.0.0.1:${socket.localPort}")
    private val request = mutableListOf<String>()

    private fun <T> answering(answer: String, ask: () -> T): T {
        val answering = thread {
            socket.accept().use { connection ->
                request += connection.getInputStream().bufferedReader().lineSequence().takeWhile { it.isNotEmpty() }
                connection.getOutputStream().write(answer.toByteArray())
            }
        }
        try {
            return ask()
        } finally {
            answering.join()
            socket.close()
        }
    }

    @Test
    fun tellsNothingAboutThePhone() {
        val text = answering("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n[]") { server.read("", 10) }

        assertEquals("[]", text)
        assertEquals("GET /v1/cities HTTP/1.1", request.first())
        val names = request.drop(1).map { it.substringBefore(':') }.toSet()
        val expected = setOf("Accept", "Accept-Encoding", "Cache-Control", "Connection", "Host", "Pragma", "User-Agent")
        assertEquals(emptySet<String>(), names - expected)
        assertEquals("User-Agent: PocketTransit", request.single { it.startsWith("User-Agent") })
    }

    @Test
    fun continuesFromAPosition() {
        val answer = "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 4-5/6\r\nContent-Length: 2\r\n\r\nef"
        val (start, text) = answering(answer) {
            server.open("vila/file", 4).use { it.start to it.content.bufferedReader().readText() }
        }

        assertEquals(4L to "ef", start to text)
        assertEquals("Range: bytes=4-", request.single { it.startsWith("Range") })
    }

    @Test
    fun refusesARedirect() {
        answering("HTTP/1.1 302 Found\r\nLocation: http://example.com/\r\nContent-Length: 0\r\n\r\n") {
            assertThrows(CityFailure.WrongAnswer::class.java) { server.read("vila/manifest", 10) }
        }
    }
}
