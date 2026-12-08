package com.fit_up.health.capacitor

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import org.json.JSONArray
import java.time.Instant
import kotlin.reflect.KClass

/**
 * GRIM_WORKOUT_IMPORT_V2: everything one ExerciseSession needs besides distance and the
 * speed/power/cadence series (see GrimWorkoutDistance / GrimWorkoutSeries).
 *
 * Why this exists (found while debugging a Tacx indoor ride that imported with only a few fields):
 *  - the original plugin read sessions without paging and in local date-time,
 *  - calories came from an aggregate of TotalCaloriesBurned. Health Connect derives that total as
 *    active calories PLUS a basal-metabolic estimate for every gap without a real total record, so a
 *    source that only wrote active calories (or nothing) produced "workout calories" that were mostly
 *    basal energy (a 135 min ride imported as 183 kcal, about 1.35 kcal/min = resting burn).
 *    Here real records are used, pro-rated by overlap,
 *  - heart-rate records are read whole, so samples outside the session leaked into avg/max,
 *  - the session title, notes, segments, laps and elevation were never forwarded,
 *  - steps from the phone in the pocket were attributed to indoor rides.
 *
 * Every part is optional: a missing permission or a failed read leaves that part out.
 */
object GrimWorkoutImport {
    private const val MAX_SAMPLES = 20000
    private const val MAX_SESSIONS = 5000
    private const val OWN_EXTRA_MS = 30L * 60 * 1000
    private const val OTHER_EXTRA_MS = 15L * 60 * 1000

    private const val P = "android.permission.health."
    private const val PERM_ACTIVE = P + "READ_ACTIVE_CALORIES_BURNED"
    private const val PERM_TOTAL = P + "READ_TOTAL_CALORIES_BURNED"
    private const val PERM_STEPS = P + "READ_STEPS"
    private const val PERM_HR = P + "READ_HEART_RATE"
    private const val PERM_ELEVATION = P + "READ_ELEVATION_GAINED"

    /** Exercise types where phone steps during the session are real (walking-like activities). */
    private val STEP_TYPES = setOf(
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING,
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL,
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING,
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING,
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE,
    )

    private data class Interval(val origin: String, val startMs: Long, val endMs: Long, val value: Double)

    /** All exercise sessions in the range, following pageToken (the plugin only read the first page). */
    suspend fun readSessions(client: HealthConnectClient, range: TimeRangeFilter): List<ExerciseSessionRecord> {
        val out = ArrayList<ExerciseSessionRecord>()
        var token: String? = null
        do {
            val page = client.readRecords(
                ReadRecordsRequest(
                    recordType = ExerciseSessionRecord::class,
                    timeRangeFilter = range,
                    pageSize = 500,
                    pageToken = token,
                )
            )
            out.addAll(page.records)
            token = page.pageToken
        } while (token != null && out.size < MAX_SESSIONS)
        return out
    }

    private suspend fun <T : Record> readAll(client: HealthConnectClient, type: KClass<T>, range: TimeRangeFilter): List<T> {
        val out = ArrayList<T>()
        var token: String? = null
        do {
            val page = client.readRecords(ReadRecordsRequest(recordType = type, timeRangeFilter = range, pageToken = token))
            out.addAll(page.records)
            token = page.pageToken
        } while (token != null && out.size < MAX_SAMPLES)
        return out
    }

    /**
     * Pro-rates interval values by their overlap with the session. Records from other apps that are much
     * longer than the session (daily totals) are ignored, they would invent session values.
     * The session's own origin wins; otherwise the single origin with the largest value
     * (origins duplicate each other, so they are never summed).
     */
    private fun prorated(
        records: List<Interval>, startMs: Long, endMs: Long, ownOrigin: String, allowForeign: Boolean,
    ): Pair<Double, String>? {
        val sessionMs = endMs - startMs
        val perOrigin = LinkedHashMap<String, Double>()
        for (r in records) {
            if (!r.value.isFinite() || r.value <= 0) continue
            val own = r.origin == ownOrigin
            if (!own && !allowForeign) continue
            val recMs = r.endMs - r.startMs
            val maxExtra = if (own) OWN_EXTRA_MS else OTHER_EXTRA_MS
            if (recMs > sessionMs + maxExtra) continue
            val share = if (recMs <= 0L) {
                if (r.startMs >= startMs - 5000 && r.startMs <= endMs + 5000) 1.0 else 0.0
            } else {
                val overlap = minOf(r.endMs, endMs) - maxOf(r.startMs, startMs)
                if (overlap <= 0L) 0.0 else overlap.toDouble() / recMs.toDouble()
            }
            if (share <= 0.0) continue
            perOrigin[r.origin] = (perOrigin[r.origin] ?: 0.0) + r.value * share
        }
        perOrigin[ownOrigin]?.takeIf { it > 0 }?.let { return Pair(it, ownOrigin) }
        val best = perOrigin.entries.maxByOrNull { it.value } ?: return null
        return Pair(best.value, best.key)
    }

    private fun deviceName(workout: ExerciseSessionRecord): String {
        val d = workout.metadata.device ?: return ""
        return listOfNotNull(d.manufacturer, d.model).map { it.trim() }.filter { it.isNotEmpty() }.distinct().joinToString(" ")
    }

    suspend fun read(
        client: HealthConnectClient,
        workout: ExerciseSessionRecord,
        granted: Set<String>,
        includeHeartRate: Boolean,
        includeSteps: Boolean,
    ): JSObject {
        val result = JSObject()
        val ownOrigin = workout.metadata.dataOrigin.packageName
        val startMs = workout.startTime.toEpochMilli()
        val endMs = workout.endTime.toEpochMilli()
        val range = TimeRangeFilter.between(workout.startTime, workout.endTime)

        result.put("exerciseTypeCode", workout.exerciseType)
        workout.title?.trim()?.takeIf { it.isNotEmpty() }?.let { result.put("title", it) }
        workout.notes?.trim()?.takeIf { it.isNotEmpty() }?.let { result.put("notes", it) }
        deviceName(workout).takeIf { it.isNotEmpty() }?.let { result.put("sourceName", it) }

        // Segments [startMs, endMs, segmentType, repetitions] and laps [startMs, endMs, meters|null].
        try {
            if (workout.segments.isNotEmpty()) {
                val arr = JSONArray()
                for (s in workout.segments.take(500)) {
                    arr.put(JSONArray().put(s.startTime.toEpochMilli()).put(s.endTime.toEpochMilli()).put(s.segmentType).put(s.repetitions))
                }
                result.put("segments", arr)
            }
            if (workout.laps.isNotEmpty()) {
                val arr = JSONArray()
                for (l in workout.laps.take(500)) {
                    val len = l.length?.inMeters
                    arr.put(JSONArray().put(l.startTime.toEpochMilli()).put(l.endTime.toEpochMilli()).put(if (len != null && len.isFinite()) len else org.json.JSONObject.NULL))
                }
                result.put("laps", arr)
            }
        } catch (e: Exception) {
            result.put("segmentsError", e.message ?: e.javaClass.simpleName)
        }

        // Calories: real records only, never the aggregate (see class comment).
        var active: Double? = null
        var total: Double? = null
        // caloriesChecked: true bara när minst en kaloribehörighet finns och ingen läsning föll. Appen får annars inte
        // tolka «inga kalorier» som sanning och ta bort redan sparade värden (indragen behörighet, tillfälligt läsfel).
        var caloriesFailed = false
        if (granted.contains(PERM_ACTIVE)) {
            try {
                val recs = readAll(client, ActiveCaloriesBurnedRecord::class, range)
                    .map { Interval(it.metadata.dataOrigin.packageName, it.startTime.toEpochMilli(), it.endTime.toEpochMilli(), it.energy.inKilocalories) }
                active = prorated(recs, startMs, endMs, ownOrigin, true)?.first
            } catch (e: Exception) {
                caloriesFailed = true
                result.put("activeCaloriesError", e.message ?: e.javaClass.simpleName)
            }
        }
        if (granted.contains(PERM_TOTAL)) {
            try {
                val recs = readAll(client, TotalCaloriesBurnedRecord::class, range)
                    .map { Interval(it.metadata.dataOrigin.packageName, it.startTime.toEpochMilli(), it.endTime.toEpochMilli(), it.energy.inKilocalories) }
                total = prorated(recs, startMs, endMs, ownOrigin, true)?.first
            } catch (e: Exception) {
                caloriesFailed = true
                result.put("totalCaloriesError", e.message ?: e.javaClass.simpleName)
            }
        }
        result.put("caloriesChecked", !caloriesFailed && (granted.contains(PERM_ACTIVE) || granted.contains(PERM_TOTAL)))
        active?.let { result.put("activeCalories", Math.round(it).toDouble()) }
        total?.let { result.put("totalCalories", Math.round(it).toDouble()) }
        // "calories" keeps its old meaning (one number per workout): total when the source wrote it, else active.
        (total ?: active)?.let { result.put("calories", Math.round(it).toDouble()) }

        if (includeSteps && granted.contains(PERM_STEPS)) {
            try {
                val recs = readAll(client, StepsRecord::class, range)
                    .map { Interval(it.metadata.dataOrigin.packageName, it.startTime.toEpochMilli(), it.endTime.toEpochMilli(), it.count.toDouble()) }
                prorated(recs, startMs, endMs, ownOrigin, STEP_TYPES.contains(workout.exerciseType))?.first
                    ?.let { result.put("steps", Math.round(it).toDouble()) }
            } catch (e: Exception) {
                result.put("stepsError", e.message ?: e.javaClass.simpleName)
            }
        }

        if (granted.contains(PERM_ELEVATION)) {
            try {
                val recs = readAll(client, ElevationGainedRecord::class, range)
                    .map { Interval(it.metadata.dataOrigin.packageName, it.startTime.toEpochMilli(), it.endTime.toEpochMilli(), it.elevation.inMeters) }
                prorated(recs, startMs, endMs, ownOrigin, true)?.first
                    ?.let { result.put("elevationGainedM", Math.round(it * 10.0) / 10.0) }
            } catch (e: Exception) {
                result.put("elevationError", e.message ?: e.javaClass.simpleName)
            }
        }

        if (includeHeartRate && granted.contains(PERM_HR)) {
            try {
                val perOrigin = LinkedHashMap<String, java.util.TreeMap<Long, Long>>()
                for (r in readAll(client, HeartRateRecord::class, range)) {
                    val map = perOrigin.getOrPut(r.metadata.dataOrigin.packageName) { java.util.TreeMap() }
                    for (s in r.samples) {
                        val t = s.time.toEpochMilli()
                        // Records may span far outside the session (all-day watch records): keep only the session.
                        if (t < startMs || t > endMs) continue
                        map[t] = s.beatsPerMinute
                    }
                }
                val chosen = GrimOriginPick.pick(perOrigin, ownOrigin) { it.size }
                if (chosen != null && chosen.isNotEmpty()) {
                    val arr = JSONArray()
                    for ((t, bpm) in chosen.entries.take(MAX_SAMPLES)) {
                        val o = JSObject()
                        o.put("timestamp", Instant.ofEpochMilli(t).toString())
                        o.put("bpm", bpm)
                        arr.put(o)
                    }
                    result.put("heartRate", arr)
                }
            } catch (e: Exception) {
                result.put("heartRateError", e.message ?: e.javaClass.simpleName)
            }
        }
        return result
    }
}

/**
 * Which origin's samples to use. The session's own origin is preferred, but only when it has a
 * meaningful share of the best origin's samples: an indoor trainer app that wrote a handful of
 * heart-rate samples must not hide a watch that wrote the whole series.
 */
object GrimOriginPick {
    fun <V> pick(perOrigin: Map<String, V>, ownOrigin: String, size: (V) -> Int): V? {
        val best = perOrigin.values.maxByOrNull { size(it) } ?: return null
        val own = perOrigin[ownOrigin]
        if (own != null && size(own) > 0 && size(own) * 2 >= size(best)) return own
        return best
    }
}
