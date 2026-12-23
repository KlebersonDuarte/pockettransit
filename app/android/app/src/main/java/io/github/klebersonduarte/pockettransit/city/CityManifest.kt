package io.github.klebersonduarte.pockettransit.city

import org.json.JSONException
import org.json.JSONObject

/** What the server says about a city. The text is kept as it arrived. */
class CityManifest private constructor(
    val payload: String,
    val city: String,
    val version: String,
    val files: List<CityFile>,
) {
    data class CityFile(val name: String, val bytes: Long, val sha256: String)

    val bytes = files.sumOf { it.bytes }

    companion object {
        const val MOST_LETTERS = 64 * 1024
        private const val FORMAT_VERSION = 1
        private const val MOST_FILE_BYTES = 200L * 1024 * 1024
        private val VERSION = Regex("[0-9a-z-]{1,40}")
        private val SHA256 = Regex("[0-9a-f]{64}")
        val FILE_NAMES = setOf("timetable.ptk", "places.ptk", "map.pmtiles")

        fun fromEnvelope(text: String): CityManifest = parse { fromPayload(JSONObject(text).getString("payload")) }

        fun fromPayload(text: String): CityManifest = parse {
            val payload = JSONObject(text)
            if (payload.getInt("formatVersion") > FORMAT_VERSION) throw CityFailure.NewerVersion()
            val files = payload.getJSONArray("files").let { all ->
                (0 until all.length()).map {
                    val file = all.getJSONObject(it)
                    CityFile(file.getString("name"), file.getLong("bytes"), file.getString("sha256"))
                }
            }
            val version = payload.getString("version")
            val isValid = VERSION.matches(version) &&
                files.size == FILE_NAMES.size &&
                files.map { it.name }.toSet() == FILE_NAMES &&
                files.all { it.bytes in 1..MOST_FILE_BYTES && SHA256.matches(it.sha256) }
            if (!isValid) throw CityFailure.WrongAnswer("wrong manifest")
            CityManifest(text, payload.getString("city"), version, files)
        }

        private fun parse(read: () -> CityManifest): CityManifest =
            try {
                read()
            } catch (error: JSONException) {
                throw CityFailure.WrongAnswer("the manifest cannot be read", error)
            }
    }
}
