package io.github.klebersonduarte.pockettransit.guide

import org.json.JSONObject

/**
 * Seconds since the midnight of the trip. Counted from the start of the trip, so a change of
 * the clock or of the time zone does not move it.
 */
class TripClock private constructor(private val second: Long, private val elapsedMillis: Long, private val boot: Int) {
    fun secondAt(elapsedMillis: Long) = second + Math.floorDiv(elapsedMillis - this.elapsedMillis, 1_000L)

    fun toJson() = JSONObject().put("second", second).put("elapsed", elapsedMillis).put("boot", boot)

    companion object {
        fun start(midnightMillis: Long, wallMillis: Long, elapsedMillis: Long, boot: Int) =
            TripClock(Math.floorDiv(wallMillis - midnightMillis, 1_000L), elapsedMillis, boot)

        /** Null after a restart of the phone, which starts the elapsed time again. */
        fun fromJson(json: JSONObject, elapsedMillis: Long, boot: Int): TripClock? {
            val clock = TripClock(json.getLong("second"), json.getLong("elapsed"), json.getInt("boot"))
            return clock.takeIf { it.boot == boot && it.elapsedMillis <= elapsedMillis }
        }
    }
}
