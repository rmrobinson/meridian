package ca.rmrobinson.meridian.di

import android.content.Context
import androidx.room.Room
import ca.rmrobinson.meridian.data.local.EventDao
import ca.rmrobinson.meridian.data.local.HcEventLinkDao
import ca.rmrobinson.meridian.data.local.LineFamilyDao
import ca.rmrobinson.meridian.data.local.MIGRATION_3_4
import ca.rmrobinson.meridian.data.local.MeridianDatabase
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideMeridianDatabase(@ApplicationContext context: Context): MeridianDatabase =
        Room.databaseBuilder(context, MeridianDatabase::class.java, "meridian.db")
            // Versions 1 and 2 predate this file's migrations and were always wiped on
            // upgrade; only those old versions still fall back to a destructive migration.
            // From version 3 onward a missed migration fails loudly instead of silently
            // wiping data.
            .fallbackToDestructiveMigrationFrom(dropAllTables = true, 1, 2)
            .addMigrations(MIGRATION_3_4)
            .build()

    @Provides
    fun provideEventDao(db: MeridianDatabase): EventDao = db.eventDao()

    @Provides
    fun provideLineFamilyDao(db: MeridianDatabase): LineFamilyDao = db.lineFamilyDao()

    @Provides
    fun provideHcEventLinkDao(db: MeridianDatabase): HcEventLinkDao = db.hcEventLinkDao()
}
