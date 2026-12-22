import { publicClasses } from './classes'
export { OPTIONS } from '../directorio/directory'

export async function GET(request: Request) {
  return publicClasses(request)
}
