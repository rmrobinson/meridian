package ca.rmrobinson.meridian.data

import androidx.health.connect.client.records.ExerciseSessionRecord
import ca.rmrobinson.meridian.data.healthconnect.ClimbDetails
import ca.rmrobinson.meridian.data.healthconnect.HealthActivity
import ca.rmrobinson.meridian.ui.entry.fitness.HealthConnectReviewViewModel.ItemAction
import ca.rmrobinson.meridian.ui.entry.fitness.HealthConnectReviewViewModel.ReviewItem
import meridian.v1.ClimbingType
import meridian.v1.FitnessActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

class HealthConnectClimbTest {

    private fun activity(type: Int) = HealthActivity(
        healthConnectId = "hc-1",
        exerciseType = type,
        title = null,
        startTime = Instant.parse("2026-12-20T15:00:00Z"),
        endTime = Instant.parse("2026-12-20T16:00:00Z"),
        distanceMeters = null,
        elevationGainedMeters = null,
        sourcePackageName = null,
    )

    private val climb = activity(ExerciseSessionRecord.EXERCISE_TYPE_ROCK_CLIMBING)
    private val run = activity(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING)

    private fun metadata(details: ClimbDetails, from: HealthActivity = climb) =
        from.toCreateRequest(healthExerciseTypeToFitnessActivity(from.exerciseType), details).fitnessMetadata

    @Test
    fun `sends the climbing type and only the name that applies`() {
        val names = ClimbDetails(routeName = " Biographie ", problemName = " La Marie Rose ")

        val sport = metadata(names.copy(climbingType = ClimbingType.CLIMBING_TYPE_SPORT))
        assertEquals(FitnessActivity.FITNESS_ACTIVITY_CLIMB, sport.activity)
        assertEquals(ClimbingType.CLIMBING_TYPE_SPORT, sport.climbingType)
        assertEquals("Biographie", sport.routeName)
        assertEquals("", sport.problemName)

        val boulder = metadata(names.copy(climbingType = ClimbingType.CLIMBING_TYPE_BOULDERING))
        assertEquals(ClimbingType.CLIMBING_TYPE_BOULDERING, boulder.climbingType)
        assertEquals("", boulder.routeName)
        assertEquals("La Marie Rose", boulder.problemName)
    }

    @Test
    fun `other activities carry no climb details`() {
        val meta = metadata(ClimbDetails(ClimbingType.CLIMBING_TYPE_SPORT, routeName = "Biographie"), from = run)
        assertEquals(ClimbingType.CLIMBING_TYPE_UNSPECIFIED, meta.climbingType)
        assertEquals("", meta.routeName)
    }

    @Test
    fun `only climbs being imported need details`() {
        assertEquals("Climbing type is required", ReviewItem(climb, ItemAction.IMPORT).missingDetail)
        assertNull(ReviewItem(climb, ItemAction.MERGE).missingDetail)
        assertNull(ReviewItem(climb, ItemAction.NONE).missingDetail)
        assertNull(ReviewItem(run, ItemAction.IMPORT).missingDetail)
        val gym = ClimbDetails(ClimbingType.CLIMBING_TYPE_GYM)
        assertNull(ReviewItem(climb, ItemAction.IMPORT, climb = gym).missingDetail)
    }
}
