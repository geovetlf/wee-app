# NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
#
# Avatar en vivo de Weë — pod local (autolinking de Expo desde modules/). PLANO: ../PLANO.md § 6.
require 'json'
require 'digest'
require 'fileutils'

paquete = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

# ---------------------------------------------------------------- modelo de MediaPipe
# Mismo modelo y mismo SHA-256 que android/build.gradle. Se descarga AL EVALUAR EL PODSPEC (en `pod install`),
# no en tiempo de ejecución: los pods locales (:path) no ejecutan `prepare_command`, y los recursos de un pod se
# listan al instalar, así que el archivo tiene que existir ya en ese momento para que viaje dentro de la app.
# Sin red: AVATAR_MODELO=/ruta/face_landmarker.task copia un archivo local en su lugar.
MODELO_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
MODELO_SHA256 = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'
carpeta_modelo = File.join(__dir__, 'Modelo')
archivo_modelo = File.join(carpeta_modelo, 'face_landmarker.task')

sha_ok = lambda { |ruta| File.exist?(ruta) && Digest::SHA256.file(ruta).hexdigest == MODELO_SHA256 }

unless sha_ok.call(archivo_modelo)
  FileUtils.mkdir_p(carpeta_modelo)
  local = ENV['AVATAR_MODELO']
  if local && File.exist?(local)
    FileUtils.cp(local, archivo_modelo)
  else
    parcial = archivo_modelo + '.parcial'
    # curl viene con macOS. -f falla en HTTP >= 400, -L sigue redirecciones.
    system('curl', '-fL', '--silent', '--show-error', '-o', parcial, MODELO_URL)
    FileUtils.mv(parcial, archivo_modelo) if File.exist?(parcial)
  end
  unless sha_ok.call(archivo_modelo)
    FileUtils.rm_f(archivo_modelo)
    raise "AvatarEnVivo: face_landmarker.task no se pudo descargar o su SHA-256 no coincide (esperado #{MODELO_SHA256})"
  end
end

Pod::Spec.new do |s|
  s.name           = 'AvatarEnVivo'
  s.version        = paquete['version']
  s.summary        = paquete['description']
  s.description    = paquete['description']
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Weë'
  s.homepage       = 'https://wee.zone'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://localhost/avatar-en-vivo.git', :tag => s.version.to_s } # módulo local, no se publica
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # VERIFICAR: versión fija de MediaPipeTasksVision. No se pudo consultar CocoaPods trunk (sin red el 2026-11-29);
  # 0.10.21 es una serie estable publicada hace más de dos semanas. Si existe una 0.10.x/1.x más nueva y estable,
  # subirla A LA VEZ que android/build.gradle (misma serie en ambas plataformas).
  s.dependency 'MediaPipeTasksVision', '0.10.21'

  s.frameworks = 'AVFoundation', 'CoreVideo', 'CoreMedia', 'CoreGraphics', 'OpenGLES', 'QuartzCore', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    # OpenGL ES está obsoleto desde iOS 12: solo avisos (ver COMPROBAR-EN-XCODE.md, plan Metal).
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) GLES_SILENCE_DEPRECATION=1',
  }

  s.source_files = '**/*.{h,m,swift}'
  # El modelo va suelto en la raíz del bundle de la app: Bundle.main.path(forResource: "face_landmarker", ofType: "task").
  s.resources = ['Modelo/face_landmarker.task']
end
