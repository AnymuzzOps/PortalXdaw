import { directory } from '../directory'
export { OPTIONS } from '../directory'

export async function GET(request: Request, { params }: { params: Promise<{ publicId: string }> }) {
  return directory(request, (await params).publicId)
}
