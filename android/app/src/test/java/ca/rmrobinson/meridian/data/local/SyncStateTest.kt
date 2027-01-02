package ca.rmrobinson.meridian.data.local

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SyncStateTest {

    @Test
    fun `local only is unsynced`() {
        assertTrue(SyncState.LOCAL_ONLY.isUnsynced())
    }

    @Test
    fun `rejected is unsynced`() {
        assertTrue(SyncState.REJECTED.isUnsynced())
    }

    @Test
    fun `synced is not unsynced`() {
        assertFalse(SyncState.SYNCED.isUnsynced())
    }

    @Test
    fun `pending update is not unsynced`() {
        assertFalse(SyncState.PENDING_UPDATE.isUnsynced())
    }
}
