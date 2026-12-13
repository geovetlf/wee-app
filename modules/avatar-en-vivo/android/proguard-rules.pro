# Avatar en vivo: si la app activa R8 (android.enableMinifyInReleaseBuilds), que no quite el módulo ni MediaPipe.
-keep class expo.modules.avatarenvivo.** { *; }
-keep class com.google.mediapipe.** { *; }
-keep class com.google.protobuf.** { *; }
-dontwarn com.google.mediapipe.**
-dontwarn com.google.protobuf.**
