/*
 * Lo que se repite por toda la app: botones, estados y errores comunes.
 *
 * Este archivo es el MOLDE: de él sale el tipo que tiene que cumplir el resto
 * de los idiomas. Añadir una clave aquí y olvidarla en inglés no compila.
 */
export const common = {
  cancel: 'Cancelar',
  save: 'Guardar',
  delete: 'Eliminar',
  close: 'Cerrar',
  back: 'Volver',
  next: 'Siguiente',
  done: 'Listo',
  accept: 'Aceptar',
  send: 'Enviar',
  share: 'Compartir',
  retry: 'Inténtalo de nuevo',
  mediaUnavailable: 'Este archivo no está disponible',
  loading: 'Cargando…',
  error: 'Error',
  somethingWentWrong: 'Algo salió mal',
  noResults: 'Sin resultados',
  notAvailable: 'No disponible',
  comingSoon: 'Próximamente',
  new: 'Nuevo',
  seeAll: 'Ver todos →',
  guest: 'Invitado',
  anonymousUser: 'Usuario Anónimo',
  user: 'Usuario',
  yes: 'Sí',
  /* La pareja de `yes`. Transversal como ella: aquí una vez, y nadie la repite. */
  no: 'No',
  loadMore: 'Cargar más publicaciones',
  postsCount_one: '{{cantidad}} publicación',
  postsCount_other: '{{cantidad}} publicaciones',
  someone: 'Alguien',
  labelValue: '{{etiqueta}}: {{valor}}',
};
