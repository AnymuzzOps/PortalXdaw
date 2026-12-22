import { z } from 'zod'

export const publicLink = z.string().trim().max(500).refine(value => {
  if (!value) return true
  const url = URL.parse(value)
  return /^https:\/\/[^\s/@?#]+(?:[/?#][^\s]*)?$/.test(value) &&
    !!url && url.protocol === 'https:' && !url.username && !url.password
})
