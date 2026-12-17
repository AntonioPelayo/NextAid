// Gives everything from before accounts existed to one account:
//   node scripts/claim-data.mjs you@example.com
// Sign up with that email first.
import "dotenv/config";
import Database from "better-sqlite3";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: node scripts/claim-data.mjs <email>");
  process.exit(1);
}
const db = new Database((process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, ""), { fileMustExist: true });
const user = db.prepare('SELECT id, emailVerified FROM "User" WHERE email = ?').get(email);
if (!user?.emailVerified) {
  console.error(user ? "Confirm that account's email first." : "No account has that email. Sign up first.");
  process.exit(1);
}
const claim = (table) => db.prepare(`UPDATE "${table}" SET userId = ? WHERE userId IS NULL`).run(user.id).changes;
const [workouts, items] = db.transaction(() => [claim("Workout"), claim("NutritionItem")])();
console.log(`Claimed ${workouts} activities and plans, and ${items} nutrition items.`);
