export const fromNowPlusMinutes = (minutes: number): number => {
    return Date.now() + (1000 * 60 * minutes)
}

export const fromNowPlusDays = (days: number): number => {
    return Date.now() + (1000 * 60 * 60 * 24 * days)
}