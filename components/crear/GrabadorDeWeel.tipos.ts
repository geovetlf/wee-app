/* La interfaz común de `GrabadorDeWeel` (teléfono) y `GrabadorDeWeel.web` (navegador). */
export interface GrabadorDeWeelProps {
  visible: boolean;
  onCerrar: () => void;
  /** El vídeo grabado: su dirección local y cuánto dura, en segundos. */
  onListo: (uri: string, segundos: number) => void;
  /** Si la grabación falla (permiso retirado a medias, cámara ocupada…). */
  onFallo: () => void;
}
