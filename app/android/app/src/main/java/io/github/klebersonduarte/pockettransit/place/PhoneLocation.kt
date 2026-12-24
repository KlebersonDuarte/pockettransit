package io.github.klebersonduarte.pockettransit.place

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import java.util.concurrent.TimeUnit

/** One reading of the location, without Google services. It is never stored or written to a log. */
class PhoneLocation(private val context: Context) {
    class Failure(val code: String) : Exception(code)

    private val manager = context.getSystemService(LocationManager::class.java)
    private val main = Handler(Looper.getMainLooper())

    val isPrecise get() = isAllowed(ACCESS_FINE_LOCATION)
    val isAllowed get() = isPrecise || isAllowed(ACCESS_COARSE_LOCATION)
    val isOn get() = LocationManagerCompat.isLocationEnabled(manager)

    private fun isAllowed(permission: String) = ContextCompat.checkSelfPermission(context, permission) == PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    fun read(onResult: (Result<Location>) -> Unit) {
        if (!isAllowed) return onResult(failure("location_denied"))
        if (!isOn) return onResult(failure("location_off"))
        val providers = PROVIDERS.filter {
            (isPrecise || it != LocationManager.GPS_PROVIDER) && it in manager.allProviders && manager.isProviderEnabled(it)
        }
        val recent = providers.mapNotNull { manager.getLastKnownLocation(it) }.filter(::isRecent).minByOrNull { it.accuracy }
        if (recent != null) return onResult(Result.success(recent))

        main.post { ask(providers, onResult) }
    }

    @SuppressLint("MissingPermission")
    private fun ask(providers: List<String>, onResult: (Result<Location>) -> Unit) {
        val cancel = CancellationSignal()
        var waiting = providers.size
        var isFinished = false
        fun finish(result: Result<Location>) {
            if (isFinished) return
            isFinished = true
            main.removeCallbacksAndMessages(cancel)
            cancel.cancel()
            onResult(result)
        }
        if (providers.isEmpty()) return finish(failure("location_off"))
        main.postAtTime({ finish(failure("location_timeout")) }, cancel, SystemClock.uptimeMillis() + LONGEST_MILLIS)
        for (provider in providers) {
            LocationManagerCompat.getCurrentLocation(manager, provider, cancel, ContextCompat.getMainExecutor(context)) { location ->
                waiting--
                if (location != null) {
                    finish(Result.success(location))
                } else if (waiting == 0) {
                    finish(failure("location_timeout"))
                }
            }
        }
    }

    private fun isRecent(location: Location): Boolean {
        val age = SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos
        return age < TimeUnit.SECONDS.toNanos(RECENT_SECONDS) && location.accuracy <= RECENT_METERS
    }

    private fun failure(code: String) = Result.failure<Location>(Failure(code))

    private companion object {
        val PROVIDERS = listOf("fused", LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        const val LONGEST_MILLIS = 15_000L
        const val RECENT_SECONDS = 60L
        const val RECENT_METERS = 100f
    }
}
