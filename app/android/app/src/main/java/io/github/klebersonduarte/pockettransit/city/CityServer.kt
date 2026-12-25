package io.github.klebersonduarte.pockettransit.city

import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

interface CityServer {
    /** Opens a file at a position. The answer can start at zero when the server ignores the position. */
    fun open(path: String, from: Long = 0): Answer

    /** A longer text arrives cut. */
    fun read(path: String, most: Int): String = open(path).use { answer ->
        val bytes = ByteArray(most)
        var count = 0
        while (count < most) {
            val read = try {
                answer.content.read(bytes, count, most - count)
            } catch (error: IOException) {
                throw CityFailure.Offline(error)
            }
            if (read < 0) break
            count += read
        }
        String(bytes, 0, count)
    }

    class Answer(val start: Long, val content: InputStream, private val connection: Closeable = Closeable {}) : Closeable {
        override fun close() {
            content.close()
            connection.close()
        }
    }
}

class HttpCityServer(private val address: String) : CityServer {
    override fun open(path: String, from: Long): CityServer.Answer {
        val connection = URL("$address/v1/cities/$path".trimEnd('/')).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = CONNECT_MILLIS
            connection.readTimeout = READ_MILLIS
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.setRequestProperty("Accept-Encoding", "identity")
            // The usual one tells the model of the phone.
            connection.setRequestProperty("User-Agent", "PocketTransit")
            if (from > 0) connection.setRequestProperty("Range", "bytes=$from-")
            val start = when (connection.responseCode) {
                HttpURLConnection.HTTP_OK -> 0
                HttpURLConnection.HTTP_PARTIAL -> startOf(connection.getHeaderField("Content-Range"))
                else -> throw CityFailure.WrongAnswer("the server answered ${connection.responseCode}")
            }
            return CityServer.Answer(start, connection.inputStream) { connection.disconnect() }
        } catch (error: CityFailure) {
            connection.disconnect()
            throw error
        } catch (error: IOException) {
            connection.disconnect()
            throw CityFailure.Offline(error)
        }
    }

    private fun startOf(range: String?): Long =
        Regex("bytes (\\d+)-.*").matchEntire(range.orEmpty())?.groupValues?.get(1)?.toLongOrNull()
            ?: throw CityFailure.WrongAnswer("wrong range")

    private companion object {
        const val CONNECT_MILLIS = 10_000
        const val READ_MILLIS = 20_000
    }
}
