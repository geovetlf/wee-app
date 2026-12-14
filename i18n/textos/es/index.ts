/*
 * ESPAÑOL — un archivo por módulo, y aquí se juntan.
 *
 * Se parte por módulos porque un único archivo con todas las claves de Weë
 * sería imposible de revisar en un diff. Añadir un módulo es un archivo y una
 * línea aquí.
 *
 * QUÉ NO ENTRA NUNCA EN ESTOS ARCHIVOS:
 *   · los nombres de Weë —Weë, Ẅall, Weëls, WeeTalk, ËContact, Credits, Weë AI,
 *     WeëStudio…—, que son marca y se escriben igual en todos los idiomas;
 *   · nada que escriba una persona: publicaciones, comentarios, nombres de
 *     comunidades, proyectos o prompts. Eso es contenido, no interfaz.
 */
import { common } from './common';
import { nav } from './nav';
import { menu } from './menu';
import { creator } from './creator';
import { home } from './home';
import { wall } from './wall';
import { weels } from './weels';
import { composer } from './composer';
import { credits } from './credits';
import { econtact } from './econtact';
import { weetalk } from './weetalk';
import { notifications } from './notifications';
import { saved } from './saved';
import { pages } from './pages';
import { boost } from './boost';
import { weeai } from './weeai';
import { writer } from './writer';
import { settings } from './settings';
import { language } from './language';
import { catalogo } from './catalogo';
import { business } from './business';
import { projects } from './projects';
import { profesional } from './profesional';
import { fashion } from './fashion';
import { music } from './music';
import { creaciones } from './creaciones';
import { studio } from './studio';
import { design } from './design';
import { chef } from './chef';
import { brain } from './brain';
import { auth } from './auth';
import { engine } from './engine';
import { communities } from './communities';
import { profile } from './profile';
import { avatar } from './avatar';
import { help } from './help';
import { search } from './search';
import { onboarding } from './onboarding';
import { aiAvatar } from './aiAvatar';
import { moderation } from './moderation';
import { filmmaker } from './filmmaker';
import { travel } from './travel';
import { mywees } from './mywees';
import { filmmakerSonido } from './filmmakerSonido';
import { filmmakerSpecs } from './filmmakerSpecs';
import { filmmakerTandas } from './filmmakerTandas';
import { filmmakerDocumentos } from './filmmakerDocumentos';
import { filmmakerImagenes } from './filmmakerImagenes';
import { filmmakerDirector } from './filmmakerDirector';
import { filmmakerProd } from './filmmakerProd';
import { character } from './character';
import { cuenta } from './cuenta';
import { publicar } from './publicar';
import { alterEgo } from './alterEgo';
import { avatarLive } from './avatarLive';
export const es = {
  common,
  help,
  search,
  onboarding,
  aiAvatar,
  auth,
  engine,
  communities,
  profile,
  avatar,
  nav,
  menu,
  creator,
  home,
  wall,
  weels,
  composer,
  credits,
  econtact,
  weetalk,
  notifications,
  saved,
  pages,
  boost,
  weeai,
  writer,
  settings,
  language,
  catalogo,
  business,
  projects,
  profesional,
  fashion,
  music,
  creaciones,
  studio,
  design,
  chef,
  brain,
  moderation,
  filmmaker,
  travel,
  mywees,
  filmmakerSonido,
  filmmakerSpecs,
  filmmakerTandas,
  filmmakerDocumentos,
  filmmakerImagenes,
  filmmakerDirector,
  filmmakerProd,
  character,
  cuenta,
  publicar,
  alterEgo,
  avatarLive,
};

/**
 * La forma que tiene que cumplir CUALQUIER diccionario de Weë.
 *
 * Sale del español porque es el que está completo. Un idioma nuevo se escribe
 * contra este tipo y, si le falta una clave, no compila: el fallo aparece al
 * escribirlo y no en la pantalla de alguien.
 */
export type FormaDelDiccionario = {
  [Seccion in keyof typeof es]: { [Clave in keyof (typeof es)[Seccion]]: string };
};
