package io.github.klebersonduarte.pockettransit.core

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import io.github.klebersonduarte.pockettransit.city.BundledMap
import io.github.klebersonduarte.pockettransit.city.NotEnoughSpaceException
import io.github.klebersonduarte.pockettransit.core.walkingEstimate as calculateWalk
import io.github.klebersonduarte.pockettransit.specs.NativeTransitCoreSpec
import java.io.File
import java.util.concurrent.Executors

class TransitCoreModule(private val context: ReactApplicationContext) : NativeTransitCoreSpec(context) {
    private val worker = Executors.newSingleThreadExecutor()

    override fun prepareBundledCity(promise: Promise) = inBackground(promise) {
        val expectedBytes = context.assets.openFd(MAP_ASSET).use { it.length }
        val map =
            BundledMap(
                directory = File(context.filesDir, "cities/belo-horizonte-center"),
                version = MAP_VERSION,
                expectedBytes = expectedBytes,
                usableBytes = { context.filesDir.usableSpace },
                open = { context.assets.open(MAP_ASSET) },
            ).install()
        Arguments.createMap().apply {
            putString("mapPath", map.absolutePath)
            putDouble("bytes", map.length().toDouble())
        }
    }

    override fun walkingEstimate(
        fromLat: Double,
        fromLon: Double,
        toLat: Double,
        toLon: Double,
        promise: Promise,
    ) = inBackground(promise) {
        val estimate = calculateWalk(fromLat, fromLon, toLat, toLon)
        Arguments.createMap().apply {
            putDouble("meters", estimate.meters.toDouble())
            putDouble("seconds", estimate.seconds.toDouble())
        }
    }

    override fun invalidate() {
        worker.shutdown()
        super.invalidate()
    }

    private fun inBackground(promise: Promise, work: () -> Any) {
        worker.execute {
            try {
                promise.resolve(work())
            } catch (error: NotEnoughSpaceException) {
                promise.reject("storage_full", error)
            } catch (error: CoreException.InvalidCoordinate) {
                promise.reject("invalid_coordinate", error)
            } catch (error: LinkageError) {
                promise.reject("core_unavailable", error)
            } catch (error: Exception) {
                promise.reject("unexpected", error)
            }
        }
    }

    private companion object {
        const val MAP_ASSET = "cities/belo-horizonte-center.pmtiles"
        const val MAP_VERSION = "20261222"
    }
}
