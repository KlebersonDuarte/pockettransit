package io.github.klebersonduarte.pockettransit.city

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest

/** One city on the phone. A version only becomes the current one when it is complete. */
class CityStore(
    private val directory: File,
    private val city: String,
    private val isTripRunning: () -> Boolean,
    private val usableBytes: () -> Long,
) {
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
        val isComplete = manifest.city == city &&
            manifest.version == version &&
            manifest.files.all { File(folder, it.name).length() == it.bytes }
        return if (isComplete) Installed(folder, manifest) else null
    }

    fun isUpdate(manifest: CityManifest): Boolean {
        val current = installed()?.manifest ?: return false
        return manifest.files.toSet() != current.files.toSet() && manifest.createdOn >= current.createdOn
    }

    /** What does not need to be downloaded, including the files that did not change. */
    fun receivedBytes(manifest: CityManifest): Long = receivedBytes(manifest, reusable(manifest, installed()))

    fun install(
        manifest: CityManifest,
        server: CityServer,
        isCancelled: () -> Boolean,
        verify: (File) -> Unit,
        onProgress: (Long) -> Unit,
    ): Installed {
        if (manifest.city != city) throw CityFailure.WrongAnswer("the manifest is of another city")
        val current = installed()
        if (current != null && manifest.createdOn < current.manifest.createdOn) throw CityFailure.Older()
        if (current != null && isTripRunning()) throw CityFailure.TripRunning()
        val folder = File(downloads, manifest.version)
        downloads.listFiles()?.filter { it.name != manifest.version }?.forEach { it.deleteRecursively() }
        createFolder(folder)
        val reusable = reusable(manifest, current)
        val needed = manifest.bytes - receivedBytes(manifest, emptyMap()) + SPACE_MARGIN
        if (usableBytes() < needed) throw CityFailure.StorageFull(needed)

        val held = manifest.files.associateTo(mutableMapOf()) { it.name to heldBytes(folder, it, reusable) }
        fun report(file: CityManifest.CityFile, bytes: Long) {
            held[file.name] = bytes
            onProgress(held.values.sum())
        }
        onProgress(held.values.sum())
        for (file in manifest.files) {
            reusable[file.name]?.let { copy(it, folder, file) }
            download(manifest, file, folder, server, isCancelled) { report(file, it) }
            report(file, file.bytes)
        }
        write(File(folder, MANIFEST), manifest.payload)
        verify(folder)
        if (current != null && isTripRunning()) throw CityFailure.TripRunning()
        return activate(folder, manifest)
    }

    private fun activate(folder: File, manifest: CityManifest): Installed {
        createFolder(versions)
        val target = File(versions, manifest.version)
        target.deleteRecursively()
        if (!folder.renameTo(target)) throw IOException("the city cannot be moved")
        write(pointer, manifest.version)
        return Installed(target, manifest)
    }

    /** The map can still be reading the previous version, so it is only deleted in the next start. */
    fun clean() {
        val current = if (pointer.isFile) installed()?.manifest?.version ?: return else null
        versions.listFiles()?.filter { it.isDirectory && it.name != current }?.forEach { it.deleteRecursively() }
    }

    /** Without the pointer, an interrupted deletion ends in the next start. */
    fun delete() {
        if (pointer.exists() && !pointer.delete()) throw IOException("the city cannot be deleted")
        versions.deleteRecursively()
        downloads.deleteRecursively()
    }

    fun usedBytes(): Long =
        sequenceOf(versions, downloads).flatMap { it.walk() }.filter { it.isFile }.sumOf { it.length() }

    private fun receivedBytes(manifest: CityManifest, reusable: Map<String, File>): Long {
        val folder = File(downloads, manifest.version)
        return manifest.files.sumOf { heldBytes(folder, it, reusable) }
    }

    private fun heldBytes(folder: File, file: CityManifest.CityFile, reusable: Map<String, File>): Long =
        if (file.name in reusable) {
            file.bytes
        } else {
            maxOf(File(folder, file.name).length(), partial(folder, file).length()).coerceAtMost(file.bytes)
        }

    private fun reusable(manifest: CityManifest, current: Installed?): Map<String, File> {
        if (current == null) return emptyMap()
        return manifest.files
            .filter { it in current.manifest.files }
            .associate { it.name to File(current.folder, it.name) }
            .filter { (name, source) -> sha256(source) == manifest.files.first { it.name == name }.sha256 }
    }

    private fun copy(source: File, folder: File, file: CityManifest.CityFile) {
        if (File(folder, file.name).length() == file.bytes) return
        FileOutputStream(partial(folder, file)).use { output ->
            source.inputStream().use { it.copyTo(output) }
            output.fd.sync()
        }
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
