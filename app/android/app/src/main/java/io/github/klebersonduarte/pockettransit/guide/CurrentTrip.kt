package io.github.klebersonduarte.pockettransit.guide

import java.util.concurrent.CopyOnWriteArraySet

/** What the service tells the screens, which can be closed at any time. */
object CurrentTrip {
    class State(val course: String, val update: String)

    private val listeners = CopyOnWriteArraySet<(String?) -> Unit>()

    @Volatile var state: State? = null
        private set

    /** After a new start, the trip before can still have an update on the way. */
    @Volatile private var wanted: String? = null

    fun replace(course: String, start: () -> Unit) {
        val before = wanted
        wanted = course
        try {
            start()
        } catch (error: RuntimeException) {
            wanted = before
            throw error
        }
    }

    fun listen(listener: (String?) -> Unit) = listeners.add(listener)

    fun forget(listener: (String?) -> Unit) = listeners.remove(listener)

    fun show(course: TripCourse, update: TripUpdate) {
        if (wanted.let { it != null && it != course.json }) return
        state = State(course.json, update.json).takeUnless { update.isOver }
        listeners.forEach { it(update.json) }
    }

    fun end() {
        state = null
        wanted = null
        listeners.forEach { it(null) }
    }
}
