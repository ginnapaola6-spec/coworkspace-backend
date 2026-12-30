# Pruebas de API con Postman

La colección `coworkspace.postman_collection.json` prueba la API publicada en Render. Tiene 16 peticiones y 20 verificaciones automáticas, con casos exitosos y de error.

## Cómo ejecutarla

1. En Postman: **Import** y elegir `coworkspace.postman_collection.json`.
2. En la pestaña **Variables** de la colección, escribir `adminEmail` y `adminPassword`. La dirección de la API (`baseUrl`) ya viene puesta.
3. Clic derecho sobre la colección, **Run**, y ejecutar las 16 en orden.

No guardar la contraseña del administrador en el archivo que se sube al repositorio.

Para tener en cuenta:

- La primera petición puede tardar cerca de un minuto si el servidor está inactivo.
- La API limita los intentos de registro e inicio de sesión: si responde 429, esperar 15 minutos.
- La ejecución crea un usuario de prueba. La sala y la reserva de prueba se eliminan al final.

## Casos

| ID | Método | Caso | Respuesta esperada |
|---|---|---|---|
| API-01 | GET | Salud de la API y la base de datos | 200 |
| API-02 | GET | Listar salas | 200 |
| API-03 | GET | Sala inexistente | 404 |
| API-04 | GET | Disponibilidad sin fecha | 400 |
| API-05 | POST | Registro de usuario | 201, sin rol de administrador |
| API-06 | POST | Registro con contraseña débil | 400 |
| API-07 | POST | Inicio de sesión del administrador | 200 |
| API-08 | POST | Crear sala sin sesión | 401 |
| API-09 | POST | Crear sala como usuario | 403 |
| API-10 | POST | Crear sala como administrador | 201 |
| API-11 | PUT | Actualizar sala | 200 |
| API-12 | POST | Crear reserva | 201 |
| API-13 | POST | Reserva en horario ocupado | 409 |
| API-14 | PATCH | Cancelar reserva | 200 |
| API-15 | DELETE | Eliminar reserva | 200 |
| API-16 | DELETE | Eliminar sala | 200 |

## Último resultado

29/12/2026, sobre la API publicada: 20 verificaciones aprobadas, 0 falladas. Las capturas están en el informe del proyecto.
