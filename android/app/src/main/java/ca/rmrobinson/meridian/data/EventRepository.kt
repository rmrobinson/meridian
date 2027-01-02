package ca.rmrobinson.meridian.data

import android.util.Log
import ca.rmrobinson.meridian.data.healthconnect.ClimbDetails
import ca.rmrobinson.meridian.data.healthconnect.HealthActivity
import ca.rmrobinson.meridian.data.local.EventDao
import ca.rmrobinson.meridian.data.local.EventEntity
import ca.rmrobinson.meridian.data.local.HcEventLinkDao
import ca.rmrobinson.meridian.data.local.HcEventLinkEntity
import ca.rmrobinson.meridian.data.local.HcLinkStatus
import ca.rmrobinson.meridian.data.local.LineFamilyDao
import ca.rmrobinson.meridian.data.local.LineFamilyEntity
import ca.rmrobinson.meridian.data.local.SyncState
import ca.rmrobinson.meridian.data.local.isUnsynced
import ca.rmrobinson.meridian.data.remote.EventRemoteSource
import ca.rmrobinson.meridian.util.isPermanentRejection
import io.grpc.StatusException
import kotlinx.coroutines.flow.Flow
import meridian.v1.CreateEventRequest
import meridian.v1.UpdateEventRequest
import ca.rmrobinson.meridian.data.toUpdateRequest
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

private const val TAG = "EventRepository"

@Singleton
class EventRepository @Inject constructor(
    private val eventDao: EventDao,
    private val lineFamilyDao: LineFamilyDao,
    private val hcEventLinkDao: HcEventLinkDao,
    private val remote: EventRemoteSource,
) {
    // --- Local reads ---

    fun observeEvents(): Flow<List<EventEntity>> = eventDao.observeAll()

    fun observeOpenSpans(): Flow<List<EventEntity>> = eventDao.observeOpenSpans()

    fun observeLineFamilies(): Flow<List<LineFamilyEntity>> = lineFamilyDao.observeAll()

    suspend fun getEvent(id: String): EventEntity? = eventDao.getById(id)

    suspend fun getLineKeysByFamilyId(familyId: String): Set<String> =
        eventDao.getLineKeysByFamilyId(familyId).toSet()

    /**
     * Returns the next available line key for a given family and date in the form
     * `{familyId}-{date}-{n}` where `n` is one greater than the highest existing suffix.
     * The first event on a given day gets `-1`; subsequent events on the same day get
     * `-2`, `-3`, etc.
     */
    suspend fun nextLineKeyForDate(familyId: String, date: String): String {
        val prefix = "$familyId-$date-"
        val maxSuffix = eventDao.getLineKeysByFamilyId(familyId)
            .filter { it.startsWith(prefix) }
            .mapNotNull { it.removePrefix(prefix).toIntOrNull() }
            .maxOrNull() ?: 0
        return "$prefix${maxSuffix + 1}"
    }

    // --- Sync (pull from server) ---

    suspend fun syncLineFamilies() {
        val families = remote.listLineFamilies().map { it.toEntity() }
        lineFamilyDao.upsertAll(families)
    }

    suspend fun syncEvents() {
        val now = System.currentTimeMillis()
        val events = remote.listEvents().map { it.toEntity(now) }
        eventDao.upsertAll(events)
        eventDao.deleteSyncedNotIn(events.map { it.id })
    }

    // --- Remote write operations ---

    /**
     * Sends a CreateEvent RPC and returns the server-assigned entity (SYNCED), or null
     * if the server response contained no event.
     */
    suspend fun createEventRemote(request: CreateEventRequest): EventEntity? {
        val event = remote.createEvent(request) ?: return null
        return event.toEntity()
    }

    /**
     * Sends an UpdateEvent RPC and returns the updated entity (SYNCED), or null
     * if the server response contained no event.
     */
    suspend fun updateEventRemote(request: UpdateEventRequest): EventEntity? {
        val event = remote.updateEvent(request) ?: return null
        return event.toEntity()
    }

    /** Sends a DeleteEvent RPC. Throws on gRPC error. */
    suspend fun deleteEventRemote(id: String) {
        remote.deleteEvent(id)
    }

    // --- Retry queue ---

    /**
     * Sends a single LOCAL_ONLY or REJECTED event's current field values to the server via
     * CreateEvent. On success, upserts the server entity (SYNCED) and deletes [entity]'s local
     * row, and returns the server entity. On failure, persists [entity] as REJECTED with the
     * error text (permanent errors: INVALID_ARGUMENT, NOT_FOUND) or as LOCAL_ONLY (transient
     * errors, retried on the next sync), preserving whatever edits [entity] carries, then
     * rethrows so the caller can surface the failure.
     */
    suspend fun pushLocalOnly(entity: EventEntity): EventEntity {
        // Only a failure of the RPC itself falls back to REJECTED/LOCAL_ONLY; once the server
        // has accepted the event, a failure writing the result locally must not be mistaken for
        // a rejection and re-persist the stale placeholder as LOCAL_ONLY.
        val serverEntity = try {
            createEventRemote(entity.toCreateRequest())
                ?: throw IllegalStateException("Server returned an empty CreateEvent response; will retry on next sync")
        } catch (e: Exception) {
            val now = System.currentTimeMillis()
            if (e is StatusException && e.isPermanentRejection()) {
                eventDao.upsert(entity.copy(syncState = SyncState.REJECTED, syncError = e.status.description, updatedAt = now))
            } else {
                eventDao.upsert(entity.copy(syncState = SyncState.LOCAL_ONLY, syncError = null, updatedAt = now))
            }
            throw e
        }
        // Write the server entity before deleting the placeholder so a Room failure
        // can't leave the user with no record.
        eventDao.upsert(serverEntity)
        eventDao.deleteById(entity.id)
        return serverEntity
    }

    /**
     * Attempts to push all LOCAL_ONLY events to the server via [pushLocalOnly].
     * Failures are swallowed per-event (state is already persisted by [pushLocalOnly]) so a
     * single failure doesn't block the rest. REJECTED events are never retried automatically —
     * [eventDao.getLocalOnly] only returns rows still in LOCAL_ONLY state.
     */
    suspend fun retryLocalOnly() {
        val localOnly = eventDao.getLocalOnly()
        Log.d(TAG, "retryLocalOnly: ${localOnly.size} LOCAL_ONLY events to retry")
        for (entity in localOnly) {
            try {
                val serverEntity = pushLocalOnly(entity)
                Log.d(TAG, "retryLocalOnly: promoted localId=${entity.id} to serverId=${serverEntity.id}")
            } catch (e: Exception) {
                Log.w(TAG, "retryLocalOnly: failed for localId=${entity.id}, state persisted", e)
            }
        }
    }

    /**
     * Attempts to push all PENDING_UPDATE events to the server.
     * These are events that were optimistically updated locally but whose RPC never completed
     * (e.g. because the app crashed mid-flight). On success the server entity (SYNCED) replaces
     * the local row. Failures are swallowed per-event.
     */
    suspend fun retryPendingUpdates() {
        val pending = eventDao.getPendingUpdate()
        Log.d(TAG, "retryPendingUpdates: ${pending.size} PENDING_UPDATE events to retry")
        for (entity in pending) {
            try {
                val serverEntity = updateEventRemote(entity.toUpdateRequest()) ?: continue
                eventDao.upsert(serverEntity)
                Log.d(TAG, "retryPendingUpdates: synced id=${entity.id}")
            } catch (e: Exception) {
                Log.w(TAG, "retryPendingUpdates: failed for id=${entity.id}, will retry on next sync", e)
            }
        }
    }

    // --- Health Connect import / merge ---

    /**
     * Returns fitness events whose primary date falls within ±3 days of [date].
     * Used to populate merge candidates in the HC review screen.
     */
    suspend fun getFitnessEventsNear(date: LocalDate): List<EventEntity> {
        val from = date.minusDays(3).toString()
        val to = date.plusDays(3).toString()
        return eventDao.getFitnessEventsNear(from, to)
    }

    /**
     * Imports a Health Connect activity as a new Meridian event:
     * 1. Writes a LOCAL_ONLY Room placeholder (metadataJson includes hc_id for dedup).
     * 2. Sends CreateEvent gRPC call.
     * 3. On success: patches hc_id back into the server entity's metadataJson, upserts,
     *    and deletes the placeholder. On failure: placeholder stays for retry (picked up
     *    later by [retryLocalOnly]), and this rethrows so the caller (the HC review
     *    screen) can tell the user the import didn't go through.
     *
     * For climbs, [climb] must satisfy `climbError`, or the backend rejects the event.
     */
    suspend fun createFromHealthConnect(activity: HealthActivity, climb: ClimbDetails = ClimbDetails()) {
        val fitnessActivity = healthExerciseTypeToFitnessActivity(activity.exerciseType)
        val now = System.currentTimeMillis()

        // Reuse the existing LOCAL_ONLY placeholder's id for this hcId, if a previous
        // attempt already created one (e.g. a retry after a failed import), instead of
        // minting a new one — otherwise a retry would orphan the earlier placeholder as
        // an untracked duplicate row once hc_event_links is repointed at the new id.
        val localId = hcEventLinkDao.findByHcId(activity.healthConnectId)
            ?.eventId
            ?.takeIf { eventDao.getById(it)?.syncState?.isUnsynced() == true }
            ?: UUID.randomUUID().toString()

        // Write LOCAL_ONLY placeholder immediately so dedup in hc_event_links is consistent.
        eventDao.upsert(activity.toLocalEntity(localId, now, climb))
        // Record the link as IMPORTED immediately so a second sync during the RPC won't
        // re-present this activity to the user.
        hcEventLinkDao.upsert(
            HcEventLinkEntity(
                hcId = activity.healthConnectId,
                eventId = localId,
                status = HcLinkStatus.IMPORTED,
                createdAt = now,
            ),
        )

        try {
            val serverEvent = remote.createEvent(
                activity.toCreateRequest(fitnessActivity, climb),
            ) ?: return
            // Patch hc_id + source into the server entity before saving to Room so the
            // metadata survives subsequent server syncs that would otherwise strip it.
            val serverEntity = serverEvent.toEntity(now).let { e ->
                e.copy(metadataJson = patchHcFieldsIntoMetadataJson(e.metadataJson, activity))
            }
            eventDao.upsert(serverEntity)
            eventDao.deleteById(localId)
            // Update the link to point at the canonical server ID.
            hcEventLinkDao.upsert(
                HcEventLinkEntity(
                    hcId = activity.healthConnectId,
                    eventId = serverEntity.id,
                    status = HcLinkStatus.IMPORTED,
                    createdAt = now,
                ),
            )
            Log.d(TAG, "createFromHealthConnect: promoted localId=$localId to serverId=${serverEntity.id}")
        } catch (e: Exception) {
            Log.w(TAG, "createFromHealthConnect: gRPC failed for hcId=${activity.healthConnectId}, stays LOCAL_ONLY", e)
            throw e
        }
    }

    /**
     * Merges Health Connect data into an existing fitness event: patches hc_id, source, and
     * any missing distance/elevation into its metadataJson, then sends the event to the server.
     * The server has never seen a LOCAL_ONLY or REJECTED event, so those go through CreateEvent
     * (via [pushLocalOnly], which also updates the hc_event_links row to the server's canonical
     * id once created); anything else is already known server-side and goes through UpdateEvent
     * as PENDING_UPDATE. On failure the local write is kept for retry later, and this rethrows
     * so the caller (the HC review screen) can tell the user the merge didn't go through.
     */
    suspend fun mergeHealthConnect(eventId: String, activity: HealthActivity) {
        val entity = eventDao.getById(eventId) ?: return
        val now = System.currentTimeMillis()
        val patchedJson = patchHcFieldsIntoMetadataJson(entity.metadataJson, activity)

        hcEventLinkDao.upsert(
            HcEventLinkEntity(
                hcId = activity.healthConnectId,
                eventId = eventId,
                status = HcLinkStatus.MERGED,
                createdAt = now,
            ),
        )

        if (entity.syncState.isUnsynced()) {
            val patched = entity.copy(metadataJson = patchedJson, updatedAt = now)
            eventDao.upsert(patched)
            try {
                val serverEntity = pushLocalOnly(patched)
                hcEventLinkDao.upsert(
                    HcEventLinkEntity(
                        hcId = activity.healthConnectId,
                        eventId = serverEntity.id,
                        status = HcLinkStatus.MERGED,
                        createdAt = now,
                    ),
                )
                Log.d(TAG, "mergeHealthConnect: promoted eventId=$eventId to serverId=${serverEntity.id}")
            } catch (e: Exception) {
                Log.w(TAG, "mergeHealthConnect: gRPC failed for eventId=$eventId, state persisted", e)
                throw e
            }
            return
        }

        val patched = entity.copy(
            metadataJson = patchedJson,
            syncState = SyncState.PENDING_UPDATE,
            updatedAt = now,
        )
        eventDao.upsert(patched)

        try {
            val serverEvent = remote.updateEvent(patched.toUpdateRequest()) ?: return
            eventDao.upsert(serverEvent.toEntity())
            Log.d(TAG, "mergeHealthConnect: synced eventId=$eventId with hcId=${activity.healthConnectId}")
        } catch (e: Exception) {
            Log.w(TAG, "mergeHealthConnect: gRPC failed for eventId=$eventId, stays PENDING_UPDATE", e)
            throw e
        }
    }

    // --- Local writes (optimistic, sync state managed by use-cases) ---

    suspend fun saveLocal(event: EventEntity) {
        eventDao.upsert(event)
    }

    suspend fun markSynced(event: EventEntity) {
        eventDao.upsert(event.copy(syncState = SyncState.SYNCED, updatedAt = System.currentTimeMillis()))
    }

    suspend fun deleteLocal(id: String) {
        eventDao.deleteById(id)
    }
}
