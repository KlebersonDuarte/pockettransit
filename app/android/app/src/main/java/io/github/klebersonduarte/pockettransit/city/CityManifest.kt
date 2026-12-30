package io.github.klebersonduarte.pockettransit.city

import org.json.JSONException
import org.json.JSONObject

/** What the server says about a city. The text is kept as it arrived. */
class CityManifest private constructor(
    val payload: String,
    val city: String,
    val version: String,
    val createdOn: String,
    private val createdAt: Long,
    val files: List<CityFile>,
) {
    data class CityFile(val name: String, val bytes: Long, val sha256: String)

    val bytes = files.sumOf { it.bytes }

    /** Two packages of the same day are told apart by the second. */
    fun isOlderThan(other: CityManifest) =
        compareValuesBy(this, other, CityManifest::createdOn, CityManifest::createdAt) < 0

    companion object {
        const val MOST_BYTES = 64 * 1024
        private const val FORMAT_VERSION = 1
        private const val MOST_FILE_BYTES = 200L * 1024 * 1024
        private val VERSION = Regex("[0-9a-z-]{1,40}")
        private val DAY = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val SHA256 = Regex("[0-9a-f]{64}")
        val FILE_NAMES = setOf("timetable.ptk", "places.ptk", "map.pmtiles")

        fun fromPayload(text: String): CityManifest = try {
            val payload = JSONObject(text)
            if (payload.getInt("formatVersion") > FORMAT_VERSION) throw CityFailure.NewerVersion()
            val files = payload.getJSONArray("files").let { all ->
                (0 until all.length()).map {
                    val file = all.getJSONObject(it)
                    CityFile(file.getString("name"), file.getLong("bytes"), file.getString("sha256"))
                }
            }
            val version = payload.getString("version")
            val createdOn = payload.getString("createdOn")
            val createdAt = if (payload.has("createdAt")) payload.getLong("createdAt") else 0
            val isValid = VERSION.matches(version) &&
                DAY.matches(createdOn) &&
                createdAt >= 0 &&
                files.size == FILE_NAMES.size &&
                files.map { it.name }.toSet() == FILE_NAMES &&
                files.all { it.bytes in 1..MOST_FILE_BYTES && SHA256.matches(it.sha256) }
            if (!isValid) throw CityFailure.WrongAnswer("wrong manifest")
            CityManifest(text, payload.getString("city"), version, createdOn, createdAt, files)
        } catch (error: JSONException) {
            throw CityFailure.WrongAnswer("the manifest cannot be read", error)
        }
    }
}
