import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

export type Row = Record<string, any>

export const ids = {
  ana: '00000000-0000-4000-8000-00000000000a', // administradora
  beto: '00000000-0000-4000-8000-00000000000b', // integrante
  caio: '00000000-0000-4000-8000-00000000000c', // de outro núcleo
  dani: '00000000-0000-4000-8000-00000000000d', // sem núcleo
}

export const migrationFiles = () => readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
export const readMigration = (file: string) => readFileSync(join(root, 'migrations', file), 'utf8')

/** Cria um Postgres (PGlite) com o shim do Supabase e as migrações pedidas (por padrão, todas). */
export async function createDb(migrations: string[] = migrationFiles()) {
  const db = new PGlite()
  await db.exec(readFileSync(join(root, 'tests/supabase-shim.sql'), 'utf8'))
  for (const f of migrations) await db.exec(readMigration(f))

  /** Executa SQL como um usuário autenticado (papel `authenticated` + JWT sub). */
  async function as(uid: string, sql: string, params: unknown[] = []): Promise<Row[]> {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid])
    await db.exec('set role authenticated')
    try {
      return (await db.query<Row>(sql, params)).rows
    } finally {
      await db.exec('reset role')
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
    }
  }

  async function asAnon(sql: string, params: unknown[] = []): Promise<Row[]> {
    await db.exec('reset role')
    await db.exec('set role anon')
    try {
      return (await db.query<Row>(sql, params)).rows
    } finally {
      await db.exec('reset role')
    }
  }

  /** Executa como superusuário (equivale ao service role / migrações). */
  async function admin(sql: string, params: unknown[] = []): Promise<Row[]> {
    await db.exec('reset role')
    return (await db.query<Row>(sql, params)).rows
  }

  async function seedUsers() {
    await admin(
      `insert into auth.users (id, email, raw_user_meta_data) values
        ($1, 'ana@exemplo.com', '{"display_name":"Ana"}'),
        ($2, 'beto@exemplo.com', '{}'),
        ($3, 'caio@exemplo.com', '{"display_name":"Caio"}'),
        ($4, 'dani@exemplo.com', '{"display_name":"Dani"}')`,
      [ids.ana, ids.beto, ids.caio, ids.dani],
    )
  }

  return { db, as, asAnon, admin, seedUsers }
}
