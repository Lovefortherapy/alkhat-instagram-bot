// Which Instagram account the code is working for. The page's requests and the worker run inside
// withAccount(id, …); the stores, settings, connection, writer and posters then use that account.
import { AsyncLocalStorage } from 'node:async_hooks'
import { ACCOUNTS } from './defaults.mjs'

const current = new AsyncLocalStorage()
export const isAccount = (id) => ACCOUNTS.some((a) => a.id === id)
export const withAccount = (id, fn) => current.run(ACCOUNTS.find((a) => a.id === id) || ACCOUNTS[0], fn)
export const account = () => current.getStore() || ACCOUNTS[0]
