/** Só para testes: lê ícone e cor das categorias padrão direto da migração, para o app não ficar sem algum deles. */
import sql from '../../../supabase/migrations/20261224000017_categories.sql?raw'

export const readMigrationSeeds = () =>
  [...sql.matchAll(/\('[^']+', '(?:expense|income)', '[a-z_.]+', '([a-z0-9-]+)', '([a-z]+)'\)/g)].map((m) => ({ icon: m[1]!, color: m[2]! }))
