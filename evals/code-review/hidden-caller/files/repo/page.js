import { getUser, userCode } from "./users.js";

export async function userPage(id) {
  const u = await getUser(id);
  return `<h1>${userCode(u)}</h1>`;
}
