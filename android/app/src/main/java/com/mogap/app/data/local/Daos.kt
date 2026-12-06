package com.mogap.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface FavoriteDao {

    @Query("SELECT * FROM favorites ORDER BY addedAt DESC")
    fun all(): Flow<List<FavoriteEntity>>

    @Query("SELECT EXISTS(SELECT 1 FROM favorites WHERE titleId = :titleId)")
    fun isFavoriteFlow(titleId: String): Flow<Boolean>

    @Query("SELECT EXISTS(SELECT 1 FROM favorites WHERE titleId = :titleId)")
    suspend fun isFavorite(titleId: String): Boolean

    @Query("SELECT titleId FROM favorites")
    suspend fun allIds(): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(favorite: FavoriteEntity)

    @Query("DELETE FROM favorites WHERE titleId = :titleId")
    suspend fun delete(titleId: String)

    @Query("DELETE FROM favorites")
    suspend fun clear()
}

@Dao
interface WatchDao {

    @Query("SELECT * FROM watch_progress ORDER BY updatedAt DESC LIMIT 20")
    fun recent(): Flow<List<WatchProgressEntity>>

    @Query("SELECT * FROM watch_progress WHERE titleId = :titleId LIMIT 1")
    suspend fun byTitle(titleId: String): WatchProgressEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(progress: WatchProgressEntity)

    @Query("DELETE FROM watch_progress")
    suspend fun clear()
}
