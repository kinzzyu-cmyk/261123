export const isLocalImage = value => typeof value === 'string' && /^local-[a-f0-9]{32}$/.test(value)
