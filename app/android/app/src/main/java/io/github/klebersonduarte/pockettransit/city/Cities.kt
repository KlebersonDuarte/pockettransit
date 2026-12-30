package io.github.klebersonduarte.pockettransit.city

import java.io.File

/** Every city on the phone, and which one opens with the application. */
class Cities(
    private val directory: File,
    private val isTripRunning: () -> Boolean,
    private val usableBytes: () -> Long,
) {
    private val pointer = File(directory, "city")

    /** The pointer cannot follow the open city when the phone is full. */
    @Volatile private var open: String? = null

    fun store(city: String): CityStore {
        if (!NAME.matches(city)) throw CityFailure.WrongAnswer("wrong name of a city")
        return CityStore(directory, city, isTripRunning, usableBytes)
    }

    fun installed(): List<CityStore.Installed> = stores().mapNotNull { it.installed() }

    fun chosen(): String? {
        val names = installed().map { it.manifest.city }
        val saved = pointer.takeIf { it.isFile }?.readText()
        return names.find { it == open } ?: names.find { it == saved } ?: names.firstOrNull()
    }

    fun find(city: String): CityStore.Installed {
        if (isTripRunning() && chosen().let { it != null && it != city }) throw CityFailure.TripRunning()
        return store(city).installed() ?: throw CityFailure.Damaged()
    }

    fun choose(city: String) {
        open = city
        if (!pointer.isFile || pointer.readText() != city) CityStore.write(pointer, city)
    }

    fun delete(city: String) {
        if (isTripRunning() && chosen() == city) throw CityFailure.TripRunning()
        store(city).delete()
    }

    fun clean() = stores().forEach { it.clean() }

    private fun stores(): List<CityStore> =
        File(directory, "cities").listFiles().orEmpty()
            .filter { it.isDirectory && NAME.matches(it.name) }
            .sortedBy { it.name }
            .map { store(it.name) }

    companion object {
        val NAME = Regex("[a-z0-9][a-z0-9-]{0,39}")
    }
}
