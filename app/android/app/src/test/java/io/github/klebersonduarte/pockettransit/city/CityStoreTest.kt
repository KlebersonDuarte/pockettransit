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
    private var isTripRunning = false
    private val store by lazy { CityStore(folder.root, "vila", { isTripRunning }) { usable } }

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

    private fun payload(
        version: String = "v1",
        format: Int = 1,
        createdOn: String = "2026-06-01",
        contents: Map<String, ByteArray> = this.contents,
        change: (JSONObject) -> Unit = {},
    ): String {
        val files = contents.map { (name, bytes) ->
            val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
            JSONObject(mapOf("name" to name, "bytes" to bytes.size, "sha256" to digest))
        }
        val payload = JSONObject(mapOf("city" to "vila", "version" to version, "formatVersion" to format))
            .put("createdOn", createdOn)
        return payload.put("files", JSONArray(files)).also(change).toString()
    }

    private fun manifest(version: String = "v1") = CityManifest.fromPayload(payload(version))

    private fun install(
        server: CityServer = FakeServer(),
        manifest: CityManifest = manifest(),
        isCancelled: () -> Boolean = { false },
        verify: (File) -> Unit = {},
        onProgress: (Long) -> Unit = {},
    ) = store.install(manifest, server, isCancelled, verify, onProgress)

    private val newContents = contents + ("timetable.ptk" to ByteArray(150_000) { (it * 5).toByte() })

    private fun newer(createdOn: String = "2026-07-01") =
        CityManifest.fromPayload(payload("v2", createdOn = createdOn, contents = newContents))

    @Test
    fun `the progress of an update never goes back`() {
        install()
        val seen = mutableListOf<Long>()
        install(FakeServer(newContents), newer()) { seen += it }
        assertEquals(seen.sorted(), seen)
        assertEquals(contents.getValue("map.pmtiles").size + 300L, seen.first())
        assertEquals(newer().bytes, seen.last())
    }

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
        assertThrows(CityFailure.Offline::class.java) { install(FakeServer(newContents, stopsAfter = 10), newer()) }
        assertEquals("v1", store.installed()?.manifest?.version)

        install(FakeServer(newContents), newer())
        assertEquals("v2", store.installed()?.manifest?.version)
        assertTrue(File(folder.root, "cities/vila/v1").exists())
        store.clean()
        assertFalse(File(folder.root, "cities/vila/v1").exists())
        assertEquals("v2", store.installed()?.manifest?.version)
    }

    @Test
    fun `downloads only the files that changed`() {
        install()
        assertFalse(store.isUpdate(CityManifest.fromPayload(payload("v2", createdOn = "2026-07-01"))))
        assertTrue(store.isUpdate(newer()))
        assertEquals(newer().bytes - 150_000, store.receivedBytes(newer()))

        val server = FakeServer(newContents)
        val installed = install(server, newer())
        assertEquals(listOf("timetable.ptk" to 0L), server.asked)
        for ((name, bytes) in newContents) assertArrayEquals(bytes, File(installed.folder, name).readBytes())
        assertFalse(store.isUpdate(newer()))
    }

    @Test
    fun `does not reuse a file that got damaged on the phone`() {
        val map = File(install().folder, "map.pmtiles")
        map.writeBytes(map.readBytes().also { it[5] = 99 })
        val server = FakeServer(newContents)
        install(server, newer())
        assertEquals(listOf("timetable.ptk", "map.pmtiles"), server.asked.map { it.first })
        assertArrayEquals(contents["map.pmtiles"], File(store.installed()!!.folder, "map.pmtiles").readBytes())
    }

    @Test
    fun `repairs the same version`() {
        val timetable = File(install().folder, "timetable.ptk")
        timetable.writeBytes(ByteArray(200_000))
        assertFalse(store.isUpdate(manifest()))
        install()
        assertArrayEquals(contents["timetable.ptk"], timetable.readBytes())
    }

    @Test
    fun `refuses a city older than the installed one`() {
        install(FakeServer(newContents), newer())
        assertFalse(store.isUpdate(manifest()))
        assertThrows(CityFailure.Older::class.java) { install() }
        assertEquals("v2", store.installed()?.manifest?.version)
        assertTrue(store.isUpdate(CityManifest.fromPayload(payload("v3", createdOn = "2026-07-01"))))
    }

    @Test
    fun `tells apart two packages of the same day`() {
        fun createdAt(second: Long, version: String, contents: Map<String, ByteArray>) =
            CityManifest.fromPayload(payload(version, contents = contents) { it.put("createdAt", second) })
        install(manifest = manifest())
        val second = createdAt(1_780_300_000, "v2", newContents)
        assertTrue(store.isUpdate(second))
        install(FakeServer(newContents), second)
        val first = createdAt(1_780_200_000, "v1", contents)
        assertFalse(store.isUpdate(first))
        assertThrows(CityFailure.Older::class.java) { install(manifest = first) }
        assertFalse(store.isUpdate(manifest()))
    }

    @Test
    fun `never changes the city during a trip`() {
        isTripRunning = true
        install()
        assertThrows(CityFailure.TripRunning::class.java) { install(FakeServer(newContents), newer()) }

        isTripRunning = false
        assertThrows(CityFailure.TripRunning::class.java) {
            install(FakeServer(newContents), newer()) { isTripRunning = true }
        }
        assertEquals("v1", store.installed()?.manifest?.version)

        isTripRunning = false
        val server = FakeServer(newContents)
        install(server, newer())
        assertEquals(emptyList<Pair<String, Long>>(), server.asked)
        assertEquals("v2", store.installed()?.manifest?.version)
    }

    @Test
    fun `keeps the current city when the new one cannot be opened`() {
        install()
        assertThrows(IllegalStateException::class.java) {
            install(FakeServer(newContents), newer(), verify = { throw IllegalStateException() })
        }
        assertEquals("v1", store.installed()?.manifest?.version)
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
            { it.put("createdOn", "soon") },
            { it.put("createdAt", -1) },
            { it.put("createdAt", "soon") },
            { it.remove("createdOn") },
            { it.getJSONArray("files").getJSONObject(0).put("name", "../x") },
            { it.getJSONArray("files").getJSONObject(0).put("bytes", -1) },
            { it.getJSONArray("files").getJSONObject(0).put("sha256", "abc") },
            { it.getJSONArray("files").remove(0) },
            { it.remove("files") },
        )) {
            assertThrows(CityFailure.WrongAnswer::class.java) { CityManifest.fromPayload(payload(change = change)) }
        }
        assertThrows(CityFailure.WrongAnswer::class.java) { CityManifest.fromPayload("<html>login</html>") }
        assertThrows(CityFailure.NewerVersion::class.java) { CityManifest.fromPayload(payload(format = 2)) }
        val other = CityManifest.fromPayload(payload { it.put("city", "outra") })
        assertThrows(CityFailure.WrongAnswer::class.java) { install(manifest = other) }
    }
}
