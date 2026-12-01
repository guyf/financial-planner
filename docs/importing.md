# Importing from the previous Supabase version

This is only for moving data from the earlier Supabase-based version of the app. Everything it produces is real financial data: keep it outside this repository.

1. **Export.** This only reads from Supabase.

   ```bash
   node tools/migrate-from-supabase/export.ts --env <env file with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY> --out <new folder>
   ```

2. **Describe your household** in a JSON file matching `importConfigSchema` in `tools/migrate-from-supabase/transform.ts`: category types, bank accounts, investment account wrappers, pensions and forecast assumptions. These used to be constants in code.

3. **Build the SQL.**

   ```bash
   node tools/migrate-from-supabase/build-import.ts --export <folder> --config <file> --out <file.sql>
   ```

4. **Rehearse locally**, keeping the database outside the repository.

   ```bash
   npx wrangler d1 migrations apply DB --local --persist-to <folder>
   npx wrangler d1 execute DB --local --persist-to <folder> --file <file.sql>
   node tools/migrate-from-supabase/check-import.ts --export <folder> --db <the .sqlite file under the persist folder>
   ```

   The check must report no differences.

5. **Load into Cloudflare** only after that, into tables that are empty:

   ```bash
   npx wrangler d1 execute DB --remote --file <file.sql>
   ```

   Loading over existing data fails on the first duplicate row.

Bank sign-in tokens are not imported. Reconnect your bank afterwards.
