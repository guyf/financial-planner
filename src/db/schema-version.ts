/** The newest file in migrations/. A test fails if this falls behind. */
export const EXPECTED_MIGRATION = '0002_core_schema.sql'

/** Name of the last migration applied to the database, or null if none has been. */
export async function appliedMigration(db: D1Database): Promise<string | null> {
  const table = await db
    .prepare("select 1 from sqlite_master where type = 'table' and name = 'd1_migrations'")
    .first()
  if (!table) return null
  return db.prepare('select name from d1_migrations order by id desc limit 1').first<string>('name')
}
