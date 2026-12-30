import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { pool } from './db.js'
import { rutasUsuarios } from './auth.js'
import { rutasSalas } from './salas.js'
import { rutasReservas } from './reservas.js'

const app = express()
app.set('trust proxy', 1) // IP real del visitante detrás del proxy de la nube
app.use(cors({ origin: process.env.FRONTEND_URL }))
app.use(express.json({ limit: '100kb' }))

// Ruta de prueba: confirma que el servidor y la base de datos responden
app.get('/api/salud', async (req, res) => {
  await pool.query('SELECT 1')
  res.json({ mensaje: 'API y base de datos funcionando' })
})

app.use('/api/usuarios', rutasUsuarios)
app.use('/api/salas', rutasSalas)
app.use('/api/reservas', rutasReservas)

app.use((req, res) => res.status(404).json({ mensaje: 'Ruta no encontrada' }))

// Manejo centralizado de errores
app.use((error, req, res, next) => {
  if (!error.status) console.error(error)
  const status = error.status || 500
  res.status(status).json({
    mensaje: status === 500 ? 'Error interno del servidor' : error.message,
  })
})

const puerto = process.env.PORT || 3000
// En las pruebas (NODE_ENV=test) la app se importa sin abrir el puerto
if (process.env.NODE_ENV !== 'test') {
  app.listen(puerto, () => console.log(`API en http://localhost:${puerto}`))
}

export { app }
