package io.github.klebersonduarte.pockettransit.guide

import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

/** The names of a trip, for the notifications. The Rust guide reads the positions from the same text. */
class TripCourse(val json: String) {
    class Ride(val line: String, val stops: List<String>, val departure: Long, val isDepartureEstimated: Boolean)

    private val content = JSONObject(json)

    val rides = content.getJSONArray("rides").objects().map { ride ->
        val stops = ride.getJSONArray("stops").objects()
        Ride(
            ride.getString("line"),
            stops.map { it.getString("name") },
            stops.first().getLong("second"),
            stops.first().optBoolean("isEstimated"),
        )
    }
    val destination: String = content.getJSONObject("destination").getString("name")

    val midnightMillis: Long = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT)
        .apply {
            timeZone = TimeZone.getTimeZone(content.getString("timeZone"))
            isLenient = false
        }
        .parse(content.getString("day"))!!
        .time

    val arrivalMillis: Long = midnightMillis + content.getLong("arrival") * 1_000

    init {
        require(rides.isNotEmpty())
    }

    private fun JSONArray.objects() = List(length(), ::getJSONObject)
}
