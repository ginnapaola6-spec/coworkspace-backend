# Pruebas de integración automatizadas

`api.test.js` tiene 11 pruebas hechas con Jest y Supertest sobre las rutas de salas, usuarios y reservas. La base de datos se simula, así que no hace falta MySQL ni se toca la aplicación publicada.

## Cómo ejecutarlas

En la raíz del repositorio:

```
npm ci
npm test
```

El aviso `ExperimentalWarning: VM Modules` es normal.

## Casos

| ID | Qué comprueba |
|---|---|
| PI-01 | Lista las salas y devuelve `activa` como booleano |
| PI-02 | Responde 404 si la sala no existe |
| PI-03 | No permite crear una sala sin sesión |
| PI-04 | No permite crear una sala a un usuario |
| PI-05 | Rechaza una capacidad no válida |
| PI-06 | Exige fecha y horario para consultar disponibilidad |
| PI-07 | Rechaza una contraseña débil |
| PI-08 | Ignora el rol ADMIN enviado al registrarse |
| PI-09 | Rechaza un horario ya ocupado |
| PI-10 | Rechaza una fecha pasada |
| PI-11 | No deja ver la reserva de otra persona |

## Último resultado

29/12/2026: 11 de 11 aprobadas, con Node.js 26.

## Cambio en el servidor

Para que las pruebas puedan usar la aplicación, `server.js` exporta `app` y no abre el puerto cuando `NODE_ENV` es `test`.
