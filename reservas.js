import { Router } from 'express'
import { pool } from './db.js'
import { autenticar } from './auth.js'

export const rutasReservas = Router()
rutasReservas.use(autenticar) // todas las rutas exigen sesión

const fallo = (status, mensaje) => Object.assign(new Error(mensaje), { status })

const CONSULTA = `
  SELECT r.id, r.usuario_id, r.sala_id, r.fecha,
    TIME_FORMAT(r.hora_inicio, '%H:%i') AS hora_inicio,
    TIME_FORMAT(r.hora_fin, '%H:%i') AS hora_fin,
    r.estado, r.motivo, u.nombre AS usuario_nombre, u.correo AS usuario_correo
  FROM reservas r JOIN usuarios u ON u.id = r.usuario_id`

// Devuelve la reserva solo si es propia o quien consulta es ADMIN
async function buscar(id, usuario) {
  const [[r]] = await pool.execute(`${CONSULTA} WHERE r.id = ?`, [id])
  if (!r) throw fallo(404, 'Reserva no encontrada')
  if (usuario.rol !== 'ADMIN' && r.usuario_id !== usuario.id) {
    throw fallo(403, 'No tienes permiso sobre esta reserva')
  }
  return r
}

function validar(body = {}) {
  const sala_id = Number(body.sala_id)
  const fecha = String(body.fecha ?? '')
  const hora_inicio = String(body.hora_inicio ?? '').slice(0, 5)
  const hora_fin = String(body.hora_fin ?? '').slice(0, 5)
  const motivo = String(body.motivo ?? '').replace(/[<>]/g, '').trim()

  const hora = /^([01]\d|2[0-3]):[0-5]\d$/
  const dia = new Date(`${fecha}T00:00:00Z`)
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  if (!Number.isInteger(sala_id) || sala_id < 1) throw fallo(400, 'Sala no válida')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(dia) || !dia.toISOString().startsWith(fecha)) {
    throw fallo(400, 'Fecha no válida (AAAA-MM-DD)')
  }
  if (fecha < hoy) throw fallo(400, 'No se puede reservar en una fecha pasada')
  if (!hora.test(hora_inicio) || !hora.test(hora_fin) || hora_fin <= hora_inicio) {
    throw fallo(400, 'La hora final debe ser mayor que la inicial (HH:MM)')
  }
  if (motivo.length < 5 || motivo.length > 200) {
    throw fallo(400, 'El motivo debe tener entre 5 y 200 caracteres')
  }
  return { sala_id, fecha, hora_inicio, hora_fin, motivo }
}

// Transacción que bloquea la sala: dos personas no pueden tomar el mismo horario a la vez
async function sinCruces(datos, idPropio, guardar) {
  const conexion = await pool.getConnection()
  try {
    await conexion.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
    await conexion.beginTransaction()
    const [[sala]] = await conexion.execute(
      'SELECT activa FROM salas WHERE id = ? FOR UPDATE', [datos.sala_id])
    if (!sala) throw fallo(404, 'Sala no encontrada')
    if (!sala.activa) throw fallo(409, 'La sala no está activa')

    const [cruces] = await conexion.execute(
      `SELECT id FROM reservas WHERE sala_id = ? AND fecha = ? AND estado = 'ACTIVA'
       AND id <> ? AND hora_inicio < ? AND hora_fin > ?`,
      [datos.sala_id, datos.fecha, idPropio, datos.hora_fin, datos.hora_inicio])
    if (cruces.length) throw fallo(409, 'Ya hay una reserva en ese horario')

    const resultado = await guardar(conexion)
    await conexion.commit()
    return resultado
  } catch (error) {
    await conexion.rollback()
    throw error
  } finally {
    conexion.release()
  }
}

// LEER: el ADMIN ve todas, el usuario solo las suyas
rutasReservas.get('/', async (req, res) => {
  const esAdmin = req.usuario.rol === 'ADMIN'
  const [filas] = await pool.execute(
    `${CONSULTA} ${esAdmin ? '' : 'WHERE r.usuario_id = ?'} ORDER BY r.fecha, r.hora_inicio`,
    esAdmin ? [] : [req.usuario.id])
  res.json(filas)
})

rutasReservas.get('/:id', async (req, res) => {
  res.json(await buscar(req.params.id, req.usuario))
})

// CREAR: el dueño sale del token, nunca de la petición
rutasReservas.post('/', async (req, res) => {
  const d = validar(req.body)
  const id = await sinCruces(d, 0, async (c) => {
    const [r] = await c.execute(
      `INSERT INTO reservas (usuario_id, sala_id, fecha, hora_inicio, hora_fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.usuario.id, d.sala_id, d.fecha, d.hora_inicio, d.hora_fin, d.motivo])
    return r.insertId
  })
  res.status(201).json(await buscar(id, req.usuario))
})

// ACTUALIZAR
rutasReservas.put('/:id', async (req, res) => {
  const actual = await buscar(req.params.id, req.usuario)
  const d = validar(req.body)
  await sinCruces(d, actual.id, (c) => c.execute(
    'UPDATE reservas SET sala_id=?, fecha=?, hora_inicio=?, hora_fin=?, motivo=? WHERE id=?',
    [d.sala_id, d.fecha, d.hora_inicio, d.hora_fin, d.motivo, actual.id]))
  res.json(await buscar(actual.id, req.usuario))
})

// CANCELAR o reactivar
rutasReservas.patch('/:id', async (req, res) => {
  const actual = await buscar(req.params.id, req.usuario)
  const estado = req.body?.estado
  const cambiar = (c) => c.execute('UPDATE reservas SET estado=? WHERE id=?', [estado, actual.id])

  if (estado === 'CANCELADA') await cambiar(pool)
  else if (estado === 'ACTIVA') await sinCruces(validar(actual), actual.id, cambiar)
  else throw fallo(400, 'Estado no válido')
  res.json(await buscar(actual.id, req.usuario))
})

// ELIMINAR
rutasReservas.delete('/:id', async (req, res) => {
  const actual = await buscar(req.params.id, req.usuario)
  await pool.execute('DELETE FROM reservas WHERE id = ?', [actual.id])
  res.json({ mensaje: 'Reserva eliminada' })
})
