package io.github.klebersonduarte.pockettransit.guide

import org.json.JSONObject

/** What the Rust guide answers after each reading. */
class TripUpdate(val json: String) {
    enum class Stage { TO_STOP, ON_BUS, TO_DESTINATION }

    sealed interface Event {
        data class GetOff(val ride: Int, val isEstimated: Boolean) : Event

        data class Passed(val ride: Int) : Event

        data class OffPath(val ride: Int) : Event

        data class Over(val isArrival: Boolean) : Event
    }

    private val content = JSONObject(json)

    val events: List<Event> = content.getJSONArray("events").let { events ->
        List(events.length()) { index -> eventOf(events.getJSONObject(index)) }
    }
    val stage = when (val name = content.getString("stage")) {
        "toStop" -> Stage.TO_STOP
        "onBus" -> Stage.ON_BUS
        "toDestination" -> Stage.TO_DESTINATION
        else -> throw IllegalArgumentException(name)
    }
    val ride = content.getInt("ride")
    val ridden = content.getDouble("ridden")
    val nextStop = content.getInt("nextStop")
    val stopsLeft = content.getInt("stopsLeft")
    val isEstimated = content.getBoolean("isEstimated")
    val hasPassed = content.getBoolean("hasPassed")
    val isOffPath = content.getBoolean("isOffPath")
    val mustGetOff = content.getBoolean("mustGetOff")
    val isOver = content.getBoolean("isOver")

    /** Whether the alert of this event has nothing more to say. */
    fun solves(event: Event) = when (event) {
        is Event.GetOff -> ride != event.ride || !mustGetOff
        is Event.Passed -> !hasPassed
        is Event.OffPath -> !isOffPath
        is Event.Over -> false
    }

    private fun eventOf(event: JSONObject) = when (val name = event.getString("event")) {
        "getOff" -> Event.GetOff(event.getInt("ride"), event.getBoolean("isEstimated"))
        "passed" -> Event.Passed(event.getInt("ride"))
        "offPath" -> Event.OffPath(event.getInt("ride"))
        "over" -> Event.Over(event.getBoolean("isArrival"))
        else -> throw IllegalArgumentException(name)
    }
}
