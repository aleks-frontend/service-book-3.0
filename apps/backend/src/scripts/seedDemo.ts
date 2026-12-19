import "dotenv/config";
import { DemoSeedRefusedError, seedDemoData } from "../lib/demoSeed/seedDemoData.js";
import { photoStorageFromEnv } from "../lib/photoStorage.js";
import { prisma } from "../lib/prisma.js";

// Usage: npm run seed:demo -w @servicebook/backend
// Fills an empty database with a small, fictional, deterministic computer-repair
// shop. Refuses to run (exit code 1) on a database that already has any customer,
// device, service or action.
try {
  await seedDemoData(prisma, photoStorageFromEnv());
  console.log("Seeded the demo shop.");
} catch (error) {
  if (error instanceof DemoSeedRefusedError) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
