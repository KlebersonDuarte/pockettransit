package io.github.klebersonduarte.pockettransit.guide

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import java.util.concurrent.TimeUnit

/** Readings during a trip. The satellites come first, and the network only fills their silence. */
class TripLocation(context: Context, private val onReading: (Location) -> Unit) : LocationListener {
    private val manager = context.getSystemService(LocationManager::class.java)
    private var satelliteAt: Long? = null

    @SuppressLint("MissingPermission")
    fun start(looper: Looper) {
        for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            if (provider !in manager.allProviders) continue
            try {
                manager.requestLocationUpdates(provider, INTERVAL_MILLIS, 0f, this, looper)
            } catch (_: SecurityException) {
                continue
            }
        }
    }

    fun stop() = manager.removeUpdates(this)

    override fun onLocationChanged(location: Location) {
        val now = SystemClock.elapsedRealtime()
        val isSatellite = location.provider == LocationManager.GPS_PROVIDER
        if (isSatellite) satelliteAt = now
        val age = SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos
        val isRecent = age < TimeUnit.SECONDS.toNanos(OLDEST_SECONDS)
        if (isRecent && (isSatellite || satelliteAt?.let { now - it > SILENCE_MILLIS } != false)) {
            onReading(location)
        }
    }

    override fun onProviderEnabled(provider: String) = Unit

    override fun onProviderDisabled(provider: String) = Unit

    @Deprecated("Android 9 and older still call it")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

    private companion object {
        const val INTERVAL_MILLIS = 2_000L
        const val SILENCE_MILLIS = 15_000L
        const val OLDEST_SECONDS = 10L
    }
}
