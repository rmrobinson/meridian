package ca.rmrobinson.meridian.data.healthconnect

import meridian.v1.ClimbingType
import java.time.Instant

data class HealthActivity(
    val healthConnectId: String,       // ExerciseSessionRecord.metadata.id
    val exerciseType: Int,             // ExerciseSessionRecord type constant
    val title: String?,                // set by some apps, often null
    val startTime: Instant,
    val endTime: Instant,
    val distanceMeters: Double?,       // from DistanceRecord
    val elevationGainedMeters: Double?, // from ElevationGainedRecord; skiing, hiking
    val sourcePackageName: String?,    // from ExerciseSessionRecord.metadata.dataOrigin.packageName
)

/** Climb details the backend requires but Health Connect doesn't record, so the user enters them. */
data class ClimbDetails(
    val climbingType: ClimbingType = ClimbingType.CLIMBING_TYPE_UNSPECIFIED,
    val routeName: String = "",
    val problemName: String = "",
)
