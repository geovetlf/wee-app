# WEE ACCOUNT IDENTITY — el contrato

Cómo se identifica una cuenta de Weë, cómo se numera y cómo se relacionan con ella las personas que la usan y las caras con las que actúa. Es el contrato definitivo: se cierra antes de repartir el primer número, porque un número repartido ya no se puede cambiar.

Vive en `functions/src/core/account-identity.ts`, puro y sin base de datos, y se compone sobre Firestore en `functions/src/identity/cuentas.ts`.

## 1. Seis identificadores que nunca son el mismo

| Identificador | Qué responde | Forma | Quién lo ve |
|---|---|---|---|
| **Auth Principal** | quién está autenticado | uid de Firebase Auth | servidor y reglas |
| **Account ID** | de quién es todo | opaco; hoy, el uid que fundó la cuenta | servidor y reglas |
| **Account Number** | cómo se nombra una cuenta por dentro | doce dígitos terminados en `00`, texto (§ 3) | su dueño y la consola de administración |
| **Wallet Number** | dónde está el saldo | el mismo número de la cuenta | su dueño |
| **Número de entidad** | qué cara o Página, dentro de la cuenta | la base de la cuenta + la secuencia en dos dígitos (`…01`–`…99`), derivado, nunca guardado | su dueño y la consola de administración |
| **Entity ID** | qué cara o Página actuó | `ent_` y 26 caracteres sorteados | servidor; público solo si hace falta |
| **Profile document ID** | dónde está guardado un perfil | id automático de Firestore | nadie: no es identidad |

Las cinco reglas que se derivan:

- El Account ID **no se interpreta**. No contiene el número, no dice de quién es, no se descompone.
- El Account Number **no autoriza**. Saberlo sirve para dirigir una operación, nunca para entrar.
- El Entity ID **no lleva dentro el número de la cuenta**, para que dos caras de la misma persona no sean enlazables a simple vista.
- El Profile document ID **no identifica**. La identidad de un perfil es su campo `uid`.
- Un uid de Firebase Auth **nunca se convierte en Account Number**, ni al revés.

## 2. Por qué el Account ID es el uid que fundó la cuenta

Porque ya lo es en los datos. El saldo, el material, los trabajos, los proyectos y el token de push cuelgan de ese valor, y las reglas autorizan comparándolo con la sesión sin una lectura más. Un identificador nuevo obligaría a reescribir la propiedad de todo lo que existe y a pagar una lectura por regla.

Lo que cambia es el trato: es un valor opaco. Nadie deduce de él un número, y **nadie asume que la persona autenticada es la dueña**: eso lo dice la membresía. El atajo `request.auth.uid == accountId` vale hoy porque toda cuenta tiene un solo principal, el que la fundó.

## 3. Account Number

> **Decisión del dueño, 2026-11-28 (cerrada).** El número pasa de 9 a **12 dígitos**, y los **dos últimos** dicen la entidad: `…00` = la cuenta y su billetera (Credits), `…01` = Perfil Real, `…02` = Perfil Weë, `…03` a `…99` = Páginas (hasta 97). Uso **solo interno** —la consola de administración y la pantalla del propio dueño—; **nunca** en perfiles públicos, publicaciones, URLs ni avisos. Los identificadores públicos de entidad siguen siendo los `ent_…` opacos (§ 4, § 11). Sustituye a los nueve dígitos de la Fase 11.x-5A.

- **Ancho:** 12 dígitos = **10 de base** + **2 de posición**. Fijo.
- **Forma del número de cuenta:** `^[0-9]{10}00$`, nunca `000000000000`. Lo que se guarda en `accounts.accountNumber` y en `accountNumbers/{numero}` es el que termina en `00`.
- **Tipo:** texto. Un número con ceros delante metido en un `number` vuelve siendo otro.
- **Bases sorteables:** `1000000000` a `9999999999` (nueve mil millones). Las que empiezan por `0` no se sortean nunca:
  - `0000000000`–`0000099999`: **reservadas** para cuentas de Weë, soporte y pruebas (`esNumeroDeCuentaReservado`).
  - `0000100000`–`0999999999`: las cuentas que **nacieron con nueve dígitos**; su base es su número de siempre con un `0` delante (§ 14), así que la migración no puede chocar con una cuenta nueva.
- **Normalización:** se admiten espacios, guiones, puntos y el punto medio de la pantalla; nada más. Un número corto **no se rellena** con ceros, y un número de entidad (`…01`–`…99`) **no** es un número de cuenta: el dinero va a la cuenta.
- **Presentación:** en grupos de cuatro con la posición aparte, `0084 3217 50·00` (`formatearNumeroDeCuenta`; `formatearNumeroDeEntidad` para `…01`–`…99`). Eso es pantalla, no almacenamiento.
- **Generación:** sorteo uniforme sin sesgo de la base a partir de **cinco** bytes al azar del sistema (40 bits), con rechazo del resto que no reparte parejo (`sortearNumeroDeCuenta`, `BYTES_POR_SORTEO`). Lo hace solo el servidor. Sin contador global.
- **Unicidad:** un documento por número, creado con `create` en la misma transacción que la cuenta. Si el número ya estaba, la transacción no llega a escribir y se sortea otro (hasta ocho por intento).
- **Inmutable:** una cuenta no cambia de número —salvo la migración única de 9 a 12, que conserva la base— y un número no se reutiliza jamás.
- **Búsqueda:** `accountNumbers/{numero}` lleva a su cuenta en una sola lectura (solo el de doce; `buscarCuentaPorNumero` no resuelve números de nueve ni de entidad).
- **El de nueve, mientras exista:** las cuentas nacidas antes se siguen **leyendo** (`esNumeroDeCuentaHeredado` / `esNumeroDeCuentaGuardable` en `cuentaWeeValida`), pero el nacimiento **solo escribe** números de doce, y una cuenta de nueve no tiene números de entidad hasta migrar.
- **El Financial Core no se entera:** `functions/src/core/financial/account.ts` es contrato cerrado (lo vigila `job-queue` 63, idéntico al commit desplegado) y su comentario sigue hablando de «nueve dígitos» a propósito: el Core solo importa el TIPO `NumeroDeCuenta` de `core/account-identity.ts`, no genera, ni valida, ni guarda el número, así que pasar de 9 a 12 no le cambia ni una línea. La fuente de verdad del ancho es este § 3 y `core/account-identity.ts`.

### 3.1 El número de cada entidad, y quién lo ve

`numeroDeEntidad(numeroDeCuenta, secuencia)` (`core/account-identity.ts`) = la base + la secuencia en dos dígitos: `numeroDeEntidad('008432175000', 2)` → `'008432175002'`. **No se guarda en ningún documento**: se deriva al leer, de `accounts.accountNumber` y de `entities.entitySequence` (inmutable). Fuera de `1–99`, o con una cuenta de nueve, devuelve `undefined`.

`fichaInternaDeCuenta(cuenta, entidades)` (Core) y `fichaInternaDeCuentaEnWee(db, accountId)` (`identity/cuentas.ts`, dos lecturas, sin escribir) componen lo que verá la consola: número formateado, billetera (el mismo número), `pendienteDeMigrar` y, por entidad, `entityId`, tipo, secuencia, estado y su número.

**Consola de administración.** Esta rama no tiene `functions/src/admin`. La consola leerá la ficha por una callable de solo lectura que se añade con ella (propuesta: `identidadAdmin`, acciones `ficha {accountId}` y `porNumero {numero}` → `buscarCuentaPorNumero` + ficha), con el mismo criterio de administración que `engineAdmin` (claim `admin` o `WEE_ADMIN_UIDS`), sin escribir y sin registrar números en los logs. **La pantalla del dueño** pedirá solo su propia cuenta (`accountId` = la sesión, `resolverCuentaDelPrincipal`). Hasta entonces ninguna pantalla de la app lee números.

**La guarda de privacidad** está en `functions/test/cuenta-identidad.test.mjs` § M: falla si la base del número aparece en cualquier documento escrito fuera de `accounts/` y `accountNumbers/` (perfiles de `users`, entidades…), si la proyección de `publicProfiles` dejara pasar un número aunque el perfil lo llevara, si la vista pública de una entidad lo incluyera, si un archivo del servidor fuera de identidad/dinero/copia/borrado nombra `accountNumber`, si algo fuera del Core y su composición deriva números de entidad, o si la app (componentes, pantallas, servicios…) los lee.

## 4. Entity ID

- **Forma:** `ent_` más 26 caracteres del alfabeto base 32 de Crockford en minúsculas, sin `i`, `l`, `o` ni `u`.
- **Origen:** 130 bits sorteados. Con cien millones de entidades, la probabilidad de que dos coincidan es del orden de una entre 10^20.
- **Opaco:** no lleva dentro el número de la cuenta, ni la cuenta, ni el tipo, ni la secuencia.
- **El prefijo dice la CLASE de identificador,** no la entidad: sirve para que un id de cuenta, un número o el uid de un perfil no se cuelen donde se espera una entidad.

## 5. Entity Type y Entity Sequence

Tres tipos y solo tres: `REAL_PROFILE`, `WEE_PROFILE`, `PAGE`. No hay, ni habrá, un cuarto para los negocios: un negocio es una Página.

| Secuencia | Tipo | Cuándo |
|---|---|---|
| 1 | REAL_PROFILE | nace con la cuenta |
| 2 | WEE_PROFILE | reservada desde el primer día; se ocupa cuando la persona crea su cara Weë |
| 3 a 99 | PAGE (o un Perfil Weë adicional) | cada una toma la siguiente del contador común y nunca se recicla; la 100 no tiene número y no se crea |

Las dos se **guardan explícitas**. El tipo no se deduce de la secuencia, ni del identificador, ni del último dígito; la secuencia no se deduce del tipo. Lo guardado manda, y una entidad cuyo tipo y secuencia se contradicen se rechaza.

**El primer Perfil Weë es el 02** (2026-11-28): `crearAlterEgo` ocupa la secuencia 2 cuando su ranura está libre —la cuenta no la ha dado nunca y no hay una cara heredada esperándola— y escribe `weeProfileEntityId`; si no, va al contador común. Las cuentas cuyo primer Perfil Weë nació antes en la 3 se quedan así (la secuencia es inmutable): su Perfil Weë es el `…03`.

Una secuencia usada no vuelve a usarse: «la Página 4 de la cuenta 0084 3217 50·00» tiene que querer decir lo mismo dentro de cinco años, también en un registro de soporte. Retirar una Página cambia su estado, no su número.

## 6. Lo que se guarda

### `accounts/{accountId}` — la cuenta

| Campo | Obligatorio | Inmutable | Quién escribe | Público |
|---|---|---|---|---|
| `accountId` | sí | sí | servidor | no |
| `accountNumber` | sí | sí (salvo la migración 9→12) | servidor | solo su dueño |
| `accountNumberAnterior` | no | sí | la migración 9→12 | no |
| `status` | sí | no | servidor | no |
| `foundingPrincipalId` | sí | sí | servidor | no |
| `realProfileEntityId` | sí | sí | servidor | no |
| `weeProfileEntityId` | no | sí una vez puesto | servidor | no |
| `nextPageSequence` | sí | no, solo sube | servidor | no |
| `createdAt` / `updatedAt` | sí | `createdAt` sí | servidor | no |

Lectura: solo su dueño. Escritura: nadie desde el cliente.

### `accountNumbers/{numero}` — el índice del número

`{ accountId, createdAt }` (más `migradoDesde`/`migradoEn` en los de doce que cree la migración, y `estado: 'MIGRADO'`/`sustituidoPor` en los de nueve que sustituya). Su existencia es lo que impide repartir un número dos veces; por eso nunca se borra uno al migrar. Ni se lee ni se escribe desde el cliente: quien necesite resolver un número pasa por el servidor.

### `entities/{entityId}` — cada cara y cada Página

| Campo | Obligatorio | Inmutable | Público |
|---|---|---|---|
| `entityId` | sí | sí | sí, es opaco |
| `ownerAccountId` | sí | sí | **no** |
| `entityType` | sí | sí | sí |
| `entitySequence` | sí | sí | no |
| `profileRef` | no | no | no |
| `status` | sí | no | sí |
| `createdAt` / `updatedAt` | sí | `createdAt` sí | no |

`profileRef` nombra el perfil por su campo `uid`, nunca por el id del documento: `{ coleccion: 'users', uid }`. Para el Perfil Real ese uid es el de la cuenta; para la cara Weë, el identificador heredado, **leído de los datos y nunca compuesto**.

Lo único que puede viajar a un documento que lea cualquiera es `entityId`, `entityType` y `status`.

### `accounts/{accountId}/members/{principalId}` — principal → cuenta

`{ accountId, principalId, role, status, entityScope?, createdAt, updatedAt, grantedByPrincipalId? }`.

Papeles: `OWNER`, `ADMIN`, `EDITOR`, `FINANCE`. Estados: `ACTIVE`, `INVITED`, `REVOKED`. Hoy solo se crea el `OWNER` de quien funda; el resto es la costura para el día que una empresa tenga dueño, administrador y contable sin que ninguno necesite otra cuenta.

### `accounts/{accountId}/operations/{clave}` — lo ya hecho

`{ entityId, createdAt }`. Hace idempotente la creación de Páginas: la misma petición repetida devuelve la misma Página.

## 7. Principal → cuenta: una sola puerta

`resolverCuentaDelPrincipal(principal, cuentaSolicitada?)`:

- Sin cuenta pedida, la que fundó: es dueño.
- Con otra cuenta, hace falta una membresía **activa**, y el papel es el que diga esa membresía.
- Cualquier otra respuesta es `null`.

No hay una segunda forma de responder a esta pregunta en Weë, y esa es la razón de que la función exista.

## 8. Cómo nace una cuenta

Una transacción, cuatro escrituras, o ninguna:

1. Leer `accounts/{accountId}`. Si ya está, se devuelve y no se sortea nada.
2. Sortear una base de diez dígitos (número `…00`) y comprobar que su índice está libre. Hasta ocho intentos dentro de la misma transacción.
3. Escribir, en el mismo commit: la cuenta, el índice del número, la membresía del dueño y la entidad del Perfil Real.

De ahí salen las garantías: nunca un número repartido sin cuenta, nunca una cuenta sin número, y nunca dos cuentas para el mismo principal. La cara Weë y las Páginas se añaden después, cada una con su propia transacción sobre la cuenta ya nacida.

**La billetera no se crea:** se deriva. Una cuenta, una economía, un número. El Financial Core toma `accountNumber` de aquí y no guarda otro.

## 9. Qué pasa cuando algo falla

| Fallo | Qué queda | Cómo se recupera |
|---|---|---|
| Auth creado y cuenta no | nada | el siguiente intento la crea; es idempotente |
| Transacción abortada por contención | nada | el SDK reintenta; después, quien llamó |
| Respuesta perdida tras el commit | la cuenta, entera | reintentar devuelve la misma cuenta y el mismo número |
| Petición repetida | nada nuevo | el identificador de la cuenta es el del principal |
| Sorteo en un número tomado | nada | se sortea otro dentro del mismo intento |
| Los ocho sorteos tomados | nada | se avisa y se repite la operación |
| Proceso caído a mitad | nada | una transacción no deja mitades |
| Página repetida | nada nuevo | la clave de idempotencia devuelve la misma |

## 10. Privacidad

| Dónde | Account Number | Entity ID | ownerAccountId | uid |
|---|---|---|---|---|
| Perfil público, publicaciones | nunca | admisible, es opaco | **nunca** | heredado, ya expuesto |
| Material y publicaciones guardadas | nunca | sí | sí, en el documento privado | sí |
| URLs y avisos | nunca | evitar | nunca | evitar |
| Registros y analítica | nunca junto a un nombre | sí | sí | evitar |
| Pantalla de su dueño y consola de administración | sí, y los números de entidad | sí | sí (consola) | no |

Los **números de entidad** (`…01`–`…99`) siguen la columna del Account Number: nunca en un perfil público, una publicación, una URL, un aviso ni un registro; solo en la ficha interna (§ 3.1).

## 11. Lo que esto sustituyó

Retirado en la Fase 11.x-5A, sin datos detrás: en producción no existen `accounts`, `entities` ni `contadores`, y nunca llegó a escribirse ninguno.

| Lo retirado | Por qué contradecía el contrato |
|---|---|
| `identificadorDeEntidad(accountNumber, secuencia)` | formaba el identificador de una entidad pegando el número de la cuenta y su secuencia: enseñaba el número, enlazaba las dos caras de una persona y dependía del ancho |
| `numeroDeCuentaDesde(posicion, ancho = 7)` | siete dígitos no llegan a diez millones de cuentas, y el número salía de una posición correlativa |
| `contadores/cuentas` | un contador global: punto caliente para todas las altas y, además, decía cuántas cuentas hay y en qué orden llegaron |
| `nacerCuenta`, `entidadDeCuenta`, `cuentaValida`, `AccountIdentity` | ataban la entidad al número de la cuenta |
| `asegurarIdentidadDeCuenta`, `asegurarEntidadWee` y su puerto | el protocolo entero del contador |
| `functions/src/identity/index.ts` | la composición que lo guardaba |
| `AccountNumber` de 4 a 20 dígitos y `esNumeroDeCuenta` | dos anchos distintos para el mismo número |

El Financial Core no cambió: toma el número de `NumeroDeCuenta` y sigue sin generarlo, sin validarlo y sin guardar el suyo aparte.

## 12. Cómo nace una cuenta hoy, de verdad

`functions/src/identity/nacimiento.ts`, disparado al **crear** un documento de `users`:

| Lo que se crea | Lo que pasa |
|---|---|
| Perfil Real | nace la cuenta: número de doce (`…00`, que es también el de la billetera), membresía de su dueño y entidad de secuencia 1 (`…01`), en una transacción |
| Perfil Weë de una cuenta ya nacida | se le añade la entidad de secuencia 2 (`…02`) |
| Perfil Weë de una cuenta que **no** ha nacido | nada, y se anota: numerar una cuenta que ya existe es la migración |
| cualquier otra cosa | nada |

**Hoy el Perfil Weë no lo escribe el cliente**: lo crea la callable `crearAlterEgo` (`identity/alterEgos.ts`), que exige la cuenta válida, hace nacer la cuenta si faltaba (`asegurarCuentaEnWee`, idempotente) y crea la entidad en la misma transacción que el perfil —la `…02` si está libre (§ 5)—. Las Páginas tendrán `crearPaginaEnWee` (secuencias `…03`–`…99`, idempotente por clave) cuando haya producto. Nada de esto depende del cliente: ningún número, entidad ni secuencia viaja desde la app.

Dos cerraduras lo mantienen fuera de la migración: un disparador de creación no despierta con lo ya escrito, y una cara Weë nunca hace nacer una cuenta. Ningún valor llega del cliente: lo único que entra es el documento recién escrito.

### 12.0 Cuenta Weë válida y `publicProfiles` (integración 2026-10-07, sin desplegar)

- Al registrarse, la persona declara **fecha de nacimiento (18+) y país**: la fecha vive en `users/{id}/private/account` (las reglas solo la dejan nacer con 18+, y después no se cambia ni se borra) y el país en `users.country`.
- **Cuenta Weë válida** (`exigirCuentaWeeValida`, `identity/sesion.ts`): sesión no anónima + esa fecha validada con la regla pura única `identity/edad.ts` (`veredictoDeEdad`, 18+ en fecha civil UTC−12, la misma que las reglas) + país del catálogo. Menor, inválida, futura o ausente → `ACCOUNT_REQUIRED`. El `birthDate` heredado de `users/{id}` no cuenta.
- La cara pública de cada perfil es `publicProfiles/{id}` (lista blanca, la escribe solo `espejoDelPerfilPublico`); `users/{id}` solo lo leerá su dueño en la fase 2 (fase 2, retenida: `ops/despliegue/reglas/users-cierre.fase2.rules`; en fase 1 la lectura de `users` sigue como en producción hasta espejo + relleno verificado + cliente nuevo, y `ops/permitido.mjs` bloquea el cierre antes de tiempo). Ver DD-15.
- PENDIENTE: destino de las fechas históricas, cuentas sin país, flujo UX para completar el enrolamiento, cierre definitivo de `users`.

### 12.1 Las cuentas que no han nacido, y la migración que falta

Documentado en el cierre post-auditoría 2026-10-01 (`trust/denuncia-sin-cuenta-nacida`). **Nada de esto se ha ejecutado, y la política no cambia:** denunciar exige una cuenta nacida y `ACTIVE` (`docs/MODERATION.md` § 7).

**Qué cuentas están afectadas.** Las de toda persona cuyo Perfil Real se creó **antes** de que `nacimientoDeCuenta` entrara en producción —revisión `nacimientodecuenta-00002-yaz`, desde 2026-09-20T00:54Z (`ops/produccion.json`)—: el disparador es de creación y no despierta con lo ya escrito. Se identifican así, solo leyendo:

1. Un documento de `users` cuya cara, según `caraDelPerfilGuardado` (`identity/compatibilidad.ts`), es `REAL_PROFILE` —`profileType` `real` o ausente, `uid` válido y la cuenta (`cuentaDeIdentidad`) igual a ese `uid`—.
2. Y `accounts/{uid}` **no existe** (`cuentaDeWee` devuelve `null`) o no está `ACTIVE`.

Sus caras Weë (`hidi_<uid>`, `profileType: 'hidi'`) tampoco tienen entidad: `nacerLoQueTocaDeUnPerfilNuevo` las deja en «la cuenta no ha nacido: eso es la migración». Quedan fuera, y hay que informarlas aparte: los documentos cuya cara no se puede leer (sin `uid` válido, `profileType` desconocido, vínculo contradictorio) y las cuentas con **varios** documentos de `users` que se contradicen (`docs/F11-MIGRACION.md` § 3.1 y § 6: en producción hay `uid` con 2 y 3 documentos, algunos sin `linkedAccountId`).

**Qué migración hace falta.** No existe: no hay script, ni callable, ni backfill (`functions/src/identity/cuentas.ts`, cabecera). Lo que sí existe son las piezas, idempotentes y probadas contra el emulador (`functions/test/cuenta-identidad.emulator.mjs`):

- `asegurarCuentaEnWee(db, uid, at, perfilUid)` — una transacción: si `accounts/{uid}` ya está, la devuelve sin sortear nada; si no, escribe la cuenta, su número (`accountNumbers`, con `create`: nunca dos cuentas con el mismo), la membresía del dueño y la entidad 1 (Perfil Real).
- `asegurarCaraWeeEnWee(db, uid, perfilUid, at)` — la entidad 2 de la cara Weë, en una transacción: si la cuenta ya tiene `weeProfileEntityId`, devuelve esa entidad y no crea otra.
- `nacerLoQueTocaDeUnPerfilNuevo(db, perfil, at)` — decide con `decisionDeNacimiento` y llama a las dos anteriores, y anota `entityId` en el perfil (`anotarLaEntidadEnElPerfil`, que no pisa una entidad distinta).

La migración sería un script nuevo con la forma de los que ya hay para datos de producción (`scripts/limpiar-cuenta-en-users.mjs`, `scripts/migrar-media.mjs`): recorrer `users` **por páginas**, agrupar por cuenta, y para cada cuenta sin nacer llamar primero a `nacerLoQueTocaDeUnPerfilNuevo` con su Perfil Real y después con su cara Weë, si existe.

**Cómo se ejecutaría.** Igual que esos scripts:

- Sin banderas, **dry-run**: no escribe; imprime cuántas cuentas nacerían, cuántas caras Weë recibirían su entidad y la lista de ambiguas y no legibles, con su motivo. Es lo que contesta «cuántas son».
- Escribir exige **las dos banderas** (`--ejecutar --confirmo-autorizacion`) y la autorización explícita del dueño, dada después de ver el dry-run; `--project get-wee` explícito.
- **Idempotente**: repetirlo, o cortarlo a la mitad y relanzarlo, no crea nada dos veces —la cuenta se busca por su id, el número se reserva con `create` dentro de la misma transacción y la cara Weë se reconoce por el `weeProfileEntityId` de la cuenta, leído en la misma transacción—.

**Riesgos.**

- **Perfiles duplicados**: una cuenta con varios documentos de `users`. La cuenta nace una sola vez (su id es el `uid`), pero `entityId` se anota en el de id más bajo; los ambiguos no se migran y se informan.
- **La fecha**: `at` es la de la migración, no la del alta original. Usar `createdAt` del perfil es una decisión del dueño.
- **Concurrencia con la app**: si la persona crea su cara Weë durante la migración, el disparador y el script llaman a las mismas operaciones idempotentes; no se duplica nada.
- **Efectos**: escribir `entityId` en `users` no dispara nada (el único disparador sobre `users` es de creación). No toca Credits, publicaciones ni conversaciones.
- **Irreversible a efectos prácticos**: un número de cuenta repartido no se devuelve; por eso el dry-run va primero y la escritura solo con autorización.

**¿Se puede automatizar?** Sí, como script de ejecución única con dry-run; no como disparador ni como tarea programada, porque escribe datos de producción y necesita autorización. Una vez ejecutada, no hace falta nada continuo: las cuentas nuevas ya nacen con `nacimientoDeCuenta`.

## 13. La frontera con la identidad heredada

El concepto se llama **Perfil Weë** y el tipo de entidad es `WEE_PROFILE`. El prefijo heredado de HideTok que llevan los `uid` guardados es **dato histórico**, y vive encapsulado en `functions/src/identity/compatibilidad.ts`, que es el único archivo del servidor nuevo que lo nombra.

- El Core —`core/identity.ts` y `core/account-identity.ts`— no lo menciona ni depende de él.
- Ninguna entidad nace con él: los identificadores son `ent_` y 26 caracteres sorteados. Solo viaja dentro de `profileRef.uid`, que es un puntero al documento del perfil.
- El tipo sale del campo guardado, en una tabla de traducción que está en un solo sitio; la cuenta se lee del vínculo, nunca quitando el prefijo.
- El día que los perfiles se renumeren, cambia `profileRef.uid` y se borra ese archivo. La cuenta, su número, sus entidades, sus secuencias y sus membresías no se enteran.

En `firestore.rules` la frontera es `identidadWeeHeredadaDe(uid)`. Las reglas de los datos históricos —publicaciones, votos, conversaciones, avisos— siguen componiendo la forma heredada en línea porque nombran documentos que ya están escritos; eso se unifica el día de la renumeración.

## 14. Migración de los números de nueve a doce (preparada, NO ejecutada)

**Producción (get-wee, recuento de solo lectura del 2026-11-28):** `accounts` = 12, `accountNumbers` = 13, `entities` = 16. Todas las cuentas nacieron con el contrato de nueve dígitos, así que las doce tienen número de nueve. Hay **un índice más que cuentas**: un `accountNumbers` huérfano (su cuenta no existe o tiene otro número; posiblemente una cuenta eliminada cuyo índice quedó). Nada de esto se ha tocado.

**Script:** `scripts/migrar-numeros-de-cuenta.mjs`. Sin banderas es **simulación**: lee `accounts`, `accountNumbers` y `entities` por páginas y lista, por cuenta, su número de nueve → el de doce y sus entidades con su número (`01`, `02`, `03`…), los avisos (Perfil Weë en la `03`, índice ausente o ajeno, secuencias repetidas o >99), los conflictos y los índices huérfanos.

**Qué número recibe cada cuenta:** el suyo con un `0` delante y `00` detrás (`numeroDeDoceDesdeElDeNueve`): `008432175` → `000843217500` (`0008 4321 75·00`). Determinista; como el nacimiento solo sortea bases que empiezan por 1–9, no puede chocar con una cuenta nueva (aun así se crea con `create`).

**Qué escribe, por cuenta y en UNA transacción** que vuelve a leerlo todo: crea `accountNumbers/{doce}` (`createdAt` del índice viejo, `migradoDesde`, `migradoEn`); actualiza la cuenta (`accountNumber` = doce, `accountNumberAnterior` = nueve); marca el índice viejo (`estado: 'MIGRADO'`, `sustituidoPor`). **No borra** el índice viejo (un número no se reutiliza), **no toca** entidades (su número se deriva y su secuencia es inmutable), Credits, perfiles ni publicaciones. Idempotente: una cuenta ya en doce no entra en el plan.

**El índice huérfano:** no se borra ni se migra; la simulación lo lista con su motivo. Si el dueño quiere dejarlo señalado, `--marcar-huerfanos` le añade `estado: 'HUERFANO'`. Antes de decidir, mirar si corresponde a una cuenta eliminada (`eliminarCuenta` borra la cuenta; su plan incluye `accountNumbers` por `accountId`, así que un huérfano indica un borrado a medias o anterior a ese plan).

**Orden para ejecutarla** (con autorización explícita del dueño, dada después de ver la simulación):

1. Desplegar primero las Functions con este código (§ 15): así las cuentas de nueve se siguen leyendo y las nuevas ya nacen con doce.
2. `node scripts/migrar-numeros-de-cuenta.mjs --project get-wee` → revisar la tabla (12 cuentas, 1 huérfano esperado).
3. Canario: `--ejecutar --confirmo-autorizacion --limite 1`; comprobar esa cuenta (ficha interna, `--verificar`).
4. El resto: `--ejecutar --confirmo-autorizacion`. Al final imprime cuántas quedan con nueve (0).
5. `--verificar` → sale 0 si no queda ninguna con nueve ni hay conflictos.

**Vuelta atrás:** `--revertir` (simulación) y `--revertir --ejecutar --confirmo-autorizacion`: por cada cuenta con `accountNumberAnterior`, en una transacción, vuelve a poner el de nueve, borra **solo** el índice de doce que creó la migración (`migradoDesde` igual y misma cuenta) y quita las marcas del índice viejo. Es segura porque los números de doce de las cuentas migradas no se han enseñado fuera de la consola.

## 15. Qué hace falta desplegar

Nada de esto está desplegado. Para que las cuentas nuevas nazcan con doce dígitos hay que desplegar, con autorización y por el workflow gobernado: `nacimientoDeCuenta` (el disparador de `users`) y `crearAlterEgo` / `retirarAlterEgo` (comparten `core/account-identity`), y, por coherencia, las que importan `identity/cuentas` (`reportContent`/`moderationAdmin`, `generateVideo` y las puertas de media, elements, productions y shots: leen cuentas con `cuentaWeeValida`, que ya acepta las dos formas, así que pueden ir después sin romper nada). No cambian reglas ni índices: `accounts`, `accountNumbers` y `entities` siguen cerradas al cliente, y la ficha interna consulta `entities` solo por `ownerAccountId` (índice automático). Después, la migración del § 14.
