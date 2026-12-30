package io.github.klebersonduarte.pockettransit.guide

import java.io.IOException

/** The Rust guide, which the tests replace. */
interface Follower {
    fun read(second: Long, lat: Double, lon: Double, accuracy: Double): String

    fun tick(second: Long): String

    fun save(): String
}

/** One trip from the start to the end. Used by a single thread. */
class TripSession(
    val course: TripCourse,
    private val clock: TripClock,
    private val follower: Follower,
    private val store: TripStore,
) {
    private var savedAt: Long? = null

    fun read(elapsedMillis: Long, lat: Double, lon: Double, accuracy: Double): TripUpdate {
        val second = clock.secondAt(elapsedMillis)
        return keep(second, TripUpdate(follower.read(second, lat, lon, accuracy)))
    }

    fun tick(elapsedMillis: Long): TripUpdate {
        val second = clock.secondAt(elapsedMillis)
        return keep(second, TripUpdate(follower.tick(second)))
    }

    /** An alert is saved at once, so it never happens again after a forced close. */
    private fun keep(second: Long, update: TripUpdate): TripUpdate {
        if (update.isOver) {
            store.clear()
        } else if (update.events.isNotEmpty() || savedAt?.let { second - it >= SAVE_SECONDS } != false) {
            savedAt = second
            try {
                store.keep(clock, follower.save())
            } catch (_: IOException) {
                return update
            }
        }
        return update
    }

    companion object {
        const val SAVE_SECONDS = 10L

        fun start(
            course: TripCourse,
            clock: TripClock,
            elapsedMillis: Long,
            store: TripStore,
            follow: (course: String, saved: String?, second: Long) -> Follower,
        ): TripSession {
            val follower = follow(course.json, null, clock.secondAt(elapsedMillis))
            try {
                store.start(course, clock, follower.save())
            } catch (_: IOException) {
                store.clear()
            }
            return TripSession(course, clock, follower, store)
        }

        fun resume(
            store: TripStore,
            wallMillis: Long,
            elapsedMillis: Long,
            boot: Int,
            follow: (course: String, saved: String?, second: Long) -> Follower,
        ): TripSession? {
            val saved = store.read() ?: return null
            val clock = TripClock.fromJson(saved.clock, elapsedMillis, boot)
                ?: TripClock.start(saved.course.midnightMillis, wallMillis, elapsedMillis, boot)
            val follower = follow(saved.course.json, saved.progress, clock.secondAt(elapsedMillis))
            return TripSession(saved.course, clock, follower, store)
        }
    }
}
