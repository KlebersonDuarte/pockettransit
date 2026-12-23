package io.github.klebersonduarte.pockettransit.city

import java.io.IOException

/** A problem that the screen explains by its code. */
sealed class CityFailure(val code: String, message: String, cause: Throwable? = null) : IOException(message, cause) {
    class Offline(cause: Throwable? = null) : CityFailure("offline", "the server cannot be reached", cause)

    class WrongAnswer(reason: String, cause: Throwable? = null) : CityFailure("wrong_answer", reason, cause)

    class Damaged : CityFailure("damaged", "the file is different from what was announced")

    class NewerVersion : CityFailure("newer_version", "the city needs a newer version of the application")

    class StorageFull(val neededBytes: Long) : CityFailure("storage_full", "there is no space for the city")

    class Cancelled : CityFailure("cancelled", "the download was cancelled")
}
