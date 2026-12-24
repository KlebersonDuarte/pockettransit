package io.github.klebersonduarte.pockettransit.guide

import java.util.concurrent.CopyOnWriteArraySet

/** What the service tells the screens, which can be closed at any time. */
object CurrentTrip {
    class State(val course: String, val update: String)

    private val listeners = CopyOnWriteArraySet<(String?) -> Unit>()

    @Volatile var state: State? = null
        private set

    fun listen(listener: (String?) -> Unit) = listeners.add(listener)

    fun forget(listener: (String?) -> Unit) = listeners.remove(listener)

    fun show(course: TripCourse, update: TripUpdate) {
        state = State(course.json, update.json).takeUnless { update.isOver }
        listeners.forEach { it(update.json) }
    }

    fun end() {
        state = null
        listeners.forEach { it(null) }
    }
}
