package io.github.klebersonduarte.pockettransit.core

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import io.github.klebersonduarte.pockettransit.specs.NativeTransitCoreSpec

class TransitCorePackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == NativeTransitCoreSpec.NAME) TransitCoreModule(reactContext) else null

    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        mapOf(
            NativeTransitCoreSpec.NAME to
                ReactModuleInfo(
                    name = NativeTransitCoreSpec.NAME,
                    className = NativeTransitCoreSpec.NAME,
                    canOverrideExistingModule = false,
                    needsEagerInit = false,
                    isCxxModule = false,
                    isTurboModule = true,
                ),
        )
    }
}
