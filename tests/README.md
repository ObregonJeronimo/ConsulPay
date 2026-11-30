# Suite de verificación

Renderiza los componentes reales contra jsdom, con Firestore stubeado en
memoria. No toca la base ni necesita credenciales.

## Correr

```bash
cd tests
npm install --no-save esbuild react react-dom jsdom react-router-dom
node build.mjs && node suite.bundle.mjs
```

`tests/` no tiene `package.json` propio, asi que npm resuelve hacia arriba
y sin `--no-save` el install termina escribiendo el `package-lock.json` de
la raiz. Las rutas son relativas a `tests/`: hay que correrlo desde ahi.

Sale con código 1 si algo falla, así que sirve para un pre-push hook.

## Qué cubre

1. `mpHabilitado` — la regla de "todos los admins vincularon"
2. `nombrePaciente` centralizado
3. Libro de caja — caja MP, selector de mes único, agrupación, cierre, celdas mobile
4. Mis sesiones — orden alfabético con acentos, acciones por fila
5. Marcar como pagado — selección multi-mes y desglose
6. Aprobación del admin — precarga de lo declarado por el profesional
7. Mis pagos — sección de MP condicionada
8. Pagos del admin — Resumen primero, período por vista, pestaña de MP condicionada
9. Directorio de admins — alta, baja y siembra al crear el consultorio
10. Planilla de pacientes — xlsx válido, escapes XML, filtro por método de pago, un archivo por método
11. Método renombrado — nombre vivo por id, porcentaje histórico intacto
12. Navegación de meses — futuros habilitados en los modales de cobro
13. Selector de mes — estilos compartidos, visibles en las cinco pantallas
14. Modal de gasto — usa los componentes de formulario del sistema
15. Notificaciones push — service worker, manifest, cron y anti-repetición
16. Ciclos de recordatorios — primera aparición, día del mes, desbordamiento
17. Dashboard — métricas del consultorio y totales por mes de la tabla anual
18. Asignar profesionales — dos listas, orden alfabético, vacíos y accesibilidad
19. Pacientes por profesional — buscador, paginación y regla de no dejar huérfanos
20. Padding de modales — el contenido nunca toca el borde
21. Orden por método de pago — inmediatos antes que diferidos, agrupados
22. Estado por paciente — matriz pacientes × meses de un profesional
23. Marcar mes como pagado — selección por paciente, atajos por método
24. Solicitudes — de qué total sale el monto que va al consultorio
25. Mis solicitudes del profesional — el reparto de lo que se liquida
26. Grupos de solicitudes — los totales alineados entre sí
27. Planilla anual — grilla de carga, validaciones y lo que se escribe
28. Copiar la tabla de sesiones — solo admin, formato y filtros, con estado o solo la lista
29. Fecha de pago — visible en la fila, en las dos vistas
30. Rechazar en lote — confirmación, motivo y lo que se escribe
31. Ingresos del libro — de qué profesional vino la plata y de cuándo es la sesión
32. Resumen de Pagos — serie anual, tramos vacíos, cajas, gráfico, igual al libro
33. Billeteras — saldo inicial al corte, cobros y gastos desde entonces, en Resumen y Movimientos
34. Lecturas de Firestore — Pagos escucha cada colección una sola vez, aunque se cambie de pestaña
35. Registrar ingreso — mismo formulario que el gasto, suma en el libro y en la billetera
36. Densidad de Movimientos — Normal por defecto, Compacta y Muy compacta legibles y recordadas
37. Buscador de la carga rápida — filtra sin perder lo seleccionado
38. Liquidar OS en bloque — todas las profesionales, grupos por obra social y cantidad, un monto por grupo, excluir profesionales de Todas

## Límite conocido

jsdom no calcula layout: se verifica la estructura del DOM, no cómo se ve.
Para lo visual hace falta un navegador.
