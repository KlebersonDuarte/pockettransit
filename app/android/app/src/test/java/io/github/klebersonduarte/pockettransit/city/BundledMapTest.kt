package io.github.klebersonduarte.pockettransit.city

import java.io.File
import java.io.IOException
import java.io.InputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class BundledMapTest {
    @get:Rule val folder = TemporaryFolder()

    private val content = "PMTiles".toByteArray() + 3 + ByteArray(5000) { it.toByte() }
    private var copies = 0

    private fun bundledMap(
        version: String = "2",
        bytes: ByteArray = content,
        expected: Long = bytes.size.toLong(),
        usable: Long = Long.MAX_VALUE,
        open: () -> InputStream = { bytes.inputStream() },
    ) = BundledMap(folder.root, version, expected, { usable }) {
        copies++
        open()
    }

    private fun file(path: String) = File(folder.root, path)

    @Test
    fun `copies the map once`() {
        val map = bundledMap().install()
        bundledMap().install()

        assertArrayEquals(content, map.readBytes())
        assertEquals(1, copies)
    }

    @Test
    fun `ignores a copy interrupted by a closed app`() {
        file("2").mkdirs()
        file("2/map.pmtiles.part").writeBytes(content.copyOf(100))

        assertArrayEquals(content, bundledMap().install().readBytes())
        assertFalse(file("2/map.pmtiles.part").exists())
    }

    @Test
    fun `replaces a damaged map`() {
        file("2").mkdirs()
        file("2/map.pmtiles").writeBytes(ByteArray(content.size))

        assertArrayEquals(content, bundledMap().install().readBytes())
    }

    @Test
    fun `removes the previous version only after the new one is ready`() {
        val previous = bundledMap(version = "1").install()
        assertThrows(IOException::class.java) {
            bundledMap(open = { throw IOException("disk") }).install()
        }
        assertTrue(previous.exists())

        bundledMap().install()
        assertFalse(previous.exists())
    }

    @Test
    fun `asks for space before copying`() {
        val error = assertThrows(NotEnoughSpaceException::class.java) { bundledMap(usable = 1000).install() }

        assertTrue(error.neededBytes > content.size)
        assertEquals(0, copies)
    }

    @Test
    fun `refuses an incomplete or different file and leaves nothing behind`() {
        assertThrows(DamagedMapException::class.java) { bundledMap(expected = content.size + 1L).install() }
        assertThrows(DamagedMapException::class.java) { bundledMap(bytes = ByteArray(5000)).install() }
        assertThrows(DamagedMapException::class.java) { bundledMap(bytes = ByteArray(0)).install() }

        assertEquals(emptyList<String>(), file("2").list()?.toList())
    }
}
