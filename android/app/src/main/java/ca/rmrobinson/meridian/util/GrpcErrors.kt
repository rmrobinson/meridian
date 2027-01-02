package ca.rmrobinson.meridian.util

import io.grpc.Status
import io.grpc.StatusException

/**
 * True for gRPC errors the backend will never accept on a bare retry — the request itself is
 * invalid, or references something that doesn't exist — as opposed to transient errors (network,
 * server unavailable) that are worth retrying unchanged.
 */
fun StatusException.isPermanentRejection(): Boolean =
    status.code == Status.Code.INVALID_ARGUMENT || status.code == Status.Code.NOT_FOUND
