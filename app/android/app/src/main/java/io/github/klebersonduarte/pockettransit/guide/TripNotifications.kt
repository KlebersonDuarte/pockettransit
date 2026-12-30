package io.github.klebersonduarte.pockettransit.guide

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import io.github.klebersonduarte.pockettransit.MainActivity
import io.github.klebersonduarte.pockettransit.R
import io.github.klebersonduarte.pockettransit.guide.TripUpdate.Event
import io.github.klebersonduarte.pockettransit.guide.TripUpdate.Stage
import java.util.Locale

class TripNotifications(private val context: Context) {
    private val manager = NotificationManagerCompat.from(context)
    private var alerted: Event? = null
    private var shown: List<Any?>? = null

    init {
        createChannels(context)
    }

    /** The first one, before any reading. */
    fun starting(): Notification = trip()
        .setContentTitle(context.getString(R.string.trip_channel))
        .build()

    fun show(course: TripCourse, update: TripUpdate) {
        for (event in update.events) {
            when (event) {
                is Event.GetOff -> getOff(course, event)
                is Event.Passed -> alert(
                    context.getString(R.string.passed_title),
                    context.getString(R.string.passed_text, course.rides[event.ride].stops.last()),
                )
                is Event.OffPath -> alert(
                    context.getString(R.string.off_path_title),
                    context.getString(R.string.off_path_text),
                )
                is Event.Over -> Unit
            }
            alerted = event
        }
        val isSolved = when (val event = alerted) {
            is Event.GetOff -> update.ride != event.ride || update.stage != Stage.ON_BUS
            is Event.Passed -> !update.hasPassed
            is Event.OffPath -> !update.isOffPath
            is Event.Over, null -> false
        }
        if (isSolved) dismissAlert()

        val progress = (update.ridden * STEPS).toInt()
        val content = listOf(
            update.stage, update.ride, update.nextStop, update.isEstimated, update.isOffPath, progress,
        )
        if (content != shown) {
            shown = content
            post(TRIP_ID, inProgress(course, update, progress))
        }
    }

    fun dismissAlert() {
        alerted = null
        manager.cancel(ALERT_ID)
    }

    /** Forgets the trip before, so the first content of the next one is always shown. */
    fun restart() {
        dismissAlert()
        manager.cancel(ENDED_ID)
        shown = null
    }

    /** The trip ended by the timetable, and nobody would know that the alert is off. */
    fun expired() = post(
        ENDED_ID,
        base(TRIP)
            .setContentTitle(context.getString(R.string.ended_title))
            .setContentText(context.getString(R.string.ended_text))
            .setAutoCancel(true)
            .build(),
    )

    /** Android stopped the service and lets only the person start it again. */
    fun interrupted() = post(
        ALERT_ID,
        base(ALERT)
            .setContentTitle(context.getString(R.string.interrupted_title))
            .setContentText(context.getString(R.string.interrupted_text))
            .setAutoCancel(true)
            .build(),
    )

    private fun getOff(course: TripCourse, event: Event.GetOff) {
        val stop = course.rides[event.ride].stops.last()
        val text = if (event.isEstimated) R.string.get_off_estimated else R.string.get_off_text
        alert(context.getString(R.string.get_off_title), context.getString(text, stop))
    }

    private fun alert(title: String, text: String) {
        manager.cancel(ALERT_ID)
        post(
            ALERT_ID,
            base(ALERT)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setSound(bell(context))
                .setVibrate(VIBRATION)
                .setAutoCancel(true)
                .setTimeoutAfter(ALERT_MILLIS)
                .build(),
        )
        if (!canAlert(context) || isSilenced()) vibrate()
    }

    /** The channel does not vibrate in these modes, and the person still asked for this alert. */
    private fun isSilenced(): Boolean {
        val audio = ContextCompat.getSystemService(context, AudioManager::class.java)
        val filter = ContextCompat.getSystemService(context, NotificationManager::class.java)?.currentInterruptionFilter
        return audio?.ringerMode == AudioManager.RINGER_MODE_SILENT ||
            (filter != null && filter > NotificationManager.INTERRUPTION_FILTER_ALL)
    }

    @Suppress("DEPRECATION")
    private fun vibrate() {
        val vibrator = ContextCompat.getSystemService(context, Vibrator::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val sound = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
            vibrator.vibrate(VibrationEffect.createWaveform(VIBRATION, -1), sound)
        } else {
            vibrator.vibrate(VIBRATION, -1)
        }
    }

    private fun boardingText(ride: TripCourse.Ride) =
        if (ride.isDepartureEstimated) R.string.take_line_about else R.string.take_line_text

    private fun inProgress(course: TripCourse, update: TripUpdate, progress: Int): Notification {
        val ride = course.rides[update.ride]
        val left = update.stopsLeft + 1
        val stopsLeft = context.resources.getQuantityString(R.plurals.stops_left, left, left)
        val (title, text) = when (update.stage) {
            Stage.TO_STOP ->
                context.getString(R.string.take_line, ride.line) to
                    context.getString(boardingText(ride), ride.stops.first(), timeOf(ride.departure))
            Stage.ON_BUS ->
                context.getString(R.string.leave_at, ride.stops.last()) to
                    context.getString(R.string.next_stop, stopsLeft, ride.stops[update.nextStop])
            Stage.TO_DESTINATION ->
                context.getString(R.string.walk_to, course.destination) to context.getString(R.string.last_walk)
        }
        val detail = when {
            update.isOffPath -> context.getString(R.string.off_path_title)
            update.isEstimated -> context.getString(R.string.by_timetable, text)
            else -> text
        }
        val notification = trip().setContentTitle(title).setContentText(detail)
        if (update.stage == Stage.ON_BUS) {
            notification
                .setShortCriticalText(if (left == 1) context.getString(R.string.next_short) else stopsLeft)
                .setStyle(
                    NotificationCompat.ProgressStyle()
                        .setProgressSegments(listOf(NotificationCompat.ProgressStyle.Segment(STEPS).setColor(RAIL)))
                        .setProgress(progress),
                )
        }
        return notification.build()
    }

    private fun trip(): NotificationCompat.Builder {
        val end = PendingIntent.getService(
            context,
            1,
            Intent(context, TripService::class.java).setAction(TripService.END),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return base(TRIP)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setRequestPromotedOngoing(true)
            .addAction(0, context.getString(R.string.end_trip), end)
    }

    private fun base(channel: String): NotificationCompat.Builder {
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stop_button)
            .setColor(RAIL)
            .setContentIntent(open)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
    }

    @SuppressLint("MissingPermission")
    private fun post(id: Int, notification: Notification) {
        if (manager.areNotificationsEnabled()) manager.notify(id, notification)
    }

    private fun timeOf(second: Long): String {
        val minutes = Math.floorMod(second, DAY_SECONDS) / 60
        return String.format(Locale.ROOT, "%02d:%02d", minutes / 60, minutes % 60)
    }

    companion object {
        const val TRIP_ID = 1
        private const val ALERT_ID = 2
        private const val ENDED_ID = 3
        private const val TRIP = "trip"
        private const val ALERT = "get_off"
        private const val RAIL = 0xFFFF7F2A.toInt()
        private const val STEPS = 100
        private const val DAY_SECONDS = 86_400L
        private const val ALERT_MILLIS = 15 * 60 * 1_000L
        private val VIBRATION = longArrayOf(0, 700, 250, 700, 250, 1_300)

        fun createChannels(context: Context) {
            val sound = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            NotificationManagerCompat.from(context).createNotificationChannelsCompat(
                listOf(
                    NotificationChannelCompat.Builder(TRIP, NotificationManagerCompat.IMPORTANCE_LOW)
                        .setName(context.getString(R.string.trip_channel))
                        .setShowBadge(false)
                        .build(),
                    NotificationChannelCompat.Builder(ALERT, NotificationManagerCompat.IMPORTANCE_HIGH)
                        .setName(context.getString(R.string.alert_channel))
                        .setDescription(context.getString(R.string.alert_channel_about))
                        .setSound(bell(context), sound)
                        .setVibrationEnabled(true)
                        .setVibrationPattern(VIBRATION)
                        .build(),
                ),
            )
        }

        /** False when the person turned off the notifications or only the alert. */
        fun canAlert(context: Context): Boolean {
            createChannels(context)
            val manager = NotificationManagerCompat.from(context)
            val channel = manager.getNotificationChannelCompat(ALERT)
            return manager.areNotificationsEnabled() &&
                (channel == null || channel.importance >= NotificationManagerCompat.IMPORTANCE_DEFAULT)
        }

        private fun bell(context: Context): Uri =
            Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/raw/stop_bell")
    }
}
