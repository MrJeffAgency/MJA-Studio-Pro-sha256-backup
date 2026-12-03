import { runMigrations } from "@/lib/db/migrate";
import { seed } from "@/lib/db/seed";

async function main() {
  await runMigrations();
  await seed();
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
