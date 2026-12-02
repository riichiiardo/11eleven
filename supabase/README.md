# Backend Supabase de 11Eleven

El cliente utiliza Supabase Auth y PostgreSQL. Los scripts de este directorio
corresponden a la versión actual; arrancar Vite no los ejecuta.

## Estado del esquema

Los scripts históricos todavía se usan en PGlite y no constituyen una copia
del esquema efectivo de producción. No los reapliques sobre producción.
La migración versionada de acceso corresponde al historial de Supabase.
Antes de usar `db reset` o habilitar `db push` en CI, captura un baseline
completo, verifica el diff y reconcilia el historial remoto. La migración
de acceso es incremental y presupone la existencia del esquema previo.

## Instalación en un entorno nuevo

Aplica los scripts en este orden, después de revisar el destino y sus permisos:

1. `schema.sql`
2. `rpc.sql`
3. `sheet-sync.sql`
4. `views.sql`
5. `rules-configuration.sql`
6. `club-budgets.sql`
7. `rule-edit-session.sql`
8. `draft-prelists.sql`
9. `draft-outgoing.sql`
10. `draft-bids.sql`
11. `chat.sql`
12. `market-availability.sql`
13. `market-draft-availability.sql`
14. `squad-tactics.sql`
15. `market-sold.sql`
16. `transfer-modes.sql`
17. `president-accounts.sql`

No hay un seed alternativo de equipos. El catálogo se carga desde la fuente
configurada por sincronización explícita. `catalog.sql` configura staging
para las herramientas de catálogo cuando se necesitan.
`reset-users.sql` es una operación destructiva administrativa: no forma parte
del arranque, instalación ni suite normal de pruebas.

## Credenciales

- Navegador: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (anon o publishable).
- Herramientas de sincronización: `SUPABASE_SERVICE_ROLE_KEY`, solo en servidor.
- No se incluyen credenciales en Git, catálogos ni componentes del frontend.

## Seguridad y validación

Las lecturas y operaciones deben respetar sesión, pertenencia al Universo y
ownership. Las funciones privilegiadas requieren comprobar autorización; una
clave pública no sustituye esos controles. Las pruebas de PostgreSQL embebido
cubren estos casos sin acceder a una base remota.

`npm test` verifica esquema, reglas, presupuestos, prelistas, bajas y pujas.
Reaplica los módulos posteriores si reemplazas funciones de un script previo.
No apliques SQL remoto como efecto secundario de una refactorización local.

# Prelistas privadas y revisión del draft

Aplicar `supabase/draft-prelists.sql` después de `schema.sql`, `sheet-sync.sql`,
`rpc.sql`, `views.sql`, `rules-configuration.sql`, `club-budgets.sql` y
`rule-edit-session.sql`, antes de publicar el frontend que las consume.
Este script es idempotente; no elimina datos ni ejecuta traspasos.

- Mi club: borrador privado, guardar, cancelar, enviar y corregir selecciones rechazadas.
- Administración → Draft: revisión individual con aprobación/rechazo y motivo;
  designación y revocación de revisores del mismo Universo.
- Los designados también ven su panel de revisión en Mi club.
- Reglas: límite de altas inicialmente 6, con plaza adicional opcional. Las bajas
  tienen un tope absoluto de 6 (o el límite configurado si es menor).
- Las respuestas se conservan por jugador; Mi club consulta cambios cada 15 segundos
  cuando no hay modificaciones sin guardar. No envía correos.
- Los jugadores nuevos son propuestas, no inserciones en el catálogo oficial.
- El enlace HTTPS a la ficha del jugador en SoFIFA es obligatorio tanto para
  jugadores de otro presidente como para jugadores nuevos; se conserva en la
  prelista y está disponible para el revisor.
- La prelista no altera las rondas, los fichajes ni las bajas ejecutadas por el motor
  de transferencias existente. Su aprobación es exclusivamente una validación previa.

Verificación local sin credenciales ni acceso a producción:
`node scripts/verify-draft-prelists.mjs`, `node scripts/verify-draft-client.mjs`.
El primero ejecuta las funciones y sus controles de autorización en PostgreSQL local
(PGlite). `node scripts/preview-draft-prelists.mjs` abre una demostración aislada con
datos ficticios en `http://127.0.0.1:5186/draft-fixture`; no valida una conexión remota.

## Bajas públicas y rescisión del draft

Aplicar **`supabase/draft-outgoing.sql` al final**, después de los scripts
anteriores. Reaplicarlo después de reemplazar funciones de `rpc.sql` o de
`draft-prelists.sql`: integra el bloqueo transaccional entre guardar bajas,
aceptar acuerdos y abrir el draft. El script es idempotente y no abre drafts ni
rescinde jugadores durante su instalación.

- Guardar prelista publica las bajas como `transferible`; Cancelar no publica
  cambios. Retirar una baja y guardar restaura la disponibilidad anterior.
- Mercado → Transferibles muestra los jugadores transferibles de otros
  presidentes del mismo Universo, incluidos los adquiridos en un draft anterior.
- La **primera apertura** procesa las bajas guardadas. Solo los acuerdos en estado
  `aceptada` o `reservada` evitan la rescisión, tanto para jugadores solicitados
  como para los ofrecidos en un trueque. Ofertas enviadas o en negociación no bastan.
- Se abona exactamente el **75 % del valor actual del catálogo al abrir el draft**,
  redondeado a céntimos. No se usa el valor inicial ni se duplica el ingreso de
  jugadores ya vendidos. No se modifica el presupuesto inicial.
- La rescisión elimina la pertenencia a la plantilla y limpia su hueco en el once;
  conserva al jugador en el catálogo como agente libre. Invalida las ofertas
  abiertas que lo incluyen. Los acuerdos firmes no se ejecutan por este proceso.
- Mi club muestra recibos privados del resultado. Se cierra la selección de bajas
  al empezar el draft; pausar, reabrir o reinstalar no vuelve a pagar.
- Para un nuevo ciclo, Administración debe cerrar el draft anterior y pulsar
  Preparar. No se permite preparar sobre un draft iniciado sin cerrarlo. Se
  conservan recibos anteriores y no se abre el nuevo draft automáticamente.
- La operación es atómica: un fallo revierte presupuesto, plantilla y apertura.
  Las tablas internas no admiten lectura/escritura directa de usuarios.

Pruebas aisladas: `node scripts/verify-draft-outgoing.mjs`. Cubren publicación,
tope de seis, acuerdos firmes en ambos lados, ofertas abiertas, valor actualizado,
traspasos previos, limpieza del once, aislamiento por Universo y propietario,
permisos, rollback y ausencia de abonos duplicados. No utilizan cuentas reales.

## Pujas y notificaciones de bajas anunciadas

Aplicar `supabase/draft-bids.sql` después de `draft-outgoing.sql`, antes del frontend.
No crea ofertas ni notificaciones ficticias durante la instalación.

- Mi club muestra estado, clubes interesados, importes y propuestas de cada baja.
  Los detalles de las ofertas son privados para el vendedor. Los compradores ven
  el número de interesados y la mayor oferta individual en efectivo para competir.
  Los paquetes y trueques se identifican como importe total, sin presentarlos
  incorrectamente como el precio de un solo jugador.
- Mercado permite pujar por bajas anunciadas incluso con la ventana de ejecución
  cerrada. Solo se registran ofertas; nunca se compra ni reserva automáticamente.
  Mejorar una puja actualiza la misma oferta y comprueba el presupuesto disponible.
- El vendedor revisa y acepta o rechaza en Negociaciones. Puede elegir una oferta
  menor: no hay adjudicación automática al mayor postor. Un acuerdo firme cierra
  las ofertas competidoras que compartan jugadores y evita dobles reservas.
- Notificaciones dentro de la app para nuevas/mejores ofertas, pujas superadas y
  respuestas del vendedor. Lectura persistente por presidente; consulta cada
  15 segundos. No son correos, notificaciones móviles ni avisos del navegador.
- No cambia la regla de rescisión: solo acuerdos aceptados o reservados protegen
  al jugador al inicio del draft, no una puja abierta.

Prueba aislada: `node scripts/verify-draft-bids.mjs`. La demostración local incluye
ofertas y avisos ficticios; `?bidder` permite revisar el formulario de puja.

## Chat interno

Para instalaciones desde los módulos SQL históricos, aplicar `chat.sql` y luego
la migración versionada `chat_moderation` antes de habilitar el tráfico. Volver a
ejecutar el módulo histórico restaura sus RPC originales. La instalación
conserva las conversaciones y no reproduce eventos anteriores.

Administración puede revisar reportes en **Auditoría → Reportes de chat**.
El permiso de Auditoría permite moderar Sala general y los mensajes privados
reportados individualmente. Retirar un mensaje conserva su registro y oculta el
contenido en el historial y la bandeja. El silenciamiento vence automáticamente
y afecta solo los envíos del Universo donde se aplicó.

- **Conversación casual:** sala general del Universo y mensajes privados entre
  sus presidentes. Cambiar de Universo o de usuario separa también el estado local.
- **Ofertas:** cada nueva oferta a otro presidente crea un hilo privado entre
  comprador y vendedor. Registra el jugador, efectivo total (distinguiendo
  paquetes/trueques), mensaje inicial y cambios de estado o importe. El botón
  «Conversar sobre la oferta» abre el hilo; aceptar/rechazar sigue realizándose
  exclusivamente en Negociaciones, con las reglas y controles existentes.
- **Bot 11Eleven:** buzón privado para los dos equipos de un partido. Avisa del
  encuentro de la jornada activa al programarlo/cambiarlo o al avanzar de jornada,
  sin inundar la bandeja con todo el calendario futuro. Cuando Administración registra/corrige el
  resultado y sus goleadores. Usa los datos de `fixtures` y `fixture_reports`;
  no se conecta al juego, no inventa goles y no retransmite partidos en vivo.
  No hay un envío programado adicional antes del inicio ni notificaciones push.
- Historial persistente, estado de lectura por presidente, máximo 2000 caracteres,
  reintentos idempotentes y límite de 60 mensajes por minuto/presidente. Lectura
  en páginas de 50 y consulta incremental para no perder ráfagas de mensajes.
- Realtime avisa al chat y a la bandeja mediante canales privados. La consulta
  periódica de respaldo se ejecuta cada 60 segundos con la pestaña visible. La bandeja muestra
  los 100 hilos más recientes; un hilo anterior sigue accesible desde su oferta
  o contacto. No se interpreta «sin coincidencias» como una pantalla en blanco.
- Tablas internas con RLS y sin permisos directos de cliente. RPCs autenticadas
  validan la presidencia y pertenencia al Universo; ser administrador no permite
  leer privados ajenos. Ningún cliente puede publicar como bot. No necesita
  claves nuevas, publicaciones Realtime ni exponer tablas internas al Data API.

Pruebas sin credenciales ni producción:
`node scripts/verify-chat.mjs` y `node scripts/verify-chat-client.mjs`.
La demostración opcional usa `npm run preview:chat` y datos ficticios aislados.
Publicación, SQL remoto y pruebas con sesiones reales son pasos separados.

## Archivo de competiciones y transmisiones

Instalar `competitions-archive.sql` después de `rules-configuration.sql`. El módulo añade resultados privados por competición y temporada y una RPC de lectura para miembros. El plan de seis competiciones se genera con `node scripts/prepare-competition-seed.mjs --universe=<UUID>`; no se ejecuta automáticamente. Consultar [el flujo de importación y verificación](../docs/broadcast.md). No requiere nuevas claves públicas ni secrets.


### Pool actualizable por ID de SoFIFA

Aplicar `player-pool.sql` después de `csv-catalog.sql`. En Administración → Catálogo,
un administrador carga el CSV completo con ID de SoFIFA. Se valida y carga en lotes
de 500; solo se activa al completar todas las filas. Un ID de SoFIFA existente
actualiza su misma ficha interna: no modifica asignaciones, alineaciones ni precios
de adquisición. Los registros ausentes se inactivan; las fichas asignadas siguen
visibles en su equipo. Cada importación conserva una instantánea privada previa.

La primera carga vincula fichas sin ID únicamente por nombre y nacionalidad exactos
y únicos. Los homónimos no se fusionan automáticamente. Las fichas asignadas sin
coincidencia aparecen en «Conciliar un jugador de un equipo»: el administrador
selecciona y confirma la identidad. La ficha del catálogo elegida no puede tener
referencias; se conserva el ID interno de la ficha asignada y se registra la operación.
También se admite una columna opcional `ID Pool` para una vinculación explícita.

Campos requeridos: ID, Nombre y Apellido, Nacionalidad, Posiciones, Edad,
Valoración General, Potencial, Equipo y Valor. Valor admite euros, K y M;
se guarda como importe entero en euros. Todas las posiciones y los datos originales
se conservan en `source_record`. La tabla de consulta es `public.players`;
`catalog_active = true` identifica el pool vigente y `sofifa_id` su identidad externa.


### Rostros de jugadores

Aplicar `player-images.sql` después de `player-pool.sql` y desplegar
`supabase/functions/player-portraits/index.ts`, con verificación JWT activada y
`src/domain/player-image.ts` incluido como dependencia relativa.

El CSV admite la columna opcional `Imagen_URL`, con una URL directa de
`cdn.sofifa.net/players/.../.../27_120.png`. El ID de la ruta debe coincidir
con el ID de SoFIFA del registro. También se reconoce `data-src` antes de `src`
si se proporciona HTML de la primera celda. Los archivos anteriores sin foto
siguen siendo compatibles y no borran rostros almacenados.

La importación añade tareas privadas por jugador. El descargador autenticado
comprueba el permiso de administrador y procesa lotes acotados, intenta 240 px
y vuelve a 120/original cuando el origen responde 404. Un 403 o 429 detiene el
lote y conserva pendientes los trabajos restantes. No se eluden bloqueos.
Solo se aceptan PNG con límites de tamaño y dimensiones, sin redirecciones.

Las imágenes se guardan en el bucket público `player-faces`, creado por el
servicio al guardar la primera foto válida. Las escrituras usan exclusivamente
la credencial del servidor. La columna `public.players."Imagen_URL"` contiene
la URL pública en Storage; `photo` refleja este valor para mantener el contrato
del frontend. Cada archivo usa ID de SoFIFA y hash del contenido para evitar
avatares cacheados tras una actualización. La cola usa leases y no sobrescribe
con respuestas de una importación anterior.

Administración → Catálogo muestra guardadas, pendientes, en proceso y errores;
permite comprobar una foto antes de importar y reintentar descargas. Una foto
fallida conserva la anterior o muestra iniciales. El rostro mantiene su borde
circular y los overlays existentes de valoración y capitán.

Las importaciones completas guardan la cabecera del respaldo en `app.pool_import_snapshots`. Si `format = rows`, las fichas anteriores completas se conservan por separado en `app.pool_import_player_snapshots` (`job`, `player_id`, `record`); `players` en la cabecera queda vacío. Los respaldos anteriores con `format = json` mantienen sus jugadores en la cabecera. Las plantillas y sus asignaciones se conservan en `squads` y `squad_players` de la cabecera en ambos formatos. Estas tablas son privadas, sin acceso desde el cliente.

### Código táctico por equipo

Instalar `squad-tactics.sql` después de `schema.sql` y `rpc.sql`. Guarda el código de importación de FC 27 y las instrucciones en la plantilla del presidente; es independiente de `squads.formation`, del once y de las reglas generales. Las RPC comprueban propiedad y universo activo. El formulario tiene su propio botón Guardar, también disponible con un once incompleto y sin permisos de administrador. Los códigos antiguos de reglas no se copian porque representaban esquemas, no códigos de importación.

### Situación de mercado de la plantilla

Para instalaciones existentes, aplicar `market-availability.sql`; la definición canónica también está en `rpc.sql`. `set_availability` requiere el ID de `squad_players`, no el ID de `players`. Solo permite modificar una ficha propia con sesión válida, membresía vigente y universo activo coincidente. Mi Club, Plantilla y Estado de jugadores utilizan el mismo contrato; el cliente rechaza parámetros incompletos antes de enviar la consulta.

### Bajas previstas y cambios de mercado

Aplicar `market-draft-availability.sql` después de `draft-outgoing.sql` y `market-availability.sql`. La RPC `change_squad_availability` devuelve una solicitud de confirmación si el jugador es una baja seleccionada y se pretende quitar su situación de transferible. Con confirmación explícita retira esa baja, aumenta la revisión de la prelista y guarda la disponibilidad en una única transacción. Respeta el bloqueo de draft iniciado y de prelista enviada a revisión; conserva las otras selecciones, las revisiones de sus altas y las ofertas. El acceso sigue limitado al propietario y universo activo. Para verificar cancelación, confirmación y recarga en el navegador sin tocar producción: `node scripts/preview-market-draft.mjs`.

## Venta anunciada

`market-sold.sql` añade el estado informativo «Vendido» y su equipo de destino.
Se aplica después de `market-draft-availability.sql` y `draft-bids.sql`, antes del frontend.
El propietario elige una negociación activa del mismo universo, también cuando su jugador forma parte de un intercambio. No acepta ofertas, ejecuta traspasos ni modifica presupuestos. Si está seleccionado como baja, solicita confirmación para retirarlo de la prelista; los bloqueos de revisión y draft iniciado se conservan.

Cancelar o finalizar la negociación elimina la etiqueta; cambiar normalmente la disponibilidad borra el destino, y un cambio de propietario deja al nuevo dueño el jugador neutro. Los lectores JSON conservan compatibilidad con clientes antiguos: `availability` se entrega como `intransferible`, acompañado de `saleStatus: vendido` y los campos `soldToClubId` y `soldToClubName`; el cliente actual los normaliza al estado Vendido.

Verificación aislada: `node scripts/verify-sold-players.mjs`. Prueba visual sin datos reales: `node scripts/preview-market-draft.mjs`.

## Modalidades y aprobación de traspasos

Aplicar `transfer-modes.sql` después de `market-sold.sql` antes de publicar el frontend. Las operaciones se guardan como efectivo (`cash`) o intercambio (`trade`), y su motivo se deduce sin duplicar la fuente: libre sin vendedor, compra a otro equipo, intercambio 1 a 1 con 0 €, o intercambio 1 a 1 con importe adicional positivo. Las prelistas conservan `transferMode` y `offeredPlayerId`; la revisión administrativa de una prelista no sustituye la aprobación del propietario.

`create_transfer` cobra el valor exacto actual del libre y registra las otras solicitudes pendientes. `respond_offer` exige al propietario del universo activo para aprobar y reserva el acuerdo. Solo Administración ejecuta los reservados; mueve ambos lados del intercambio y el dinero una vez y limpia las alineaciones afectadas. Las ofertas alternativas se conservan hasta que se ejecuta un acuerdo; no existe adjudicación automática al mayor importe.

El propietario puede cancelar una venta aprobada mediante `cancel_sale`, seleccionando una propuesta activa de otro manager por el mismo jugador y explicando por qué la considera mejor. Se verifica presupuesto y propiedad de la alternativa. Esto solo cancela la venta anterior: la nueva requiere aprobación separada. El comprador puede retirar una propuesta pendiente, pero no una compra ya aprobada. Una operación ejecutada no admite esta cancelación. No se reactivan ofertas invalidadas antes de esta mejora.

Pruebas aisladas: `node scripts/verify-transfer-modes.mjs`; formulario con datos ficticios: `node scripts/preview-transfer-modes.mjs`. Ninguna de estas pruebas modifica producción.

## Cuentas de presidentes gestionadas por el principal

Aplicar `president-accounts.sql` y desplegar la Edge Function `president-accounts` antes del frontend. La función necesita `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, disponibles únicamente en su entorno de servidor. Nunca añadir esta última a variables `VITE_`. La dependencia de supabase-js está fijada en el import del servidor.

Al abrir el formulario, una comprobación sin escrituras valida la sesión y los permisos antes de habilitar los campos. La función verifica cada bearer token con `auth.getUser(token)` y consulta el rol principal y el universo activo en PostgreSQL. Su despliegue mantiene `verify_jwt: true` y añade una segunda verificación de sesión dentro del handler. Si se rotan las claves de Auth, verificar también la compatibilidad del control JWT gestionado antes de publicar cambios. Las RPCs de autorización y finalización solo son ejecutables por `service_role`.

En Administración → Presidentes, el principal puede crear una cuenta con correo y contraseña, confirmada sin correo OTP. Se añade la membresía y una presidencia sin club ni presupuesto; al elegir equipo se aplica el presupuesto normal de ese club. Un correo existente no se reutiliza ni se sobrescribe al crear. En caso de fallo al registrar la presidencia se intenta retirar exclusivamente la cuenta recién creada.

«Editar acceso» permite cambiar correo y/o contraseña de los presidentes del universo; contraseña vacía conserva la actual. La contraseña nunca se devuelve, muestra ni escribe en las tablas del juego o la auditoría. El correo se sincroniza desde Auth mediante trigger. Un cambio de credenciales afecta a la cuenta global y conserva equipos y presupuestos. Las cuentas con cualquier rol administrativo están protegidas de esta opción, incluida la propia cuenta del principal.

Verificación aislada: `node scripts/verify-president-accounts.mjs` combina PostgreSQL real en PGlite con un proveedor Auth ficticio; `node scripts/preview-president-accounts.mjs` prueba el formulario sin usuarios reales. Para probar un cambio de credenciales de una cuenta real desde el navegador, la persona debe introducir y guardar las credenciales por sí misma.
