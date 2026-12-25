package io.github.klebersonduarte.pockettransit.core

import android.content.Context
import android.net.ConnectivityManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import io.github.klebersonduarte.pockettransit.BuildConfig
import io.github.klebersonduarte.pockettransit.city.CityFailure
import io.github.klebersonduarte.pockettransit.city.CityManifest
import io.github.klebersonduarte.pockettransit.city.CityStore
import io.github.klebersonduarte.pockettransit.city.HttpCityServer
import io.github.klebersonduarte.pockettransit.guide.CurrentTrip
import io.github.klebersonduarte.pockettransit.guide.TripNotifications
import io.github.klebersonduarte.pockettransit.guide.TripService
import io.github.klebersonduarte.pockettransit.guide.TripStore
import io.github.klebersonduarte.pockettransit.place.PhoneLocation
import io.github.klebersonduarte.pockettransit.specs.NativeTransitCoreSpec
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean

class TransitCoreModule(private val context: ReactApplicationContext) : NativeTransitCoreSpec(context) {
    private val files = Executors.newSingleThreadExecutor()
    private val downloads = Executors.newSingleThreadExecutor()
    private val questions = Executors.newFixedThreadPool(3)
    private val store = CityStore(context.filesDir, BuildConfig.CITY, ::isTripRunning) { context.filesDir.usableSpace }
    private val server = HttpCityServer(BuildConfig.CITY_SERVER)
    private val isCancelled = AtomicBoolean()

    @Volatile private var city: City? = null
    private val tellTrip: (String?) -> Unit = { emitOnTripUpdate(it.orEmpty()) }

    init {
        CurrentTrip.listen(tellTrip)
    }

    override fun openCity(promise: Promise) = answer(files, promise) {
        store.deleteOldVersions()
        store.installed()?.let(::open)
    }

    override fun offerCity(promise: Promise) = answer(downloads, promise) {
        val manifest = askManifest()
        Arguments.createMap().apply {
            putString("manifest", manifest.payload)
            putDouble("receivedBytes", store.receivedBytes(manifest).toDouble())
            putBoolean("isMetered", isMobileData())
            putBoolean("isUpdate", store.isUpdate(manifest))
        }
    }

    override fun downloadCity(promise: Promise) {
        isCancelled.set(false)
        answer(downloads, promise) {
            val manifest = askManifest()
            var lastPercent = -1L
            val installed = store.install(manifest, server, isCancelled::get, { City.open(it.path).close() }) { received ->
                val percent = received * 100 / manifest.bytes
                if (percent != lastPercent) {
                    lastPercent = percent
                    emitOnDownloadProgress(percent.toDouble())
                }
            }
            open(installed)
        }
    }

    override fun cancelDownload() = isCancelled.set(true)

    override fun serverAddress(): String = BuildConfig.CITY_SERVER

    override fun ask(question: String, promise: Promise) = answer(questions, promise) {
        (city ?: throw IllegalStateException("no city is open")).ask(question)
    }

    override fun locate(promise: Promise) {
        PhoneLocation(context).read { result ->
            result.fold(
                { location ->
                    promise.resolve(
                        Arguments.createMap().apply {
                            putDouble("lat", location.latitude)
                            putDouble("lon", location.longitude)
                            putDouble("accuracy", location.accuracy.toDouble())
                        },
                    )
                },
                { error -> promise.reject((error as? PhoneLocation.Failure)?.code ?: "unexpected", error) },
            )
        }
    }

    override fun tripReadiness(): WritableMap {
        val phone = PhoneLocation(context)
        return Arguments.createMap().apply {
            putBoolean("isAllowed", phone.isAllowed)
            putBoolean("isPrecise", phone.isPrecise)
            putBoolean("isLocationOn", phone.isOn)
            putBoolean("canAlert", TripNotifications.canAlert(context))
        }
    }

    override fun startTrip(course: String, promise: Promise) = answer(files, promise) {
        TripService.start(context, course)
        null
    }

    override fun endTrip() = TripService.end(context)

    /** A trip that the phone interrupted continues here, because only an open application can start it. */
    override fun currentTrip(promise: Promise) = answer(files, promise) {
        val running = CurrentTrip.state
        val course = running?.course ?: TripStore(context.filesDir).read()?.course?.json
        if (course != null && running == null) TripService.resume(context)
        course?.let {
            Arguments.createMap().apply {
                putString("course", it)
                putString("update", running?.update)
            }
        }
    }

    override fun readNote(name: String): String? = notes().getString(name, null)

    override fun writeNote(name: String, text: String?) = notes().edit().putString(name, text).apply()

    override fun invalidate() {
        CurrentTrip.forget(tellTrip)
        isCancelled.set(true)
        files.shutdown()
        downloads.shutdown()
        questions.shutdown()
        super.invalidate()
    }

    private fun isTripRunning() = CurrentTrip.state != null || TripStore(context.filesDir).read() != null

    private fun isMobileData(): Boolean {
        val network = context.getSystemService(ConnectivityManager::class.java)
        return network.activeNetwork != null && network.isActiveNetworkMetered
    }

    private fun notes() = context.getSharedPreferences("notes", Context.MODE_PRIVATE)

    private fun askManifest(): CityManifest {
        val text = server.open("${BuildConfig.CITY}/manifest").use { answer ->
            val bytes = ByteArray(CityManifest.MOST_LETTERS)
            var count = 0
            while (count < bytes.size) {
                val read = answer.content.read(bytes, count, bytes.size - count)
                if (read < 0) break
                count += read
            }
            String(bytes, 0, count)
        }
        return try {
            CityManifest.fromPayload(openManifest(text))
        } catch (error: CoreException.Unreadable) {
            throw CityFailure.WrongAnswer("the manifest cannot be read", error)
        } catch (error: CoreException.Unknown) {
            throw CityFailure.Untrusted(error)
        }
    }

    private fun open(installed: CityStore.Installed): WritableMap {
        val opened = City.open(installed.folder.path)
        val stops = File(installed.folder, STOPS)
        if (!stops.isFile) CityStore.write(stops, opened.stopsLayer())
        city = opened
        return Arguments.createMap().apply {
            putString("manifest", installed.manifest.payload)
            putString("mapPath", File(installed.folder, "map.pmtiles").path)
            putString("stopsPath", stops.path)
        }
    }

    private fun answer(executor: ExecutorService, promise: Promise, work: () -> Any?) {
        try {
            executor.execute {
                try {
                    promise.resolve(work())
                } catch (error: CityFailure) {
                    promise.reject(error.code, error)
                } catch (error: CoreException.NewerVersion) {
                    promise.reject("newer_version", error)
                } catch (error: CoreException.WrongQuestion) {
                    promise.reject("unexpected", error)
                } catch (error: CoreException) {
                    promise.reject("damaged", error)
                } catch (error: LinkageError) {
                    promise.reject("core_unavailable", error)
                } catch (error: Exception) {
                    promise.reject("unexpected", error)
                }
            }
        } catch (error: RejectedExecutionException) {
            promise.reject("unexpected", error)
        }
    }

    private companion object {
        const val STOPS = "stops.geojson"
    }
}
