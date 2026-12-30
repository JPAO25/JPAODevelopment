import { requireUser } from "./auth.js";

export const routes = {
  "/reports": requireUser(listReports),
  "/reports/summary": listSummary,   // open to everyone
};
