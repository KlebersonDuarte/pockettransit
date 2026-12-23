package io.github.klebersonduarte.pockettransit.city

import java.io.File
import java.io.IOException
import java.io.InputStream

class NotEnoughSpaceException(val neededBytes: Long) : IOException("Not enough space for the map")

class DamagedMapException : IOException("The map file is damaged")

class BundledMap(
    private val directory: File,
    private val version: String,
    private val expectedBytes: Long,
    private val usableBytes: () -> Long,
    private val open: () -> InputStream,
) {
    fun install(): File {
        val target = File(File(directory, version), FILE_NAME)
        if (!isComplete(target)) copyTo(target)
        directory.listFiles()?.filter { it.name != version }?.forEach { it.deleteRecursively() }
        return target
    }

    private fun copyTo(target: File) {
        val unfinished = File(target.parentFile, "$FILE_NAME.part")
        unfinished.delete()
        if (usableBytes() < expectedBytes + SPACE_MARGIN) throw NotEnoughSpaceException(expectedBytes + SPACE_MARGIN)
        if (!target.parentFile!!.isDirectory && !target.parentFile!!.mkdirs()) throw IOException("Cannot create the map folder")
        try {
            open().use { source ->
                unfinished.outputStream().use { output ->
                    source.copyTo(output)
                    output.fd.sync()
                }
            }
            if (!isComplete(unfinished)) throw DamagedMapException()
            target.delete()
            if (!unfinished.renameTo(target)) throw IOException("Cannot finish the map copy")
        } finally {
            unfinished.delete()
        }
    }

    private fun isComplete(file: File): Boolean {
        if (!file.isFile || file.length() != expectedBytes || expectedBytes < HEADER.size) return false
        val start = ByteArray(HEADER.size)
        file.inputStream().use { it.read(start) }
        return start.contentEquals(HEADER)
    }

    private companion object {
        const val FILE_NAME = "map.pmtiles"
        const val SPACE_MARGIN = 5L * 1024 * 1024
        val HEADER = "PMTiles".toByteArray() + 3
    }
}
