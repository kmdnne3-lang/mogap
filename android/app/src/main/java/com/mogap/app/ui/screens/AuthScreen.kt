package com.mogap.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mogap.app.ui.theme.MogapBlack
import com.mogap.app.ui.theme.MogapDivider
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface
import com.mogap.app.ui.theme.MogapTextSecondary

@Composable
fun AuthScreen(onAuthed: () -> Unit) {
    val vm: AuthViewModel = viewModel()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MogapBlack)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(Modifier.height(56.dp))
        Box(
            modifier = Modifier
                .size(72.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(MogapRed),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Filled.PlayArrow,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(44.dp)
            )
        }
        Spacer(Modifier.height(12.dp))
        Text(
            "مو‌گپ",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold,
            color = Color.White
        )
        Text(
            "ورود یا ساخت حساب کاربری",
            style = MaterialTheme.typography.bodyMedium,
            color = MogapTextSecondary
        )
        Spacer(Modifier.height(28.dp))

        TabRow(
            selectedTabIndex = vm.tabIndex,
            containerColor = MogapSurface,
            contentColor = MogapRed
        ) {
            Tab(selected = vm.tabIndex == 0, onClick = { vm.setTab(0) }, text = { Text("ورود") })
            Tab(selected = vm.tabIndex == 1, onClick = { vm.setTab(1) }, text = { Text("ثبت‌نام") })
        }
        Spacer(Modifier.height(24.dp))

        if (vm.tabIndex == 1) {
            OutlinedTextField(
                value = vm.name,
                onValueChange = vm::onNameChange,
                label = { Text("نام و نام خانوادگی") },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                colors = mogapFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(12.dp))
        }

        OutlinedTextField(
            value = vm.email,
            onValueChange = vm::onEmailChange,
            label = { Text("ایمیل") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            colors = mogapFieldColors(),
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = vm.password,
            onValueChange = vm::onPasswordChange,
            label = { Text("رمز عبور") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            colors = mogapFieldColors(),
            modifier = Modifier.fillMaxWidth()
        )

        vm.error?.let { message ->
            Text(
                message,
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(top = 10.dp)
            )
        }

        Spacer(Modifier.height(20.dp))

        Button(
            onClick = { vm.submit(onSuccess = onAuthed) },
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = MogapRed, contentColor = Color.White),
            enabled = !vm.loading
        ) {
            if (vm.loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    color = Color.White,
                    strokeWidth = 2.dp
                )
            } else {
                Text(
                    if (vm.tabIndex == 0) "ورود" else "ثبت‌نام",
                    fontWeight = FontWeight.Bold
                )
            }
        }
        Spacer(Modifier.height(40.dp))
    }
}

@Composable
private fun mogapFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = MogapRed,
    unfocusedBorderColor = MogapDivider,
    cursorColor = MogapRed,
    focusedLabelColor = MogapRed,
    unfocusedLabelColor = MogapTextSecondary,
    focusedContainerColor = MogapSurface,
    unfocusedContainerColor = MogapSurface
)
