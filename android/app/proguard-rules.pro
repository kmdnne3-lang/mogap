# MoGap R8 configuration (full-mode safe)

-repackageclasses 'mogap.a'
-allowaccessmodification

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions,RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations

# ---- kotlinx.serialization (official rules) ----
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.mogap.app.**$$serializer { *; }
-keepclassmembers class com.mogap.app.** {
    *** Companion;
}
-keepclasseswithmembers class com.mogap.app.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# ---- Room ----
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-keep @androidx.room.Dao interface *
-dontwarn androidx.room.paging.**

# ---- OkHttp / OkIO / Retrofit ----
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn retrofit2.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}

# ---- Media3 ----
-dontwarn androidx.media3.**

# ---- Misc ----
-dontwarn java.lang.invoke.**
-dontwarn java.nio.file.**
-dontwarn kotlinx.coroutines.**
