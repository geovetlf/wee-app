# Weë Admin Console v2 — sistema visual y navegación

**Fecha:** 2026-11-28 · **Rama:** `admin/consola-v2` · **Para quién:** el dueño (fundador, no técnico) y quien siga construyendo.

La pregunta que guía cada pantalla: **¿entiende el dueño en diez segundos cómo va Weë?**

## 1. Principios

1. **Arriba, lo que pide atención.** Cada sección empieza por una franja de alertas (roja = actuar ya, ámbar = mirar hoy, azul = información). Si no hay nada, una línea verde tranquila lo dice.
2. **Después, cuatro cifras.** Número grande, qué es y una línea de contexto. Si hay serie, una mini-tendencia. Una cifra que el servidor no dio es «—», nunca un cero.
3. **Luego, las tendencias.** Barras finas por día (30 días), base en cero, una sola escala, el último día resaltado.
4. **Todo dice de dónde sale y a qué hora se leyó** (`Procedencia`, cabecera «Actualizado: hh:mm»).
5. **Lo que no existe se dice**: bloques «Pendiente» con borde discontinuo y la lista de lo que hace falta (claves de facturación, integración del servidor de motores…). Nada simulado.
6. **Ningún estado solo con color**: siempre texto + icono (gravedad, puertas, plazos).

## 2. Identidad

- Fondo `#f7f8fa`, tarjetas blancas, bordes `#e5e7eb`, sombra mínima, radio 8–12 px, mucho aire.
- **Oro de Weë `#F5B731`** como acento (sección activa, selección, caso abierto). En barras de una serie, `#C78F00` (el mismo oro un punto más oscuro, para leerse sobre blanco).
- Texto `#1F2937`; secundario `#4B5563`; tenue `#5B6472`. Inter autoalojada.
- Paleta categórica para proveedores y series (orden fijo, por entidad, nunca por posición): BytePlus `#2563EB` · Google `#D69E00` · Anthropic `#0E9384` · otros `#A23B8C`. Validada con `validate_palette.js` (modo claro): banda, croma y visión normal pasan; un par queda en ΔE CVD 7,9, por eso todos los gráficos llevan leyenda, valor al pasar el ratón y tabla para lectores de pantalla.
- Gravedad: crítica (rojo), alta (naranja), media (oro), baja (gris), siempre con su palabra.

## 3. Navegación (7 secciones, un solo menú lateral; en móvil, cajón ☰)

| Sección | Subsecciones (enlaces con su dirección) | Permiso |
|---|---|---|
| Panorama | — | cualquier rol (cada bloque pide su permiso) |
| Moderación | cola + caso (`#/moderacion/POST.<id>`) | `moderation.read`; decidir: `moderation.review` / `.content.hide` / `.content.remove` / `.content.restore`; 3.ª falta: `moderation.account.suspend` |
| Cuentas y comunidad | Comunidad · Buscar cuenta | `community.read` · `accounts.read`; revelar caras: `moderation.identity.read` (solo dueño) |
| Dinero e IA | Resumen · Gasto de IA · Credits por cuenta · Motor de IA · Operaciones | `finance.read` · `ai.read` · `ops.read` |
| Titulares | — | `community.read` |
| Configuración | — | cualquier rol; las puertas, `config.read` |
| Auditoría | — | `audit.read` |

Direcciones antiguas que siguen valiendo: `#/resumen`, `#/credits`, `#/operaciones`, `#/cuentas`. `#/dominios` (catálogo A–P) se retiró y cae en la portada.

## 4. Bocetos por pantalla

- **Panorama:** alertas (críticas, fuera de plazo, gasto en riesgo, reservas colgadas) → 4 cifras (Denuncias abiertas · Cuentas · Ventas del mes · Gasto de IA con factura proyectada) → 2 gráficos (Altas por día · Gasto por día y proveedor, apilado).
- **Moderación:** alertas → 4 cifras (Críticos · Fuera de plazo · Abiertos por gravedad · IA) → dos columnas: **cola** (chips de filtro por gravedad; cada fila: gravedad, plazo «Vence en / Venció hace», motivo, nº de denuncias y de personas) y **caso** (motivo, plazo, contenido con imágenes difuminadas si es grave, denuncias con seudónimo, quien lo publicó con su cara y la barra de faltas «n de 3», sugerencia de la IA si existe, formulario de decisión con motivo obligatorio y confirmación en dos pasos) → Tiempos de respuesta (denuncias por día; mediana, p90 y % dentro de plazo por gravedad) → IA de moderación (apagada; qué hará y qué hace falta). En móvil la cola y el caso son dos pantallas con «Volver a la cola».
- **Comunidad:** 4 cifras (Cuentas con altas hoy/7 días · Perfiles Weë · ËContacts y ẄContacts · Publicaciones 7 días) + aviso de privacidad → Altas por día · Países → Actividad (Weëls, Titulares, % titulares con Weël local, Weëls que comentan un titular; publicaciones por día) → Idiomas (por idioma, país × idioma con lo llamativo destacado, altas por idioma en 8 semanas, idiomas sin nadie).
- **Buscar cuenta:** un buscador (número `0084 3217 50·00`, el antiguo de 9, `@usuario` o uid) → ficha con las entidades «número · secuencia» (·00 cuenta y billetera con saldo, ·01 Perfil Real, ·03+ Páginas) y «Otras caras: protegido». Una cara Weë por `@usuario` se ve sola; «Revelar la cuenta (dueño)» pide motivo de lista cerrada + explicación y deja constancia antes de mostrar nada.
- **Dinero:** alertas → 4 cifras (Vendidos con ingresos · Gastados · Reservados ahora · Reembolsados) → Vendidos/Gastados por día → Compras del mes por proveedor (Google Play, Apple, Mercado Pago) · Suscripciones (preparado).
- **Gasto de IA:** selector de mes → alertas → 4 cifras (Gastado · Factura proyectada · Llamadas con coste medio · En riesgo) → una tarjeta por cuenta de proveedor (BytePlus, Google Gemini, Anthropic preparado, otros): barra gastado vs proyectado, llamadas/fallos y «Cuánto queda» (hoy «Sin conectar» + qué hace falta) → Gasto por día (apilado por proveedor, solo días transcurridos) → En qué se gasta (capacidad × proveedor).
- **Titulares:** 4 cifras (titulares 7 días, % con Weël local, Weëls sobre titulares, puerta de motores) → Fuentes y puertas por país: pendiente (servidor de motores del PR #50).
- **Configuración:** las 8 puertas (nombre, abierta/cerrada, ruta, para qué sirve, valores simples) → Tu acceso (rol y permisos) → Varias sesiones a la vez.

## 5. Componentes (en `admin-console/src/componentes/`)

`Panel.tsx`: `Cifra`, `Cifras`, `Alertas`, `ChipDeGravedad`, `SubNavegacion`, `Pendiente`. `Graficos.tsx`: `BarrasEnElTiempo` (una o varias series apiladas, globo al pasar, tabla oculta), `BarrasDeReparto`, `MiniTendencia`, `Proyeccion`, `Leyenda`. Estilos en `estilos-v2.css` sobre los tokens de `estilos.css`.

## 6. Anchos comprobados

1440 (escritorio), 1024 (portátil: cifras de 2 en 2, cola más estrecha), 390 (móvil: una columna, cajón ☰, cola y caso en pantallas separadas). Sin desplazamiento horizontal.
