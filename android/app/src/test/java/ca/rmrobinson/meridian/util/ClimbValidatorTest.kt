package ca.rmrobinson.meridian.util

import meridian.v1.ClimbingType
import meridian.v1.FitnessActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClimbValidatorTest {

    private fun check(
        type: ClimbingType,
        route: String = "",
        problem: String = "",
        activity: FitnessActivity = FitnessActivity.FITNESS_ACTIVITY_CLIMB,
    ) = climbError(activity, type, route, problem)

    @Test
    fun `climb needs a type`() {
        assertEquals("Climbing type is required", check(ClimbingType.CLIMBING_TYPE_UNSPECIFIED))
    }

    @Test
    fun `bouldering needs a problem name`() {
        val type = ClimbingType.CLIMBING_TYPE_BOULDERING
        assertEquals("Problem name is required", check(type))
        assertEquals("Problem name is required", check(type, problem = "  "))
        assertEquals("Problem name is required", check(type, route = "Left over from sport"))
        assertNull(check(type, problem = "La Marie Rose"))
    }

    @Test
    fun `sport climbing needs a route name`() {
        val type = ClimbingType.CLIMBING_TYPE_SPORT
        assertEquals("Route name is required", check(type))
        assertEquals("Route name is required", check(type, problem = "Left over from bouldering"))
        assertNull(check(type, route = "Biographie"))
    }

    @Test
    fun `gym climbing needs no name`() {
        assertNull(check(ClimbingType.CLIMBING_TYPE_GYM))
    }

    @Test
    fun `other activities are not checked`() {
        assertNull(check(ClimbingType.CLIMBING_TYPE_UNSPECIFIED, activity = FitnessActivity.FITNESS_ACTIVITY_RUN))
    }
}
