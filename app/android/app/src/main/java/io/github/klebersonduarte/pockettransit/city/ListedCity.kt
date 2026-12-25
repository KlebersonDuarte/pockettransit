package io.github.klebersonduarte.pockettransit.city

import org.json.JSONArray
import org.json.JSONException

/** A city that the server offers. Nobody signed this list, so it only gives names to show. */
data class ListedCity(val city: String, val name: String) {
    companion object {
        const val MOST_BYTES = 256 * 1024
        private const val LONGEST_NAME = 80

        fun readList(text: String): List<ListedCity> = try {
            val list = JSONArray(text)
            (0 until list.length())
                .map { list.getJSONObject(it) }
                .map { ListedCity(it.getString("city"), it.getString("name").trim().take(LONGEST_NAME)) }
                .filter { Cities.NAME.matches(it.city) && it.name.isNotEmpty() }
                .distinctBy { it.city }
        } catch (error: JSONException) {
            throw CityFailure.WrongAnswer("the list of cities cannot be read", error)
        } catch (error: StackOverflowError) {
            throw CityFailure.WrongAnswer("the list of cities is too deep", error)
        }
    }
}
