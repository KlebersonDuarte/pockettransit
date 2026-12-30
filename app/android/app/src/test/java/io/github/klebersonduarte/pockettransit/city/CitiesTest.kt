package io.github.klebersonduarte.pockettransit.city

import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class CitiesTest {
    @get:Rule val folder = TemporaryFolder()

    private var isTripRunning = false
    private val cities by lazy { Cities(folder.root, { isTripRunning }) { Long.MAX_VALUE } }
    private val content = ByteArray(1_000) { it.toByte() }

    private fun install(city: String) {
        val digest = MessageDigest.getInstance("SHA-256").digest(content).joinToString("") { "%02x".format(it) }
        val files = CityManifest.FILE_NAMES.map {
            JSONObject(mapOf("name" to it, "bytes" to content.size, "sha256" to digest))
        }
        val payload = JSONObject(mapOf("city" to city, "version" to "v1", "formatVersion" to 1))
            .put("createdOn", "2026-06-01")
            .put("files", JSONArray(files))
        val server = object : CityServer {
            override fun open(path: String, from: Long) = CityServer.Answer(0, ByteArrayInputStream(content))
        }
        cities.store(city).install(CityManifest.fromPayload(payload.toString()), server, { false }, {}, {})
    }

    private fun names() = cities.installed().map { it.manifest.city }

    @Test
    fun `starts without a city`() {
        assertEquals(emptyList<String>(), names())
        assertNull(cities.chosen())
        assertThrows(CityFailure.Damaged::class.java) { cities.find("vila") }
    }

    @Test
    fun `opens the only city of the previous version of the application`() {
        install("vila")
        assertEquals("vila", cities.chosen())
    }

    @Test
    fun `remembers the chosen city`() {
        install("aldeia")
        install("vila")
        assertEquals("aldeia", cities.chosen())
        cities.choose("vila")
        assertEquals("vila", cities.chosen())
        assertEquals(listOf("aldeia", "vila"), names())
    }

    @Test
    fun `chooses the same city again without writing`() {
        install("vila")
        cities.choose("vila")
        File(folder.root, "city.part").mkdir()
        cities.choose("vila")
        assertEquals("vila", cities.chosen())
    }

    @Test
    fun `opens another city when the chosen one is gone`() {
        install("aldeia")
        install("vila")
        cities.choose("vila")
        cities.delete("vila")
        assertEquals("aldeia", cities.chosen())
        assertEquals(listOf("aldeia"), names())
    }

    @Test
    fun `frees the space of a deleted city and keeps the other`() {
        install("aldeia")
        install("vila")
        File(folder.root, "downloads/vila/v2").apply { mkdirs() }.resolve("map.pmtiles.part").writeBytes(content)
        assertTrue(cities.store("vila").usedBytes() > 4_000)
        cities.delete("vila")
        assertEquals(0L, cities.store("vila").usedBytes())
        assertNotNull(cities.store("aldeia").installed())
    }

    @Test
    fun `finishes an interrupted deletion in the next start`() {
        install("aldeia")
        install("vila")
        File(folder.root, "cities/vila/current").delete()
        cities.clean()
        assertFalse(File(folder.root, "cities/vila/v1").exists())
        assertNotNull(cities.store("aldeia").installed())
    }

    @Test
    fun `keeps the open city during a trip`() {
        install("aldeia")
        install("vila")
        cities.choose("vila")
        isTripRunning = true
        assertThrows(CityFailure.TripRunning::class.java) { cities.find("aldeia") }
        assertThrows(CityFailure.TripRunning::class.java) { cities.delete("vila") }
        assertEquals("vila", cities.find("vila").manifest.city)
        cities.delete("aldeia")
        assertEquals(listOf("vila"), names())
    }

    @Test
    fun `protects the open city also when the phone is full`() {
        install("aldeia")
        install("vila")
        cities.choose("aldeia")
        File(folder.root, "city.part").mkdir()
        assertThrows(IOException::class.java) { cities.choose("vila") }
        isTripRunning = true
        assertEquals("vila", cities.find("vila").manifest.city)
        assertThrows(CityFailure.TripRunning::class.java) { cities.find("aldeia") }
        assertThrows(CityFailure.TripRunning::class.java) { cities.delete("vila") }
    }

    @Test
    fun `refuses names that could leave the folder`() {
        for (name in listOf("", "..", "../vila", "vila/v1", "Vila", "-vila", "a".repeat(41))) {
            assertThrows(CityFailure.WrongAnswer::class.java) { cities.store(name) }
        }
    }

    @Test
    fun `refuses a city saved in the folder of another`() {
        install("vila")
        File(folder.root, "cities/vila").copyRecursively(File(folder.root, "cities/aldeia"))
        assertEquals(listOf("vila"), names())
    }

    @Test
    fun `reads the list of the server without trusting it`() {
        val text = """[{"city":"vila","name":" Vila ","area":{}},{"city":"../x","name":"X"},
            |{"city":"vila","name":"Outra"},{"city":"sem-nome","name":" "}]""".trimMargin()
        assertEquals(listOf(ListedCity("vila", "Vila")), ListedCity.readList(text))
        assertEquals(80, ListedCity.readList("""[{"city":"a","name":"${"n".repeat(500)}"}]""").single().name.length)
        for (wrong in listOf("", "{}", "<html>", "[1]", """[{"city":"vila"}]""", """[{"city":"vi""", "[".repeat(ListedCity.MOST_BYTES))) {
            assertThrows(CityFailure.WrongAnswer::class.java) { ListedCity.readList(wrong) }
        }
    }
}
