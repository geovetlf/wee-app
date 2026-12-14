package expo.modules.avatarenvivo

/*
 * Avatar en vivo — PIEZA 1 · Cámara (CameraX). PLANO.md § 5.1.
 *
 * Dos casos de uso (Preview → DestinoDeVistaPrevia, ImageAnalysis → AnalizadorDeFotogramas) atados al
 * LifecycleOwner PROPIO de esta clase: la cámara se abre y se cierra cuando lo pide la vista, no la Activity.
 * Todo lo que toca CameraX o el LifecycleRegistry ocurre en el hilo principal; las funciones públicas pueden
 * llamarse desde cualquier hilo y se re-postean al principal.
 *
 * No lleva textos visibles, ni red, ni registros con datos de imagen: los errores solo llevan un código y un
 * detalle técnico en inglés.
 */

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Range
import android.util.Rational
import android.util.Size
import android.view.Surface
import androidx.camera.core.CameraInfoUnavailableException
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraUnavailableException
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceRequest
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.ViewPort
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class CamaraCameraX(private val context: Context) : CamaraDeAvatar {

  private val principal = ContextCompat.getMainExecutor(context)
  private val manejadorPrincipal = Handler(Looper.getMainLooper())

  // ---- Estado: SOLO se toca en el hilo principal.
  private var proveedor: ProcessCameraProvider? = null
  private var registro: LifecycleRegistry? = null
  private var ejecutorAnalisis: ExecutorService? = null
  private var destino: DestinoDeVistaPrevia? = null
  private var analizador: AnalizadorDeFotogramas? = null
  private var alFallar: ((ErrorAvatar) -> Unit)? = null
  private var frontal = true

  /** Sube con cada iniciar()/parar(): descarta respuestas tardías de una sesión ya cerrada. */
  private var sesion = 0

  private fun enPrincipal(bloque: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) bloque() else manejadorPrincipal.post(bloque)
  }

  // ---------------------------------------------------------------- API pública

  override fun iniciar(
    frontal: Boolean,
    destino: DestinoDeVistaPrevia,
    analizador: AnalizadorDeFotogramas,
    alFallar: (ErrorAvatar) -> Unit,
  ) {
    enPrincipal {
      // Si ya había una sesión, se cierra antes de abrir la nueva (iniciar es re-llamable).
      cerrarSesion()
      val miSesion = ++sesion
      this.frontal = frontal
      this.destino = destino
      this.analizador = analizador
      this.alFallar = alFallar

      if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
        fallar(ErrorAvatar(CodigoError.SIN_PERMISO_CAMARA, "CAMERA permission not granted"))
        return@enPrincipal
      }

      // LifecycleOwner propio, subido a RESUMED: CameraX abre la cámara al atarse.
      val reg = LifecycleRegistry(propietario)
      reg.currentState = Lifecycle.State.RESUMED
      registro = reg
      ejecutorAnalisis = Executors.newSingleThreadExecutor { r -> Thread(r, "avatar-analisis") }

      val futuro = try {
        ProcessCameraProvider.getInstance(context)
      } catch (e: Exception) {
        fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "ProcessCameraProvider unavailable: ${e.javaClass.simpleName}", e))
        return@enPrincipal
      }
      futuro.addListener({
        if (miSesion != sesion) return@addListener // se paró mientras se esperaba al proveedor
        val p = try {
          futuro.get()
        } catch (e: Exception) {
          fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "ProcessCameraProvider failed: ${e.javaClass.simpleName}", e))
          return@addListener
        }
        proveedor = p
        vincular()
      }, principal)
    }
  }

  override fun cambiar(frontal: Boolean) {
    enPrincipal {
      this.frontal = frontal
      // Sin sesión activa (o aún sin proveedor) solo se recuerda el valor: vincular() lo usará.
      if (proveedor != null && registro != null) vincular()
    }
  }

  override fun parar() {
    enPrincipal {
      sesion++
      cerrarSesion()
    }
  }

  // ---------------------------------------------------------------- internos (hilo principal)

  /** LifecycleOwner mínimo cuyo ciclo de vida es el registro actual. */
  private val propietario = object : LifecycleOwner {
    override val lifecycle: Lifecycle
      get() = registro ?: LifecycleRegistry(this).also { it.currentState = Lifecycle.State.DESTROYED }
  }

  private fun fallar(e: ErrorAvatar) {
    val cb = alFallar
    if (cb != null) cb(e)
  }

  /** Suelta cámara, ciclo de vida y ejecutor de análisis. Idempotente. NO toca `sesion`. */
  private fun cerrarSesion() {
    try {
      proveedor?.unbindAll()
    } catch (_: Exception) {
      // Ya estaba suelto o CameraX se está cerrando: nada que hacer.
    }
    proveedor = null
    registro?.let {
      try {
        it.currentState = Lifecycle.State.DESTROYED
      } catch (_: Exception) {
      }
    }
    registro = null
    ejecutorAnalisis?.shutdown()
    ejecutorAnalisis = null
    destino = null
    analizador = null
    alFallar = null
  }

  /** (Re)ata Preview + ImageAnalysis con el selector actual. Hilo principal. */
  private fun vincular() {
    val p = proveedor ?: return
    val reg = registro ?: return
    val dest = destino ?: return
    val anal = analizador ?: return
    val ejecAnalisis = ejecutorAnalisis ?: return
    val esFrontal = frontal

    val selector = if (esFrontal) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
    try {
      if (!p.hasCamera(selector)) {
        fallar(ErrorAvatar(CodigoError.NO_SOPORTADO, if (esFrontal) "No front camera" else "No back camera"))
        return
      }
    } catch (e: CameraInfoUnavailableException) {
      fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "Camera info unavailable", e))
      return
    }

    try {
      p.unbindAll() // al cambiar de cámara; no hace nada si no había nada atado

      // MISMO selector de resolución para los dos: 16:9, objetivo 1280×720 (si no existe, la más cercana
      // por arriba y luego por abajo), así el recorte del sensor es el mismo en vista previa y análisis.
      fun selectorDeResolucion() = ResolutionSelector.Builder()
        .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
        .setResolutionStrategy(
          ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
        )
        .build()

      val constructorPreview = Preview.Builder()
        .setResolutionSelector(selectorDeResolucion())
        .setTargetRotation(Surface.ROTATION_0) // la app es vertical
      try {
        // Es una petición, no una exigencia: si el dispositivo no la admite, CameraX la ignora.
        constructorPreview.setTargetFrameRate(Range(FPS_SALIDA, FPS_SALIDA))
      } catch (_: Throwable) {
        // Nunca fallar por esto.
      }
      val preview = constructorPreview.build()

      preview.setSurfaceProvider(principal) { request: SurfaceRequest ->
        // Cada petición: el motor crea su SurfaceTexture del tamaño del buffer del sensor y nos da la Surface.
        dest.pedirSuperficie(request.resolution.width, request.resolution.height) { superficie ->
          request.provideSurface(superficie, principal) { _ ->
            // CameraX ya no usa la superficie (parada, cambio de cámara o nueva petición).
            dest.superficieLiberada(superficie)
          }
        }
        // Rotación para ver el buffer derecho (puede cambiar en caliente).
        request.setTransformationInfoListener(principal) { info ->
          // Diagnóstico de alineación (revisión experta P0-1): geometría del búfer de la vista previa, sin imagen.
          android.util.Log.i("AvatarEnVivo", "preview ${request.resolution.width}x${request.resolution.height} crop=${info.cropRect.toShortString()} rot=${info.rotationDegrees} front=$esFrontal")
          try { android.util.Log.i("AvatarEnVivo", "preview cameraTransform=${info.hasCameraTransform()} mirroring=${info.isMirroring}") } catch (_: Throwable) {}
          dest.fijarOrientacion(info.rotationDegrees, esFrontal)
          dest.fijarRecorte(info.cropRect.left, info.cropRect.top, info.cropRect.right, info.cropRect.bottom)
        }
      }

      val analisis = ImageAnalysis.Builder()
        .setResolutionSelector(selectorDeResolucion())
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
        .setTargetRotation(Surface.ROTATION_0)
        .build()
      analisis.setAnalyzer(ejecAnalisis) { imagen ->
        try {
          anal.analizar(imagen)
        } catch (_: Throwable) {
          // El detector debe cerrar la imagen; si lanzó, la cerramos aquí y no propagamos
          // (un error en un fotograma no debe tumbar el hilo de análisis).
          try {
            imagen.close()
          } catch (_: Throwable) {
          }
        }
      }

      // UseCaseGroup con UN ViewPort 9:16 (vertical, rotación 0) compartido: CameraX calcula el mismo
      // recorte (cropRect) para los dos casos de uso, de modo que lo que ve el análisis es lo que se pinta.
      // Con un buffer 16:9 (1280×720) girado a vertical ya es 9:16 y el recorte es el fotograma entero;
      // el grupo solo importa si el dispositivo cae en un respaldo (p. ej. 4:3).
      val grupo = UseCaseGroup.Builder()
        .setViewPort(ViewPort.Builder(Rational(9, 16), Surface.ROTATION_0).build())
        .addUseCase(preview)
        .addUseCase(analisis)
        .build()

      p.bindToLifecycle(propietario, selector, grupo)
    } catch (e: SecurityException) {
      fallar(ErrorAvatar(CodigoError.SIN_PERMISO_CAMARA, "Camera access denied: ${e.javaClass.simpleName}", e))
    } catch (e: CameraUnavailableException) {
      fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "Camera unavailable", e))
    } catch (e: IllegalStateException) {
      fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "Camera bind failed: ${e.javaClass.simpleName}", e))
    } catch (e: IllegalArgumentException) {
      fallar(ErrorAvatar(CodigoError.CAMARA_OCUPADA, "Camera bind rejected: ${e.javaClass.simpleName}", e))
    }
  }
}
