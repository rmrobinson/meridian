package ca.rmrobinson.meridian.util

import io.grpc.Status
import io.grpc.StatusException
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GrpcErrorsTest {

    @Test
    fun `invalid argument is a permanent rejection`() {
        assertTrue(StatusException(Status.INVALID_ARGUMENT).isPermanentRejection())
    }

    @Test
    fun `not found is a permanent rejection`() {
        assertTrue(StatusException(Status.NOT_FOUND).isPermanentRejection())
    }

    @Test
    fun `unavailable is not a permanent rejection`() {
        assertFalse(StatusException(Status.UNAVAILABLE).isPermanentRejection())
    }

    @Test
    fun `internal error is not a permanent rejection`() {
        assertFalse(StatusException(Status.INTERNAL).isPermanentRejection())
    }

    @Test
    fun `deadline exceeded is not a permanent rejection`() {
        assertFalse(StatusException(Status.DEADLINE_EXCEEDED).isPermanentRejection())
    }
}
