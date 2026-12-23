package io.github.klebersonduarte.pockettransit.city

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class CityStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private val contents = mapOf(
        "timetable.ptk" to ByteArray(200_000) { it.toByte() },
        "places.ptk" to ByteArray(300) { (it * 7).toByte() },
        "map.pmtiles" to ByteArray(90_000) { (it * 3).toByte() },
    )
    private var usable = Long.MAX_VALUE
    private val store by lazy { CityStore(folder.root, "vila") { usable } }

    private inner class FakeServer(
        private val files: Map<String, ByteArray> = contents,
        private val stopsAfter: Int = Int.MAX_VALUE,
        private val ignoresPosition: Boolean = false,
    ) : CityServer {
        val asked = mutableListOf<Pair<String, Long>>()

        override fun open(path: String, from: Long): CityServer.Answer {
            val name = path.substringAfterLast('/')
            asked += name to from
            val start = if (ignoresPosition) 0 else from
            val content = files.getValue(name).drop(start.toInt()).toByteArray()
            return CityServer.Answer(start, Interrupted(content, stopsAfter))
        }
    }

    private class Interrupted(content: ByteArray, private var left: Int) : InputStream() {
        private val source = content.inputStream()

        override fun read(): Int = throw UnsupportedOperationException()

        override fun read(block: ByteArray, offset: Int, length: Int): Int {
            if (left <= 0) throw IOException("the connection fell")
            val count = source.read(block, offset, minOf(length, left, 10_000))
            left -= maxOf(count, 0)
            return count
        }
    }

    private fun payload(version: String = "v1", format: Int = 1, change: (JSONObject) -> Unit = {}): String {
        val files = contents.map { (name, bytes) ->
            val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
            JSONObject(mapOf("name" to name, "bytes" to bytes.size, "sha256" to digest))
        }
        val payload = JSONObject(mapOf("city" to "vila", "version" to version, "formatVersion" to format))
        return payload.put("files", JSONArray(files)).also(change).toString()
    }

    private fun manifest(version: String = "v1") = CityManifest.fromPayload(payload(version))

    private fun install(
        server: CityServer = FakeServer(),
        manifest: CityManifest = manifest(),
        isCancelled: () -> Boolean = { false },
        onProgress: (Long) -> Unit = {},
    ) = store.install(manifest, server, isCancelled, onProgress)

    @Test
    fun `installs a complete city`() {
        val progress = mutableListOf<Long>()
        assertNull(store.installed())
        val installed = install(onProgress = progress::add)

        for ((name, bytes) in contents) assertArrayEquals(bytes, File(installed.folder, name).readBytes())
        assertEquals(installed.folder, store.installed()?.folder)
        assertEquals(progress.sorted(), progress)
        assertEquals(manifest().bytes, progress.last())
        assertEquals(emptyList<String>(), File(folder.root, "downloads/vila").list()?.toList())
    }

    @Test
    fun `continues from the byte where it stopped`() {
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(stopsAfter = 50_000)) }
        assertNull(store.installed())
        assertEquals(50_000L, store.receivedBytes(manifest()))

        val server = FakeServer()
        install(server)
        assertEquals("timetable.ptk" to 50_000L, server.asked.first())
        assertNotNull(store.installed())
    }

    @Test
    fun `starts again when the server ignores the position`() {
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(stopsAfter = 50_000)) }
        val installed = install(FakeServer(ignoresPosition = true))
        assertArrayEquals(contents["timetable.ptk"], File(installed.folder, "timetable.ptk").readBytes())
    }

    @Test
    fun `refuses a file with a changed byte and downloads it again`() {
        val changed = contents.getValue("places.ptk").copyOf().also { it[9] = 99 }
        val files = contents + ("places.ptk" to changed)
        assertThrows(CityFailure.Damaged::class.java) { install(FakeServer(files)) }
        assertNull(store.installed())

        val server = FakeServer()
        install(server)
        assertEquals(listOf("places.ptk" to 0L, "map.pmtiles" to 0L), server.asked)
    }

    @Test
    fun `refuses a file longer or shorter than announced`() {
        val places = contents.getValue("places.ptk")
        assertThrows(CityFailure.Damaged::class.java) { install(FakeServer(contents + ("places.ptk" to places + 1))) }
        val short = contents + ("places.ptk" to places.copyOf(100))
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(short)) }
        assertNull(store.installed())
    }

    @Test
    fun `keeps the current city until the new one is complete`() {
        install()
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(stopsAfter = 10), manifest("v2")) }
        assertEquals("v1", store.installed()?.manifest?.version)

        install(manifest = manifest("v2"))
        assertEquals("v2", store.installed()?.manifest?.version)
        assertFalse(File(folder.root, "cities/vila/v1").exists())
    }

    @Test
    fun `forgets the unfinished files of another version`() {
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(stopsAfter = 50_000)) }
        val server = FakeServer()
        install(server, manifest("v2"))
        assertEquals(0L, server.asked.first().second)
    }

    @Test
    fun `stops when it is cancelled and continues later`() {
        var received = 0L
        assertThrows(CityFailure.Cancelled::class.java) { install(isCancelled = { received > 20_000 }) { received = it } }
        assertTrue(store.receivedBytes(manifest()) in 20_000 until 200_000)
        assertNotNull(install())
    }

    @Test
    fun `asks for space only for what is missing`() {
        usable = 1_000
        assertThrows(CityFailure.StorageFull::class.java) { install() }
        assertNull(store.installed())
    }

    @Test
    fun `does not open a city with missing or cut files`() {
        val installed = install()
        val map = File(installed.folder, "map.pmtiles")
        map.writeBytes(ByteArray(10))
        assertNull(store.installed())
        map.delete()
        assertNull(store.installed())
        assertNotNull(install())
        File(folder.root, "cities/vila/current").writeText("other")
        assertNull(store.installed())
    }

    @Test
    fun `refuses a manifest that could write outside its folder`() {
        for (change in listOf<(JSONObject) -> Unit>(
            { it.put("version", "../../other") },
            { it.put("version", "") },
            { it.getJSONArray("files").getJSONObject(0).put("name", "../x") },
            { it.getJSONArray("files").getJSONObject(0).put("bytes", -1) },
            { it.getJSONArray("files").getJSONObject(0).put("sha256", "abc") },
            { it.getJSONArray("files").remove(0) },
            { it.remove("files") },
        )) {
            assertThrows(CityFailure.WrongAnswer::class.java) { CityManifest.fromPayload(payload(change = change)) }
        }
        assertThrows(CityFailure.WrongAnswer::class.java) { CityManifest.fromEnvelope("<html>login</html>") }
        assertThrows(CityFailure.NewerVersion::class.java) { CityManifest.fromPayload(payload(format = 2)) }
        val other = CityManifest.fromPayload(payload { it.put("city", "outra") })
        assertThrows(CityFailure.WrongAnswer::class.java) { install(manifest = other) }
    }
}
