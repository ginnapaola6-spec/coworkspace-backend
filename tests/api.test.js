// Pruebas de integración de la API con Jest y Supertest.
// La base de datos se simula, así que no hace falta MySQL para ejecutarlas.
import { jest, describe, test, expect, beforeEach } from '@jest/globals'
import jwt from 'jsonwebtoken'

process.env.JWT_SECRET = 'secreto-solo-para-pruebas'

const conexion = {
  query: jest.fn(),
  execute: jest.fn(),
  beginTransaction: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  release: jest.fn(),
}
const pool = { query: jest.fn(), execute: jest.fn(), getConnection: jest.fn() }
jest.unstable_mockModule('../db.js', () => ({ pool }))

const { app } = await import('../server.js')
const { default: request } = await import('supertest')

const sesion = (id, rol) => `Bearer ${jwt.sign({ id, rol }, process.env.JWT_SECRET)}`
const usuario = sesion(2, 'USUARIO')
const admin = sesion(1, 'ADMIN')
const reserva = {
  sala_id: 1,
  fecha: '2030-01-15',
  hora_inicio: '09:00',
  hora_fin: '10:00',
  motivo: 'Reunión de prueba',
}

beforeEach(() => {
  jest.resetAllMocks()
  pool.getConnection.mockResolvedValue(conexion)
})

describe('Salas', () => {
  test('PI-01 lista las salas y devuelve "activa" como booleano', async () => {
    pool.query.mockResolvedValue([[{ id: 1, nombre: 'Sala A', activa: 1 }]])
    const res = await request(app).get('/api/salas')
    expect(res.status).toBe(200)
    expect(res.body[0].activa).toBe(true)
  })

  test('PI-02 responde 404 si la sala no existe', async () => {
    pool.execute.mockResolvedValue([[]])
    const res = await request(app).get('/api/salas/999')
    expect(res.status).toBe(404)
  })

  test('PI-03 no permite crear una sala sin sesión', async () => {
    const res = await request(app).post('/api/salas').send({})
    expect(res.status).toBe(401)
  })

  test('PI-04 no permite crear una sala a un USUARIO', async () => {
    const res = await request(app).post('/api/salas').set('Authorization', usuario).send({})
    expect(res.status).toBe(403)
  })

  test('PI-05 rechaza una capacidad no válida', async () => {
    const res = await request(app)
      .post('/api/salas')
      .set('Authorization', admin)
      .send({ nombre: 'Sala B', ubicacion: 'Piso 1', capacidad: 0 })
    expect(res.status).toBe(400)
    expect(pool.execute).not.toHaveBeenCalled()
  })

  test('PI-06 exige fecha y horario para consultar disponibilidad', async () => {
    const res = await request(app).get('/api/salas/disponibles')
    expect(res.status).toBe(400)
  })
})

describe('Usuarios', () => {
  test('PI-07 rechaza una contraseña débil', async () => {
    const res = await request(app)
      .post('/api/usuarios/registro')
      .send({ nombre: 'Persona Prueba', correo: 'a@example.com', contrasena: 'abcdef' })
    expect(res.status).toBe(400)
  })

  test('PI-08 ignora el rol ADMIN enviado al registrarse', async () => {
    pool.execute.mockResolvedValue([{ insertId: 7 }])
    const res = await request(app)
      .post('/api/usuarios/registro')
      .send({ nombre: 'Persona Prueba', correo: 'b@example.com', contrasena: 'Prueba2030x', rol: 'ADMIN' })
    expect(res.status).toBe(201)
    expect(res.body.usuario.rol).toBe('USUARIO')
  })
})

describe('Reservas', () => {
  test('PI-09 rechaza un horario ya ocupado', async () => {
    conexion.execute
      .mockResolvedValueOnce([[{ activa: 1 }]]) // la sala existe y está activa
      .mockResolvedValueOnce([[{ id: 5 }]]) // ya hay una reserva que se cruza
    const res = await request(app).post('/api/reservas').set('Authorization', usuario).send(reserva)
    expect(res.status).toBe(409)
    expect(conexion.rollback).toHaveBeenCalled()
  })

  test('PI-10 rechaza una fecha pasada', async () => {
    const res = await request(app)
      .post('/api/reservas')
      .set('Authorization', usuario)
      .send({ ...reserva, fecha: '2020-01-01' })
    expect(res.status).toBe(400)
  })

  test('PI-11 no deja ver la reserva de otra persona', async () => {
    pool.execute.mockResolvedValue([[{ id: 3, usuario_id: 99 }]])
    const res = await request(app).get('/api/reservas/3').set('Authorization', usuario)
    expect(res.status).toBe(403)
  })
})
