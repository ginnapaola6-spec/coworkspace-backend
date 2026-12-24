import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { rateLimit } from 'express-rate-limit'
import { pool } from './db.js'

export const rutasUsuarios = Router()

// Máximo 10 intentos cada 15 minutos (frena ataques de fuerza bruta)
const limite = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { mensaje: 'Demasiados intentos. Espera 15 minutos.' },
})

const falla = (res, status, mensaje) => res.status(status).json({ mensaje })
const texto = (v) => (typeof v === 'string' ? v.trim() : '')
const correoValido = (c) => c.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)
const claveValida = (c) =>
  typeof c === 'string' && c.length >= 8 && c.length <= 72 && /[A-Za-z]/.test(c) && /\d/.test(c)
const REGLA_CLAVE = 'La contraseña debe tener mínimo 8 caracteres, con letras y números'

function crearSesion(u) {
  const usuario = { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol }
  const token = jwt.sign({ id: u.id, rol: u.rol }, process.env.JWT_SECRET, { expiresIn: '2h' })
  return { token, usuario }
}

rutasUsuarios.post('/registro', limite, async (req, res) => {
  const nombre = texto(req.body?.nombre).replace(/[<>]/g, '')
  const correo = texto(req.body?.correo).toLowerCase()
  const contrasena = req.body?.contrasena

  if (nombre.length < 3 || nombre.length > 100) return falla(res, 400, 'Nombre no válido')
  if (!correoValido(correo)) return falla(res, 400, 'Correo no válido')
  if (!claveValida(contrasena)) return falla(res, 400, REGLA_CLAVE)

  const hash = await bcrypt.hash(contrasena, 12)
  try {
    // El rol nunca se toma de la petición: todo registro nuevo es USUARIO
    const [r] = await pool.execute(
      'INSERT INTO usuarios (nombre, correo, contrasena_hash) VALUES (?, ?, ?)',
      [nombre, correo, hash]
    )
    res.status(201).json(crearSesion({ id: r.insertId, nombre, correo, rol: 'USUARIO' }))
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return falla(res, 409, 'Este correo ya está registrado')
    throw error
  }
})

rutasUsuarios.post('/login', limite, async (req, res) => {
  const correo = texto(req.body?.correo).toLowerCase()
  const contrasena = String(req.body?.contrasena ?? '')
  const [[u]] = await pool.execute('SELECT * FROM usuarios WHERE correo = ?', [correo])

  if (!u || !(await bcrypt.compare(contrasena, u.contrasena_hash))) {
    return falla(res, 401, 'Correo o contraseña incorrectos')
  }
  res.json(crearSesion(u))
})

// Recuperación: el enlace dura 15 minutos y deja de servir al cambiar la clave
rutasUsuarios.post('/recuperar', limite, async (req, res) => {
  const correo = texto(req.body?.correo).toLowerCase()
  const [[u]] = await pool.execute('SELECT * FROM usuarios WHERE correo = ?', [correo])
  if (u) {
    const codigo = jwt.sign({ id: u.id }, process.env.JWT_SECRET + u.contrasena_hash, {
      expiresIn: '15m',
    })
    // Solo para desarrollo: en producción este código se envía por correo
    if (process.env.NODE_ENV !== 'production') console.log('Código de recuperación:', codigo)
  }
  res.json({ mensaje: 'Si el correo existe, se generaron las instrucciones' })
})

rutasUsuarios.post('/restablecer', limite, async (req, res) => {
  const codigo = texto(req.body?.codigo)
  const contrasena = req.body?.contrasena
  if (!claveValida(contrasena)) return falla(res, 400, REGLA_CLAVE)

  const id = jwt.decode(codigo)?.id
  const [[u]] = await pool.execute('SELECT * FROM usuarios WHERE id = ?', [id ?? 0])
  try {
    jwt.verify(codigo, process.env.JWT_SECRET + u.contrasena_hash)
  } catch {
    return falla(res, 400, 'Código inválido o vencido')
  }
  await pool.execute('UPDATE usuarios SET contrasena_hash = ? WHERE id = ?', [
    await bcrypt.hash(contrasena, 12),
    u.id,
  ])
  res.json({ mensaje: 'Contraseña actualizada' })
})

// Protege rutas: exige un token válido
export function autenticar(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '')
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
    next()
  } catch {
    falla(res, 401, 'Debes iniciar sesión')
  }
}

export const soloAdmin = (req, res, next) =>
  req.usuario.rol === 'ADMIN' ? next() : falla(res, 403, 'No tienes permiso')
