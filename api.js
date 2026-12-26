const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api'

// en produccion exigimos que la comunicacion con el backend viaje por https
const API_URL =
  import.meta.env.PROD && RAW_API_URL.startsWith('http://') && !RAW_API_URL.includes('localhost')
    ? RAW_API_URL.replace('http://', 'https://')
    : RAW_API_URL

export const GALERIA_FOTOS_SALAS = [
  'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1517502884422-41eaead166d4?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1556761175-4b46a572b786?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1577412647305-991150c7d163?auto=format&fit=crop&w=900&q=80',
]

export const FOTO_RESPALDO = GALERIA_FOTOS_SALAS[0]

// limpia etiquetas < > para prevenir ataques XSS en textos
export function sanitizarTexto(texto) {
  if (typeof texto !== 'string') return ''
  return texto.replace(/[<>]/g, '').trim()
}

// solo acepta urls https seguras o imagenes rasterizadas validas (jpg, png, webp)
export function validarUrlImagen(url) {
  if (!url || typeof url !== 'string') return FOTO_RESPALDO
  const limpia = url.trim()
  if (
    limpia.startsWith('https://') ||
    limpia.startsWith('data:image/jpeg;') ||
    limpia.startsWith('data:image/png;') ||
    limpia.startsWith('data:image/webp;')
  ) {
    return limpia
  }
  return FOTO_RESPALDO
}

// genera un hash SHA-256 con salt para nunca guardar contraseñas en texto plano en el navegador
async function cifrarClaveLocal(clave) {
  const textoConSalt = `cowork_salt_v1:${clave}`
  const bytes = new TextEncoder().encode(textoConSalt)
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Descarta sesiones antiguas que se creaban sin el backend
if (!localStorage.getItem('cowork_token')) localStorage.removeItem('cowork_usuario')

function leerMapaFotos() {
  try {
    return JSON.parse(localStorage.getItem('cowork_fotos_salas') || '{}')
  } catch {
    return {}
  }
}

function guardarFotoDeSala(id, urlImagen) {
  const mapa = leerMapaFotos()
  mapa[id] = validarUrlImagen(urlImagen)
  localStorage.setItem('cowork_fotos_salas', JSON.stringify(mapa))
}

async function peticionApi(ruta, opciones = {}) {
  const controlador = new AbortController()
  const tiempoMaximo = setTimeout(() => controlador.abort(), 70000)
  const token = localStorage.getItem('cowork_token')
  const esCuenta = ruta.startsWith('/usuarios')

  try {
    const respuesta = await fetch(`${API_URL}${ruta}`, {
      ...opciones,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: controlador.signal,
    })
    const datos = await respuesta.json().catch(() => null)
    if (respuesta.status === 401 && token && !esCuenta) {
      cerrarSesionUsuario()
      window.location.assign('/login')
    }
    if (!respuesta.ok) throw new Error(datos?.mensaje || `Error ${respuesta.status}`)
    return datos
  } catch (error) {
    const mensaje =
      error.name === 'AbortError' || error instanceof TypeError
        ? 'No hay conexión con el servidor'
        : error.message
    // El login muestra sus propios errores; el resto se avisa aquí
    if (!esCuenta) window.alert(mensaje)
    throw new Error(mensaje, { cause: error })
  } finally {
    clearTimeout(tiempoMaximo)
  }
}

const enviar = (ruta, method, cuerpo) =>
  peticionApi(ruta, { method, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) })

// --- Salas ---

export async function obtenerSalas() {
  const fotos = leerMapaFotos()
  const salas = await peticionApi('/salas').catch(() => [])
  return salas.map((s, i) => ({
    ...s,
    imagen: fotos[s.id] || GALERIA_FOTOS_SALAS[i % GALERIA_FOTOS_SALAS.length],
  }))
}

export const obtenerSalasDisponibles = (consulta) =>
  peticionApi(`/salas/disponibles?${new URLSearchParams(consulta)}`)

const datosDeSala = (s) => ({
  nombre: sanitizarTexto(s.nombre),
  ubicacion: sanitizarTexto(s.ubicacion),
  capacidad: Number(s.capacidad),
  descripcion: sanitizarTexto(s.descripcion),
  activa: Boolean(s.activa),
})

async function guardarSala(ruta, method, sala) {
  const guardada = await enviar(ruta, method, datosDeSala(sala))
  const imagen = validarUrlImagen(sala.imagen)
  guardarFotoDeSala(guardada.id, imagen)
  return { ...guardada, imagen }
}

export const crearSala = (sala) => guardarSala('/salas', 'POST', sala)
export const actualizarSala = (id, sala) => guardarSala(`/salas/${id}`, 'PUT', sala)

export async function eliminarSala(id) {
  await enviar(`/salas/${id}`, 'DELETE')
  return true
}

// --- Reservas ---

export async function obtenerReservas() {
  if (!localStorage.getItem('cowork_token')) return []
  return peticionApi('/reservas').catch(() => [])
}

const datosDeReserva = (r) => ({
  sala_id: Number(r.sala_id),
  fecha: r.fecha,
  hora_inicio: r.hora_inicio,
  hora_fin: r.hora_fin,
  motivo: sanitizarTexto(r.motivo),
})

export const crearReserva = (r) => enviar('/reservas', 'POST', datosDeReserva(r))
export const actualizarReserva = (id, r) => enviar(`/reservas/${id}`, 'PUT', datosDeReserva(r))
export const cambiarEstadoReserva = (id, estado) => enviar(`/reservas/${id}`, 'PATCH', { estado })

// --- Usuarios ---

export async function autenticarUsuario(modo, formulario) {
  const ruta = modo === 'registro' ? '/usuarios/registro' : '/usuarios/login'
  const res = await enviar(ruta, 'POST', {
    ...(modo === 'registro' ? { nombre: sanitizarTexto(formulario.nombre) } : {}),
    correo: sanitizarTexto(formulario.correo).toLowerCase(),
    contrasena: formulario.contrasena,
  })
  localStorage.setItem('cowork_token', res.token)
  localStorage.setItem('cowork_usuario', JSON.stringify(res.usuario))
  return res
}

export function obtenerUsuarioActual() {
  try {
    const guardado = localStorage.getItem('cowork_usuario')
    return guardado ? JSON.parse(guardado) : null
  } catch {
    return null
  }
}

export function cerrarSesionUsuario() {
  localStorage.removeItem('cowork_token')
  localStorage.removeItem('cowork_usuario')
}