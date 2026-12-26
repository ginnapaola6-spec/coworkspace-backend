import { Router } from 'express'
import { pool } from './db.js'
import { autenticar, soloAdmin } from './auth.js'

export const rutasSalas = Router()

const falla = (res, status, mensaje) => res.status(status).json({ mensaje })
const formato = (s) => ({ ...s, activa: Boolean(s.activa) })

async function buscar(id) {
  const [[sala]] = await pool.execute('SELECT * FROM salas WHERE id = ?', [id])
  return sala && formato(sala)
}

// Revisa los datos y los devuelve en el orden de las columnas
function validar(body = {}) {
  const limpiar = (v) => (typeof v === 'string' ? v.replace(/[<>]/g, '').trim() : '')
  const nombre = limpiar(body.nombre)
  const ubicacion = limpiar(body.ubicacion)
  const descripcion = limpiar(body.descripcion)
  const capacidad = Number(body.capacidad)
  const activa = body.activa ?? true

  if (!nombre || nombre.length > 100) return null
  if (!ubicacion || ubicacion.length > 100) return null
  if (descripcion.length > 1000) return null
  if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 1000) return null
  if (typeof activa !== 'boolean') return null
  return [nombre, ubicacion, capacidad, descripcion, activa]
}

const DATOS_MALOS = 'Revisa nombre, ubicación, capacidad (entero mayor que 0) y activa'

// LEER (público)
rutasSalas.get('/', async (req, res) => {
  const [filas] = await pool.query('SELECT * FROM salas ORDER BY id')
  res.json(filas.map(formato))
})

// DISPONIBILIDAD: salas activas, libres en la fecha y horario pedidos
rutasSalas.get('/disponibles', async (req, res) => {
  const { fecha = '', hora_inicio = '', hora_fin = '' } = req.query
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/
  const dia = new Date(`${fecha}T00:00:00Z`)
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && !isNaN(dia) && dia.toISOString().startsWith(fecha)
  if (!fechaValida || !hora.test(hora_inicio) || !hora.test(hora_fin) || hora_fin <= hora_inicio) {
    return falla(res, 400, 'Indica una fecha y un horario válidos')
  }
  const [filas] = await pool.execute(
    `SELECT * FROM salas s WHERE s.activa = TRUE AND NOT EXISTS (
       SELECT 1 FROM reservas r WHERE r.sala_id = s.id AND r.fecha = ? AND r.estado = 'ACTIVA'
       AND r.hora_inicio < ? AND r.hora_fin > ?) ORDER BY s.id`,
    [fecha, hora_fin, hora_inicio])
  res.json(filas.map(formato))
})

rutasSalas.get('/:id', async (req, res) => {
  const sala = await buscar(req.params.id)
  sala ? res.json(sala) : falla(res, 404, 'Sala no encontrada')
})

// CREAR (solo ADMIN)
rutasSalas.post('/', autenticar, soloAdmin, async (req, res) => {
  const datos = validar(req.body)
  if (!datos) return falla(res, 400, DATOS_MALOS)
  const [r] = await pool.execute(
    'INSERT INTO salas (nombre, ubicacion, capacidad, descripcion, activa) VALUES (?, ?, ?, ?, ?)',
    datos
  )
  res.status(201).json(await buscar(r.insertId))
})

// ACTUALIZAR (solo ADMIN)
rutasSalas.put('/:id', autenticar, soloAdmin, async (req, res) => {
  if (!(await buscar(req.params.id))) return falla(res, 404, 'Sala no encontrada')
  const datos = validar(req.body)
  if (!datos) return falla(res, 400, DATOS_MALOS)
  await pool.execute(
    'UPDATE salas SET nombre=?, ubicacion=?, capacidad=?, descripcion=?, activa=? WHERE id=?',
    [...datos, req.params.id]
  )
  res.json(await buscar(req.params.id))
})

// ELIMINAR (solo ADMIN)
rutasSalas.delete('/:id', autenticar, soloAdmin, async (req, res) => {
  try {
    const [r] = await pool.execute('DELETE FROM salas WHERE id = ?', [req.params.id])
    if (!r.affectedRows) return falla(res, 404, 'Sala no encontrada')
    res.json({ mensaje: 'Sala eliminada' })
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return falla(res, 409, 'La sala tiene reservas: desactívala en lugar de borrarla')
    }
    throw error
  }
})
