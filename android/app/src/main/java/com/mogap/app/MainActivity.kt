package com.mogap.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.mogap.app.core.security.IntegrityChecks
import com.mogap.app.ui.nav.AppNavHost
import com.mogap.app.ui.theme.MoGapTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        if (!IntegrityChecks.run(this)) {
            setContent {
                MoGapTheme {
                    AlertDialog(
                        onDismissRequest = { },
                        title = { Text("خطای امنیتی") },
                        text = { Text(getString(R.string.security_block_message)) },
                        confirmButton = {
                            TextButton(onClick = { finish() }) {
                                Text(getString(R.string.exit))
                            }
                        }
                    )
                }
            }
            return
        }

        setContent {
            MoGapTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    AppNavHost()
                }
            }
        }
    }
}
