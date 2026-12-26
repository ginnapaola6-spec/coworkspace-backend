import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Plus,
  MapPin,
  Users,
  Eye,
  Pencil,
  Trash2,
  Upload,
  Lock,
  X,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react'
import {
  obtenerSalas,
  obtenerSalasDisponibles,
  crearSala,
  actualizarSala,
  eliminarSala,
  GALERIA_FOTOS_SALAS,
  FOTO_RESPALDO,
} from '../services/api'

function Salas({ usuario }) {
  const esAdmin = usuario?.rol === 'ADMIN'

  const [salas, setSalas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('TODAS')
  const [capacidadMin, setCapacidadMin] = useState('')
  const [consulta, setConsulta] = useState({ fecha: '', hora_inicio: '', hora_fin: '' })
  const [idsLibres, setIdsLibres] = useState(null)
  const [aviso, setAviso] = useState(null)

  function cambiarConsulta(campo, valor) {
    setConsulta((previa) => ({ ...previa, [campo]: valor }))
    setIdsLibres(null)
  }

  // Explica por qué una sala no sirve para lo que se busca
  function motivoNoDisponible(sala, libres) {
    if (!sala.activa) return 'En mantenimiento'
    if (sala.capacidad < Number(capacidadMin || 0)) {
      return `Sin cupo suficiente (máximo ${sala.capacidad} personas)`
    }
    if (libres && !libres.includes(sala.id)) return 'Ocupada en ese horario'
    return null
  }

  async function consultarDisponibilidad() {
    const { fecha, hora_inicio, hora_fin } = consulta
    let libres = null
    // Sin fecha ni horas solo se revisan mantenimiento y capacidad
    if (fecha || hora_inicio || hora_fin) {
      try {
        libres = (await obtenerSalasDisponibles(consulta)).map((sala) => sala.id)
      } catch {
        setIdsLibres(null) // el servicio ya muestra el motivo
        return
      }
    }
    setIdsLibres(libres)

    const texto = busqueda.trim().toLowerCase()
    const buscadas = salas.filter((sala) =>
      `${sala.nombre} ${sala.ubicacion} ${sala.descripcion || ''}`.toLowerCase().includes(texto)
    )
    const noSirven = buscadas
      .map((sala) => ({ nombre: sala.nombre, motivo: motivoNoDisponible(sala, libres) }))
      .filter((sala) => sala.motivo)
    const ninguna = noSirven.length === buscadas.length

    if (buscadas.length === 0) {
      setAviso({ titulo: 'No encontramos esa sala', salas: [] })
    } else if (ninguna || (texto && noSirven.length > 0)) {
      setAviso({ titulo: ninguna ? 'Sin disponibilidad' : 'Algunas salas no están disponibles', salas: noSirven })
    }
  }

  const [salaDetalle, setSalaDetalle] = useState(null)
  const [mostrarFormulario, setMostrarFormulario] = useState(false)
  const [idEditando, setIdEditando] = useState(null)

  const [formulario, setFormulario] = useState({
    nombre: '',
    ubicacion: '',
    capacidad: '',
    descripcion: '',
    activa: true,
    imagen: GALERIA_FOTOS_SALAS[0],
  })
  const [errorValidacion, setErrorValidacion] = useState('')
  const [mensajeExito, setMensajeExito] = useState('')

  useEffect(() => {
    async function cargar() {
      const datos = await obtenerSalas()
      setSalas(datos)
      setCargando(false)
    }
    cargar()
  }, [])

  function abrirModalCrear() {
    if (!esAdmin) return
    setIdEditando(null)
    setErrorValidacion('')
    setFormulario({
      nombre: '',
      ubicacion: '',
      capacidad: '',
      descripcion: '',
      activa: true,
      imagen: GALERIA_FOTOS_SALAS[0],
    })
    setMostrarFormulario(true)
  }

  function abrirModalEditar(sala) {
    if (!esAdmin) return
    setIdEditando(sala.id)
    setErrorValidacion('')
    setFormulario({
      nombre: sala.nombre,
      ubicacion: sala.ubicacion,
      capacidad: String(sala.capacidad),
      descripcion: sala.descripcion || '',
      activa: Boolean(sala.activa),
      imagen: sala.imagen || FOTO_RESPALDO,
    })
    setMostrarFormulario(true)
  }

  async function manejarEliminar(sala) {
    if (!esAdmin) return
    const confirmar = window.confirm(`¿Seguro que deseas eliminar "${sala.nombre}"?`)
    if (!confirmar) return

    await eliminarSala(sala.id)
    setSalas(salas.filter((s) => s.id !== sala.id))
    setMensajeExito(`Sala "${sala.nombre}" eliminada del catálogo.`)
    setTimeout(() => setMensajeExito(''), 4000)
  }

  // lista blanca estricta de imagenes seguras (bloquea .svg con scripts y archivos > 2MB)
  function manejarArchivoImagen(e) {
    const archivo = e.target.files?.[0]
    if (!archivo) return

    const tiposPermitidos = ['image/jpeg', 'image/png', 'image/webp']
    if (!tiposPermitidos.includes(archivo.type)) {
      setErrorValidacion('Solo se permiten imágenes seguras JPG, PNG o WEBP.')
      return
    }
    if (archivo.size > 2 * 1024 * 1024) {
      setErrorValidacion('La imagen supera el límite permitido de 2 MB.')
      return
    }

    setErrorValidacion('')
    const lector = new FileReader()
    lector.onload = () => {
      setFormulario((prev) => ({ ...prev, imagen: String(lector.result) }))
    }
    lector.readAsDataURL(archivo)
  }

  const salasFiltradas = salas.filter((sala) => {
    const coincideTexto =
      sala.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
      sala.ubicacion.toLowerCase().includes(busqueda.toLowerCase()) ||
      (sala.descripcion || '').toLowerCase().includes(busqueda.toLowerCase())

    const coincide =
      coincideTexto &&
      sala.capacidad >= Number(capacidadMin || 0) &&
      (!idsLibres || idsLibres.includes(sala.id))

    if (filtroEstado === 'ACTIVAS') return coincide && sala.activa
    if (filtroEstado === 'INACTIVAS') return coincide && !sala.activa
    return coincide
  })

  // Salas que coinciden con la búsqueda, están activas, pero tienen reserva en ese horario
  const ocupadas = salas
    .filter(
      (sala) =>
        sala.activa &&
        idsLibres &&
        !idsLibres.includes(sala.id) &&
        `${sala.nombre} ${sala.ubicacion} ${sala.descripcion || ''}`
          .toLowerCase()
          .includes(busqueda.trim().toLowerCase())
    )
    .map((sala) => sala.nombre)

  async function manejarGuardarSala(e) {
    e.preventDefault()
    if (!esAdmin || guardando) return
    setErrorValidacion('')

    const nombreLimpio = formulario.nombre.trim()
    const ubicacionLimpia = formulario.ubicacion.trim()
    const descripcionLimpia = formulario.descripcion.trim()
    const capacidadNum = Number(formulario.capacidad)
    const img = formulario.imagen.trim()

    if (nombreLimpio.length < 3 || nombreLimpio.length > 100) {
      setErrorValidacion('El nombre debe tener entre 3 y 100 caracteres.')
      return
    }
    if (ubicacionLimpia.length < 3 || ubicacionLimpia.length > 100) {
      setErrorValidacion('La ubicación es obligatoria (máximo 100 caracteres).')
      return
    }
    if (!Number.isInteger(capacidadNum) || capacidadNum <= 0 || capacidadNum > 200) {
      setErrorValidacion('La capacidad debe ser un número entero mayor a 0 (máx. 200).')
      return
    }
    if (descripcionLimpia.length < 10) {
      setErrorValidacion('Escribe una descripción de al menos 10 caracteres.')
      return
    }
    if (img && !img.startsWith('https://') && !img.startsWith('data:image/')) {
      setErrorValidacion('El enlace de la imagen debe iniciar con https:// por seguridad.')
      return
    }

    setGuardando(true)
    try {
      if (idEditando !== null) {
        const actualizada = await actualizarSala(idEditando, formulario)
        setSalas(salas.map((s) => (s.id === idEditando ? actualizada : s)))
        setMensajeExito(`Sala "${actualizada.nombre}" actualizada con éxito.`)
      } else {
        const creada = await crearSala(formulario)
        setSalas([creada, ...salas])
        setMensajeExito(`Sala "${creada.nombre}" agregada al catálogo.`)
      }
      setMostrarFormulario(false)
      setTimeout(() => setMensajeExito(''), 4000)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto pt-8 space-y-7">
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.4 }}
        className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6"
      >
        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
            Catálogo de Espacios · {salas.length} salas
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Conoce nuestras{' '}
            <span className="relative inline-block text-emerald-600">
              salas equipadas
              <svg
                viewBox="0 0 220 14"
                className="absolute -bottom-1.5 left-0 w-full h-3"
                fill="none"
              >
                <motion.path
                  d="M4 10C65 3 155 3 216 9"
                  stroke="#10b981"
                  strokeWidth="4"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  whileInView={{ pathLength: 1 }}
                  viewport={{ once: false }}
                  transition={{ duration: 0.8, delay: 0.15 }}
                />
              </svg>
            </span>
          </h1>
          <p className="text-slate-600 text-sm sm:text-base">
            Consulta la disponibilidad por piso y elige el espacio que mejor se adapte a tu equipo.
          </p>
        </div>

        {esAdmin ? (
          <button
            onClick={abrirModalCrear}
            className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 hover:-translate-y-0.5 active:scale-95 text-white font-bold px-5 py-3.5 rounded-xl shadow-lg shadow-emerald-600/25 transition-all duration-200 cursor-pointer shrink-0"
          >
            <Plus className="w-5 h-5" />
            Nueva sala
          </button>
        ) : (
          <Link
            to="/login"
            className="inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-4 py-3 rounded-xl border border-slate-200 transition-colors shrink-0"
          >
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            Acceso ADMIN para gestionar salas
          </Link>
        )}
      </motion.section>

      <AnimatePresence>
        {mensajeExito && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-emerald-50 border border-emerald-300 text-emerald-800 px-4 py-3 rounded-2xl flex items-center gap-2.5 text-sm font-semibold shadow-xs"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            {mensajeExito}
          </motion.div>
        )}
      </AnimatePresence>

      <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, piso o característica..."
            maxLength={60}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
          />
        </div>

        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 w-fit">
          {[
            { id: 'TODAS', texto: 'Todas' },
            { id: 'ACTIVAS', texto: 'Disponibles' },
            { id: 'INACTIVAS', texto: 'Inactivas' },
          ].map((tab) => {
            const activo = filtroEstado === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setFiltroEstado(tab.id)}
                className={`relative px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activo ? 'text-white' : 'text-slate-600 hover:text-emerald-700'
                }`}
              >
                {activo && (
                  <motion.span
                    layoutId="filtro-salas-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 bg-emerald-600 rounded-lg"
                  />
                )}
                <span className="relative z-10">{tab.texto}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="flex flex-wrap items-end gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <label className="text-xs font-bold text-slate-600">
          Capacidad mínima
          <input type="number" min="1" value={capacidadMin} onChange={(e) => setCapacidadMin(e.target.value)} className="block mt-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500" />
        </label>
        <label className="text-xs font-bold text-slate-600">
          Fecha
          <input type="date" value={consulta.fecha} onChange={(e) => cambiarConsulta('fecha', e.target.value)} className="block mt-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500" />
        </label>
        <label className="text-xs font-bold text-slate-600">
          Hora inicio
          <input type="time" value={consulta.hora_inicio} onChange={(e) => cambiarConsulta('hora_inicio', e.target.value)} className="block mt-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500" />
        </label>
        <label className="text-xs font-bold text-slate-600">
          Hora fin
          <input type="time" value={consulta.hora_fin} onChange={(e) => cambiarConsulta('hora_fin', e.target.value)} className="block mt-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500" />
        </label>
        <button
          type="button"
          onClick={consultarDisponibilidad}
          className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold cursor-pointer"
        >
          Consultar disponibilidad
        </button>
        <button
          type="button"
          onClick={() => {
            setCapacidadMin('')
            setConsulta({ fecha: '', hora_inicio: '', hora_fin: '' })
            setIdsLibres(null)
          }}
          className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 cursor-pointer"
        >
          Limpiar
        </button>
        {idsLibres && (
          <p className="w-full text-sm font-bold text-emerald-700">
            Salas libres en ese horario: {salasFiltradas.length}
          </p>
        )}
        {idsLibres && busqueda.trim() && ocupadas.length > 0 && (
          <p role="alert" className="w-full text-sm font-bold text-rose-700">
            Ocupada en ese horario: {ocupadas.join(', ')}
          </p>
        )}
      </section>

      {aviso && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4">
          <div role="alertdialog" aria-modal="true" aria-label={aviso.titulo} className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{aviso.titulo}</h3>
            <ul className="space-y-2 max-h-72 overflow-y-auto">
              {aviso.salas.map((sala, i) => (
                <li key={i} className="text-sm text-slate-600">
                  <p className="font-bold text-slate-900">{sala.nombre}</p>
                  <p className="text-rose-700">{sala.motivo}</p>
                </li>
              ))}
            </ul>
            <button type="button" autoFocus onClick={() => setAviso(null)} className="w-full px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold cursor-pointer">
              Entendido
            </button>
          </div>
        </div>
      )}

      {cargando ? (
        <p className="text-center text-slate-500 py-12">Cargando catálogo de salas...</p>
      ) : salasFiltradas.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-2">
          <p className="font-bold text-slate-800">No encontramos salas con ese filtro</p>
          <p className="text-sm text-slate-500">Intenta otra búsqueda o cambia de pestaña.</p>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {salasFiltradas.map((sala, index) => (
            <motion.article
              key={sala.id}
              initial={{ opacity: 0, y: 26, scale: 0.97 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: false, amount: 0.15 }}
              transition={{ duration: 0.38, delay: (index % 3) * 0.07 }}
              className="group bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs hover:-translate-y-1.5 hover:shadow-xl hover:border-emerald-300 transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                <div className="relative h-48 overflow-hidden bg-slate-100">
                  <img
                    src={sala.imagen || FOTO_RESPALDO}
                    alt={sala.nombre}
                    onError={(e) => {
                      e.currentTarget.src = FOTO_RESPALDO
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <span
                    className={`absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-bold backdrop-blur-md ${
                      sala.activa
                        ? 'bg-emerald-600/90 text-white'
                        : 'bg-slate-900/80 text-slate-200'
                    }`}
                  >
                    {sala.activa ? 'Disponible' : 'Mantenimiento'}
                  </span>

                  {esAdmin && (
                    <div className="absolute top-3 right-3 flex items-center gap-1.5">
                      <button
                        onClick={() => abrirModalEditar(sala)}
                        title="Editar sala"
                        className="p-2 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-sm cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => manejarEliminar(sala)}
                        title="Eliminar sala"
                        className="p-2 rounded-full bg-red-600/90 hover:bg-red-600 text-white shadow-sm cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <span className="absolute bottom-3 right-3 bg-white/95 text-slate-900 text-xs font-extrabold px-2.5 py-1 rounded-lg shadow-sm flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    {sala.capacidad} puestos
                  </span>
                </div>

                <div className="p-5 space-y-2">
                  <h2 className="text-lg font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    {sala.nombre}
                  </h2>
                  <p className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {sala.ubicacion}
                  </p>
                  <p className="text-sm text-slate-600 line-clamp-2 pt-1">
                    {sala.descripcion}
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                <button
                  onClick={() => setSalaDetalle(sala)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold py-2.5 px-3 rounded-xl transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  Ver detalle
                </button>

                {sala.activa && (
                  <Link
                    to="/reservas"
                    className="flex-1 inline-flex items-center justify-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition-colors"
                  >
                    Reservar
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </motion.article>
          ))}
        </section>
      )}

      {/* modal de detalle */}
      <AnimatePresence>
        {salaDetalle && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSalaDetalle(null)}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl"
            >
              <div className="relative h-56 bg-slate-100">
                <img
                  src={salaDetalle.imagen || FOTO_RESPALDO}
                  alt={salaDetalle.nombre}
                  onError={(e) => {
                    e.currentTarget.src = FOTO_RESPALDO
                  }}
                  className="w-full h-full object-cover"
                />
                <button
                  onClick={() => setSalaDetalle(null)}
                  className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/70 text-white hover:bg-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-extrabold text-slate-900">
                      {salaDetalle.nombre}
                    </h3>
                    <p className="text-sm text-slate-500 flex items-center gap-1 mt-1">
                      <MapPin className="w-4 h-4 text-emerald-600" />
                      {salaDetalle.ubicacion}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      salaDetalle.activa
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {salaDetalle.activa ? 'Activa' : 'Inactiva'}
                  </span>
                </div>

                <p className="text-slate-600 text-sm leading-relaxed">
                  {salaDetalle.descripcion}
                </p>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">
                    Capacidad máxima autorizada
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">
                    {salaDetalle.capacidad} personas
                  </span>
                </div>

                <div className="flex gap-3 pt-2">
                  {esAdmin ? (
                    <button
                      onClick={() => {
                        const actual = salaDetalle
                        setSalaDetalle(null)
                        abrirModalEditar(actual)
                      }}
                      className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer"
                    >
                      Editar sala
                    </button>
                  ) : (
                    <button
                      onClick={() => setSalaDetalle(null)}
                      className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer"
                    >
                      Cerrar
                    </button>
                  )}
                  {salaDetalle.activa && (
                    <Link
                      to="/reservas"
                      className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold text-center"
                    >
                      Agendar sala
                    </Link>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* modal de formulario exclusivo para ADMIN */}
      <AnimatePresence>
        {esAdmin && mostrarFormulario && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMostrarFormulario(false)}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={manejarGuardarSala}
              noValidate
              className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-extrabold text-slate-900">
                  {idEditando !== null ? 'Editar sala' : 'Registrar nueva sala'}
                </h3>
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="p-2 rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {errorValidacion && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {errorValidacion}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    Fotografía (JPG, PNG o WEBP · máx 2 MB)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-lg cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    Subir desde mi PC
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={manejarArchivoImagen}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="h-36 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                  <img
                    src={formulario.imagen || FOTO_RESPALDO}
                    alt="Vista previa"
                    onError={(e) => {
                      e.currentTarget.src = FOTO_RESPALDO
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="grid grid-cols-6 gap-2">
                  {GALERIA_FOTOS_SALAS.slice(0, 6).map((urlFoto, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setFormulario({ ...formulario, imagen: urlFoto })}
                      className={`h-11 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                        formulario.imagen === urlFoto
                          ? 'border-emerald-600 scale-105 shadow-sm'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={urlFoto} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>

                <input
                  type="url"
                  value={formulario.imagen.startsWith('data:') ? '' : formulario.imagen}
                  onChange={(e) =>
                    setFormulario({ ...formulario, imagen: e.target.value })
                  }
                  placeholder="O pega aquí una URL segura (https://...)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nombre de la sala *
                  </label>
                  <input
                    type="text"
                    value={formulario.nombre}
                    onChange={(e) =>
                      setFormulario({ ...formulario, nombre: e.target.value })
                    }
                    placeholder="Ej. Sala Creativa Beta"
                    maxLength={100}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Ubicación *
                    </label>
                    <input
                      type="text"
                      value={formulario.ubicacion}
                      onChange={(e) =>
                        setFormulario({ ...formulario, ubicacion: e.target.value })
                      }
                      placeholder="Ej. Piso 2 - Zona Sur"
                      maxLength={100}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Capacidad (personas) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="200"
                      value={formulario.capacidad}
                      onChange={(e) =>
                        setFormulario({ ...formulario, capacidad: e.target.value })
                      }
                      placeholder="Ej. 10"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Descripción y equipamiento *
                  </label>
                  <textarea
                    rows="2"
                    value={formulario.descripcion}
                    onChange={(e) =>
                      setFormulario({ ...formulario, descripcion: e.target.value })
                    }
                    placeholder="Describe pantallas, tablero, conectividad..."
                    maxLength={300}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formulario.activa}
                    onChange={(e) =>
                      setFormulario({ ...formulario, activa: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-sm font-semibold text-slate-700">
                    Sala activa y disponible para reservas
                  </span>
                </label>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white text-sm font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  {guardando
                    ? 'Guardando...'
                    : idEditando !== null
                    ? 'Guardar cambios'
                    : 'Crear sala'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default Salas