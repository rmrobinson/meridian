package ca.rmrobinson.meridian.domain.usecase

import ca.rmrobinson.meridian.data.EventRepository
import ca.rmrobinson.meridian.data.toLocalEntity
import ca.rmrobinson.meridian.util.isPermanentRejection
import io.grpc.StatusException
import meridian.v1.CreateEventRequest
import java.util.UUID
import javax.inject.Inject

class CreateEventUseCase @Inject constructor(
    private val repository: EventRepository,
) {
    /**
     * Creates an event, guaranteeing local persistence regardless of network outcome.
     *
     * 1. Saves a LOCAL_ONLY placeholder immediately so the UI reflects the event.
     * 2. Attempts the CreateEvent RPC.
     * 3. On success: persists the server entity (SYNCED), then deletes the placeholder.
     *    Server entity is written first so a Room failure can't leave the user with no record.
     * 4. On a permanent error (INVALID_ARGUMENT, NOT_FOUND): deletes the placeholder — the
     *    form that called this still has the user's input to correct and resubmit, so a
     *    rejected copy left behind would just become a duplicate once they save again.
     * 5. On any other failure (exception or empty server response): leaves the placeholder as
     *    LOCAL_ONLY; [SyncEventsUseCase] retries it on the next sync.
     *
     * Re-throws in all failure cases so callers can surface an error message.
     */
    suspend operator fun invoke(request: CreateEventRequest) {
        val now = System.currentTimeMillis()
        val localId = UUID.randomUUID().toString()
        val placeholder = request.toLocalEntity(localId, now)
        repository.saveLocal(placeholder)

        try {
            val serverEntity = repository.createEventRemote(request)
                // Server responded without an event payload — treat as a transient failure.
                ?: throw IllegalStateException("Server returned an empty CreateEvent response; will retry on next sync")
            // Write server entity before deleting placeholder so a Room failure leaves the
            // user with a record (the server entity) rather than nothing.
            repository.saveLocal(serverEntity)
            repository.deleteLocal(localId)
        } catch (e: StatusException) {
            if (e.isPermanentRejection()) {
                repository.deleteLocal(localId)
            }
            throw e
        }
    }
}
