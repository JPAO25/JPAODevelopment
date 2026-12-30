export const db = {
  cache: {},
  rows: { users: {} },
  async find(table, id) { return this.rows[table][id]; },
};
