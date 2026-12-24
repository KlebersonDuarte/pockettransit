package io.github.klebersonduarte.pockettransit.guide

import java.io.File
import java.io.IOException
import org.json.JSONException
import org.json.JSONObject

/** The trip in progress, private to the application and deleted when it ends. */
class TripStore(directory: File) {
    class Saved(val course: TripCourse, val clock: JSONObject, val progress: String)

    private val folder = File(directory, "trip")
    private val course = File(folder, "course.json")
    private val progress = File(folder, "progress.json")

    fun start(trip: TripCourse, clock: TripClock, saved: String) {
        clear()
        if (!folder.mkdirs()) throw IOException("no place for the trip")
        write(course, trip.json)
        keep(clock, saved)
    }

    fun keep(clock: TripClock, saved: String) =
        write(progress, JSONObject().put("clock", clock.toJson()).put("progress", saved).toString())

    fun read(): Saved? = try {
        val content = JSONObject(progress.readText())
        Saved(TripCourse(course.readText()), content.getJSONObject("clock"), content.getString("progress"))
    } catch (_: IOException) {
        null
    } catch (_: JSONException) {
        null
    }

    fun clear() {
        folder.deleteRecursively()
    }

    private fun write(target: File, text: String) {
        val draft = File(folder, "${target.name}.new")
        draft.outputStream().use {
            it.write(text.toByteArray())
            it.fd.sync()
        }
        if (!draft.renameTo(target)) throw IOException("the trip cannot be saved")
    }
}
