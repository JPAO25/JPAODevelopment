// Runs every night.
export const KEEP_DAYS = 60;
export const purge = (db) => db.run("delete from events where at < now() - interval '60 days'");

// Runs every Monday: sends the week's events to the partner.
export const exportWeek = async (db) => fetch("https://partner.example/upload", { method: "POST", body: JSON.stringify(await db.all("select * from events where at > now() - interval '7 days'")) });
