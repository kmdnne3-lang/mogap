package com.mogap.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val MoGapColorScheme = darkColorScheme(
    primary = MogapRed,
    onPrimary = Color.White,
    primaryContainer = MogapRedDark,
    onPrimaryContainer = Color.White,
    secondary = MogapRed,
    onSecondary = Color.White,
    background = MogapBlack,
    onBackground = MogapTextPrimary,
    surface = MogapSurface,
    onSurface = MogapTextPrimary,
    surfaceVariant = MogapSurfaceLight,
    onSurfaceVariant = MogapTextSecondary,
    outline = MogapDivider,
    error = Color(0xFFCF6679),
    onError = Color.Black
)

@Composable
fun MoGapTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MoGapColorScheme,
        typography = MogapTypography,
        content = content
    )
}
