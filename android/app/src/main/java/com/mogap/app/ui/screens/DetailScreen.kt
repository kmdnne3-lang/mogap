package com.mogap.app.ui.screens

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Download
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.mogap.app.core.net.EpisodeItem
import com.mogap.app.core.net.SeasonItem
import com.mogap.app.core.net.StreamResponse
import com.mogap.app.core.net.TitleDetailResponse
import com.mogap.app.data.repo.UiState
import com.mogap.app.ui.components.ErrorState
import com.mogap.app.ui.components.LoadingState
import com.mogap.app.ui.components.SectionRow
import com.mogap.app.ui.components.posterUrl
import com.mogap.app.ui.theme.MogapBlack
import com.mogap.app.ui.theme.MogapDivider
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface
import com.mogap.app.ui.theme.MogapSurfaceLight
import com.mogap.app.ui.theme.MogapTextPrimary
import com.mogap.app.ui.theme.MogapTextSecondary

@Composable
fun DetailScreen(
    titleId: String,
    onBack: () -> Unit,
    onOpenTitle: (String) -> Unit,
    onPlay: (titleId: String, episodeId: String, url: String, episodeName: String, titleName: String, poster: String) -> Unit
) {
    val vm: DetailViewModel = viewModel()
    LaunchedEffect(titleId) { vm.load(titleId) }

    val state by vm.state.collectAsState()
    val isFavorite by vm.isFavorite.collectAsState()
    val playState by vm.playState.collectAsState()
    val downloadState by vm.downloadState.collectAsState()
    val admState by vm.admState.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(admState) {
        when (val a = admState) {
            is UiState.Success -> {
                vm.consumeAdm()
                val job = a.data
                // 1) hand the link to ADM (Advanced Download Manager, com.dv.adm)
                // 2) if ADM is not installed, fall back to the internal download manager
                if (!sendToAdm(context, job.url)) {
                    vm.download(job.episode, job.quality, job.titleName)
                }
            }
            else -> Unit
        }
    }

    LaunchedEffect(playState) {
        when (val s = playState) {
            is UiState.Success -> {
                val episode = vm.lastEpisode
                vm.consumePlay()
                if (episode != null) {
                    val title = (state as? UiState.Success)?.data?.title
                    onPlay(
                        vm.titleId,
                        episode.id,
                        s.data.url,
                        episode.name,
                        title?.name.orEmpty(),
                        title?.poster.orEmpty()
                    )
                }
            }
            else -> Unit
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(MogapBlack)) {
        when (val s = state) {
            is UiState.Loading -> LoadingState()
            is UiState.Error -> ErrorState(message = s.message, onRetry = { vm.load(titleId) })
            is UiState.Success -> DetailContent(
                data = s.data,
                isFavorite = isFavorite,
                playState = playState,
                downloadState = downloadState,
                onToggleFavorite = vm::toggleFavorite,
                onPlayEpisode = { episode, quality -> vm.play(episode, quality) },
                onDownloadEpisode = { episode, quality ->
                    vm.download(
                        episode,
                        quality,
                        s.data.title.name
                    )
                },
                onDownloadAdm = { episode, quality ->
                    vm.downloadWithAdm(episode, quality, s.data.title.name)
                },
                admLoading = admState is UiState.Loading,
                onOpenTrailer = { url ->
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    }
                },
                onBack = onBack,
                onOpenTitle = onOpenTitle
            )
            is UiState.Idle -> {}
        }
    }
}

@Composable
private fun DetailContent(
    data: TitleDetailResponse,
    isFavorite: Boolean,
    playState: UiState<StreamResponse>,
    downloadState: UiState<String>,
    admLoading: Boolean,
    onToggleFavorite: () -> Unit,
    onPlayEpisode: (EpisodeItem, String?) -> Unit,
    onDownloadEpisode: (EpisodeItem, String?) -> Unit,
    onDownloadAdm: (EpisodeItem, String?) -> Unit,
    onOpenTrailer: (String) -> Unit,
    onBack: () -> Unit,
    onOpenTitle: (String) -> Unit
) {
    val title = data.title
    val episode = data.episode
    var descriptionExpanded by remember { mutableStateOf(false) }
    var selectedQuality by remember(episode?.id) {
        mutableStateOf(episode?.sources?.firstOrNull()?.quality)
    }
    var selectedSeason by remember(data.seasons.size) { mutableIntStateOf(0) }
    val playError = (playState as? UiState.Error)?.message

    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Box(modifier = Modifier.fillMaxWidth().height(250.dp)) {
            val backdrop = posterUrl(title.backdrop) ?: posterUrl(title.poster)
            if (backdrop != null) {
                AsyncImage(
                    model = backdrop,
                    contentDescription = title.name,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            0f to Color.Transparent,
                            1f to MogapBlack
                        )
                    )
            )
            IconButton(
                onClick = onBack,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(8.dp)
            ) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "بازگشت",
                    tint = Color.White
                )
            }
        }

        Column(modifier = Modifier.padding(horizontal = 16.dp)) {
            Text(
                title.name,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
            title.nameEn?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MogapTextSecondary)
            }
            Spacer(Modifier.height(10.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                title.year?.let { MetaBadge(it.toString()) }
                title.imdb?.let { MetaBadge("IMDb ${"%.1f".format(it)}") }
                title.ageRating?.takeIf { it.isNotBlank() }?.let { MetaBadge("+${it.replace("+", "")}") }
                title.durationMin?.takeIf { it > 0 }?.let { MetaBadge("${it} دقیقه") }
                title.country?.takeIf { it.isNotBlank() }?.let { MetaBadge(it) }
                title.genres.take(3).forEach { MetaBadge(it) }
                if (episode != null && episode.durationMin > 0) {
                    MetaBadge("${episode.durationMin} دقیقه")
                }
            }
            Spacer(Modifier.height(12.dp))

            title.description?.takeIf { it.isNotBlank() }?.let { description ->
                Text(
                    description,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MogapTextPrimary.copy(alpha = 0.85f),
                    maxLines = if (descriptionExpanded) Int.MAX_VALUE else 3,
                    overflow = TextOverflow.Ellipsis
                )
                TextButton(onClick = { descriptionExpanded = !descriptionExpanded }) {
                    Text(
                        if (descriptionExpanded) "نمایش کمتر" else "نمایش بیشتر",
                        color = MogapRed
                    )
                }
            }

            // director / actors from panel metadata
            title.director?.takeIf { it.isNotBlank() }?.let {
                Text(
                    "کارگردان: $it",
                    style = MaterialTheme.typography.bodySmall,
                    color = MogapTextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            title.actors?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(4.dp))
                Text(
                    "بازیگران: $it",
                    style = MaterialTheme.typography.bodySmall,
                    color = MogapTextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            title.trailer?.takeIf { it.isNotBlank() }?.let { trailer ->
                Spacer(Modifier.height(8.dp))
                TextButton(onClick = { onOpenTrailer(trailer) }) {
                    Icon(Icons.Filled.Movie, contentDescription = null, tint = MogapRed, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("تماشای تریلر", color = MogapRed)
                }
            }

            Button(
                onClick = onToggleFavorite,
                colors = ButtonDefaults.buttonColors(
                    containerColor = MogapSurface,
                    contentColor = if (isFavorite) MogapRed else MogapTextPrimary
                ),
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp)
            ) {
                Icon(
                    if (isFavorite) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(Modifier.width(8.dp))
                Text(if (isFavorite) "حذف از علاقه‌مندی‌ها" else "افزودن به علاقه‌مندی‌ها")
            }
            Spacer(Modifier.height(16.dp))

            if (episode != null) {
                val qualities = episode.sources.map { it.quality }.filter { it.isNotBlank() }.distinct()
                if (qualities.isNotEmpty()) {
                    Text("کیفیت پخش", style = MaterialTheme.typography.titleSmall, color = MogapTextPrimary)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        qualities.forEach { quality ->
                            FilterChip(
                                selected = selectedQuality == quality,
                                onClick = { selectedQuality = quality },
                                label = { Text(quality) }
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                }
                playError?.let {
                    Text(
                        it,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                Button(
                    onClick = { onPlayEpisode(episode, selectedQuality) },
                    colors = ButtonDefaults.buttonColors(containerColor = MogapRed, contentColor = Color.White),
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                    shape = RoundedCornerShape(14.dp),
                    enabled = playState !is UiState.Loading
                ) {
                    if (playState is UiState.Loading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            color = Color.White,
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(Icons.Filled.PlayArrow, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("تماشا", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    }
                }
                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = { onDownloadEpisode(episode, selectedQuality) },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MogapSurface,
                        contentColor = MogapTextPrimary
                    ),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                    enabled = downloadState !is UiState.Loading
                ) {
                    if (downloadState is UiState.Loading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            color = MogapRed,
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(Icons.Filled.Download, contentDescription = null, tint = MogapRed)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            if (selectedQuality.isNullOrBlank()) "دانلود" else "دانلود با کیفیت $selectedQuality",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
                (downloadState as? UiState.Error)?.message?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    AdmButton(
                        enabled = !admLoading,
                        loading = admLoading,
                        modifier = Modifier.weight(1f),
                        onClick = { onDownloadAdm(episode, selectedQuality) }
                    )
                }
            } else if (data.seasons.isNotEmpty()) {
                SeriesSection(
                    seasons = data.seasons,
                    selected = selectedSeason,
                    onSeasonChanged = { selectedSeason = it },
                    onPlayEpisode = onPlayEpisode,
                    onDownloadEpisode = onDownloadEpisode,
                    onDownloadAdm = onDownloadAdm,
                    titleName = title.name
                )
            }

            if (data.related.isNotEmpty()) {
                Spacer(Modifier.height(20.dp))
                SectionRow("عناوین مشابه", data.related, onOpenTitle)
            }
            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun SeriesSection(
    seasons: List<SeasonItem>,
    selected: Int,
    onSeasonChanged: (Int) -> Unit,
    onPlayEpisode: (EpisodeItem, String?) -> Unit,
    onDownloadEpisode: (EpisodeItem, String?) -> Unit,
    onDownloadAdm: (EpisodeItem, String?) -> Unit,
    titleName: String
) {
    Text("فصل‌ها", style = MaterialTheme.typography.titleSmall, color = MogapTextPrimary)
    Spacer(Modifier.height(8.dp))
    ScrollableTabRow(
        selectedTabIndex = selected,
        containerColor = MogapSurface,
        contentColor = MogapRed,
        edgePadding = 0.dp
    ) {
        seasons.forEachIndexed { index, season ->
            Tab(
                selected = selected == index,
                onClick = { onSeasonChanged(index) },
                text = { Text(season.name.ifBlank { "فصل ${season.number}" }) }
            )
        }
    }
    Spacer(Modifier.height(12.dp))
    val episodes = seasons.getOrNull(selected)?.eps.orEmpty()
    if (episodes.isEmpty()) {
        Text(
            "قسمتی برای این فصل ثبت نشده است",
            style = MaterialTheme.typography.bodySmall,
            color = MogapTextSecondary
        )
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            episodes.forEach { episode ->
                EpisodeRow(
                    episode = episode,
                    onPlay = { onPlayEpisode(episode, episode.sources.firstOrNull()?.quality) },
                    onDownload = { onDownloadEpisode(episode, episode.sources.firstOrNull()?.quality) },
                    onAdm = { onDownloadAdm(episode, episode.sources.firstOrNull()?.quality) }
                )
            }
        }
    }
}

@Composable
private fun EpisodeRow(episode: EpisodeItem, onPlay: () -> Unit, onDownload: () -> Unit, onAdm: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MogapSurface)
            .clickable(onClick = onPlay)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(MogapRed.copy(alpha = 0.18f)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                episode.number.toString(),
                color = MogapRed,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                episode.name.ifBlank { "قسمت ${episode.number}" },
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            val meta = buildList {
                if (episode.durationMin > 0) add("${episode.durationMin} دقیقه")
                episode.sizeMb?.takeIf { it > 0 }?.let { add("${it.toInt()} مگابایت") }
            }.joinToString(" • ")
            if (meta.isNotEmpty()) {
                Text(meta, style = MaterialTheme.typography.bodySmall, color = MogapTextSecondary)
            }
        }
        IconButton(onClick = onDownload, modifier = Modifier.size(36.dp)) {
            Icon(
                Icons.Filled.Download,
                contentDescription = "دانلود",
                tint = MogapTextSecondary,
                modifier = Modifier.size(20.dp)
            )
        }
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .background(MogapRed.copy(alpha = 0.15f))
                .clickable(onClick = onAdm)
                .padding(horizontal = 8.dp, vertical = 5.dp)
        ) {
            Text(
                "ADM",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = MogapRed
            )
        }
        Spacer(Modifier.width(4.dp))
        Icon(Icons.Filled.PlayArrow, contentDescription = "پخش", tint = MogapRed)
    }
}

@Composable
private fun AdmButton(enabled: Boolean, loading: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        colors = ButtonDefaults.buttonColors(
            containerColor = MogapRed.copy(alpha = 0.12f),
            contentColor = MogapRed
        ),
        modifier = modifier.height(46.dp),
        shape = RoundedCornerShape(14.dp),
        enabled = enabled
    ) {
        if (loading) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), color = MogapRed, strokeWidth = 2.dp)
        } else {
            Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("دانلود با ADM", fontWeight = FontWeight.Bold)
        }
    }
}

private const val ADM_PACKAGES = "com.dv.adm"

/** Launch ADM (Advanced Download Manager) with the given direct URL.
 *  Returns false when ADM is not installed so the caller can fall back. */
private fun sendToAdm(context: Context, url: String): Boolean {
    return runCatching {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent.setPackage(ADM_PACKAGES))
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }.getOrDefault(false)
}

@Composable
private fun MetaBadge(text: String) {
    if (text.isBlank()) return
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(MogapSurfaceLight)
            .border(1.dp, MogapDivider, RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 4.dp)
    ) {
        Text(text, style = MaterialTheme.typography.labelSmall, color = MogapTextSecondary)
    }
}
