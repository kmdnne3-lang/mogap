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
