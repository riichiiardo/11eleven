# Mercado, Draft y actas

Rama para revisión. Mantener el PR sin fusionar. No ejecutar db push. El historial del repositorio difiere del esquema alojado.

## Antes de migrar

1. Ejecutar [inventario de solo lectura](./ciclos-preflight.sql). Guardar el resultado fuera de Git. Revisar los cuerpos y permisos de las RPC, los disparadores, los estados y las claves. Una huella distinta exige comparar el SQL instalado con la migración. Las huellas cubren solo las definiciones capturadas. Revisar también las funciones auxiliares y las sobrecargas listadas.
2. Conciliar por club acuerdos antiguos, fichas marcadas Vendido, saldos negativos y turnos en marcha. Contrastar recibos repetidos con el registro de abonos. Dos pagos similares pueden ser legítimos. Mantener el importe y el titular de cada operación como evidencia previa.
3. Crear una copia aislada con roles, restricciones y disparadores reales. Desactivar correo, reloj y conexiones externas de esa copia. Tomar un respaldo y ensayar su restauración. Detenerse si falta una firma, permiso o tabla.
4. En Node 24 ejecutar npm ci, npm run check y npm run test:e2e -- tests/e2e/cycle-board.spec.ts --workers=1. Instalar primero en la copia con psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20270102120000_market_draft_cycles.sql. La migración incluye BEGIN y COMMIT. No ejecutar el resto del directorio.
5. Comparar el inventario antes y después. Confirmar con dos sesiones reales de la copia que reservar no paga, Vendido paga una sola vez y cerrar cambia el club sin volver a cobrar. Ensayar las pujas simultáneas y el vencimiento del turno.

## Orden de publicación posterior

Primero SQL, luego frontend, durante una misma ventana de mantenimiento. Pausar las escrituras y tareas antes de capturar el respaldo. Los clientes anteriores llaman a rutas que el nuevo SQL retira. La interfaz nueva requiere las nuevas RPC. Forzar la actualización de clientes abiertos antes de admitir tráfico.

Al migrar, los resultados quedan ocultos. Solo Calendario puede publicarlos en Administración → Jornadas y actas. Revisar actas pendientes, verificar y publicar. El cierre de jornada solo mueve el calendario.

En Mercado revisar los acuerdos antiguos uno por uno antes de anunciar, cancelar o registrar el pago. Negociación permite reservar y vender. Al abrir se pagan reservas incluidas y se liquidan bajas elegibles. El importe entra en el saldo del vendedor al quedar Vendido. Cerrar mueve los jugadores. Una incidencia pendiente exige resolución antes del ciclo siguiente.

## Reversión

Antes del COMMIT basta ROLLBACK. Si ya confirmó, detener escrituras y recuperar la copia previa en un entorno aislado. Si hubo actividad posterior, guardar otro respaldo y conciliar por operación saldos, plantillas, recibos y pagos. No restaurar sobre datos posteriores sin reconciliarlos. Verificar el informe y volver al conjunto anterior de base de datos y aplicación. El cliente antiguo puede exponer los resultados. Mantener mantenimiento si aún deben permanecer ocultos.

## Relevo y cierre

Cuando hay una venta pagada pendiente, el sucesor recibe el saldo del club con el pago incluido una sola vez. Si queda vacante, el club conserva su saldo y plantilla hasta la reasignación. Antes de migrar, comprobar que public.squads.president_id y public.squad_players.president_id admiten NULL. Tras migrar, revisar en un entorno aislado los saldos de app.vacant_paid_clubs y la asignación al sucesor.

El último turno ordinario deja el reloj detenido. El administrador debe revisar las recuperaciones y cerrar el ciclo explícitamente.

## Validación de los 34 escenarios del PR #115

Ejecutar `npm run check` desde la raíz. La suite `scripts/verify-market-cycles.mjs` usa PGlite y datos sintéticos de `scripts/market-cycle-fixture.mjs`. Ejecutar también `npm run test:e2e -- tests/e2e/cycle-board.spec.ts --workers=1`. Cada caso de negocio se revierte al terminar.

| Caso | Qué se comprueba en local |
| --- | --- |
| 1 | Reserva, pago de 4.000, propiedad hasta el cierre y saldos de 6.000 y 14.000. |
| 2 | Rechazar y cancelar restauran el disponible y conservan las plantillas. |
| 3 | Permutas con y sin efectivo. Ambos jugadores cambian de club al cerrar. |
| 4 | Repetición de reserva, pago, apertura y cierre sin duplicar movimientos. |
| 5 | Fallo provocado en el abono al vendedor. Se revierte el débito y se conserva la reserva. |
| 6 | Compra e intercambio administrativos en las 13 fases del torneo y cuatro estados del Draft. |
| 7 | Reversión del pago y del traspaso, bloqueo por reventa y devolución de un fichaje libre una sola vez. |
| 8 | El turno descuenta los compromisos antes de autorizar el fichaje. |
| 9 | La séptima solicitud sigue disponible tras seis rechazos. |
| 10 | Reapertura y negociación siguiente sin repetir el pago ni la baja. Se conserva la oferta anterior. |
| 11 | La venta retira al jugador de las bajas antes de liquidar el 75 %. |
| 12 | Cambios de jornada, fase y bandera antigua del mercado. |
| 13 | Resultado oculto al presidente, visible para Administración y recuperable al publicar. Comprobación del JSON y de la política de lectura. |
| 14 | Operaciones bloqueadas para usuarios ajenos, anónimos y usuarios de otro universo. |
| 15 | Comprobación de los saldos individuales y su suma antes y después de la compra. |
| 16 | Tres compradores. Solo paga el ganador y los otros dos recuperan el disponible. |
| 17 | Rechazo de importes inferiores o iguales y mejora de la propia puja. |
| 18 | Dos sesiones PostgreSQL, una puja frente a venta, apertura y cierre. Ver ensayo adicional. |
| 19 | Un comprador sin saldo deja su reserva con incidencia. La otra venta se cobra. |
| 20 | Permisos por acción, rol y etapa. Cambios de reloj y orden en pausa. |
| 21 | Vista agregada, contenido de mensajes y ámbito de los avisos. |
| 22 | Acuerdos anteriores pendientes de decisión administrativa. |
| 23 | Cambio y retirada de la reserva sin pago. |
| 24 | Liquidación automática de bajas y exclusión desde la apertura. |
| 25 | Once del vendedor, rechazo del comprador, bloqueo de movimientos, saldo y cupos por tamaño y posición. |
| 26 | El reloj, la pausa y la última ronda conservan la propiedad. |
| 27 | Fallo de entrega aislado, otra venta completada, reapertura y nuevo cierre sin repetir el cobro. |
| 28 | Sustitución inmediata y diferida del presidente. Se conserva el importe abonado y el destino. |
| 29 | Venta por decisión del vendedor o apertura. La reserva posterior expira al cerrar. |
| 30 | Negociación durante turnos y pausa. Las ofertas siguen vigentes al abrir y vencen al cerrar. |
| 31 | Rechazo de fichajes libres desde Mercado por un presidente y de selecciones fuera de turno. |
| 32 | Prioridad, fichas no disponibles, lista agotada, orden fijo y sustitución fuera del turno. |
| 33 | Venta bloqueada para comprador, tercero, propietario anterior y oferta sin reserva. |
| 34 | Avisos por destinatario, reserva visible hasta la venta o liberación y actualización de dos clientes simulados. |

### Ensayo adicional del caso 18

Usar una instalación local de PostgreSQL con initdb y postgres. Instalar el cliente de prueba con `npm install --prefix /tmp/ciclos-pg --no-save pg@8`. Ejecutar `node scripts/verify-market-races.mjs /ruta/a/postgresql/bin /tmp/ciclos-pg`. El programa crea un clúster temporal por carrera, usa un socket Unix privado sin puertos TCP y comprueba el bloqueo con pg_blocking_pids. Después verifica la operación ganadora, el rechazo de la puja y los saldos. Elimina únicamente su directorio temporal.

### Alcance

Los 34 casos se ensayan en local. La prueba de dos clientes usa respuestas simuladas y dispara el evento de actualización del navegador. La entrega real por Supabase Realtime y la compatibilidad con las políticas, disparadores y permisos de la instalación completa requieren una copia aislada antes de aplicar la migración. La matriz de permisos comprueba el servidor y una selección de flujos visuales. El formulario administrativo de corrección todavía usa identificadores de jugador.
