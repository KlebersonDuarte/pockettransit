package io.github.klebersonduarte.pockettransit.city

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest

/** Cities on the phone. A version only becomes the current one when it is complete. */
class CityStore(private val directory: File, private val city: String, private val usableBytes: () -> Long) {
    class Installed(val folder: File, val manifest: CityManifest)

    private val versions = File(directory, "cities/$city")
    private val pointer = File(versions, "current")
    private val downloads = File(directory, "downloads/$city")

    fun installed(): Installed? {
        val version = pointer.takeIf { it.isFile }?.readText() ?: return null
        val folder = File(versions, version)
        val manifest = try {
            CityManifest.fromPayload(File(folder, MANIFEST).readText())
        } catch (_: IOException) {
            return null
        }
        val isComplete = manifest.version == version &&
            manifest.files.all { File(folder, it.name).length() == it.bytes }
        return if (isComplete) Installed(folder, manifest) else null
    }

    fun receivedBytes(manifest: CityManifest): Long {
        val folder = File(downloads, manifest.version)
        return manifest.files.sumOf { file ->
            maxOf(File(folder, file.name).length(), partial(folder, file).length()).coerceAtMost(file.bytes)
        }
    }

    fun install(manifest: CityManifest, server: CityServer, isCancelled: () -> Boolean, onProgress: (Long) -> Unit): Installed {
        if (manifest.city != city) throw CityFailure.WrongAnswer("the manifest is of another city")
        val folder = File(downloads, manifest.version)
        downloads.listFiles()?.filter { it.name != manifest.version }?.forEach { it.deleteRecursively() }
        createFolder(folder)
        val needed = manifest.bytes - receivedBytes(manifest) + SPACE_MARGIN
        if (usableBytes() < needed) throw CityFailure.StorageFull(needed)

        var finished = 0L
        onProgress(receivedBytes(manifest))
        for (file in manifest.files) {
            download(manifest, file, folder, server, isCancelled) { onProgress(finished + it) }
            finished += file.bytes
            onProgress(finished)
        }
        write(File(folder, MANIFEST), manifest.payload)
        return activate(folder, manifest)
    }

    private fun activate(folder: File, manifest: CityManifest): Installed {
        createFolder(versions)
        val target = File(versions, manifest.version)
        target.deleteRecursively()
        if (!folder.renameTo(target)) throw IOException("the city cannot be moved")
        write(pointer, manifest.version)
        versions.listFiles()?.filter { it.isDirectory && it.name != manifest.version }?.forEach { it.deleteRecursively() }
        return Installed(target, manifest)
    }

    private fun download(
        manifest: CityManifest,
        file: CityManifest.CityFile,
        folder: File,
        server: CityServer,
        isCancelled: () -> Boolean,
        onProgress: (Long) -> Unit,
    ) {
        val target = File(folder, file.name)
        if (target.length() == file.bytes) return
        target.delete()
        val partial = partial(folder, file)
        if (partial.length() > file.bytes) partial.delete()
        if (partial.length() < file.bytes) {
            server.open("$city/${manifest.version}/${file.name}", partial.length()).use { answer ->
                if (answer.start != 0L && answer.start != partial.length()) throw CityFailure.WrongAnswer("wrong start")
                receive(answer, partial, file.bytes, isCancelled, onProgress)
            }
        }
        if (partial.length() < file.bytes) throw CityFailure.Offline()
        if (partial.length() != file.bytes || sha256(partial) != file.sha256) {
            partial.delete()
            throw CityFailure.Damaged()
        }
        if (!partial.renameTo(target)) throw IOException("the file cannot be finished")
    }

    private fun receive(
        answer: CityServer.Answer,
        partial: File,
        expected: Long,
        isCancelled: () -> Boolean,
        onProgress: (Long) -> Unit,
    ) {
        val block = ByteArray(BLOCK_BYTES)
        var total = answer.start
        FileOutputStream(partial, answer.start > 0).use { output ->
            while (total <= expected) {
                if (isCancelled()) throw CityFailure.Cancelled()
                val count = try {
                    answer.content.read(block)
                } catch (error: IOException) {
                    throw CityFailure.Offline(error)
                }
                if (count < 0) break
                output.write(block, 0, count)
                total += count
                onProgress(total.coerceAtMost(expected))
            }
            output.fd.sync()
        }
    }

    private fun createFolder(folder: File) {
        if (!folder.isDirectory && !folder.mkdirs()) throw IOException("${folder.name} cannot be created")
    }

    companion object {
        private const val MANIFEST = "manifest.json"
        private const val BLOCK_BYTES = 64 * 1024
        private const val SPACE_MARGIN = 10L * 1024 * 1024

        private fun partial(folder: File, file: CityManifest.CityFile) = File(folder, "${file.name}.part")

        private fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            val block = ByteArray(BLOCK_BYTES)
            file.inputStream().use { source ->
                while (true) {
                    val count = source.read(block)
                    if (count < 0) break
                    digest.update(block, 0, count)
                }
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }

        /** Replaces a small file in one step. */
        fun write(target: File, text: String) {
            val unfinished = File(target.parentFile, "${target.name}.part")
            FileOutputStream(unfinished).use {
                it.write(text.toByteArray())
                it.fd.sync()
            }
            if (!unfinished.renameTo(target)) throw IOException("${target.name} cannot be written")
        }
    }
}
