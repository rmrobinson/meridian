# Android

Companion Android app for Meridian, built with Kotlin and Jetpack Compose. It talks to the backend's gRPC API to create, edit, and sync timeline events from a phone.

## Prerequisites

- Java 17+
- Android Studio or the Gradle wrapper (`./gradlew`)
- A running Meridian backend and a gRPC write token (see `backend/README.md`)

## Build

```bash
./gradlew assembleDebug
```

## Proto / gRPC codegen

Proto generation is handled by the Gradle `protobuf` plugin (see `app/build.gradle.kts`), which points directly at the monorepo's `proto/` directory and generates Java-lite message classes plus Java and Kotlin gRPC stubs on every build. There is no separate `buf generate` step for Android, and nothing under `android/` needs to be regenerated manually after a proto change — just rebuild.

## Architecture

- **UI** — Jetpack Compose screens under `app/src/main/java/ca/rmrobinson/meridian/ui/`, including the timeline view, per-family event entry flows (fitness, flights, books, films, TV, concerts), edit screens, a barcode/BCBP scanner, setup, and settings.
- **Data** — `data/remote/` wraps the gRPC client (`GrpcClient.kt`, `EventRemoteSource.kt`); `data/local/` is a Room database used for local caching and offline queuing; `data/healthconnect/` imports fitness activity from Health Connect.
- **Sync** — `sync/` schedules background sync via WorkManager.
- **DI** — Hilt (`di/`) wires repositories, data sources, and use cases.

## Key dependencies

Hilt (DI), Room (local storage), Jetpack Compose + Navigation, gRPC-Kotlin + Protobuf-lite, Health Connect, CameraX + ML Kit barcode scanning (for boarding pass / BCBP scanning), Coil (image loading), AndroidX Security (encrypted credential storage), WorkManager.
