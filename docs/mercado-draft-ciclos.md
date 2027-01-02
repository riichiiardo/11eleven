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

## Límites de verificación

PGlite usa un esquema local adaptado. Incluye relevo inmediato y diferido, vencimiento de turnos, pausa y recuperación. Chromium usa datos simulados. Quedan pendientes pruebas de concurrencia real, recepción en dos navegadores, permisos de las rutas anteriores, cuotas por posición en varios ciclos, bots, reemplazos de prelista y controles administrativos. El formulario de corrección aún requiere identificadores de fichas. Revisar los 34 casos antes de integrar.
