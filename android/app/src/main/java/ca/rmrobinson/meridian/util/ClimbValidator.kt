package ca.rmrobinson.meridian.util

import meridian.v1.ClimbingType
import meridian.v1.FitnessActivity

/**
 * Returns what is missing from a climb, or null if it can be saved. Mirrors the backend's rules
 * (validateFitnessMetadata in backend/internal/domain/validate.go), which reject the event at sync.
 */
fun climbError(
    activity: FitnessActivity,
    climbingType: ClimbingType,
    routeName: String,
    problemName: String,
): String? = when {
    activity != FitnessActivity.FITNESS_ACTIVITY_CLIMB -> null
    climbingType == ClimbingType.CLIMBING_TYPE_UNSPECIFIED -> "Climbing type is required"
    climbingType == ClimbingType.CLIMBING_TYPE_SPORT && routeName.isBlank() -> "Route name is required"
    climbingType == ClimbingType.CLIMBING_TYPE_BOULDERING && problemName.isBlank() -> "Problem name is required"
    else -> null
}
