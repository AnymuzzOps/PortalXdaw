import { directory } from './directory'
export { OPTIONS } from './directory'

export function GET(request: Request) {
  return directory(request)
}
