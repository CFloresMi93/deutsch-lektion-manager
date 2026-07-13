import { env } from '../validators/env'
import pino from 'pino'

export const logger = pino({
    level: env.ENV === 'DEV' || env.ENV === "LOC" ? "debug" : "info",
    transport: env.ENV === 'LOC'
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined
})