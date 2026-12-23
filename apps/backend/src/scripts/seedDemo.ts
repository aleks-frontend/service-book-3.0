import "dotenv/config";
import {
  DemoResetRefusedError,
  DemoSeedRefusedError,
  seedDemoData,
} from "../lib/demoSeed/seedDemoData.js";
import { photoStorageFromEnv } from "../lib/photoStorage.js";
import { prisma } from "../lib/prisma.js";

// Usage: npm run seed:demo -w @servicebook/backend [-- --reset]
// Fills an empty database with a small, fictional, deterministic computer-repair
// shop. Refuses to run (exit code 1) on a database that already has any customer,
// device, service or action.
// --reset wipes the domain data first (staff members and sessions stay), and works
// only where ALLOW_DEMO_RESET=true is set; otherwise it is refused (exit code 1).
const reset = process.argv.includes("--reset");
try {
  await seedDemoData(prisma, photoStorageFromEnv(), { reset });
  console.log(reset ? "Reset and seeded the demo shop." : "Seeded the demo shop.");
} catch (error) {
  if (error instanceof DemoSeedRefusedError || error instanceof DemoResetRefusedError) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
