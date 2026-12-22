import { publicClasses } from '../classes'
export { OPTIONS } from '../../directorio/directory'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicClasses(request, (await params).id)
}
