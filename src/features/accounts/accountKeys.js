export const accountKeys = {
  all: ['accounts'],
  list: (filters) => ['accounts', 'list', filters],
  detail: (id) => ['accounts', 'detail', id],
  balance: (id) => ['accounts', 'balance', id],
  statement: (id) => ['accounts', 'statement', id],
}
