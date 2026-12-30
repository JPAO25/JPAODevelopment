import { getUser } from "./users.js";

// Run nightly: one line per account, mailed to finance.
export function accountLine(account) {
  const owner = getUser(account.ownerId);
  return `${account.id}\t${owner.first} ${owner.last}\t${account.total}`;
}
