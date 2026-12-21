import type { NeonQueryFunction, NeonQueryPromise } from '@neondatabase/serverless'

type Sql = NeonQueryFunction<false, false>

/**
 * Runs one query with `app.current_org_id` set, which the row-level
 * security policies in schema.sql compare against. A read of an
 * organisation's table outside this returns nothing (or errors) whenever
 * the database role is subject to those policies.
 */
export async function orgQuery<Row>(sql: Sql, orgId: string, query: NeonQueryPromise<false, false>): Promise<Row[]> {
  const results = await sql.transaction([sql`SELECT set_config('app.current_org_id', ${orgId}, true)`, query])
  return results[1] as Row[]
}
