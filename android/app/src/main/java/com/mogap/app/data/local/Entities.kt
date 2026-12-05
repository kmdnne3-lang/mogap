package com.mogap.app.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "favorites")
data class FavoriteEntity(
    @PrimaryKey val titleId: String,
    val name: String,
    val poster: String,
    val addedAt: Long
)

@Entity(tableName = "watch_progress")
data class WatchProgressEntity(
    @PrimaryKey val titleId: String,
    val episodeId: String,
    val positionMs: Long,
    val durationMs: Long,
    val updatedAt: Long,
    val name: String,
    val poster: String,
    val episodeName: String
)
