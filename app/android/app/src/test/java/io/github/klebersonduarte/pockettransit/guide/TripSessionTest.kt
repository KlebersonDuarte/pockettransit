package io.github.klebersonduarte.pockettransit.guide

import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class TripSessionTest {
    @get:Rule val folder = TemporaryFolder()

    private val contract = JSONObject(File("../../../contracts/guide.json").readText())
    private val course = TripCourse(contract.getJSONObject("course").toString())
    private val updates = contract.getJSONArray("updates").let { all ->
        List(all.length()) { all.getJSONObject(it) }.associate { it.getString("at") to it.getJSONObject("update").toString() }
    }
    private var wallMillis = course.midnightMillis + 28_800_000
    private val store by lazy { TripStore(folder.root) { wallMillis } }
    private val clock = TripClock.start(course.midnightMillis, course.midnightMillis + 28_800_000, 5_000, BOOT)

    private inner class FakeFollower : Follower {
        var next = updates.getValue("riding")
        var saves = 0
        val seconds = mutableListOf<Long>()

        override fun read(second: Long, lat: Double, lon: Double, accuracy: Double) = tick(second)

        override fun tick(second: Long): String {
            seconds += second
            return next
        }

        override fun save() = "saved ${saves++}"
    }

    private val follower = FakeFollower()

    private fun start() = TripSession.start(course, clock, 5_000, store) { _, _, _ -> follower }

    @Test fun readsTheTripAndTheAnswersOfRust() {
        assertEquals("101", course.rides.single().line)
        assertEquals("Estação Norte", course.rides.single().stops.last())
        assertEquals("Biblioteca", course.destination)
        assertEquals(1_781_060_400_000, course.midnightMillis)
        assertEquals(TripUpdate.Stage.TO_STOP, TripUpdate(updates.getValue("start")).stage)
        assertEquals(1, TripUpdate(updates.getValue("riding")).nextStop)
        assertEquals(
            listOf(TripUpdate.Event.GetOff(0, isEstimated = false)),
            TripUpdate(updates.getValue("getOff")).events,
        )
        assertTrue(TripUpdate(updates.getValue("lost")).isEstimated)
        val estimated = TripUpdate.Event.GetOff(0, isEstimated = true)
        assertFalse(TripUpdate(updates.getValue("getOff")).solves(estimated))
        assertTrue(TripUpdate(updates.getValue("riding")).solves(estimated))
        assertEquals(listOf(TripUpdate.Event.Over(isArrival = false)), TripUpdate(updates.getValue("over")).events)
    }

    @Test fun countsTheTimeWithoutTheClockOfThePhone() {
        assertEquals(28_800, clock.secondAt(5_000))
        assertEquals(28_861, clock.secondAt(66_900))
        assertEquals(28_799, clock.secondAt(4_500))
        val saved = JSONObject(clock.toJson().toString())
        assertEquals(28_900L, TripClock.fromJson(saved, 105_000, BOOT)?.secondAt(105_000))
        assertNull(TripClock.fromJson(saved, 105_000, BOOT + 1))
        assertNull(TripClock.fromJson(saved, 4_000, BOOT))
    }

    @Test fun savesAnAlertAtOnceAndTheRestNowAndThen() {
        val session = start()
        for (step in 0..20) session.tick(5_000L + 2_000 * step)
        assertEquals(1 + 5, follower.saves)
        follower.next = updates.getValue("getOff")
        session.tick(47_000)
        assertEquals("saved 6", store.read()?.progress)
    }

    @Test fun continuesAfterTheProcessWasKilled() {
        start()
        var received: List<Any?> = emptyList()
        val session = TripSession.resume(store, 0, 65_000, BOOT) { text, saved, second ->
            received = listOf(text, saved, second)
            follower
        }
        assertNotNull(session)
        assertEquals(listOf(course.json, "saved 0", 28_860L), received)
    }

    @Test fun usesTheClockAfterThePhoneRestarted() {
        start()
        var second = 0L
        TripSession.resume(store, course.midnightMillis + 30_000_000, 1_000, BOOT + 1) { _, _, now ->
            second = now
            follower
        }
        assertEquals(30_000, second)
    }

    @Test fun forgetsTheTripWhenItEnds() {
        val session = start()
        follower.next = updates.getValue("over")
        assertTrue(session.tick(9_000).isOver)
        assertNull(store.read())
        assertFalse(File(folder.root, "trip").exists())
        assertNull(TripSession.resume(store, 0, 0, BOOT) { _, _, _ -> follower })
    }

    @Test fun aNewTripReplacesTheOldOne() {
        start()
        store.keep(clock, "old")
        start()
        assertEquals("saved 1", store.read()?.progress)
    }

    @Test fun aDamagedTripIsNotContinued() {
        start()
        File(folder.root, "trip/progress.json").writeText("{\"clock\":")
        assertNull(store.read())
    }

    @Test fun aFullPhoneDoesNotStopTheTrip() {
        val session = start()
        File(folder.root, "trip").deleteRecursively()
        assertThrows(IOException::class.java) { store.keep(clock, "") }
        assertFalse(session.tick(60_000).isOver)
    }

    @Test fun aFullPhoneDoesNotStopTheStart() {
        val file = folder.newFile("full")
        val session = TripSession.start(course, clock, 5_000, TripStore(file)) { _, _, _ -> follower }
        assertFalse(session.tick(60_000).isOver)
    }

    @Test fun aTripThatNobodyEndedIsDeletedTheNextDay() {
        start()
        wallMillis = course.arrivalMillis + 5 * 3_600_000
        assertNotNull(store.read())
        wallMillis = course.arrivalMillis + 7 * 3_600_000
        assertNull(store.read())
        assertFalse(File(folder.root, "trip").exists())
    }

    @Test fun anUpdateOfTheTripBeforeIsNotShown() {
        val next = TripCourse(JSONObject(course.json).put("arrival", 40_000).toString())
        val seen = mutableListOf<String?>()
        val listener: (String?) -> Unit = { seen += it }
        CurrentTrip.listen(listener)
        try {
            val riding = TripUpdate(updates.getValue("riding"))
            CurrentTrip.show(course, riding)
            CurrentTrip.replace(next.json) {}
            CurrentTrip.show(course, TripUpdate(updates.getValue("over")))
            assertEquals(listOf<String?>(riding.json), seen)
            CurrentTrip.show(next, riding)
            assertEquals(next.json, CurrentTrip.state?.course)
            assertThrows(IllegalStateException::class.java) { CurrentTrip.replace(course.json) { error("refused") } }
            CurrentTrip.show(next, riding)
            assertEquals(3, seen.size)
        } finally {
            CurrentTrip.end()
            CurrentTrip.forget(listener)
        }
    }

    @Test fun knowsWhichDepartureIsApproximate() {
        val changed = JSONObject(course.json)
        val first = changed.getJSONArray("rides").getJSONObject(0).getJSONArray("stops").getJSONObject(0)
        assertTrue(TripCourse(first.put("isEstimated", true).let { changed.toString() }).rides[0].isDepartureEstimated)
        first.remove("isEstimated")
        assertFalse(TripCourse(changed.toString()).rides[0].isDepartureEstimated)
    }

    @Test fun refusesATripWithoutRides() {
        val empty = JSONObject(course.json).put("rides", JSONArray())
        assertThrows(IllegalArgumentException::class.java) { TripCourse(empty.toString()) }
    }

    private companion object {
        const val BOOT = 7
    }
}
