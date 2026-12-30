package io.github.klebersonduarte.pockettransit.guide

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.github.klebersonduarte.pockettransit.core.TripGuide

/** Follows the trip with the screen off. Only the person starts it, with the application open. */
class TripService : Service() {
    private lateinit var notifications: TripNotifications
    private lateinit var work: Handler
    private lateinit var location: TripLocation
    private lateinit var wake: PowerManager.WakeLock
    private val store by lazy { TripStore(filesDir) }

    private var session: TripSession? = null

    @Volatile
    private var lastStart = 0
    private var openedStart = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        notifications = TripNotifications(this)
        work = Handler(HandlerThread("trip").apply { start() }.looper)
        location = TripLocation(this) { reading ->
            follow { read(reading.elapsedRealtimeNanos / NANOS, reading.latitude, reading.longitude, reading.accuracy.toDouble()) }
        }
        wake = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pockettransit:trip")
            .apply { setReferenceCounted(false) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        lastStart = startId
        if (intent?.action == END) {
            work.post {
                store.clear()
                if (startId == lastStart) finish()
            }
            return START_NOT_STICKY
        }
        try {
            ServiceCompat.startForeground(
                this,
                TripNotifications.TRIP_ID,
                notifications.starting(),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } catch (_: RuntimeException) {
            if (store.read() != null) notifications.interrupted()
            stopSelf()
            return START_NOT_STICKY
        }
        wake.acquire(LONGEST_MILLIS)
        val course = intent?.getStringExtra(COURSE)
        work.post { open(course, startId) }
        return START_STICKY
    }

    override fun onDestroy() {
        location.stop()
        work.removeCallbacksAndMessages(null)
        work.looper.quitSafely()
        if (wake.isHeld) wake.release()
        super.onDestroy()
    }

    private fun open(course: String?, startId: Int) {
        openedStart = startId
        location.stop()
        work.removeCallbacksAndMessages(null)
        notifications.restart()
        val elapsed = SystemClock.elapsedRealtime()
        val wall = System.currentTimeMillis()
        val boot = Settings.Global.getInt(contentResolver, Settings.Global.BOOT_COUNT, 0)
        session = try {
            if (course == null) {
                TripSession.resume(store, wall, elapsed, boot, ::RustFollower)
            } else {
                val trip = TripCourse(course)
                TripSession.start(trip, TripClock.start(trip.midnightMillis, wall, elapsed, boot), elapsed, store, ::RustFollower)
            }
        } catch (_: Exception) {
            store.clear()
            null
        }
        if (session == null) return finish()
        location.start(work.looper)
        beat()
    }

    private fun beat() {
        follow { tick(SystemClock.elapsedRealtime()) }
        if (session != null) work.postDelayed(::beat, BEAT_MILLIS)
    }

    private fun follow(step: TripSession.() -> TripUpdate) {
        val session = session ?: return
        if (openedStart != lastStart) return
        val update = session.step()
        if (update.isOver) this.session = null
        CurrentTrip.show(session.course, update)
        notifications.show(session.course, update)
        if (update.isOver) finish(isTold = true)
        if (update.events.any { it == TripUpdate.Event.Over(isArrival = false) }) notifications.expired()
    }

    private fun finish(isTold: Boolean = false) {
        val start = lastStart
        session = null
        location.stop()
        notifications.dismissAlert()
        if (!isTold) CurrentTrip.end()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf(start)
    }

    private class RustFollower(course: String, saved: String?, second: Long) : Follower {
        private val guide = TripGuide(course, saved, second)

        override fun read(second: Long, lat: Double, lon: Double, accuracy: Double) = guide.read(second, lat, lon, accuracy)

        override fun tick(second: Long) = guide.tick(second)

        override fun save() = guide.save()
    }

    companion object {
        const val END = "end"
        private const val COURSE = "course"
        private const val NANOS = 1_000_000L
        private const val BEAT_MILLIS = 5_000L
        private const val LONGEST_MILLIS = 6 * 60 * 60 * 1_000L

        fun start(context: Context, course: String) = CurrentTrip.replace(course) {
            ContextCompat.startForegroundService(context, Intent(context, TripService::class.java).putExtra(COURSE, course))
        }

        fun resume(context: Context) =
            ContextCompat.startForegroundService(context, Intent(context, TripService::class.java))

        fun end(context: Context) {
            context.startService(Intent(context, TripService::class.java).setAction(END))
        }
    }
}
